"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight, CircleAlert, Heart, ImagePlus, LogIn, LogOut,
  MessageCircle, Moon, MoreHorizontal, Plus, Send, Sun, Trash2, UserRound, X,
} from "lucide-react";
import { supabase } from "../lib/supabase";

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

function Avatar({ name = "Użytkownik", large = false }) {
  return <span className={`avatar${large ? " avatar-large" : ""}`} aria-hidden="true">{name.trim().charAt(0).toUpperCase() || "U"}</span>;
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
    if (mode === "register" && !data.session) notify("Sprawdź skrzynkę e-mail i potwierdź rejestrację.");
    else notify(mode === "login" ? "Zalogowano." : "Konto zostało utworzone.");
    close();
  }

  async function googleLogin() {
    setBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      notify(`Nie udało się rozpocząć logowania Google: ${error.message}`, "error");
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={close}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="auth-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
        <button className="icon-button modal-close" type="button" onClick={close} aria-label="Zamknij"><X size={20} /></button>
        <div className="brand-mark">z<span>.</span></div>
        <p className="overline">DOŁĄCZ DO ROZMOWY</p>
        <h2 id="auth-title">{mode === "login" ? "Miło Cię widzieć." : "Zacznijmy od Ciebie."}</h2>
        <p className="muted">{mode === "login" ? "Zaloguj się, aby dzielić się swoimi myślami." : "Utwórz konto i znajdź swoje miejsce."}</p>
        <button className="google-button" type="button" onClick={googleLogin} disabled={busy || !GOOGLE_ENABLED}><strong>G</strong> {GOOGLE_ENABLED ? "Kontynuuj z Google" : "Logowanie Google w przygotowaniu"}</button>
        <div className="divider"><span>lub przez e-mail</span></div>
        <form className="auth-form" onSubmit={submit}>
          <label>Adres e-mail<input name="email" type="email" autoComplete="email" required autoFocus placeholder="twoj@email.pl" /></label>
          <label>Hasło<input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={6} required placeholder="Co najmniej 6 znaków" /></label>
          <button className="primary-button wide" disabled={busy}>{busy ? "Chwileczkę..." : mode === "login" ? "Zaloguj się" : "Utwórz konto"}</button>
        </form>
        <p className="switch-auth">{mode === "login" ? "Nie masz konta?" : "Masz już konto?"}{" "}
          <button type="button" onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "Dołącz do ZCOM" : "Zaloguj się"}</button>
        </p>
      </section>
    </div>
  );
}

function Post({ post, user, notify, refresh, requestLogin }) {
  const [comment, setComment] = useState("");
  const [showComments, setShowComments] = useState(false);
  const [busy, setBusy] = useState(false);
  const liked = post.likes.some((like) => like.user_id === user?.id);
  const mediaUrl = post.media_path ? supabase.storage.from("post-media").getPublicUrl(post.media_path).data.publicUrl : null;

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
    const reason = window.prompt("Dlaczego zgłaszasz ten wpis? (maks. 300 znaków)");
    if (reason === null) return;
    if (!reason.trim() || reason.trim().length > 300) return notify("Podaj powód zgłoszenia (1–300 znaków).", "error");
    const { error } = await supabase.from("reports").insert({ post_id: post.id, user_id: user.id, reason: reason.trim() });
    notify(error ? `Nie udało się wysłać zgłoszenia: ${error.message}` : "Dziękujemy, zgłoszenie zostało zapisane.", error ? "error" : "success");
  }

  async function remove() {
    if (!window.confirm("Usunąć ten wpis?")) return;
    setBusy(true);
    const { error } = await supabase.from("posts").delete().eq("id", post.id).eq("user_id", user.id);
    if (error) notify(error.message, "error");
    else {
      if (post.media_path) {
        const { error: mediaError } = await supabase.storage.from("post-media").remove([post.media_path]);
        if (mediaError) notify(`Wpis usunięto, ale nie udało się usunąć pliku: ${mediaError.message}`, "error");
      }
      await refresh();
    }
    setBusy(false);
  }

  const name = post.profiles?.display_name || "Użytkownik";
  return (
    <article className="post">
      <a href={`/?profil=${post.user_id}`} className="avatar-link" aria-label={`Profil: ${name}`}><Avatar name={name} /></a>
      <div className="post-body">
        <div className="post-header">
          <div><a className="post-author" href={`/?profil=${post.user_id}`}>{name}</a><time className="post-date" dateTime={post.created_at} title="Czas lokalny"> · {new Date(post.created_at).toLocaleString("pl-PL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time></div>
          {user?.id === post.user_id
            ? <button className="icon-button" disabled={busy} onClick={remove} aria-label="Usuń wpis"><Trash2 size={17} /></button>
            : <button className="icon-button" onClick={report} aria-label="Zgłoś wpis"><MoreHorizontal size={19} /></button>}
        </div>
        {post.content && <p className="post-text">{post.content}</p>}
        {mediaUrl && (post.media_type === "image"
          ? <img className="post-media" src={mediaUrl} alt="Zdjęcie dodane do wpisu" loading="lazy" />
          : <video className="post-media" src={mediaUrl} controls preload="metadata">Twoja przeglądarka nie obsługuje wideo.</video>)}
        <div className="post-actions">
          <button className={liked ? "action liked" : "action"} onClick={toggleLike} disabled={busy} aria-label={liked ? "Usuń polubienie" : "Polub wpis"} aria-pressed={liked}><Heart size={18} fill={liked ? "currentColor" : "none"} /> {post.likes.length}</button>
          <button className="action" onClick={() => setShowComments(!showComments)} aria-expanded={showComments}><MessageCircle size={18} /> {post.comments.length}</button>
        </div>
        {showComments && <div className="comments">
          {[...post.comments].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).map((item) => <div className="comment" key={item.id}><a href={`/?profil=${item.user_id}`} className="post-author">{item.profiles?.display_name || "Użytkownik"}</a><p>{item.content}</p></div>)}
          <form className="comment-form" onSubmit={addComment}>
            <input aria-label="Treść komentarza" placeholder={user ? "Napisz komentarz..." : "Zaloguj się, aby skomentować"} value={comment} onChange={(event) => setComment(event.target.value)} maxLength={300} onFocus={() => { if (!user) requestLogin(); }} />
            <button type="submit" className="icon-button" disabled={busy} aria-label="Wyślij komentarz"><Send size={18} /></button>
          </form>
        </div>}
      </div>
    </article>
  );
}

