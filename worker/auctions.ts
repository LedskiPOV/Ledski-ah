import {
  byId,
  items,
  markets,
  H,
  dayFloor,
  D,
  cutoff,
  defaultKey,
  withQuests,
  sumSeries,
  empty,
  reference,
  signal,
  coins,
  time,
  type History,
  type House,
  type Prefs,
  type Snapshot,
  type Hit,
  type Sale,
} from "../lib/market";
import {
  addonIdentity, addonKey, mergeUpload, readUpload, withLive,
  type Acks, type Live,
} from "./addon";
import { appendTrades, tradeAcks, ledger } from "./ledger";
import { currentProfile, loginAvailable } from "./auth";
import { validProfessions } from "../lib/professions";
import { reminderAt, visitCheck, osloWhen } from "../lib/visit-check";
import { osloDeadline } from "../lib/session-plan";
import { validKits, type RaidKit } from "../lib/kits";
import { timing } from "../lib/timing";
import { sellTargets } from "../lib/profit";
import { project, historyOf } from "../lib/source";
import {
  buildPushPayload,
  type PushSubscription,
} from "@block65/webcrypto-web-push";
import last from "../data/latest.json";
import first from "../data/starter.json";

const auction = "https://auctionhouse.tk.gg/api/m/";
const umbral = "https://umbralmarket.com/api/forever/v1/";
const ua = "LedskiAuctionHouse/1.0";
const slot = () => Math.floor((Date.now() - 25 * 60000) / H);
const json = (obj: unknown, status = 200) =>
  Response.json(obj, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const data = async (url: string) => {
  const res = await fetch(url, {
    headers: { "user-agent": ua, Accept: "application/json" },
    signal: AbortSignal.timeout(18000),
  });
  if (!res.ok) throw Error("Feed response " + res.status);
  return (await res.json()) as any;
};
async function get<T>(db: D1Database, k: string): Promise<T | null> {
  const row = await db
    .prepare("SELECT data FROM records WHERE key=?")
    .bind(k)
    .first<{ data: string }>();
  return row ? JSON.parse(row.data) : null;
}
async function put(db: D1Database, k: string, obj: unknown) {
  await db
    .prepare("INSERT OR REPLACE INTO records(key,data,at) VALUES(?,?,?)")
    .bind(k, JSON.stringify(obj), Date.now())
    .run();
}
async function loadMarket(db: D1Database, house: House) {
  const { region, key, set, faction, house: id } = house;
  const cached = await get<{ slot: number; snap: Snapshot }>(
    db,
    "price." + key,
  );
  const old =
    cached?.snap ?? (key === defaultKey ? (last as unknown as Snapshot) : null);
  if (
    old &&
    (cached?.slot === slot() || Math.floor(old.at / H) >= slot()) &&
    items.every((i) => i.quest || old.quotes[i.id])
  )
    return withQuests(old);
  const q = "?region=" + region;
  const [tk, um, h] = await Promise.all([
    data(auction + key).catch(() => null),
    data(
      umbral +
        "items" +
        q +
        "&set=" +
        set +
        "&faction=" +
        (faction === "Blackwater" ? "neutral" : faction.toLowerCase()),
    ).catch(() => null),
    data(umbral + "history" + q + "&house=" + id).catch(() => null),
  ]);
  if (!tk?.t || tk.t < (old?.at || 0)) {
    if (old) return withQuests(old);
    throw Error("No current snapshot");
  }
  const snap = project(
    key,
    tk,
    um?.house === id ? um : null,
    h?.house === id ? h : null,
  );
  if (!snap.dailyAt && old) {
    snap.dailyAt = old.dailyAt;
    for (const i in snap.quotes)
      snap.quotes[i].daily =
        old.quotes[i]?.daily?.filter(
          ([t]) => t >= dayFloor(snap.at) - 13 * D,
        ) || [];
  }
  await put(db, "price." + key, { slot: slot(), snap });
  return withQuests(snap);
}
async function history(
  db: D1Database,
  s: Snapshot,
  id: number,
): Promise<History> {
  const item = byId[id];
  if (item.quest) {
    const parts: Record<number, History["points"]> = {};
    for (const [i] of item.mats!) parts[i] = (await history(db, s, i)).points;
    return { at: s.at, points: sumSeries(item, parts) };
  }
  const k = "history." + s.key + "." + id;
  const old =
    (await get<History>(db, k)) ??
    (s.key === defaultKey
      ? (first as unknown as Record<number, History>)[id]
      : null);
  const q = s.quotes[id];
  if (old && old.at === s.at) return old;
  let out: History;
  if (
    old &&
    dayFloor(s.at) === dayFloor(old.at) &&
    s.at > old.at &&
    s.at - old.at < 1.45 * H
  ) {
    const points = old.points.filter((p) => p[0] >= cutoff(s.at));
    if (q?.ask) points.push([s.at, q.ask, null]);
    out = { at: s.at, points };
  } else {
    const j = await data(auction + s.key + "/item/" + id + "?hours=336");
    out = historyOf(s.key, id, j);
    out.points = out.points.filter((p) => p[0] >= cutoff(s.at) && p[0] <= s.at);
    if (out.at < s.at - 1.5 * H) throw Error("Stale history");
    out.at = s.at;
  }
  await put(db, k, out);
  return out;
}
const allowPush = (sub: PushSubscription) => {
  try {
    const u = new URL(sub.endpoint);
    return (
      u.protocol === "https:" &&
      !u.port &&
      !u.username &&
      !u.password &&
      /^(?:[\w-]+\.)*(?:push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$|^fcm\.googleapis\.com$/.test(
        u.hostname,
      ) &&
      /^[\w-]{80,100}$/.test(sub.keys.p256dh) &&
      /^[\w-]{20,30}$/.test(sub.keys.auth)
    );
  } catch {
    return false;
  }
};
async function deliver(
  env: Cloudflare.Env,
  sub: PushSubscription,
  title: string,
  body: string,
  key: string,
  profile: string,
  plan?: { created?: number; at: number; sale?: boolean },
) {
  if (
    !allowPush(sub) ||
    !env.APP_ORIGIN ||
    !env.PUSH_PUBLIC ||
    !env.PUSH_PRIVATE
  )
    throw Error("Push not configured");
  const init = await buildPushPayload(
    {
      data: { title, body, key, profile, plan: plan?.created ?? null, sale: !!plan?.sale },
      options: {
        ttl: plan ? Math.max(0, Math.floor((plan.at - Date.now()) / 1000)) : 3200,
        urgency: plan ? "high" : "normal",
      },
    },
    sub,
    {
      publicKey: env.PUSH_PUBLIC,
      privateKey: env.PUSH_PRIVATE,
      subject: env.APP_ORIGIN,
    },
  );
  const res = await fetch(sub.endpoint, {
    ...init,
    redirect: "manual",
  } as RequestInit);
  return res.status;
}
type Monitor = { event: Hit[]; prices: Record<number, string>; at: number };
type Row = { key: string; data: string; at: number };
async function records(db: D1Database, ...keys: string[]) {
  const rows = await db.prepare(
    "SELECT key,data,at FROM records WHERE key IN (" + keys.map(() => "?").join(",") + ")",
  ).bind(...keys).all<Row>();
  return keys.map((key) => rows.results.find((row) => row.key === key));
}
const unchanged = "COALESCE((SELECT at FROM records WHERE key=?),0)=?";
const revisionAfter = (row?: Row) => Math.max(Date.now(), (row?.at ?? 0) + 1);

async function scan(env: Cloudflare.Env, h: House, scope: string) {
  const db = env.DB,
    key = h.key,
    k = "monitor." + scope + key,
    prefKey = "prefs." + scope + key,
    liveKey = "live." + scope + key;
  const [pref, monitor, live] = await records(db, prefKey, k, liveKey);
  if (!pref) return { key, events: [] };
  const prefs: Prefs = JSON.parse(pref.data);
  if (!Object.keys(prefs.watch).length) return { key, events: [] };
  const old: Monitor = monitor ? JSON.parse(monitor.data) : { event: [], prices: {}, at: 0 };
  const base = await loadMarket(db, h);
  const snap = withLive(base, live && JSON.parse(live.data));
  const stale = Date.now() - snap.at > 2 * H;
  if (stale && !Object.keys(prefs.watch).some((id) => snap.quotes[+id]?.live))
    return { key, stale: true, events: [] };
  const now: Monitor = { at: snap.at, event: old.event, prices: {} };
  const events: Hit[] = [],
    missing: number[] = [];
  for (const [num, r] of Object.entries(prefs.watch)) {
    const id = Number(num),
      quote = snap.quotes[id],
      price = quote?.ask,
      at = quote?.live ?? snap.at;
    now.at = Math.max(now.at, at);
    if (!price || (stale && !quote.live)) {
      if (old.prices[id]) now.prices[id] = old.prices[id];
      continue;
    }
    try {
      // History is shared. Never append a private price to it.
      const avg = await history(db, base, id)
        .then((h) => reference(h.points))
        .catch(() => null);
      const kind = signal(r, price, avg, !!byId[id].quest);
      if (!kind) {
        if (!avg && ((r.buy && !r.low) || (r.sell && !r.high)))
          missing.push(id);
        if (
          !avg &&
          old.prices[id] &&
          ((old.prices[id] === "buy" && !r.low) ||
            (old.prices[id] === "sell" && !r.high))
        )
          now.prices[id] = old.prices[id];
        continue;
      }
      now.prices[id] = kind;
      if (old.prices[id] !== kind)
        events.push({ id, kind, price, avg, at, key });
    } catch {
      missing.push(id);
      if (old.prices[id]) now.prices[id] = old.prices[id];
    }
  }
  now.event = [...events, ...old.event].sort((a, b) => b.at - a.at).slice(0, 50);
  const data = JSON.stringify(now);
  if (data !== monitor?.data) {
    // Only the check that still owns these revisions may record and send alerts.
    const claimed = await db.prepare(
      "INSERT OR REPLACE INTO records(key,data,at) SELECT ?,?,? WHERE " +
        [unchanged, unchanged, unchanged].join(" AND ") + " RETURNING at",
    ).bind(k, data, revisionAfter(monitor),
      k, monitor?.at ?? 0, prefKey, pref.at, liveKey, live?.at ?? 0).first();
    if (!claimed) return { key, events: [] };
  }
  let delivered = 0;
  const lines = events.map(
    (e) =>
      (e.kind === "buy" ? "Buy" : "Sell") +
      " · " +
      byId[e.id].name +
      " · " +
      coins(e.price),
  );
  if (events.length) {
    const subs = (
      await db
        .prepare("SELECT key,data FROM records WHERE key GLOB ?")
        .bind("device." + scope + "*")
        .all<{ key: string; data: string }>()
    ).results;
    for (const row of subs) {
      // Only include devices directly under this profile.
      if (row.key.slice(0, row.key.lastIndexOf(".") + 1) !== "device." + scope)
        continue;
      const status = await deliver(
        env,
        JSON.parse(row.data),
        "Ledski AH · " + h.label,
        lines.slice(0, 4).join("\n") +
          (events.length > 4 ? "\n+" + (events.length - 4) + " more" : ""),
        key,
        scope.slice(0, -1),
      ).catch(() => 0);
      if (status >= 200 && status < 300) delivered++;
      if ([404, 410].includes(status))
        await db.prepare("DELETE FROM records WHERE key=?").bind(row.key).run();
    }
  }
  return {
    key,
    market: h.label,
    checked: Object.keys(prefs.watch).length,
    missing,
    delivered,
    at: now.at,
    events: lines,
  };
}
function validSales(sales?: Sale[]) {
  if (sales === undefined) return true;
  return Array.isArray(sales) && sales.length <= 36 && sales.every(s =>
    s && Number.isInteger(s.id) && byId[s.id] && !byId[s.id].quest &&
    Number.isInteger(s.n) && s.n > 0 && s.n <= 9999 &&
    Number.isSafeInteger(s.at) && s.at > 0 && s.at % 900000 === 0 &&
    s.at <= Date.now() + 366 * D && [0, 15, 30, 60].includes(s.minutes) &&
    (s.target === undefined || (Number.isSafeInteger(s.target) && s.target > 0))
  ) && new Set(sales.map(s => s.id + "." + s.at)).size === sales.length;
}

function valid(p: Prefs) {
  const keys = Object.keys(p?.watch ?? {}),
    bag = Object.keys(p?.bag ?? {});
  return (
    p?.watch &&
    p?.bag &&
    [p.watch, p.bag, p.modes || {}].every(
      (x) => typeof x === "object" && !Array.isArray(x),
    ) &&
    Object.entries(p.modes || {}).every(
      ([i, m]) => byId[+i] && [0, 1, 2, 3, 4].includes(m),
    ) &&
    validKits(p.kits) &&
    validSales(p.sales) &&
    validProfessions(p.professions) &&
    keys.length <= 36 &&
    bag.length <= Object.keys(byId).length &&
    [...keys, ...bag].every((id) => /^\d+$/.test(id) && byId[+id]) &&
    Object.values(p.bag).every(
      (n) => Number.isInteger(n) && n > 0 && n <= 9999,
    ) &&
    Object.values(p.watch).every(
      (r) =>
        r &&
        typeof r.buy === "boolean" &&
        typeof r.sell === "boolean" &&
        Number.isFinite(r.pct) &&
        r.pct >= 1 &&
        r.pct <= 99 &&
        [r.low, r.high].every(
          (x) => x === undefined || (Number.isSafeInteger(x) && x > 0),
        ) &&
        (!r.low || !r.high || r.low < r.high),
    )
  );
}

// Only the Worker scheduled handler invokes this. No HTTP dispatch endpoint.
export async function runChecks(env: Cloudflare.Env) {
  const db = env.DB;
  const checks = [];
  const rows = await db
    .prepare(
      "SELECT key,data FROM records WHERE key LIKE 'prefs.%' AND json_extract(data,'$.watch') != '{}'",
    )
    .all<{ key: string; data: string }>();
  for (const row of rows.results) {
    const parts = /^prefs\.(u[0-9]+\.)([^.]+)$/.exec(row.key);
    if (!parts) continue;
    const [, scope, market] = parts;
    const house = markets.find((m) => m.key === market);
    const p: Prefs = JSON.parse(row.data);
    if (house && Object.keys(p.watch).length) {
      const result = await scan(env, house, scope).catch(() => ({
        key: house.key,
        error: "Feed unavailable",
      }));
      checks.push(result);
    }
  }
  await loadMarket(db, markets[0]).catch(() => null);
  return checks;
}

// A reminder is tied to an owned quantity. It survives an item falling out of
// the rankings. Re-check the preference revision and device at delivery time.
async function saleReminders(env: Cloudflare.Env, now: number) {
  const db = env.DB;
  const rows = await db.prepare(
    "SELECT p.key,p.at,s.value AS sale FROM records p, json_each(p.data,'$.sales') s " +
    "WHERE p.key GLOB 'prefs.u*.*' AND json_extract(s.value,'$.at') > ? " +
    "AND json_extract(s.value,'$.at') <= ?",
  ).bind(now - H, now + H).all<{ key: string; at: number; sale: string }>();
  let sent = 0;
  for (const row of rows.results) {
    const match = /^prefs\.(u[0-9]+)\.([^.]+)$/.exec(row.key);
    const sale: Sale = JSON.parse(row.sale);
    if (!match || !validSales([sale]) || reminderAt(sale.at, sale.minutes) > now) continue;
    const [, profile, key] = match;
    const house = markets.find(h => h.key === key);
    if (!house) continue;
    const devices = await db.prepare("SELECT key,data FROM records WHERE key GLOB ?")
      .bind("device." + profile + ".*").all<{ key: string; data: string }>();
    for (const device of devices.results) {
      if (device.key.slice(0, device.key.lastIndexOf(".")) !== "device." + profile) continue;
      const marker = ["remind.sale", device.key, key, sale.id, sale.at].join(".");
      const claimed = await db.prepare(
        "INSERT OR IGNORE INTO records(key,data,at) SELECT ?,'{}',? " +
        "WHERE EXISTS(SELECT 1 FROM records WHERE key=? AND at=?) " +
        "AND EXISTS(SELECT 1 FROM records WHERE key=? AND data=?) RETURNING at",
      ).bind(marker, sale.at + H, row.key, row.at, device.key, device.data).first();
      if (!claimed) continue;
      const status = await deliver(env, JSON.parse(device.data),
        "Sell " + sale.n + " × " + byId[sale.id].name,
        osloWhen(sale.at) + " Oslo · " + house.label +
        (sale.target ? " · Target " + coins(sale.target) + " each" : "") + ". Check current prices.",
        key, profile, { at: sale.at + H, sale: true },
      ).catch(() => 0);
      if (status >= 200 && status < 300) sent++;
      else if (status === 404 || status === 410)
        await db.prepare("DELETE FROM records WHERE key=? AND data=?").bind(device.key, device.data).run();
      else await db.prepare("DELETE FROM records WHERE key=?").bind(marker).run();
    }
  }
  return sent;
}

// Read just opted-in kits with a visit coming up. Device ownership and the
// preference revision are both rechecked when claiming each notification.
export async function runReminders(env: Cloudflare.Env, now = Date.now()) {
  const db = env.DB;
  await db
    .prepare("DELETE FROM records WHERE key GLOB 'remind.*' AND at<=?")
    .bind(now)
    .run();
  const rows = await db
    .prepare(
      "SELECT p.key,p.at,k.value AS kit FROM records p, json_each(p.data,'$.kits') k " +
        "WHERE p.key GLOB 'prefs.u*.*' AND json_extract(k.value,'$.reminderMinutes') IN (15,30,60) " +
        "AND EXISTS (SELECT 1 FROM json_each(k.value,'$.plan.result.sessions') v " +
        "WHERE json_extract(v.value,'$.at') > ? AND json_extract(v.value,'$.at') <= ?)",
    )
    .bind(now, now + H)
    .all<{ key: string; at: number; kit: string }>();
  const prices = new Map<string, Snapshot | null>();
  let sent = await saleReminders(env, now);
  for (const row of rows.results) {
    const match = /^prefs\.(u[0-9]+)\.([^.]+)$/.exec(row.key);
    if (!match) continue;
    const [, profile, key] = match;
    const house = markets.find((h) => h.key === key);
    const kit: RaidKit = JSON.parse(row.kit);
    const plan = kit.plan;
    if (!house || !plan || !kit.reminderMinutes) continue;
    const visit = plan.result.sessions.find(
      (v) =>
        v.at > now &&
        reminderAt(v.at, kit.reminderMinutes!) <= now &&
        v.lines.some((l) => !plan.bought.includes(l.id)),
    );
    if (!visit || visit.at >= osloDeadline(plan.config.deadline)) continue;
    const devices = await db
      .prepare("SELECT key,data FROM records WHERE key GLOB ?")
      .bind("device." + profile + ".*")
      .all<{ key: string; data: string }>();
    if (!devices.results.length) continue;
    if (!prices.has(key))
      prices.set(key, await loadMarket(db, house).catch(() => null));
    const snap = prices.get(key);
    const change = snap && visitCheck(plan, visit, snap, now);
    const remaining = visit.lines.filter(
      (l) => !plan.bought.includes(l.id),
    ).length;
    const message =
      time(visit.at) +
      "–" +
      time(visit.until) +
      " Oslo · " +
      remaining +
      (remaining === 1 ? " item left" : " items left") +
      (change
        ? "\nUp " +
          change.percent +
          "% in 1h (+" +
          coins(change.extra) +
          "). " +
          (change.later
            ? "Consider waiting until " + osloWhen(change.later.at) + "."
            : "Last available window.")
        : "");
    for (const device of devices.results) {
      if (
        device.key.slice(0, device.key.lastIndexOf(".")) !==
        "device." + profile
      )
        continue;
      const marker = ["remind", device.key, key, plan.created, visit.at].join(
        ".",
      );
      const claimed = await db
        .prepare(
          "INSERT OR IGNORE INTO records(key,data,at) SELECT ?,'{}',? " +
            "WHERE EXISTS(SELECT 1 FROM records WHERE key=? AND at=?) " +
            "AND EXISTS(SELECT 1 FROM records WHERE key=? AND data=?) RETURNING at",
        )
        .bind(marker, visit.at, row.key, row.at, device.key, device.data)
        .first();
      if (!claimed) continue;
      const status = await deliver(
        env,
        JSON.parse(device.data),
        kit.name + " · " + house.label,
        message,
        key,
        profile,
        { created: plan.created, at: visit.at },
      ).catch(() => 0);
      if (status >= 200 && status < 300) sent++;
      else if (status === 404 || status === 410)
        await db
          .prepare("DELETE FROM records WHERE key=? AND data=?")
          .bind(device.key, device.data)
          .run();
      else
        await db.prepare("DELETE FROM records WHERE key=?").bind(marker).run();
    }
  }
  return sent;
}

// The web app and the helper both save against the revision they read.
// In a sync batch, changes() gates each write on the preceding one succeeding.
function preferenceWrites(
  db: D1Database, scope: string, row: Row | undefined, prev: Prefs,
  p: Prefs, revision: number, guarded = false,
) {
  const key = "prefs." + scope;
  const write = row
    ? db.prepare(
        "UPDATE records SET data=?, at=? WHERE key=? AND at=?" +
          (guarded ? " AND changes()=1" : ""),
      ).bind(JSON.stringify(p), revision, key, row.at)
    : db.prepare(
        "INSERT OR IGNORE INTO records(key,data,at) SELECT ?,?,?" +
          (guarded ? " WHERE changes()=1" : ""),
      ).bind(key, JSON.stringify(p), revision);
  const ids = new Set([...Object.keys(prev.watch), ...Object.keys(p.watch)]);
  const paths = [...ids].filter((id) =>
    JSON.stringify(p.watch[+id]) !== JSON.stringify(prev.watch[+id]),
  ).map((id) => "$.prices." + id);
  if (!paths.length) return [write];
  // Clear only the changed rules, without reading and rewriting unrelated events.
  const reset = db.prepare(
    "UPDATE records SET data=json_remove(data," + paths.map(() => "?").join(",") +
      "), at=max(at+1,?) WHERE key=? AND changes()=1",
  ).bind(...paths, Date.now(), "monitor." + scope);
  return [write, reset];
}

const addonEmpty: Prefs = { ...empty, modes: {}, kits: [], professions: {} };
const invalidKey = () => json({ error: "Invalid key" }, 401);

async function sync(
  req: Request, env: Cloudflare.Env, ctx: ExecutionContext, h: House,
  identity: NonNullable<Awaited<ReturnType<typeof addonIdentity>>>,
) {
  const { profile, hash, last_sync } = identity;
  const db = env.DB, scope = profile + "." + h.key;
  const prefKey = "prefs." + scope, ackKey = "addon." + scope, liveKey = "live." + scope;
  if (req.method === "GET") {
    const [row, ack, monitor] = await records(db, prefKey, ackKey, "monitor." + scope);
    const prefs: Prefs = row ? JSON.parse(row.data) : addonEmpty;
    const averages: Record<number, number> = {};
    const ids = Object.keys(prefs.watch).map(Number);
    if (ids.length) {
      const snap = await loadMarket(db, h);
      await Promise.all(ids.map(async (id) => {
        const avg = await history(db, snap, id).then((r) => reference(r.points)).catch(() => null);
        if (avg !== null) averages[id] = avg;
      }));
    }
    const at = Date.now();
    if (last_sync === null || last_sync <= at - 60000)
      await db.prepare(
        "UPDATE addon_keys SET last_sync=? WHERE digest=? AND (last_sync IS NULL OR last_sync<=?)",
      ).bind(at, hash, at - 60000).run();
    const state: Monitor | undefined = monitor && JSON.parse(monitor.data);
    return json({
      version: 1, market: h.key, label: h.label, at, revision: row?.at ?? 0,
      prefs, averages,
      events: (state?.event ?? []).sort((a, b) => b.at - a.at).slice(0, 50),
      ledger: { owner: profile, ack: await tradeAcks(db, scope) },
      ack: Object.fromEntries(ack ? JSON.parse(ack.data) : []),
    });
  }

  const upload = await readUpload(req, h.key);
  if (typeof upload === "number") return json({ error: "Invalid upload" }, upload);
  const items = Object.keys(upload.items).length;
  for (let attempt = 0; attempt <= 3; attempt++) {
    const [row, ack, live] = await records(db, prefKey, ackKey, liveKey);
    const prev: Prefs = row ? JSON.parse(row.data) : addonEmpty;
    const acks: Acks = ack ? JSON.parse(ack.data) : [];
    const prices: Live = live ? JSON.parse(live.data) : { items: {} };
    const next = mergeUpload(upload, prev, acks, prices, valid);
    const changed = JSON.stringify(prev) !== JSON.stringify(next.prefs);
    const revision = changed ? revisionAfter(row) : (row?.at ?? 0);
    // D1 batches roll back on an error, but a revision mismatch is a successful
    // zero-row update. Guard every statement so a lost race also saves nothing.
    const guard = "digest=? AND " + [unchanged, unchanged, unchanged].join(" AND ");
    const args = [hash, prefKey, row?.at ?? 0, ackKey, ack?.at ?? 0, liveKey, live?.at ?? 0];
    const writes = [db.prepare("UPDATE addon_keys SET last_sync=? WHERE " + guard)
      .bind(Date.now(), ...args)];
    const save = (key: string, old: Row | undefined, data: unknown) => {
      const value = JSON.stringify(data);
      if (value !== old?.data)
        writes.push(db.prepare(
          "INSERT OR REPLACE INTO records(key,data,at) SELECT ?,?,? WHERE changes()=1",
        ).bind(key, value, revisionAfter(old)));
    };
    save(ackKey, ack, next.acks);
    if (items || live) save(liveKey, live, next.live);
    if (changed)
      writes.push(...preferenceWrites(db, scope, row, prev, next.prefs, revision, true));
    // Run the independent trade insert first. The optional monitor update can
    // legitimately change zero rows. Both writes see the same revision guard.
    const trades = upload.owner === profile ? upload.trades : undefined;
    if (trades) writes.unshift(appendTrades(db, scope, upload.install, trades, guard, args));
    const results = await db.batch(writes);
    const result = results[trades ? 1 : 0];
    if (!result.meta.changes) {
      if (!(await addonIdentity(req, db))) return invalidKey();
      continue;
    }
    if (items) ctx.waitUntil(scan(env, h, profile + "."));
    return json({ ok: true, revision, ack: next.ack, items });
  }
  return json({ error: "List changed. Reload and retry." }, 409);
}

export async function api(req: Request, env: Cloudflare.Env, ctx: ExecutionContext) {
  try {
    const db = env.DB,
      url = new URL(req.url),
      q = url.searchParams,
      path = url.pathname;
    const post = req.method === "POST";
    const remove = path === "/api/addon/key" && req.method === "DELETE";
    if (!post && !remove && req.method !== "GET") return json({}, 405);
    const syncing = path === "/api/addon/sync";
    const identity = syncing ? await addonIdentity(req, db) : null;
    if (syncing && !identity) return invalidKey();
    const market = q.get("market") || (syncing && post ? null : defaultKey);
    const h = markets.find((m) => m.key === market);
    if (!h) return json({ error: "Invalid auction house" }, 400);
    const key = h.key;
    if (
      ((post || remove) && req.headers.get("sec-fetch-site") === "cross-site") ||
      (post && path !== "/api/addon/key" && !req.headers.get("content-type")?.startsWith("application/json"))
    )
      return json({ error: "Invalid request" }, 403);
    if (identity) return await sync(req, env, ctx, h, identity);
    if (path === "/api/session" && !post) {
      return json({
        profile: await currentProfile(req, env),
        loginAvailable: loginAvailable(env),
      });
    }
    if (path === "/api/market") {
      const profile = await currentProfile(req, env);
      const snap = await loadMarket(db, h);
      if (profile === "guest") return json(snap);
      const live = await get<Live>(db, "live." + profile + "." + key);
      return json(withLive(snap, live ?? undefined));
    }
    if (path === "/api/history") {
      const id = Number(q.get("id"));
      if (!byId[id]) return json({}, 400);
      const s = await loadMarket(db, h);
      const past = await history(db, s, id);
      if (q.get("sell") === "1") {
        const now = Date.now();
        return json({ at: past.at, market: key, id,
          windows: now - past.at <= 2 * H && !byId[id].quest && !byId[id].vendor
            ? sellTargets(timing(past.points), now) : [] });
      }
      return json(past);
    }
    if (path === "/api/investments" && !post) {
      const profile = await currentProfile(req, env);
      if (profile === "guest") return json({ error: "Sign in first" }, 401);
      if (req.headers.get("X-Ledski-Profile") !== profile) return json({ error: "Account changed" }, 409);
      const offset = Number(q.get("offset") || "0");
      if (!Number.isSafeInteger(offset) || offset < 0) return json({}, 400);
      return json(await ledger(db, profile + "." + key, offset));
    }
    if (path !== "/api/preferences" && path !== "/api/device" && path !== "/api/addon/key")
      return json({}, 404);
    const profile = await currentProfile(req, env);
    if (profile === "guest") return json({ error: "Sign in first" }, 401);
    // Prevent an old tab from saving its open kit into a newly signed-in account.
    if (req.headers.get("X-Ledski-Profile") !== profile)
      return json({ error: "Account changed" }, 409);
    if (path === "/api/addon/key") return json(await addonKey(db, profile, req.method));
    const scope = profile + ".";
    if (path === "/api/preferences") {
      const prefsKey = "prefs." + scope + key;
      const [row] = await records(db, prefsKey);
      const prev: Prefs = row ? JSON.parse(row.data) : empty;
      if (post) {
        const p = (await req.json()) as Prefs;
        if (!valid(p))
          return json({ error: "Check quantities and alert settings" }, 400);
        // A phone and desktop can have the same list open. Save only over
        // the revision that this tab actually loaded.
        const expected = req.headers.get("X-Ledski-Revision");
        const conflict = () =>
          json({ error: "List changed. Reload and retry." }, 409);
        if (expected !== null && expected !== String(row?.at ?? 0))
          return conflict();
        const revision = revisionAfter(row);
        const [result] = await db.batch(preferenceWrites(db, scope + key, row, prev, p, revision));
        if (!result.meta.changes) return conflict();
        return json({ saved: true, revision });
      }
      const monitor = await get<Monitor>(db, "monitor." + scope + key);
      return json({
        prefs: prev,
        revision: row?.at ?? 0,
        events: monitor?.event || [],
        lastCheck: monitor?.at || null,
        publicKey:
          env.APP_ORIGIN && env.PUSH_PRIVATE ? env.PUSH_PUBLIC || "" : "",
      });
    }
    if (path === "/api/device" && post) {
      const { device, sub, test } = (await req.json()) as any;
      if (typeof device !== "string" || !/^[a-z0-9-]{25,70}$/i.test(device))
        return json({}, 400);
      const k = "device." + scope + device;
      if (!sub) {
        await db.prepare("DELETE FROM records WHERE key=?").bind(k).run();
        return json({ removed: true });
      }
      if (!allowPush(sub))
        return json({ error: "Unsupported notification endpoint" }, 400);
      if (test) {
        const status = await deliver(
          env,
          sub,
          "Ledski Auction House",
          "This device can receive price alerts and purchase reminders.",
          key,
          profile,
        );
        if (status < 200 || status >= 300)
          return json(
            {
              error: "Test delivery failed. Try enabling notifications again.",
            },
            502,
          );
      }
      // A browser has one push subscription per app. Move it atomically
      // when another signed-in player enables alerts on that browser.
      await db.batch([
        db
          .prepare(
            "DELETE FROM records WHERE key LIKE 'device.%' AND json_extract(data,'$.endpoint')=?",
          )
          .bind(sub.endpoint),
        db
          .prepare("INSERT OR REPLACE INTO records(key,data,at) VALUES(?,?,?)")
          .bind(k, JSON.stringify(sub), Date.now()),
      ]);
      return json({ saved: true });
    }
    return json({}, 404);
  } catch (e) {
    console.error(
      "Market request failed",
      e instanceof Error ? e.name : "unknown",
    );
    return json({ error: "Unable to update. Please try again." }, 503);
  }
}
