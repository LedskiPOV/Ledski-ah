import { H, D, byId, items } from "./market";
import type { Supply } from "./kit-shopping";
import type { Slot } from "./timing";

export type WindowConfig = { days: number[]; from: number; to: number };
export type PlanConfig = {
  windows: WindowConfig[];
  deadline: string;
  visits: number;
  minSaving: number;
};
type Input = { id: number; n: number; ask: number | null; slots: Slot[] };
type Line = { id: number; n: number; price: number | null; pattern: boolean };
export type Visit = { moved?: boolean; at: number; until: number; lines: Line[]; total: number | null };
type Candidate = {
  at: number;
  until: number;
  date: number;
  discounts: number[];
  gain: number;
};

const oslo = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Oslo",
  hour: "2-digit",
  hourCycle: "h23",
});

// Use UTC arithmetic on Oslo wall-clock fields, independent of device zone.
export function osloWallTime(ms: number) {
  const offset =
    (Number(oslo.format(ms)) - new Date(ms).getUTCHours() + 24) % 24;
  return ms + offset * H;
}

export function osloDeadline(value: string) {
  const wall = Date.parse(value + "Z");
  if (
    !Number.isFinite(wall) ||
    new Date(wall).toISOString().slice(0, 16) !== value
  )
    return NaN;
  // Use the first occurrence of an ambiguous autumn hour. Reject a spring gap.
  return [wall - 2 * H, wall - H].find((ms) => osloWallTime(ms) === wall) ?? NaN;
}

function candidates(config: PlanConfig, now: number, rows: Input[]) {
  const end = config.deadline
    ? Math.min(osloDeadline(config.deadline), now + 14 * D)
    : now + 7 * D;
  if (!(end > now)) return [];
  const discounts = rows.map(({ ask, slots }) => {
    const week = new Float64Array(168);
    if (ask !== null) {
      for (const s of slots) {
        if (
          s.consistent &&
          s.weeks === 2 &&
          s.delta < 0 &&
          s.price > 0 &&
          s.price < ask
        )
          week[s.day * 24 + s.hour] = ask - s.price;
      }
    }
    return week;
  });

  const choices: Candidate[] = [];
  // Walk real hours so non-existent hours are skipped and repeated hours stay
  // on the same date. Overlapping availability windows cannot duplicate a slot.
  for (let t = Math.floor(now / H) * H; t < end; t += H) {
    const wall = osloWallTime(t);
    const date = Math.floor(wall / D);
    const day = (date + 3) % 7;
    const hour = (wall / H) % 24;
    if (
      !config.windows.some(
        (w) => w.days.includes(day) && w.from <= hour && hour < w.to,
      )
    )
      continue;

    // A visit right now uses the live quote, even if past weeks were cheaper.
    const savings = discounts.map((week) =>
      t <= now ? 0 : week[day * 24 + hour],
    );
    const gain = savings.reduce((sum, x, i) => sum + x * rows[i].n, 0);
    if (gain === 0 && choices.length) continue;
    // Two hours on the same date with the same prices are interchangeable.
    if (
      choices.some(
        (c) =>
          c.date === date &&
          c.gain === gain &&
          c.discounts.every((v, i) => v === savings[i]),
      )
    )
      continue;
    choices.push({
      date,
      at: Math.max(t, now),
      until: Math.min(t + H, end),
      discounts: savings,
      gain,
    });
  }
  return choices.sort((a, b) => b.gain - a.gain || a.at - b.at);
}

// Exact comparison, not a greedy addition to the best single visit. The best
// pair may exclude that visit entirely. Only the cheapest offer per item wins.
function select(
  choices: Candidate[],
  rows: Input[],
  cap: number,
  minimum: number,
) {
  let best = [choices[0]];
  let bestGain = best[0].gain;
  const picked: Candidate[] = [];
  const saved = Array.from({ length: 4 }, () => new Float64Array(rows.length));
  function search(start: number, remaining: number, gain: number) {
    const previous = saved[picked.length],
      next = saved[picked.length + 1];
    for (let i = start; i <= choices.length - remaining; i++) {
      const c = choices[i];
      // Even disjoint discounts on all remaining visits cannot beat this bound.
      const upper = gain + c.gain * remaining;
      if (
        upper <= bestGain ||
        upper < bestGain + minimum * (picked.length + remaining - best.length)
      )
        break;
      if (picked.some((p) => p.date === c.date)) continue;
      let sum = 0;
      for (let j = 0; j < rows.length; j++) {
        next[j] = Math.max(previous[j], c.discounts[j]);
        sum += next[j] * rows[j].n;
      }
      if (sum <= gain) continue;
      picked.push(c);
      if (remaining > 1) search(i + 1, remaining - 1, sum);
      else if (
        sum > bestGain &&
        sum >= bestGain + minimum * (picked.length - best.length)
      ) {
        best = [...picked];
        bestGain = sum;
      }
      picked.pop();
    }
  }
  for (let k = 2; k <= cap; k++) search(0, k, 0);
  return best.sort((a, b) => a.at - b.at);
}

