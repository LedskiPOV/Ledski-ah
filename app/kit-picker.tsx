"use client";
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, CircleAlert, Plus, Search, X } from "lucide-react";
import { premium } from "../lib/economy";
import { EconomyTip, OptionPrice, PriceCheck } from "./economy";
import { byId, type Prefs, type Snapshot } from "../lib/market";
import { kitQuantity, optionalPots, type Preset } from "../lib/kits";
import {
  changeKitPick,
  kitSections,
  type KitGroup,
  type KitSection,
} from "../lib/kit-slots";
import { kitCoverage, type Overlap } from "../lib/kit-coverage";
import { Icon } from "./visual";
import { Quantity } from "./quantity";

type Bag = Prefs["bag"];
type Target =
  | { group: KitGroup; id?: number; anchor: HTMLButtonElement }
  | { section: KitSection };

function PickDetails({
  id,
  n,
  hint,
}: {
  id: number;
  n?: number;
  hint?: Overlap;
}) {
  const item = byId[id];
  return (
    <>
      <span className={"pick-art" + (hint?.full ? " redundant" : "")}>
        <Icon i={item} />
        {hint && <CircleAlert size={16} aria-hidden="true" />}
      </span>
      <span className="grow">
        <strong>{item.name}</strong>
        <small>
          {n && item.charges
            ? n + " bottles · " + n * item.charges + " charges"
            : item.effect}
          {item.quest && !n && " · Quest turn-in"}
        </small>
        {hint?.lines.map((line) => (
          <small key={line} className="overlap-line">
            {line}
          </small>
        ))}
      </span>
    </>
  );
}

