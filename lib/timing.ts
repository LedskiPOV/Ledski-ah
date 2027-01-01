export type Point = [number, number, number | null];
export type Slot = {
  day: number;
  hour: number;
  price: number;
  delta: number;
  samples: number;
  weeks: number;
  sold: number | null;
  consistent: boolean;
};

const HOUR = 3600000;
const WEEK = 168;
const oslo = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Oslo",
  hour: "2-digit",
  hourCycle: "h23",
});

// Oslo is east of UTC, with whole-hour offsets. Consecutive local dates
// stay 24 bins apart even when the clocks change.
function localHour(utc: number) {
  const hour = Number(oslo.format(utc * HOUR));
  return utc + ((hour - (utc % 24) + 24) % 24);
}

function median(values: number[]) {
  values.sort((a, b) => a - b);
  const i = values.length >> 1;
  return values.length % 2 ? values[i] : (values[i - 1] + values[i]) / 2;
}

export function timing(points: Point[]): Slot[] {
  // Keep the last actual observation in an hour, including a repeated DST hour.
  const bins = new Map<number, Point>();
  let end = -Infinity;
  for (const p of points) {
    const [ms, price] = p;
    if (
      !Number.isFinite(ms) ||
      ms < 0 ||
      ms > 8640000000000000 ||
      !Number.isFinite(price) ||
      price <= 0
    )
      continue;
    const h = localHour(Math.floor(ms / HOUR));
    const old = bins.get(h);
    if (!old || old[0] < ms) bins.set(h, p);
    if (h > end) end = h;
  }
  if (!bins.size) return [];
  const start = end - 2 * WEEK + 1;
  const utcStart = Math.floor(bins.get(end)![0] / HOUR) - 2 * WEEK + 1;
  for (const [h, p] of bins) {
    if (h < start || p[0] < utcStart * HOUR) bins.delete(h);
  }

  // Comparing the same local hour one week apart preserves weekday effects.
  // Require at least a day's worth of pairs spread over four weekdays.
  const shifts: number[] = [];
  const weekdays = new Set<number>();
  for (const [h, p] of bins) {
    const prev = bins.get(h - WEEK);
    if (prev) {
      shifts.push(Math.log(p[1] / prev[1]));
      weekdays.add(Math.floor(h / 24) % 7);
    }
  }
  const supported = shifts.length >= 24 && weekdays.size >= 4;
  const drift = supported ? median(shifts) / WEEK : 0;
  const prices = new Map<number, number>();
  const hours: number[][] = Array.from({ length: WEEK }, () => []);
  for (const [h, p] of bins) {
    prices.set(h, p[1] * Math.exp(drift * (end - h)));
    // The Unix epoch started on Thursday.
    hours[(h + 3 * 24) % WEEK].push(h);
  }
  const norm = median([...prices.values()]);
  const result: Slot[] = [];
  for (let i = 0; i < WEEK; i++) {
    const centers = hours[i];
    if (!centers.length) continue;
    const sample: number[] = [];
    let sold: number | null = null;
    let direction = 0;
    let consistent = supported && centers.length === 2;
    for (const h of centers) {
      const sign = Math.sign(prices.get(h)! - norm);
      if (!sign || (direction && direction !== sign)) consistent = false;
      direction = sign;
      let adjacent = false;
      for (let j = h - 1; j <= h + 1; j++) {
        const price = prices.get(j);
        if (price === undefined) continue;
        sample.push(price);
        if (j !== h && Math.sign(price - norm) === sign) adjacent = true;
        const qty = bins.get(j)![2];
        if (qty !== null && Number.isFinite(qty) && qty >= 0)
          sold = (sold ?? 0) + qty;
      }
      if (!adjacent) consistent = false;
    }
    const estimate = median(sample);
    const price = Math.round(estimate);
    // Ignore changes smaller than a copper, including floating-point noise.
    const delta = 100 * (price / norm - 1);
    result.push({
      day: Math.floor(i / 24),
      hour: i % 24,
      price,
      delta,
      samples: sample.length,
      weeks: centers.length,
      sold,
      consistent:
        consistent &&
        Math.abs(estimate - norm) >= 1 &&
        Math.sign(delta) === direction,
    });
  }
  return result;
}
