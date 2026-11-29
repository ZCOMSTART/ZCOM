-- Run once in the Supabase SQL Editor for a new project.
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'User' check (char_length(trim(display_name)) between 1 and 50),
  bio text not null default '' check (char_length(bio) <= 160),
  avatar_path text check (avatar_path is null or (split_part(avatar_path, '/', 1) = id::text and split_part(avatar_path, '/', 2) = 'avatars'))
);

create table public.private_profile_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  birth_date date not null check (birth_date <= (current_date - interval '13 years')::date)
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default '' check (char_length(content) <= 500),
  media_path text,
  media_type text check (media_type in ('image', 'video')),
  created_at timestamptz not null default now(),
  check (char_length(trim(content)) > 0 or media_path is not null),
  check ((media_path is null and media_type is null) or (media_path is not null and media_type is not null))
);

create index posts_created_at_idx on public.posts (created_at desc);
create index posts_user_id_idx on public.posts (user_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 300),
  created_at timestamptz not null default now()
);

create index comments_post_id_idx on public.comments (post_id);

create table public.likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (post_id, user_id)
);

create table public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create index follows_following_id_idx on public.follows (following_id);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(trim(reason)) between 1 and 300),
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);

create function public.create_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.create_profile();

insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;

alter table public.profiles enable row level security;
alter table public.private_profile_settings enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.likes enable row level security;
alter table public.follows enable row level security;
alter table public.reports enable row level security;

grant select on public.profiles, public.posts, public.comments, public.likes to anon, authenticated;
grant update (display_name, bio, avatar_path) on public.profiles to authenticated;
revoke all on public.private_profile_settings from public, anon, authenticated;
grant select, insert, update on public.private_profile_settings to authenticated;
grant insert, delete on public.posts, public.comments, public.likes to authenticated;
grant insert on public.reports to authenticated;
revoke all on public.follows from anon, authenticated;
grant select, insert, delete on public.follows to authenticated;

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

create policy "Profiles are public" on public.profiles for select using (true);
create policy "Users edit their own profile" on public.profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users read their own private settings" on public.private_profile_settings
  for select to authenticated using (auth.uid() = user_id);
create policy "Users create their own private settings" on public.private_profile_settings
  for insert to authenticated with check (auth.uid() = user_id);
create policy "Users update their own private settings" on public.private_profile_settings
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Posts are public" on public.posts for select using (true);
create policy "Users create their own posts" on public.posts for insert to authenticated
  with check (
    auth.uid() = user_id
    and (media_path is null or (
      split_part(media_path, '/', 1) = auth.uid()::text
      and exists (select 1 from storage.objects where bucket_id = 'post-media' and name = media_path)
    ))
  );
create policy "Users delete their own posts" on public.posts for delete to authenticated
  using (auth.uid() = user_id);
create policy "Comments are public" on public.comments for select using (true);
create policy "Users create their own comments" on public.comments for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users delete their own comments" on public.comments for delete to authenticated
  using (auth.uid() = user_id);
create policy "Likes are public" on public.likes for select using (true);
create policy "Users create their own likes" on public.likes for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users remove their own likes" on public.likes for delete to authenticated
  using (auth.uid() = user_id);
create policy "Users report posts" on public.reports for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users see their own follows" on public.follows for select to authenticated
  using (auth.uid() = follower_id);
create policy "Users follow from their own account" on public.follows for insert to authenticated
  with check (auth.uid() = follower_id);
create policy "Users remove their own follows" on public.follows for delete to authenticated
  using (auth.uid() = follower_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'post-media', 'post-media', true, 10000000,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime']
);

create policy "Media is public" on storage.objects for select
  using (bucket_id = 'post-media');
create policy "Users upload their own media" on storage.objects for insert to authenticated
  with check (bucket_id = 'post-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users delete their own media" on storage.objects for delete to authenticated
  using (bucket_id = 'post-media' and (storage.foldername(name))[1] = auth.uid()::text);
