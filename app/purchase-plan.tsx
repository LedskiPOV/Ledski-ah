"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, Plus, Settings2, Trash2 } from "lucide-react";
import {
  byId,
  days,
  D,
  H,
  hour,
  time,
  type History,
  type Snapshot,
} from "../lib/market";
import { timing, type Slot } from "../lib/timing";
import { supplies, purchases } from "../lib/kit-shopping";
import type { RaidKit } from "../lib/kits";
import {
  planSessions,
  osloDeadline,
  type PlanConfig,
  type WindowConfig,
  type SavedPlan,
} from "../lib/session-plan";
import { Reminder } from "./reminder";
import { moveVisit, visitCheck, osloWhen } from "../lib/visit-check";
import { CraftWarning, useRecipes } from "./professions";
import { Dialog } from "./character";
import { ExportButton } from "./export";
import { Drop, Icon, Price } from "./visual";

const date = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Oslo",
  weekday: "short",
  day: "numeric",
  month: "short",
});
const isoDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Oslo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const deadline = (t: number) => isoDay.format(t) + "T" + time(t);
export const visitTime = (a: number, b: number) =>
  date.format(a) + " · " + time(a) + "–" + time(b);
const startConfig = (now: number): PlanConfig => ({
  windows: [{ days: [0, 1, 2, 3, 4, 5, 6], from: 18, to: 23 }],
  deadline: deadline(now + 7 * D),
  visits: 2,
  minSaving: 5,
});

function Times({
  config,
  set,
  now,
}: {
  config: PlanConfig;
  set: (c: PlanConfig) => void;
  now: number;
}) {
  const change = (patch: Partial<PlanConfig>) => set({ ...config, ...patch });
  const windows = config.windows;
  const edit = (index: number, patch: Partial<WindowConfig>) =>
    change({
      windows: windows.map((w, i) => (i === index ? { ...w, ...patch } : w)),
    });
  return (
    <>
      <div className="plan-fields">
        <label className="field">
          Finish shopping by
          <input
            type="datetime-local"
            min={deadline(now)}
            max={deadline(now + 14 * D)}
            value={config.deadline}
            onChange={(e) => change({ deadline: e.target.value })}
          />
        </label>
        <div className="field">
          Max visits
          <Drop
            label="Maximum visits"
            value={config.visits}
            set={(v) => change({ visits: +v })}
          >
            <option value={1}>1 visit</option>
            <option value={2}>2 visits</option>
            <option value={3}>3 visits</option>
          </Drop>
        </div>
      </div>
      <div className="row split window-intro">
        <h3>When can you log in?</h3>
        <small>Oslo time</small>
      </div>
      {windows.map((w, i) => (
        <div className="availability" key={i}>
          <div className="weekdays">
            {days.map((day, j) => (
              <button
                key={day}
                aria-label={day + ", window " + (i + 1)}
                aria-pressed={w.days.includes(j)}
                onClick={() =>
                  edit(i, {
                    days: w.days.includes(j)
                      ? w.days.filter((d) => d !== j)
                      : [...w.days, j],
                  })
                }
              >
                {day.slice(0, 3)}
              </button>
            ))}
          </div>
          <div className="row">
            <Drop
              label={"Available from " + (i + 1)}
              value={w.from}
              set={(v) => edit(i, { from: +v, to: Math.max(w.to, +v + 1) })}
            >
              {Array.from({ length: 24 }, (_, j) => (
                <option key={j} value={j}>
                  {hour(j)}
                </option>
              ))}
            </Drop>
            <span className="small">to</span>
            <Drop
              label={"Available until " + (i + 1)}
              value={w.to}
              set={(v) => edit(i, { to: +v })}
            >
              {Array.from(
                { length: 24 - w.from },
                (_, j) => j + w.from + 1,
              ).map((h) => (
                <option key={h} value={h}>
                  {hour(h)}
                </option>
              ))}
            </Drop>
            {windows.length > 1 && (
              <button
                aria-label={"Remove window " + (i + 1)}
                className="bare"
                onClick={() =>
                  change({ windows: windows.filter((_, j) => i !== j) })
                }
              >
                <Trash2 size={17} />
              </button>
            )}
          </div>
        </div>
      ))}
      {windows.length < 7 && (
        <button
          className="add-window row"
          onClick={() =>
            change({
              windows: [...windows, { days: [5, 6], from: 10, to: 14 }],
            })
          }
        >
          <Plus size={16} /> Add time window
        </button>
      )}
      {config.visits > 1 && (
        <div className="row split small minimum">
          <span>Extra visit only if it saves at least</span>
          <Drop
            label="Minimum savings per extra visit"
            value={config.minSaving}
            set={(v) => change({ minSaving: +v })}
          >
            {[0, 1, 2, 5, 10, 20, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}g
              </option>
            ))}
          </Drop>
        </div>
      )}
    </>
  );
}

