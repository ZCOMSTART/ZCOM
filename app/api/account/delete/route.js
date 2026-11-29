import { createClient } from "@supabase/supabase-js";

const clientOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

export async function POST(request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !publicKey || !secretKey) {
    return Response.json({ error: "Account deletion is not configured. Contact the site administrator." }, { status: 503 });
  }
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return Response.json({ error: "Sign in again before deleting your account." }, { status: 401 });
  }
  let input;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  if (typeof input?.password !== "string" || !input.password || input.password.length > 1024 ||
      typeof input?.name !== "string" || !input.name || input.name.length > 50) {
    return Response.json({ error: "Enter your password and exact display name." }, { status: 400 });
  }

  const userClient = createClient(url, publicKey, {
    ...clientOptions,
    global: { headers: { Authorization: authorization } },
  });
  const { data: sessionUser, error: sessionError } = await userClient.auth.getUser(authorization.slice(7));
  if (sessionError || !sessionUser.user?.email) {
    return Response.json({ error: "Your session has expired. Sign in again." }, { status: 401 });
  }
  const verifier = createClient(url, publicKey, clientOptions);
  const { data: verified, error: passwordError } = await verifier.auth.signInWithPassword({
    email: sessionUser.user.email,
    password: input.password,
  });
  if (passwordError || verified.user?.id !== sessionUser.user.id) {
    return Response.json({ error: "Password verification failed." }, { status: 401 });
  }
  const { data: profile, error: profileError } = await userClient.from("profiles")
    .select("display_name").eq("id", sessionUser.user.id).single();
  if (profileError) {
    return Response.json({ error: "Could not verify your profile. Try again." }, { status: 500 });
  }
  if (input.name !== profile.display_name) {
    return Response.json({ error: "The display name does not match your profile." }, { status: 400 });
  }

  const admin = createClient(url, secretKey, clientOptions);
  const bucket = admin.storage.from("post-media");
  async function removeFolder(folder) {
    let previous = null;
    for (;;) {
      const { data, error } = await bucket.list(folder, { limit: 100, sortBy: { column: "name", order: "asc" } });
      if (error) throw error;
      if (!data.length) return;
      const current = JSON.stringify(data.map((item) => [item.name, item.id]));
      if (current === previous) throw new Error("Storage cleanup did not make progress.");
      previous = current;
      const files = data.filter((item) => item.id).map((item) => `${folder}/${item.name}`);
      for (const subfolder of data.filter((item) => !item.id)) await removeFolder(`${folder}/${subfolder.name}`);
      if (files.length) {
        const { error: removeError } = await bucket.remove(files);
        if (removeError) throw removeError;
      }
    }
  }
  try {
    await removeFolder(sessionUser.user.id);
  } catch (error) {
    console.error("Account media deletion failed:", error);
    return Response.json({ error: "Some files could not be deleted. Your account still exists; try again." }, { status: 500 });
  }
  const { error: deleteError } = await admin.auth.admin.deleteUser(sessionUser.user.id);
  if (deleteError) {
    console.error("Account deletion failed:", deleteError);
    return Response.json({ error: "Your account could not be deleted. Some files may already have been removed; try again." }, { status: 500 });
  }
  return Response.json({ success: true });
}
