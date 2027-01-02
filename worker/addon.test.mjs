import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { buildSync } from "esbuild";

const script = buildSync({
  stdin: {
    contents: "export { default as worker } from './worker/index'; export { runChecks } from './worker/auctions';",
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, format: "cjs", external: ["@block65/webcrypto-web-push"],
}).outputFiles[0];
const mod = { exports: {} };
new Function("module", "exports", "require", script.text)(mod, mod.exports, () => ({
  buildPushPayload: () => ({ method: "POST" }),
}));
const { worker, runChecks } = mod.exports;
const origin = "https://raid.example.test";
const market = "eu-2-110", install = "k3f9a2c81b", scope = "u1." + market;
const base = { version: 1, market, install };
const keyPath = "/api/addon/key", syncPath = "/api/addon/sync?market=" + market;
const hash = (key) => createHash("sha256").update(key).digest("base64url");
const session = (n = 1) => ({
  cookie: "__Host-ledski-session=" + String(n).repeat(43),
  "X-Ledski-Profile": "u" + n,
});
const rule = { pct: 15, buy: true, sell: true };
const bag = (c, n, id = 13452) => ({ type: "bag", id, n, c });
const watch = (c, id, value = rule) => ({ type: "watch", id, rule: value, c });
const H = 3600000, now = Date.UTC(2027, 0, 1, 20, 5), seconds = now / 1000 - 10;
const quote = [4100, 210, 65, seconds];
const items = { 13452: quote };
const catalog = JSON.parse(readFileSync("data/items.json"));
const empty = { bag: {}, watch: {}, modes: {}, kits: [], professions: {} };

function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(async () => {
    await flush();
    db.close();
  });
  t.mock.method(Date, "now", () => now);
  const fetch = t.mock.method(globalThis, "fetch", async (url) =>
    new Response(null, { status: url.startsWith("https://push.apple.com/") ? 201 : 503 }));
  for (const file of readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort())
    db.exec(readFileSync("drizzle/" + file, "utf8"));
  for (const n of [1, 2])
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(hash(String(n).repeat(43)), "u" + n, now + H);
  const DB = {
    prepare(sql) {
      const stmt = db.prepare(sql);
      const bind = (...args) => ({
        bind,
        first: () => stmt.get(...args) ?? null,
        all: () => ({ results: stmt.all(...args) }),
        run: () => /^SELECT /i.test(sql) ? { results: stmt.all(...args) } : { meta: stmt.run(...args) },
      });
      return bind();
    },
    batch(commands) {
      DB.beforeBatch?.();
      db.exec("BEGIN");
      try {
        const result = commands.map((c) => c.run());
        db.exec("COMMIT");
        return result;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };
  const env = {
    DB, APP_ORIGIN: origin, DISCORD_CLIENT_ID: "1", DISCORD_CLIENT_SECRET: "test",
    PUSH_PUBLIC: "test", PUSH_PRIVATE: "test",
  };
  const put = (k, data, at = now) => db.prepare("INSERT OR REPLACE INTO records VALUES(?,?,?)")
    .run(k, JSON.stringify(data), at);
  const row = (k) => db.prepare("SELECT data,at FROM records WHERE key=?").get(k);
  const get = (k) => JSON.parse(row(k)?.data ?? "null");
  const snap = JSON.parse(readFileSync("data/latest.json"));
  snap.at = now - H;
  snap.quotes[13452].ask = 5234;
  put("price." + market, { slot: Math.floor((now - 25 * 60000) / H), snap });
  const history = {
    at: snap.at,
    points: Array.from({ length: 336 }, (_, i) => [snap.at - (335 - i) * H, 5234 + i % 2, null]),
  };
  put("history." + market + ".13452", history);
  const pending = [];
  const ctx = { waitUntil: (task) => pending.push(task) };
  const flush = () => Promise.all(pending.splice(0));
  const call = async (path, method = "GET", headers = {}, data, status = 200) => {
    const res = await worker.fetch(new Request(origin + path, {
      method, headers: { "Content-Type": "application/json", ...headers },
      body: typeof data === "string" ? data : JSON.stringify(data),
    }), env, ctx);
    assert.equal(res.status, status, method + " " + path);
    assert.match(res.headers.get("Cache-Control"), /no-store/);
    return res.json();
  };
  const create = async () => (await call(keyPath, "POST", session())).key;
  const sync = async () => {
    const headers = { Authorization: "Bearer " + await create() };
    return {
      post: (data, status) => call(syncPath, "POST", headers, data, status),
      read: () => call(syncPath, "GET", headers),
      headers,
    };
  };
  return { db, env, call, create, sync, put, get, row, flush, fetch, snap, history };
}

test("Only the matching Discord session can manage a key. Rotation and deletion revoke it", async (t) => {
  const { call, db, create } = fixture(t);
  for (const method of ["GET", "POST", "DELETE"]) {
    await call(keyPath, method, {}, undefined, 401);
    await call(keyPath, method, { ...session(), "X-Ledski-Profile": "u2" }, undefined, 409);
  }
  const status = () => call(keyPath, "GET", session());
  assert.deepEqual(await status(), { connected: false, created: null, lastSync: null });
  await call(keyPath, "POST", { ...session(), "Sec-Fetch-Site": "cross-site" }, undefined, 403);
  const first = await create();
  assert.match(first, /^lah_[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(await status(), { connected: true, created: now, lastSync: null });
  assert.equal(db.prepare("SELECT digest FROM addon_keys").get().digest, hash(first));
  const second = await create();
  assert.notEqual(first, second);
  assert.equal(db.prepare("SELECT count(*) AS n FROM addon_keys").get().n, 1);
  const bearer = (key) => ({ Authorization: "Bearer " + key });
  await call(syncPath, "GET", bearer(first), undefined, 401);
  await call("/api/preferences", "GET", bearer(second), undefined, 401);
  await call(keyPath, "GET", bearer(second), undefined, 401);
  await call(keyPath, "DELETE", { ...session(), "Sec-Fetch-Site": "cross-site" }, undefined, 403);
  await call("/api/preferences", "DELETE", session(), undefined, 405);
  await call(syncPath, "DELETE", bearer(second), undefined, 405);
  await call(syncPath, "GET", bearer(second));
  assert.deepEqual(await call(keyPath, "DELETE", session()), { connected: false });
  await call(syncPath, "GET", bearer(second), undefined, 401);
  assert.equal(db.prepare("SELECT count(*) AS n FROM addon_keys").get().n, 0);
});

test("Sync ignores cookies, rejects missing, malformed and unknown keys, and throttles GET timestamps", async (t) => {
  const { call, sync, db } = fixture(t);
  const { headers, read, post } = await sync();
  for (const Authorization of ["", "Bearer lah_a", "Basic " + headers.Authorization, "Bearer lah_" + "Z".repeat(43)])
    assert.deepEqual(await call(syncPath, "GET", { ...session(), Authorization }, undefined, 401), { error: "Invalid key" });
  await call(syncPath, "POST", session(), base, 401);
  await call("/api/addon/sync?market=bad", "GET", headers, undefined, 400);
  const initial = await call(syncPath, "GET", { ...session(2), ...headers });
  assert.deepEqual(initial, { version: 1, market, label: "EU PvP · Alliance", at: now,
    revision: 0, prefs: empty, averages: {}, events: [], ledger: { owner:"u1", ack:{} }, ack: {} });
  const lastSync = async () => (await call(keyPath, "GET", session())).lastSync;
  assert.equal(await lastSync(), now);
  db.prepare("UPDATE addon_keys SET last_sync=?").run(now - 59999);
  await read();
  assert.equal(await lastSync(), now - 59999);
  await post(base);
  assert.equal(await lastSync(), now);
  db.prepare("UPDATE addon_keys SET last_sync=?").run(now - 60000);
  await read();
  assert.equal(await lastSync(), now);
});

test("Full upload preserves phone kits, plans, modes and other professions. Replay is a no-op", async (t) => {
  const { call, sync, get, row, flush } = fixture(t);
  const { post, read } = await sync();
  const plan = {
    created: now, bought: [], source: { best: false, needs: { 13452: 4 }, steps: [] },
    config: { visits: 1, deadline: "2027-01-10T15:00", minSaving: 0,
      windows: [{ days: [1], from: 9, to: 18 }] },
    result: { total: 40, single: 40, savings: 0, missing: 0,
      sessions: [{ at: now, until: now + H, total: 40, lines: [{ id: 13452, n: 4, price: 10, pattern: false }] }] },
  };
  const kits = [{ preset: "Warrior - Fury", name: "Raid", engineering: true, items: { 13452: 4 }, plan }];
  const phone = { kits, watch: { 13454: rule }, bag: { 13454: 3 }, modes: { 13454: 2 },
    professions: { Engineering: [10646] } };
  const saved = await call("/api/preferences", "POST", session(), phone);
  const upload = { ...base, items: { 13452: [4880, 210, 65, seconds] }, changes: [
    { ...bag(11, 20), mode: 0 }, watch(12, 13452), watch(13, 13454, null),
    { c: 14, type: "professions", profession: "Alchemy", ids: [13452, 13454, 10646, 13452] },
  ] };
  const result = await post(upload);
  assert.deepEqual(result, { ok: true, revision: saved.revision + 1, ack: 14, items: 1 });
  await flush();
  const expected = { kits, bag: { 13454: 3, 13452: 20 }, modes: { 13454: 2, 13452: 0 },
    watch: { 13452: rule }, professions: { Engineering: [10646], Alchemy: [13452, 13454] } };
  const download = await read();
  assert.deepEqual(download.prefs, expected);
  assert.deepEqual(download.ack, { [install]: 14 });
  assert.deepEqual(download.averages, { 13452: 5234.5 });
  assert.equal(download.revision, result.revision);
  assert.deepEqual(get("live." + scope), { items: upload.items });
  const state = () => ["prefs.", "live.", "addon.", "monitor."].map((k) => row(k + scope));
  const before = state();
  assert.deepEqual(await post(upload), result);
  await flush();
  assert.deepEqual(state(), before);
  assert.deepEqual((await call("/api/preferences", "GET", session())).prefs, expected);
});

test("Bad envelopes and bodies over 64 KiB change nothing, including last_sync", async (t) => {
  const { sync, db, call } = fixture(t);
  const { post, headers } = await sync();
  const body = { ...base, items, changes: [bag(1, 1)] };
  for (const bad of [
    "{", null, [], {}, { ...body, version: "1" }, { ...body, market: "us-2-110" },
    ...["a", "Abc123", "abcdef!", "a".repeat(21), 123456].map((install) => ({ ...body, install })),
    { ...body, items: [] }, { ...body, items: null }, { ...body, changes: {} },
    { ...body, changes: Array(301).fill(bag(1, 3)) },
  ]) await post(bad, 400);
  await call("/api/addon/sync", "POST", headers, body, 400);
  const exact = JSON.stringify(body).padEnd(65536);
  await post(exact + " ", 413);
  await post(JSON.stringify({ ...body, pad: "ø".repeat(33000) }), 413);
  assert.equal(db.prepare("SELECT last_sync FROM addon_keys").get().last_sync, null);
  assert.equal(db.prepare("SELECT count(*) AS n FROM records WHERE key LIKE '%.u1.%'").get().n, 0);
  assert.equal((await post(exact)).items, 1);
});

test("Skip invalid entries and acknowledge invalid edits without dropping neighboring changes", async (t) => {
  const { sync, get } = fixture(t);
  const { post, read } = await sync();
  const result = await post({ ...base, items: {
    ...items, 12460: quote, 99999999: quote, 13454: [1, 1, 1, now], 13457: [1, 1, 1, now / 1000 - 86401],
    13456: [1, 1, 1, now / 1000 + 301], 13458: [0, 0, 0, seconds], 13459: [1, -1, 1, seconds],
    13461: [1, 1, 1.1, seconds], 5634: ["1", 1, 1, seconds], 3387: [1, 1], 8410: null,
  }, changes: [
    bag(1, 1), bag(2, -1), bag(3, 10000), bag(4, 0.7), bag(5, 3, 99999999),
    { ...bag(6, 2), mode: 5 }, watch(7, 13452, { ...rule, pct: 100 }),
    { type: "professions", c: 8, profession: "Unknown", ids: [13452] },
    bag(9, 9999, 13454), watch(10, 13454, { ...rule, low: 10, high: 5 }),
  ] });
  assert.equal(result.ack, 10);
  assert.equal(result.items, 1);
  assert.deepEqual(get("live." + scope), { items });
  const state = await read();
  assert.deepEqual(state.prefs, { ...empty, bag: { 13452: 1, 13454: 9999 } });
  assert.deepEqual(state.ack, { [install]: 10 });
});

test("Counters are independent, preserve modes, and retain the ten most recent installs", async (t) => {
  const { sync } = fixture(t);
  const { post, read } = await sync();
  const other = "123456";
  const a = { ...base, changes: [{ ...bag(11, 2), mode: 4 }, bag(12, 4, 13454)] };
  await post(a);
  await post({ ...base, install: other, changes: [bag(2, 6), bag(1, 3)] });
  const before = await read();
  assert.deepEqual(before.prefs.bag, { 13452: 6, 13454: 4 });
  assert.deepEqual(before.prefs.modes, { 13452: 4 });
  assert.deepEqual(before.ack, { [install]: 12, [other]: 2 });
  await post(a);
  assert.deepEqual(await read(), before);
  await post({ ...base, install: other, changes: [bag(3, 0)] });
  assert.deepEqual((await read()).prefs.modes, {});
  assert.deepEqual((await read()).prefs.bag, { 13454: 4 });
  for (let i = 0; i < 8; i++) await post({ ...base, install: "install" + i });
  await post(base);
  await post({ ...base, install: "newest" });
  const { ack } = await read();
  assert.equal(Object.keys(ack).length, 10);
  assert.equal(ack[install], 12);
  assert.equal(ack[other], undefined);
  assert.equal(ack.newest, 0);
});

test("A 37th watch is skipped and counted. A removal frees a spot immediately", async (t) => {
  const { get, sync } = fixture(t);
  const { post } = await sync();
  const ids = catalog.slice(0, 37).map((it) => it.id);
  const result = await post({ ...base, changes: ids.map((id, i) => watch(i + 1, id)) });
  assert.equal(result.ack, 37);
  const current = () => get("prefs." + scope).watch;
  assert.equal(Object.keys(current()).length, 36);
  assert.equal(current()[ids[36]], undefined);
  await post({ ...base, changes: [watch(38, ids[0], null), watch(39, ids[36])] });
  assert.deepEqual(current()[ids[36]], rule);
  assert.equal(current()[ids[0]], undefined);
});

test("Watch edits from either client reset just that alert and preserve the event list", async (t) => {
  const { call, get, put, sync } = fixture(t);
  const { post } = await sync();
  const prefs = { bag: {}, watch: { 13452: rule, 13454: rule } };
  await call("/api/preferences", "POST", session(), prefs);
  const event = [{ id: 13454, kind: "buy", price: 4100, avg: 5234, at: now, key: market }];
  const monitor = { prices: { 13452: "buy", 13454: "sell" }, event, at: now };
  put("monitor." + scope, monitor);
  await post({ ...base, changes: [watch(1, 13452, { ...rule, pct: 10 })] });
  assert.deepEqual(get("monitor." + scope), { ...monitor, prices: { 13454: "sell" } });
  await call("/api/preferences", "POST", session(), { ...prefs, watch: {} });
  assert.deepEqual(get("monitor." + scope), { ...monitor, prices: {} });
});

test("A racing phone save is reread, and a persistent race returns 409 without an ack or scan", async (t) => {
  const { env, put, row, get, sync } = fixture(t);
  const { post } = await sync();
  const key = "prefs." + scope;
  put(key, empty, 1);
  let attempts = 0;
  env.DB.beforeBatch = () => {
    if (++attempts === 1) put(key, { ...empty, bag: { 13454: 22 } }, 2);
  };
  await post({ ...base, changes: [bag(1, 7)] });
  assert.equal(attempts, 2);
  assert.deepEqual(get(key).bag, { 13452: 7, 13454: 22 });
  const ack = row("addon." + scope);
  attempts = 0;
  env.DB.beforeBatch = () => put(key, empty, now + ++attempts);
  await post({ ...base, items, changes: [bag(2, 9)] }, 409);
  assert.equal(attempts, 4);
  assert.deepEqual(row("addon." + scope), ack);
  assert.equal(row("live." + scope), undefined);
  assert.deepEqual(get(key), empty);
});

test("A D1 failure rolls back the whole batch. The same request succeeds on retry", async (t) => {
  const { db, row, sync } = fixture(t);
  const { post } = await sync();
  db.exec("CREATE TRIGGER fail BEFORE INSERT ON records WHEN NEW.key LIKE 'prefs.%' BEGIN SELECT RAISE(ABORT,'test'); END");
  const data = { ...base, items, changes: [bag(9, 7)] };
  t.mock.method(console, "error", () => {});
  await post(data, 503);
  for (const prefix of ["addon.", "prefs.", "live."]) assert.equal(row(prefix + scope), undefined);
  assert.equal(db.prepare("SELECT last_sync FROM addon_keys").get().last_sync, null);
  db.exec("DROP TRIGGER fail");
  assert.equal((await post(data)).ack, 9);
});

test("Market merges only newer prices for the owner, recalculates quests, and expires old entries", async (t) => {
  const { call, sync, snap, get, row, put } = fixture(t);
  const { post } = await sync();
  const marketFor = (headers) => call("/api/market?market=" + market, "GET", headers);
  const guest = await marketFor({});
  const cached = row("price." + market);
  const expired = [100, 1, 1, now / 1000 - 86401];
  put("live." + scope, { items: { 13459: expired } });
  await post({ ...base, items: { ...items, 12436: [500, 1, 1, seconds], 13454: [400, 0, 0, snap.at / 1000] } });
  await post({ ...base, items: { 13452: [1, 1, 1, seconds - 1] } });
  const owner = await marketFor(session());
  assert.deepEqual(owner.quotes[13452], {
    ...guest.quotes[13452], ask: 4100, qty: 210, depth: 65, live: seconds * 1000,
  });
  assert.equal(owner.at, snap.at);
  assert.equal(owner.quotes[12460].ask, 500);
  assert.deepEqual(owner.quotes[13454], guest.quotes[13454]);
  assert.deepEqual(await marketFor(session(2)), guest);
  assert.deepEqual(await marketFor({}), guest);
  assert.deepEqual(row("price." + market), cached);
  assert.equal(get("live." + scope).items[13459], undefined);
  await post({ ...base, items: { 13452: [4200, 0, 0, seconds + 1] } });
  assert.equal((await marketFor(session())).quotes[13452].ask, 4200);
  put("price." + market, { ...get("price." + market), snap: { ...snap, at: now } });
  assert.equal((await marketFor(session())).quotes[13452].live, undefined);
});

test("An immediate scan and hourly check deliver once, timestamp each item, and keep history public", async (t) => {
  const { env, sync, put, get, flush, fetch, snap, history } = fixture(t);
  const { post, read } = await sync();
  const url = "https://push.apple.com/test";
  put("device.u1.test", { endpoint: url, keys: { p256dh: "a".repeat(87), auth: "b".repeat(22) } });
  put("history." + market + ".13452", { at: snap.at - H, points: history.points.slice(0, -1) });
  put("history." + market + ".13454", history);
  const data = { ...base, items: { ...items, 13454: [4000, 1, 1, seconds + 5] },
    changes: [watch(1, 13452), watch(2, 13454)] };
  await post(data);
  assert.equal((await flush()).length, 1);
  const state = await read();
  assert.deepEqual(state.events.map((e) => [e.id, e.at, e.kind, e.price, e.key]), [
    [13454, (seconds + 5) * 1000, "buy", 4000, market], [13452, seconds * 1000, "buy", 4100, market],
  ]);
  assert.equal(get("history." + market + ".13452").points.at(-1)[1], snap.quotes[13452].ask);
  await post(data);
  await Promise.all([flush(), runChecks(env)]);
  assert.deepEqual((await read()).events, state.events);
  assert.equal(fetch.mock.calls.filter((c) => c.arguments[0] === url).length, 1);
  // The hourly and upload checks can also race on a newly triggered rule.
  await post({ ...base, changes: [watch(3, 13452, { ...rule, pct: 10 })] });
  await Promise.all([runChecks(env), runChecks(env)]);
  assert.equal((await read()).events.length, 3);
  assert.equal(fetch.mock.calls.filter((c) => c.arguments[0] === url).length, 2);
});

test("Unavailable or short history skips only those averages. Events are newest first and capped at 50", async (t) => {
  const { sync, put, snap } = fixture(t);
  const { read } = await sync();
  put("prefs." + scope, { ...empty, watch: { 13452: rule, 13454: rule, 13457: rule } });
  put("history." + market + ".13457", { at: snap.at, points: [[now, 10, null]] });
  put("monitor." + scope, { event: Array.from({ length: 60 }, (_, at) => ({ at })) });
  const state = await read();
  assert.deepEqual(state.averages, { 13452: 5234.5 });
  assert.equal(state.events.length, 50);
  assert.equal(state.events[0].at, 59);
  assert.equal(state.events.at(-1).at, 10);
});

test("Concurrent installs merge and separate markets never share preferences, acks or prices", async (t) => {
  const { call, sync, get } = fixture(t);
  const { post, read, headers } = await sync();
  const other = "another01";
  await Promise.all([
    post({ ...base, items, changes: [bag(1, 20)] }),
    post({ ...base, install: other, items: { 13454: [3210, 1, 0, seconds] }, changes: [bag(1, 10, 13454)] }),
  ]);
  const merged = await read();
  assert.deepEqual(merged.ack, { [install]: 1, [other]: 1 });
  assert.deepEqual(merged.prefs.bag, { 13452: 20, 13454: 10 });
  assert.deepEqual(get("live." + scope).items, { ...items, 13454: [3210, 1, 0, seconds] });
  const secondMarket = "us-2-110";
  const path = "/api/addon/sync?market=" + secondMarket;
  const fresh = await call(path, "GET", headers);
  assert.deepEqual(fresh.ack, {});
  assert.deepEqual(fresh.prefs, empty);
  await call(path, "POST", headers, { ...base, market: secondMarket, changes: [bag(1, 5)] });
  assert.deepEqual((await call(path, "GET", headers)).prefs.bag, { 13452: 5 });
  assert.deepEqual(await read(), merged);
  assert.equal(get("live.u1." + secondMarket), null);
});

test("The 300-change and timestamp boundaries are inclusive, and fresh live asks survive stale feeds", async (t) => {
  const { sync, put, get, flush, snap } = fixture(t);
  const { post, read } = await sync();
  const old = now - 25 * H;
  put("price." + market, { ...get("price." + market), snap: { ...snap, at: old } });
  const changes = Array.from({ length: 299 }, (_, i) => bag(i + 1, i + 1));
  changes.push(watch(300, 13452, { ...rule, low: 4300 }));
  const result = await post({ ...base, changes, items: {
    13454: [5000, 0, 0, now / 1000 - 86400],
    13452: [4100, 1, 0, now / 1000 + 300],
  } });
  assert.equal(result.ack, 300);
  assert.equal(result.items, 2);
  await flush();
  const state = await read();
  assert.equal(state.prefs.bag[13452], 299);
  assert.equal(state.events[0].at, now + 300000);
  assert.equal(state.events[0].price, 4100);
});

test("Sell reminders round trip between addon and app without changing raid quantities", async t => {
  const { call, sync, put, snap } = fixture(t);
  const { post, read } = await sync();
  const sale = { id: 274275, n: 7, minutes: 0, at: Date.parse("2027-01-03T19:00Z"), target: 473153 };
  await post({ ...base, changes: [bag(1, 8), { c: 2, type: "sale", ...sale }] });
  const saved = await call("/api/preferences?market=" + market, "GET", session());
  assert.deepEqual(saved.prefs.sales, [sale]);
  assert.deepEqual(saved.prefs.bag, {13452: 8});
  const save = sales => call("/api/preferences?market=" + market, "POST", session(),
    { ...saved.prefs, sales }, 400);
  for (const sales of [[sale, sale], [null], [{ ...sale, id: 8410 }], [{ ...sale, minutes: 12 }],
    [{ ...sale, n: 0 }], [{ ...sale, at: sale.at + 1 }], [{ ...sale, target: -1 }]]) await save(sales);
  const changed = { ...sale, minutes: 15 };
  await call("/api/preferences?market=" + market, "POST", session(), { ...saved.prefs, sales: [changed] });
  assert.deepEqual((await read()).prefs.sales, [changed]);
  await post({ ...base, changes: [{ c: 3, type: "sale", ...sale, n: 0 }] });
  assert.deepEqual((await read()).prefs.sales, []);
  const path = "/api/history?market=" + market + "&id=13452";
  const points = Array.from({ length: 336 }, (_, i) =>
    [snap.at - (335 - i) * H, i % 168 < 3 ? 9000 : 5000, 4]);
  put("history." + market + ".13452", { at: snap.at, points });
  const data = await call(path + "&sell=1");
  assert.ok(data.windows.length && data.windows.every(([at, price]) => at > now && price === 9000));
  assert.deepEqual((await call(path)).points, points);
});

test("Trades have a separate acknowledgement, replay safely and keep partial cost and losses", async t => {
  const {sync,call} = fixture(t);
  const {read,post} = await sync();
  const events = [
    {seq:1, id:13452, at:now-8000000, n:4, cost:20001, kind:"buy", proceeds:0},
    {seq:2, id:13452, at:now-2000, n:2, cost:10000, kind:"sale", proceeds:15000,
      info:{gross:15800,listed:now-7800000,sold:now-5400000,method:"notice"}},
    {seq:3, id:13452, at:now-1000, n:1, cost:5000, kind:"manual", proceeds:3000},
  ];
  const path = "/api/investments?market="+market;
  const history = () => call(path,"GET",session());
  const upload = { ...base, owner:"u1", trades:events };
  await post({...upload,trades:events.slice(0,1)});
  await post({...upload,changes:[bag(9,7)]});
  await post(upload);
  assert.equal((await read()).ledger.ack[install],3);
  assert.deepEqual((await read()).prefs.bag,{13452:7});
  const r = await history();
  assert.deepEqual(r.rows,events.slice().reverse());
  assert.deepEqual(r.open,[{id:13452,n:1,cost:5001}]);
  assert.equal(r.soldCost,15000);
  assert.equal(r.proceeds,18000);
  assert.equal(r.realized,3000);
  await post({...upload,trades:[{...events[0],seq:4,n:1,cost:5001,kind:"remove"}]});
  assert.deepEqual((await history()).open,[]);
  assert.equal((await history()).realized,3000);
  await call(path,"GET",{},undefined,401);
  await call(path,"GET",{...session(),"X-Ledski-Profile":"u2"},undefined,409);
  await call(path+"&offset=-2","GET",session(),undefined,400);
  assert.deepEqual((await call(path,"GET",session(2))).rows,[]);
  assert.deepEqual((await call("/api/investments?market=us-2-110","GET",session())).rows,[]);
});

test("Ledger rejects malformed entries, skips gaps and does not transfer another profile's history", async t => {
  const {sync,call} = fixture(t);
  const {read,post} = await sync();
  const trade = {seq:1,id:13452,at:now,n:1,cost:1000,proceeds:0,kind:"buy"};
  const send = (trades,code=200,owner="u1") => post({...base,owner,trades},code);
  await send([trade],200,"u2");
  await send([{...trade,seq:2}]);
  assert.deepEqual((await read()).ledger.ack,{});
  for (const invalid of [{seq:0},{cost:-1},{kind:"sale"},{kind:"other"},{n:0},{n:1.2},
      {at:now+360000},{id:8410},{proceeds:8}]) await send([{...trade,...invalid}],400);
  await send([trade,trade],400);
  const rows = Array.from({length:100},(_,i)=>({...trade,seq:i+1}));
  await send([...rows,trade],400);
  await send(rows);
  await send(rows);
  const history = n => call("/api/investments?market="+market+"&offset="+n,"GET",session());
  assert.equal((await history(0)).rows[0].seq,100);
  assert.equal((await history(0)).more,true);
  assert.equal((await history(50)).more,false);
  assert.equal((await history(50)).rows[49].seq,1);
  assert.equal((await read()).ledger.ack[install],100);
});

test("A first watch without an existing monitor does not delay a trade in the same upload", async t => {
  const {sync} = fixture(t);
  const {read,post} = await sync();
  await post({...base,owner:"u1",changes:[watch(1,13452)],
    trades:[{seq:1,id:13452,at:now,n:1,cost:1000,proceeds:0,kind:"buy"}]});
  assert.equal((await read()).ledger.ack[install],1);
});

test("A competing save cannot commit trades ahead of a failed sync", async t => {
  const {env,put,sync,call} = fixture(t);
  const {read,post} = await sync();
  const upload = {...base, owner:"u1", changes:[bag(1,7)],
    trades:[{seq:1,id:13452,at:now,n:2,cost:10000,proceeds:0,kind:"buy"}]};
  let version = 1;
  env.DB.beforeBatch = () => put("prefs."+scope,empty,version++);
  await post(upload,409);
  delete env.DB.beforeBatch;
  assert.deepEqual((await read()).ledger.ack,{});
  await post(upload);
  assert.equal((await read()).ledger.ack[install],1);
  assert.equal((await call("/api/investments?market="+market,"GET",session())).rows.length,1);
});

test("Two installations keep independent sequences and a collected loss is counted once", async t => {
  const {sync,call} = fixture(t);
  const {read,post} = await sync();
  const buy = {seq:1,id:13452,at:now-3*H,n:1,cost:400000,proceeds:0,kind:"buy"};
  const sale = {seq:2,id:13452,at:now,n:1,cost:400000,proceeds:380000,kind:"sale",
    info:{gross:400000,listed:now-3*H,sold:now-2*H,mail:now-H,method:"mail"}};
  const other = "other12345";
  await post({...base,owner:"u1",trades:[buy]});
  await post({...base,owner:"u1",install:other,trades:[buy]});
  await post({...base,owner:"u1",trades:[{...sale,info:{...sale.info,mail:now}}]},400);
  for (let i=0;i<2;i++) await post({...base,owner:"u1",trades:[sale]});
  const data = await call("/api/investments?market="+market,"GET",session());
  assert.deepEqual((await read()).ledger.ack,{[install]:2,[other]:1});
  assert.deepEqual(data.open,[{id:13452,n:1,cost:400000}]);
  assert.deepEqual(data.rows,[sale,buy,buy]);
  assert.equal(data.realized,-20000);
  assert.equal(data.proceeds,380000);
});
