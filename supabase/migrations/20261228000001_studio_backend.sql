-- Ariba's Atelier: single-owner backend.
-- Nothing is deleted: every existing table is first copied into the unexposed "archive" schema.
-- Every table is readable and writable only by the studio owner.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create schema if not exists archive;
revoke all on schema archive from public, anon, authenticated;
do $$
declare t text;
begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    if to_regclass(format('archive.%I', 'before_2026_12_28_' || t)) is null then
      execute format('create table archive.%I as table public.%I', 'before_2026_12_28_' || t, t);
    end if;
  end loop;
end $$;

-- ── Ownership ────────────────────────────────────────────────────────────────
create table if not exists private.studio_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  claimed_at timestamptz not null default now()
);

create table if not exists private.studio_setup (
  singleton boolean primary key default true check (singleton),
  code_sha256 text not null
);

create or replace function private.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from private.studio_owner o where o.user_id = (select auth.uid())) $$;
revoke all on function private.is_owner() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_owner() to authenticated;

create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

create or replace function private.try_date(t text) returns date
language plpgsql stable set search_path = ''
as $$ begin
  if t is null or btrim(t) = '' then return null; end if;
  return t::date;
exception when others then return null; end $$;

-- ── Base tables (for a fresh database; no-ops where they already exist) ──────
create table if not exists public.profiles (id uuid primary key default gen_random_uuid(), created_at timestamptz default now());
create table if not exists public.projects (id uuid primary key default gen_random_uuid(), title text not null, created_at timestamptz default now());
create table if not exists public.sketches (id uuid primary key default gen_random_uuid(), title text not null default 'Untitled sketch', created_at timestamptz default now());
create table if not exists public.patterns (id uuid primary key default gen_random_uuid(), title text not null, created_at timestamptz default now());
create table if not exists public.notes (id uuid primary key default gen_random_uuid(), title text not null default 'Untitled note', created_at timestamptz default now());
create table if not exists public.deadlines (id uuid primary key default gen_random_uuid(), title text not null, created_at timestamptz default now());

-- ── Profile ──────────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists full_name text,
  add column if not exists display_name text,
  add column if not exists university text,
  add column if not exists program text,
  add column if not exists bio text,
  add column if not exists avatar_path text,
  add column if not exists units text not null default 'cm',
  add column if not exists currency text not null default 'PKR',
  add column if not exists week_starts_on int not null default 1,
  add column if not exists portfolio_slug text,
  add column if not exists portfolio_title text,
  add column if not exists portfolio_bio text,
  add column if not exists portfolio_email text,
  add column if not exists portfolio_instagram text,
  add column if not exists portfolio_published boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();
alter table public.profiles
  alter column full_name drop default, alter column display_name drop default,
  alter column university drop default, alter column bio drop default;
create unique index if not exists profiles_portfolio_slug_key on public.profiles (lower(portfolio_slug)) where portfolio_slug is not null;

-- ── Collections ──────────────────────────────────────────────────────────────
alter table public.projects
  add column if not exists code text,
  add column if not exists category text default 'Project',
  add column if not exists season text,
  add column if not exists description text default '',
  add column if not exists target_date text,
  add column if not exists stage_num int default 1,
  add column if not exists palette jsonb default '[]'::jsonb,
  add column if not exists due_on date,
  add column if not exists cover_path text,
  add column if not exists budget numeric(12,2),
  add column if not exists archived_at timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();
-- "deadline" was the date she picked; "target_date" is often just the old column default.
update public.projects p set due_on = coalesce(private.try_date(to_jsonb(p) ->> 'deadline'), private.try_date(target_date)) where due_on is null;
update public.projects set category = initcap(category) where category in ('assignment','project','mid term','final term','personal','collection','collaboration','competition');
update public.projects set palette = '[]'::jsonb where palette is null or jsonb_typeof(palette) <> 'array';
update public.projects set stage_num = least(greatest(coalesce(stage_num, 1), 1), 9);
update public.projects set description = '' where description is null;
alter table public.projects
  alter column code drop not null, alter column code drop default,
  alter column season drop default, alter column target_date drop default,
  alter column description set default '', alter column description set not null,
  alter column stage_num set default 1, alter column stage_num set not null,
  alter column palette set default '[]'::jsonb, alter column palette set not null,
  alter column category set default 'Project';

