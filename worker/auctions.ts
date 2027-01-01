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
  type History,
  type House,
  type Prefs,
  type Snapshot,
  type Hit,
} from "../lib/market";
import { currentProfile, loginAvailable } from "./auth";
import { validKits } from "../lib/kits";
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
      data: { title, body, key, profile },
      options: { ttl: 3200, urgency: "normal" },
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
async function scan(
  env: Cloudflare.Env,
  h: House,
  prefs: Prefs,
  scope: string,
) {
  const db = env.DB,
    key = h.key,
    k = "monitor." + scope + key;
  const old = (await get<Monitor>(db, k)) ?? { event: [], prices: {}, at: 0 };
  const snap = await loadMarket(db, h);
  if (Date.now() - snap.at > 2 * H) return { key, stale: true, events: [] };
  const now: Monitor = { at: snap.at, event: old.event, prices: {} };
  const events: Hit[] = [],
    missing: number[] = [];
  for (const [num, r] of Object.entries(prefs.watch)) {
    const id = Number(num),
      price = snap.quotes[id]?.ask;
    if (!price) {
      if (old.prices[id]) now.prices[id] = old.prices[id];
      continue;
    }
    try {
      const avg = await history(db, snap, id)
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
        events.push({ id, kind, price, avg, at: snap.at, key });
    } catch {
      missing.push(id);
      if (old.prices[id]) now.prices[id] = old.prices[id];
    }
  }
  now.event = [...events, ...old.event].slice(0, 50);
  await put(db, k, now);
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
    at: snap.at,
    events: lines,
  };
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
        (!r.low || !r.high || r.low < r.high) &&
        [r.low, r.high].every(
          (x) => x === undefined || (Number.isSafeInteger(x) && x > 0),
        ),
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
      const result = await scan(env, house, p, scope).catch(() => ({
        key: house.key,
        error: "Feed unavailable",
      }));
      checks.push(result);
    }
  }
  await loadMarket(db, markets[0]).catch(() => null);
  return checks;
}

export async function api(req: Request, env: Cloudflare.Env) {
  try {
    const db = env.DB,
      url = new URL(req.url),
      q = url.searchParams,
      path = url.pathname;
    const h = markets.find((m) => m.key === (q.get("market") || defaultKey));
    if (!h) return json({ error: "Invalid auction house" }, 400);
    const key = h.key,
      post = req.method === "POST";
    if (
      post &&
      (!req.headers.get("content-type")?.startsWith("application/json") ||
        req.headers.get("sec-fetch-site") === "cross-site")
    )
      return json({ error: "Invalid request" }, 403);
    if (!post && req.method !== "GET") return json({}, 405);
    if (path === "/api/session" && !post) {
      return json({
        profile: await currentProfile(req, env),
        loginAvailable: loginAvailable(env),
      });
    }
    if (path === "/api/market") return json(await loadMarket(db, h));
    if (path === "/api/history") {
      const id = Number(q.get("id"));
      if (!byId[id]) return json({}, 400);
      const s = await loadMarket(db, h);
      return json(await history(db, s, id));
    }
    if (path !== "/api/preferences" && path !== "/api/device")
      return json({}, 404);
    const profile = await currentProfile(req, env);
    if (profile === "guest") return json({ error: "Sign in first" }, 401);
    // Prevent an old tab from saving its open kit into a newly signed-in account.
    if (req.headers.get("X-Ledski-Profile") !== profile)
      return json({ error: "Account changed" }, 409);
    const scope = profile + ".";
    if (path === "/api/preferences") {
      const prefsKey = "prefs." + scope + key;
      const row = await db
        .prepare("SELECT data,at FROM records WHERE key=?")
        .bind(prefsKey)
        .first<{ data: string; at: number }>();
      const prev: Prefs | null = row ? JSON.parse(row.data) : null;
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
        const revision = Math.max(Date.now(), (row?.at ?? 0) + 1);
        const write = row
          ? db
              .prepare(
                "UPDATE records SET data=?, at=? WHERE key=? AND at=? RETURNING at",
              )
              .bind(JSON.stringify(p), revision, prefsKey, row.at)
          : db
              .prepare(
                "INSERT OR IGNORE INTO records(key,data,at) VALUES(?,?,?) RETURNING at",
              )
              .bind(prefsKey, JSON.stringify(p), revision);
        if (!(await write.first())) return conflict();
        if (prev && JSON.stringify(prev.watch) !== JSON.stringify(p.watch)) {
          const state = await get<Monitor>(db, "monitor." + scope + key);
          if (state) {
            for (const id in state.prices)
              if (
                JSON.stringify(p.watch[id]) !== JSON.stringify(prev.watch[id])
              )
                delete state.prices[id];
            await put(db, "monitor." + scope + key, state);
          }
        }
        return json({ saved: true, revision });
      }
      const monitor = await get<Monitor>(db, "monitor." + scope + key);
      return json({
        prefs: prev ?? empty,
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
          "Price alerts are enabled for this device.",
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
