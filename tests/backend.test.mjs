import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createBackend } from '../scripts/local/backend.mjs'

// Upgrade path: the original schema, bent into the shape the live database had actually drifted to, with rows in it.
const legacySql = readFileSync(new URL('./fixtures/legacy-schema.sql', import.meta.url), 'utf8') + `
  alter table projects add column deadline date, add column status text default 'ideation';
  alter table notes alter column content drop default, alter column content drop not null;
  alter table notes alter column content type jsonb using to_jsonb(content);
  alter table deadlines add column deadline_date date;
  create table mood_boards (id uuid primary key default gen_random_uuid(), project_id uuid references projects (id), name text, created_at timestamptz default now());
  create table collections (id uuid primary key default gen_random_uuid(), title text);
  alter table deadlines add column collection_id uuid references collections (id);
  insert into projects (id, title, category, deadline, target_date, stage_num) values
    ('11111111-1111-4111-8111-111111111111', 'Old collection', 'Project', null, '2026-11-18', 6),
    (gen_random_uuid(), 'Picked date', 'assignment', '2027-01-06', '2026-11-18', 6),
    (gen_random_uuid(), 'Odd date', 'Project', null, 'Nov-ish', 42);
  insert into notes (title, content, collection_id) values
    ('Old note', '"Hem up"', '11111111-1111-4111-8111-111111111111'), ('Orphan', '"x"', gen_random_uuid()),
    ('Rich', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Design"},{"type":"text","text":"brief"}]}]}', null);
  insert into collections (id, title) values ('22222222-2222-4222-8222-222222222222', 'Seed');
  insert into deadlines (title, days_left, date, created_at, deadline_date, collection_id) values
    ('Counted', 3, 'Upcoming', '2026-09-10T00:00:00Z', null, null), ('Dated', 3, 'Upcoming', '2026-09-10T00:00:00Z', '2026-11-01', '22222222-2222-4222-8222-222222222222');
  insert into mood_boards (name) values ('First board');
  insert into fabrics (name) values ('Test');
  insert into sketches (title, image_url) values ('Old sketch', 'data:image/png;base64,AAAA');`

const TABLES = ['profiles','projects','looks','sketches','patterns','notes','deadlines','tasks','time_entries','moodboards','inspiration','materials','fit_profiles','portfolio_pieces']
const png = () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
const migration = (f) => readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')
let be, owner, other, anon
const client = () => createClient(be.url, 'anon', { auth: { persistSession: false, autoRefreshToken: false } })
const idOf = async (c) => (await c.auth.getUser()).data.user.id

// How the live studio stood just before everyone could have one: an owner, an older account, and rows that name nobody or the older account.
const inUse = async (db) => {
  await db.exec(`
    insert into auth.users (email) values ('ariba@example.test'), ('other@example.test');
    insert into private.studio_owner (user_id) select id from auth.users where email = 'ariba@example.test';
    insert into public.profiles (id, display_name, portfolio_slug) select id, 'Ariba', 'Ariba' from auth.users where email = 'ariba@example.test';
    insert into public.profiles (id, display_name) select id, 'Older account' from auth.users where email = 'other@example.test';
    alter table public.projects add constraint projects_user_id_fkey foreign key (user_id) references public.profiles (id) on delete cascade;
    update public.projects set user_id = (select id from auth.users where email = 'other@example.test') where title = 'Odd date';
    update public.notes set updated_at = '2026-09-10T00:00:00Z';
    insert into storage.objects (bucket_id, name) values ('studio', 'covers/before.png');`)
  await db.exec(`alter table public.notes disable trigger touch_updated_at; update public.notes set updated_at = '2026-09-10T00:00:00Z'; alter table public.notes enable trigger touch_updated_at;`)
}

beforeAll(async () => {
  be = await createBackend({ port: 0, legacySql, before: { '20261230000001_a_studio_each': inUse } })
  owner = client(); other = client(); anon = client()
  await other.auth.signUp({ email: 'other@example.test', password: 'pw-other' })
  await owner.auth.signUp({ email: 'ariba@example.test', password: 'pw-owner' })
}, 60000)
afterAll(() => be?.close())

