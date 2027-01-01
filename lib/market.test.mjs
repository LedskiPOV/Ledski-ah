import test from "node:test";
import a from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
const root = process.cwd();
const require = createRequire(import.meta.url);
const { buildSync } = require(root + "/node_modules/esbuild");
const read = (f) => JSON.parse(readFileSync(f));
const {
  outputFiles: [output],
} = buildSync({
  stdin: {
    contents:
      "export * from './lib/market';export * from './lib/basket';export * from './lib/source';export * from './worker/auctions'; export * from './lib/kits'; export * from './lib/kit-slots'; export * from './lib/kit-coverage'; export * from './lib/auctionator'; export * from './lib/kit-shopping'; export * from './lib/session-plan';export * from './lib/economy';export * from './lib/visit-check'",
    resolveDir: root,
  },
  bundle: true,
  external: ["@block65/webcrypto-web-push", "./worker/auth"],
  platform: "node",
  format: "cjs",
  write: false,
});
const func = new Function("module", "exports", "require", output.text);
const mod = { exports: {} };
// Only the test harness assigns identities. Request headers cannot choose one.
const profiles = new WeakMap();
const pushes = [], payloads = [];
func(mod, mod.exports, (name) => {
  if (name === "./worker/auth")
    return {
      currentProfile: async (req) => profiles.get(req) ?? "guest",
      loginAvailable: (env) => !!env.APP_ORIGIN,
    };
  if (name === "@block65/webcrypto-web-push")
    return {
      buildPushPayload({ data }, sub, vapid) {
        payloads.push(data);
        pushes.push([data.profile, sub.endpoint, vapid.subject]);
        return { method: "POST" };
      },
    };
  return require(name);
});
const {
  H,
  D,
  byId,
  items,
  signal,
  withQuests,
  cost,
  reference,
  standard,
  project,
  historyOf,
  sumSeries,
  api,
  runChecks,
} = mod.exports;
const key = "us-2-110",
  id = 13452,
  t = Date.UTC(2027, 0, 1, 13, 15),
  now = t + 20 * 60000;
const offer = (ask) => ({
  ask,
  open: ask,
  s: Array(24).fill(ask),
  daily: [[t - D, ask]],
  mkt: ask,
  depth: null,
  qty: 1,
  sold: null,
});
const quote = (prices) =>
  Object.fromEntries(
    Object.entries(prices).map(([id, ask]) => [id, offer(ask)]),
  );
