"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft, ArrowUpRight, Bell, CircleAlert, Heart, ImagePlus, LogIn,
  MessageCircle, Moon, MoreHorizontal, Plus, Search, Send, Sun, Trash2, UserRound, X,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import ProfileSettings from "./profile-settings";
import FloatingWindow from "./floating-window";
import { interpolateRect } from "./window-geometry.mjs";
import { Chat, FriendMessageButton, Friends, NotificationLink, Notifications } from "./social";
import VoiceCalls from "./voice-calls";

const MAX_FILE_SIZE = 10_000_000;
const GOOGLE_ENABLED = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";
const FILE_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

function Avatar({ name = "User", path = null, large = false }) {
  const url = path && supabase ? supabase.storage.from("post-media").getPublicUrl(path).data.publicUrl : null;
  return <span className={`avatar${large ? " avatar-large" : ""}`} aria-hidden="true">{url ? <img src={url} alt="" /> : name.trim().charAt(0).toUpperCase() || "U"}</span>;
}

function Loading({ label = "Loading..." }) {
  return <div className="page-loading" role="status"><span className="loading-spinner" aria-hidden="true" />{label}</div>;
}

function AuthDialog({ close, notify }) {
  const [mode, setMode] = useState("login");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const credentials = { email: String(form.get("email")).trim(), password: String(form.get("password")) };
    const { error, data } = mode === "login"
      ? await supabase.auth.signInWithPassword(credentials)
      : await supabase.auth.signUp({ ...credentials, options: { emailRedirectTo: window.location.origin } });
    setBusy(false);
    if (error) return notify(error.message, "error");
    if (mode === "register" && !data.session) notify("Check your email to confirm your account.");
    else notify(mode === "login" ? "Signed in." : "Account created.");
    close();
  }

  async function googleLogin() {
    setBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      notify(`Could not start Google sign-in: ${error.message}`, "error");
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={close}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="auth-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
        <button className="icon-button modal-close" type="button" onClick={close} aria-label="Close"><X size={20} /></button>
        <div className="brand-mark">z<span>.</span></div>
        <p className="overline">JOIN THE CONVERSATION</p>
        <h2 id="auth-title">{mode === "login" ? "Welcome back." : "Join ZCOM."}</h2>
        <p className="muted">{mode === "login" ? "Sign in to share your thoughts." : "Create an account and find your place."}</p>
        <button className="google-button" type="button" onClick={googleLogin} disabled={busy || !GOOGLE_ENABLED}><strong>G</strong> {GOOGLE_ENABLED ? "Continue with Google" : "Google sign-in coming soon"}</button>
        <div className="divider"><span>or use email</span></div>
        <form className="auth-form" onSubmit={submit}>
          <label>Email address<input name="email" type="email" autoComplete="email" required autoFocus placeholder="you@example.com" /></label>
          <label>Password<input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={6} required placeholder="At least 6 characters" /></label>
          <button className="primary-button wide" disabled={busy}>{busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}</button>
        </form>
        <p className="switch-auth">{mode === "login" ? "Don't have an account?" : "Already have an account?"}{" "}
          <button type="button" onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "Join ZCOM" : "Sign in"}</button>
        </p>
      </section>
    </div>
  );
}

function Post({ post, user, notify, refresh, requestLogin, detail, focusComment }) {
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const commentInput = useRef(null);
  const liked = post.likes.some((like) => like.user_id === user?.id);
  const mediaUrl = post.media_path ? supabase.storage.from("post-media").getPublicUrl(post.media_path).data.publicUrl : null;

  useEffect(() => {
    if (detail && focusComment && user) commentInput.current?.focus();
  }, [detail, focusComment, user]);

  async function toggleLike() {
    if (!user) return requestLogin();
    setBusy(true);
    const result = liked
      ? await supabase.from("likes").delete().eq("post_id", post.id).eq("user_id", user.id)
      : await supabase.from("likes").insert({ post_id: post.id, user_id: user.id });
    if (result.error) notify(result.error.message, "error");
    else await refresh();
    setBusy(false);
  }

  async function addComment(event) {
    event.preventDefault();
    if (!user) return requestLogin();
    if (!comment.trim()) return;
    setBusy(true);
    const { error } = await supabase.from("comments").insert({ post_id: post.id, user_id: user.id, content: comment.trim() });
    if (error) notify(error.message, "error");
    else {
      setComment("");
      await refresh();
    }
    setBusy(false);
  }

  async function report() {
    if (!user) return requestLogin();
    const reason = window.prompt("Why are you reporting this post? (max. 300 characters)");
    if (reason === null) return;
    if (!reason.trim() || reason.trim().length > 300) return notify("Enter a reason for your report (1–300 characters).", "error");
    const { error } = await supabase.from("reports").insert({ post_id: post.id, user_id: user.id, reason: reason.trim() });
    notify(error ? `Could not submit report: ${error.message}` : "Thank you. Your report has been submitted.", error ? "error" : "success");
  }

  async function remove() {
    if (!window.confirm("Delete this post?")) return;
    setBusy(true);
    const { error } = await supabase.from("posts").delete().eq("id", post.id).eq("user_id", user.id);
    if (error) notify(error.message, "error");
    else {
      if (post.media_path) {
        const { error: mediaError } = await supabase.storage.from("post-media").remove([post.media_path]);
        if (mediaError) notify(`Post deleted, but the file could not be deleted: ${mediaError.message}`, "error");
      }
      await refresh();
    }
    setBusy(false);
  }

  const name = post.profiles?.display_name || "User";
  return (
    <article className={detail ? "post" : "post post-preview"}>
      {!detail && <Link className="post-overlay" href={`/?post=${post.id}`} aria-label={`Open post by ${name}`} />}
      <Link href={`/?profil=${post.user_id}`} className="avatar-link" aria-label={`Profile: ${name}`}><Avatar name={name} path={post.profiles?.avatar_path} /></Link>
      <div className="post-body">
        <div className="post-header">
          <div><Link className="post-author" href={`/?profil=${post.user_id}`}>{name}</Link><time className="post-date" dateTime={post.created_at} title="Local time"> · {new Date(post.created_at).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time></div>
          {user?.id === post.user_id
            ? <button className="icon-button" disabled={busy} onClick={remove} aria-label="Delete post"><Trash2 size={17} /></button>
            : <button className="icon-button" onClick={report} aria-label="Report post"><MoreHorizontal size={19} /></button>}
        </div>
        {post.content && <p className="post-text">{post.content}</p>}
        {mediaUrl && (post.media_type === "image"
          ? <img className="post-media" src={mediaUrl} alt="Image attached to post" loading="lazy" />
          : <video className="post-media" src={mediaUrl} controls preload="metadata">Your browser does not support video.</video>)}
        <div className="post-actions">
          <button className={liked ? "action liked" : "action"} onClick={toggleLike} disabled={busy} aria-label={liked ? "Unlike post" : "Like post"} aria-pressed={liked}><Heart size={18} fill={liked ? "currentColor" : "none"} /> {post.likes.length}</button>
          {detail
            ? <button className="action" type="button" onClick={() => commentInput.current?.focus()} aria-label={`Write a comment, ${post.comments.length} comments`}><MessageCircle size={18} /> {post.comments.length}</button>
            : <Link className="action" href={`/?post=${post.id}&comment=1`} aria-label={`View and write comments, ${post.comments.length} comments`}><MessageCircle size={18} /> {post.comments.length}</Link>}
        </div>
        {detail && <div className="comments">
          <h2>Comments</h2>
          {!post.comments.length && <p className="comments-empty">No comments yet.</p>}
          {[...post.comments].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).map((item) => <div className="comment" key={item.id}><Link href={`/?profil=${item.user_id}`} className="post-author">{item.profiles?.display_name || "User"}</Link><p>{item.content}</p></div>)}
          <form className="comment-form" onSubmit={addComment}>
            <input ref={commentInput} aria-label="Comment" placeholder={user ? "Write a comment..." : "Sign in to comment"} value={comment} onChange={(event) => setComment(event.target.value)} maxLength={300} onFocus={() => { if (!user) requestLogin(); }} />
            <button type="submit" className="icon-button" disabled={busy} aria-label="Send comment"><Send size={18} /></button>
          </form>
        </div>}
      </div>
    </article>
  );
}

