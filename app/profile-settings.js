"use client";

import { createClient } from "@supabase/supabase-js";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { supabase } from "../lib/supabase";

const imageTypes = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

function ageGroup(date) {
  const [year, month, day] = date.split("-").map(Number);
  const today = new Date();
  const age = today.getFullYear() - year - (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day) ? 1 : 0);
  if (age < 13) return null;
  if (age < 18) return "13–17";
  if (age < 25) return "18–24";
  if (age < 35) return "25–34";
  if (age < 45) return "35–44";
  return "45+";
}

async function verifyPassword(user, password) {
  const verifier = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: `zcom-verification-${crypto.randomUUID()}` },
  });
  const { data, error } = await verifier.auth.signInWithPassword({ email: user.email, password });
  if (error || data.user?.id !== user.id) throw new Error("Password verification failed.");
}

function AccountSettings({ user, profile, onProfileChange, Avatar, notify }) {
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const fileInput = useRef(null);

  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("display_name")).trim();
    const bio = String(form.get("bio")).trim();
    if (!name) return notify("Your display name cannot be empty.", "error");
    if (file && (!imageTypes[file.type] || file.size > 10_000_000)) return notify("Choose a JPEG, PNG, WebP or GIF image up to 10 MB.", "error");
    setBusy(true);
    let path = removeAvatar ? null : profile.avatar_path;
    if (file) {
      path = `${user.id}/avatars/${crypto.randomUUID()}.${imageTypes[file.type]}`;
      const { error } = await supabase.storage.from("post-media").upload(path, file, { contentType: file.type });
      if (error) { notify(`Could not upload avatar: ${error.message}`, "error"); setBusy(false); return; }
    }
    const { data, error } = await supabase.from("profiles").update({ display_name: name, bio, avatar_path: path }).eq("id", user.id).select("id, display_name, bio, avatar_path").single();
    if (error) {
      if (file) {
        const { error: cleanupError } = await supabase.storage.from("post-media").remove([path]);
        if (cleanupError) notify(`Could not save profile or remove the uploaded avatar: ${error.message}; ${cleanupError.message}`, "error");
        else notify(`Could not save profile: ${error.message}`, "error");
      } else notify(`Could not save profile: ${error.message}`, "error");
    } else {
      onProfileChange(data);
      setFile(null);
      setRemoveAvatar(false);
      event.target.reset();
      if (profile.avatar_path && profile.avatar_path !== path) {
        const { error: cleanupError } = await supabase.storage.from("post-media").remove([profile.avatar_path]);
        if (cleanupError) notify(`Profile saved, but the old avatar could not be removed: ${cleanupError.message}`, "error");
        else notify("Profile saved.");
      } else notify("Profile saved.");
    }
    setBusy(false);
  }

  if (!profile) return <p className="muted">Loading profile. If it does not appear, refresh the page and try again.</p>;
  return <>
    <h2>Account</h2>
    <p className="muted">Manage your public profile.</p>
    <form className="profile-form" onSubmit={save}>
      <div className="settings-avatar"><Avatar name={profile.display_name} path={profile.avatar_path} large /><div>
        <label>Avatar<input ref={fileInput} type="file" accept={Object.keys(imageTypes).join(",")} onChange={(event) => { setFile(event.target.files?.[0] || null); setRemoveAvatar(false); }} /></label>
        <p className="settings-hint">JPEG, PNG, WebP or GIF, up to 10 MB.</p>
        {profile.avatar_path && <button className="text-button" type="button" onClick={() => { setFile(null); setRemoveAvatar(true); fileInput.current.value = ""; }}>{removeAvatar ? "Avatar will be removed" : "Remove avatar"}</button>}
      </div></div>
      <label>Display name<input name="display_name" maxLength={50} defaultValue={profile.display_name} required /></label>
      <label>Bio<textarea name="bio" maxLength={160} defaultValue={profile.bio} /></label>
      <div><button className="primary-button" disabled={busy}>{busy ? "Saving..." : "Save profile"}</button></div>
    </form>
    <p className="settings-hint">Appearance (beta): coming soon.</p>
    <Link className="profile-public-link" href={`/?profil=${user.id}`}>View public profile <ArrowUpRight size={16} /></Link>
  </>;
}