const snap = (prices) => ({
  key,
  at: t,
  quotes: quote(prices),
  mktAt: t,
  dailyAt: t,
});
const hist = (p = 100, time = t, n = 336) => ({
  at: time,
  points: Array.from({ length: n }, (_, k) => [time - (n - 1 - k) * H, p, 4]),
});
const oldNow = Date.now;
Date.now = () => now;
// All requests intercepted. No Internet, no device registrations.
let requests = [];
globalThis.fetch = async (url) => {
  requests.push(url);
  return new Response("No upstream by design", { status: 503 });
};
const leader = { id: "123456789012345678" };
const player = { id: "1234567890123456789" };
const migrations = readdirSync("drizzle")
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync("drizzle/" + name, "utf8"));
class Mock {
  db = new DatabaseSync(":memory:");
  env = {
    DB: this,
    APP_ORIGIN: "https://invalid.test",
    PUSH_PUBLIC: "test",
    PUSH_PRIVATE: "test",
  };
  constructor() {
    for (const sql of migrations) this.db.exec(sql);
  }
  put(key, data) {
    this.db
      .prepare("INSERT OR REPLACE INTO records(key,data,at) VALUES(?,?,?)")
      .run(key, JSON.stringify(data), Date.now());
  }
  price(prices, at = t) {
    this.put("price." + key, {
      slot: Math.floor((now - 25 * 60000) / H),
      snap: { ...snap(prices), at },
    });
  }
  history(id, p = 100, at = t) {
    this.put("history." + key + "." + id, hist(p, at));
  }
  prepare(sql) {
    const statement = this.db.prepare(sql);
    const bind = (...args) => ({
      bind,
      first: async () => statement.get(...args) ?? null,
      run: async () => ({ meta: statement.run(...args) }),
      all: async () => ({ results: statement.all(...args) }),
    });
    return bind();
  }
  async batch(statements) {
    this.db.exec("BEGIN");
    try {
      const results = await Promise.all(statements.map((s) => s.run()));
      this.db.exec("COMMIT");
      return results;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  async profile(user) {
    const [status, { profile }] = await this.call("session", undefined, user);
    a.equal(status, 200);
    return profile;
  }
  async call(path, body, user = leader, profile, revision) {
    const headers = { "content-type": "application/json" };
    if (path === "preferences" || path === "device")
      headers["X-Ledski-Profile"] = profile ?? (await this.profile(user));
    if (revision !== undefined) headers["X-Ledski-Revision"] = String(revision);
    const req = new Request(
      "https://invalid.test/api/" +
        path +
        (path.includes("?") ? "&" : "?") +
        "market=" +
        key,
      {
        method: body ? "POST" : "GET",
        headers,
        body: JSON.stringify(body),
      },
    );
    if (user) profiles.set(req, "u" + user.id);
    const res = await api(req, this.env);
    return [res.status, await res.json()];
  }
  async prefs(watch, bag = {}) {
    return (await this.call("preferences", { bag, watch }))[0];
  }
  async scan() {
    return (await runChecks(this.env))[0];
  }
}
test("All material IDs, unique IDs, positive counts", () => {
  a.equal(Object.keys(byId).length, items.length);
  for (const i of items)
    if (i.mats) {
      a.ok(i.mats.length && i.yieldCount > 0, i.name);
      for (const [id, n] of i.mats) a.ok(byId[id] && n >= 1, i.name + id);
    }
});
test("Calculated quest prices, complete data and absent components", () => {
  const raw = snap({
    8391: 200,
    8392: 50,
    8393: 30,
    8396: 90,
    12431: 22,
    12436: 66,
  });
  const s = withQuests(raw);
  const q = s.quotes;
  for (const [i, v] of [
    [8410, 730],
    [8412, 320],
    [12451, 22],
    [12460, 66],
  ]) {
    a.equal(q[i].ask, v);
    a.equal(q[i].mkt, v);
    a.equal(q[i].s[2], v);
    a.deepEqual(q[i].daily, [[t - D, v]]);
  }
  a.equal(q[8423].ask, null);
  a.deepEqual(q[8423].daily, []);
  a.equal(raw.quotes[8410], undefined);
  a.equal(cost(byId[8423], q, 1, true), null);
});
test("Juju and recipe cart batches, vendor prices, and per-output costs", () => {
  const q = quote({
    12436: 666,
    13465: 100,
    13466: 200,
    8925: 2500,
    15994: 100,
    12359: 80,
    15992: 40,
    14047: 20,
  });
  for (const n of [1, 2, 3, 4, 5, 6, 10, 99, 100, 9999]) {
    a.equal(cost(byId[12460], q, n, true), Math.ceil(n / 3) * 3 * 666);
    a.equal(cost(byId[15993], q, n, true), Math.ceil(n / 3) * 520);
  }
  a.equal(cost(byId[12460], q, 1, false), 666);
  a.equal(cost(byId[13452], q, 3, true), 3300);
  a.equal(cost(byId[13452], q, 3, true, false), 9300);
  q[8925].ask = null;
  a.equal(cost(byId[13452], q, 1, true), 1100);
  q[8925].ask = 150;
  a.equal(cost(byId[13452], q, 1, true), 1100);
});
test("Aligned series omit hours lacking any required material and never infer sold", () => {
  const a1 = [
      [t - 2 * H, 10, 1],
      [t - H, 12, 3],
      [t, 14, 1],
    ],
    a2 = [
      [t - H, 17, 1],
      [t, 19, 1],
    ],
    a3 = [[t, 20, 1]];
  a.deepEqual(sumSeries(byId[8410], { 8391: a1, 8392: a2, 8393: a3 }), [
    [t, 100, null],
  ]);
  a.deepEqual(
    sumSeries(byId[12451], { 12431: a1 }),
    a1.map(([t, p]) => [t, p, null]),
  );
});
test("Rule edges, missing baseline, quest never signals sell", () => {
  a.equal(reference(hist().points), 100);
  a.equal(reference(hist(100, t, 168).points), null);
  a.equal(reference(hist(100, t, 169).points), 100);
  a.equal(signal(standard, 85, 100), "buy");
  a.equal(signal(standard, 115, 100), "sell");
  a.equal(signal(standard, 86, 100), null);
  a.equal(signal(standard, 150, 100, true), null);
  a.equal(signal(standard, 100, null), null);
  a.equal(signal({ ...standard, low: 101 }, 100, null), "buy");
});
test("D1 API validates prefs, scan de-duplicates, clears and retriggers; quest never sells", async () => {
  const db = new Mock();
  a.equal(await db.prefs({ [id]: standard, 12451: standard }), 200);
  db.history(id);
  db.history(12431);
  for (const [p, n] of [
    [80, 1],
    [80, 0],
    [100, 0],
    [80, 1],
    [130, 1],
  ]) {
    db.price({ [id]: p, 12431: 140 });
    const scan = await db.scan();
    a.equal(scan.events.length, n);
    a.equal(scan.delivered, 0);
  }
  const [_, v] = await db.call("preferences");
  a.deepEqual(
    v.events.map((e) => e.kind),
    ["sell", "buy", "buy"],
  );
  a.equal(await db.prefs({ [id]: standard }, { [id]: -5 }), 400);
  a.equal(await db.prefs({ [id]: { ...standard, pct: 101 } }), 400);
  db.price({ [id]: 10 }, t - 3 * H);
  a.ok((await db.scan()).stale);
});
test("D1 no alerts on missing quotes and no duplicate when quotes recover", async () => {
  const db = new Mock();
  await db.prefs({ [id]: standard });
  db.history(id);
  db.price({ [id]: 50 });
  a.equal((await db.scan()).events.length, 1);
  db.price({});
  a.equal((await db.scan()).events.length, 0);
  db.price({ [id]: 50 });
  a.equal((await db.scan()).events.length, 0);
});
test("D1 history updates with current ask", async () => {
  const db = new Mock();
  db.price({ [id]: 77 });
  db.history(id, 100, t - H);
  const [s, j] = await db.call("history?id=" + id);
  a.equal(s, 200);
  a.equal(j.points.length, 336);
  a.equal(j.points.at(-1)[1], 77);
});
test("Fixed buy/sell alerts work even if upstream history times out", async () => {
  const db = new Mock();
  await db.prefs({ [id]: { ...standard, low: 81, high: 150 } });
  db.price({ [id]: 80 });
  const x = await db.scan();
  a.equal(x.events.length, 1, JSON.stringify(x));
});
test("Negative prices cannot create false buy alerts", async () => {
  const db = new Mock();
  await db.prefs({ [id]: standard });
  db.history(id);
  db.price({ [id]: -1 });
  const x = await db.scan();
  a.equal(x.events.length, 0, JSON.stringify(x));
});
test("Reject malformed negative and string prices from data source", () => {
  const res = project(
    key,
    {
      t,
      house: { key },
      f: ["ask"],
      items: [
        { id, o: [-1] },
        { id: 8411, o: ["123"] },
        { id: 13465, o: ["250"] },
      ],
    },
    null,
    null,
  );
  a.equal(res.quotes[id].ask, null);
  a.equal(res.quotes[13465].ask, null);
});
test("Broken optional feed should not cause entire market view to fail", () => {
  const tk = { t, house: { key }, f: ["ask"], items: [{ id, o: [65] }] };
  a.equal(
    project(key, tk, { fields: ["id", "mkt"], ts: t / 1000 }, null).quotes[id]
      .ask,
    65,
  );
});
test("Reject invalid fixed targets or contradictory ranges", async () => {
  const db = new Mock();
  a.equal(await db.prefs({ [id]: { ...standard, low: 200, high: 100 } }), 400);
});
test("Reject malformed preferences (array instead of watch map)", async () => {
  const db = new Mock();
  a.equal(await db.prefs([]), 400);
});
test("Avoid reusing stale 14-day daily points outside calendar window when secondary feed is offline", async () => {
  const db = new Mock();
  const prev = snap({ [id]: 80 });
  prev.at = t - 30 * D;
  prev.dailyAt = prev.at;
  prev.quotes[id].daily = [[t - 31 * D, 123]];
  db.put("price." + key, { slot: 0, snap: prev });
  const old = globalThis.fetch;
  globalThis.fetch = async (u) =>
    String(u).includes("auctionhouse.tk.gg")
      ? Response.json({
          t,
          house: { key },
          f: ["ask"],
          items: [{ id, o: [93] }],
        })
      : new Response("", { status: 503 });
  try {
    const [s, v] = await db.call("market");
    a.equal(s, 200);
    a.equal(v.quotes[id].ask, 93);
    a.equal(v.quotes[id].daily.length, 0);
  } finally {
    globalThis.fetch = old;
  }
});
const { breakdown, route, craftOrder } = mod.exports;
test("Every crafted product has duration and all items have working icons", () => {
  for (const it of items) {
    if (it.craft) {
      a.ok(it.spell > 0 && it.seconds > 0, it.name);
    }
    a.equal(readFileSync("public/items/" + it.id + ".jpg")[0], 255);
  }
});
test("Sapper can be made from parts, a mixed route, or ore", () => {
  const q = quote({
    10646: 5400,
    4338: 485,
    10505: 550,
    10560: 2500,
    7912: 199,
    3860: 1113,
    3858: 1133,
  });
  const b = (mode) => breakdown(q, { 10646: 1 }, { 10646: mode });
  a.equal(b(0).seconds, 0);
  a.equal(b(2).seconds, 25);
  a.equal(b(4).seconds, 68);
  a.equal(b(3).seconds, 65);
  a.equal(b(3).total, 3675);
  a.deepEqual(craftOrder(b(3).made), [
    [10505, 4],
    [10560, 1],
    [10646, 1],
  ]);
  a.equal(b(4).lines.find((l) => l.it.id === 7912).n, 8);
  q[10560].ask = 600;
  a.equal(b(3).seconds, 49);
  a.ok(b(3).lines.some((l) => l.it.id === 10560));
  q[10646].ask = 25;
  a.equal(b(3).seconds, 0);
});
test("Turn-in batches and vendor precedence", () => {
  const q = quote({ 12436: 500, 8925: 1, 13465: 10, 13466: 20 });
  a.equal(breakdown(q, { 12460: 4 }).total, 3000);
  a.equal(breakdown(q, { 13452: 1 }, { 13452: 1 }).total, 560);
});
test("Best price never exceeds either buy or manual craft for all products", () => {
  const q = read("data/latest.json").quotes;
  for (const i of items.filter((i) => i.craft))
    for (const n of [1, 2, 5, 12, 101]) {
      const r = route(q, i.id, n, 3);
      a.ok(
        r.cost <= route(q, i.id, n, 0).cost &&
          r.cost <= route(q, i.id, n, 1).cost,
      );
      const b = breakdown(q, { [i.id]: n }, { [i.id]: 3 });
      a.equal(b.total, r.cost, i.name);
    }
});

const {
  presets,
  bombs,
  isKitItem,
  kitSections,
  kitCoverage,
  changeKitPick,
  kitDefaults,
  kitQuantity,
  validKits,
  applyKit,
  auctionatorList,
  supplies,
  purchases,
  planSessions,
  validPlan,
} = mod.exports;
const fixture = read("data/latest.json").quotes;
test("Kit defaults cover all nine classes and budget distinct supplies once", () => {
  a.equal(new Set(presets.map((p) => p.character)).size, 9);
  a.equal(new Set(presets.map((p) => p.id)).size, 38);
  a.ok(validKits(presets.map((p) => kitDefaults(p))));
  for (const p of presets) {
    const kit = kitDefaults(p);
    const b = kit.items;
    a.equal(b[p.flask], 2);
    a.equal(b[p.food], 20);
    a.equal(b[12217], 20);
    a.equal(b[18641], 20);
    a.equal(b[10507], undefined);
    a.equal(b[10646], 10);
    a.equal(
      b[20520],
      ["Rogue", "Warrior"].includes(p.character) ? undefined : 20,
    );
    for (const id of p.elixirs) a.equal(b[id], 20);
    for (const id of p.enchants)
      a.equal(b[id], [20747, 20750].includes(id) ? 4 : 20);
    for (const id of [5206, 5634, 3387, 12662]) a.equal(b[id], undefined);
    const off = kitDefaults(p, false);
    a.equal(off.items[18641], undefined);
    a.equal(off.items[10507], undefined);
    a.equal(off.items[10646], undefined);
    a.ok(validKits([off]));
  }
  a.equal(kitQuantity(5634), 5);
  a.equal(kitQuantity(3387), 5);
  const bag = (s) => kitDefaults(presets.find((p) => p.id === s)).items;
  a.equal(bag("Warrior - Fury")[247755], 20);
  a.equal(bag("Warrior - Arms")[247755], 20);
  a.equal(bag("Warrior - Protection")[13510], 2);
  a.equal(bag("Hunter - Marksmanship")[20747], 4);
  a.equal(bag("Hunter - Survival Melee")[12404], 20);
  a.equal(bag("Mage - Fire")[277500], 20);
  a.equal(bag("Mage - Fire")[20750], 4);
  a.equal(bag("Druid - Feral Bear")[3826], 20);
  a.equal(bag("Druid - Restoration")[250066], 20);
});
test("Existing dynamite picks remain visible and valid without forcing a replacement", () => {
  const p = presets[0];
  for (const [engineering, id] of [[true, 10507], [false, 18641]]) {
    const kit = { ...kitDefaults(p, engineering), items: { [id]: 7 } };
    a.ok(validKits([kit]));
    const ids = kitSections(p, engineering, kit.items)
      .flatMap((s) => s.groups.flatMap((g) => g.ids));
    a.ok(ids.includes(id));
    a.deepEqual(kit.items, { [id]: 7 });
  }
  const off = kitSections(p, false).flatMap((s) => s.groups.flatMap((g) => g.ids));
  for (const id of [10507, 10646, 18641]) a.ok(!off.includes(id));
});
test("Every spec offers each eligible kit item exactly once with Engineering on or off", () => {
  for (const engineering of [true, false]) {
    const eligible = items
      .map((i) => i.id)
      .filter((id) => isKitItem(id) && (engineering || !bombs.includes(id)))
      .sort((a, b) => a - b);
    for (const p of presets) {
      const ids = kitSections(p, engineering)
        .flatMap((s) => s.groups.flatMap((g) => g.ids))
        .sort((a, b) => a - b);
      a.deepEqual(ids, eligible, p.id);
    }
  }
});
test("Warriors have direct picks for flasks, physical buffs and three potion types", () => {
  for (const p of presets.filter((p) => p.character === "Warrior")) {
    const groups = kitSections(p, true).flatMap((s) => s.groups);
    for (const [label, id] of [
      ["Flask", p.flask],
      ["Strength", 12451],
      ["Agility", 9187],
      ["Attack Power", 12460],
      ["Critical Strike", 13452],
      ["Offensive potion", 250943],
      ["Defensive potion", 13455],
      ["Resource potion", 13442],
    ])
      a.ok(
        groups.some((g) => g.pinned && g.label === label && g.ids.includes(id)),
        label,
      );
  }
});
const furyPreset = presets.find((p) => p.id === "Warrior - Fury");
test("Mongoose covers the Agility slot until removed or swapped out", () => {
  const agility = kitSections(furyPreset, true)
    .flatMap((s) => s.groups)
    .find((g) => g.label === "Agility");
  const bag = Object.freeze({ 13452: 20 });
  const coverage = kitCoverage(bag, furyPreset);
  a.deepEqual(coverage.empty(agility), {
    full: true,
    text: "Agility covered by Elixir of the Mongoose",
  });
  const weaker = kitCoverage({ 250350: 1 }, furyPreset);
  a.equal(weaker.empty(agility).full, false);
  a.match(weaker.empty(agility).text, /18.*Ferocity.*25/);
  a.equal(weaker.hint(9187), undefined);
  a.equal(weaker.hint(10309).full, true);
  a.equal(coverage.hint(13452), undefined);
  for (const id of [9187, 10309, 250328, 250350]) {
    const hint = coverage.hint(id);
    a.equal(hint.full, id === 9187 || id === 10309, byId[id].name);
    a.match(hint.lines.join(" "), /Agility.*Mongoose/);
  }
  a.equal(coverage.hint(250351).full, true);
  a.equal(kitCoverage(bag, furyPreset, 13452).hint(250351), undefined);
  for (const next of [undefined, 250351]) {
    const changed = kitCoverage(changeKitPick(bag, 13452, next), furyPreset);
    a.equal(changed.empty(agility), undefined);
    a.equal(changed.hint(9187), undefined);
  }
});
test("Independent sources can cover all or just part of a selected elixir", () => {
  const bag = { 13452: 20, 12451: 20, 250350: 5 };
  const hint = kitCoverage(bag, furyPreset).hint(250350);
  a.equal(hint.full, true);
  a.match(hint.lines.join(" "), /Agility.*Mongoose/);
  a.match(hint.lines.join(" "), /Strength.*Juju Power/);
  const swap = kitCoverage({ 13452: 20, 12451: 20 }, furyPreset, 12451);
  a.equal(swap.hint(250350).full, false);
  a.doesNotMatch(swap.hint(250350).lines.join(" "), /Juju Power/);
  const defensive = kitCoverage({ 250329: 1, 250341: 1 }, furyPreset);
  a.equal(defensive.hint(13445).full, true);
  a.equal(defensive.hint(250336).full, false);
});
test("Only active alternatives supply stats and ties stay stable on reload", () => {
  const one = { 13452: 1, 250351: 1, 9187: 20 };
  const two = JSON.parse(JSON.stringify(one));
  const a1 = kitCoverage(one, furyPreset);
  const a2 = kitCoverage(two, furyPreset);
  for (const id of [13452, 250351, 9187]) a.deepEqual(a1.hint(id), a2.hint(id));
  a.equal(a1.hint(13452), undefined);
  a.equal(a1.hint(250351).full, true);
  a.equal(a1.hint(9206), undefined);
  a.equal(a1.hint(9187).full, true);
  const other = kitCoverage({ 250351: 20, 9187: 20 }, furyPreset);
  a.equal(other.hint(9206).full, true);
  a.equal(other.hint(9187), undefined);
});
test("Kit coverage distinguishes exclusive alternatives from stackable supplies", () => {
  const coverage = kitCoverage(kitDefaults(furyPreset).items, furyPreset);
  for (const id of [13510, 13928, 8412, 9206, 12820])
    a.equal(coverage.hint(id)?.full, true, byId[id].name);
  for (const id of [13506, 12217, 21151, 12451, 12460, 8410, 13442, 250943])
    a.equal(coverage.hint(id), undefined, byId[id].name);
  const caster = kitCoverage({ 13454: 1, 6373: 1, 9179: 1 }, furyPreset);
  for (const id of [17708, 9264, 21546, 250343, 277493])
    a.equal(caster.hint(id), undefined, byId[id].name);
});
test("Swaps, additions and removals preserve other kit picks and custom counts", () => {
  const fury = presets.find((p) => p.id === "Warrior - Fury");
  const kit = kitDefaults(fury);
  const start = Object.freeze({ ...kit.items, [fury.flask]: 4, 13452: 13 });
  let bag = changeKitPick(start, fury.flask, 13510);
  for (const id of [250351, 250350, 250943, 13455, 13452])
    bag = changeKitPick(bag, undefined, id);
  const expected = {
    ...start,
    13510: 4,
    250351: 20,
    250350: 20,
    250943: 20,
    13455: 20,
  };
  delete expected[fury.flask];
  a.deepEqual(bag, expected);
  a.ok(validKits([{ ...kit, items: bag }]));
  bag = changeKitPick(bag, 250351, undefined);
  delete expected[250351];
  a.deepEqual(bag, expected);
  a.deepEqual(changeKitPick({ 18262: 20 }, 18262, 20750), { 20750: 4 });
});
test("Minor Force uses the craft, dynamite stays usable in The Big One and old snapshots are readable", () => {
  a.equal(byId[247755].spell, 1245250);
  a.deepEqual(byId[247755].mats, [
    [765, 1],
    [3371, 1],
  ]);
  a.equal(byId[10507].yieldCount, 2);
  a.ok(byId[10586].mats.some(([id]) => id === 10507));
  const old = withQuests(snap({ [id]: 100 }));
  a.equal(old.quotes[247755].ask, null);
  a.deepEqual(old.quotes[765].daily, []);
  a.equal(old.quotes[id].ask, 100);
});
test("Applying a kit is idempotent and preserves alerts, manual amounts and modes", () => {
  const kit = kitDefaults(presets[0]);
  const prefs = {
    watch: { 13452: standard },
    bag: { 13452: 36, 5634: 5, 10646: 1 },
    modes: { 13452: 0, 5634: 3 },
    kits: [kit],
  };
  const top = applyKit(prefs, kit);
  a.equal(top.bag[13452], 36);
  a.equal(top.bag[10646], 10);
  a.equal(top.bag[5634], 5);
  a.deepEqual(applyKit(top, kit), top);
  const replace = applyKit(prefs, kit, true);
  a.deepEqual(replace.bag, kit.items);
  a.deepEqual(replace.modes, { 13452: 0 });
  a.deepEqual(replace.watch, prefs.watch);
  a.deepEqual(replace.kits, [kit]);
  a.equal(prefs.bag[10646], 1);
});
test("Auctionator exact name and quantity, turn-in rounding, vendor and progress exclusions", () => {
  const list = auctionatorList(
    "  Fury^\nRaid  ",
    fixture,
    { 12451: 20, 20750: 4, 3371: 20, 10646: 10 },
    undefined,
    [10646],
  );
  a.equal(
    list.text,
    'Fury Raid^"Winterfall E\'ko";;;;;;;;;;;#;;21^"Wizard Oil";;;;;;;;;;;#;;4',
  );
  a.equal(auctionatorList("Vendor", fixture, { 3371: 5 }).text, "");
  for (const p of presets)
    for (const best of [false, true]) {
      const k = kitDefaults(p);
      const list = auctionatorList(
        k.name,
        fixture,
        k.items,
        best ? {} : undefined,
      );
      const { source } = supplies(fixture, k.items, best);
      const rows = purchases(fixture, source);
      a.deepEqual(
        Object.fromEntries(list.entries.map(({ it, n }) => [it.id, n])),
        Object.fromEntries(rows.map(({ it, n }) => [it.id, n])),
      );
      const [title, ...terms] = list.text.split("^");
      a.equal(title, k.name);
      a.equal(terms.length, rows.length);
      terms.forEach((term, i) => {
        const fields = term.split(";");
        a.equal(fields.length, 14);
        a.equal(fields[0], '"' + list.entries[i].it.name + '"');
        a.equal(fields[13], String(list.entries[i].n));
      });
      a.ok(
        list.entries.every(
          ({ it }) => !it.quest && !it.vendor && it.id !== 5206,
        ),
      );
    }
});
test("D1 persists kits, plan, bought rows and existing preferences across reload", async () => {
  const db = new Mock();
  const kit = kitDefaults(presets[0]);
  const config = {
    windows: [{ days: [0, 1, 2, 3, 4, 5, 6], from: 18, to: 23 }],
    deadline: "2027-01-06T18:30",
    minSaving: 5,
    visits: 2,
  };
  const { source } = supplies(fixture, kit.items, true);
  const rows = purchases(fixture, source).map(({ it, n, price }) => ({
    id: it.id,
    n,
    ask: price,
    slots: [],
  }));
  const result = planSessions(config, t, rows);
  kit.plan = { source, config, result, bought: [rows[0].id], created: t };
  const pref = {
    watch: { [id]: standard },
    bag: { [id]: 5 },
    modes: { [id]: 3 },
    kits: [kit],
  };
  a.equal((await db.call("preferences", pref))[0], 200);
  a.deepEqual((await db.call("preferences"))[1].prefs, pref);
  const remaining = planSessions(config, t, rows.slice(1));
  a.ok(validPlan({ ...kit.plan, result: remaining }));
  for (const patch of [
    { items: { 5206: 20 } },
    { items: { 247755: -1 } },
    { items: { 10507: 2 }, engineering: false },
    { preset: "bad" },
    { plan: {} },
    { plan: { ...kit.plan, bought: [-1] } },
    { plan: { ...kit.plan, config: { ...config, visits: 4 } } },
    { plan: { ...kit.plan, result: { ...result, sessions: [] } } },
  ]) {
    a.equal(
      (
        await db.call("preferences", { ...pref, kits: [{ ...kit, ...patch }] })
      )[0],
      400,
    );
  }
  a.deepEqual((await db.call("preferences"))[1].prefs, pref);
});

test("Guest access includes prices only, and a stale tab cannot write after switching accounts", async () => {
  const db = new Mock();
  db.price({ [id]: 80 });
  a.deepEqual(await db.call("session", undefined, null), [
    200,
    { profile: "guest", loginAvailable: true },
  ]);
  const firstProfile = await db.profile(leader);
  a.equal((await db.call("market", undefined, null))[0], 200);
  const prefs = { watch: {}, bag: { [id]: 2 } };
  a.equal((await db.call("preferences", prefs))[0], 200);
  for (const [route, body] of [
    ["preferences", undefined],
    ["preferences", { watch: {}, bag: {} }],
    ["device", { device: "00000000-0000-4000-8000-000000000001", sub: null }],
  ]) {
    a.equal((await db.call(route, body, null, firstProfile))[0], 401);
    a.equal((await db.call(route, body, player, firstProfile))[0], 409);
  }
  a.deepEqual((await db.call("preferences"))[1].prefs, prefs);
  a.deepEqual(
    (await db.call("preferences", undefined, player))[1].prefs,
    mod.exports.empty,
  );
});

test("Each player gets separate kits, and unscoped records are never assigned or scanned", async () => {
  const db = new Mock();
  const legacy = {
    watch: { [id]: standard },
    bag: { [id]: 8 },
    kits: [kitDefaults(presets[0])],
  };
  db.put("prefs." + key, legacy);
  const readPrefs = async (user) =>
    (await db.call("preferences", undefined, user))[1].prefs;
  for (const [i, user] of [leader, player].entries()) {
    a.deepEqual(await readPrefs(user), mod.exports.empty);
    const prefs = {
      watch: {},
      bag: { [id]: i + 1 },
      kits: [kitDefaults(presets[i + 1])],
    };
    a.equal((await db.call("preferences", prefs, user))[0], 200);
    a.deepEqual(await readPrefs(user), prefs);
  }
  a.deepEqual((await readPrefs(leader)).bag, { [id]: 1 });
  a.deepEqual(await runChecks(db.env), []);
});

test("No push delivery without an app origin, and checks still update alert history", async () => {
  const db = new Mock();
  db.price({ [id]: 80 });
  db.history(id);
  await db.prefs({ [id]: standard });
  const sub = {
    endpoint: "https://push.apple.com/test/no-origin",
    keys: { p256dh: "a".repeat(87), auth: "b".repeat(22) },
  };
  const device = "00000000-0000-4000-8000-000000000002";
  a.equal((await db.call("device", { device, sub }))[0], 200);
  delete db.env.APP_ORIGIN;
  a.equal((await db.call("session", undefined, null))[1].loginAvailable, false);
  a.equal((await db.call("preferences"))[1].publicKey, "");
  a.equal((await db.scan()).events.length, 1);
  a.equal(requests.includes(sub.endpoint), false);
});

test("Only the scheduler runs checks, keeping each player's alert history and push delivery separate", async () => {
  const db = new Mock();
  const device = "00000000-0000-4000-8000-000000000001";
  const register = async (
    user,
    watch,
    endpoint = "https://push.apple.com/test/" + user.id,
  ) => {
    const sub = {
      endpoint,
      keys: { p256dh: "a".repeat(87), auth: "b".repeat(22) },
    };
    a.equal(
      (
        await db.call("preferences", { watch: { [id]: watch }, bag: {} }, user)
      )[0],
      200,
    );
    a.equal((await db.call("device", { device, sub }, user))[0], 200);
    return endpoint;
  };
  const leaderDevice = await register(leader, {
    ...standard,
    low: 81,
    sell: false,
  });
  const otherDevice = await register(player, {
    ...standard,
    high: 120,
    buy: false,
  });
  const pushRequests = () =>
    requests.filter((url) => [leaderDevice, otherDevice].includes(url));
  const events = async (user) =>
    (await db.call("preferences", undefined, user))[1].events.map(
      (e) => e.kind,
    );
  db.price({ [id]: 80 });
  db.history(id);
  const first = await runChecks(db.env);
  a.equal(first.length, 2);
  a.equal(first.flatMap((scan) => scan.events).length, 1);
  a.deepEqual(pushRequests(), [leaderDevice]);
  a.deepEqual(pushes.at(-1), ["u" + leader.id, leaderDevice, db.env.APP_ORIGIN]);
  a.deepEqual(await events(leader), ["buy"]);
  a.deepEqual(await events(player), []);
  db.price({ [id]: 130 });
  for (const visitor of [null, leader, player]) {
    for (const body of [undefined, {}])
      a.equal((await db.call("check", body, visitor))[0], 404);
  }
  a.deepEqual(await events(player), []);
  const next = await runChecks(db.env);
  a.equal(next.length, 2);
  a.equal(next.flatMap((scan) => scan.events).length, 1);
  a.deepEqual(pushes.at(-1), ["u" + player.id, otherDevice, db.env.APP_ORIGIN]);
  a.deepEqual(pushRequests(), [leaderDevice, otherDevice]);
  a.deepEqual(await events(leader), ["buy"]);
  a.deepEqual(await events(player), ["sell"]);
  a.equal((await db.call("device", { device, sub: null }, player))[0], 200);
  db.price({ [id]: 80 });
  await db.scan();
  a.deepEqual(pushRequests(), [leaderDevice, otherDevice, leaderDevice]);
  // On a shared browser only the account most recently opting in receives alerts.
  await register(player, { ...standard, high: 120, buy: false }, leaderDevice);
  db.price({ [id]: 130 });
  await db.scan();
  db.price({ [id]: 80 });
  await db.scan();
  a.deepEqual(pushRequests(), [
    leaderDevice,
    otherDevice,
    leaderDevice,
    leaderDevice,
  ]);
});

test("Two devices can load a shared kit without silently overwriting newer edits", async () => {
  const db = new Mock();
  const get = async () => (await db.call("preferences", undefined, player))[1];
  const save = (n, revision) =>
    db.call(
      "preferences",
      { bag: { [id]: n }, watch: {} },
      player,
      undefined,
      revision,
    );
  const phone = await get();
  const [status, desktop] = await save(3, phone.revision);
  a.equal(status, 200);
  a.equal((await save(5, phone.revision))[0], 409);
  a.equal((await get()).prefs.bag[id], 3);
  a.equal((await save(7, desktop.revision))[0], 200);
  a.equal((await get()).prefs.bag[id], 7);
});

test("Test push rejects a redirect and saves the device only on success", async (t) => {
  const db = new Mock();
  const device = "00000000-0000-4000-8000-000000000003";
  const sub = {
    endpoint: "https://push.apple.com/test/device",
    keys: { p256dh: "a".repeat(87), auth: "b".repeat(22) },
  };
  let result = Response.redirect("https://example.invalid/", 307);
  const send = t.mock.method(globalThis, "fetch", async () => result);
  const total = () => db.db.prepare("SELECT count(*) AS n FROM records WHERE key LIKE 'device.%'").get().n;
  a.equal((await db.call("device", { device, sub, test: true }))[0], 502);
  a.equal(total(), 0);
  result = new Response(null, { status: 201 });
  a.equal((await db.call("device", { device, sub, test: true }))[0], 200);
  a.equal(total(), 1);
  a.equal(send.mock.callCount(), 2);
  for (const call of send.mock.calls) {
    a.equal(call.arguments[0], sub.endpoint);
    a.equal(call.arguments[1].redirect, "manual");
  }
});

const {
  cheapestBuffs,
  sameBuff,
  premium,
  compareBuffs,
  runReminders,
  visitCheck,
  moveVisit,
  reminderAt,
  osloWhen,
} = mod.exports;
test("Identical buffs choose the best stocked price, preserve quantity and respect overrides", () => {
  for (const group of sameBuff) {
    const s = snap(
      Object.fromEntries(group.map((k, i) => [k, 5000 - 500 * i])),
    );
    for (const q of Object.values(s.quotes)) q.depth = 20;
    const bag = { [group[0]]: 20 };
    const target = group.at(-1);
    a.deepEqual(cheapestBuffs(bag, s).items, { [target]: 20 });
    a.equal(premium(s, group[0], 20).saving, (group.length - 1) * 500 * 20);
    a.deepEqual(cheapestBuffs(bag, s, [group[0]]).items, bag);
    a.deepEqual(cheapestBuffs(bag, s, [], t + 3 * H).items, bag);
    const mixed = { ...bag, [target]: 1 };
    a.deepEqual(cheapestBuffs(mixed, s).items, mixed);
  }
  const s = snap({ 20452: 400, 250070: 250, 250071: 100, 13934: 1 });
  s.quotes[250070].depth = 20;
  a.deepEqual(premium(s, 20452, 20), {
    from: 20452,
    to: 250070,
    n: 20,
    saving: 3000,
  });
  s.quotes[250070].ask = 400;
  a.equal(premium(s, 20452, 20), undefined);
  s.quotes[250070].ask = null;
  a.equal(premium(s, 20452, 20), undefined);
});
test("Juju Might and Firewater compare over equal uptime with whole quest batches", () => {
  const s = snap({ 12436: 10000, 12820: 5000 });
  const c = compareBuffs(s, { 12820: 20 }, 12820);
  a.equal(c.minutes, 600);
  a.equal(c.rows[0].n, 60);
  a.equal(c.rows[0].price, 600000);
  a.equal(c.rows[1].price, 100000);
  const j = compareBuffs(s, { 12460: 20 }, 12460);
  a.equal(j.rows[0].supplied, 21);
  a.equal(j.rows[1].n, 7);
  a.deepEqual(cheapestBuffs({ 12460: 20 }, s).items, { 12460: 20 });
});
test("Finished by default, including exports. Automatic subcrafts require learned recipes", () => {
  const q = quote({
    10646: 10000,
    4338: 485,
    10505: 550,
    10560: 2500,
    7912: 199,
    3860: 1113,
    3858: 1133,
  });
  const bag = { 10646: 1 };
  a.deepEqual(supplies(q, bag).source.needs, bag);
  a.equal(auctionatorList("Kit", q, bag).made.size, 0);
  a.equal(breakdown(q, bag).total, 10000);
  a.deepEqual(supplies(q, bag, true).source.needs, bag);
  a.deepEqual(supplies(q, bag, true, { Engineering: [10646] }).source.steps, [
    [10646, 1],
  ]);
  a.deepEqual(
    supplies(q, bag, true, { Engineering: [10646, 10505, 10560] }).source.steps,
    [
      [10505, 4],
      [10560, 1],
      [10646, 1],
    ],
  );
  a.deepEqual(supplies(q, { 12460: 20 }).source.needs, { 12436: 21 });
});
test("Preferences persist recipe edits and reject invalid profession, override and lead time values", async () => {
  const db = new Mock();
  const kit = {
    ...kitDefaults(presets[0]),
    keep: [20452],
    reminderMinutes: 30,
  };
  for (const professions of [
    { Alchemy: [13452], Engineering: [10646] },
    { Alchemy: [], Engineering: [10646] },
    {},
  ]) {
    const p = { bag: {}, watch: {}, kits: [kit], professions };
    a.equal((await db.call("preferences", p))[0], 200);
    a.deepEqual((await db.call("preferences"))[1].prefs, p);
  }
  for (const professions of [
    { Alchemy: [10646] },
    { Cooking: [20452, 20452] },
    { Fishing: [] },
    { Alchemy: ["13452"] },
    [],
  ])
    a.equal(
      (await db.call("preferences", { bag: {}, watch: {}, professions }))[0],
      400,
    );
  for (const patch of [
    { reminderMinutes: 3 },
    { reminderMinutes: "30" },
    { keep: [250070] },
  ])
    a.equal(validKits([{ ...kit, ...patch }]), false);
});

const visitAt = Date.UTC(2027, 0, 2, 21);
const due = visitAt - H / 2;
function reminderKit() {
  const kit = {
    ...kitDefaults(presets[0]),
    items: { [id]: 20, 20452: 10 },
    reminderMinutes: 30,
  };
  const config = {
    windows: [{ days: [5, 6], from: 22, to: 23 }],
    deadline: "2027-01-03T22:45",
    visits: 2,
    minSaving: 5,
  };
  const { source } = supplies(fixture, kit.items);
  const result = planSessions(config, now, [
    { id, n: 20, ask: 5000, slots: [] },
    { id: 20452, n: 10, ask: 2000, slots: [] },
  ]);
  kit.plan = { created: t, config, result, bought: [20452], source };
  a.ok(validKits([kit]));
  return kit;
}
function spikeSnap(price = 5750) {
  const s = { ...snap({ [id]: price }), at: due - 15 * 60000 };
  s.quotes[id].s[22] = 5000;
  s.quotes[id].depth = 100;
  return s;
}
test("An hourly spike only counts items still needed. Moving is optional and respects windows and deadline", () => {
  const { plan } = reminderKit();
  const visit = plan.result.sessions[0];
  a.equal(visit.at, visitAt);
  a.equal(osloWhen(reminderAt(visit.at, 30)), "2 Jan · 21:30");
  const s = spikeSnap();
  const change = visitCheck(plan, visit, s, due);
  a.equal(change.percent, 15);
  a.equal(change.extra, 15000);
  a.deepEqual(change.later, {
    at: visitAt + D,
    until: visitAt + D + 45 * 60000,
  });
  const moved = moveVisit(plan, visit, s, due);
  a.ok(validPlan(moved));
  a.deepEqual(moved.bought, [20452]);
  a.deepEqual(moved.source, plan.source);
  a.equal(moved.result.sessions[0].at, visitAt + D);
  a.equal(plan.result.sessions[0].at, visitAt);
  plan.config.deadline = "2027-01-02T23:00";
  a.equal(visitCheck(plan, visit, s, due).later, undefined);
  a.equal(moveVisit(plan, visit, s, due), plan);
});
test("No fallback on stale, small, misaligned, missing or completed baskets", () => {
  const { plan } = reminderKit(),
    visit = plan.result.sessions[0];
  const check = (s) => visitCheck(plan, visit, s, due);
  a.equal(check(spikeSnap(5749)), undefined);
  a.equal(check({ ...spikeSnap(), at: due - H - 1 }), undefined);
  const s = spikeSnap();
  s.quotes[id].s[23] = 1;
  a.equal(check(s), undefined);
  s.quotes[id].s[23] = 5750;
  s.quotes[id].s[22] = null;
  a.equal(check(s), undefined);
  visit.lines[0].n = 1;
  a.equal(check(spikeSnap()), undefined);
  visit.lines[0].n = 20;
  plan.bought = [];
  a.equal(check(spikeSnap()), undefined);
  plan.bought = [id, 20452];
  a.equal(check(spikeSnap()), undefined);
});
async function setupReminder(kit) {
  const db = new Mock();
  const device = "00000000-0000-4000-8000-000000000002";
  for (const user of [leader, player]) {
    const sub = {
      endpoint: "https://push.apple.com/test/" + user.id,
      keys: { p256dh: "a".repeat(87), auth: "b".repeat(22) },
    };
    a.equal((await db.call("device", { device, sub }, user))[0], 200);
  }
  a.equal(
    (await db.call("preferences", { watch: {}, bag: {}, kits: [kit] }))[0],
    200,
  );
  db.put("price." + key, {
    slot: Math.floor((now - 25 * 60000) / H),
    snap: withQuests(spikeSnap()),
  });
  return db;
}
test("Reminders fire without a watchlist only once per visit and device, with the right kit and fallback", async (t) => {
  const kit = reminderKit();
  const db = await setupReminder(kit);
  const send = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 201 }),
  );
  a.equal(await runReminders(db.env, due - 1), 0);
  const sent = await Promise.all([
    runReminders(db.env, due),
    runReminders(db.env, due),
  ]);
  a.equal(sent[0] + sent[1], 1);
  a.equal(await runReminders(db.env, due + 15 * 60000), 0);
  a.equal(send.mock.callCount(), 1);
  a.equal(
    send.mock.calls[0].arguments[0],
    "https://push.apple.com/test/" + leader.id,
  );
  const payload = payloads.at(-1);
  a.equal(payload.profile, "u" + leader.id);
  a.equal(payload.plan, kit.plan.created);
  a.match(payload.body, /22:00–23:00 Oslo · 1 item left/);
  a.match(payload.body, /15% in 1h/);
  a.match(payload.body, /3 Jan · 22:00/);
  a.equal(await runReminders(db.env, visitAt), 0);
});
test("Opt-outs, checked off visits and past visits stay quiet. Other leads and retries work", async (t) => {
  const kit = reminderKit();
  const db = await setupReminder(kit);
  let status = 503;
  const send = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status }),
  );
  for (const prefs of [
    { ...kit, reminderMinutes: undefined },
    { ...kit, plan: { ...kit.plan, bought: [20452, id] } },
    { ...kit, reminderMinutes: 15 },
  ]) {
    await db.call("preferences", { watch: {}, bag: {}, kits: [prefs] });
    a.equal(await runReminders(db.env, due), 0);
  }
  a.equal(await runReminders(db.env, visitAt), 0);
  a.equal(send.mock.callCount(), 0);
  await db.call("preferences", {
    watch: {},
    bag: {},
    kits: [{ ...kit, reminderMinutes: 60 }],
  });
  a.equal(await runReminders(db.env, visitAt - H), 0);
  status = 201;
  a.equal(await runReminders(db.env, visitAt - H * 0.75), 1);
  a.equal(send.mock.callCount(), 2);
  const db2 = await setupReminder({ ...kit, reminderMinutes: 15 });
  a.equal(await runReminders(db2.env, visitAt - H / 4), 1);
});

