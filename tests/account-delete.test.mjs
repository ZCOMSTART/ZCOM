import assert from "node:assert/strict";
import { after, test } from "node:test";
import { POST } from "../app/api/account/delete/route.js";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
after(() => {
  globalThis.fetch = originalFetch;
  for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"]) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

const id = "11111111-1111-4111-8111-111111111111";
const user = { id, email: "test@example.invalid", aud: "authenticated", role: "authenticated" };
const json = (body, status = 200) => Response.json(body, { status });
const request = (password = "correct", name = "Test User") => new Request("http://localhost/api/account/delete", {
  method: "POST",
  headers: { authorization: "Bearer session-token", "content-type": "application/json" },
  body: JSON.stringify({ password, name }),
});

function mockSupabase({ paths = [], failRemoval = false, skipRemoval = false } = {}) {
  const files = new Set(paths);
  const removed = [];
  let deleted = false;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const method = options.method || "GET";
    const body = options.body ? JSON.parse(options.body) : {};
    if (url.pathname === "/auth/v1/user") return json(user);
    if (url.pathname === "/auth/v1/token") {
      if (body.password !== "correct") return json({ msg: "Invalid credentials" }, 400);
      return json({ access_token: "verified", refresh_token: "refresh", token_type: "bearer", expires_in: 3600, user });
    }
    if (url.pathname === "/rest/v1/profiles") return json({ display_name: "Test User" });
    if (url.pathname === "/storage/v1/object/list/post-media") {
      const entries = new Map();
      for (const path of files) {
        if (!path.startsWith(`${body.prefix}/`)) continue;
        const remaining = path.slice(body.prefix.length + 1);
        const [name, ...tail] = remaining.split("/");
        entries.set(name, { name, id: tail.length ? null : name });
      }
      return json([...entries.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, body.limit));
    }
    if (url.pathname === "/storage/v1/object/post-media" && method === "DELETE") {
      if (failRemoval) return json({ message: "Storage unavailable" }, 500);
      for (const path of body.prefixes) { removed.push(path); if (!skipRemoval) files.delete(path); }
      return json([]);
    }
    if (url.pathname === `/auth/v1/admin/users/${id}`) {
      if (method === "DELETE") { deleted = true; return json({}); }
      return json(user);
    }
    throw new Error(`Unexpected mock request: ${method} ${url.pathname}`);
  };
  return { files, removed, wasDeleted: () => deleted };
}

test("deletion requires server configuration, password and exact display name", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "public-test-key";
  delete process.env.SUPABASE_SECRET_KEY;
  assert.equal((await POST(request())).status, 503);
  process.env.SUPABASE_SECRET_KEY = "server-test-key";
  const mock = mockSupabase({ paths: [`${id}/post.jpg`] });
  assert.equal((await POST(new Request("http://localhost/api/account/delete", { method: "POST" }))).status, 401);
  assert.equal((await POST(request("wrong"))).status, 401);
  assert.equal((await POST(request("correct", "wrong"))).status, 400);
  assert.equal(mock.removed.length, 0);
  assert.equal(mock.wasDeleted(), false);
});

test("deletion removes paginated and nested files before the account", async () => {
  const paths = Array.from({ length: 205 }, (_, i) => `${id}/post-${i}.jpg`);
  paths.push(`${id}/avatars/avatar.png`);
  const mock = mockSupabase({ paths });
  const response = await POST(request());
  assert.equal(response.status, 200);
  assert.equal(mock.files.size, 0);
  assert.equal(mock.removed.length, paths.length);
  assert.equal(mock.wasDeleted(), true);
});

test("storage failure leaves the account intact and reports the failure", async () => {
  const mock = mockSupabase({ paths: [`${id}/post.jpg`], failRemoval: true });
  const response = await POST(request());
  assert.equal(response.status, 500);
  assert.equal(mock.wasDeleted(), false);
  assert.match((await response.json()).error, /account still exists/i);
});

test("deletion stops if storage makes no progress", async () => {
  const mock = mockSupabase({ paths: [`${id}/post.jpg`], skipRemoval: true });
  const response = await POST(request());
  assert.equal(response.status, 500);
  assert.equal(mock.removed.length, 1);
  assert.equal(mock.wasDeleted(), false);
});
