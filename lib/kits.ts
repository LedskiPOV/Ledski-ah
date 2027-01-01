import { validPlan, type SavedPlan } from "./session-plan";
import { byId, type Prefs } from "./market";

// WoWSims Forever, ui/specs at e9a5db42ee9843be35f5ce76a89b5a14b87a5e87.
// Use the build's selected potions (not its array of available potions).
// Shared kit rules below replace the sim's explosives, rune and chili slots.
// Bound / conjured extras that have no AH route stay in the preparation notes.
type Loadout = {
  flask: number;
  food: number;
  elixirs: number[];
  enchants: number[];
  potions: number[];
  extras?: number[];
  fallback?: string;
  prep?: string;
};
export type Preset = Loadout & {
  id: string;
  character: string;
  spec: string;
  mana: boolean;
};
function builds(character: string, specs: string[], data: Loadout): Preset[] {
  return specs.map((spec) => ({
    ...data,
    character,
    spec,
    id: character + " - " + spec,
    mana: character !== "Rogue" && character !== "Warrior",
  }));
}
const hunter = {
  flask: 274274,
  food: 250072,
  elixirs: [13452, 9206, 250341],
  potions: [13444, 250943],
  extras: [12460, 8412],
  fallback:
    "WoWSims supplies separate BiS gear and build presets. This kit uses the selected Hunter build’s consumables.",
};
const mage = {
  flask: 13512,
  food: 13933,
  elixirs: [13454, 250348, 250341, 250329],
  potions: [13444],
  extras: [277493],
};
const healer = {
  flask: 13511,
  food: 250066,
  elixirs: [],
  enchants: [20747],
  potions: [13444],
  fallback:
    "WoWSims only selects food and a mana potion. Distilled Wisdom and Lesser Mana Oil are kit defaults. Choose any additional elixirs below.",
};
const rogue = {
  flask: 274275,
  food: 250072,
  elixirs: [13452, 250335, 247755],
  enchants: [18262],
  potions: [250943],
  extras: [12460, 12451, 8412, 7676],
};
const warlock = {
  flask: 13512,
  food: 13935,
  elixirs: [250341, 250335, 13454, 250337, 9264, 6373],
  enchants: [20750],
  potions: [13444, 250937],
  extras: [10309],
};
export const presets: Preset[] = [
  ...builds("Warrior", ["Fury", "Arms"], {
    flask: 274274,
    food: 20452,
    elixirs: [13452, 247755],
    enchants: [18262],
    potions: [13442],
    extras: [12451, 12460, 8410],
  }),
  ...builds("Warrior", ["Protection"], {
    flask: 13510,
    food: 20452,
    elixirs: [13452, 250329, 9088],
    enchants: [18262],
    potions: [13442, 13455, 250943],
    extras: [21151, 12451, 12460, 8410],
    prep: "Pick up a Major Healthstone from a Warlock.",
  }),
  ...builds("Druid", ["Balance"], {
    flask: 13512,
    food: 13933,
    elixirs: [13454, 250343, 250337, 250341],
    enchants: [20750],
    potions: [13444, 250937],
    extras: [8423],
  }),
  ...builds("Druid", ["Feral Cat"], {
    flask: 274274,
    food: 250072,
    elixirs: [13452, 250329, 250341, 9088, 247755, 13454, 6373],
    enchants: [12643],
    potions: [13444, 13442],
    extras: [12460, 8412, 12451, 21151],
  }),
  ...builds("Druid", ["Feral Bear"], {
    flask: 274275,
    food: 250068,
    elixirs: [9088, 250329, 13452, 3826],
    enchants: [12643],
    potions: [13455, 13442],
    extras: [12460, 8411, 12451, 21151],
    fallback:
      "The WoWSims Bear default has no weapon enchant. This kit adds Dense Weightstone for a blunt weapon.",
    prep: "Pick up a Major Healthstone from a Warlock.",
  }),
  ...builds("Druid", ["Restoration"], healer),
  ...builds("Hunter", ["Beast Mastery", "Marksmanship", "Survival"], {
    ...hunter,
    enchants: [20747],
  }),
  ...builds("Hunter", ["Survival Weave"], { ...hunter, enchants: [12404] }),
  ...builds("Hunter", ["Survival Melee"], {
    ...hunter,
    flask: 274275,
    enchants: [12404],
  }),
  ...builds("Mage", ["Arcane", "Arcane Fire"], {
    ...mage,
    enchants: [20750, 277502],
  }),
  ...builds("Mage", ["Fire", "Frostfire Bolt"], {
    ...mage,
    enchants: [20750, 277500],
  }),
  ...builds("Mage", ["Frost Incin", "Frost Med"], {
    ...mage,
    enchants: [20750, 277501],
  }),
  ...builds("Paladin", ["Holy"], healer),
  ...builds("Paladin", ["Protection"], {
    flask: 13512,
    food: 13935,
    elixirs: [21546, 13454, 250335, 250341, 13445, 250350, 13452],
    enchants: [20750],
    potions: [13455],
    extras: [12460],
  }),
  ...builds("Paladin", ["Retribution", "Retribution Holy Shock"], {
    flask: 13512,
    food: 13933,
    elixirs: [21546, 13452, 250329, 13454, 250341],
    enchants: [18262],
    potions: [250937, 13444],
    extras: [8410, 12460, 12451],
    prep: "Gordok Green Grog binds on pickup. Get it in Dire Maul.",
  }),
  ...builds("Priest", ["Discipline", "Holy"], {
    flask: 13511,
    food: 249870,
    elixirs: [250351, 250328, 250341, 250333],
    enchants: [20747],
    potions: [13444],
    fallback:
      "The WoWSims healer default has no flask. This kit adds Flask of Distilled Wisdom.",
  }),
  ...builds("Priest", ["Shadow"], {
    flask: 13512,
    food: 13935,
    elixirs: [9264, 13454, 250341, 250337, 250335],
    enchants: [20750],
    potions: [13444, 250937],
    extras: [8423],
  }),
  ...builds(
    "Rogue",
    ["Assassination Mutilate", "Combat Venom", "Hemo Seal Fate"],
    {
      ...rogue,
      prep: "Prepare 20 Instant Poison VI for main hand and 20 Deadly Poison IV for off hand. Both bind on pickup.",
    },
  ),
  ...builds(
    "Rogue",
    ["Combat Sinister Strike", "Combat Backstab", "Subtlety Death Mark"],
    {
      ...rogue,
      prep: "Prepare 20 Deadly Poison IV for main hand and 20 Instant Poison VI for off hand. Both bind on pickup.",
    },
  ),
  ...builds("Shaman", ["Elemental"], {
    flask: 13512,
    food: 13935,
    elixirs: [250343, 6373, 13454, 250338, 250341, 250335],
    enchants: [20750],
    potions: [13444, 250937],
    extras: [8423],
  }),
  ...builds("Shaman", ["Enhancement"], {
    flask: 13512,
    food: 250067,
    elixirs: [250341, 250343, 13454, 9264, 13452, 9088, 250329, 6373],
    enchants: [18262],
    potions: [13444],
    extras: [12460, 8410, 12451, 21151],
  }),
  ...builds("Shaman", ["Restoration"], {
    flask: 13511,
    food: 249870,
    elixirs: [250333, 250337, 250341, 250329],
    enchants: [20747],
    potions: [13444],
    fallback:
      "WoWSims provides a Restoration default without a separate P1 BiS build.",
  }),
  ...builds("Warlock", ["Affliction", "Demonology Shadow"], {
    ...warlock,
    prep: "Conjure a Major Spellstone. Get Gordok Green Grog in Dire Maul.",
  }),
  ...builds("Warlock", ["Destruction", "Demonology Fire"], {
    ...warlock,
    prep: "Conjure a Major Firestone. Get Gordok Green Grog in Dire Maul.",
  }),
];
export const reminderChoices = [15, 30, 60];
export type RaidKit = {
  name: string;
  preset: string;
  engineering: boolean;
  items: Prefs["bag"];
  plan?: SavedPlan;
  reminderMinutes?: number;
  keep?: number[];
};
export const defaultBombs = [18641, 10646];
export const bombs = [...defaultBombs, 10507];
export const optionalPots = [5634, 3387];
export const maxKits = 50;
export const presetById = new Map(presets.map((p) => [p.id, p]));