function SearchResults({ term, type, user, notify, requestLogin }) {
  const [page, setPage] = useState(0);
  const [results, setResults] = useState([]);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++requestId.current;
    setLoading(true);
    setError(null);
    if (!supabase) {
      setError("Supabase settings are missing. Check the project setup instructions.");
      setLoading(false);
      return;
    }
    const pattern = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const query = type === "users"
      ? supabase.from("profiles").select("id, display_name, bio, avatar_path").regexIMatch("display_name", pattern).order("display_name").order("id")
      : supabase.from("posts").select("id, user_id, content, media_path, media_type, created_at, profiles!posts_user_id_fkey(display_name, avatar_path), likes(user_id), comments(id, user_id, content, created_at, profiles!comments_user_id_fkey(display_name))").regexIMatch("content", pattern).order("created_at", { ascending: false }).order("id", { ascending: false });
    const { data, error: queryError } = await query.range(page * 25, page * 25 + 25);
    if (requestId.current !== current) return;
    if (queryError) {
      setError(queryError.message);
      setResults([]);
      setHasNext(false);
    } else {
      setResults(data.slice(0, 25));
      setHasNext(data.length > 25);
    }
    setLoading(false);
  }, [term, type, page]);

  useEffect(() => {
    refresh();
    return () => { requestId.current += 1; };
  }, [refresh]);

  return <>
    <div className="page-heading"><div><p className="overline">ZCOM / SEARCH</p><h1>Search results</h1><p>{type === "users" ? "Users" : "Posts"} matching “{term}”</p></div></div>
    <div className="feed">
      {loading ? <Loading label="Searching..." />
        : error ? <div className="empty-state">Could not search: {error} <button className="outline-button" onClick={refresh}>Try again</button></div>
        : !results.length ? <div className="empty-state">No {type === "users" ? "users" : "posts"} found.</div>
        : type === "users" ? results.map((item) => <Link className="user-result" href={`/?profil=${item.id}`} key={item.id}><Avatar name={item.display_name} path={item.avatar_path} /><span><span className="user-result-name">{item.display_name}</span>{item.bio && <span className="user-result-bio">{item.bio}</span>}</span></Link>)
        : results.map((post) => <Post key={post.id} post={post} user={user} notify={notify} refresh={refresh} requestLogin={requestLogin} />)}
    </div>
    {!loading && !error && (page > 0 || hasNext) && <div className="search-pagination">
      <button className="outline-button" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>Previous</button>
      <span>Page {page + 1}</span>
      <button className="outline-button" disabled={!hasNext} onClick={() => setPage((current) => current + 1)}>Next</button>
    </div>}
  </>;
}

function navigationKey(tab) {
  if (tab.type === "explore") return "explore";
  if (["settings", "notifications", "friends"].includes(tab.type)) return tab.type;
  if (tab.type === "search") return `search:${tab.searchType}:${tab.term}`;
  return `${tab.type}:${tab.id}`;
}

function navigationSlotKey(tab) {
  return tab.window ? `window:${tab.window.id}` : navigationKey(tab);
}

function navigationHref(tab) {
  if (tab.type === "explore") return "/";
  if (tab.type === "settings") return "/?settings=1";
  if (tab.type === "notifications") return "/?notifications=1";
  if (tab.type === "friends") return "/?friends=1";
  const params = new URLSearchParams();
  if (tab.type === "search") {
    params.set("search", tab.term);
    params.set("type", tab.searchType);
  } else {
    params.set(tab.type === "profile" ? "profil" : tab.type === "chat" ? "chat" : "post", tab.id);
  }
  return `/?${params}`;
}

function navigationCardHeight(tab) {
  return tab.type === "post" ? 64 : 48;
}

function navigationLabel(tab) {
  return tab.type === "explore" ? "Explore" : tab.type === "settings" ? "Profile settings" : tab.type === "notifications" ? "Notifications" : tab.type === "friends" ? "Friends" : tab.type === "chat" ? "Messages" : tab.type === "post" ? `${tab.name || "User"}: Post` : tab.type === "profile" ? tab.name || "Profile" : `Search (${tab.searchType === "users" ? "Users" : "Posts"}): ${tab.term}`;
}

