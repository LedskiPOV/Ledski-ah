import { byId, items, type Prefs } from "./market";
import { bombs, isKitItem, kitQuantity, type Preset } from "./kits";

export type KitGroup = { label: string; ids: number[]; pinned: boolean };
export type KitSection = { title: string; add: string; groups: KitGroup[] };

// These are shopping slots, not restrictions on which supplies can be packed.
// Use WoWSims Forever's groupName and potion classes (same snapshot as kits.ts).
// Give dual-purpose potions a single home so each item has exactly one quantity.
export function kitSections(p: Preset, engineering: boolean, bag?: Prefs["bag"]): KitSection[] {
  const available = new Set(
    items
      .filter((i) => isKitItem(i.id) && (engineering || !bombs.includes(i.id) || (i.id === 18641 && bag?.[i.id])))
      .map((i) => i.id),
  );
  const group = (label: string, ids: number[], pinned = false) => ({
    label,
    ids: ids.filter((id) => available.delete(id)),
    pinned,
  });
  const rest = (label: string, category: string, pinned = false) =>
    group(
      label,
      items.filter((i) => i.category === category).map((i) => i.id),
      pinned,
    );
  const physical =
    !p.mana ||
    p.character === "Hunter" ||
    p.spec.startsWith("Feral") ||
    p.spec.startsWith("Retribution") ||
    p.spec === "Enhancement";
  const elixirs = [
    group("Strength", [12451, 9206, 250350, 13453], physical),
    group("Agility", [9187, 250328, 10309], physical),
    group("Attack Power", [12460, 12820, 246948], physical),
    group("Critical Strike", [13452, 250351, 250337, 250338, 250348], true),
    group("Health", [250329, 250335], true),
    group("Armor", [13445]),
    group("Physical Damage", [247755]),
    group("Intellect", [9179, 13447], !physical),
    group("Spirit", [250347]),
    group("Spell Power", [13454], !physical),
    group("School damage", [6373, 17708, 21546, 250343, 9264]),
    group("Healing", [250333]),
    group("Mana Regeneration", [250341]),
    group("Health Regeneration", [3826, 250336]),
    group("Shadow Resistance", [9088]),
    rest("Other elixirs", "Elixirs"),
  ];
  const chili = group("Chili", [12217], true);
  const sapper = group("Sapper", [10646], engineering);
  const imbues = group(
    "Weapon imbue",
    [277500, 277501, 277502, 277494, 277495, 277498],
    p.character === "Mage",
  );
  const sections = [
    {
      title: "Flask, elixirs & scrolls",
      add: "Add elixir",
      groups: [rest("Flask", "Flasks", true), ...elixirs],
    },
    {
      title: "Potions",
      add: "Add potion",
      groups: [
        group(
          "Offensive potion",
          [
            250943, 250937, 250949, 9224, 250955, 250954, 250951, 250953,
            250950,
          ],
          true,
        ),
        group(
          "Defensive potion",
          [13455, 13446, 241650, 13457, 13456, 13458, 13459, 13461, 9036],
          true,
        ),
        group("Resource potion", [13442, 13444, 18253], true),
        rest("Utility potion", "Potions", true),
      ],
    },
    {
      title: "Food",
      add: "Add food",
      groups: [rest("Food", "Food", true), group("Rum", [21151]), chili],
    },
    {
      title: "Weapon enchants",
      add: "Add enchant",
      groups: [rest("Stone or oil", "Weapon enchants", true), imbues],
    },
    {
      title: "Explosives",
      add: "Add explosive",
      groups: [rest("Explosive", "Explosives", true), sapper],
    },
    {
      title: "Other supplies",
      add: "Add supply",
      groups: [
        group("Zanza", [8410, 8411, 8412, 8423, 8424], true),
        group("Conjured & runes", [20520, 7676, 17747], p.mana),
        rest("Quest rewards", "Quests"),
        group("Miscellaneous", [...available]),
      ],
    },
  ];
  return sections.map((section) => ({
    ...section,
    groups: section.groups.filter((g) => g.ids.length),
  }));
}

export function changeKitPick(
  bag: Prefs["bag"],
  oldId: number | undefined,
  newId: number | undefined,
) {
  if (oldId === newId || (newId && bag[newId])) return bag;
  const next = { ...bag };
  if (oldId) delete next[oldId];
  if (newId) {
    // Keep a custom count on a swap, but never turn a bottle count into stones.
    next[newId] =
      oldId &&
      bag[oldId] &&
      bag[oldId] !== kitQuantity(oldId) &&
      byId[oldId].charges === byId[newId].charges
        ? bag[oldId]
        : kitQuantity(newId);
  }
  return next;
}
