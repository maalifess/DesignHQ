import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createBackend, LOCAL_SETUP_CODE } from '../scripts/local/backend.mjs'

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
let be, owner, stranger, anon
const client = () => createClient(be.url, 'anon', { auth: { persistSession: false, autoRefreshToken: false } })

beforeAll(async () => {
  be = await createBackend({ port: 0, legacySql })
  owner = client(); stranger = client(); anon = client()
  await stranger.auth.signUp({ email: 'stranger@example.test', password: 'pw-stranger' })
  await owner.auth.signUp({ email: 'ariba@example.test', password: 'pw-owner' })
}, 60000)
afterAll(() => be?.close())

describe('claiming the studio', () => {
  it('needs the right code, works once, and cannot be taken over', async () => {
    expect((await anon.rpc('claim_studio', { setup_code: LOCAL_SETUP_CODE })).error).toBeTruthy()
    expect((await stranger.rpc('claim_studio', { setup_code: 'guess' })).error.message).toMatch(/not right/)
    expect((await owner.rpc('studio_status')).data).toEqual({ claimed: false, is_owner: false, offered: false, offered_to: null, welcome: false })
    expect((await owner.rpc('claim_studio', { setup_code: LOCAL_SETUP_CODE })).data).toBe(true)
    expect((await stranger.rpc('claim_studio', { setup_code: LOCAL_SETUP_CODE })).error.message).toMatch(/already has an owner/)
    expect((await owner.rpc('studio_status')).data).toEqual({ claimed: true, is_owner: true, offered: false, offered_to: null, welcome: true })
    expect((await stranger.rpc('studio_status')).data).toEqual({ claimed: true, is_owner: false, offered: false, offered_to: null, welcome: false })
  })
})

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
  it('can be run a second time without harm', async () => {
    for (const f of ['20261228000001_studio_backend', '20261229000001_welcome_and_handover']) await be.db.exec(readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'))
    expect((await owner.from('notes').select('*')).data).toHaveLength(3)
  })
})