function SecuritySettings({ user, profile, notify }) {
  const [busy, setBusy] = useState(false);
  const [approval, setApproval] = useState(null);
  const [approvalError, setApprovalError] = useState(null);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [verified, setVerified] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    let active = true;
    supabase.from("message_preferences").select("require_approval").eq("user_id", user.id).maybeSingle().then(({ data, error }) => {
      if (!active) return;
      if (error) setApprovalError(error.message);
      else setApproval(data?.require_approval ?? false);
    });
    return () => { active = false; };
  }, [user.id]);

  async function changeApproval(event) {
    const next = event.target.checked;
    setApprovalBusy(true);
    const { error } = await supabase.from("message_preferences").upsert({ user_id: user.id, require_approval: next });
    if (error) notify(`Could not save message approval: ${error.message}`, "error");
    else { setApproval(next); notify("Message approval updated."); }
    setApprovalBusy(false);
  }

  async function changePassword(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const currentPassword = String(form.get("current_password"));
    const newPassword = String(form.get("new_password"));
    if (newPassword !== String(form.get("confirm_password"))) return notify("New passwords do not match.", "error");
    setBusy(true);
    try {
      await verifyPassword(user, currentPassword);
      const { error } = await supabase.auth.updateUser({ password: newPassword, current_password: currentPassword });
      if (error) throw error;
      event.target.reset();
      notify("Password updated.");
    } catch (error) { notify(`Could not change password: ${error.message}`, "error"); }
    setBusy(false);
  }

  async function changeEmail(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await verifyPassword(user, String(form.get("current_password")));
      const { error } = await supabase.auth.updateUser({ email: String(form.get("email")).trim() }, { emailRedirectTo: window.location.origin });
      if (error) throw error;
      event.target.reset();
      notify("Check your email to confirm the change. Confirmation may be required at both addresses.");
    } catch (error) { notify(`Could not change email: ${error.message}`, "error"); }
    setBusy(false);
  }

  async function unlock(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await verifyPassword(user, password);
      setVerified(true);
    } catch (error) { notify(error.message, "error"); }
    setBusy(false);
  }

  async function deleteAccount(event) {
    event.preventDefault();
    if (!profile || name !== profile.display_name) return notify("Enter your exact display name.", "error");
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session) throw new Error("Your session has expired. Sign in again.");
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ password, name }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Account deletion failed.");
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) { notify(`Account deleted, but local sign-out failed: ${signOutError.message}`, "error"); setBusy(false); return; }
      window.location.assign("/");
    } catch (error) { notify(`Could not delete account: ${error.message}`, "error"); setBusy(false); }
  }

  return <>
    <h2>Security</h2>
    <h3>Message requests</h3>
    <p className="settings-hint">Ask before accepting a new conversation from a friend. Existing conversations are unaffected.</p>
    {approvalError ? <p className="danger-text">Could not load message approval: {approvalError}</p> : approval === null ? <p className="settings-hint">Loading...</p> : <label><input type="checkbox" checked={approval} disabled={approvalBusy} onChange={changeApproval} /> Ask before accepting messages</label>}
    <h3>Change password</h3>
    <form className="profile-form" onSubmit={changePassword}>
      <label>Current password<input name="current_password" type="password" autoComplete="current-password" required /></label>
      <label>New password<input name="new_password" type="password" autoComplete="new-password" minLength={6} required /></label>
      <label>Confirm new password<input name="confirm_password" type="password" autoComplete="new-password" minLength={6} required /></label>
      <div><button className="outline-button" disabled={busy}>Change password</button></div>
    </form>
    <h3>Change email</h3>
    <p className="settings-hint">Current email: {user.email}</p>
    <form className="profile-form" onSubmit={changeEmail}>
      <label>New email<input name="email" type="email" autoComplete="email" required /></label>
      <label>Current password<input name="current_password" type="password" autoComplete="current-password" required /></label>
      <div><button className="outline-button" disabled={busy}>Change email</button></div>
    </form>
    <h3 className="danger-text">Delete account</h3>
    <p className="settings-hint">This permanently deletes your account, profile, posts, comments and uploaded files. This cannot be undone.</p>
    {!verified ? <form className="profile-form" onSubmit={unlock}>
      <label>Current password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
      <div><button className="outline-button" disabled={busy}>Verify password</button></div>
    </form> : <form className="profile-form" onSubmit={deleteAccount}>
      <p className="settings-hint">Password verified. Enter your exact display name: {profile?.display_name}</p>
      <label>Display name<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
      <div><button className="danger-button" disabled={busy || !profile || name !== profile.display_name}>{busy ? "Deleting..." : "Delete account permanently"}</button></div>
      <button className="text-button settings-cancel" type="button" onClick={() => { setVerified(false); setPassword(""); setName(""); }}>Cancel</button>
    </form>}
  </>;
}