test("Notification taps open the correct market and kit only for the active account", async () => {
  const events = {};
  let shown,
    opened,
    profile = "u22";
  const worker = {
    addEventListener: (name, fn) => (events[name] = fn),
    registration: {
      showNotification: async (title, options) => {
        shown = { title, ...options };
      },
    },
    clients: {
      openWindow: async (url) => {
        opened = url;
      },
    },
  };
  new Function("self", "fetch", readFileSync("public/sw.js", "utf8"))(
    worker,
    async () => Response.json({ profile }),
  );
  const data = {
    title: "Raid",
    body: "Buy supplies",
    plan: visitAt,
    key,
    profile,
  };
  const check = async () => {
    let pending;
    const waitUntil = (p) => (pending = p);
    events.push({ data: { json: () => data }, waitUntil });
    await pending;
    events.notificationclick({ notification: { ...shown, close() {} }, waitUntil });
    await pending;
  };
  await check();
  a.equal(opened, "/?tab=raid&market=" + key + "&plan=" + visitAt);
  profile = "u23";
  await check();
  a.equal(opened, "/?tab=alerts");
  a.notEqual(shown.body, data.body);
  a.notEqual(shown.title, data.title);
  profile = "u22";
  data.plan = null;
  await check();
  a.equal(opened, "/?tab=alerts&market=" + key);
});

