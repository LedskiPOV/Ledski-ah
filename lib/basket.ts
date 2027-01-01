import { items, byId, type Item, type Snapshot } from "./market";
import { learned, type Professions } from "./professions";
export const uses = (id: number) =>
  items.filter((i) => i.mats?.some(([k]) => k === id));
export const nested = (i: Item) => !!i.mats?.some(([id]) => byId[id].craft);
export const methods = [
  "Buy on AH",
  "Self-craft",
  "Buy parts",
  "Best price",
  "From raw",
];
type Route = {
  cost: number;
  buy: number;
  make: number;
  children: Map<number, Route>;
};
type Quotes = Snapshot["quotes"];
// A forced craft still optimizes its parts. For non-divisible quantities also
// compare buying the remainder with paying for one whole extra batch.
export function route(
  q: Quotes,
  id: number,
  n: number,
  mode = 0,
  professions?: Professions,
): Route {
  const item = byId[id],
    unit = item.vendor || q[id]?.ask || Infinity,
    batch = item.yieldCount || 1;
  const direct = {
    cost: n * unit,
    buy: n,
    make: 0,
    children: new Map<number, Route>(),
  };
  // Unrestricted comparisons are useful for manual quotes. Automatic
  // shopping routes pass a recipe book, including an empty one for new users.
  if (
    !item.mats ||
    (!item.quest &&
      (!mode || (mode === 3 && professions && !learned(professions, id))))
  )
    return direct;
  const craft = (batches: number) => {
    const children = new Map<number, Route>();
    const buy = Math.max(0, n - batches * batch);
    let cost = buy ? unit * buy : 0;
    for (const [k, c] of item.mats!) {
      const sub = route(
        q,
        k,
        c * batches,
        mode === 0 || mode === 2 ? 0 : mode === 4 ? 4 : 3,
        professions,
      );
      cost += sub.cost;
      children.set(k, sub);
    }
    return { children, cost, buy, make: n - buy };
  };
  const full = craft(Math.ceil(n / batch));
  if (item.quest || mode !== 3) return full;
  let best = direct.cost <= full.cost ? direct : full;
  if (n > batch && n % batch) {
    const mixed = craft(Math.floor(n / batch));
    if (mixed.cost < best.cost) best = mixed;
  }
  return best;
}
export function breakdown(
  q: Quotes,
  bag: Record<number, number>,
  modes: Record<number, number> = {},
  professions?: Professions,
) {
  const needs = new Map<number, number>(),
    made = new Map<number, number>();
  function collect(id: number, r: Route) {
    if (r.buy) needs.set(id, (needs.get(id) || 0) + r.buy);
    if (!r.make) return;
    const item = byId[id],
      count = item.yieldCount || 1,
      existing = made.get(id) || 0;
    const batches =
      Math.ceil((existing + r.make) / count) - Math.ceil(existing / count);
    made.set(id, existing + r.make);
    if (!batches) return;
    for (const [k, c] of item.mats!) {
      const sub = r.children.get(k)!;
      collect(
        k,
        sub.buy + sub.make === c * batches
          ? sub
          : route(q, k, c * batches, sub.make ? 3 : 0, professions),
      );
    }
  }
  for (const id in bag)
    collect(+id, route(q, +id, bag[id], modes[id] ?? 0, professions));
  let total = 0,
    missing = 0;
  const lines = Array.from(needs, ([id, n]) => {
    const it = byId[id],
      ask = q[id]?.ask,
      vendor = !!it.vendor;
    const price = it.vendor || ask;
    if (!price) missing++;
    const value = price ? price * n : null;
    total += value || 0;
    const depth = q[id]?.depth;
    const short = !vendor && depth != null && depth < n;
    return { it, n, vendor, value, price, short };
  });
  const seconds = Array.from(made).reduce(
    (t, [i, n]) =>
      t + Math.ceil(n / (byId[i].yieldCount || 1)) * (byId[i].seconds || 0),
    0,
  );
  return {
    lines,
    seconds,
    missing,
    total: missing ? null : total,
    made,
    short: lines.some((l) => l.short),
  };
}

export function duration(s: number) {
  const h = Math.floor(s / 3600),
    m = Math.floor(s / 60) % 60,
    r = +(s % 60).toFixed(3);
  return [h ? h + "h" : "", m ? m + "m" : "", r || !s ? r + "s" : ""]
    .filter(Boolean)
    .join(" ");
}
export function subTime(id: number, r: Route): number {
  return (
    (byId[id].seconds || 0) * Math.ceil(r.make / (byId[id].yieldCount || 1)) +
    Array.from(r.children).reduce((t, [k, v]) => t + subTime(k, v), 0)
  );
}

// Order the shopping checklist so each component precedes every recipe that uses it.
export function craftOrder(made: Map<number, number>) {
  const seen = new Set<number>(),
    steps: [number, number][] = [];
  const visit = (id: number) => {
    if (seen.has(id) || !made.has(id)) return;
    seen.add(id);
    for (const [k] of byId[id].mats || []) visit(k);
    steps.push([id, made.get(id)!]);
  };
  for (const k of made.keys()) visit(k);
  return steps;
}
