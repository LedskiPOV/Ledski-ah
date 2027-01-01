import { byId, items } from "./market";

// Each entry stores learned output item IDs. An empty list still records
// the profession. The recipe list is scoped to the raid catalog.
export type Professions = Record<string, number[]>;

// Include raid subcrafts, not generic leveling chains (e.g. Light Leather).
const parts = new Set([
  13423,
  6371,
  6370,
  9061,
  249431, // oils, fuel and dye
  10505,
  10560,
  15994,
  15992,
  260815,
  260813,
  10561,
  260808, // explosives
  11371,
  12359,
  3860,
  249726,
  6037, // bars for raid explosives
]);
const recipes = items.filter(
  (it) =>
    it.craft &&
    (it.category === "Materials"
      ? parts.has(it.id)
      : ![4852, 260805].includes(it.id)),
);
export const recipeBook = new Map(
  [...new Set(recipes.map((it) => it.craft!))]
    .sort()
    .map((name) => [name, recipes.filter((it) => it.craft === name)] as const),
);

export function validProfessions(value: Professions | undefined) {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(([name, ids]) => {
    const options = recipeBook.get(name);
    return (
      options &&
      Array.isArray(ids) &&
      ids.length <= options.length &&
      new Set(ids).size === ids.length &&
      ids.every((id) => options.some((recipe) => recipe.id === id))
    );
  });
}

export function learned(professions: Professions, id: number) {
  const name = byId[id]?.craft;
  return !!name && !!professions[name]?.includes(id);
}
