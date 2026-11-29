-- Run once in the Supabase SQL Editor for an existing project.
alter table public.profiles add column avatar_path text;
grant update (avatar_path) on public.profiles to authenticated;

create table public.private_profile_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  birth_date date not null check (birth_date <= (current_date - interval '13 years')::date)
);

alter table public.private_profile_settings enable row level security;
revoke all on public.private_profile_settings from public, anon, authenticated;
grant select, insert, update on public.private_profile_settings to authenticated;
create policy "Users read their own private settings" on public.private_profile_settings
  for select to authenticated using (auth.uid() = user_id);
create policy "Users create their own private settings" on public.private_profile_settings
  for insert to authenticated with check (auth.uid() = user_id);
create policy "Users update their own private settings" on public.private_profile_settings
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table public.profiles add constraint profiles_avatar_path_owner check (
  avatar_path is null or (split_part(avatar_path, '/', 1) = id::text and split_part(avatar_path, '/', 2) = 'avatars')
);