test("Sell reminders only reach the owner, once, even without a profitable price", async (t) => {
  const db = await setupReminder(reminderKit());
  const sale = { id: 274275, n: 7, at: Date.parse("2027-01-03T19:00Z"), minutes: 0, target: 473153 };
  const save = sales => db.call("preferences", { watch: {}, bag: {}, sales });
  const send = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 201 }));
  a.equal((await save([sale]))[0], 200);
  a.equal(await runReminders(db.env, sale.at - 1), 0);
  const counts = await Promise.all([runReminders(db.env, sale.at), runReminders(db.env, sale.at)]);
  a.equal(counts[0] + counts[1], 1);
  a.equal(await runReminders(db.env, sale.at + H / 4), 0);
  a.equal(send.mock.callCount(), 1);
  a.equal(send.mock.calls[0].arguments[0], "https://push.apple.com/test/" + leader.id);
  const msg = payloads.at(-1);
  a.equal(msg.sale, true);
  a.match(msg.title, /7 × Flask of Natural Precision/);
  a.match(msg.body, /20:00 Oslo.*47g 31s 53c/);
  await save([{ ...sale, at: sale.at + H, minutes: 15 }]);
  await save([]);
  a.equal(await runReminders(db.env, sale.at + H * .75), 0);
});

test("A sell push links only its owner to the Profit tab", async () => {
  const handlers = {};
  let url;
  const sw = {
    addEventListener(name, fn) { handlers[name] = fn; },
    registration: { showNotification: async (_title, options) => { url = options.data.url; } },
  };
  let profile = "u123";
  new Function("self", "fetch", readFileSync("public/sw.js", "utf8"))(
    sw, async () => Response.json({ profile }),
  );
  const data = { title: "Sell", body: "Flask", key, profile, sale: true };
  let promise;
  const push = () => {
    handlers.push({ data: { json: () => data }, waitUntil(p) { promise = p; } });
    return promise;
  };
  await push();
  a.equal(url, "/?tab=profit&market=" + key);
  profile = "guest";
  await push();
  a.equal(url, "/?tab=alerts");
});
