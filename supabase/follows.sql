create table public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create index follows_following_id_idx on public.follows (following_id);

alter table public.follows enable row level security;

revoke all on public.follows from anon, authenticated;
grant select, insert, delete on public.follows to authenticated;

create policy "Users see their own follows" on public.follows for select to authenticated
  using (auth.uid() = follower_id);
create policy "Users follow from their own account" on public.follows for insert to authenticated
  with check (auth.uid() = follower_id);
create policy "Users remove their own follows" on public.follows for delete to authenticated
  using (auth.uid() = follower_id);

create function public.get_follower_count(profile_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from public.follows where following_id = profile_id;
$$;

revoke all on function public.get_follower_count(uuid) from public;
grant execute on function public.get_follower_count(uuid) to anon, authenticated;