// A slot swaps one pick. The section's Add button lets you pack several at
// once, including alternatives in the same stat group for different fights.
function Choices({
  snap,
  preset,
  target,
  bag,
  close,
  change,
}: {
  snap: Snapshot;
  preset: Preset;
  target: Target;
  bag: Bag;
  close: () => void;
  change: (next: Bag, keep?: number[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, search] = useState("");
  const [picks, setPicks] = useState(bag);
  const [warning, warn] = useState<ReturnType<typeof premium>>();
  const [keep, pin] = useState<number[]>([]);
  const slot = "group" in target ? target : undefined;
  // Put backup flasks after the elixirs in the multi-picker. The main
  // Flask dropdown still replaces just the flask the user tapped.
  const groups =
    "section" in target
      ? [...target.section.groups].sort(
          (a, b) => Number(a.label === "Flask") - Number(b.label === "Flask"),
        )
      : [target.group];
  const title = "section" in target ? target.section.title : target.group.label;
  // Preview a swap without the item it replaces. The multi-picker instead
  // compares against every pending selection, even ones hidden by the search.
  const current = kitCoverage(picks, preset);
  const preview = slot?.id ? kitCoverage(picks, preset, slot.id) : current;
  const needle = query.trim().toLowerCase();
  const matches = groups
    .map(({ label, ids }) => ({
      label,
      options: ids
        .filter((id) => {
          const i = byId[id];
          return [label, i.name, i.effect, i.id]
            .join(" ")
            .toLowerCase()
            .includes(needle);
        })
        .map((id) => ({
          id,
          hint: (picks[id] ? current : preview).hint(id),
        }))
        .sort((a, b) => Number(!!a.hint?.full) - Number(!!b.hint?.full)),
    }))
    .filter((g) => g.options.length);
  const count = groups.flatMap((g) => g.ids).filter((id) => picks[id]).length;

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    // Keep the dropdown in the top layer, clear of the editor's scroll clip.
    const position = () => {
      if (!slot) return;
      const rect = slot.anchor.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom;
      const above = rect.top > below && below < 420;
      el.style.setProperty(
        "--x",
        Math.max(
          10,
          Math.min(rect.left, window.innerWidth - el.offsetWidth - 10),
        ) + "px",
      );
      el.style.setProperty("--top", above ? "auto" : rect.bottom + 4 + "px");
      el.style.setProperty(
        "--bottom",
        above ? window.innerHeight - rect.top + 4 + "px" : "auto",
      );
      el.style.setProperty(
        "--space",
        Math.max(160, (above ? rect.top : below) - 16) + "px",
      );
    };
    position();
    if (slot)
      el.querySelector<HTMLElement>(
        '.consume-option[aria-pressed="true"]:enabled',
      )?.focus();
    window.addEventListener("resize", position);
    return () => {
      window.removeEventListener("resize", position);
      el.close();
    };
  }, [slot]);

  const quantity = (id: number) => slot
    ? changeKitPick(bag, slot.id, id)[id] ?? kitQuantity(id)
    : bag[id] || kitQuantity(id);
  const choose = (id?: number, confirmed = false) => {
    if (id && !confirmed && !picks[id]) {
      const diff = premium(snap, id, quantity(id));
      if (diff) return warn(diff);
    }
    const override = confirmed && id ? [id] : [];
    if (slot && id === slot.id) return close();
    if (slot) {
      change(changeKitPick(bag, slot.id, id), override);
      close();
    } else if (id) {
      pin([...keep.filter((v) => v !== id), ...override]);
      setPicks(
        picks[id]
          ? changeKitPick(picks, id, undefined)
          : { ...picks, [id]: bag[id] || kitQuantity(id) },
      );
    }
  };

  return (
    <dialog
      ref={dialog}
      className={
        "panel raid-dialog consume-options" + (slot ? " slot-options" : "")
      }
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={(e) => {
        if (warning) return;
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        const rows = Array.from(
          e.currentTarget.querySelectorAll<HTMLButtonElement>(
            ".consume-option:enabled",
          ),
        );
        if (!rows.length) return;
        e.preventDefault();
        const index = rows.indexOf(e.target as HTMLButtonElement);
        const step = e.key === "ArrowDown" ? 1 : -1;
        rows[
          index === -1 ? 0 : (index + step + rows.length) % rows.length
        ].focus();
      }}
    >
      {warning && (
        <PriceCheck difference={warning} close={() => warn(undefined)} choose={(id) => {
          warn(undefined);
          if (!slot && id === warning.to && picks[id]) return;
          choose(id, id === warning.from);
        }} />
      )}
      <div className="dialog-top row split">
        <h2>{title}</h2>
        <button className="bare" aria-label="Close picker" onClick={close}>
          <X size={19} />
        </button>
      </div>
      {!slot && (
        <label className="search consume-search">
          <Search size={17} />
          <input
            type="search"
            placeholder="Search by item or effect"
            aria-label="Search by item or effect"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      )}
      <div className="dialog-body" key={needle}>
        {slot?.id && (
          <button className="consume-option row" onClick={() => choose()}>
            <X size={16} /> None
          </button>
        )}
        {!matches.length && (
          <p className="small">No items match your search.</p>
        )}
        {!slot && !needle && groups.some((g) => g.label === "Flask") && (
          <p className="small pack-note">
            Dimmed items add no extra bonus to the current setup. You can still
            pack them for other fights.
          </p>
        )}
        {matches.map((g) => (
          <div key={g.label}>
            {!slot && <h3>{g.label === "Flask" ? "Flasks" : g.label}</h3>}
            {g.options.map(({ id, hint }) => {
              const selected = !!picks[id];
              return (
                <button
                  key={id}
                  className="consume-option identity"
                  aria-pressed={selected}
                  disabled={!!slot && selected && id !== slot.id}
                  onClick={() => choose(id)}
                >
                  <PickDetails id={id} hint={hint} />
                  <OptionPrice snap={snap} id={id} n={quantity(id)} />
                  {selected ? (
                    <Check size={18} className="gold" />
                  ) : (
                    !slot && <Plus size={17} className="muted" />
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {!slot && (
        <div className="dialog-bottom row split">
          <span className="small" aria-live="polite">
            {count} selected
          </span>
          <button
            className="primary"
            onClick={() => {
              change(picks, keep);
              close();
            }}
          >
            <Check size={16} /> Done
          </button>
        </div>
      )}
    </dialog>
  );
}

export function KitPicker({
  snap,
  preset,
  engineering,
  toggleEngineering,
  bag,
  change,
}: {
  snap: Snapshot;
  preset: Preset;
  engineering: boolean;
  toggleEngineering: () => void;
  bag: Bag;
  change: (next: Bag, keep?: number[]) => void;
}) {
  const [target, open] = useState<Target>();
  const sections = kitSections(preset, engineering, bag);
  const coverage = kitCoverage(bag, preset);
  const row = (group: KitGroup, id?: number) => {
    const covered = !id ? coverage.empty(group) : undefined;
    if (!id && !group.pinned && !covered) return null;
    const hint = id ? coverage.hint(id) : undefined;
    const item = id && byId[id];
    const single = group.ids.length === 1;
    const name = item
      ? item.name
      : single
        ? byId[group.ids[0]].name
        : group.label;
    return (
      <Fragment key={id || group.label}>
      <div className="consume-row row">
        <button
          className={"consume-slot identity grow" + (!id ? " vacant" : "")}
          aria-label={(id ? "Change " + group.label + ", " : "Choose ") + name}
          aria-haspopup="dialog"
          aria-description={covered?.text || hint?.lines.join(". ")}
          title={
            item
              ? group.label +
                " · " +
                item.effect +
                (item.quest ? " · Quest turn-in" : "") +
                (hint ? "\n" + hint.lines.join("\n") : "")
              : covered?.text || name
          }
          onClick={(e) => open({ group, id, anchor: e.currentTarget })}
        >
          {id ? (
            <PickDetails id={id} n={bag[id]} hint={hint} />
          ) : (
            <>
              <span className="empty-icon">
                {covered?.full ? (
                  <Check size={17} className="mint" />
                ) : (
                  <Plus size={17} />
                )}
              </span>
              <span className="grow">
                {covered ? (
                  <span className="covered-stat">{covered.text}</span>
                ) : (
                  name
                )}
              </span>
            </>
          )}
          <ChevronDown size={15} className="muted" />
        </button>
        {id && (
          <>
            <Quantity
              n={bag[id]}
              label={byId[id].name}
              change={(n) => change({ ...bag, [id]: n })}
            />
            <button
              className="bare clear-pick"
              aria-label={"Remove " + name}
              onClick={() => change(changeKitPick(bag, id, undefined))}
            >
              <X size={16} />
            </button>
          </>
        )}
      </div>
      {id && !hint?.full && (
        <EconomyTip id={id} bag={bag} snap={snap} swap={(to, n) => {
          if (bag[to]) return;
          change({ ...changeKitPick(bag, id, to), [to]: n });
        }} />
      )}
      </Fragment>
    );
  };
  return (
    <div className="consume-grid">
      {sections.map((section) => (
        <section
          key={section.title}
          aria-label={section.title}
          className="consume-section"
        >
          <div className="row split consume-heading">
            <h3>{section.title}</h3>
            <button
              className="row"
              onClick={() => open({ section })}
              aria-haspopup="dialog"
            >
              <Plus size={16} />
              {section.add}
            </button>
          </div>
          {section.title === "Explosives" && (
            <label className="row engineering">
              <input
                type="checkbox"
                checked={engineering}
                onChange={toggleEngineering}
              />
              <strong>Engineering</strong>
              <small>Dynamite & sappers</small>
            </label>
          )}
          {section.groups.map((group) => {
            const selected = group.ids.filter((id) => bag[id]);
            if (!selected.length) return row(group);
            return selected.map((id) => row(group, id));
          })}
          {section.title === "Potions" &&
            optionalPots.some((id) => !bag[id]) && (
              <div className="quick-pots row">
                {optionalPots
                  .filter((id) => !bag[id])
                  .map((id) => (
                    <button
                      key={id}
                      className="row"
                      onClick={() => change(changeKitPick(bag, undefined, id))}
                    >
                      <Icon i={byId[id]} />
                      <span>{byId[id].name}</span>
                      <Plus size={13} />
                      {kitQuantity(id)}
                    </button>
                  ))}
              </div>
            )}
        </section>
      ))}
      {target && (
        <Choices
          snap={snap}
          preset={preset}
          target={target}
          bag={bag}
          change={change}
          close={() => open(undefined)}
        />
      )}
    </div>
  );
}