type PlanProps = {
  kit: RaidKit;
  snap: Snapshot;
  close: () => void;
  save: (p: SavedPlan, minutes: number | undefined) => void;
  setReminder: (minutes?: number) => void;
};

export function PurchasePlan({ kit, snap, save, close, setReminder }: PlanProps) {
  const [minutes, setMinutes] = useState(kit.reminderMinutes);
  const [editMode, edit] = useState(!kit.plan);
  const editing = editMode || !kit.plan;
  const [restart, reset] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [config, set] = useState(() => kit.plan?.config ?? startConfig(now));
  const [history, fill] = useState<Record<number, Slot[]>>({});
  const saved = kit.plan;
  const bought = restart ? [] : (saved?.bought ?? []);
  const stale = now - snap.at > 2 * H;
  const { book } = useRecipes();
  const [best, chooseBest] = useState(saved?.source.best ?? false);
  const choices = useMemo(
    () => [
      supplies(snap.quotes, kit.items, false),
      supplies(snap.quotes, kit.items, true, book),
    ],
    [snap, kit.items, book],
  );
  const locked = !editing || bought.length > 0;
  const source = (locked && saved?.source) || choices[Number(best)].source;
  const vendors = Object.entries(source.needs).filter(
    ([id]) => byId[+id].vendor,
  );
  const rows = purchases(snap.quotes, source);
  const wanted = rows.filter(({ it }) => !bought.includes(it.id));
  const signature = wanted.map((r) => r.it.id).join(",");
  const thin = wanted.filter((r) => r.short);
  const professions = [
    ...new Set(source.steps.map(([id]) => byId[id].craft).filter(Boolean)),
  ];
  const needCraft = professions.length > 0;
  useEffect(() => {
    const update = () => setNow(Date.now());
    document.addEventListener("visibilitychange", update);
    const id = setInterval(update, 60000);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  useEffect(() => {
    if (!editing || stale) return;
    const abort = new AbortController();
    const ids = signature.split(",").filter(Boolean).map(Number);
    fill({});
    const budget = window.setTimeout(() => {
      abort.abort();
      fill((old) =>
        Object.fromEntries(
          signature.split(",").map((id) => [id, old[+id] ?? []]),
        ),
      );
    }, 20000);
    const fetchNext = async () => {
      while (ids.length && !abort.signal.aborted) {
        const id = ids.shift()!;
        let slots: Slot[] = [];
        try {
          const res = await fetch(
            "/api/history?market=" + snap.key + "&id=" + id,
            { cache: "no-store", signal: abort.signal },
          );
          if (res.ok) {
            const h: History = await res.json();
            if (h.at === snap.at) slots = timing(h.points);
          }
        } catch {
          /* Missing history stays at current ask. */
        }
        if (!abort.signal.aborted) fill((old) => ({ ...old, [id]: slots }));
      }
    };
    void Promise.all([fetchNext(), fetchNext(), fetchNext()]).finally(() =>
      clearTimeout(budget),
    );
    return () => {
      clearTimeout(budget);
      abort.abort();
    };
  }, [editing, signature, snap.at, snap.key, stale]);
  const loaded = wanted.filter(({ it }) => history[it.id]).length;
  const loading = editing && !stale && loaded !== wanted.length;
  const end = osloDeadline(config.deadline);
  const invalid = !Number.isFinite(end) || end <= now || end > now + 14 * D;
  const result = editing
    ? planSessions(
        config,
        now,
        loading || invalid
          ? []
          : wanted.map(({ it, n, price }) => ({
              id: it.id,
              n,
              ask: stale ? null : (price ?? null),
              slots: stale ? [] : (history[it.id] ?? []),
            })),
      )
    : saved!.result;
  const visits = result.sessions;
  const completed = bought.length === rows.length;
  const begin = (again: boolean) => {
    setNow(Date.now());
    reset(again);
    setMinutes(kit.reminderMinutes);
    if (again) chooseBest(false);
    if (again || osloDeadline(config.deadline) <= Date.now())
      set({ ...config, deadline: startConfig(Date.now()).deadline });
    edit(true);
  };
  const first = visits.findIndex((s) =>
    s.lines.some((l) => !bought.includes(l.id)),
  );
  return (
    <Dialog title="Purchase plan" close={close} styleName="plan-dialog">
      <div className="dialog-body" key={String(editing)}>
        <div className="row split">
          <strong>{kit.name}</strong>
          {!editing && !completed && (
            <button
              className="row small edit-plan"
              onClick={() => begin(false)}
            >
              <Settings2 size={16} /> Edit times
            </button>
          )}
        </div>
        {editing ? (
          <>
            {!locked && (
              <div className="segment sourcing">
                {["Finished items", "Craft if cheaper"].map((label, idx) => (
                  <button
                    key={label}
                    className={best === !!idx ? "on" : ""}
                    aria-pressed={best === !!idx}
                    onClick={() => chooseBest(!!idx)}
                  >
                    {label}
                    <Price n={stale ? null : choices[idx].total} />
                  </button>
                ))}
              </div>
            )}
            <p className="small">
              {locked
                ? "Keeping your remaining purchases."
                : best
                  ? "Only craft learned recipes when they save gold."
                  : "Buy finished items and any quest materials."}{" "}
              One visit per day at most.
            </p>
            <CraftWarning ids={source.steps.map(([id]) => id)} automatic={best && !locked} frozen={locked} />
            <Times config={config} set={set} now={now} />
          </>
        ) : (
          <p className="small">
            {bought.length} of {rows.length} bought · Oslo time · Saved{" "}
            {date.format(saved!.created)}
          </p>
        )}
        {!editing && <CraftWarning ids={source.steps.map(([id]) => id)} frozen />}
        {!completed && (
          <Reminder minutes={editing ? minutes : kit.reminderMinutes}
            onChange={editing ? setMinutes : setReminder}
            visits={loading ? undefined : visits}
            bought={bought} now={now} />
        )}
        {thin.length > 0 && (
          <p className="small warn">
            Low stock near the listed price for{" "}
            {thin.map((r) => r.it.name).join(", ")}. The full quantity may cost
            more.
          </p>
        )}
        {!!source.steps.length && (
          <details className="prep">
            <summary>
              {needCraft ? "Crafts, vendors & turn-ins" : "Quest turn-ins"} (
              {source.steps.length + vendors.length})
            </summary>
            {vendors.map(([id, n]) => (
              <div className="row split" key={id}>
                <span>
                  {n} × {byId[+id].name} · vendor
                </span>
                <Price n={n * byId[+id].vendor!} />
              </div>
            ))}
            {source.steps.map(([id, n]) => {
              const it = byId[id],
                amount = Math.ceil(n / (it.yieldCount || 1));
              return (
                <div key={id}>
                  {amount} × {it.name} · {it.quest ? "turn-in" : it.craft}
                  {(it.yieldCount || 1) > 1 &&
                    " · " + amount * it.yieldCount! + " produced"}
                </div>
              );
            })}
          </details>
        )}
        {invalid && editing ? (
          <p className="warn small">
            Choose an available deadline within the next 14 days.
          </p>
        ) : !wanted.length && editing ? (
          <p className="small">No auction purchases left.</p>
        ) : loading ? (
          <p role="status" className="small">
            Checking price history · {loaded} of {wanted.length}
          </p>
        ) : !visits.length ? (
          <p className="small warn">
            No available hours before your deadline. Select another day or
            extend your time window.
          </p>
        ) : (
          <>
            {!completed && (
              <div className="estimate">
                <div className="row split">
                  <strong>
                    {visits.length === 1
                      ? "One visit"
                      : visits.length + " visits"}{" "}
                    · AH estimate
                  </strong>
                  <Price n={result.total} />
                </div>
                {result.missing ? (
                  <p>
                    Prices are missing or stale. Everything is grouped into one
                    visit without a savings estimate.
                  </p>
                ) : visits.some(v => v.moved) ? (
                  <p>Moved visits use prices from the scan when you moved them. Check again before buying.</p>
                ) : visits.length > 1 ? (
                  <p>
                    One visit would cost <Price n={result.single} />. Splitting
                    saves about <Price n={result.savings} />.
                  </p>
                ) : (
                  <p>
                    {config.visits === 1
                      ? "All purchases fit in one trip."
                      : "No extra trip meets your savings target."}
                  </p>
                )}
                {!editing && first >= 0 && visits[first].until <= now && (
                  <button className="soft wide" onClick={() => begin(false)}>
                    Missed a visit? Replan remaining
                  </button>
                )}
              </div>
            )}
            {visits.map((s, i) => {
              const spike = !editing && saved && visitCheck(saved, s, snap, now);
              const remaining = s.lines.filter((l) => !bought.includes(l.id));
              return (
                <div className="visit" key={s.at}>
                  <div className="row split">
                    <h3>{visitTime(s.at, s.until)}</h3>
                    {!remaining.length ? (
                      <Check className="mint" size={18} />
                    ) : (
                      <Price n={s.total} />
                    )}
                  </div>
                  {spike && (
                    <div className="visit-check" role="status">
                      <strong className="gold">Up {spike.percent}% in the last hour</strong>
                      <p>Remaining items cost <Price n={spike.current} /> now, up <Price n={spike.extra} /> since the previous scan.</p>
                      {spike.later ? (
                        <>
                          <p>Consider waiting until {osloWhen(spike.later.at)} Oslo. Prices could still rise.</p>
                          <button className="soft wide" onClick={() => save(moveVisit(saved!, s, snap, Date.now()), kit.reminderMinutes)}>
                            Move visit to {osloWhen(spike.later.at)}
                          </button>
                        </>
                      ) : (
                        <p>This is your last available window before the deadline.</p>
                      )}
                    </div>
                  )}
                  {!editing && !!remaining.length && (
                    <ExportButton
                      session
                      sessionCrafts={source.steps.map(([id]) => id)}
                      snap={snap}
                      name={kit.name + " - " + date.format(s.at)}
                      bag={Object.fromEntries(
                        remaining.map((l) => [l.id, l.n]),
                      )}
                    />
                  )}
                  <details open={!editing && i === first}>
                    <summary>
                      {remaining.length
                        ? remaining.length +
                          (remaining.length === 1
                            ? " item left"
                            : " items left")
                        : "All bought"}
                    </summary>
                    {s.lines.map(({ id, n, price, pattern }) => (
                      <label className="row visit-line" key={id}>
                        {!editing && (
                          <input
                            type="checkbox"
                            aria-label={"Bought " + byId[id].name}
                            checked={bought.includes(id)}
                            onChange={() =>
                              save({
                                ...saved!,
                                bought: bought.includes(id)
                                  ? bought.filter((v) => v !== id)
                                  : [...bought, id],
                              }, kit.reminderMinutes)
                            }
                          />
                        )}
                        <Icon i={byId[id]} />
                        <span
                          className={
                            "grow " + (bought.includes(id) ? "done" : "")
                          }
                        >
                          {n} × {byId[id].name}
                          <small>
                            {!price
                              ? "Price unavailable"
                              : pattern
                                ? "Recurring low"
                                : "Snapshot price"}
                          </small>
                        </span>
                        <Price n={price && price * n} />
                      </label>
                    ))}
                  </details>
                </div>
              );
            })}
            <p className="small">
              AH estimates use repeated lows from two weeks of hourly scans and
              snapshot prices for other items. Vendor costs are separate. Check
              prices and stock before buying. In the hour before a visit, a rise
              of at least 15% and 1g in the remaining cost triggers a warning
              when both hourly scans are available.
            </p>
          </>
        )}
      </div>
      <div className="dialog-bottom row wide">
        {editing ? (
          <>
            <button
              className="soft"
              onClick={() => {
                if (!saved) return close();
                reset(false);
                set(saved.config);
                chooseBest(saved.source.best);
                edit(false);
              }}
            >
              Cancel
            </button>
            <button
              className="primary"
              disabled={!visits.length || invalid || loading}
              onClick={() => {
                const created = Date.now();
                if (visits[0].until <= created) {
                  setNow(created);
                  return;
                }
                save({ config, result, bought, source, created }, minutes);
                reset(false);
                edit(false);
              }}
            >
              Save plan
            </button>
          </>
        ) : (
          <>
            <button className="soft" onClick={() => begin(true)}>
              New raid
            </button>
            <button className="primary" onClick={close}>
              Done
            </button>
          </>
        )}
      </div>
    </Dialog>
  );
}
