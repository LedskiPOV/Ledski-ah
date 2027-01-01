import type { Professions } from "./professions";
import type { RaidKit } from "./kits";
import raw from "../data/items.json";
import type { Point } from "./timing";
export type Item = {
  id: number;
  name: string;
  category: string;
  source: string;
  effect?: string;
  mats?: number[][];
  craft?: string;
  yieldCount?: number;
  charges?: number;
  vendor?: number;
  quest?: number;
  seconds?: number;
  spell?: number;
};
export const items = raw as Item[],
  byId: Record<number, Item> = Object.fromEntries(items.map((i) => [i.id, i]));
export const H = 3600000,
  D = 24 * H;
export const days = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export const defaultKey = "eu-2-110";
export const houses = [
  ["PvP", "A", 110, 113, 116],
  ["Normal", "B", 111, 114, 117],
  ["RP", "D", 119, 120, 121],
  ["RP PvP", "E", 123, 124, 125],
] as const;
export const markets = ["eu", "us"].flatMap((region) =>
  houses.flatMap(([mode, set, ...ids]) =>
    ids.map((house, k) => {
      const faction = ["Alliance", "Horde", "Blackwater"][k];
      return {
        region,
        house,
        mode,
        set,
        key: region + "-2-" + house,
        faction,
        label: region.toUpperCase() + " " + mode + " · " + faction,
      };
    }),
  ),
);
export type House = (typeof markets)[number];
export type Quote = {
  live?: number;
  ask: number | null;
  qty: number | null;
  depth: number | null;
  sold: number | null;
  open: number | null;
  s: (number | null)[];
  mkt: number | null;
  daily: [number, number][];
};
export type Snapshot = {
  key: string;
  at: number;
  mktAt: number;
  dailyAt: number;
  quotes: Record<number, Quote>;
};
export type History = { at: number; points: Point[] };
export type Rule = {
  pct: number;
  buy: boolean;
  sell: boolean;
  low?: number;
  high?: number;
};
export type Sale = { id: number; at: number; n: number; minutes: number; target?: number };
export type Prefs = {
  sales?: Sale[];
  watch: Record<number, Rule>;
  bag: Record<number, number>;
  modes?: Record<number, number>;
  kits?: RaidKit[];
  professions?: Professions;
};
export type Hit = {
  id: number;
  kind: "buy" | "sell";
  price: number;
  avg: number | null;
  at: number;
  key: string;
};
export const empty: Prefs = { watch: {}, bag: {} };
export const standard: Rule = { pct: 15, buy: true, sell: true };
export const mean = (ns: number[]) =>
  ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : null;
export const pct = (a?: number | null, b?: number | null) =>
  a && b ? (a / b - 1) * 100 : null;
export const dayFloor = (ms: number) => Math.floor(ms / D) * D;
export const cutoff = (at: number) => (Math.floor(at / H) - 335) * H;
export function cost(
  item: Item,
  quotes: Snapshot["quotes"],
  n: number,
  whole: boolean,
  vendors = true,
) {
  if (!item.mats) return null;
  const batches = whole
    ? Math.ceil(n / (item.yieldCount || 1))
    : n / (item.yieldCount || 1);
  let total = 0;
  for (const [id, q] of item.mats) {
    const vendor = vendors ? byId[id].vendor : null;
    const ask = quotes[id]?.ask;
    const unit = vendor || ask;
    if (!unit) return null;
    total += unit * q * batches;
  }
  return total;
}
export function sumSeries(it: Item, parts: Record<number, Point[]>): Point[] {
  const factor = it.yieldCount || 1,
    r = it.mats!;
  const maps = r.map(
    ([id]) => new Map((parts[id] || []).map(([t, p]) => [t, p])),
  );
  const out: Point[] = [];
  for (const [t] of maps[0]) {
    let sum = 0;
    for (let j = 0; j < r.length; j++) {
      const p = maps[j].get(t);
      if (!p) {
        sum = 0;
        break;
      }
      sum += p * r[j][1];
    }
    if (sum) out.push([t, sum / factor, null]);
  }
  return out;
}
export function withQuests(snap: Snapshot): Snapshot {
  const quotes = { ...snap.quotes };
  // A cached snapshot can predate new catalog items.
  for (const item of items) {
    quotes[item.id] ??= {
      ask: null,
      qty: null,
      depth: null,
      sold: null,
      open: null,
      s: [],
      mkt: null,
      daily: [],
    };
  }
  for (const i of items.filter((i) => i.quest)) {
    const n = i.yieldCount!,
      r = i.mats!;
    const sum = (fn: (quote: Quote) => number | null) => {
      let total = 0;
      for (const [id, q] of r) {
        const p = quotes[id] && fn(quotes[id]);
        if (!p) return null;
        total += p * q;
      }
      return total / n;
    };
    const daily: [number, number][] = [];
    for (const [t] of quotes[r[0][0]]?.daily || []) {
      const p = sum((q) => q.daily.find((x) => x[0] === t)?.[1] || null);
      if (p) daily.push([t, p]);
    }
    quotes[i.id] = {
      ask: sum((q) => q.ask),
      mkt: sum((q) => q.mkt),
      open: sum((q) => q.open),
      s: Array.from({ length: 24 }, (_, j) => sum((q) => q.s[j])),
      daily,
      qty: null,
      depth: null,
      sold: null,
    };
  }
  return { ...snap, quotes };
}
export function reference(points: Point[]) {
  if (points.length < 48 || points.at(-1)![0] - points[0][0] < 7 * D)
    return null;
  return mean(points.map((p) => p[1]));
}
export function signal(
  r: Rule,
  ask: number | null,
  avg: number | null,
  quest = false,
): Hit["kind"] | null {
  if (!ask || !Number.isFinite(ask) || ask <= 0) return null;
  if (r.buy && (r.low ? ask <= r.low : avg && ask * 100 <= avg * (100 - r.pct)))
    return "buy";
  if (
    !quest &&
    r.sell &&
    (r.high ? ask >= r.high : avg && ask * 100 >= avg * (100 + r.pct))
  )
    return "sell";
  return null;
}
export function time(t: number) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Oslo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(t);
}
export function shortDate(t: number, utc = false) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: utc ? "UTC" : "Europe/Oslo",
    day: "numeric",
    month: "short",
  }).format(t);
}
export const hour = (h: number) => String(h).padStart(2, "0") + ":00";
export const coins = (v: number) => {
  const p = Math.round(v);
  return [
    p >= 10000 ? Math.floor(p / 10000) + "g" : "",
    p >= 100 ? Math.floor((p % 10000) / 100) + "s" : "",
    (p % 100) + "c",
  ]
    .filter(Boolean)
    .join(" ");
};
