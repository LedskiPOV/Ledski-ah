"use client";
import { useState, useEffect } from "react";
import {
  Backpack,
  CalendarClock,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { byId, type Prefs, type Snapshot } from "../lib/market";
import { breakdown } from "../lib/basket";
import {
  applyKit,
  bombs,
  defaultBombs,
  kitDefaults,
  kitQuantity,
  maxKits,
  optionalPots,
  presetById,
  presets,
  type Preset,
  type RaidKit,
} from "../lib/kits";
import { ClassIcon, classes, Dialog } from "./character";
import { Drop, Icon, Price } from "./visual";
import { ExportButton } from "./export";
import { kitSections } from "../lib/kit-slots";
import { ProfessionButton } from "./professions";
import { cheapestBuffs } from "../lib/economy";
import { KitPicker } from "./kit-picker";
import { osloWhen, reminderAt } from "../lib/visit-check";
import { Reminder } from "./reminder";
import { PurchasePlan, visitTime } from "./purchase-plan";

const newName = (name: string, used: string[]) => {
  let value = name;
  for (let j = 2; used.includes(value); j++) value = name + " " + j;
  return value;
};

function Editor({
  kit,
  character,
  used,
  snap,
  close,
  commit,
  remove,
}: {
  kit?: RaidKit;
  character: Preset;
  used: string[];
  snap: Snapshot;
  close: () => void;
  commit: (kit: RaidKit, plan: boolean) => void;
  remove: () => void;
}) {
  const fresh = (preset: Preset, engineering = true) => {
    const next = kitDefaults(preset, engineering);
    return { ...next, name: newName(next.name, used) };
  };
  const [draft, set] = useState(() => kit ?? fresh(character));
  const [deleting, ask] = useState(false);
  const preset = presetById.get(draft.preset)!;
  const { items } = cheapestBuffs(draft.items, snap, draft.keep);
  const defaults = kitDefaults(preset, draft.engineering);
  const toggleEngineering = () => {
    const next = { ...draft.items };
    for (const id of draft.engineering ? bombs : defaultBombs) {
      if (draft.engineering) delete next[id];
      else next[id] ??= kitQuantity(id);
    }
    set({ ...draft, engineering: !draft.engineering, items: next });
  };
  const changePreset = (p: Preset, reset = false) => {
    const next = fresh(p, reset || draft.engineering);
    if (kit || draft.name !== newName(defaults.name, used))
      next.name = draft.name;
    if (!reset)
      for (const id of optionalPots)
        if (draft.items[id]) next.items[id] = draft.items[id];
    set({ ...next, reminderMinutes: draft.reminderMinutes });
  };
  const count = Object.keys(draft.items).length;
  const duplicate = used.some(
    (s) => s.toLowerCase() === draft.name.trim().toLowerCase(),
  );
  const valid = count > 0 && !!draft.name.trim() && !duplicate;
  const changed =
    !!kit &&
    (draft.preset !== kit.preset ||
      JSON.stringify(items) !== JSON.stringify(cheapestBuffs(kit.items, snap, kit.keep).items));
  const save = (plan: boolean) =>
    commit(
      {
        ...draft,
        items,
        name: draft.name.trim(),
        plan: changed ? undefined : kit?.plan,
      },
      plan,
    );
  if (deleting)
    return (
      <Dialog title="Delete kit?" close={() => ask(false)}>
        <div className="dialog-body">
          <p>
            Delete {kit?.name} and its purchase plan? Your raid list will stay
            as it is.
          </p>
          <div className="row wide">
            <button className="soft" onClick={() => ask(false)}>
              Cancel
            </button>
            <button className="soft rose" onClick={remove}>
              Delete kit
            </button>
          </div>
        </div>
      </Dialog>
    );
  return (
    <Dialog
      title={kit ? "Edit raid kit" : "New raid kit"}
      close={close}
      styleName="kit-editor"
    >
      <div className="dialog-body">
        <div className="kit-profile">
          <div className="editor-spec">
            <ClassIcon name={preset.character} />
            <Drop
              label="Class"
              value={preset.character}
              set={(v) => changePreset(presets.find((s) => s.character === v)!)}
            >
              {classes.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Drop>
            <Drop
              label="Spec"
              value={preset.id}
              set={(v) => changePreset(presetById.get(v)!)}
            >
              {presets
                .filter((p) => p.character === preset.character)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.spec}
                  </option>
                ))}
            </Drop>
          </div>
          <label className="field">
            Kit name
            <input
              aria-label="Kit name"
              placeholder="Kit name"
              value={draft.name}
              maxLength={60}
              onChange={(e) => set({ ...draft, name: e.target.value })}
            />
          </label>
        </div>
        {duplicate && (
          <small className="warn">A kit already uses that name.</small>
        )}
        <div className="row split kit-source">
          <a
            className="credit"
            href="https://github.com/wowsims/forever/tree/e9a5db42ee9843be35f5ce76a89b5a14b87a5e87/ui/specs"
            target="_blank"
            rel="noreferrer"
          >
            WoWSims Forever · {preset.fallback ? "Spec defaults" : "P1 BiS"}
          </a>
          <button className="row" onClick={() => changePreset(preset, true)}>
            <RotateCcw size={14} /> Reset
          </button>
        </div>
        {preset.fallback && <p className="small">{preset.fallback}</p>}
        <Reminder minutes={draft.reminderMinutes}
          visits={changed ? undefined : kit?.plan?.result.sessions}
          bought={kit?.plan?.bought}
          onChange={(reminderMinutes) => set({ ...draft, reminderMinutes })} />
        <div className="row match-switch">
          <img src="/pepe-coin.webp" width="32" height="32" alt="" />
          <span className="grow">Cheapest identical buffs · Same stats and duration</span>
          {!!draft.keep?.length && <button onClick={() => set({ ...draft, keep: [] })}>Reset picks</button>}
        </div>
        <KitPicker
          snap={snap}
          preset={preset}
          engineering={draft.engineering}
          toggleEngineering={toggleEngineering}
          bag={items}
          change={(next, keep = []) => set({ ...draft, items: next,
            keep: [...new Set([...(draft.keep ?? []), ...keep])].filter((id) => next[id]),
          })}
        />
        {preset.prep && <p className="small">{preset.prep}</p>}
        {kit && (
          <button className="row delete-kit" onClick={() => ask(true)}>
            <Trash2 size={16} /> Delete kit
          </button>
        )}
      </div>
      <div className="dialog-bottom">
        {kit?.plan && changed && (
          <small className="warn">
            Changing the contents clears this kit’s saved purchase plan.
          </small>
        )}
        <div className="row split">
          <span className="small">{count} items · Finished</span>
          <Price n={breakdown(snap.quotes, items).total} />
        </div>
        <div className="row wide">
          <button
            className="soft"
            disabled={!valid}
            onClick={() => save(false)}
          >
            {kit ? "Save changes" : "Save kit"}
          </button>
          <button
            className="primary"
            disabled={!valid}
            onClick={() => save(true)}
          >
            <CalendarClock size={17} /> Save & plan
          </button>
        </div>
      </div>
    </Dialog>
  );
}

