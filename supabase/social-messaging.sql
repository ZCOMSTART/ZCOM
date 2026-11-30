-- Run once in the Supabase SQL Editor after follows.sql and profile-settings.sql.
begin;

create table public.message_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  require_approval boolean not null default false
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  first_user uuid not null references public.profiles(id) on delete cascade,
  second_user uuid not null references public.profiles(id) on delete cascade,
  initiator uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('pending', 'accepted', 'spam')),
  created_at timestamptz not null default now(),
  unique (first_user, second_user),
  check (first_user < second_user),
  check (initiator in (first_user, second_user))
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index messages_conversation_created_idx on public.messages (conversation_id, created_at, id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('like', 'comment', 'message', 'message_request', 'spam')),
  post_id uuid references public.posts(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);

alter table public.message_preferences enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
revoke all on public.message_preferences, public.conversations, public.messages, public.notifications from public, anon, authenticated;
grant select, insert, update on public.message_preferences to authenticated;
grant select on public.conversations, public.messages, public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy "Users read their message preferences" on public.message_preferences for select to authenticated using (user_id = auth.uid());
create policy "Users create their message preferences" on public.message_preferences for insert to authenticated with check (user_id = auth.uid());
create policy "Users update their message preferences" on public.message_preferences for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Participants read conversations" on public.conversations for select to authenticated using (auth.uid() in (first_user, second_user));
create policy "Participants read messages" on public.messages for select to authenticated using (
  exists (select 1 from public.conversations c where c.id = conversation_id and auth.uid() in (c.first_user, c.second_user))
);
create policy "Users read their notifications" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "Users mark their notifications" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create function public.are_friends(other_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and auth.uid() <> other_user
    and exists (select 1 from public.follows where follower_id = auth.uid() and following_id = other_user)
    and exists (select 1 from public.follows where follower_id = other_user and following_id = auth.uid());
$$;

create function public.list_friends()
returns table (id uuid, display_name text, avatar_path text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, p.avatar_path
  from public.follows mine
  join public.follows theirs on theirs.follower_id = mine.following_id and theirs.following_id = mine.follower_id
  join public.profiles p on p.id = mine.following_id
  where mine.follower_id = auth.uid()
  order by p.display_name, p.id;
$$;

create function public.start_conversation(other_user uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid;
begin
  if auth.uid() is null or not public.are_friends(other_user) then
    raise exception 'You can only message mutual friends.';
  end if;
  insert into public.conversations (first_user, second_user, initiator, status)
  values (least(auth.uid(), other_user), greatest(auth.uid(), other_user), auth.uid(),
    case when exists (select 1 from public.message_preferences where user_id = other_user and require_approval) then 'pending' else 'accepted' end)
  on conflict (first_user, second_user) do nothing;
  select id into result from public.conversations
  where first_user = least(auth.uid(), other_user) and second_user = greatest(auth.uid(), other_user);
  return result;
end;
$$;

create function public.send_message(target_conversation uuid, message_content text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.conversations%rowtype; recipient uuid; result uuid; notification_kind text;
begin
  select * into c from public.conversations where id = target_conversation for update;
  if not found or auth.uid() is null or auth.uid() not in (c.first_user, c.second_user) then
    raise exception 'Conversation not found.';
  end if;
  recipient := case when c.first_user = auth.uid() then c.second_user else c.first_user end;
  if not public.are_friends(recipient) then raise exception 'You can only message mutual friends.'; end if;
  if c.status <> 'accepted' and c.initiator <> auth.uid() then
    raise exception 'Accept the message request before replying.';
  end if;
  insert into public.messages (conversation_id, sender_id, content) values (c.id, auth.uid(), trim(message_content)) returning id into result;
  notification_kind := case
    when c.status = 'spam' then 'spam'
    when c.status = 'pending' then 'message_request'
    else 'message'
  end;
  insert into public.notifications (user_id, actor_id, kind, conversation_id) values (recipient, auth.uid(), notification_kind, c.id);
  return result;
end;
$$;

create function public.respond_to_message_request(target_conversation uuid, accept_request boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.conversations%rowtype; other_user uuid;
begin
  if accept_request is null then raise exception 'Choose whether to accept the request.'; end if;
  select * into c from public.conversations where id = target_conversation for update;
  if not found or auth.uid() is null or auth.uid() not in (c.first_user, c.second_user) or auth.uid() = c.initiator or c.status not in ('pending', 'spam') then
    raise exception 'Message request not found.';
  end if;
  other_user := c.initiator;
  if not public.are_friends(other_user) then raise exception 'You can only accept requests from mutual friends.'; end if;
  update public.conversations set status = case when accept_request then 'accepted' else 'spam' end where id = c.id;
  update public.notifications set kind = case when accept_request then 'message' else 'spam' end
    where user_id = auth.uid() and conversation_id = c.id and kind in ('message_request', 'spam');
end;
$$;

create function public.notify_post_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner_id uuid;
begin
  select user_id into owner_id from public.posts where id = new.post_id;
  if owner_id is not null and owner_id <> new.user_id then
    insert into public.notifications (user_id, actor_id, kind, post_id)
    values (owner_id, new.user_id, case when tg_table_name = 'likes' then 'like' else 'comment' end, new.post_id);
  end if;
  return new;
end;
$$;
create trigger notify_like after insert on public.likes for each row execute function public.notify_post_activity();
create trigger notify_comment after insert on public.comments for each row execute function public.notify_post_activity();

revoke all on function public.are_friends(uuid), public.list_friends(), public.start_conversation(uuid), public.send_message(uuid, text), public.respond_to_message_request(uuid, boolean), public.notify_post_activity() from public, anon;
grant execute on function public.are_friends(uuid), public.list_friends(), public.start_conversation(uuid), public.send_message(uuid, text), public.respond_to_message_request(uuid, boolean) to authenticated;
commit;
