import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { buildSync } from "esbuild";

const script = buildSync({
  entryPoints: ["worker/auth.ts"], bundle: true, write: false, format: "esm",
}).outputFiles[0];
const { auth, currentProfile, loginAvailable } = await import(
  "data:text/javascript;base64," + Buffer.from(script.contents).toString("base64")
);
const origin = "https://raid.example.test";
const req = (path, cookie = "", headers = {}, method = "GET") =>
  new Request(origin + path, { headers: { cookie, ...headers }, method });
const hash = (value) => createHash("sha256").update(value).digest("base64url");

function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("drizzle/0002_sessions.sql", "utf8"));
  const env = {
    APP_ORIGIN: origin,
    DISCORD_CLIENT_ID: "1234567890",
    DISCORD_CLIENT_SECRET: "only-for-this-test",
    DB: {
      prepare: (sql) => ({
        bind: (...args) => ({
          first: () => db.prepare(sql).get(...args),
          run: () => db.prepare(sql).run(...args),
        }),
      }),
      batch: (commands) => commands.map((c) => c.run()),
    },
  };
  return { db, env };
}

async function start(env, previous = "") {
  const login = await auth(req("/auth/login", previous), env);
  assert.equal(login.status, 303);
  const url = new URL(login.headers.get("Location"));
  assert.equal(url.origin + url.pathname, "https://discord.com/oauth2/authorize");
  assert.equal(url.searchParams.get("redirect_uri"), origin + "/auth/callback");
  assert.equal(url.searchParams.get("scope"), "identify");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const header = login.headers.get("Set-Cookie");
  assert.match(header, /Secure; HttpOnly; SameSite=Lax; Max-Age=600$/);
  const cookie = header.split(";")[0];
  const [state, verifier] = cookie.split("=")[1].split(".");
  assert.equal(url.searchParams.get("state"), state);
  assert.equal(url.searchParams.get("code_challenge"), hash(verifier));
  const path = "/auth/callback?code=fake&state=" + state;
  return { path, verifier, cookie: previous ? previous + "; " + cookie : cookie };
}

test("Missing configuration leaves guests signed out, even with old site headers", async () => {
  const { env } = fixture();
  assert.equal(loginAvailable(env), true);
  for (const APP_ORIGIN of [undefined, "invalid", "http://example.test", origin + "/bad"]) {
    assert.equal(loginAvailable({ ...env, APP_ORIGIN }), false);
  }
  assert.equal(loginAvailable({ ...env, DISCORD_CLIENT_SECRET: "" }), false);
  assert.equal((await auth(req("/auth/login"), {})).status, 503);
  assert.equal((await auth(new Request("https://other.test/auth/login"), env)).status, 403);
  assert.equal(await currentProfile(req("/api/session", "", {
    "oai-authenticated-user-id": "1", "oai-authenticated-user-email": "example@example.test",
  }), env), "guest");
});

test("Invalid state, wrong issuer and cancellation never contact Discord", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => { throw Error(); });
  const { env } = fixture();
  const { path, cookie } = await start(env);
  for (const attempt of [
    req(path), req(path + "z", cookie), req(path + "&iss=https://other.test", cookie),
    req(path.replace("code=fake", ""), cookie),
  ]) assert.equal((await auth(attempt, env)).status, 400);
  const denied = await auth(req(path + "&error=access_denied", cookie), env);
  assert.equal(denied.headers.get("Location"), "/");
  assert.match(denied.headers.get("Set-Cookie"), /Max-Age=0/);
  assert.equal(fetch.mock.callCount(), 0);
});

test("Successful exchange, session rotation, expiry and same-origin sign out", async (t) => {
  const { db, env } = fixture();
  let expected;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.redirect, "manual");
    assert.match(init.headers["User-Agent"], /^DiscordBot \(https:\/\/ah\.ledski\.workers\.dev, [\d.]+\)$/);
    if (url === "https://discord.com/api/oauth2/token") {
      assert.equal(init.method, "POST");
      assert.equal(init.body.get("code_verifier"), expected);
      assert.equal(init.body.get("redirect_uri"), origin + "/auth/callback");
      assert.equal(init.body.get("client_secret"), env.DISCORD_CLIENT_SECRET);
      return Response.json({ access_token: "test-token" });
    }
    assert.equal(url, "https://discord.com/api/v10/users/@me");
    assert.equal(init.headers.Authorization, "Bearer test-token");
    return Response.json({ id: "10000000000000001" });
  });
  const session = async (previous) => {
    const { path, cookie, verifier } = await start(env, previous);
    expected = verifier;
    const result = await auth(req(path, cookie), env);
    assert.equal(result.status, 303);
    assert.equal(result.headers.get("Location"), "/");
    const token = result.headers.getSetCookie().find((c) => c.startsWith("__Host-ledski-session="));
    assert.match(token, /Secure; HttpOnly; SameSite=Lax; Max-Age=2592000$/);
    assert.equal(db.prepare("SELECT digest FROM sessions").get().digest, hash(token.split(";")[0].split("=")[1]));
    return token.split(";")[0];
  };
  const profile = (token) => currentProfile(req("/api/session", token), env);
  const first = await session();
  assert.equal(await profile(first), "u10000000000000001");
  const second = await session(first);
  assert.equal(await profile(first), "guest");
  assert.equal((await auth(req("/auth/logout", second), env)).status, 405);
  const logout = (source) => auth(req("/auth/logout", second, { origin: source }, "POST"), env);
  assert.equal((await logout("https://other.test")).status, 403);
  assert.equal(await profile(second), "u10000000000000001");
  assert.equal((await logout(origin)).status, 303);
  assert.equal(await profile(second), "guest");
  const third = await session();
  db.exec("UPDATE sessions SET expires_at=0");
  assert.equal(await profile(third), "guest");
});

test("Provider errors do not start a session or expose upstream responses", async (t) => {
  const { db, env } = fixture();
  t.mock.method(globalThis, "fetch", async () => new Response("test-only error", { status: 400 }));
  const { path, cookie } = await start(env);
  const res = await auth(req(path, cookie), env);
  assert.equal(res.status, 503);
  const body = await res.text();
  assert.doesNotMatch(body, /test-only error/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 0);
});

test("A redirect from either Discord endpoint never creates a session", async (t) => {
  const { db, env } = fixture();
  let profileStage = false;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init.redirect]);
    if (profileStage && init.method === "POST")
      return Response.json({ access_token: "test-only" });
    return Response.redirect("https://example.invalid/", 307);
  });
  for (const profile of [false, true]) {
    profileStage = profile;
    const { path, cookie } = await start(env);
    const res = await auth(req(path, cookie), env);
    assert.equal(res.status, 503);
  }
  assert.deepEqual(calls, [
    ["https://discord.com/api/oauth2/token", "manual"],
    ["https://discord.com/api/oauth2/token", "manual"],
    ["https://discord.com/api/v10/users/@me", "manual"],
  ]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 0);
});
