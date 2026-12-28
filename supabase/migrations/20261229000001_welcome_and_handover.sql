-- The welcome questions, and a way to give the studio to another account.
-- Still exactly one owner at a time. Only adds things, so the app that is live before this keeps working.

alter table public.profiles
  add column if not exists onboarded_at timestamptz,
  add column if not exists about jsonb not null default '{}'::jsonb;
alter table public.profiles drop constraint if exists profiles_about_is_object;
alter table public.profiles add constraint profiles_about_is_object check (jsonb_typeof(about) = 'object');

-- A profile belongs to the person, not the studio: whoever is given the studio can't read the one before.
drop policy if exists "Studio owner only" on public.profiles;
create policy "Studio owner only" on public.profiles for all to authenticated
  using ((select private.is_owner()) and id = (select auth.uid())) with check ((select private.is_owner()) and id = (select auth.uid()));

-- The one email address the owner has offered the studio to, if any.
create table if not exists private.studio_offer (
  singleton boolean primary key default true check (singleton),
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  offered_at timestamptz not null default now()
);
revoke all on private.studio_offer from public, anon, authenticated;

/* True when the person asking has proved they own the email address the studio was offered to. */
create or replace function private.is_offered() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (
  select 1 from private.studio_offer f join auth.users u on lower(u.email) = f.email
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null) $$;
revoke all on function private.is_offered() from public, anon, authenticated;

create or replace function public.studio_status() returns jsonb
language sql stable security definer set search_path = ''
as $$ select jsonb_build_object(
  'claimed', exists (select 1 from private.studio_owner),
  'is_owner', private.is_owner(),
  'offered', exists (select 1 from private.studio_owner) and not private.is_owner() and private.is_offered(),
  -- Only the owner is told who it has been offered to, and whether she still has the welcome to go through.
  'offered_to', case when private.is_owner() then (select f.email from private.studio_offer f) end,
  'welcome', private.is_owner() and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.onboarded_at is null)) $$;

/* The owner offers the studio to an email address, or takes the offer back by passing null. */
create or replace function public.offer_studio(to_email text) returns text
language plpgsql security definer set search_path = ''
as $$
declare wanted text := nullif(lower(btrim(to_email)), '');
begin
  if not private.is_owner() then raise exception 'Only the owner can do this' using errcode = '42501'; end if;
  if wanted is null then delete from private.studio_offer; return null; end if;
  if wanted !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(wanted) > 254 then raise exception 'That is not a full email address' using errcode = '22023'; end if;
  if exists (select 1 from auth.users u where u.id = (select auth.uid()) and lower(u.email) = wanted) then
    raise exception 'That is the account you are using now' using errcode = '22023';
  end if;
  insert into private.studio_offer (email) values (wanted)
    on conflict (singleton) do update set email = excluded.email, offered_at = now();
  return wanted;
end $$;

/* The person it was offered to takes it. Everything in the studio goes with it, and the previous owner is locked out. */
create or replace function public.accept_studio() returns boolean
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid()); was uuid; old public.profiles;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  -- Locks the owner's row, so two of these at once can't both go through.
  select o.user_id into was from private.studio_owner o for update;
  if was = uid then return true; end if;
  if was is null or not private.is_offered() then raise exception 'This studio has not been offered to you' using errcode = '42501'; end if;

  -- The public page belongs to the studio, so it moves; names and the welcome answers belong to the person, so they don't.
  select * into old from public.profiles p where p.id = was;
  update public.profiles set portfolio_slug = null, portfolio_published = false where id = was;
  insert into public.profiles (id, units, currency, week_starts_on, portfolio_slug, portfolio_title, portfolio_bio, portfolio_email, portfolio_instagram, portfolio_published)
    values (uid, coalesce(old.units, 'cm'), coalesce(old.currency, 'PKR'), coalesce(old.week_starts_on, 1), old.portfolio_slug, old.portfolio_title, old.portfolio_bio, old.portfolio_email, old.portfolio_instagram, coalesce(old.portfolio_published, false))
    on conflict (id) do update set portfolio_slug = excluded.portfolio_slug, portfolio_title = excluded.portfolio_title, portfolio_bio = excluded.portfolio_bio,
      portfolio_email = excluded.portfolio_email, portfolio_instagram = excluded.portfolio_instagram, portfolio_published = excluded.portfolio_published;
  update private.studio_owner set user_id = uid, claimed_at = now();
  delete from private.studio_offer;
  return true;
end $$;

revoke all on function public.studio_status() from public;
revoke all on function public.offer_studio(text) from public, anon;
revoke all on function public.accept_studio() from public, anon;
grant execute on function public.studio_status() to anon, authenticated;
grant execute on function public.offer_studio(text) to authenticated;
grant execute on function public.accept_studio() to authenticated;

notify pgrst, 'reload schema';