-- ── Looks: the line-up inside a collection ───────────────────────────────────
create table if not exists public.looks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null,
  garment_type text not null default '',
  description text not null default '',
  fabric text not null default '',
  construction text not null default '',
  status text not null default 'design' check (status in ('design','toile','cutting','sewing','finished')),
  image_path text,
  measurements jsonb not null default '[]'::jsonb check (jsonb_typeof(measurements) = 'array'),
  position double precision not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── Sketches ─────────────────────────────────────────────────────────────────
alter table public.sketches
  add column if not exists project_id uuid,
  add column if not exists look_id uuid,
  add column if not exists garment_type text default '',
  add column if not exists image_url text,
  add column if not exists image_path text,
  add column if not exists document jsonb,
  add column if not exists notes text not null default '',
  add column if not exists favourite boolean not null default false,
  add column if not exists deleted_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();
alter table public.sketches alter column image_url drop not null;
alter table public.sketches alter column garment_type set default '';

-- ── Patterns ─────────────────────────────────────────────────────────────────
alter table public.patterns
  add column if not exists project_id uuid,
  add column if not exists pattern_no text,
  add column if not exists category text default '',
  add column if not exists description text default '',
  add column if not exists measurements text,
  add column if not exists fabric text,
  add column if not exists notions text,
  add column if not exists image text,
  add column if not exists image_path text,
  add column if not exists file_path text,
  add column if not exists file_name text,
  add column if not exists stage text not null default 'draft',
  add column if not exists seam_allowance_mm numeric(6,2) not null default 10,
  add column if not exists pieces_list jsonb not null default '[]'::jsonb,
  add column if not exists size_chart jsonb,
  add column if not exists deleted_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();
alter table public.patterns alter column updated_at set default now(), alter column pattern_no drop default;

-- ── Notes ────────────────────────────────────────────────────────────────────
alter table public.notes
  add column if not exists project_id uuid,
  add column if not exists collection_id uuid,
  add column if not exists category text default 'General',
  add column if not exists content text,
  add column if not exists look_ref text,
  add column if not exists body text not null default '',
  add column if not exists doc jsonb,
  add column if not exists pinned boolean not null default false,
  add column if not exists deleted_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();
