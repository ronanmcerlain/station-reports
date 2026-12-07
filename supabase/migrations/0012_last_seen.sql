-- Presence: when each signed-in user was last active (for "online" on the Users page).
alter table public.profiles add column if not exists last_seen_at timestamptz;

-- Called by the app on each request; writes at most once a minute per user.
create or replace function public.touch_last_seen() returns void
language sql volatile security definer set search_path = public as $$
  update public.profiles set last_seen_at = now()
  where user_id = auth.uid() and (last_seen_at is null or last_seen_at < now() - interval '1 minute');
$$;
revoke all on function public.touch_last_seen() from public, anon;
grant execute on function public.touch_last_seen() to authenticated;