function AgeSettings({ user, notify }) {
  const [date, setDate] = useState("");
  const [saved, setSaved] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    supabase.from("private_profile_settings").select("birth_date").eq("user_id", user.id).maybeSingle().then(({ data, error: loadError }) => {
      if (!active) return;
      if (loadError) { setError(true); notify(`Could not load age settings: ${loadError.message}`, "error"); }
      else { setDate(data?.birth_date || ""); setSaved(data?.birth_date || ""); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [user.id, notify, version]);

  async function save(event) {
    event.preventDefault();
    if (!date || !ageGroup(date)) return notify("Enter a valid date of birth. You must be at least 13.", "error");
    setBusy(true);
    const { error: saveError } = await supabase.from("private_profile_settings").upsert({ user_id: user.id, birth_date: date });
    if (saveError) notify(`Could not save date of birth: ${saveError.message}`, "error");
    else { setSaved(date); notify("Date of birth saved."); }
    setBusy(false);
  }
  return <>
    <h2>Age group</h2>
    <p className="muted">Your date of birth and age group are private and do not affect your account.</p>
    {loading ? <p className="settings-hint">Loading...</p> : error ? <button className="outline-button" onClick={() => setVersion((current) => current + 1)}>Try again</button> : <form className="profile-form" onSubmit={save}>
      <label>Date of birth<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
      <p className="settings-hint">Age group: {saved ? ageGroup(saved) || "Invalid date" : "Not set"}</p>
      <div><button className="primary-button" disabled={busy}>{busy ? "Saving..." : "Save date of birth"}</button></div>
    </form>}
  </>;
}

export default function ProfileSettings({ user, profile, onProfileChange, Avatar, notify, signOut }) {
  const [section, setSection] = useState("account");
  return <>
    <div className="page-heading"><div><p className="overline">ZCOM / YOUR ACCOUNT</p><h1>Profile settings</h1></div></div>
    <section className="settings-panel">
      <nav className="settings-nav" aria-label="Profile settings">
        {[["account", "Account"], ["security", "Security"], ["notifications", "Notifications"], ["age", "Age group"]].map(([key, label]) =>
          <button key={key} type="button" aria-current={section === key ? "page" : undefined} onClick={() => setSection(key)}>{label}</button>)}
        <button type="button" className="settings-signout" onClick={signOut}>Sign out</button>
      </nav>
      <div className="settings-content">
        {section === "account" && <AccountSettings user={user} profile={profile} onProfileChange={onProfileChange} Avatar={Avatar} notify={notify} />}
        {section === "security" && <SecuritySettings user={user} profile={profile} notify={notify} />}
        {section === "notifications" && <><h2>Notifications</h2><p className="muted">Notification settings are coming soon.</p></>}
        {section === "age" && <AgeSettings user={user} notify={notify} />}
      </div>
    </section>
  </>;
}