export function planSessions(config: PlanConfig, now: number, items: Input[]) {
  const rows = items
    .filter((r) => Number.isFinite(r.n) && r.n > 0)
    .map((r) => ({
      ...r,
      ask: r.ask && r.ask > 0 && Number.isFinite(r.ask) ? r.ask : null,
    }));
  const missing = rows.filter((r) => r.ask === null).length;
  const choices = rows.length ? candidates(config, now, rows) : [];
  const sessions: Visit[] = [];
  if (!choices.length)
    return { sessions, single: null, total: null, savings: 0, missing };

  const cap = missing ? 1 : Math.min(3, config.visits);
  const selected = select(
    choices,
    rows,
    cap,
    Math.max(0, Math.round(config.minSaving * 10000)),
  );
  for (const { at, until } of selected)
    sessions.push({ at, until, lines: [], total: 0 });
  let baseline = 0;
  rows.forEach(({ id, n, ask }, i) => {
    let index = 0;
    for (let j = 1; j < selected.length; j++)
      if (selected[j].discounts[i] > selected[index].discounts[i]) index = j;
    const discount = selected[index].discounts[i];
    const price = ask === null ? null : ask - discount;
    const visit = sessions[index];
    visit.lines.push({ id, n, price, pattern: discount > 0 });
    visit.total =
      visit.total === null || price === null ? null : visit.total + price * n;
    baseline += (ask ?? 0) * n;
  });
  const single = missing ? null : Math.round(baseline - choices[0].gain);
  const total = missing
    ? null
    : Math.round(sessions.reduce((s, v) => s + v.total!, 0));
  const savings = single === null || total === null ? 0 : single - total;
  return { sessions, single, total, savings, missing };
}

export type SavedPlan = {
  config: PlanConfig;
  result: ReturnType<typeof planSessions>;
  bought: number[];
  created: number;
  source: Supply;
};

// Validate saved visits before they can be used for a checklist or export.
export function validPlan(plan: SavedPlan | undefined) {
  if (plan === undefined) return true;
  if (!plan || !plan.config || !plan.result || !plan.source) return false;
  const { config, source, bought, result } = plan;
  const validTime = (n: number) =>
    Number.isSafeInteger(n) && n > 0 && n <= 8640000000000000;
  const validPrice = (n: number | null) =>
    n === null || (Number.isFinite(n) && n >= 0);
  if (
    !validTime(plan.created) ||
    ![1, 2, 3].includes(config.visits) ||
    typeof config.deadline !== "string" ||
    !Number.isFinite(osloDeadline(config.deadline)) ||
    !Number.isFinite(config.minSaving) ||
    config.minSaving < 0 ||
    !Array.isArray(config.windows) ||
    !config.windows.length ||
    config.windows.length > 7 ||
    !config.windows.every(
      (w) =>
        w &&
        Number.isInteger(w.from) &&
        Number.isInteger(w.to) &&
        w.from >= 0 &&
        w.to <= 24 &&
        w.from < w.to &&
        Array.isArray(w.days) &&
        w.days.length <= 7 &&
        w.days.every((d) => Number.isInteger(d) && d >= 0 && d < 7),
    )
  )
    return false;

  if (
    typeof source.best !== "boolean" ||
    !source.needs ||
    Array.isArray(source.needs) ||
    typeof source.needs !== "object" ||
    !Object.entries(source.needs).every(
      ([id, n]) =>
        String(+id) === id &&
        byId[+id] &&
        !byId[+id].quest &&
        Number.isSafeInteger(n) &&
        n > 0,
    ) ||
    !Array.isArray(source.steps) ||
    source.steps.length > items.length ||
    !source.steps.every(
      (step) =>
        Array.isArray(step) &&
        step.length === 2 &&
        Number.isInteger(step[0]) &&
        byId[step[0]]?.mats &&
        Number.isSafeInteger(step[1]) &&
        step[1] > 0,
    )
  )
    return false;
  const ah = (id: number) =>
    Number.isInteger(id) && !!source.needs[id] && !byId[id].vendor;
  if (
    !Array.isArray(bought) ||
    !bought.every(ah) ||
    new Set(bought).size !== bought.length ||
    !validPrice(result.total) ||
    !validPrice(result.single) ||
    !validPrice(result.savings) ||
    !Number.isInteger(result.missing) ||
    !Array.isArray(result.sessions) ||
    !result.sessions.length ||
    result.sessions.length > config.visits
  )
    return false;
  const seen = new Set<number>();
  for (const s of result.sessions) {
    if (
      !s ||
      (s.moved !== undefined && typeof s.moved !== "boolean") ||
      !validTime(s.at) ||
      !validTime(s.until) ||
      s.at >= s.until ||
      !validPrice(s.total) ||
      !Array.isArray(s.lines) ||
      !s.lines.length
    )
      return false;
    for (const l of s.lines) {
      if (
        !l ||
        !ah(l.id) ||
        seen.has(l.id) ||
        source.needs[l.id] !== l.n ||
        !validPrice(l.price) ||
        typeof l.pattern !== "boolean"
      )
        return false;
      seen.add(l.id);
    }
  }
  return Object.keys(source.needs).every(
    (id) => !ah(+id) || seen.has(+id) || bought.includes(+id),
  );
}
