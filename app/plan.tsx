"use client";
import { useMemo, useState } from "react";
import {
  Clock3,
  CalendarClock,
  Plus,
  Trash2,
  Check,
  Pickaxe,
  ChevronRight,
} from "lucide-react";
import {
  items,
  byId,
  days,
  reference,
  pct,
  hour,
  mean,
  type Snapshot,
  type Item,
  type Prefs,
  type History,
} from "../lib/market";
import { Invest, InvestmentHistory } from "./invest";
import { Profit } from "./profit";
import { afterCut } from "../lib/profit";
import { timing } from "../lib/timing";
import {
  breakdown,
  methods,
  nested,
  route,
  duration,
  subTime,
  craftOrder,
} from "../lib/basket";
import { CraftWarning, useRecipes } from "./professions";
import { Quantity } from "./quantity";
import { RaidKits } from "./kits";
import { ExportButton } from "./export";
import type { Preset } from "../lib/kits";
import { best, Price, Icon, Drop, when, signed, matLinks } from "./visual";

export type Shared = {
  snap: Snapshot;
  p: Prefs;
  save: (p: Prefs) => void;
  open: (i: Item) => void;
};
export type Selection = {
  section?: "Invest" | "History";
  guide?: boolean;
  day: number;
  hour: number;
  sell: boolean;
  mode: "Now" | "Week ahead" | "Pick a time";
};
// Histories arrive one item at a time. Reuse the hours for unchanged
// points while Invest loads the rest of the consumables.
const windows = new WeakMap<History, ReturnType<typeof timing>>();
function historySlots(h: History) {
  let slots = windows.get(h);
  if (!slots) {
    slots = timing(h.points);
    windows.set(h, slots);
  }
  return slots;
}
export function Planner({
  p,
  save,
  snap,
  open,
  hist,
  ids,
  sel,
  choose,
  stale,
  now,
}: Shared & {
  now: number;
  hist: Record<number, History>;
  ids: number[];
  sel: Selection;
  choose: (s: Selection) => void;
  stale: boolean;
}) {
  const [scope, filter] = useState("Overview");
  const { sell, mode } = sel;
  const plan = useMemo(
    () =>
      ids.map((id) => {
        const it = byId[id],
          q = snap.quotes[id],
          h = hist[id];
        const slots = h ? historySlots(h) : [];
        return { it, q, slots, avg: h ? reference(h.points) : null };
      }),
    [ids, snap, hist],
  );
  const inBag = new Set([
    ...Object.keys(p.bag).map(Number),
    ...breakdown(snap.quotes, p.bag, p.modes, p.professions ?? {}).lines.map((l) => l.it.id),
  ]);
  const scopeTest = (id: number) =>
    scope === "Overview" ||
    (scope === "Raid list" ? inBag.has(id) : p.watch[id]);
  const count = plan.filter((r) => hist[r.it.id]?.points.length).length;
  const done = plan.filter((r) => hist[r.it.id]).length;
  const controls = (
    <div className="row profit-nav">
      <div className="segment">
        {["Flips", "Invest", "History", "Buy", "Sell"].map(label => {
          const active = label === (sel.section ?? (sel.guide ? sell ? "Sell" : "Buy" : "Flips"));
          return (
            <button key={label} className={active ? "on" : ""} aria-pressed={!!active}
              onClick={() => choose({ ...sel, guide: label === "Buy" || label === "Sell", sell: label === "Sell",
                section: label === "Invest" || label === "History" ? label : undefined })}>
              {label}
            </button>
          );
        })}
      </div>
          {sel.section !== "History" && <Drop value={scope} label="Item group" set={filter}>
            {["Overview", "Watchlist", "Raid list"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Drop>}
    </div>
  );
  if (sel.section === "History") return <>{controls}<InvestmentHistory key={snap.key} /></>;
  if (sel.section === "Invest") return <>{controls}
    <Invest plan={plan.filter(r => scopeTest(r.it.id))} p={p} save={save} open={open}
      stale={stale} now={now} count={count} total={plan.length} done={done} />
  </>;
  if (!sel.guide) return (
    <>
      {controls}
      <Profit p={p} save={save} plan={plan} scopeTest={scopeTest} open={open}
        stale={stale} now={now} done={done} count={count} />
    </>
  );
  const rows = plan
    .flatMap(({ it, q, slots, avg }) => {
      if (!scopeTest(it.id) || (sell && it.quest) || !q?.ask) return [];
      const slot =
        mode === "Pick a time"
          ? slots.find((s) => s.day === sel.day && s.hour === sel.hour)
          : best(slots, sell);
      const diff = mode === "Now" ? pct(q.ask, avg) : slot?.delta;
      if (
        diff == null ||
        (sell ? diff <= 0 : diff >= 0) ||
        (mode !== "Now" && (!slot?.consistent || (sell && !slot.sold)))
      )
        return [];
      if (mode === "Now" && sell && !q.sold) return [];
      return [
        { it, price: mode === "Now" ? q.ask : slot!.price, diff, slot, avg },
      ];
    })
    .sort((a, b) => (sell ? b.diff - a.diff : a.diff - b.diff));
  const margins = items
    .flatMap((i) => {
      const x = snap.quotes[i.id],
        n = i.yieldCount || 1;
      if (!i.craft || !scopeTest(i.id) || !x?.ask || !x.sold) return [];
      const c = breakdown(snap.quotes, { [i.id]: n }, { [i.id]: 1 });
      const gain = afterCut(x.ask * n) - (c.total ?? Infinity);
      return gain > 0 && !c.short ? [{ i, gain, n, seconds: c.seconds }] : [];
    })
    .sort((a, b) => b.gain - a.gain)
    .slice(0, 5);
  const more = items
    .flatMap((it) => {
      const q = snap.quotes[it.id],
        avg = q?.daily.length >= 8 ? mean(q.daily.map((x) => x[1])) : null;
      const d = pct(q?.mkt, avg);
      if (
        it.vendor ||
        !scopeTest(it.id) ||
        !q?.ask ||
        d == null ||
        (sell ? d <= 0 || it.quest || !q.sold : d >= 0)
      )
        return [];
      return [{ it, d, price: q.mkt }];
    })
    .sort((a, b) => (sell ? b.d - a.d : a.d - b.d))
    .slice(0, 8);
  return (
    <>
    {controls}
    <div className="columns plan">
      <section className="panel inset">
        <h2>{sell ? "Selling" : "Buying"} guide</h2>
        <div className="tabs">
          {(["Now", "Week ahead", "Pick a time"] as const).map((m) => (
            <button
              key={m}
              className={mode === m ? "active" : ""}
              onClick={() => choose({ ...sel, mode: m })}
            >
              {m}
            </button>
          ))}
        </div>
        {mode === "Pick a time" && (
            <div className="row picker">
              <Drop
                label="Day of week"
                value={sel.day}
                set={(day) => choose({ ...sel, day: +day })}
              >
                {days.map((d, j) => (
                  <option value={j} key={d}>
                    {d}
                  </option>
                ))}
              </Drop>
              <Drop
                label="Oslo hour"
                value={sel.hour}
                set={(h) => choose({ ...sel, hour: +h })}
              >
                {Array.from({ length: 24 }, (_, j) => (
                  <option key={j} value={j}>
                    {hour(j)}
                  </option>
                ))}
              </Drop>
            </div>
          )}
        <div className="meta">
          <CalendarClock size={16} />{" "}
          {mode === "Now"
            ? "Current buyout vs. 14-day mean"
            : mode === "Week ahead"
              ? "Best recurring hour per item · Oslo"
              : days[sel.day] + " at " + hour(sel.hour) + " · Oslo"}
        </div>
        {stale && mode === "Now" ? (
          <p>Waiting for fresh prices before suggesting trades.</p>
        ) : rows.length ? (
          rows.map(({ it, diff, slot, price, avg }) => (
            <button key={it.id} className="line" onClick={() => open(it)}>
              <Icon i={it} />
              <span className="grow">
                <strong>{it.name}</strong>
                <small>
                  {mode === "Now" ? (
                    <>
                      14d avg. <Price n={avg} />
                    </>
                  ) : (
                    slot && (
                      <>
                        {when(slot)} · {slot.weeks} weeks · {slot.samples} scans
                      </>
                    )
                  )}
                </small>
              </span>
              <span className="right">
                <Price n={price} />
                <small className={sell ? "rose" : "mint"}>{signed(diff)}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))
        ) : (
          <p className="empty">
            {done < ids.length
              ? "Checking hourly trends…"
              : "No qualifying items here. Try another time or add items to your watchlist."}
          </p>
        )}
        <div className="small notes">
          {count} of {ids.length} histories loaded. Includes watched items, your
          raid list and popular raid supplies.{" "}
          {mode === "Now"
            ? "Ranked by change from the mean hourly minimum buyout."
            : "Prices are estimates relative to a trend-adjusted median. Both weeks and a neighboring hour in each must agree."}{" "}
          {sell
            ? "A high asking price does not guarantee a sale. Check demand, fees and deposits before listing."
            : ""}
        </div>
      </section>
      <section className="panel inset">
        <h2>{sell ? "High market values" : "Market discounts"}</h2>
        <p className="small">
          Current market value vs. its average over the last 14 calendar days,
          including materials. Tap an item to check the lowest buyout.
        </p>
        {stale ? (
          <p>Waiting for fresh prices.</p>
        ) : more.length ? (
          more.map(({ it, d, price }) => (
            <button key={it.id} className="line" onClick={() => open(it)}>
              <Icon i={it} />
              <span className="grow">
                <strong>{it.name}</strong>
                <small>{it.category}</small>
              </span>
              <span className="right">
                <Price n={price} />
                <small className={sell ? "rose" : "mint"}>{signed(d)}</small>
              </span>
            </button>
          ))
        ) : (
          <p className="empty">No market comparisons in this group.</p>
        )}
        {sell && !stale && margins.length > 0 && (
          <>
            <h3 className="subhead">Crafting margins</h3>
            <p className="small">
              Potential gain per batch at minimum buyout after the 5% AH cut,
              excluding lost deposits. Includes intermediate craft time.
            </p>
            {margins.map(({ i, n, gain, seconds }) => (
              <button className="line" key={i.id} onClick={() => open(i)}>
                <Icon i={i} />
                <span className="grow">
                  <strong>{i.name}</strong>
                  <small>
                    {n} per batch · {duration(seconds)}
                  </small>
                </span>
                <Price n={gain} />
              </button>
            ))}
          </>
        )}
        <a
          className="credit"
          href="https://umbralmarket.com/forever"
          target="_blank"
          rel="noreferrer"
        >
          Data by Umbral Market
        </a>
      </section>
    </div>
    </>
  );
}
export function Compare({
  it,
  snap,
  n,
  change,
  mode,
  setMode,
  open,
}: {
  it: Item;
  snap: Snapshot;
  n: number;
  change: (n: number) => void;
  mode: number;
  setMode: (m: number) => void;
  open: (i: Item) => void;
}) {
  const { book } = useRecipes();
  const modes = it.quest
    ? [1]
    : it.craft
      ? nested(it)
        ? [0, 3, 1, 2, 4]
        : [0, 3, 1]
      : [0];
  const results = modes.map((m) =>
    breakdown(snap.quotes, { [it.id]: n }, { [it.id]: m }, book),
  );
  const chosen = results[modes.indexOf(mode)] || results[0];
  const best = route(snap.quotes, it.id, n, 3, book),
    craft = route(snap.quotes, it.id, n, 1, book);
  const saving =
    it.craft && results[0].total != null && Number.isFinite(best.cost)
      ? results[0].total - best.cost
      : 0;
  const out = it.yieldCount || 1,
    activeRoute =
      mode === 3 && best.make
        ? best
        : mode === 2 || mode === 4
          ? route(snap.quotes, it.id, n, mode)
          : craft;
  const batches = Math.ceil(activeRoute.make / out);
  return (
    <div className="compare">
      <div className="row split">
        <h3>
          {it.quest
            ? "Quest turn-in"
            : it.craft
              ? "Buy or craft"
              : "Shopping cost"}
        </h3>
        <Quantity n={n} change={change} />
      </div>
      <div className="prices">
        {modes.map((m, j) => (
          <button
            key={m}
            aria-pressed={chosen === results[j]}
            className={chosen === results[j] ? "chosen" : ""}
            onClick={() => setMode(m)}
          >
            <span>
              {it.quest ? "Materials" : methods[m]}
              {chosen === results[j] && results[j].total !== null && (
                <Check size={15} className="mint" />
              )}
            </span>
            <Price n={results[j].total} />
            {it.craft && <small>{duration(results[j].seconds)}</small>}
          </button>
        ))}
      </div>
      <CraftWarning ids={[...chosen.made.keys()]} automatic={mode === 3} />
      {it.craft && Number.isFinite(best.cost) && (
        <p className="small advise">
          <b>With learned recipes</b> ·{" "}
          {best.make
            ? best.buy
              ? "Craft " + best.make + " and buy " + best.buy
              : "Craft " + n
            : "Buy " + n + " on the AH"}
          {saving > 0 && (
            <>
              {" "}
              · Save <Price n={saving} />
            </>
          )}
        </p>
      )}
      {it.mats && (
        <>
          <div className="small row">
            <Pickaxe size={15} />
            {it.quest ? "Repeatable quest" : it.craft} · {batches} × {out} ={" "}
            {batches * out} {batches * out === 1 ? "item" : "items"}
            {it.spell && (
              <a
                className="credit"
                target="_blank"
                rel="noreferrer"
                href={"https://www.wowhead.com/forever/spell=" + it.spell}
              >
                {duration(it.seconds!)} each craft
              </a>
            )}
          </div>
          {nested(it) && (
            <div className="choices">
              {Array.from(activeRoute.children)
                .filter(([i]) => byId[i].craft)
                .map(([id, r]) => (
                  <button
                    key={id}
                    className="line compact"
                    onClick={() => open(byId[id])}
                  >
                    <Icon i={byId[id]} />
                    <span className="grow">
                      {byId[id].name}
                      <small>
                        {r.make
                          ? "Make " + r.make + (r.buy ? " · Buy " + r.buy : "")
                          : "Buy " + r.buy}{" "}
                        · {duration(subTime(id, r))} ·{" "}
                        {byId[id].mats!.map(([k]) => byId[k].name).join(", ")}
                      </small>
                    </span>
                    <Price n={Number.isFinite(r.cost) ? r.cost : null} />
                  </button>
                ))}
            </div>
          )}
          <p className="small">
            {!it.quest && (!mode || (mode === 3 && !best.make))
              ? "Self-craft materials"
              : "Shopping breakdown"}
          </p>
          {(it.craft && (!mode || (mode === 3 && !best.make))
            ? results[2]
            : chosen
          ).lines.map(({ it: i, n: qty, vendor, value }) => (
            <button key={i.id} onClick={() => open(i)} className="line compact">
              <Icon i={i} />
              <span className="grow">
                {qty} × {i.name}
                {vendor ? " · vendor" : ""}
                {vendor &&
                  snap.quotes[i.id]?.ask &&
                  snap.quotes[i.id].ask! < i.vendor! && (
                    <small>
                      AH lower · <Price n={snap.quotes[i.id].ask} />
                    </small>
                  )}
              </span>
              <Price n={value} />
              <ChevronRight size={16} />
            </button>
          ))}
        </>
      )}
      {it.craft && (
        <p className="small">
          Base crafting time includes intermediate steps. Travel, shopping and
          speed bonuses are excluded.
        </p>
      )}
      {chosen.short && (
        <p className="small warn">
          Thin supply near the lowest price. Your actual total may be higher.
        </p>
      )}
      {chosen.missing > 0 && (
        <p className="small warn">
          Some prices are missing. Total unavailable.
        </p>
      )}
      {it.quest && (
        <a
          className="credit"
          href={"https://questing.wiki/wow-forever/quests/" + it.quest + "/"}
          target="_blank"
          rel="noreferrer"
        >
          View repeatable quest
        </a>
      )}
    </div>
  );
}
export function UsedBy({ it, open }: { it: Item; open: (i: Item) => void }) {
  const used = matLinks[it.id];
  if (!used.length) return null;
  return (
    <div className="used">
      <h3>Used for</h3>
      {used.map((r) => (
        <button className="line compact" key={r.id} onClick={() => open(r)}>
          <Icon i={r} />
          <span className="grow">{r.name}</span>
          <small>
            {r.mats!.find(([k]) => k === it.id)![1]} per{" "}
            {r.quest ? "turn-in" : "craft"}
          </small>
          <ChevronRight size={15} />
        </button>
      ))}
    </div>
  );
}
export function Bag({
  snap,
  p,
  save,
  open,
  browse,
  ready,
  character,
  notify,
}: Shared & { browse: () => void; character: Preset; ready: boolean; notify: (s: string) => void }) {
  const [checked, tick] = useState<number[]>([]);
  const bill = breakdown(snap.quotes, p.bag, p.modes, p.professions ?? {});
  const ids = Object.keys(p.bag).map(Number);
  const set = (id: number, n: number, m: number) => {
    const bag = { ...p.bag },
      modes = { ...p.modes };
    if (!n) {
      delete bag[id];
      delete modes[id];
    } else {
      bag[id] = n;
      modes[id] = m;
    }
    tick([]);
    save({ ...p, bag, modes });
  };
  return (
    <div>
    <RaidKits key={character.id} p={p} snap={snap} ready={ready} character={character}
      notify={notify} save={save} resetChecks={() => tick([])} />
    <div className="columns">
      <section className="panel inset">
        <div className="row split">
          <h2>Raid supplies</h2>
          <button className="soft" onClick={browse}>
            <Plus size={16} /> Add items
          </button>
        </div>
        {!ids.length && (
          <div className="empty">
            <img className="mascot" src="/pepe-search.webp" alt="" />
            <h3>Your list is empty</h3>
            <p>
              Use a kit above or add individual supplies from the Market.
            </p>
            <button className="primary" onClick={browse}>
              Browse market
            </button>
          </div>
        )}
        {ids.map((id) => {
          const it = byId[id],
            n = p.bag[id],
            m = it.quest ? 1 : (p.modes?.[id] ?? 0);
          return (
            <div className="bag-entry" key={id}>
              <div className="row">
                <button className="identity grow" onClick={() => open(it)}>
                  <Icon i={it} />
                  <strong>{it.name}</strong>
                </button>
                <button
                  aria-label={"Remove " + it.name}
                  className="bare"
                  onClick={() => set(id, 0, 0)}
                >
                  <Trash2 size={17} />
                </button>
              </div>
              <div className="row split">
                <Quantity n={n} change={(x) => set(id, x, m)} />
                {it.craft ? (
                  <Drop
                    label={"How to source " + it.name}
                    value={m}
                    set={(v) => set(id, n, +v)}
                  >
                    {(nested(it) ? [0, 3, 1, 2, 4] : [0, 3, 1]).map((k) => (
                      <option key={k} value={k}>
                        {methods[k]}
                      </option>
                    ))}
                  </Drop>
                ) : (
                  <span className="meta">
                    {it.quest ? "Quest mats" : "Buy"}
                  </span>
                )}
                <Price
                  n={breakdown(snap.quotes, { [id]: n }, { [id]: m }, p.professions ?? {}).total}
                />
              </div>
            </div>
          );
        })}
      </section>
      <section className="panel inset">
        <div className="row split">
          <h2>Shopping list</h2>
          <strong className="total">
            <Price n={bill.total} />
          </strong>
        </div>
        {!!ids.length && <div className="bag-export">
          <ExportButton name="Raid list" snap={snap} bag={p.bag} modes={p.modes} bought={checked} />
        </div>}
        <CraftWarning ids={[...bill.made.keys()]} automatic={ids.some((id) => p.modes?.[id] === 3)} />
        <p className="row meta">
          <Clock3 size={16} /> Base crafting time · {duration(bill.seconds)}
        </p>
        <p className="small">
          {bill.missing
            ? "Some prices are missing. Total unavailable."
            : "Estimated at minimum buyout. Vendor supplies use base shop prices per unit. Shared batches are combined."}
        </p>
        {bill.short && (
          <p className="small warn">
            Some materials have limited stock near the lowest price.
          </p>
        )}
        {bill.lines.map(({ it, n, value, vendor }) => (
          <div className="line" key={it.id}>
            <input
              type="checkbox"
              aria-label={"Bought " + it.name}
              checked={checked.includes(it.id)}
              onChange={() =>
                tick(
                  checked.includes(it.id)
                    ? checked.filter((i) => i !== it.id)
                    : [...checked, it.id],
                )
              }
            />
            <button
              className={
                "identity grow " + (checked.includes(it.id) ? "done" : "")
              }
              onClick={() => open(it)}
            >
              <Icon i={it} />
              <span>
                {n} × {it.name}
                {vendor ? " · vendor" : ""}
              </span>
            </button>
            <Price n={value} />
          </div>
        ))}
        {!!bill.made.size && (
          <>
            <h3 className="subhead">Crafts & turn-ins</h3>
            {craftOrder(bill.made).map(([id, n]) => (
              <button
                className="line compact"
                key={id}
                onClick={() => open(byId[id])}
              >
                <Icon i={byId[id]} />
                <span className="grow">{byId[id].name}</span>
                <small>
                  {Math.ceil(n / (byId[id].yieldCount || 1))} ×{" "}
                  {byId[id].yieldCount || 1}
                  {byId[id].seconds
                    ? " · " +
                      duration(
                        Math.ceil(n / (byId[id].yieldCount || 1)) *
                          byId[id].seconds!,
                      )
                    : ""}
                </small>
              </button>
            ))}
          </>
        )}
      </section>
    </div>
    </div>
  );
}
