"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

const REFRESH_MS = 10000;

async function openConversation(id, router, notify) {
  const { data, error } = await supabase.rpc("start_conversation", { other_user: id });
  if (error) notify(`Could not open conversation: ${error.message}`, "error");
  else router.push(`/?chat=${data}`);
}

function usePolling(load) {
  useEffect(() => {
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);
}

export function NotificationLink({ user, Bell }) {
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState(null);
  const request = useRef(0);
  const load = useCallback(async () => {
    const current = ++request.current;
    if (!user || !supabase) { setUnread(0); setError(null); return; }
    const { count, error: resultError } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("read_at", null).neq("kind", "spam");
    if (current !== request.current) return;
    if (resultError) setError(resultError.message);
    else { setUnread(count); setError(null); }
  }, [user?.id]);
  usePolling(load);
  return <Link href="/?notifications=1" className="theme-button notification-button" aria-label={error ? `Notifications unavailable: ${error}` : `Notifications${unread ? `, ${unread} unread` : ""}`} title={error ? `Could not load notifications: ${error}` : "Notifications"}>
    <Bell size={19} />{unread > 0 && <span className="notification-badge">{unread > 99 ? "99+" : unread}</span>}{error && <span className="notification-error" aria-hidden="true">!</span>}
  </Link>;
}

export function Notifications({ user, notify }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [spam, setSpam] = useState(false);
  const [limit, setLimit] = useState(100);
  const request = useRef(0);
  const load = useCallback(async () => {
    const current = ++request.current;
    let query = supabase.from("notifications")
      .select("id, kind, post_id, conversation_id, created_at, read_at, profiles!notifications_actor_id_fkey(display_name)")
      .eq("user_id", user.id);
    query = spam ? query.eq("kind", "spam") : query.neq("kind", "spam");
    const { data, error: resultError } = await query.order("created_at", { ascending: false }).limit(limit);
    if (current !== request.current) return;
    if (resultError) setError(resultError.message);
    else { setItems(data); setError(null); }
  }, [user.id, spam, limit]);
  usePolling(load);

  async function markRead(item) {
    if (item.read_at) return;
    const { error: resultError } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", item.id);
    if (resultError) notify(`Could not mark notification as read: ${resultError.message}`, "error");
    else setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, read_at: new Date().toISOString() } : entry));
  }

  const visible = items?.filter((item) => (item.kind === "spam") === spam);
  return <>
    <div className="page-heading"><div><p className="overline">ZCOM / ACTIVITY</p><h1>Notifications</h1></div></div>
    <div className="social-tabs"><button type="button" className="outline-button" aria-pressed={!spam} onClick={() => setSpam(false)}>Notifications</button><button type="button" className="outline-button" aria-pressed={spam} onClick={() => setSpam(true)}>Spam</button></div>
    {error ? <div className="empty-state">Could not load notifications: {error} <button className="text-button" onClick={load}>Try again</button></div>
      : !items ? <div className="page-loading">Loading notifications...</div>
      : !visible.length ? <div className="empty-state">{spam ? "No spam messages." : "No notifications yet."}</div>
      : <><div className="feed">{visible.map((item) => {
        const label = item.kind === "like" ? "liked your post" : item.kind === "comment" ? "commented on your post" : item.kind === "message_request" ? "sent a message request" : item.kind === "spam" ? "sent a spam message" : "sent you a message";
        const href = item.post_id ? `/?post=${item.post_id}` : `/?chat=${item.conversation_id}`;
        return <Link className={`social-item${item.read_at ? "" : " unread"}`} href={href} key={item.id} onClick={() => markRead(item)}>
          <span><strong>{item.profiles?.display_name || "User"}</strong> {label}</span><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString("en-GB")}</time>
        </Link>;
      })}</div>{visible.length === limit && <button className="outline-button" onClick={() => setLimit((current) => current + 100)}>Load more</button>}</>}
  </>;
}

