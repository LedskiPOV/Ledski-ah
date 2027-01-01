import { H, type Quote } from "./market";
import { osloWallTime } from "./session-plan";
import type { Slot } from "./timing";

// Estimate in whole copper. Round proceeds down so a fraction of a copper
// never turns a break-even trade into a recommendation.
export function afterCut(gross: number) {
  return Math.floor(gross * 95 / 100);
}

// Walk actual hours so Oslo's spring gap is skipped. Only the first occurrence
// of a repeated hour is a distinct opportunity in the weekly price history.
export function saleHours(now: number) {
  const hours = new Map<number, number>();
  for (let i = 1; i <= 168; i++) {
    const at = (Math.floor(now / H) + i) * H;
    const key = (osloWallTime(at) / H + 72) % 168;
    if (!hours.has(key)) hours.set(key, at);
  }
  return hours;
}

export function resale(
  quote: Quote | undefined,
  slots: Slot[],
  hours: Map<number, number>,
) {
  if (!quote?.ask || !Number.isFinite(quote.ask) || quote.ask <= 0 ||
      !(quote.qty && quote.qty > 0) || !(quote.sold && quote.sold > 0)) return [];
  const buy = Math.ceil(quote.ask);
  return slots.flatMap((s) => {
    if (!sellWindow(s)) return [];
    const at = hours.get(s.day * 24 + s.hour);
    const net = afterCut(s.price);
    if (at === undefined || net <= buy) return [];
    const gain = net - buy;
    return [{ at, buy, sale: s.price, gain, roi: 100 * gain / buy, slot: s }];
  }).sort((a, b) => b.gain - a.gain || a.at - b.at);
}

// Share the same supported hours with the addon. It recalculates profit against
// the player's latest bag-side AH scan, which may differ from the public ask.
export function sellTargets(slots: Slot[], now: number) {
  const hours = saleHours(now);
  return slots.flatMap(s => {
    const at = hours.get(s.day * 24 + s.hour);
    return at && sellWindow(s) ? [[at, s.price, s.day, s.hour]] : [];
  }).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
}

function sellWindow(s: Slot) {
  return s.consistent && s.weeks === 2 && s.delta > 0 && (s.sold ?? 0) > 0 &&
    Number.isSafeInteger(s.price) && s.price > 0;
}