update public.notes n set project_id = collection_id where project_id is null and exists (select 1 from public.projects p where p.id = n.collection_id);
-- Old notes were saved either as plain text or as an editor document. "doc" is the rich text, "body" its plain text for search.
alter table public.notes alter column content drop not null, alter column content drop default, alter column category set default 'General';
update public.notes n set
  doc = case when jsonb_typeof(to_jsonb(n.content)) = 'object' then to_jsonb(n.content) end,
  body = coalesce(case jsonb_typeof(to_jsonb(n.content))
    when 'string' then to_jsonb(n.content) #>> '{}'
    when 'object' then (select string_agg(x #>> '{}', E'\n') from jsonb_path_query(to_jsonb(n.content), 'strict $.**.text') x)
  end, '')
where n.content is not null and n.doc is null and n.body = '';
update public.notes set pinned = false where pinned is null;
alter table public.notes alter column pinned set default false, alter column pinned set not null;

-- ── Planner: dated events (kept in the original "deadlines" table) and tasks ─
alter table public.deadlines
  add column if not exists project_id uuid,
  add column if not exists detail text default '',
  add column if not exists days_left int,
  add column if not exists date text,
  add column if not exists due_on date,
  add column if not exists due_time time,
  add column if not exists kind text not null default 'deadline',
  add column if not exists done boolean not null default false,
  add column if not exists deleted_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();
-- The old app stored "days left" as a fixed number, so anchor it to the day it was saved.
update public.deadlines d
  set due_on = coalesce(private.try_date(to_jsonb(d) ->> 'deadline_date'), private.try_date(date), (created_at at time zone 'utc')::date + coalesce(days_left, 0), current_date)
  where due_on is null;
alter table public.deadlines
  alter column due_on set default current_date, alter column due_on set not null,
  alter column days_left drop default, alter column date drop default;

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete set null,
  title text not null,
  notes text not null default '',
  status text not null default 'todo' check (status in ('todo','doing','done')),
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  due_on date,
  position double precision not null default 0,
  completed_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.time_entries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete set null,
  note text not null default '',
  started_at timestamptz not null default now(),
  ended_at timestamptz check (ended_at is null or ended_at >= started_at),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists time_entries_one_running on public.time_entries ((true)) where ended_at is null;

-- ── Mood boards and inspiration ──────────────────────────────────────────────
create table if not exists public.moodboards (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete set null,
  title text not null,
  description text not null default '',
  background text not null default 'paper',
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  palette jsonb not null default '[]'::jsonb check (jsonb_typeof(palette) = 'array'),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Carry over boards from the first version of the app.
do $$ begin
  if to_regclass('public.mood_boards') is not null then
    insert into public.moodboards (id, project_id, title, created_at)
    select m.id, (select p.id from public.projects p where p.id = m.project_id), coalesce(nullif(btrim(m.name), ''), 'Untitled board'), coalesce(m.created_at, now())
    from public.mood_boards m on conflict (id) do nothing;
  end if;
end $$;

create table if not exists public.inspiration (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete set null,
  title text not null default '',
  image_path text not null,
  source_url text,
  tags text[] not null default '{}',
  palette jsonb not null default '[]'::jsonb check (jsonb_typeof(palette) = 'array'),
  width int,
  height int,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── Materials and budget ─────────────────────────────────────────────────────
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete set null,
  name text not null,
  kind text not null default 'fabric' check (kind in ('fabric','lining','trim','notion','tool','other')),
  status text not null default 'to_buy' check (status in ('to_buy','ordered','in_hand')),
  quantity numeric(12,3) not null default 1 check (quantity >= 0),
  unit text not null default 'm',
  unit_cost numeric(12,2) not null default 0 check (unit_cost >= 0),
  supplier text not null default '',
  url text,
  colour text,
  image_path text,
  notes text not null default '',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── Fit book ─────────────────────────────────────────────────────────────────
create table if not exists public.fit_profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'model' check (kind in ('model','client','dress_form','self')),
  measurements jsonb not null default '{}'::jsonb check (jsonb_typeof(measurements) = 'object'),
  notes text not null default '',
  image_path text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── Portfolio ────────────────────────────────────────────────────────────────
create table if not exists public.portfolio_pieces (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete set null,
  title text not null,
  description text not null default '',
  year int,
  credits text not null default '',
  images jsonb not null default '[]'::jsonb check (jsonb_typeof(images) = 'array'),
  position double precision not null default 0,
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── Links from the original tables. Rows pointing at a missing collection are unlinked first. ──
update public.sketches  t set project_id = null where project_id is not null and not exists (select 1 from public.projects p where p.id = t.project_id);
update public.patterns  t set project_id = null where project_id is not null and not exists (select 1 from public.projects p where p.id = t.project_id);
update public.notes     t set project_id = null where project_id is not null and not exists (select 1 from public.projects p where p.id = t.project_id);
update public.deadlines t set project_id = null where project_id is not null and not exists (select 1 from public.projects p where p.id = t.project_id);

do $$
declare t text;
begin
  foreach t in array array['sketches','patterns','notes','deadlines'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_project_id_fkey');
    execute format('alter table public.%I add constraint %I foreign key (project_id) references public.projects (id) on delete set null', t, t || '_project_id_fkey');
  end loop;
  alter table public.sketches drop constraint if exists sketches_look_id_fkey;
  alter table public.sketches add constraint sketches_look_id_fkey foreign key (look_id) references public.looks (id) on delete set null;
end $$;

-- ── Indexes, updated_at, row level security ──────────────────────────────────
create index if not exists sketches_look_id_idx on public.sketches (look_id);

do $$
declare t text; pol record;
begin
  foreach t in array array['looks','sketches','patterns','notes','deadlines','tasks','time_entries','moodboards','inspiration','materials','portfolio_pieces'] loop
    execute format('create index if not exists %I on public.%I (project_id)', t || '_project_id_idx', t);
  end loop;

  foreach t in array array['profiles','projects','looks','sketches','patterns','notes','deadlines','tasks','time_entries','moodboards','inspiration','materials','fit_profiles','portfolio_pieces'] loop
    for pol in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', pol.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "Studio owner only" on public.%I for all to authenticated using ((select private.is_owner())) with check ((select private.is_owner()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop trigger if exists touch_updated_at on public.%I', t);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- ── Tables the app no longer uses move out of the public API, rows intact ────
do $$
declare t text;
begin
  foreach t in array array['fabrics','mood_board_images','mood_boards','color_palettes','style_guides','fitting_logs','collection_milestones','garment_looks','saved_patterns','collections'] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I set schema archive', t);
      execute format('revoke all on archive.%I from anon, authenticated', t);
    end if;
  end loop;
end $$;
-- Profiles are now created when the studio is claimed, not for every sign-up.
drop function if exists public.handle_new_user() cascade;
drop function if exists public.update_collection_stage_progress(uuid, integer, text);

-- ── Functions the app calls ──────────────────────────────────────────────────
create or replace function public.studio_status() returns jsonb
language sql stable security definer set search_path = ''
as $$ select jsonb_build_object(
  'claimed', exists (select 1 from private.studio_owner),
  'is_owner', exists (select 1 from private.studio_owner o where o.user_id = (select auth.uid()))) $$;

create or replace function public.claim_studio(setup_code text, owner_name text default 'Ariba') returns boolean
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if exists (select 1 from private.studio_owner) then
    if private.is_owner() then return true; end if;
    raise exception 'This studio already has an owner' using errcode = '42501';
  end if;
  if not exists (select 1 from private.studio_setup s
                 where s.code_sha256 = encode(sha256(convert_to(btrim(setup_code), 'UTF8')), 'hex')) then
    raise exception 'That setup code is not right' using errcode = '22023';
  end if;
  insert into private.studio_owner (user_id) values (uid);
  insert into public.profiles (id, display_name, full_name) values (uid, coalesce(nullif(btrim(owner_name), ''), 'Ariba'), coalesce(nullif(btrim(owner_name), ''), 'Ariba'))
    on conflict (id) do nothing;
  delete from private.studio_setup;
  return true;
end $$;

create or replace function public.get_public_portfolio(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'title', coalesce(nullif(p.portfolio_title, ''), p.full_name, p.display_name),
    'name', coalesce(p.full_name, p.display_name),
    'bio', coalesce(p.portfolio_bio, ''),
    'email', p.portfolio_email,
    'instagram', p.portfolio_instagram,
    'university', p.university,
    'pieces', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'description', x.description, 'year', x.year, 'credits', x.credits, 'images', x.images) order by x.position, x.created_at)
      from public.portfolio_pieces x where x.visible), '[]'::jsonb))
  from public.profiles p
  join private.studio_owner o on o.user_id = p.id
  where p.portfolio_published and lower(p.portfolio_slug) = lower(btrim(p_slug))
$$;

revoke all on function public.studio_status() from public;
revoke all on function public.claim_studio(text, text) from public, anon;
revoke all on function public.get_public_portfolio(text) from public;
grant execute on function public.studio_status() to anon, authenticated;
grant execute on function public.claim_studio(text, text) to authenticated;
grant execute on function public.get_public_portfolio(text) to anon, authenticated;

-- ── Image storage: "studio" is private, "portfolio" holds copies she publishes ─
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('studio', 'studio', false, 20971520, array['image/png','image/jpeg','image/webp','image/gif','application/pdf']),
  ('portfolio', 'portfolio', true, 20971520, array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Studio owner manages files" on storage.objects;
create policy "Studio owner manages files" on storage.objects for all to authenticated
  using (bucket_id in ('studio','portfolio') and (select private.is_owner()))
  with check (bucket_id in ('studio','portfolio') and (select private.is_owner()));

-- ── Live sync between her devices ────────────────────────────────────────────
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['profiles','projects','looks','sketches','patterns','notes','deadlines','tasks','time_entries','moodboards','inspiration','materials','fit_profiles','portfolio_pieces'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

notify pgrst, 'reload schema';