export function Friends({ user, notify, router }) {
  const [friends, setFriends] = useState(null);
  const [conversations, setConversations] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const request = useRef(0);
  const load = useCallback(async () => {
    const current = ++request.current;
    const [friendsResult, conversationsResult] = await Promise.all([
      supabase.rpc("list_friends"),
      supabase.from("conversations").select("id, first_user, second_user, initiator, status, first:profiles!conversations_first_user_fkey(display_name), second:profiles!conversations_second_user_fkey(display_name)").order("created_at", { ascending: false }),
    ]);
    if (current !== request.current) return;
    const resultError = friendsResult.error || conversationsResult.error;
    if (resultError) setError(resultError.message);
    else {
      setFriends(friendsResult.data);
      setConversations(conversationsResult.data.filter((conversation) => conversation.status === "accepted" || conversation.initiator === user.id));
      setError(null);
    }
  }, [user.id]);
  usePolling(load);
  async function start(id) {
    setBusy(id);
    await openConversation(id, router, notify);
    setBusy(null);
  }
  return <>
    <div className="page-heading"><div><p className="overline">ZCOM / CONNECTIONS</p><h1>Friends</h1><p>People who follow each other.</p></div></div>
    {error ? <div className="empty-state">Could not load friends: {error} <button className="text-button" onClick={load}>Try again</button></div>
      : !friends ? <div className="page-loading">Loading friends...</div>
      : <>
        <h2>Conversations</h2>
        {!conversations.length ? <div className="empty-state">No conversations yet.</div> : <div className="feed">{conversations.map((conversation) => <Link className="social-item" key={conversation.id} href={`/?chat=${conversation.id}`}>{(conversation.first_user === user.id ? conversation.second : conversation.first)?.display_name || "User"}{conversation.status !== "accepted" && <span className="muted">Pending</span>}</Link>)}</div>}
        <h2>Friends</h2>
        {!friends.length ? <div className="empty-state">Mutual follows appear here as friends.</div>
          : <div className="feed">{friends.map((friend) => <div className="social-item" key={friend.id}><Link href={`/?profil=${friend.id}`}>{friend.display_name}</Link><button className="outline-button" disabled={busy !== null} onClick={() => start(friend.id)}>{busy === friend.id ? "Opening..." : "Message"}</button></div>)}</div>}
      </>}
  </>;
}

export function FriendMessageButton({ user, profileId, followVersion, router, notify }) {
  const [result, setResult] = useState(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setResult(null);
    if (!supabase || !user?.id || !profileId || user.id === profileId) return () => { active = false; };
    supabase.rpc("are_friends", { other_user: profileId }).then(({ data, error }) => {
      if (active) setResult({ userId: user.id, profileId, friend: data, error });
    });
    return () => { active = false; };
  }, [user?.id, profileId, followVersion, version]);

  if (!result || result.userId !== user?.id || result.profileId !== profileId) return null;
  if (result.error) return <p className="profile-friend-error">Could not check friendship: {result.error.message} <button className="text-button" onClick={() => setVersion((current) => current + 1)}>Try again</button></p>;
  if (!result.friend) return null;
  return <button className="outline-button" disabled={busy} onClick={async () => {
    setBusy(true);
    await openConversation(profileId, router, notify);
    setBusy(false);
  }}>{busy ? "Opening..." : "Message"}</button>;
}