function NavigationSidebar({ notify, current }) {
  const router = useRouter();
  const [tabs, setTabs] = useState([{ type: "explore" }]);
  const tabsRef = useRef(tabs);
  const [ready, setReady] = useState(false);
  const [position, setPosition] = useState(0);
  const [desktop, setDesktop] = useState(false);
  const track = useRef(null);
  const stack = useRef(null);
  const drag = useRef(null);
  const [dragVisual, setDragVisual] = useState(null);
  const [dragGhost, setDragGhost] = useState(null);
  const suppressClick = useRef(false);
  const closing = useRef(null);
  const currentKey = navigationKey(current);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 801px)");
    function update() { setDesktop(media.matches); }
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => () => {
    if (drag.current?.frame) cancelAnimationFrame(drag.current.frame);
  }, []);

  useEffect(() => {
    try {
      const savedTabs = window.localStorage.getItem("zcom-navigation-tabs");
      if (savedTabs !== null) {
        const parsed = JSON.parse(savedTabs);
        if (!Array.isArray(parsed)) throw new Error("Invalid saved cards");
        const restored = [{ type: "explore" }];
        for (const tab of parsed) {
          if (!tab || typeof tab !== "object") throw new Error("Invalid saved card");
          let entry;
          if (["explore", "settings", "notifications", "friends"].includes(tab.type)) entry = { type: tab.type };
          else if ((tab.type === "post" || tab.type === "profile" || tab.type === "chat") && typeof tab.id === "string" && tab.id) {
            entry = { type: tab.type, id: tab.id };
            if (typeof tab.name === "string") entry.name = tab.name;
            if (tab.type === "post" && typeof tab.date === "string") entry.date = tab.date;
          } else if (tab.type === "search" && typeof tab.term === "string" && tab.term && (tab.searchType === "posts" || tab.searchType === "users")) {
            entry = { type: "search", term: tab.term, searchType: tab.searchType };
          } else throw new Error("Invalid saved card");
          if (tab.window && tab.type !== "explore") {
            const win = tab.window;
            if (typeof win.id !== "string" || !win.id || !Number.isFinite(win.x) || !Number.isFinite(win.y) ||
                !Number.isFinite(win.z) || typeof win.minimized !== "boolean") throw new Error("Invalid saved window");
            entry.window = { id: win.id, x: win.x, y: win.y, z: win.z, minimized: win.minimized };
            if (win.width !== undefined || win.height !== undefined) {
              if (!Number.isFinite(win.width) || win.width < 260 || !Number.isFinite(win.height) || win.height < 180) throw new Error("Invalid saved window size");
              entry.window.width = win.width;
              entry.window.height = win.height;
            }
          }
          if (entry.type === "explore") {
            const index = restored.findIndex((item) => item.type === "explore");
            restored.splice(index, 1);
          }
          if (!restored.some((item) => navigationSlotKey(item) === navigationSlotKey(entry))) restored.push(entry);
        }
        tabsRef.current = restored;
        setTabs(restored);
      }
      const saved = window.localStorage.getItem("zcom-explore-position");
      if (saved !== null && Number.isFinite(Number(saved))) setPosition(Math.max(0, Math.min(1, Number(saved))));
    } catch {
      notify("Could not read saved navigation cards or their position.", "error");
    }
    setReady(true);
  }, [notify]);

  function updateTabs(next, persist = true) {
    tabsRef.current = next;
    setTabs(next);
    if (persist) {
      try {
        window.localStorage.setItem("zcom-navigation-tabs", JSON.stringify(next));
      } catch {
        notify("Could not save navigation cards.", "error");
        return false;
      }
    }
    return true;
  }

  useEffect(() => {
    if (closing.current && closing.current !== currentKey) closing.current = null;
    if (!ready || closing.current === currentKey) return;
    const existing = tabsRef.current.find((tab) => navigationKey(tab) === currentKey && desktop && tab.window)
      || tabsRef.current.find((tab) => navigationKey(tab) === currentKey);
    if (desktop && current.type !== "explore" && existing?.window) {
      focusWindow(existing.window.id, true);
      router.replace("/");
      return;
    }
    if (!existing) {
      updateTabs([...tabsRef.current, current]);
    } else if ((current.name && current.name !== existing.name) || (current.date && current.date !== existing.date)) {
      updateTabs(tabsRef.current.map((tab) => navigationKey(tab) === currentKey ? { ...tab, ...current } : tab));
    }
  }, [ready, desktop, currentKey, current.name, current.date]);

  function updateWindow(id, changes) {
    updateTabs(tabsRef.current.map((tab) => tab.window?.id === id ? { ...tab, window: { ...tab.window, ...changes } } : tab));
  }

  function focusWindow(id, restore = false) {
    const highest = Math.max(5, ...tabsRef.current.filter((tab) => tab.window).map((tab) => tab.window.z));
    const selected = tabsRef.current.find((tab) => tab.window?.id === id);
    if (selected && (selected.window.z !== highest || (restore && selected.window.minimized))) {
      updateWindow(id, { z: highest + 1, minimized: restore ? false : selected.window.minimized });
    }
  }

  function dockWindow(id) {
    const selected = tabsRef.current.find((tab) => tab.window?.id === id);
    if (!selected) return;
    const { window: _window, ...docked } = selected;
    const key = navigationKey(docked);
    updateTabs(tabsRef.current.filter((tab) => tab === selected || tab.window || navigationKey(tab) !== key)
      .map((tab) => tab === selected ? docked : tab));
  }

  function closeWindow(id) {
    updateTabs(tabsRef.current.filter((tab) => tab.window?.id !== id));
  }

  function navigateWindow(id, tab) {
    if (!tab || typeof tab !== "object") return;
    let next;
    if (tab.type === "explore") { closeWindow(id); return; }
    if (["settings", "notifications", "friends"].includes(tab.type)) next = { type: tab.type };
    else if ((tab.type === "post" || tab.type === "profile" || tab.type === "chat") && typeof tab.id === "string" && tab.id) {
      next = { type: tab.type, id: tab.id };
      if (typeof tab.name === "string") next.name = tab.name;
      if (tab.type === "post" && typeof tab.date === "string") next.date = tab.date;
    } else if (tab.type === "search" && typeof tab.term === "string" && tab.term && (tab.searchType === "users" || tab.searchType === "posts")) {
      next = { type: "search", term: tab.term, searchType: tab.searchType };
    } else return;
    const selected = tabsRef.current.find((item) => item.window?.id === id);
    if (!selected) return;
    if (navigationKey(selected) === navigationKey(next) && !next.name && selected.name) next.name = selected.name;
    if (navigationKey(selected) === navigationKey(next) && !next.date && selected.date) next.date = selected.date;
    if (navigationKey(selected) === navigationKey(next) && selected.name === next.name && selected.date === next.date) return;
    updateTabs(tabsRef.current.map((item) => item.window?.id === id ? { ...next, window: item.window } : item));
  }

  function ensureCardVisible(key) {
    if (!track.current) return;
    const card = [...track.current.querySelectorAll("[data-navigation-key]")].find((item) => item.dataset.navigationKey === key);
    if (!card) return;
    const bounds = track.current.getBoundingClientRect();
    const cardBounds = card.getBoundingClientRect();
    if (cardBounds.top < bounds.top) track.current.scrollTop -= bounds.top - cardBounds.top;
    else if (cardBounds.bottom > bounds.bottom) track.current.scrollTop += cardBounds.bottom - bounds.bottom;
  }

  useEffect(() => {
    const currentTab = tabsRef.current.find((tab) => navigationKey(tab) === currentKey && (!desktop || !tab.window));
    if (ready && currentTab) ensureCardVisible(navigationSlotKey(currentTab));
  }, [ready, desktop, currentKey, tabs.length]);

  function savePosition(value) {
    setPosition(value);
    try {
      window.localStorage.setItem("zcom-explore-position", String(value));
    } catch {
      notify("Could not save the Explore card position.", "error");
    }
  }

  function reorderCard(top) {
    const original = desktop ? drag.current.originalTabs.filter((tab) => !tab.window) : drag.current.originalTabs;
    const startIndex = original.findIndex((tab) => navigationSlotKey(tab) === drag.current.key);
    const center = top + drag.current.height / 2;
    let targetIndex = startIndex;
    let slot = 0;
    original.forEach((tab, index) => {
      const cardHeight = navigationCardHeight(tab);
      if (index < startIndex && center < slot + cardHeight) targetIndex = Math.min(targetIndex, index);
      if (index > startIndex && center > slot) targetIndex = index;
      slot += cardHeight + 4;
    });
    const visible = desktop ? tabsRef.current.filter((tab) => !tab.window) : tabsRef.current;
    const others = visible.filter((tab) => navigationSlotKey(tab) !== drag.current.key);
    const moving = visible.find((tab) => navigationSlotKey(tab) === drag.current.key);
    others.splice(targetIndex, 0, moving);
    if (others.some((tab, i) => navigationSlotKey(tab) !== navigationSlotKey(visible[i]))) {
      let index = 0;
      updateTabs(tabsRef.current.map((tab) => desktop && tab.window ? tab : others[index++]), false);
    }
  }

  function updateDraggedCard(y) {
    if (!drag.current || !stack.current) return;
    const bounds = stack.current.getBoundingClientRect();
    const top = Math.max(0, Math.min(bounds.height - drag.current.height, y - drag.current.offset - bounds.top));
    drag.current.top = top;
    drag.current.card.style.top = `${top}px`;
    setDragVisual(drag.current.key);
    reorderCard(top);
  }

  function moveCard(event) {
    if (!drag.current || !track.current) return;
    if (!drag.current.moved && Math.hypot(event.clientX - drag.current.startX, event.clientY - drag.current.startY) < 5) return;
    drag.current.moved = true;
    const bounds = track.current.getBoundingClientRect();
    if (desktop && ["post", "notifications", "chat"].includes(drag.current.type)) {
      drag.current.left = event.clientX - drag.current.offsetX;
      drag.current.detach = drag.current.left + drag.current.width / 2 < bounds.left;
      if (drag.current.left < bounds.left) {
        if (drag.current.frame) cancelAnimationFrame(drag.current.frame);
        drag.current.frame = null;
        drag.current.ghostY = event.clientY - drag.current.offset;
        const topbar = document.querySelector(".topbar").getBoundingClientRect().bottom;
        const valid = event.clientY >= topbar && event.clientY < window.innerHeight && event.clientX >= 0;
        const progress = valid ? Math.min(1, (bounds.left - drag.current.left) / (drag.current.width / 2)) : 0;
        const card = { x: drag.current.left, y: drag.current.ghostY, width: drag.current.width, height: drag.current.height };
        const target = {
          x: Math.max(0, Math.min(event.clientX - 160, window.innerWidth - 120)),
          y: Math.max(topbar, Math.min(event.clientY - 20, window.innerHeight - 48)),
          width: Math.min(520, window.innerWidth - (window.innerWidth <= 1200 ? 220 : 280)),
          height: Math.max(180, 44 + Math.min(window.innerHeight * .65, 600)),
        };
        setDragGhost({ ...interpolateRect(card, target, progress), progress, label: drag.current.label, date: drag.current.date, topbar, sidebar: window.innerWidth - bounds.left });
        setDragVisual(drag.current.key);
        return;
      }
      setDragGhost(null);
    }
    if ((desktop ? tabsRef.current.filter((tab) => !tab.window) : tabsRef.current).length === 1) {
      const available = Math.max(0, bounds.height - 48);
      const next = available ? Math.max(0, Math.min(1, (event.clientY - bounds.top - drag.current.offset) / available)) : 0;
      drag.current.position = next;
      setDragVisual(drag.current.key);
      setPosition(next);
      return;
    }
    drag.current.y = event.clientY;
    drag.current.direction = event.clientY < bounds.top + 32 ? -1 : event.clientY > bounds.bottom - 32 ? 1 : 0;
    updateDraggedCard(event.clientY);
    if (drag.current.direction && !drag.current.frame) {
      const scroll = () => {
        if (!drag.current || !track.current) return;
        if (!drag.current.direction) { drag.current.frame = null; return; }
        const previous = track.current.scrollTop;
        track.current.scrollTop += drag.current.direction * 12;
        if (previous !== track.current.scrollTop) updateDraggedCard(drag.current.y);
        drag.current.frame = requestAnimationFrame(scroll);
      };
      drag.current.frame = requestAnimationFrame(scroll);
    }
  }

  function cancelDrag() {
    if (!drag.current) return;
    if (drag.current.frame) cancelAnimationFrame(drag.current.frame);
    setPosition(drag.current.original);
    const currentTabs = tabsRef.current;
    const originalKeys = new Set(drag.current.originalTabs.map(navigationSlotKey));
    const restored = drag.current.originalTabs.map((tab) => currentTabs.find((item) => navigationSlotKey(item) === navigationSlotKey(tab))).filter(Boolean);
    updateTabs([...restored, ...currentTabs.filter((tab) => !originalKeys.has(navigationSlotKey(tab)))], false);
    setDragVisual(null);
    setDragGhost(null);
    drag.current = null;
  }

  function closeTab(tab) {
    const key = navigationSlotKey(tab);
    const resourceKey = navigationKey(tab);
    const index = tabsRef.current.findIndex((item) => navigationSlotKey(item) === key);
    const previous = tabsRef.current;
    const remaining = tabsRef.current.filter((item) => navigationSlotKey(item) !== key);
    if (resourceKey === currentKey) closing.current = resourceKey;
    const saved = updateTabs(remaining);
    if (resourceKey === currentKey) {
      if (!saved) {
        closing.current = null;
        updateTabs(previous, false);
        return;
      }
      const next = remaining[Math.min(index, remaining.length - 1)];
      router.push(navigationHref(next));
    }
  }

  const cards = desktop ? tabs.filter((tab) => !tab.window) : tabs;
  const height = cards.reduce((total, tab) => total + navigationCardHeight(tab), 0) + Math.max(0, cards.length - 1) * 4;
  let slotTop = 0;
  const slots = new Map(cards.map((tab) => {
    const top = slotTop;
    slotTop += navigationCardHeight(tab) + 4;
    return [navigationSlotKey(tab), top];
  }));
  const originalKeys = dragVisual && drag.current ? (desktop ? drag.current.originalTabs.filter((tab) => !tab.window) : drag.current.originalTabs).map(navigationSlotKey) : null;
  const visibleTabs = originalKeys
    ? [...originalKeys.map((key) => cards.find((tab) => navigationSlotKey(tab) === key)).filter(Boolean), ...cards.filter((tab) => !originalKeys.includes(navigationSlotKey(tab)))]
    : cards;
  return <>
  <aside className="navigation-sidebar" aria-label="Navigation cards">
    <div className="navigation-track" ref={track}>
      <div className="navigation-space" style={{ height: `max(100%, ${height}px)` }}>
      <div className="navigation-stack" ref={stack} style={{ top: `max(0px, calc(${position * 100}% - ${position * height}px))`, height: `${height}px` }}>
      {visibleTabs.map((tab) => {
        const key = navigationSlotKey(tab);
        const top = slots.get(key);
        const dragging = dragVisual === key;
        const label = navigationLabel(tab);
        const date = tab.type === "post" && tab.date && !Number.isNaN(Date.parse(tab.date))
          ? new Date(tab.date).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : null;
        return <div key={key} data-navigation-key={key} className={`navigation-card${navigationKey(tab) === currentKey ? " active" : ""}${tab.type === "post" ? " navigation-card-post" : ""}${dragging ? " dragging" : ""}${dragging && dragGhost ? " morphing" : ""}`} style={{ top: dragging && drag.current?.top !== undefined ? `${drag.current.top}px` : `${top}px` }}>
        <Link href={navigationHref(tab)} draggable={false} className="navigation-card-link" aria-current={navigationKey(tab) === currentKey ? "page" : undefined} title="Drag or use arrow keys to move" onPointerDown={(event) => {
          if (event.button !== 0) return;
          suppressClick.current = false;
          const card = event.currentTarget.getBoundingClientRect();
          drag.current = { key, type: tab.type, label, date, card: event.currentTarget.parentElement, offset: event.clientY - card.top, offsetX: event.clientX - card.left, width: card.width, height: card.height, startX: event.clientX, startY: event.clientY, position, original: position, originalTabs: tabsRef.current, moved: false };
          event.currentTarget.setPointerCapture(event.pointerId);
        }} onPointerMove={moveCard} onPointerUp={(event) => {
          if (drag.current?.moved) {
            suppressClick.current = true;
            if (drag.current.detach && event.clientY >= document.querySelector(".topbar").getBoundingClientRect().bottom && event.clientY < window.innerHeight && event.clientX >= 0) {
              const highest = Math.max(5, ...tabsRef.current.filter((item) => item.window).map((item) => item.window.z));
              const original = drag.current.originalTabs;
              const selected = tabsRef.current.find((item) => navigationSlotKey(item) === key);
              const originalKeys = new Set(original.map(navigationSlotKey));
              const next = original.map((item) => navigationSlotKey(item) === key && selected ? { ...selected, window: {
                id: crypto.randomUUID(), x: Math.max(0, event.clientX - 160), y: event.clientY - 20, z: highest + 1, minimized: false,
              } } : tabsRef.current.find((latest) => navigationSlotKey(latest) === navigationSlotKey(item))).filter(Boolean);
              next.push(...tabsRef.current.filter((item) => !originalKeys.has(navigationSlotKey(item))));
              updateTabs(next);
              if (currentKey !== "explore") router.push("/");
            } else if (cards.length === 1) savePosition(drag.current.position);
            else updateTabs(tabsRef.current);
          }
          if (drag.current?.frame) cancelAnimationFrame(drag.current.frame);
          setDragVisual(null);
          setDragGhost(null);
          drag.current = null;
        }} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag} onClick={(event) => {
          if (suppressClick.current && event.detail !== 0) event.preventDefault();
          suppressClick.current = false;
        }} onKeyDown={(event) => {
          if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          if (cards.length === 1) {
            const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : Math.max(0, Math.min(1, position + (event.key === "ArrowUp" ? -0.05 : 0.05)));
            savePosition(next);
          } else {
            const index = cards.findIndex((item) => navigationSlotKey(item) === key);
            const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? cards.length - 1 : Math.max(0, Math.min(cards.length - 1, index + (event.key === "ArrowUp" ? -1 : 1)));
            const next = [...cards];
            next.splice(nextIndex, 0, next.splice(index, 1)[0]);
            let visibleIndex = 0;
            updateTabs(tabsRef.current.map((item) => desktop && item.window ? item : next[visibleIndex++]));
            requestAnimationFrame(() => ensureCardVisible(key));
          }
        }}><span className="navigation-card-label">{label}</span>{date && <time dateTime={tab.date}>{date}</time>}</Link>
        {tab.type !== "explore" && <button className="navigation-card-close" type="button" aria-label={`Close ${label}`} onClick={() => closeTab(tab)}><X size={15} /></button>}
        </div>;
      })}
      </div>
      </div>
    </div>
  </aside>
  {dragGhost && <>
    <div className="window-placement-backdrop" aria-hidden="true" style={{ top: dragGhost.topbar, right: dragGhost.sidebar, opacity: dragGhost.progress }} />
    <div className="window-placement-preview" aria-hidden="true" style={{ left: dragGhost.x, top: dragGhost.y, width: dragGhost.width, height: dragGhost.height, borderRadius: dragGhost.progress * 5 }}>
      <div className="window-preview-label" style={{ height: drag.current.height + (44 - drag.current.height) * dragGhost.progress }}><span>{dragGhost.label}</span>{dragGhost.date && <time style={{ opacity: 1 - dragGhost.progress }}>{dragGhost.date}</time>}</div>
    </div>
  </>}
  {desktop && tabs.filter((tab) => tab.window).map((tab) => <FloatingWindow key={tab.window.id} tab={tab} href={navigationHref(tab)} label={navigationLabel(tab)} active={currentKey === "explore"}
    onFocus={() => focusWindow(tab.window.id)}
    onMove={(point) => {
      const sidebar = document.querySelector(".navigation-sidebar")?.getBoundingClientRect();
      const topbar = document.querySelector(".topbar")?.getBoundingClientRect();
      updateWindow(tab.window.id, { x: Math.max(0, Math.min(point.x, (sidebar?.left ?? window.innerWidth) - 100)), y: Math.max(topbar?.bottom ?? 0, Math.min(point.y, window.innerHeight - 48)) });
    }}
    onResize={(bounds) => updateWindow(tab.window.id, bounds)}
    onDock={() => dockWindow(tab.window.id)} onClose={() => closeWindow(tab.window.id)}
    onMinimize={() => updateWindow(tab.window.id, { minimized: !tab.window.minimized })}
    onNavigate={(next) => navigateWindow(tab.window.id, next)} />)}
  </>;
}