describe('existing data survives the upgrade', () => {
  it('keeps rows and repairs dates, stages and links', async () => {
    const { data: p } = await owner.from('projects').select('*').order('title')
    expect(p.map((x) => [x.title, x.category, x.due_on, x.stage_num])).toEqual([
      ['Odd date', 'Project', null, 9], ['Old collection', 'Project', '2026-11-18', 6], ['Picked date', 'Assignment', '2027-01-06', 6]])
    const { data: n } = await owner.from('notes').select('*').order('title')
    expect(n.map((x) => [x.title, x.project_id, x.body, x.doc?.type ?? null])).toEqual([
      ['Old note', '11111111-1111-4111-8111-111111111111', 'Hem up', null], ['Orphan', null, 'x', null], ['Rich', null, 'Design\nbrief', 'doc']])
    expect((await owner.from('deadlines').select('*').order('title')).data.map((d) => d.due_on)).toEqual(['2026-09-13', '2026-11-01'])
    expect((await owner.from('sketches').select('*')).data[0].image_url).toMatch(/^data:/)
    expect((await owner.from('moodboards').select('*')).data.map((m) => m.title)).toEqual(['First board'])
  })
  it('archives unused tables and a full snapshot, out of reach of the API', async () => {
    const { rows } = await be.db.query("select (select count(*)::int from archive.fabrics) f, (select count(*)::int from archive.before_2026_12_28_notes) n")
    expect(rows[0]).toEqual({ f: 1, n: 3 })
    expect((await owner.from('fabrics').select('*')).error).toBeTruthy()
    await expect(be.asRole('11111111-1111-4111-8111-111111111111', (tx) => tx.query('select * from archive.fabrics'))).rejects.toThrow(/permission denied/)
  })
  it('gives everything made so far to the one owner, without touching its dates', async () => {
    const id = await idOf(owner)
    for (const t of TABLES.filter((t) => t !== 'profiles')) expect((await be.db.query(`select count(*)::int n from public.${t} where user_id <> '${id}'`)).rows[0].n, t).toBe(0)
    expect((await owner.from('projects').select('title').eq('title', 'Odd date')).data).toHaveLength(1)
    expect((await other.from('projects').select('*')).data).toEqual([])
    expect(new Set((await owner.from('notes').select('updated_at')).data.map((n) => Date.parse(n.updated_at)))).toEqual(new Set([Date.parse('2026-09-10T00:00:00Z')]))
    expect((await owner.storage.from('studio').createSignedUrls(['covers/before.png'], 60)).data[0].signedUrl).toBeTruthy()
    expect((await be.db.query('select user_id from archive.studio_owner')).rows).toEqual([{ user_id: id }])
  })
  it('leaves nothing behind that could make one person the owner of all', async () => {
    for (const f of ['claim_studio', 'offer_studio', 'accept_studio']) expect((await owner.rpc(f, f === 'offer_studio' ? { to_email: 'x@example.test' } : f === 'claim_studio' ? { setup_code: 'x', owner_name: 'x' } : undefined)).error, f).toBeTruthy()
    expect((await be.db.query("select count(*)::int n from pg_proc where proname in ('is_owner', 'is_offered', 'claim_studio', 'offer_studio', 'accept_studio')")).rows[0].n).toBe(0)
  })
})

describe('anyone can have a studio', () => {
  it('makes a profile the first time, asks the welcome once, and keeps what is there', async () => {
    const zoya = client(); await zoya.auth.signUp({ email: 'zoya@example.test', password: 'pw-zoya' })
    expect((await zoya.from('profiles').select('*')).data).toEqual([])
    expect((await zoya.rpc('open_studio')).data).toEqual({ welcome: true })
    expect((await zoya.rpc('open_studio')).data).toEqual({ welcome: true })
    const { data: [me] } = await zoya.from('profiles').select('*')
    expect([me.id, me.display_name, me.about, me.portfolio_published]).toEqual([await idOf(zoya), null, {}, false])
    expect((await zoya.from('profiles').update({ about: 'nonsense' }).eq('id', me.id)).error).toBeTruthy()
    await zoya.from('profiles').update({ about: { makes: ['Dress'] }, onboarded_at: new Date().toISOString() }).eq('id', me.id)
    expect((await zoya.rpc('open_studio')).data).toEqual({ welcome: false })
    expect((await zoya.from('profiles').select('about')).data).toEqual([{ about: { makes: ['Dress'] } }])
    expect((await owner.rpc('open_studio')).data).toEqual({ welcome: true })
    expect((await owner.from('profiles').select('display_name')).data).toEqual([{ display_name: 'Ariba' }])
    expect((await anon.rpc('open_studio')).error).toBeTruthy()
  })
  it('keeps tabs on the version before this one working', async () => {
    expect((await other.rpc('studio_status')).data).toEqual({ claimed: true, is_owner: true, offered: false, offered_to: null, welcome: true })
    expect((await anon.rpc('studio_status')).data).toMatchObject({ is_owner: false, welcome: false })
  })
})

