-- Deleted portfolio pieces go to the trash first, like everything else.
-- Apply this before the app that uses it goes live. The app from before keeps working after it.

alter table public.portfolio_pieces add column if not exists deleted_at timestamptz;

-- The same as before, except that a piece in the trash is no longer on the public page.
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
      from public.portfolio_pieces x where x.user_id = p.id and x.visible and x.deleted_at is null), '[]'::jsonb))
  from public.profiles p
  where p.portfolio_published and lower(p.portfolio_slug) = lower(btrim(p_slug))
$$;
revoke all on function public.get_public_portfolio(text) from public;
grant execute on function public.get_public_portfolio(text) to anon, authenticated;

notify pgrst, 'reload schema';
