import {
  byId,
  H,
  items,
  dayFloor,
  D,
  type Snapshot,
  type Quote,
  type History,
} from "./market";
// Only retain the raid catalog. Keep the actual scan times for each feed.
export function project(key: string, tk: any, um: any, hist: any): Snapshot {
  const quotes: Snapshot["quotes"] = {};
  if (
    !tk?.t ||
    tk?.house?.key !== key ||
    !tk?.f?.includes("ask") ||
    !Array.isArray(tk.items)
  )
    throw Error("Market not available");
  const field = Object.fromEntries(tk.f.map((x: string, i: number) => [x, i]));
  const use = (t: number) => Math.abs(t * 1000 - tk.t) < H;
  const mkts = new Map<number, number>();
  if (Array.isArray(um?.fields) && Array.isArray(um?.rows) && use(um.ts)) {
    const f = um.fields;
    for (const r of um.rows) {
      const id = r[f.indexOf("id")];
      if (
        byId[id] &&
        Number.isFinite(r[f.indexOf("mkt")]) &&
        !r[f.indexOf("bkey")] &&
        r[f.indexOf("mkt")] > 0
      )
        mkts.set(id, r[f.indexOf("mkt")]);
    }
  }
  const base = dayFloor(tk.t) - 13 * D;
  const m = hist?.fields?.indexOf("mkt");
  for (const i of items) {
    if (i.quest) continue;
    const daily: Quote["daily"] = [];
    if (
      Array.isArray(hist?.days) &&
      hist?.items &&
      m >= 0 &&
      hist.ts * 1000 > base
    )
      hist.items[i.id]?.forEach((r: number[] | null, j: number) => {
        const t = hist.days[j] * 1000;
        if (t >= base && t <= tk.t && r && Number.isFinite(r[m]) && r[m] > 0)
          daily.push([t, r[m]]);
      });
    quotes[i.id] = {
      ask: null,
      qty: null,
      depth: null,
      sold: null,
      open: null,
      s: [],
      mkt: mkts.get(i.id) || null,
      daily,
    };
  }
  for (const it of tk.items) {
    if (!quotes[it.id]) continue;
    const at = (k: string) =>
      Number.isFinite(it.o?.[field[k]]) && it.o[field[k]] >= 0
        ? it.o[field[k]]
        : null;
    Object.assign(quotes[it.id], {
      ask: at("ask") || null,
      qty: at("listed"),
      depth: at("depth5"),
      sold: at("vol24"),
      open: at("open24") || null,
      s: it.s || [],
    });
  }
  return {
    key,
    at: tk.t,
    mktAt: mkts.size ? um.scanned * 1000 : 0,
    dailyAt: hist?.ts * 1000 || 0,
    quotes,
  };
}
export function historyOf(key: string, id: number, j: any): History {
  if (
    j.house?.key !== key ||
    !j.house.snapshot ||
    !j.series?.t ||
    (j.item?.id && j.item.id !== id)
  )
    throw Error("No price history");
  const { t, ask, sold } = j.series,
    points: History["points"] = [];
  for (let k = 0; k < t.length; k++)
    if (Number.isFinite(ask[k]) && ask[k] > 0)
      points.push([t[k], ask[k], sold?.[k] ?? null]);
  return { at: j.house.snapshot, points };
}
