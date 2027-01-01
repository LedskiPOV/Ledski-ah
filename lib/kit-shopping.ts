import { byId, type Prefs, type Snapshot } from "./market";
import { breakdown, craftOrder } from "./basket";

export type Supply = {
  best: boolean;
  needs: Prefs["bag"];
  steps: [number, number][];
};

// Freeze the shopping quantities and craft order together. An hourly price
// refresh must not turn a partially purchased recipe back into an AH purchase.
export function supplies(
  quotes: Snapshot["quotes"],
  bag: Prefs["bag"],
  best: boolean,
) {
  const modes = best
    ? {}
    : Object.fromEntries(Object.keys(bag).map((id) => [id, 0]));
  const bill = breakdown(quotes, bag, modes);
  const source: Supply = {
    best,
    needs: Object.fromEntries(bill.lines.map(({ it, n }) => [it.id, n])),
    steps: craftOrder(bill.made),
  };
  return { source, total: bill.total };
}

export function purchases(quotes: Snapshot["quotes"], source: Supply) {
  return Object.entries(source.needs).flatMap(([key, n]) => {
    const it = byId[+key];
    if (it.vendor) return [];
    const q = quotes[it.id];
    return [{ it, n, price: q?.ask, short: q?.depth != null && q.depth < n }];
  });
}