export default function Community() {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [viewProfile, setViewProfile] = useState(null);
  const [profileId, setProfileId] = useState(null);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedError, setFeedError] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [notice, setNotice] = useState(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [theme, setTheme] = useState("light");

  const notify = useCallback((message, type = "success") => setNotice({ message, type }), []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("zcom-theme");
      if (saved === "light" || saved === "dark") setTheme(saved);
    } catch {
      notify("Nie udało się odczytać zapisanego motywu.", "error");
    }
  }, [notify]);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    try {
      window.localStorage.setItem("zcom-theme", next);
    } catch {
      notify("Nie udało się zapamiętać motywu na później.", "error");
    }
  }

  function startPost() {
    if (!user) {
      setDialog(true);
    } else if (profileId) {
      window.location.assign("/#composer");
    } else {
      document.getElementById("composer")?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.getElementById("post-content")?.focus({ preventScroll: true });
    }
  }

  const refresh = useCallback(async () => {
    if (!supabase) {
      notify("Brakuje ustawień Supabase. Sprawdź instrukcję konfiguracji projektu.", "error");
      setLoading(false);
      return;
    }
    let query = supabase.from("posts")
      .select("id, user_id, content, media_path, media_type, created_at, profiles!posts_user_id_fkey(display_name), likes(user_id), comments(id, user_id, content, created_at, profiles!comments_user_id_fkey(display_name))")
      .order("created_at", { ascending: false }).limit(50);
    const selectedProfile = new URLSearchParams(window.location.search).get("profil");
    if (selectedProfile) query = query.eq("user_id", selectedProfile);
    const { data, error } = await query;
    if (error) {
      setFeedError(true);
      notify(`Nie udało się pobrać wpisów: ${error.message}. Sprawdź, czy schemat bazy został uruchomiony.`, "error");
    } else {
      setFeedError(false);
      setPosts(data);
    }
    setLoading(false);
  }, [notify]);

  useEffect(() => {
    const selectedProfile = new URLSearchParams(window.location.search).get("profil");
    setProfileId(selectedProfile);
    if (!supabase) { refresh(); return; }
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) notify(`Nie udało się odczytać sesji: ${error.message}`, "error");
      setUser(data.session?.user ?? null);
    });
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    refresh();
    return () => subscription.subscription.unsubscribe();
  }, [refresh, notify]);

  useEffect(() => {
    if (!supabase || !user) { setProfile(null); return; }
    supabase.from("profiles").select("id, display_name, bio").eq("id", user.id).maybeSingle().then(({ data, error }) => {
      if (error) notify(`Nie udało się pobrać profilu: ${error.message}`, "error");
      else if (!data) notify("Nie znaleziono profilu. Sprawdź konfigurację bazy danych.", "error");
      setProfile(data);
    });
  }, [user, notify]);

  useEffect(() => {
    if (!supabase || !profileId) { setViewProfile(null); return; }
    supabase.from("profiles").select("id, display_name, bio").eq("id", profileId).maybeSingle().then(({ data, error }) => {
      if (error) notify(`Nie udało się pobrać profilu: ${error.message}`, "error");
      setViewProfile(data);
    });
  }, [profileId, profile, notify]);

  async function publish(event) {
    event.preventDefault();
    if (!user) { setDialog(true); return; }
    if (!text.trim() && !file) return notify("Napisz coś lub dodaj zdjęcie albo film.", "error");
    if (file && (!FILE_TYPES[file.type] || file.size > MAX_FILE_SIZE)) return notify("Wybierz zdjęcie lub film w obsługiwanym formacie, maksymalnie 10 MB.", "error");
    setBusy(true);
    let path = null;
    if (file) {
      path = `${user.id}/${crypto.randomUUID()}.${FILE_TYPES[file.type]}`;
      const { error } = await supabase.storage.from("post-media").upload(path, file, { contentType: file.type });
      if (error) { notify(`Nie udało się wysłać pliku: ${error.message}`, "error"); setBusy(false); return; }
    }
    const { error } = await supabase.from("posts").insert({
      user_id: user.id, content: text.trim(), media_path: path, media_type: file ? (file.type.startsWith("image/") ? "image" : "video") : null,
    });
    if (error) {
      if (path) {
        const { error: cleanupError } = await supabase.storage.from("post-media").remove([path]);
        if (cleanupError) notify(`Nie udało się opublikować wpisu ani usunąć przesłanego pliku: ${error.message}; ${cleanupError.message}`, "error");
        else notify(`Nie udało się opublikować wpisu: ${error.message}`, "error");
      } else notify(`Nie udało się opublikować wpisu: ${error.message}`, "error");
    } else {
      setText("");
      setFile(null);
      setFileKey((current) => current + 1);
      notify("Wpis został opublikowany.");
      await refresh();
    }
    setBusy(false);
  }

  async function saveProfile(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const displayName = String(form.get("display_name")).trim();
    const bio = String(form.get("bio")).trim();
    if (!displayName) return notify("Nazwa profilu nie może być pusta.", "error");
    setBusy(true);
    const { data, error } = await supabase.from("profiles").update({ display_name: displayName, bio }).eq("id", user.id).select().single();
    if (error) notify(`Nie udało się zapisać profilu: ${error.message}`, "error");
    else { setProfile(data); setEditing(false); notify("Profil został zapisany."); await refresh(); }
    setBusy(false);
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) notify(`Nie udało się wylogować: ${error.message}`, "error");
    else { setEditing(false); notify("Wylogowano."); }
  }

  return (
    <div className="app-shell" data-theme={theme}>
      <header className="topbar">
        <a href="/" className="logo" aria-label="ZCOM — strona główna"><span className="brand-mark">Z</span><span>ZCOM</span></a>
        <nav className="nav" aria-label="Nawigacja główna">
          <a className={!profileId ? "nav-link active" : "nav-link"} href="/" aria-current={!profileId ? "page" : undefined}>Odkrywaj</a>
        </nav>
        <div className="top-actions">
          <button className="theme-button" onClick={toggleTheme} aria-label={theme === "light" ? "Włącz tryb ciemny" : "Włącz tryb jasny"} title={theme === "light" ? "Tryb ciemny" : "Tryb jasny"}>{theme === "light" ? <Moon size={19} /> : <Sun size={19} />}</button>
          {user ? <>
            <button type="button" className="account-link" onClick={() => setEditing(true)} aria-label="Ustawienia profilu"><Avatar name={profile?.display_name} /><span>{profile?.display_name || "Mój profil"}</span><UserRound size={17} /></button>
            <button className="header-button logout" onClick={signOut} aria-label="Wyloguj się" title="Wyloguj się"><LogOut size={18} /><span>Wyloguj</span></button>
          </> : <button className="header-button" onClick={() => setDialog(true)} aria-label="Zaloguj się"><LogIn size={18} /><span>Zaloguj się</span></button>}
          <button className="primary-button new-post" onClick={startPost}><Plus size={19} /><span>Nowy wpis</span></button>
        </div>
      </header>
      <main className="main-column">
        {notice && <div className={`notice ${notice.type}`} role="status"><CircleAlert size={18} /><span>{notice.message}</span><button className="icon-button" onClick={() => setNotice(null)} aria-label="Zamknij komunikat"><X size={17} /></button></div>}
        <div className="page-heading"><div><p className="overline">ZCOM / {profileId ? "PROFIL" : "SPOŁECZNOŚĆ"}</p><h1>{profileId ? "Profil użytkownika" : "Odkrywaj"}</h1><p>{profileId ? "Wpisy i informacje o użytkowniku." : "Wpisy, rozmowy i pomysły społeczności."}</p></div><span className="heading-accent" aria-hidden="true">Z</span></div>
        {profileId ? <section className="profile-card">
          {viewProfile ? <><Avatar name={viewProfile.display_name} large /><div><h2>{viewProfile.display_name}</h2><p className="muted">{viewProfile.bio || "Tu może pojawić się kilka słów o mnie."}</p></div></> : <p className="muted">Nie znaleziono profilu lub trwa jego ładowanie.</p>}
          {user?.id === profileId && <button className="outline-button" onClick={() => setEditing(true)}>Edytuj profil</button>}
        </section> : <>
          <form id="composer" className="composer" onSubmit={publish}>
            <div className="composer-label">NOWY WPIS <span>01</span></div>
            <div className="composer-top"><Avatar name={profile?.display_name} /><textarea id="post-content" aria-label="Treść wpisu" placeholder={user ? "Co chodzi Ci po głowie?" : "Zaloguj się i podziel się myślą..."} value={text} onChange={(event) => setText(event.target.value)} onFocus={() => { if (!user) setDialog(true); }} maxLength={500} /></div>
            {file && <div className="file-selected">{file.name} <button type="button" onClick={() => { setFile(null); setFileKey((current) => current + 1); }} aria-label="Usuń załącznik"><X size={15} /></button></div>}
            <div className="composer-bottom"><label className="add-media"><ImagePlus size={19} /> <span>Zdjęcie / film</span><input key={fileKey} type="file" accept={Object.keys(FILE_TYPES).join(",")} onChange={(event) => { if (!user) { setDialog(true); event.target.value = ""; return; } setFile(event.target.files?.[0] || null); }} /></label><span className="composer-hint">do 10 MB · {text.length}/500</span><button className="primary-button publish-button" disabled={busy}>{busy ? "Publikowanie..." : "Opublikuj"} <ArrowUpRight size={17} /></button></div>
          </form>
        </>}
        <div className="feed-heading"><div><p className="overline">TABLICA / 01</p><h2>{profileId ? "Wpisy użytkownika" : "Najnowsze wpisy"}</h2></div><span className="feed-order">OD NAJNOWSZYCH</span></div>
        <div className="feed">
          {loading ? <div className="empty-state">Ładowanie wpisów...</div> : feedError ? <div className="empty-state">Nie udało się załadować wpisów. <button className="outline-button" onClick={refresh}>Spróbuj ponownie</button></div> : posts.length ? posts.map((post) => <Post key={post.id} post={post} user={user} notify={notify} refresh={refresh} requestLogin={() => setDialog(true)} />) : <div className="empty-state"><span className="empty-icon"><MessageCircle size={23} /></span><h3>Tu zaczyna się rozmowa.</h3><p>Nie ma jeszcze wpisów. {profileId ? "" : "Może Twój będzie pierwszy?"}</p></div>}
        </div>
      </main>

      {dialog && supabase && <AuthDialog close={() => setDialog(false)} notify={notify} />}
      {editing && user && <div className="modal-backdrop" onClick={() => setEditing(false)}>
        <section className="modal" role="dialog" aria-modal="true" aria-labelledby="profile-settings-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") setEditing(false); }}>
          <button className="icon-button modal-close" type="button" onClick={() => setEditing(false)} aria-label="Zamknij"><X size={20} /></button>
          <p className="overline">TWOJE KONTO</p>
          <h2 id="profile-settings-title">Ustawienia profilu</h2>
          <p className="muted">Zmień nazwę i opis widoczny dla innych użytkowników.</p>
          {profile ? <form className="profile-form" onSubmit={saveProfile}>
            <label>Nazwa<input name="display_name" maxLength={50} defaultValue={profile.display_name} required autoFocus /></label>
            <label>O mnie<textarea name="bio" maxLength={160} defaultValue={profile.bio} /></label>
            <button className="primary-button" disabled={busy}>{busy ? "Zapisywanie..." : "Zapisz profil"}</button>
          </form> : <p className="muted">Trwa ładowanie profilu. Jeśli dane się nie pojawią, odśwież stronę i spróbuj ponownie.</p>}
          <a className="profile-public-link" href={`/?profil=${user.id}`}>Zobacz publiczny profil <ArrowUpRight size={16} /></a>
        </section>
      </div>}
    </div>
  );
}