export function Chat({ user, profile, Avatar, conversationId, notify }) {
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState(null);
  const [friend, setFriend] = useState(false);
  const [other, setOther] = useState(null);
  const [error, setError] = useState(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [limit, setLimit] = useState(100);
  const request = useRef(0);
  const messageList = useRef(null);
  const followLatest = useRef(true);
  const load = useCallback(async () => {
    const current = ++request.current;
    const result = await supabase.from("conversations").select("id, first_user, second_user, initiator, status").eq("id", conversationId).maybeSingle();
    if (current !== request.current) return;
    if (result.error || !result.data) { setError(result.error?.message || "Conversation not found."); return; }
    const c = result.data;
    const otherId = c.first_user === user.id ? c.second_user : c.first_user;
    const [posts, profile, friendship] = await Promise.all([
      supabase.from("messages").select("id, sender_id, content, created_at").eq("conversation_id", c.id).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit),
      supabase.from("profiles").select("id, display_name, avatar_path").eq("id", otherId).maybeSingle(),
      supabase.rpc("are_friends", { other_user: otherId }),
    ]);
    if (current !== request.current) return;
    const failure = posts.error || profile.error || friendship.error;
    if (failure) { setError(failure.message); return; }
    const list = messageList.current;
    followLatest.current = !list || list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    setConversation(c); setMessages(posts.data.reverse()); setOther(profile.data); setFriend(friendship.data); setError(null);
  }, [conversationId, user.id, version, limit]);
  usePolling(load);
  useEffect(() => {
    if (followLatest.current && messageList.current) messageList.current.scrollTop = messageList.current.scrollHeight;
  }, [messages]);
  async function send(event) {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    const { error: resultError } = await supabase.rpc("send_message", { target_conversation: conversationId, message_content: text.trim() });
    if (resultError) notify(`Could not send message: ${resultError.message}`, "error");
    else { setText(""); setVersion((current) => current + 1); }
    setBusy(false);
  }
  async function respond(accept) {
    setBusy(true);
    const { error: resultError } = await supabase.rpc("respond_to_message_request", { target_conversation: conversationId, accept_request: accept });
    if (resultError) notify(`Could not update message request: ${resultError.message}`, "error");
    else setVersion((current) => current + 1);
    setBusy(false);
  }
  const isRecipient = conversation && conversation.initiator !== user.id;
  const waiting = isRecipient && conversation.status !== "accepted";
  return <>
    <div className="page-heading"><div><p className="overline">ZCOM / MESSAGES</p><h1>{other?.display_name || "Conversation"}</h1></div>
      {conversation && friend && conversation.status === "accepted" && <button className="outline-button" type="button" onClick={() => {
        window.top.postMessage({ type: "zcom-start-voice-call", conversationId }, window.location.origin);
      }}>Voice call</button>}
    </div>
    {error ? <div className="empty-state">Could not load conversation: {error} <button className="text-button" onClick={load}>Try again</button></div>
      : !conversation || !messages ? <div className="page-loading">Loading conversation...</div> : <>
        {!friend && <p className="social-notice">You are no longer mutual friends. Your message history is available, but messaging is disabled.</p>}
        {waiting && <div className="social-notice"><p>{conversation.status === "spam" ? "This conversation is in spam." : "Accept this message request?"}</p>
          <button className="outline-button" disabled={busy || !friend} onClick={() => respond(true)}>Accept</button>{" "}
          {conversation.status === "pending" && <button className="outline-button" disabled={busy || !friend} onClick={() => respond(false)}>Move to spam</button>}</div>}
        {!isRecipient && conversation.status !== "accepted" && <p className="social-notice">Waiting for the other person to accept this conversation.</p>}
        {messages.length === limit && <button className="outline-button" onClick={() => setLimit((current) => current + 100)}>Load earlier messages</button>}
        <div className="conversation-panel">
          <div ref={messageList} className="message-list" aria-label="Messages">
            {messages.map((message) => {
              const own = message.sender_id === user.id;
              const sender = own ? profile : other;
              const name = sender?.display_name || (own ? "You" : "User");
              return <div key={message.id} className={`message-row${own ? " own" : ""}`}>
                <Link href={`/?profil=${message.sender_id}`} aria-label={`Profile: ${name}`}><Avatar name={name} path={sender?.avatar_path} /></Link>
                <div className="message-entry"><div className="message-meta"><span>{name}</span><time dateTime={message.created_at}>{new Date(message.created_at).toLocaleString("en-GB")}</time></div><div className="message-bubble"><p>{message.content}</p></div></div>
              </div>;
            })}
          </div>
          <form className="message-form" onSubmit={send}><textarea aria-label="Message" value={text} onChange={(event) => setText(event.target.value)} maxLength={2000} disabled={!friend || waiting || busy} placeholder="Write a message..." /><button className="primary-button" disabled={!friend || waiting || busy || !text.trim()}>Send</button></form>
        </div>
      </>}
  </>;
}