describe('studios are private from each other', () => {
  // One row in every table for each of them.
  const make = async (c, name) => {
    const add = async (t, row) => { const { data, error } = await c.from(t).insert(row).select().single(); if (error) throw new Error(`${t}: ${error.message}`); return data }
    const p = await add('projects', { title: name })
    await add('looks', { project_id: p.id, name })
    for (const t of ['sketches', 'patterns', 'notes', 'deadlines', 'tasks', 'moodboards', 'portfolio_pieces']) await add(t, { title: name })
    await add('inspiration', { title: name, image_path: 'x' })
    for (const t of ['materials', 'fit_profiles']) await add(t, { name })
    await add('time_entries', { note: name, started_at: '2026-10-01T10:00:00Z', ended_at: '2026-10-01T11:00:00Z' })
  }
  beforeAll(async () => { await owner.rpc('open_studio'); await other.rpc('open_studio'); await make(owner, 'Mine'); await make(other, 'Theirs') })
  it.each(TABLES)('%s', async (t) => {
    const key = t === 'profiles' ? 'id' : 'user_id', [me, them] = [await idOf(owner), await idOf(other)]
    expect((await anon.from(t).select('*')).error).toBeTruthy()
    for (const [c, id] of [[owner, me], [other, them]]) {
      const { data } = await c.from(t).select('*')
      expect(data.length).toBeGreaterThan(0); expect(new Set(data.map((r) => r[key]))).toEqual(new Set([id]))
    }
    // Knowing the id of someone's row, or their account, changes nothing.
    const { data: [row] } = await other.from(t).select('*')
    expect((await owner.from(t).select('*').eq('id', row.id)).data).toEqual([])
    expect((await owner.from(t).update({ created_at: '2020-01-01T00:00:00Z' }).eq('id', row.id).select()).data).toEqual([])
    expect((await owner.from(t).delete().eq('id', row.id).select()).data).toEqual([])
    expect((await other.from(t).select('*').eq('id', row.id)).data).toEqual([row])
    const { data: [own] } = await owner.from(t).select('*')
    expect((await owner.from(t).update({ [key]: them }).eq('id', own.id).select()).error, 'given away').toBeTruthy()
    if (t === 'profiles') return
    expect((await owner.from(t).upsert({ ...row, [key]: me }).select()).error, 'taken over').toBeTruthy()
    expect((await owner.from(t).insert({ ...own, id: undefined, [key]: them })).error, 'planted').toBeTruthy()
  })
  it('files', async () => {
    expect((await owner.storage.from('studio').upload('a/one.png', png())).error).toBeNull()
    expect((await other.storage.from('studio').upload('a/two.png', png())).error).toBeNull()
    expect((await other.storage.from('studio').createSignedUrls(['a/one.png'], 60)).data[0].signedUrl).toBeFalsy()
    expect((await other.storage.from('studio').download('a/one.png')).error).toBeTruthy()
    expect((await other.storage.from('studio').copy('a/one.png', 'a/taken.png')).error).toBeTruthy()
    expect((await other.storage.from('studio').remove(['a/one.png'])).data).toEqual([])
    expect((await anon.storage.from('studio').upload('a/three.png', png())).error).toBeTruthy()
    expect((await owner.storage.from('studio').createSignedUrls(['a/one.png'], 60)).data[0].signedUrl).toBeTruthy()
    expect((await owner.storage.from('studio').download('a/one.png')).error).toBeNull()
    expect((await fetch(`${be.url}/storage/v1/object/public/studio/a/one.png`)).status).toBe(404)
    expect((await owner.storage.from('studio').copy('a/one.png', 'p/one.png', { destinationBucket: 'portfolio' })).error).toBeNull()
    expect((await fetch(`${be.url}/storage/v1/object/public/portfolio/p/one.png`)).status).toBe(200)
    expect((await other.storage.from('portfolio').remove(['p/one.png'])).data).toEqual([])
  })
  it('lets each of them run a timer', async () => {
    for (const c of [owner, other]) {
      const { data, error } = await c.from('time_entries').insert({ note: 'running' }).select().single()
      expect(error).toBeNull()
      expect((await c.from('time_entries').insert({ note: 'second' })).error.code).toBe('23505')
      await c.from('time_entries').delete().eq('id', data.id)
    }
  })
  it('can be upgraded a second time without handing anyone’s work over', async () => {
    const count = async (c) => (await c.from('projects').select('id')).data.length, before = [await count(owner), await count(other)]
    for (const f of ['20261230000001_a_studio_each', '20270101000002_portfolio_trash']) await be.db.exec(migration(f))
    expect([await count(owner), await count(other)]).toEqual(before)
  })
})

