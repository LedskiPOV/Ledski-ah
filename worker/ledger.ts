import { byId } from "../lib/market";
import type { Ledger, Trade } from "../lib/ledger";

function validInfo(r: Trade) {
  const v = r.info;
  if (v === undefined) return true;
  if (!v || typeof v !== "object" || (r.kind !== "sale" && r.kind !== "manual")) return false;
  if (Object.keys(v).some(k => !["gross","listed","sold","mail","method"].includes(k))) return false;
  if (!Number.isSafeInteger(v.gross) || v.gross < r.proceeds || v.gross > 1e12) return false;
  const time = (n?: number) => n === undefined || (Number.isSafeInteger(n) && n > 0 && n <= r.at);
  if (!time(v.listed) || !time(v.sold) || !time(v.mail)) return false;
  if (v.sold === undefined) return v.method === undefined;
  return v.listed !== undefined && v.sold >= v.listed &&
    (v.method === "notice" || (v.method === "mail" && v.mail === v.sold + 3600000));
}

// Append-only. Each WoW installation numbers its events separately for each market.
// No character, realm, counterparty, mail contents or session data are uploaded.
export function validTrades(rows: Trade[]) {
  return Array.isArray(rows) && rows.length > 0 && rows.length <= 100 &&
    rows.every((r, i) => r && Number.isSafeInteger(r.seq) && r.seq > 0 &&
      (!i || r.seq === rows[i - 1].seq + 1) &&
      Number.isSafeInteger(r.id) && byId[r.id] && !byId[r.id].vendor && !byId[r.id].quest &&
      Number.isSafeInteger(r.at) && r.at > 0 && r.at <= Date.now() + 300000 &&
      validInfo(r) && Number.isInteger(r.n) && r.n > 0 && r.n <= 9999 &&
      Number.isSafeInteger(r.cost) && r.cost > 0 && r.cost <= 1e12 &&
      Number.isSafeInteger(r.proceeds) && r.proceeds >= 0 && r.proceeds <= 1e12 &&
      ((r.kind === "buy" || r.kind === "remove") ? r.proceeds === 0 :
        (r.kind === "sale" || r.kind === "manual") && r.proceeds > 0));
}

export async function tradeAcks(db: D1Database, scope: string) {
  const { results } = await db.prepare(
    "SELECT install, MAX(seq) AS seq FROM investment_events WHERE scope=? GROUP BY install"
  ).bind(scope).all<{install:string; seq:number}>();
  return Object.fromEntries(results.map(r => [r.install, r.seq]));
}

// First statement of the guarded sync batch. A missed revision writes
// nothing. A retried batch only appends the part that hasn't been received yet.
export function appendTrades(db: D1Database, scope: string, install: string, rows: Trade[],
  guard: string, args: (string|number)[]) {
  const body = rows.map(r => [r.seq, r.id, r.kind, r.at, r.n, r.cost, r.proceeds, r.info ?? null]);
  return db.prepare(
    "INSERT INTO investment_events(scope,install,seq,item,kind,at,qty,cost,proceeds,details) " +
    "SELECT ?,?,value->>0,value->>1,value->>2,value->>3,value->>4,value->>5,value->>6,value->>7 " +
    "FROM json_each(?) WHERE EXISTS(SELECT 1 FROM addon_keys WHERE " + guard + ") AND ? <= " +
    "(SELECT COALESCE(MAX(seq),0)+1 FROM investment_events WHERE scope=? AND install=?) " +
    "ON CONFLICT(scope,install,seq) DO NOTHING"
  ).bind(scope,install,JSON.stringify(body),...args,rows[0].seq,scope,install);
}

export async function ledger(db: D1Database, scope: string, offset: number): Promise<Ledger> {
  // Keep balances and the visible page on the same snapshot during an addon upload.
  const [open, totals, page] = await db.batch([
    db.prepare(
      "SELECT item AS id, SUM(CASE WHEN kind='buy' THEN qty ELSE -qty END) AS n, " +
      "SUM(CASE WHEN kind='buy' THEN cost ELSE -cost END) AS cost " +
      "FROM investment_events WHERE scope=? GROUP BY item HAVING n > 0 ORDER BY cost DESC"
    ).bind(scope),
    db.prepare(
      "SELECT COALESCE(SUM(proceeds),0) AS proceeds, COALESCE(SUM(cost),0) AS soldCost " +
      "FROM investment_events WHERE scope=? AND kind IN ('sale','manual')"
    ).bind(scope),
    db.prepare(
      "SELECT seq,item AS id,kind,at,qty AS n,cost,proceeds,details FROM investment_events " +
      "WHERE scope=? ORDER BY at DESC,install,seq DESC LIMIT 51 OFFSET ?"
    ).bind(scope,offset),
  ]);
  const { proceeds, soldCost } = totals.results[0] as Pick<Ledger, "proceeds" | "soldCost">;
  const rows = page.results as (Trade & {details: string | null})[];
  return { open: open.results as Ledger["open"], realized: proceeds - soldCost, proceeds, soldCost,
    rows: rows.slice(0,50).map(({details,...row}) =>
      details ? { ...row, info: JSON.parse(details) } : row), more: rows.length > 50 };
}
