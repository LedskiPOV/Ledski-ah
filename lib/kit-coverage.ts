import { byId, items, type Prefs } from "./market";
import type { Preset } from "./kits";
import type { KitGroup } from "./kit-slots";

// WoWSims Forever e9a5db4, assets/database/db.json. Only stats that can
// compete within this catalog are needed here. An exclusive group blocks the
// entire buff first. Across groups only the strongest grant of each stat wins.
// Never use the picker's row as an exclusive group: scrolls, Juju, and
// different schools of spell damage can share a row without sharing a group.
type Rule = { group?: string; stats?: Record<string, number> };
const rules: Record<number, Rule> = {
  13452: { group: "290/0", stats: { Agility: 25, Crit: 2 } },
  250351: { group: "290/0", stats: { Strength: 25, Crit: 2 } },
  250337: { group: "290/0", stats: { Intellect: 25, Crit: 2 } },
  250338: { group: "290/0", stats: { Spirit: 25, Crit: 2 } },
  250348: { group: "290/0", stats: { Spirit: 25, Crit: 2 } },
  12451: { stats: { Strength: 30 } },
  9206: { group: "29/0", stats: { Strength: 25 } },
  250350: { group: "29/0", stats: { Strength: 18, Agility: 18 } },
  13453: { group: "29/0", stats: { Strength: 18, Stamina: 18 } },
  9187: { group: "29/1", stats: { Agility: 25 } },
  250328: { group: "29/1", stats: { Agility: 25, Intellect: 25 } },
  10309: { stats: { Agility: 17 } },
  9179: { group: "29/3", stats: { Intellect: 25 } },
  13447: { group: "29/3", stats: { Intellect: 18, Spirit: 18 } },
  250347: { stats: { Spirit: 18 } },
  12460: { stats: { "Attack Power": 40 } },
  12820: { group: "99/0", stats: { "Attack Power": 35 } },
  246948: { group: "99/0", stats: { "Attack Power": 35 } },
  250329: { group: "34/0", stats: { Health: 400, Armor: 500 } },
  250335: { group: "34/0", stats: { Health: 400 } },
  13445: { stats: { Armor: 450 } },
  250341: { stats: { MP5: 20 } },
  250336: { group: "161/0", stats: { HP5: 9, MP5: 10 } },
  3826: { group: "161/0", stats: { HP5: 12 } },
};

for (const id of [8410, 8411, 8412, 8423, 8424]) rules[id] = { group: "Zanza" };
for (const i of items) {
  // Chili and rum have their own slots. Petrification is a short-use item.
  if (i.category === "Food" && i.id !== 12217 && i.id !== 21151)
    rules[i.id] = { group: "Food" };
  if (i.category === "Flasks" && i.id !== 13506)
    rules[i.id] = { group: "Flask" };
}

export type Overlap = { full: boolean; lines: string[] };

export function kitCoverage(
  bag: Prefs["bag"],
  preset: Preset,
  replacingId?: number,
) {
  const groups = new Map<string, number>();
  const best = new Map<string, { id: number; amount: number }>();
  // A kit stores amounts, not cast order. Break ties consistently after a
  // reload: prefer the spec's defaults, then the catalog's display order.
  const order = new Set([
    preset.flask,
    preset.food,
    ...preset.elixirs,
    ...(preset.extras ?? []),
    ...items.map((i) => i.id),
  ]);
  for (const id of order) {
    const rule = rules[id];
    if (!bag[id] || id === replacingId || !rule) continue;
    if (rule.group) {
      if (groups.has(rule.group)) continue;
      groups.set(rule.group, id);
    }
    for (const [stat, amount] of Object.entries(rule.stats ?? {})) {
      if (amount > (best.get(stat)?.amount ?? 0))
        best.set(stat, { id, amount });
    }
  }

  function hint(id: number): Overlap | undefined {
    const rule = rules[id];
    if (!rule) return;
    const other = rule.group && groups.get(rule.group);
    if (other && other !== id) {
      return { full: true, lines: ["Doesn’t stack with " + byId[other].name] };
    }
    const lines: string[] = [];
    const kept: string[] = [];
    for (const [stat, amount] of Object.entries(rule.stats ?? {})) {
      const source = best.get(stat);
      if (source && source.id !== id && source.amount >= amount) {
        lines.push(stat + " covered by " + byId[source.id].name);
      } else {
        kept.push("+" + amount + (stat === "Crit" ? "%" : "") + " " + stat);
      }
    }
    if (!lines.length) return;
    if (kept.length) lines.push(kept.join(", ") + " still applies");
    return { full: !kept.length, lines };
  }

  function empty(group: KitGroup) {
    const stat = group.label === "Mana Regeneration" ? "MP5" : group.label;
    const source = best.get(stat);
    if (!source) return;
    const maximum = Math.max(
      ...group.ids.map((id) => rules[id]?.stats?.[stat] ?? 0),
    );
    if (!maximum) return;
    // An 18-point buff still leaves an upgrade available from a 25-point one.
    const full = source.amount >= maximum;
    const name = byId[source.id].name;
    return {
      full,
      text: full
        ? stat + " covered by " + name
        : stat +
          " +" +
          source.amount +
          " from " +
          name +
          " · up to +" +
          maximum +
          " available",
    };
  }

  return { hint, empty };
}