describe('data rules', () => {
  it('allows one running timer, and unlinks children when a collection is removed for good', async () => {
    const { data: p } = await owner.from('projects').insert({ title: 'Temp' }).select().single()
    await owner.from('looks').insert({ project_id: p.id, name: 'Look 1' })
    const { data: t } = await owner.from('tasks').insert({ project_id: p.id, title: 'Cut' }).select().single()
    expect((await owner.from('time_entries').insert({ project_id: p.id })).error).toBeNull()
    expect((await owner.from('time_entries').insert({ project_id: p.id })).error.code).toBe('23505')
    await owner.from('projects').delete().eq('id', p.id)
    expect((await owner.from('looks').select('*').eq('project_id', p.id)).data).toEqual([])
    expect((await owner.from('tasks').select('*').eq('id', t.id).single()).data.project_id).toBeNull()
  })
})

describe('public portfolio', () => {
  it('shows nothing until published, then only that person’s visible pieces', async () => {
    const [me, them] = [await idOf(owner), await idOf(other)]
    await owner.from('portfolio_pieces').delete().eq('title', 'Mine')
    await owner.from('portfolio_pieces').insert([{ title: 'Shown', visible: true }, { title: 'Hidden', visible: false }])
    expect((await anon.rpc('get_public_portfolio', { p_slug: 'ariba' })).data).toBeNull()
    await owner.from('profiles').update({ portfolio_published: true }).eq('id', me)
    const { data } = await anon.rpc('get_public_portfolio', { p_slug: 'ariba' })
    expect(data.pieces.map((x) => x.title)).toEqual(['Shown'])
    expect(JSON.stringify(data)).not.toMatch(/ariba@example/)
    // Two people can't share an address, whatever the capitals.
    expect((await other.from('profiles').update({ portfolio_slug: 'ARIBA' }).eq('id', them)).error.code).toBe('23505')
    await other.from('profiles').update({ portfolio_slug: 'other', portfolio_published: true }).eq('id', them)
    expect((await anon.rpc('get_public_portfolio', { p_slug: 'other' })).data.pieces.map((x) => x.title)).toEqual(['Theirs'])
  })
  it('takes a trashed piece off the page at once, and puts it back when it is restored', async () => {
    const shown = async () => (await anon.rpc('get_public_portfolio', { p_slug: 'ariba' })).data.pieces.map((x) => x.title)
    const mark = async (deleted_at) => expect((await owner.from('portfolio_pieces').update({ deleted_at }).eq('title', 'Shown')).error).toBeNull()
    expect(await shown()).toEqual(['Shown'])
    await mark(new Date().toISOString()); expect(await shown()).toEqual([])
    await mark(null); expect(await shown()).toEqual(['Shown'])
  })
})

describe('closing an account', () => {
  it('takes that person’s work with it and nobody else’s', async () => {
    const mine = (await owner.from('projects').select('id')).data.length
    await be.db.query("delete from auth.users where email = 'other@example.test'")
    expect((await be.db.query('select count(distinct user_id)::int n, count(*)::int total from public.projects')).rows[0]).toEqual({ n: 1, total: mine })
  })
})