describe('only the owner gets in', () => {
  it.each(TABLES)('%s is closed to strangers and signed-out visitors', async (t) => {
    expect((await anon.from(t).select('*')).error).toBeTruthy()
    expect((await stranger.from(t).select('*')).data).toEqual([])
    expect((await owner.from(t).select('*')).error).toBeNull()
  })
  it('refuses writes from anyone else', async () => {
    expect((await stranger.from('projects').insert({ title: 'hack' })).error).toBeTruthy()
    expect((await anon.from('projects').insert({ title: 'hack' })).error).toBeTruthy()
    expect((await stranger.from('projects').update({ title: 'hack' }).neq('title', '').select()).data).toEqual([])
    expect((await stranger.from('projects').delete().neq('title', '').select()).data).toEqual([])
  })
  it('keeps files private', async () => {
    expect((await owner.storage.from('studio').upload('a/one.png', png())).error).toBeNull()
    expect((await stranger.storage.from('studio').upload('a/two.png', png())).error).toBeTruthy()
    expect((await stranger.storage.from('studio').createSignedUrls(['a/one.png'], 60)).data[0].signedUrl).toBeFalsy()
    expect((await owner.storage.from('studio').createSignedUrls(['a/one.png'], 60)).data[0].signedUrl).toBeTruthy()
    expect((await fetch(`${be.url}/storage/v1/object/public/studio/a/one.png`)).status).toBe(404)
    expect((await owner.storage.from('studio').copy('a/one.png', 'p/one.png', { destinationBucket: 'portfolio' })).error).toBeNull()
    expect((await fetch(`${be.url}/storage/v1/object/public/portfolio/p/one.png`)).status).toBe(200)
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
  it('shows nothing until published, and only visible pieces after', async () => {
    const { data: { user } } = await owner.auth.getUser()
    await owner.from('portfolio_pieces').insert([{ title: 'Shown', visible: true }, { title: 'Hidden', visible: false }])
    await owner.from('profiles').update({ portfolio_slug: 'Ariba' }).eq('id', user.id)
    expect((await anon.rpc('get_public_portfolio', { p_slug: 'ariba' })).data).toBeNull()
    await owner.from('profiles').update({ portfolio_published: true }).eq('id', user.id)
    const { data } = await anon.rpc('get_public_portfolio', { p_slug: 'ariba' })
    expect(data.pieces.map((x) => x.title)).toEqual(['Shown'])
    expect(JSON.stringify(data)).not.toMatch(/ariba@example/)
  })
})

describe('welcome', () => {
  it('is asked for until it has been done, and keeps the answers', async () => {
    const { data: { user } } = await owner.auth.getUser()
    expect((await owner.rpc('studio_status')).data.welcome).toBe(true)
    expect((await owner.from('profiles').update({ about: 'nonsense' }).eq('id', user.id)).error).toBeTruthy()
    await owner.from('profiles').update({ about: { makes: ['Dress'] }, onboarded_at: new Date().toISOString() }).eq('id', user.id)
    expect((await owner.rpc('studio_status')).data.welcome).toBe(false)
    expect((await owner.from('profiles').select('*').eq('id', user.id).single()).data.about).toEqual({ makes: ['Dress'] })
  })
})

// Last, because the owner changes here.
describe('giving the studio to another account', () => {
  it('can only be started by the owner', async () => {
    expect((await anon.rpc('offer_studio', { to_email: 'x@example.test' })).error).toBeTruthy()
    expect((await stranger.rpc('offer_studio', { to_email: 'stranger@example.test' })).error.message).toMatch(/Only the owner/)
    expect((await stranger.rpc('accept_studio')).error.message).toMatch(/not been offered/)
    expect((await anon.rpc('accept_studio')).error).toBeTruthy()
    expect((await owner.rpc('offer_studio', { to_email: 'not-an-email' })).error.message).toMatch(/full email/)
    expect((await owner.rpc('offer_studio', { to_email: ' Ariba@example.test ' })).error.message).toMatch(/using now/)
  })
  it('is only visible to the owner and the right person, and can be taken back', async () => {
    expect((await owner.rpc('offer_studio', { to_email: ' Stranger@Example.test ' })).data).toBe('stranger@example.test')
    expect((await owner.rpc('studio_status')).data).toMatchObject({ is_owner: true, offered: false, offered_to: 'stranger@example.test' })
    expect((await stranger.rpc('studio_status')).data).toMatchObject({ is_owner: false, offered: true, offered_to: null })
    expect((await anon.rpc('studio_status')).data).toMatchObject({ offered: false, offered_to: null })
    const other = client(); await other.auth.signUp({ email: 'other@example.test', password: 'pw-other' })
    expect((await other.rpc('studio_status')).data.offered).toBe(false)
    expect((await other.rpc('accept_studio')).error.message).toMatch(/not been offered/)
    expect((await owner.rpc('offer_studio', { to_email: null })).data).toBeNull()
    expect((await stranger.rpc('accept_studio')).error.message).toMatch(/not been offered/)
    expect((await stranger.from('projects').select('*')).data).toEqual([])
  })
  it('needs a confirmed email address', async () => {
    await owner.rpc('offer_studio', { to_email: 'stranger@example.test' })
    await be.db.query("update auth.users set email_confirmed_at = null where email = 'stranger@example.test'")
    expect((await stranger.rpc('studio_status')).data.offered).toBe(false)
    expect((await stranger.rpc('accept_studio')).error.message).toMatch(/not been offered/)
    await be.db.query("update auth.users set email_confirmed_at = now() where email = 'stranger@example.test'")
  })
  it('moves everything across, once, and locks the old owner out', async () => {
    const before = (await owner.from('projects').select('*')).data.length
    expect((await stranger.rpc('accept_studio')).data).toBe(true)
    expect((await stranger.from('projects').select('*')).data).toHaveLength(before)
    expect((await owner.from('projects').select('*')).data).toEqual([])
    expect((await owner.from('projects').insert({ title: 'hack' })).error).toBeTruthy()
    expect((await owner.rpc('accept_studio')).error.message).toMatch(/not been offered/)
    expect((await stranger.rpc('studio_status')).data).toEqual({ claimed: true, is_owner: true, offered: false, offered_to: null, welcome: true })
    expect((await stranger.storage.from('studio').createSignedUrls(['a/one.png'], 60)).data[0].signedUrl).toBeTruthy()
    // Names, notes about herself and welcome answers stay with the person they are about.
    const { data: { user: now } } = await stranger.auth.getUser()
    expect((await stranger.from('profiles').select('id')).data).toEqual([{ id: now.id }])
    // The public page stays up at the same address.
    expect((await anon.rpc('get_public_portfolio', { p_slug: 'ariba' })).data.pieces.map((x) => x.title)).toEqual(['Shown'])
    expect((await be.db.query('select count(*)::int n from private.studio_owner')).rows[0].n).toBe(1)
  })
  it('is not on offer while the studio has no owner', async () => {
    await stranger.rpc('offer_studio', { to_email: 'ariba@example.test' })
    expect((await owner.rpc('studio_status')).data.offered).toBe(true)
    const { rows: [{ user_id }] } = await be.db.query('delete from private.studio_owner returning user_id')
    expect((await owner.rpc('studio_status')).data).toMatchObject({ claimed: false, offered: false })
    await be.db.query('insert into private.studio_owner (user_id) values ($1)', [user_id])
    expect((await owner.rpc('studio_status')).data).toMatchObject({ claimed: true, offered: true })
  })
})
