// Local stand-in for Supabase, for development and tests only.
// Runs the real migrations on an in-memory Postgres (PGlite), including row level security,
// and speaks the small part of the Supabase HTTP API that the app uses.
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const migrationsDir = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))

const SHIM = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, email_confirmed_at timestamptz default now(), created_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, storage, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text, unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;
`

const ident = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error(`Bad identifier ${s}`), { status: 400 })
  return `"${s}"`
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')

/** `before` runs things ahead of a migration, by file name, to test upgrading a studio that is already in use. */
export async function createBackend({ port = 54399, legacySql = '', before = {} } = {}) {
  const db = new PGlite()
  await db.exec(SHIM)
  if (legacySql) await db.exec(legacySql)
  for (const f of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    await before[f.slice(0, -4)]?.(db)
    await db.exec(readFileSync(migrationsDir + f, 'utf8'))
  }

  const users = new Map() // email -> { id, email, password }
  const files = new Map() // bucket/name -> { type, body }

  const asRole = (uid, fn) =>
    db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? ''])
      await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`)
      return fn(tx)
    })

  const publicUser = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: new Date().toISOString(), app_metadata: {}, user_metadata: u.meta ?? {}, created_at: new Date().toISOString() })
  const session = (u) => {
    const exp = Math.floor(Date.now() / 1000) + 86400
    return { access_token: `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: u.id, exp, role: 'authenticated', email: u.email })}.local`, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: u.id, user: publicUser(u) }
  }
  const uidFrom = (req) => {
    const part = (req.headers.authorization ?? '').split(' ')[1]?.split('.')[1]
    if (!part) return null
    try { const sub = JSON.parse(Buffer.from(part, 'base64url').toString()).sub; return [...users.values()].some((u) => u.id === sub) ? sub : null } catch { return null }
  }

  const where = (params, args) => {
    const out = []
    for (const [key, raw] of params) {
      if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(key)) continue
      const col = ident(key)
      if (raw === 'is.null') out.push(`${col} is null`)
      else if (raw === 'not.is.null') out.push(`${col} is not null`)
      else if (raw.startsWith('in.(')) { args.push(raw.slice(4, -1).split(',').map((s) => s.replace(/^"|"$/g, ''))); out.push(`${col}::text = any($${args.length})`) }
      else {
        const m = /^(eq|neq|gt|gte|lt|lte)\.(.*)$/s.exec(raw)
        if (!m) throw Object.assign(new Error(`Unsupported filter ${key}=${raw}`), { status: 400 })
        args.push(m[2])
        out.push(`${col}::text ${{ eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }[m[1]]} $${args.length}`)
      }
    }
    return out.length ? ` where ${out.join(' and ')}` : ''
  }

  async function rest(req, url, body, uid) {
    const name = url.pathname.replace('/rest/v1/', '')
    if (name.startsWith('rpc/')) {
      const args = body ?? {}
      const keys = Object.keys(args)
      const sql = `select public.${ident(name.slice(4))}(${keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(', ')}) as r`
      return { json: (await asRole(uid, (tx) => tx.query(sql, keys.map((k) => args[k])))).rows[0].r }
    }
    const table = `public.${ident(name)}`
    const args = []
    let rows
    if (req.method === 'GET') {
      const select = url.searchParams.get('select') ?? '*'
      const cols = select === '*' ? '*' : select.split(',').map(ident).join(', ')
      const order = (url.searchParams.get('order') ?? '').split(',').filter(Boolean).map((o) => { const [c, d, n] = o.split('.'); return `${ident(c)} ${d === 'desc' ? 'desc' : 'asc'}${n === 'nullslast' ? ' nulls last' : ''}` }).join(', ')
      const limit = url.searchParams.get('limit'), offset = Number(url.searchParams.get('offset') ?? 0)
      const sql = `select ${cols} from ${table}${where(url.searchParams, args)}${order ? ` order by ${order}` : ''}${limit ? ` limit ${Number(limit)}` : ''} offset ${offset}`
      rows = (await asRole(uid, (tx) => tx.query(`with r as (${sql}) select to_jsonb(r) as j from r`, args))).rows.map((r) => r.j)
    } else if (req.method === 'POST') {
      const list = Array.isArray(body) ? body : [body]
      const cols = [...new Set(list.flatMap(Object.keys))].map(ident).join(', ')
      const upsert = String(req.headers.prefer ?? '').includes('merge-duplicates')
      const conflict = upsert ? ` on conflict (id) do update set ${cols.split(', ').map((c) => `${c} = excluded.${c}`).join(', ')}` : ''
      rows = (await asRole(uid, (tx) => tx.query(`with r as (insert into ${table} (${cols}) select ${cols} from jsonb_populate_recordset(null::${table}, $1::jsonb)${conflict} returning *) select to_jsonb(r) as j from r`, [JSON.stringify(list)]))).rows.map((r) => r.j)
    } else if (req.method === 'PATCH') {
      const cols = Object.keys(body).map(ident)
      args.push(JSON.stringify(body))
      rows = (await asRole(uid, (tx) => tx.query(`with r as (update ${table} set ${cols.map((c) => `${c} = (select n.${c} from jsonb_populate_record(null::${table}, $1::jsonb) n)`).join(', ')}${where(url.searchParams, args)} returning *) select to_jsonb(r) as j from r`, args))).rows.map((r) => r.j)
    } else if (req.method === 'DELETE') {
      rows = (await asRole(uid, (tx) => tx.query(`with r as (delete from ${table}${where(url.searchParams, args)} returning *) select to_jsonb(r) as j from r`, args))).rows.map((r) => r.j)
    }
    if (String(req.headers.accept).includes('vnd.pgrst.object')) {
      if (rows.length !== 1) return { status: 406, json: { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object', details: `The result contains ${rows.length} rows` } }
      return { json: rows[0] }
    }
    return { json: rows }
  }

  async function auth(req, url, body, uid) {
    const path = url.pathname.replace('/auth/v1/', '')
    const user = [...users.values()].find((u) => u.id === uid)
    if (path === 'signup') {
      const email = String(body.email).toLowerCase()
      if (users.has(email)) return { status: 422, json: { code: 'user_already_exists', error_code: 'user_already_exists', msg: 'User already registered' } }
      // An account that was put straight into the database keeps its id.
      const { rows: [{ id }] } = await db.query('insert into auth.users (email) values ($1) on conflict (email) do update set email = excluded.email returning id', [email])
      const u = { id, email, password: body.password }
      users.set(email, u)
      return { json: session(u) }
    }
    if (path === 'token') {
      const u = url.searchParams.get('grant_type') === 'refresh_token'
        ? [...users.values()].find((x) => x.id === body.refresh_token)
        : users.get(String(body.email).toLowerCase())
      if (!u || (body.password !== undefined && u.password !== body.password)) return { status: 400, json: { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' } }
      return { json: session(u) }
    }
    if (path === 'user') {
      if (!user) return { status: 401, json: { msg: 'Not signed in' } }
      if (req.method === 'PUT' && body.password) user.password = body.password
      return { json: publicUser(user) }
    }
    if (path === 'logout') return { status: 204 }
    if (path === 'settings') return { json: { external: { email: true, google: process.env.LOCAL_GOOGLE !== 'off' } } }
    // A pretend Google: pick anyone, and come back signed in. Someone who already has an account keeps it, as with the real one.
    if (path === 'authorize') {
      const back = new URL(url.searchParams.get('redirect_to')), who = url.searchParams.get('who')
      if (!['127.0.0.1', 'localhost'].includes(back.hostname)) return { status: 400, json: { msg: 'Local addresses only' } }
      if (who === 'nobody') return { redirect: `${back}#error=access_denied&error_description=The+user+denied+access` }
      if (!who) {
        const link = (w, label) => `<p><a href="?provider=google&redirect_to=${encodeURIComponent(back)}&who=${encodeURIComponent(w)}">${label}</a></p>`
        return { raw: `<!doctype html><title>Pretend Google</title><body style="font:16px system-ui;padding:3rem"><h1>Pretend Google</h1><p>Local testing only.</p>${['ariba@atelier.test|Ariba Khan', 'sana@gmail.test|Sana Malik', 'stranger@gmail.test|Some Stranger'].map((w) => link(w, w.split('|')[0])).join('')}${link('nobody', 'Cancel')}`, type: 'text/html' }
      }
      const [email, name] = who.split('|')
      let u = users.get(email)
      if (!u) { u = { id: randomUUID(), email }; users.set(email, u); await db.query('insert into auth.users (id, email) values ($1, $2)', [u.id, email]) }
      u.meta = { full_name: name, name }
      const s = session(u)
      return { redirect: `${back}#${new URLSearchParams({ access_token: s.access_token, refresh_token: s.refresh_token, expires_in: '86400', expires_at: String(s.expires_at), token_type: 'bearer' })}` }
    }
    if (path === 'recover') return { json: {} }
    return { status: 404, json: { msg: 'Not found' } }
  }

  async function storage(req, url, raw, uid) {
    const path = decodeURIComponent(url.pathname.replace('/storage/v1/object/', ''))
    const json = () => JSON.parse(raw.toString() || '{}')
    const visible = async (bucket, names) => new Set((await asRole(uid, (tx) => tx.query('select name from storage.objects where bucket_id = $1 and name = any($2)', [bucket, names]))).rows.map((r) => r.name))
    if (req.method === 'GET') {
      const key = path.replace(/^(sign|public|authenticated)\//, '')
      const f = files.get(key), [bucket, ...name] = key.split('/')
      if (!/^(sign|public)\//.test(path) && !(await visible(bucket, [name.join('/')])).size) return { status: 400, json: { message: 'Object not found' } }
      if (!f || (path.startsWith('public/') && !key.startsWith('portfolio/')) || (path.startsWith('sign/') && !url.searchParams.get('token'))) return { status: 404, json: { message: 'Object not found' } }
      return { raw: f.body, type: f.type }
    }
    if (path.startsWith('sign/')) {
      const bucket = path.slice(5).split('/')[0]
      const { paths } = json()
      const ok = await visible(bucket, paths)
      return { json: paths.map((p) => (ok.has(p) ? { path: p, error: null, signedURL: `/object/sign/${bucket}/${p}?token=local` } : { path: p, error: 'Either the object does not exist or you do not have access to it', signedURL: null })) }
    }
    const put = async (bucket, name, file) => {
      await asRole(uid, (tx) => tx.query('insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3)', [bucket, name, uid]))
      files.set(`${bucket}/${name}`, file)
    }
    if (path === 'copy') {
      const { bucketId, sourceKey, destinationKey, destinationBucket } = json()
      if (!(await visible(bucketId, [sourceKey])).size) return { status: 404, json: { message: 'Object not found' } }
      await put(destinationBucket ?? bucketId, destinationKey, files.get(`${bucketId}/${sourceKey}`))
      return { json: { Key: destinationKey } }
    }
    if (req.method === 'DELETE') {
      const { prefixes } = json()
      const gone = (await asRole(uid, (tx) => tx.query('delete from storage.objects where bucket_id = $1 and name = any($2) returning name', [path, prefixes]))).rows
      gone.forEach((g) => files.delete(`${path}/${g.name}`))
      return { json: gone }
    }
    const [bucket, ...rest] = path.split('/')
    let type = req.headers['content-type'] ?? 'application/octet-stream'
    let content = raw
    if (type.startsWith('multipart/')) {
      const form = await new Response(raw, { headers: { 'content-type': type } }).formData()
      const blob = [...form.values()].find((v) => typeof v !== 'string')
      type = blob.type; content = Buffer.from(await blob.arrayBuffer())
    }
    const allowed = (await db.query('select allowed_mime_types a from storage.buckets where id = $1', [bucket])).rows[0]?.a
    if (!allowed?.includes(type)) return { status: 415, json: { message: `mime type ${type} is not supported` } }
    await put(bucket, rest.join('/'), { type, body: content })
    return { json: { Key: path, path: rest.join('/') } }
  }

  const server = createServer(async (req, res) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (req.method === 'OPTIONS') return res.writeHead(204, { ...cors, 'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*' }).end()
    const chunks = []
    for await (const c of req) chunks.push(c)
    const raw = Buffer.concat(chunks)
    const url = new URL(req.url, 'http://localhost')
    let out
    try {
      const uid = uidFrom(req)
      if (url.pathname.startsWith('/storage/v1/')) out = await storage(req, url, raw, uid)
      else {
        const body = raw.length ? JSON.parse(raw.toString()) : null
        if (url.pathname.startsWith('/rest/v1/')) out = await rest(req, url, body, uid)
        else if (url.pathname.startsWith('/auth/v1/')) out = await auth(req, url, body, uid)
        else out = { status: 404, json: { message: 'Not found' } }
      }
    } catch (e) {
      const status = e.status ?? (e.code === '42501' ? (uidFrom(req) ? 403 : 401) : e.code === '23505' ? 409 : 400)
      out = { status, json: { message: e.message, code: e.code ?? 'error', details: e.detail ?? null, hint: null } }
    }
    if (out.redirect) return res.writeHead(302, { ...cors, location: out.redirect }).end()
    if (out.raw) return res.writeHead(200, { ...cors, 'content-type': out.type }).end(out.raw)
    if (out.status === 204) return res.writeHead(204, cors).end()
    res.writeHead(out.status ?? 200, { ...cors, 'content-type': 'application/json' }).end(JSON.stringify(out.json ?? null))
  })
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  return { db, asRole, server, url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => db.close().then(r)) }) }
}