export default function Community() {
  const router = useRouter();
  const params = useSearchParams();
  const settings = params.get("settings") === "1";
  const notifications = !settings && params.get("notifications") === "1";
  const friendsView = !settings && !notifications && params.get("friends") === "1";
  const chatId = !settings && !notifications && !friendsView ? params.get("chat") : null;
  const socialView = notifications || friendsView || !!chatId;
  const postId = settings || socialView ? null : params.get("post");
  const profileId = settings || socialView || postId ? null : params.get("profil");
  const searchTerm = !settings && !socialView && !postId && !profileId ? params.get("search")?.trim() || null : null;
  const activeSearchType = params.get("type") === "users" ? "users" : "posts";
  const focusComment = params.get("comment") === "1";
  const feedKey = postId ? `post:${postId}` : profileId ? `profile:${profileId}` : "explore";
  const [user, setUser] = useState(null);
  const [embedded, setEmbedded] = useState(false);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const myProfile = user && profile?.id === user.id ? profile : null;
  const [profileResult, setProfileResult] = useState(null);
  const viewProfile = profileResult?.id === profileId ? profileResult.data : null;
  const [searchInput, setSearchInput] = useState("");
  const [searchType, setSearchType] = useState("posts");
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadedFeedKey, setLoadedFeedKey] = useState(null);
  const feedRequest = useRef(0);
  const [feedError, setFeedError] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [notice, setNotice] = useState(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState("light");
  const [following, setFollowing] = useState([]);
  const [followingOwner, setFollowingOwner] = useState(null);
  const [followingLoading, setFollowingLoading] = useState(false);
  const [followingError, setFollowingError] = useState(null);
  const [followerCount, setFollowerCount] = useState(null);
  const [followerCountError, setFollowerCountError] = useState(null);
  const [followBusy, setFollowBusy] = useState(false);
  const [followVersion, setFollowVersion] = useState(0);

  const notify = useCallback((message, type = "success") => setNotice({ message, type }), []);

  useEffect(() => { setEmbedded(window.self !== window.top); }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("zcom-theme");
      if (saved === "light" || saved === "dark") setTheme(saved);
    } catch {
      notify("Could not read your saved theme.", "error");
    }
  }, [notify]);

  useEffect(() => {
    if (!embedded) return;
    function syncTheme(event) {
      if (event.key === "zcom-theme" && (event.newValue === "light" || event.newValue === "dark")) setTheme(event.newValue);
    }
    window.addEventListener("storage", syncTheme);
    return () => window.removeEventListener("storage", syncTheme);
  }, [embedded]);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    try {
      window.localStorage.setItem("zcom-theme", next);
    } catch {
      notify("Could not save your theme preference.", "error");
    }
  }

  function startPost() {
    if (!user) {
      setDialog(true);
    } else if (profileId || postId || searchTerm || settings || socialView) {
      router.push("/#composer");
    } else {
      document.getElementById("composer")?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.getElementById("post-content")?.focus({ preventScroll: true });
    }
  }

  const refresh = useCallback(async () => {
    const currentParams = new URLSearchParams(window.location.search);
    const currentPost = currentParams.get("post");
    const currentProfile = currentPost ? null : currentParams.get("profil");
    const currentKey = currentPost ? `post:${currentPost}` : currentProfile ? `profile:${currentProfile}` : "explore";
    if (currentParams.get("settings") === "1" || currentParams.get("notifications") === "1" || currentParams.get("friends") === "1" || currentParams.get("chat") || (!currentPost && !currentProfile && currentParams.get("search")?.trim()) || currentKey !== feedKey) return;
    const request = ++feedRequest.current;
    setLoading(true);
    if (!supabase) {
      notify("Supabase settings are missing. Check the project setup instructions.", "error");
      setFeedError(true);
      setLoadedFeedKey(feedKey);
      setLoading(false);
      return;
    }
    let query = supabase.from("posts")
      .select("id, user_id, content, media_path, media_type, created_at, profiles!posts_user_id_fkey(display_name, avatar_path), likes(user_id), comments(id, user_id, content, created_at, profiles!comments_user_id_fkey(display_name))")
      .order("created_at", { ascending: false }).limit(50);
    if (postId) query = query.eq("id", postId);
    else if (profileId) query = query.eq("user_id", profileId);
    const { data, error } = await query;
    if (request !== feedRequest.current) return;
    if (error) {
      setFeedError(true);
      notify(`Could not load posts: ${error.message}. Check that the database schema has been applied.`, "error");
    } else {
      setFeedError(false);
      setPosts(data);
    }
    setLoadedFeedKey(feedKey);
    setLoading(false);
  }, [notify, feedKey, postId, profileId]);

  useEffect(() => {
    setSearchInput(searchTerm || "");
    setSearchType(activeSearchType);
  }, [searchTerm, activeSearchType]);

  useEffect(() => {
    if (!settings && !socialView && !searchTerm) refresh();
    return () => { feedRequest.current += 1; setLoadedFeedKey(null); };
  }, [settings, socialView, searchTerm, refresh]);

  useEffect(() => {
    if (settings || postId || profileId || searchTerm || window.location.hash !== "#composer" || !user) return;
    document.getElementById("composer")?.scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("post-content")?.focus({ preventScroll: true });
  }, [settings, postId, profileId, searchTerm, user]);

  useEffect(() => {
    if (!supabase) { setSessionLoading(false); return; }
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) notify(`Could not read your session: ${error.message}`, "error");
      setUser(data.session?.user ?? null);
      setSessionLoading(false);
    });
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => { setUser(session?.user ?? null); setSessionLoading(false); });
    return () => { active = false; subscription.subscription.unsubscribe(); };
  }, [notify]);

  useEffect(() => {
    let active = true;
    if (!supabase || !user) { setProfile(null); return () => { active = false; }; }
    supabase.from("profiles").select("id, display_name, bio, avatar_path").eq("id", user.id).maybeSingle().then(({ data, error }) => {
      if (!active) return;
      if (error) notify(`Could not load profile: ${error.message}`, "error");
      else if (!data) notify("Profile not found. Check the database configuration.", "error");
      setProfile(data);
    });
    return () => { active = false; };
  }, [user, notify]);

  useEffect(() => {
    let active = true;
    if (!supabase || !profileId) return () => { active = false; };
    setProfileResult(null);
    supabase.from("profiles").select("id, display_name, bio, avatar_path").eq("id", profileId).maybeSingle().then(({ data, error }) => {
      if (!active) return;
      if (error) notify(`Could not load profile: ${error.message}`, "error");
      setProfileResult({ id: profileId, data, error });
    });
    return () => { active = false; };
  }, [profileId, profile, notify]);

  useEffect(() => {
    let active = true;
    if (!supabase || !user?.id) {
      setFollowing([]);
      setFollowingOwner(null);
      setFollowingError(null);
      setFollowingLoading(false);
      return () => { active = false; };
    }

    async function loadFollowing() {
      setFollowingOwner(null);
      setFollowingLoading(true);
      setFollowingError(null);
      const items = [];
      let lastId = null;
      while (active) {
        let query = supabase.from("follows")
          .select("following_id, profiles!follows_following_id_fkey(id, display_name, avatar_path)")
          .eq("follower_id", user.id)
          .order("following_id")
          .limit(100);
        if (lastId) query = query.gt("following_id", lastId);
        const { data, error } = await query;
        if (!active) return;
        if (error || data.some((item) => !item.profiles)) {
          setFollowing([]);
          setFollowingError(error?.message || "A followed profile could not be loaded.");
          setFollowingLoading(false);
          return;
        }
        if (!data.length) break;
        items.push(...data.map((item) => item.profiles));
        lastId = data[data.length - 1].following_id;
      }
      if (active) {
        setFollowing(items);
        setFollowingOwner(user.id);
        setFollowingLoading(false);
      }
    }
    loadFollowing();
    return () => { active = false; };
  }, [user?.id, followVersion]);

  useEffect(() => {
    let active = true;
    setFollowerCount(null);
    setFollowerCountError(null);
    if (!supabase || !profileId) return () => { active = false; };
    supabase.rpc("get_follower_count", { profile_id: profileId }).then(({ data, error }) => {
      if (!active) return;
      if (error) setFollowerCountError(error.message);
      else setFollowerCount(data);
    });
    return () => { active = false; };
  }, [profileId, followVersion]);

  async function toggleFollow() {
    if (!user) { setDialog(true); return; }
    if (followingOwner !== user.id || !viewProfile || user.id === viewProfile.id) return;
    const isFollowing = following.some((item) => item.id === viewProfile.id);
    setFollowBusy(true);
    const result = isFollowing
      ? await supabase.from("follows").delete().eq("follower_id", user.id).eq("following_id", viewProfile.id)
      : await supabase.from("follows").insert({ follower_id: user.id, following_id: viewProfile.id });
    if (result.error) notify(`Could not ${isFollowing ? "unfollow" : "follow"}: ${result.error.message}`, "error");
    else setFollowVersion((current) => current + 1);
    setFollowBusy(false);
  }

  async function publish(event) {
    event.preventDefault();
    if (!user) { setDialog(true); return; }
    if (!text.trim() && !file) return notify("Write something or add a photo or video.", "error");
    if (file && (!FILE_TYPES[file.type] || file.size > MAX_FILE_SIZE)) return notify("Choose a supported photo or video up to 10 MB.", "error");
    setBusy(true);
    let path = null;
    if (file) {
      path = `${user.id}/${crypto.randomUUID()}.${FILE_TYPES[file.type]}`;
      const { error } = await supabase.storage.from("post-media").upload(path, file, { contentType: file.type });
      if (error) { notify(`Could not upload file: ${error.message}`, "error"); setBusy(false); return; }
    }
    const { error } = await supabase.from("posts").insert({
      user_id: user.id, content: text.trim(), media_path: path, media_type: file ? (file.type.startsWith("image/") ? "image" : "video") : null,
    });
    if (error) {
      if (path) {
        const { error: cleanupError } = await supabase.storage.from("post-media").remove([path]);
        if (cleanupError) notify(`Could not publish the post or delete the uploaded file: ${error.message}; ${cleanupError.message}`, "error");
        else notify(`Could not publish post: ${error.message}`, "error");
      } else notify(`Could not publish post: ${error.message}`, "error");
    } else {
      setText("");
      setFile(null);
      setFileKey((current) => current + 1);
      notify("Post published.");
      await refresh();
    }
    setBusy(false);
  }

  async function signOut() {
    if (!window.confirm("Are you sure you want to sign out?")) return;
    const { error } = await supabase.auth.signOut();
    if (error) notify(`Could not sign out: ${error.message}`, "error");
    else router.push("/");
  }

  const currentNavigation = settings ? { type: "settings" } : notifications ? { type: "notifications" } : friendsView ? { type: "friends" } : chatId ? { type: "chat", id: chatId } : postId
    ? { type: "post", id: postId, name: loadedFeedKey === feedKey ? posts.find((post) => post.id === postId)?.profiles?.display_name : undefined, date: loadedFeedKey === feedKey ? posts.find((post) => post.id === postId)?.created_at : undefined }
    : profileId ? { type: "profile", id: profileId, name: viewProfile?.id === profileId ? viewProfile.display_name : undefined }
    : searchTerm ? { type: "search", term: searchTerm, searchType: activeSearchType } : { type: "explore" };

  useEffect(() => {
    if (embedded) window.parent.postMessage({ type: "zcom-window-location", tab: currentNavigation }, window.location.origin);
  }, [embedded, currentNavigation.type, currentNavigation.id, currentNavigation.name, currentNavigation.date, currentNavigation.term, currentNavigation.searchType]);

  useEffect(() => {
    if (!embedded) return;
    function focus() { window.parent.postMessage({ type: "zcom-window-focus" }, window.location.origin); }
    window.addEventListener("pointerdown", focus, true);
    window.addEventListener("focus", focus);
    return () => { window.removeEventListener("pointerdown", focus, true); window.removeEventListener("focus", focus); };
  }, [embedded]);

  return (
    <div className={`app-shell${embedded ? " embedded" : ""}`} data-theme={theme}>
      {!embedded && <VoiceCalls key={user?.id || "guest"} user={user} notify={notify} />}
      {!embedded && <header className="topbar">
        <form className="search-form" action="/" method="get" role="search" onSubmit={(event) => {
          event.preventDefault();
          if (!searchInput.trim()) { notify("Enter a search term.", "error"); return; }
          const query = new URLSearchParams({ search: searchInput.trim(), type: searchType });
          router.push(`/?${query}`);
        }}>
          <input name="search" aria-label="Search" placeholder="Search..." value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} />
          <select name="type" aria-label="Search for" value={searchType} onChange={(event) => setSearchType(event.target.value)}><option value="posts">Posts</option><option value="users">Users</option></select>
          <button type="submit" className="search-submit" aria-label="Search"><Search size={18} /></button>
        </form>
        <Link href="/" className="logo" aria-label="ZCOM — home">ZCOM</Link>
        <div className="top-actions">
          <button className="theme-button" onClick={toggleTheme} aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"} title={theme === "light" ? "Dark mode" : "Light mode"}>{theme === "light" ? <Moon size={19} /> : <Sun size={19} />}</button>
          <NotificationLink key={user?.id || "guest"} user={user} Bell={Bell} />
          {user && <Link href="/?friends=1" className="header-button">Friends</Link>}
          {user ? <>
            <Link href="/?settings=1" className="account-link" aria-label="Profile settings"><Avatar name={myProfile?.display_name} path={myProfile?.avatar_path} /><span>{myProfile?.display_name || "My profile"}</span><UserRound size={17} /></Link>
          </> : <button className="header-button" onClick={() => setDialog(true)} aria-label="Sign in"><LogIn size={18} /><span>Sign in</span></button>}
          <button className="primary-button new-post" onClick={startPost}><Plus size={19} /><span>New post</span></button>
        </div>
      </header>}
      <div className="content-layout">
      <main className="main-column">
        {notice && <div className={`notice ${notice.type}`} role="status"><CircleAlert size={18} /><span>{notice.message}</span><button className="icon-button" onClick={() => setNotice(null)} aria-label="Dismiss message"><X size={17} /></button></div>}
        {socialView ? (sessionLoading ? <Loading /> : !user ? <div className="empty-state">Sign in to access this page. <button className="text-button" onClick={() => setDialog(true)}>Sign in</button></div> : notifications ? <Notifications key={user.id} user={user} notify={notify} /> : friendsView ? <Friends key={user.id} user={user} notify={notify} router={router} /> : <Chat key={`${user.id}:${chatId}`} user={user} profile={myProfile} Avatar={Avatar} conversationId={chatId} notify={notify} />) : settings ? (sessionLoading ? <Loading /> : user ? <ProfileSettings key={user.id} user={user} profile={myProfile} onProfileChange={setProfile} Avatar={Avatar} notify={notify} signOut={signOut} /> : <div className="empty-state">Sign in to access your profile settings. <button className="text-button" onClick={() => setDialog(true)}>Sign in</button></div>) : searchTerm ? <SearchResults key={`${activeSearchType}:${searchTerm}`} term={searchTerm} type={activeSearchType} user={user} notify={notify} requestLogin={() => setDialog(true)} /> : <>
        {postId ? <div className="post-detail-heading">{!embedded && <Link href="/" className="back-link"><ArrowLeft size={18} /> Back to feed</Link>}<h1>Post</h1></div>
          : <div className="page-heading"><div><p className="overline">ZCOM / {profileId ? "PROFILE" : "COMMUNITY"}</p><h1>{profileId ? "User profile" : "Explore"}</h1><p>{profileId ? "Posts and information about this user." : "Posts, conversations and ideas from the community."}</p></div></div>}
        {!postId && (profileId ? <section className="profile-card">
          {viewProfile ? <><Avatar name={viewProfile.display_name} path={viewProfile.avatar_path} large /><div className="profile-info"><h2>{viewProfile.display_name}</h2><p className="muted">{viewProfile.bio || "No bio yet."}</p><p className="follower-count">{followerCountError ? <>Could not load followers. <button className="text-button" onClick={() => setFollowVersion((current) => current + 1)}>Try again</button></> : followerCount === null ? "Loading followers..." : `${followerCount} ${followerCount === 1 ? "follower" : "followers"}`}</p></div>
            {user?.id === profileId ? <Link className="outline-button profile-action" href="/?settings=1">Edit profile</Link> : <button className="primary-button profile-action" onClick={toggleFollow} disabled={followBusy || (!!user && (followingLoading || followingOwner !== user.id))} aria-pressed={user ? followingOwner === user.id && following.some((item) => item.id === profileId) : undefined}>{followBusy ? "Please wait..." : user && followingOwner === user.id && following.some((item) => item.id === profileId) ? "Unfollow" : "Follow"}</button>}
            {user?.id !== profileId && <FriendMessageButton user={user} profileId={profileId} followVersion={followVersion} router={router} notify={notify} />}
          </> : !supabase ? <p className="muted">Could not load profile. Check the project setup instructions.</p> : profileResult?.id !== profileId ? <Loading /> : <p className="muted">{profileResult.error ? "Could not load profile." : "Profile not found."}</p>}
        </section> : <>
          <form id="composer" className="composer" onSubmit={publish}>
            <div className="composer-label">NEW POST <span>01</span></div>
            <div className="composer-top"><Avatar name={myProfile?.display_name} path={myProfile?.avatar_path} /><textarea id="post-content" aria-label="Post content" placeholder={user ? "What's on your mind?" : "Sign in to share your thoughts..."} value={text} onChange={(event) => setText(event.target.value)} onFocus={() => { if (!user) setDialog(true); }} maxLength={500} /></div>
            {file && <div className="file-selected">{file.name} <button type="button" onClick={() => { setFile(null); setFileKey((current) => current + 1); }} aria-label="Remove attachment"><X size={15} /></button></div>}
            <div className="composer-bottom"><label className="add-media"><ImagePlus size={19} /> <span>Photo / video</span><input key={fileKey} type="file" accept={Object.keys(FILE_TYPES).join(",")} onChange={(event) => { if (!user) { setDialog(true); event.target.value = ""; return; } setFile(event.target.files?.[0] || null); }} /></label><span className="composer-hint">up to 10 MB · {text.length}/500</span><button className="primary-button publish-button" disabled={busy}>{busy ? "Publishing..." : "Publish"} <ArrowUpRight size={17} /></button></div>
          </form>
        </>)}
        {!postId && <div className="feed-heading"><div><p className="overline">FEED / 01</p><h2>{profileId ? "User posts" : "Latest posts"}</h2></div><span className="feed-order">NEWEST FIRST</span></div>}
        <div className="feed">
          {loading || loadedFeedKey !== feedKey ? <Loading label="Loading posts..." /> : feedError ? <div className="empty-state">Could not load posts. <button className="outline-button" onClick={refresh}>Try again</button></div> : posts.length ? posts.map((post) => <Post key={post.id} post={post} user={user} notify={notify} refresh={refresh} requestLogin={() => setDialog(true)} detail={!!postId} focusComment={focusComment} />) : postId ? <div className="empty-state">Post not found or no longer available.</div> : <div className="empty-state"><span className="empty-icon"><MessageCircle size={23} /></span><h3>The conversation starts here.</h3><p>There are no posts yet. {profileId ? "" : "Will yours be the first?"}</p></div>}
        </div>
        </>}
      </main>
      {!embedded && user && <aside className="following-sidebar" aria-labelledby="following-title">
        <h2 id="following-title">Following</h2>
        {followingLoading || (!followingError && followingOwner !== user.id) ? <p className="following-message">Loading...</p>
          : followingError ? <p className="following-message">Could not load following: {followingError} <button className="text-button" onClick={() => setFollowVersion((current) => current + 1)}>Try again</button></p>
          : following.length ? <ul className="following-list">{following.map((item) => <li key={item.id}><Link href={`/?profil=${item.id}`}><Avatar name={item.display_name} path={item.avatar_path} /><span>{item.display_name}</span></Link></li>)}</ul>
          : <p className="following-message">People you follow will appear here.</p>}
      </aside>}
      {!embedded && <NavigationSidebar notify={notify} current={currentNavigation} />}
      </div>

      {dialog && supabase && <AuthDialog close={() => setDialog(false)} notify={notify} />}
    </div>
  );
}
