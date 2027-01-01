import { byId, H, type Prefs, type Snapshot } from "./market";
import { breakdown } from "./basket";

// WoWSims Forever e9a5db4: identical buff IDs. Sages and Whale have
// different IDs, but identical stats, duration and exclusive group 290/0.
export const sameBuff = [
  [20452, 250070, 250071], // 1248401 · Strength
  [250072, 250069], // 1248399 · Agility
  [250067, 250075, 250066], // 1248400 · Intellect
  [250068, 250081], // 1248398 · Stamina
  [13932, 13934], // 1249515 · Attack power
  [13935, 13933], // 1249516 · Spell damage
  [12820, 246948], // 17038 · Firewater
  [250338, 250348], // 1250941 / 1250981 · Spirit and crit
];

type Bag = Prefs["bag"];
type Swap = { from: number; to: number; n: number; saving: number | null };
export function cheapestBuffs(
  bag: Bag,
  snap: Snapshot,
  keep: number[] = [],
  now = Date.now(),
) {
  const items = { ...bag };
  const swaps: Swap[] = [];
  if (now - snap.at > 2 * H) return { items, swaps };
  for (const group of sameBuff) {
    const selected = group.filter((id) => bag[id]);
    if (selected.length !== 1 || keep.includes(selected[0])) continue; // Preserve deliberately mixed stacks.
    const from = selected[0],
      n = bag[from];
    const original = snap.quotes[from]?.ask;
    let price = original || Infinity,
      to = from;
    for (const id of group) {
      const q = snap.quotes[id];
      if (!q?.ask || q.ask >= price || (q.depth ?? q.qty ?? Infinity) < n)
        continue;
      price = q.ask;
      to = id;
    }
    if (to !== from) {
      delete items[from];
      items[to] = n;
      swaps.push({
        from,
        to,
        n,
        saving: original ? (original - price) * n : null,
      });
    }
  }
  return { items, swaps };
}

// Alternatives with different potency are comparisons only. A swap should
// cover the requested time, even when a quest supplies multiple doses at once.
const alternatives = [
  [
    { id: 12460, minutes: 10 },
    { id: 12820, minutes: 30 },
    { id: 246948, minutes: 30 },
  ],
  [
    { id: 12451, minutes: 30 },
    { id: 9206, minutes: 60 },
  ],
  [
    { id: 9187, minutes: 60 },
    { id: 10309, minutes: 30 },
  ],
];
export function compareBuffs(
  snap: Snapshot,
  bag: Bag,
  id: number,
  now = Date.now(),
) {
  const options = alternatives.find((group) => group.some((o) => o.id === id));
  if (!options || !bag[id] || now - snap.at > 2 * H) return;
  const minutes = options.find((o) => o.id === id)!.minutes * bag[id];
  const rows = options.map((opt) => {
    const n = Math.ceil(minutes / opt.minutes);
    const bill = breakdown(snap.quotes, { [opt.id]: n });
    const batch = byId[opt.id].yieldCount || 1;
    return {
      id: opt.id,
      n,
      supplied: Math.ceil(n / batch) * batch,
      price: bill.total,
      short: bill.short,
      active: opt.id === id,
    };
  });
  return { minutes, rows };
}

export function premium(snap: Snapshot, id: number, n: number) {
  if (!sameBuff.some((g) => g.includes(id))) return;
  return cheapestBuffs({ [id]: n }, snap).swaps[0];
}
