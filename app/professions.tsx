"use client";
import { createContext, useContext, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Hammer,
  Plus,
  Search,
  TriangleAlert,
} from "lucide-react";
import { byId } from "../lib/market";
import { learned, recipeBook, type Professions } from "../lib/professions";
import { Dialog } from "./character";
import { Icon } from "./visual";

export const Recipes = createContext<{
  book: Professions;
  ready: boolean;
  save: (next: Professions) => void;
} | null>(null);

export function useRecipes() {
  return useContext(Recipes)!;
}

export function ProfessionButton({ compact = false }: { compact?: boolean }) {
  const { book, ready, save } = useRecipes();
  const [open, show] = useState(false);
  const names = Object.keys(book);
  const count = Object.values(book).flat().length;
  return (
    <>
      <button
        className={compact ? "recipe-link" : "profession-entry row"}
        disabled={!ready}
        onClick={() => show(true)}
        aria-haspopup="dialog"
      >
        {compact ? (
          "Edit professions"
        ) : (
          <>
            <Hammer size={19} className="gold" />
            <span className="grow">
              <strong>Professions</strong>
              <small>
                {names.length
                  ? names.join(", ") + " · " + count + " learned"
                  : "Add professions and mark learned recipes"}
              </small>
            </span>
            <ChevronRight size={18} className="muted" />
          </>
        )}
      </button>
      {open && (
        <RecipeEditor initial={book} close={() => show(false)} save={save} />
      )}
    </>
  );
}

function RecipeEditor({
  initial,
  close,
  save,
}: {
  initial: Professions;
  close: () => void;
  save: (next: Professions) => void;
}) {
  const [draft, set] = useState(initial);
  const [name, select] = useState("");
  const [query, search] = useState("");
  const selected = draft[name] ?? [];
  const recipes = recipeBook.get(name) ?? [];
  const visible = recipes.filter((i) =>
    [i.name, i.category, i.effect]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const all =
    visible.length > 0 && visible.every((i) => selected.includes(i.id));
  const update = (ids: number[]) => set({ ...draft, [name]: ids });
  const back = () => {
    select("");
    search("");
  };
  return (
    <Dialog
      title={name || "Professions"}
      close={close}
      styleName="recipe-editor"
    >
      {name && (
        <div className="recipe-head">
          <div className="row split">
            <button className="row recipe-link" onClick={back}>
              <ChevronLeft size={16} /> Professions
            </button>
            <small>
              {selected.length} of {recipes.length} learned
            </small>
          </div>
          <label className="search">
            <Search size={16} />
            <input
              type="search"
              aria-label="Search recipes"
              placeholder="Search recipes or effects"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="row split">
            <span className="small">Check recipes you know</span>
            <button
              className="recipe-link"
              disabled={!visible.length}
              onClick={() =>
                update(
                  all
                    ? selected.filter((id) => !visible.some((i) => i.id === id))
                    : [...new Set([...selected, ...visible.map((i) => i.id)])],
                )
              }
            >
              {all ? "Uncheck" : "Check"} {query ? "shown" : "all"}
            </button>
          </div>
        </div>
      )}
      <div className="dialog-body" key={name + query}>
        {!name ? (
          <>
            <p className="small">
              Save recipes for all your kits on this auction house. Crafting
              stays off until you choose it.
            </p>
            {Array.from(recipeBook, ([job, options]) => (
              <button
                className="row recipe-row"
                key={job}
                onClick={() => {
                  if (!draft[job]) set({ ...draft, [job]: [] });
                  select(job);
                }}
              >
                <Icon i={options[0]} />
                <strong className="grow">{job}</strong>
                {draft[job] ? (
                  <>
                    <small className="mint">{draft[job].length} learned</small>
                    <ChevronRight size={16} />
                  </>
                ) : (
                  <span className="row gold">
                    <Plus size={15} /> Add
                  </span>
                )}
              </button>
            ))}
          </>
        ) : (
          <>
            {!visible.length && (
              <p className="small">No matching raid recipes.</p>
            )}
            {Array.from(new Set(visible.map((i) => i.category)), (group) => (
              <section key={group}>
                <h3>{group === "Materials" ? "Raid components" : group}</h3>
                {visible
                  .filter((i) => i.category === group)
                  .map((i) => (
                    <label className="row recipe-row" key={i.id}>
                      <Icon i={i} />
                      <span className="grow">{i.name}</span>
                      <input
                        type="checkbox"
                        checked={selected.includes(i.id)}
                        onChange={(e) =>
                          update(
                            e.target.checked
                              ? [...selected, i.id]
                              : selected.filter((id) => id !== i.id),
                          )
                        }
                      />
                    </label>
                  ))}
              </section>
            ))}
          </>
        )}
      </div>
      <div className="dialog-bottom">
        {name && (
          <button
            className="recipe-link rose"
            onClick={() => {
              const next = { ...draft };
              delete next[name];
              set(next);
              back();
            }}
          >
            Remove {name}
          </button>
        )}
        <div className="row wide">
          <button className="soft" onClick={close}>
            Cancel
          </button>
          <button
            className="primary"
            onClick={() => {
              save(draft);
              close();
            }}
          >
            Save professions
          </button>
        </div>
      </div>
    </Dialog>
  );
}

export function CraftWarning({
  ids,
  automatic = false,
  frozen = false,
}: {
  ids: number[];
  automatic?: boolean;
  frozen?: boolean;
}) {
  const { book } = useRecipes();
  const crafts = ids.filter((id) => byId[id].craft);
  const missing = crafts.filter((id) => !learned(book, id));
  if (!crafts.length && !automatic) return null;
  return (
    <div className="craft-warning" role="alert">
      <TriangleAlert size={18} />
      <div>
        <strong>
          {crafts.length ? "Crafting required" : "No items will be crafted"}
        </strong>
        {crafts.length > 0 ? (
          <>
            <div>
              You’re buying materials. You’ll need{" "}
              {[...new Set(crafts.map((id) => byId[id].craft))].join(", ")} to
              finish these items.
            </div>
            {!!missing.length && (
              <div>
                You haven’t marked{" "}
                {missing.map((id) => byId[id].name).join(", ")} as learned.
                Check your recipes or arrange a crafter before buying.
              </div>
            )}
            <details>
              <summary>
                View {crafts.length}{" "}
                {crafts.length === 1 ? "recipe" : "recipes"}
              </summary>
              {crafts.map((id) => (
                <div key={id}>
                  {byId[id].name} · {byId[id].craft}
                </div>
              ))}
            </details>
          </>
        ) : (
          <div>
            Only learned recipes that save gold are used. Other items are bought
            finished.
          </div>
        )}
        {!frozen && <ProfessionButton compact />}
      </div>
    </div>
  );
}
