-- A studio each: anyone can sign up, and every account has a private studio of its own.
-- Everything made so far stays with the account that owns the studio now.

do $$
declare
  t text; x record; keeper uuid;
begin
  -- Only the first run finds this table here. Later there are other people's rows, which must never be handed to one person.
  if to_regclass('private.studio_owner') is not null then
    execute 'select user_id from private.studio_owner' into keeper;
  end if;

  foreach t in array array['projects','looks','sketches','patterns','notes','deadlines','tasks','time_entries','moodboards','inspiration','materials','fit_profiles','portfolio_pieces'] loop
    execute format('alter table public.%I add column if not exists user_id uuid', t);
    -- The first version of the app had this column on some tables, tied to the profile instead of the account.
    for x in select c.conname from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attname = 'user_id'
             where c.conrelid = format('public.%I', t)::regclass and c.contype = 'f' and c.conkey = array[a.attnum] loop
      execute format('alter table public.%I drop constraint %I', t, x.conname);
    end loop;
    if keeper is not null then
      -- Without the trigger, so nothing looks as if it was edited today.
      execute format('alter table public.%I disable trigger touch_updated_at', t);
      execute format('update public.%I set user_id = $1 where user_id is distinct from $1', t) using keeper;
      execute format('alter table public.%I enable trigger touch_updated_at', t);
    end if;
    execute format('alter table public.%I add constraint %I foreign key (user_id) references auth.users (id) on delete cascade', t, t || '_user_id_fkey');
    -- Stops here if there is work that belongs to nobody, instead of hiding it.
    execute format('alter table public.%I alter column user_id set default auth.uid(), alter column user_id set not null', t);
    execute format('create index if not exists %I on public.%I (user_id)', t || '_user_id_idx', t);
  end loop;

  -- ── Who can see what ───────────────────────────────────────────────────────
  foreach t in array array['profiles','projects','looks','sketches','patterns','notes','deadlines','tasks','time_entries','moodboards','inspiration','materials','fit_profiles','portfolio_pieces'] loop
    for x in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', x.policyname, t);
    end loop;
    execute format('create policy "Own studio only" on public.%I for all to authenticated using (%2$I = (select auth.uid())) with check (%2$I = (select auth.uid()))', t, case t when 'profiles' then 'id' else 'user_id' end);
  end loop;

  -- Storage writes down who uploaded each file.
  if keeper is not null and exists (select 1 from storage.objects o where o.bucket_id in ('studio','portfolio') and o.owner_id is distinct from keeper::text) then
    update storage.objects set owner_id = keeper::text where bucket_id in ('studio','portfolio') and owner_id is distinct from keeper::text;
  end if;
end $$;

drop policy if exists "Studio owner manages files" on storage.objects;
drop policy if exists "Own files only" on storage.objects;
create policy "Own files only" on storage.objects for all to authenticated
  using (bucket_id in ('studio','portfolio') and owner_id = (select auth.uid())::text)
  with check (bucket_id in ('studio','portfolio') and owner_id = (select auth.uid())::text);

-- One running timer for each person, not one for everybody.
drop index if exists public.time_entries_one_running;
create unique index if not exists time_entries_one_running_each on public.time_entries (user_id) where ended_at is null;

-- ── Functions the app calls ──────────────────────────────────────────────────
/* Called after signing in. Makes the person's profile the first time, and says whether they still have the welcome to go through. */
create or replace function public.open_studio() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  insert into public.profiles (id) values (uid) on conflict (id) do nothing;
  return jsonb_build_object('welcome', (select p.onboarded_at is null from public.profiles p where p.id = uid));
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
      from public.portfolio_pieces x where x.user_id = p.id and x.visible), '[]'::jsonb))
  from public.profiles p
  where p.portfolio_published and lower(p.portfolio_slug) = lower(btrim(p_slug))
$$;

/* Only for browser tabs still open on the version before this one. Safe to drop once those are gone. */
create or replace function public.studio_status() returns jsonb
language sql stable security definer set search_path = ''
as $$ select jsonb_build_object('claimed', true, 'is_owner', (select auth.uid()) is not null, 'offered', false, 'offered_to', null,
  'welcome', exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.onboarded_at is null)) $$;

revoke all on function public.open_studio() from public, anon;
grant execute on function public.open_studio() to authenticated;

-- ── What the single owner needed ─────────────────────────────────────────────
drop function if exists public.claim_studio(text, text);
drop function if exists public.offer_studio(text);
drop function if exists public.accept_studio();
drop function if exists private.is_offered();
drop function if exists private.is_owner();
drop table if exists private.studio_offer;
drop table if exists private.studio_setup;
do $$ begin
  if to_regclass('private.studio_owner') is not null then
    alter table private.studio_owner set schema archive; -- a record of who had it
  end if;
end $$;
revoke usage on schema private from authenticated;

notify pgrst, 'reload schema';