function KitPreview({ kit }: { kit: RaidKit }) {
  const ids = kitSections(presetById.get(kit.preset)!, kit.engineering, kit.items)
    .flatMap((section) => section.groups.flatMap((group) => group.ids))
    .filter((id) => kit.items[id]);
  return (
    <span className="kit-preview row" aria-hidden="true">
      {ids.slice(0, 8).map((id) => (
        <span key={id} title={byId[id].name + " × " + kit.items[id]}>
          <Icon i={byId[id]} />
        </span>
      ))}
      {ids.length > 8 && <small>+{ids.length - 8}</small>}
    </span>
  );
}

export function RaidKits({
  character,
  p,
  snap,
  ready,
  save,
  notify,
  resetChecks,
}: {
  character: Preset;
  p: Prefs;
  snap: Snapshot;
  ready: boolean;
  save: (next: Prefs) => void;
  notify: (s: string) => void;
  resetChecks: () => void;
}) {
  const kits = p.kits ?? [];
  const [selection, select] = useState("");
  const [mode, show] = useState<"new" | "edit" | "apply" | "plan" | "">("");
  const close = () => show("");
  useEffect(() => {
    if (!ready) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("plan")) return;
    const target = kits.find(k => k.plan?.created === Number(url.searchParams.get("plan")));
    if (target) {
      select(target.name);
      show("plan");
    }
    url.searchParams.delete("plan");
    window.history.replaceState(window.history.state, "", url);
  }, [ready, kits]);
  const saved =
    kits.find((k) => k.name === selection) ??
    kits.find((k) => k.preset === character.id) ??
    kits[0];
  const matching = saved && cheapestBuffs(saved.items, snap, saved.keep);
  const kit = matching?.swaps.length
    ? { ...saved, items: matching.items }
    : saved;
  const update = (value: RaidKit) =>
    save({ ...p, kits: kits.map((k) => (k === saved ? value : k)) });
  const apply = (replace = false) => {
    save(applyKit(p, kit, replace));
    resetChecks();
    close();
    notify("Raid list updated · " + kit.name);
  };
  const next = kit?.plan?.result.sessions.find((s) =>
    s.lines.some((l) => !kit.plan!.bought.includes(l.id)),
  );
  const alertAt = next && kit.reminderMinutes && reminderAt(next.at, kit.reminderMinutes);
  return (
    <section className="panel inset kit-panel">
      <div className="row split">
        <h2 className="row">
          <Backpack size={22} className="gold" /> Raid kits
        </h2>
        <button
          className={kits.length ? "soft" : "primary"}
          disabled={!ready || kits.length >= maxKits}
          onClick={() => show("new")}
        >
          <Plus size={17} /> New kit
        </button>
      </div>
      {!kit ? (
        <p className="small">
          Start with your {character.spec} {character.character} preset. Buy now
          with Auctionator or plan a few visits.
        </p>
      ) : (
        <>
          <div className="saved-kit row">
            <ClassIcon name={presetById.get(kit.preset)!.character} />
            <Drop value={kit.name} label="Saved raid kits" set={select}>
              {kits.map((k) => (
                <option key={k.name} value={k.name}>
                  {k.name}
                </option>
              ))}
            </Drop>
            <button
              className="kit-edit row"
              onClick={() => show("edit")}
              aria-label="Edit kit"
            >
              <KitPreview kit={kit} />
              <span className="row">
                <Pencil size={15} />
                Edit kit
              </span>
            </button>
            <div className="kit-actions row">
              <button
                className="soft"
                onClick={() =>
                  Object.keys(p.bag).length ? show("apply") : apply()
                }
              >
                Use kit
              </button>
              <ExportButton name={kit.name} snap={snap} bag={kit.items} />
              <button className="primary" onClick={() => show("plan")}>
                <CalendarClock size={17} />{" "}
                {kit.plan ? "View plan" : "Plan buys"}
              </button>
            </div>
          </div>
          <div className="small kit-detail">
            <span>
              {Object.keys(kit.items).length} items ·{" "}
              {kit.engineering ? "Engineering" : "No Engineering"}
            </span>
            {kit.plan && (
              <button onClick={() => show("plan")}>
                {next
                  ? next.until <= Date.now()
                    ? "Missed visit · Replan remaining"
                    : "Next visit · " + visitTime(next.at, next.until)
                  : "Shopping complete"}
                {!!alertAt && alertAt >= Date.now() && (
                  <small>Reminder · {osloWhen(alertAt)} Oslo</small>
                )}
              </button>
            )}
          </div>
        </>
      )}
      {kit && matching?.swaps.map(({ from, to, saving }) => (
        <small key={from} className="kit-substitution">
          Same buff for new purchases · {byId[to].name} instead of {byId[from].name}
          {saving != null && <> · Save <Price n={saving} /></>}
        </small>
      ))}
      <ProfessionButton />
      {(mode === "new" || mode === "edit") && (
        <Editor
          kit={mode === "edit" ? saved : undefined}
          character={character}
          snap={snap}
          close={close}
          used={kits
            .filter((k) => mode === "new" || k !== saved)
            .map((k) => k.name)}
          remove={() => {
            save({ ...p, kits: kits.filter((k) => k !== saved) });
            select("");
            close();
          }}
          commit={(value, plan) => {
            if (mode === "edit") update(value);
            else save({ ...p, kits: [...kits, value] });
            select(value.name);
            show(plan ? "plan" : "");
            if (!plan) notify("Saved " + value.name);
          }}
        />
      )}
      {mode === "apply" && kit && (
        <Dialog title="Use kit on your raid list" close={close}>
          <div className="dialog-body">
            <p>
              Top up to the quantities in {kit.name} and keep other supplies, or
              replace your entire raid list with this kit.
            </p>
            <div className="row wide">
              <button className="soft" onClick={() => apply(true)}>
                Replace list
              </button>
              <button className="primary" onClick={() => apply()}>
                Top up list
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {mode === "plan" && kit && (
        <PurchasePlan
          kit={kit}
          snap={snap}
          close={close}
          save={(plan, reminderMinutes) => update({ ...saved, plan, reminderMinutes })}
          setReminder={(reminderMinutes) => update({ ...saved, reminderMinutes })}
        />
      )}
    </section>
  );
}
