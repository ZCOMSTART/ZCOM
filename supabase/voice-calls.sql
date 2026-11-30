-- Run once after social-messaging.sql.
begin;

create table public.voice_calls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  caller uuid not null references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  caller_session uuid not null,
  recipient_session uuid,
  offer text not null check (char_length(offer) between 1 and 30000),
  answer text check (char_length(answer) between 1 and 30000),
  status text not null default 'ringing' check (status in ('ringing', 'connecting', 'ended', 'declined')),
  created_at timestamptz not null default now(),
  caller_seen timestamptz not null default now(),
  recipient_seen timestamptz,
  finished_at timestamptz,
  check (caller <> recipient)
);

alter table public.voice_calls enable row level security;
revoke all on public.voice_calls from public, anon, authenticated;

create function public.voice_call_live(c public.voice_calls)
returns boolean language sql stable set search_path = '' as $$
  select case
    when c.status = 'ringing' then c.created_at > now() - interval '60 seconds'
      and c.caller_seen > now() - interval '30 seconds'
    when c.status = 'connecting' then c.caller_seen > now() - interval '30 seconds'
      and c.recipient_seen > now() - interval '30 seconds'
    else false
  end;
$$;
revoke all on function public.voice_call_live(public.voice_calls) from public, anon, authenticated;

create function public.start_voice_call(target_conversation uuid, session_id uuid, call_offer text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.conversations%rowtype; other_user uuid; result uuid;
begin
  if auth.uid() is null or session_id is null or call_offer is null or char_length(call_offer) not between 1 and 30000 then
    raise exception 'Invalid call request.';
  end if;
  select * into c from public.conversations where id = target_conversation;
  if not found or auth.uid() not in (c.first_user, c.second_user) or c.status <> 'accepted' then
    raise exception 'An accepted conversation is required.';
  end if;
  other_user := case when c.first_user = auth.uid() then c.second_user else c.first_user end;
  if not public.are_friends(other_user) then raise exception 'You can only call mutual friends.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(least(auth.uid(), other_user)::text, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(greatest(auth.uid(), other_user)::text, 0));
  if exists (select 1 from public.voice_calls v where
    (v.caller in (auth.uid(), other_user) or v.recipient in (auth.uid(), other_user)) and public.voice_call_live(v)) then
    raise exception 'One of you is already in a call.';
  end if;
  delete from public.voice_calls v where v.created_at < now() - interval '1 day' and not public.voice_call_live(v);
  insert into public.voice_calls (conversation_id, caller, recipient, caller_session, offer)
    values (c.id, auth.uid(), other_user, session_id, call_offer) returning id into result;
  return result;
end;
$$;

create function public.poll_voice_calls(session_id uuid)
returns table (id uuid, conversation_id uuid, caller uuid, recipient uuid, caller_session uuid,
  recipient_session uuid, offer text, answer text, status text, other_name text)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or session_id is null then raise exception 'Sign in to use calls.'; end if;
  update public.voice_calls v set caller_seen = now()
    where v.caller = auth.uid() and v.caller_session = session_id and public.voice_call_live(v);
  update public.voice_calls v set recipient_seen = now()
    where v.recipient = auth.uid() and v.recipient_session = session_id and public.voice_call_live(v);
  return query
    select v.id, v.conversation_id, v.caller, v.recipient, v.caller_session, v.recipient_session,
      v.offer, v.answer, v.status, p.display_name
    from public.voice_calls v
    join public.profiles p on p.id = case when v.caller = auth.uid() then v.recipient else v.caller end
    join public.conversations c on c.id = v.conversation_id
    where ((v.caller = auth.uid() and v.caller_session = session_id)
        or (v.recipient = auth.uid() and (v.status = 'ringing' or v.recipient_session = session_id)))
      and ((public.voice_call_live(v) and c.status = 'accepted' and public.are_friends(p.id))
        or (v.finished_at > now() - interval '1 minute'))
    order by v.created_at desc;
end;
$$;

create function public.answer_voice_call(call_id uuid, session_id uuid, call_answer text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.voice_calls%rowtype;
begin
  if auth.uid() is null or session_id is null or call_answer is null or char_length(call_answer) not between 1 and 30000 then
    raise exception 'Invalid call answer.';
  end if;
  select * into v from public.voice_calls where id = call_id for update;
  if not found or v.recipient <> auth.uid() or v.status <> 'ringing' or not public.voice_call_live(v)
    or not public.are_friends(v.caller)
    or not exists (select 1 from public.conversations c where c.id = v.conversation_id and c.status = 'accepted') then
    raise exception 'Call is no longer available.';
  end if;
  update public.voice_calls set status = 'connecting', answer = call_answer,
    recipient_session = session_id, recipient_seen = now() where id = call_id;
end;
$$;

create function public.finish_voice_call(call_id uuid, session_id uuid, decline boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.voice_calls%rowtype;
begin
  select * into v from public.voice_calls where id = call_id for update;
  if not found or auth.uid() is null or session_id is null or decline is null or not (
    (v.caller = auth.uid() and v.caller_session = session_id)
    or (v.recipient = auth.uid() and (v.recipient_session = session_id or (v.status = 'ringing' and decline)))
  ) then raise exception 'Call is not available in this session.'; end if;
  if v.status in ('ringing', 'connecting') then
    update public.voice_calls set status = case when decline and v.status = 'ringing' then 'declined' else 'ended' end,
      finished_at = now(), offer = '[ended]', answer = null where id = call_id;
  end if;
end;
$$;

revoke all on function public.start_voice_call(uuid, uuid, text), public.poll_voice_calls(uuid),
  public.answer_voice_call(uuid, uuid, text), public.finish_voice_call(uuid, uuid, boolean) from public, anon;
grant execute on function public.start_voice_call(uuid, uuid, text), public.poll_voice_calls(uuid),
  public.answer_voice_call(uuid, uuid, text), public.finish_voice_call(uuid, uuid, boolean) to authenticated;
commit;
