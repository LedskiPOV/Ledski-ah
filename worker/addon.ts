import { byId, D, withQuests, type Prefs, type Sale, type Snapshot } from "../lib/market";
import { validTrades } from "./ledger";
import type { Trade } from "../lib/ledger";
import { recipeBook } from "../lib/professions";
import { digest, random } from "./auth";

export async function addonKey(db: D1Database, profile: string, method: string) {
  if (method === "POST") {
    const key = "lah_" + random();
    await db.prepare(
      "INSERT OR REPLACE INTO addon_keys(digest,profile,created_at) VALUES(?,?,?)",
    ).bind(await digest(key), profile, Date.now()).run();
    return { key };
  }
  if (method === "DELETE") {
    await db.prepare("DELETE FROM addon_keys WHERE profile=?").bind(profile).run();
    return { connected: false };
  }
  const row = await db.prepare(
    "SELECT created_at,last_sync FROM addon_keys WHERE profile=?",
  ).bind(profile).first<{ created_at: number; last_sync: number | null }>();
  return {
    connected: !!row,
    created: row?.created_at ?? null,
    lastSync: row?.last_sync ?? null,
  };
}

export async function addonIdentity(req: Request, db: D1Database) {
  const match = /^Bearer (lah_[A-Za-z0-9_-]{43})$/.exec(req.headers.get("Authorization") || "");
  if (!match) return null;
  const hash = await digest(match[1]);
  const row = await db.prepare("SELECT profile,last_sync FROM addon_keys WHERE digest=?")
    .bind(hash).first<{ profile: string; last_sync: number | null }>();
  return row && { ...row, hash };
}

export type Live = { items: Record<number, [number, number, number, number]> };
export type Acks = [string, number][];
type Change = { c: number } & (
  | ({ type: "sale" } & Sale)
  | { type: "bag"; id: number; n: number; mode?: number }
  | { type: "watch"; id: number; rule: Prefs["watch"][number] | null }
  | { type: "professions"; profession: string; ids: number[] }
);
type Upload = {
  trades?: Trade[];
  owner?: string;
  install: string;
  changes: Change[];
  items: Live["items"];
};

const limit = 64 * 1024;
const object = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v);

export async function readUpload(req: Request, market: string): Promise<Upload | 400 | 413> {
  if (Number(req.headers.get("Content-Length")) > limit) return 413;
  const reader = req.body?.getReader();
  if (!reader) return 400;
  const decoder = new TextDecoder();
  let text = "", size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return 413;
    }
    text += decoder.decode(value, { stream: true });
  }
  let body;
  try {
    body = JSON.parse(text + decoder.decode());
  } catch {
    return 400;
  }
  if (!object(body) || body.version !== 1 || body.market !== market ||
      typeof body.install !== "string" || !/^[a-z0-9]{6,20}$/.test(body.install) ||
      (body.items !== undefined && !object(body.items)) ||
      (body.changes !== undefined && (!Array.isArray(body.changes) || body.changes.length > 300)))
    return 400;

  const items: Live["items"] = {};
  const now = Math.floor(Date.now() / 1000);
  for (const [key, v] of Object.entries(body.items ?? {})) {
    const id = +key;
    if (String(id) !== key || !byId[id] || byId[id].quest ||
        !Array.isArray(v) || v.length !== 4 || !v.every(Number.isSafeInteger)) continue;
    const [ask, qty, depth, at] = v;
    if (ask > 0 && qty >= 0 && depth >= 0 && at >= now - 86400 && at <= now + 300)
      items[id] = [ask, qty, depth, at];
  }
  const changes: Change[] = (body.changes ?? []).filter((v: Change) => Number.isFinite(v?.c));
  changes.sort((a, b) => a.c - b.c);
  if (body.trades !== undefined && (!validTrades(body.trades) || typeof body.owner !== "string")) return 400;
  return { install: body.install, items, changes, trades: body.trades, owner: body.owner };
}

function change(p: Prefs, v: Change): Prefs {
  if (v.type === "professions") {
    const recipes = recipeBook.get(v.profession);
    if (!recipes || !Array.isArray(v.ids)) return p;
    const known = new Set(v.ids.filter((id) => recipes.some((r) => r.id === id)));
    return { ...p, professions: { ...p.professions, [v.profession]: [...known] } };
  }
  const { id } = v;
  if (!Number.isSafeInteger(id) || !byId[id]) return p;
  if (v.type === "sale") {
    const sales = (p.sales ?? []).filter(s =>
      s.at + 3600000 > Date.now() && !(s.id === id && s.at === v.at));
    if (v.n !== 0) {
      const { at, n, minutes, target } = v;
      if (at <= Date.now()) return p;
      sales.push({ id, at, n, minutes, target });
    }
    return { ...p, sales };
  }
  if (v.type === "bag") {
    const { n, mode } = v;
    if (!Number.isInteger(n) || n < 0 || n > 9999 ||
        (mode !== undefined && ![0, 1, 2, 3, 4].includes(mode))) return p;
    const bag = { ...p.bag };
    const modes = { ...p.modes };
    if (n === 0) {
      delete bag[id];
      delete modes[id];
    } else {
      bag[id] = n;
      if (mode !== undefined) modes[id] = mode;
    }
    return { ...p, bag, modes };
  }
  if (v.type === "watch") {
    const watch = { ...p.watch };
    if (v.rule === null) delete watch[id];
    else if (object(v.rule)) watch[id] = v.rule;
    else return p;
    return { ...p, watch };
  }
  return p;
}

export function mergeUpload(
  upload: Upload, prefs: Prefs, acks: Acks, live: Live,
  valid: (p: Prefs) => boolean,
) {
  // Keep insertion order even for all-numeric install IDs.
  const installs = new Map(acks);
  let ack = installs.get(upload.install) ?? 0;
  for (const v of upload.changes) {
    if (v.c <= ack) continue;
    ack = v.c;
    const next = change(prefs, v);
    if (next !== prefs && valid(next)) prefs = next;
  }
  installs.delete(upload.install);
  installs.set(upload.install, ack);
  const items = { ...live.items };
  const cutoff = Math.floor((Date.now() - D) / 1000);
  for (const id in items) if (items[id][3] < cutoff) delete items[id];
  for (const [key, v] of Object.entries(upload.items)) {
    if (!items[+key] || v[3] > items[+key][3]) items[+key] = v;
  }
  return { prefs, ack, acks: [...installs].slice(-10), live: { items } };
}

export function withLive(snap: Snapshot, live?: Live): Snapshot {
  if (!live) return snap;
  const quotes = { ...snap.quotes };
  const cutoff = Math.floor((Date.now() - D) / 1000);
  for (const [key, [ask, qty, depth, seconds]] of Object.entries(live.items)) {
    const id = +key, at = seconds * 1000;
    if (seconds >= cutoff && at > snap.at && quotes[id] && !byId[id]?.quest)
      quotes[id] = { ...quotes[id], ask, qty, depth, live: at };
  }
  return withQuests({ ...snap, quotes });
}
