import { H, D, shortDate, time, type Snapshot } from "./market";
import {
  osloDeadline,
  osloWallTime,
  type SavedPlan,
  type Visit,
} from "./session-plan";

// Offer a time to recheck prices, never a promise that prices will fall.
// Keep the one-trip-per-Oslo-day constraint and leave all other visits alone.
function fallback(plan: SavedPlan, visit: Visit, now: number) {
  const end = Math.min(osloDeadline(plan.config.deadline), now + 14 * D);
  const day = (t: number) => Math.floor(osloWallTime(t) / D);
  const busy = new Set(
    plan.result.sessions.filter((v) => v.at !== visit.at).map((v) => day(v.at)),
  );
  for (let at = Math.ceil(visit.until / H) * H; at < end; at += H) {
    const date = day(at);
    if (busy.has(date)) continue;
    const hour = (osloWallTime(at) / H) % 24;
    if (
      plan.config.windows.some(
        (w) => w.days.includes((date + 3) % 7) && w.from <= hour && hour < w.to,
      )
    )
      return { at, until: Math.min(at + H, end) };
  }
}

export function visitCheck(
  plan: SavedPlan,
  visit: Visit,
  snap: Snapshot,
  now: number,
) {
  if (
    now < visit.at - H ||
    now >= visit.until ||
    now < snap.at ||
    now - snap.at > H
  )
    return;
  let current = 0,
    previous = 0;
  const remaining = visit.lines.filter((l) => !plan.bought.includes(l.id));
  for (const { id, n } of remaining) {
    const q = snap.quotes[id];
    // Only use complete, aligned hourly series for the same shopping basket.
    const prior = q?.s?.[22];
    if (
      !q?.ask ||
      !Number.isFinite(q.ask) ||
      q.s?.length !== 24 ||
      q.s[23] !== q.ask ||
      !prior ||
      !Number.isFinite(prior) ||
      prior <= 0
    )
      return;
    current += q.ask * n;
    previous += prior * n;
  }
  const extra = current - previous;
  if (extra < 10000 || extra * 100 < previous * 15) return;
  return {
    current,
    previous,
    extra,
    percent: Math.round((100 * extra) / previous),
    later: fallback(plan, visit, now),
  };
}

export function reminderAt(at: number, minutes: number) {
  return at - minutes * 60000;
}

export function osloWhen(at: number) {
  return shortDate(at) + " · " + time(at);
}

// Moving a visit invalidates its recurring-low forecast. Keep quantities, the
// frozen shopping route and all checked items. Use today's asks as the estimate.
export function moveVisit(
  plan: SavedPlan,
  visit: Visit,
  snap: Snapshot,
  now: number,
) {
  const later = visitCheck(plan, visit, snap, now)?.later;
  if (!later) return plan;
  const lines = visit.lines.map((l) =>
    plan.bought.includes(l.id)
      ? l
      : { ...l, price: snap.quotes[l.id].ask, pattern: false },
  );
  const total = lines.some((l) => !l.price)
    ? null
    : lines.reduce((sum, l) => sum + l.price! * l.n, 0);
  const sessions = plan.result.sessions
    .map((v) =>
      v.at === visit.at ? { ...later, moved: true, lines, total } : v,
    )
    .sort((a, b) => a.at - b.at);
  return {
    ...plan,
    result: {
      ...plan.result,
      sessions,
      single: null,
      savings: 0,
      missing: sessions.flatMap((v) => v.lines).filter((l) => !l.price).length,
      total: sessions.some((v) => v.total === null)
        ? null
        : Math.round(sessions.reduce((sum, v) => sum + v.total!, 0)),
    },
  };
}
