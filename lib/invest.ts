import { H, type Item, type Quote } from "./market";
import { resale, saleHours } from "./profit";
import type { Slot } from "./timing";

export type Entry = { it: Item; q: Quote; slots: Slot[] };
export const consumable = (it: Item) => !it.vendor && !it.quest &&
  ["Flasks", "Elixirs", "Potions", "Explosives", "Food", "Misc", "Weapon enchants"].includes(it.category);

export function gold(text: string) {
  const match = /^(\d{1,7})(?:[.,](\d{1,4}))?$/.exec(text.trim());
  return match ? Number(match[1]) * 10000 + Number((match[2] ?? "").padEnd(4,"0")) : 0;
}

// Same rules as Invest.lua. Rank recurring windows by return, turnover and
// time to listing. The score is only for sorting, never a probability.
export function invest(plan: Entry[], budget: number, horizon: number, now: number, stale: boolean) {
  const hours = saleHours(now);
  const share = Math.floor(budget / 5);
  const candidates = (stale || !Number.isSafeInteger(budget) || budget <= 0 ? [] : plan)
    .flatMap(({it, q, slots}) => {
      if (!consumable(it) || !q || !q.sold || !q.qty || !q.depth ||
          ![q.sold,q.qty,q.depth].every(Number.isFinite) ||
          q.sold < 20 || q.sold * 4 < q.qty) return [];
      const max = Math.floor(Math.min(q.qty, q.depth, q.sold / 20, it.category === "Flasks" ? 5 : 9999));
      const turnover = Math.min(1, q.sold / q.qty);
      const offers = resale(q, slots, hours)
        .filter(o => o.at > now && o.at <= now + horizon * H && o.gain * 20 >= o.buy)
        .map(o => ({ ...o, score: (o.gain / o.buy) * turnover / (24 + (o.at - now) / H) }))
        .sort((a,b) => b.score - a.score || a.at - b.at);
      const best = offers[0];
      if (!best || max < 1) return [];
      const n = Math.min(max, Math.floor(share / best.buy));
      return [{ it, n, sold: q.sold, ...best }];
    })
    .sort((a,b) => b.score - a.score || a.at - b.at || a.it.id - b.it.id);
  const rows: typeof candidates = [];
  for (const row of candidates) {
    if (!row.n || rows.some(r => r.it.id === row.it.id) ||
        rows.filter(r => r.it.category === row.it.category).length >= 2) continue;
    rows.push(row);
    if (rows.length === 5) break;
  }
  // Do not let one large tradable lot overwhelm smaller positions when
  // depth is thin. Integer quantities may leave part of the budget idle.
  for (let i = rows.length - 1; i >= 0; i--) {
    const other = rows.reduce((sum,r) => sum + (r === rows[i] ? 0 : r.buy * r.n), 0);
    rows[i].n = Math.min(rows[i].n, Math.floor(2 * other / rows[i].buy));
    if (!rows[i].n) rows.splice(i,1);
  }
  if (rows.length < 2) rows.length = 0;
  let cost = 0, gross = 0, profit = 0;
  for (const row of rows) {
    cost += row.buy * row.n;
    gross += row.sale * row.n;
    profit += row.gain * row.n;
  }
  return { rows, eligible: candidates.length, cost, gross, profit, fee: gross - cost - profit,
    left: budget - cost, roi: cost ? 100 * profit / cost : 0 };
}