export function kitQuantity(id: number) {
  if (optionalPots.includes(id)) return 5;
  if (id === 10646) return 10;
  if (byId[id].category === "Flasks") return 2;
  // Blasted Lands rewards are unique. Juju turn-ins use whole batches.
  if ([8410, 8411, 8412, 8423, 8424].includes(id)) return 1;
  return Math.ceil(20 / (byId[id].charges || 1));
}
export function kitDefaults(p: Preset, engineering = true): RaidKit {
  const ids = [
    p.flask,
    ...p.elixirs,
    p.food,
    12217,
    ...p.enchants,
    ...(p.mana ? [20520] : []),
    ...(engineering ? defaultBombs : []),
    ...p.potions,
    ...(p.extras || []),
  ];
  return {
    name: p.spec + " " + p.character,
    preset: p.id,
    engineering,
    items: Object.fromEntries(ids.map((id) => [id, kitQuantity(id)])),
  };
}

export function isKitItem(id: number) {
  return !!byId[id] && id !== 5206 && byId[id].category !== "Materials";
}
export function validKits(kits: RaidKit[] | undefined) {
  return (
    kits === undefined ||
    (Array.isArray(kits) &&
      kits.length <= maxKits &&
      kits.every(
        (k) =>
          k &&
          typeof k.name === "string" &&
          k.name.trim().length > 0 &&
          k.name.length <= 60 &&
          presetById.has(k.preset) &&
          typeof k.engineering === "boolean" &&
          k.items &&
          typeof k.items === "object" &&
          !Array.isArray(k.items) &&
          Object.keys(k.items).length > 0 &&
          Object.entries(k.items).every(
            ([id, n]) =>
              String(+id) === id &&
              isKitItem(+id) &&
              // Older kits could manually select Dense Dynamite with Engineering off.
              (k.engineering || +id === 18641 || !bombs.includes(+id)) &&
              Number.isInteger(n) &&
              n >= 1 &&
              n <= 9999,
          ) &&
          (k.keep === undefined || (Array.isArray(k.keep) &&
            k.keep.length <= Object.keys(k.items).length &&
            new Set(k.keep).size === k.keep.length &&
            k.keep.every((id) => Number.isInteger(id) && !!k.items[id]))) &&
          (k.reminderMinutes === undefined || reminderChoices.includes(k.reminderMinutes)) &&
          validPlan(k.plan),
      ) &&
      new Set(kits.map((k) => k.name.trim().toLowerCase())).size ===
        kits.length)
  );
}

// Top up instead of summing, so applying the same kit twice is harmless.
export function applyKit(p: Prefs, kit: RaidKit, replace = false): Prefs {
  const bag = replace ? ({} as Prefs["bag"]) : { ...p.bag };
  const modes = { ...p.modes };
  for (const [id, n] of Object.entries(kit.items)) {
    bag[+id] = Math.max(bag[+id] || 0, n);
  }
  if (replace) for (const id in modes) if (!bag[+id]) delete modes[+id];
  return { ...p, bag, modes };
}
