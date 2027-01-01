import { breakdown } from "./basket";
import type { Prefs, Snapshot } from "./market";

// Auctionator 361, Source/Search/Advanced.lua and Source/Shopping/ImportExport.lua.
// Exact name, no filters, default tier marker and quantity in field 14.
export function auctionatorList(
  name: string,
  quotes: Snapshot["quotes"],
  bag: Prefs["bag"],
  modes?: Prefs["modes"],
  bought: number[] = [],
) {
  // Mode 0 buys finished items but still expands bound quest turn-ins.
  const routes =
    modes ?? Object.fromEntries(Object.keys(bag).map((id) => [id, 0]));
  const { lines } = breakdown(quotes, bag, routes);
  const entries = lines.filter(
    ({ it, vendor }) => !vendor && !bought.includes(it.id),
  );
  const title = name.replace(/[\^\r\n|]+/g, " ").trim() || "Ledski AH";
  const searches = entries.map(
    ({ it, n }) => '"' + it.name + '"' + ";".repeat(11) + "#;;" + n,
  );
  return {
    entries,
    text: searches.length ? [title, ...searches].join("^") : "",
  };
}
