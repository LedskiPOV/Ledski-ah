"use client";
import { useState } from "react";
import { BellRing, ChevronDown, ChevronRight, TrendingUp } from "lucide-react";
import { days, hour, shortDate, H, type Sale, type Prefs, type Item, type Quote } from "../lib/market";
import { afterCut, resale, saleHours } from "../lib/profit";
import type { Slot } from "../lib/timing";
import { Drop, Icon, Price, signed } from "./visual";
import { Quantity } from "./quantity";
import { SaleEditor, SellReminders } from "./sell-reminder";
import "./profit.css";

type Offer = ReturnType<typeof resale>[number];
type Entry = { it: Item; q: Quote; slots: Slot[] };

function sellTime(offer: Offer) {
  return days[offer.slot.day].slice(0, 3) + " " + shortDate(offer.at) + " · " + hour(offer.slot.hour);
}

function Breakdown({ offers, q, it, open, remind }: {
  remind: (sale: Sale) => void;
  offers: Offer[]; q: Quote; it: Item; open: (i: Item) => void;
}) {
  const [n, change] = useState(1);
  const [picked, pick] = useState<number>();
  const selected = offers.find(o => o.at === picked) ?? offers[0];
  const { buy, sale } = selected;
  const cost = buy * n, gross = sale * n, profit = selected.gain * n;
  return (
    <div className="trade-detail">
      <div>
        <div className="row split">
          <h3>Compare sell times</h3>
          <span className="small">Per item</span>
        </div>
        <div className="trade-times">
          {offers.map(o => (
            <button key={o.at} aria-pressed={selected === o} onClick={() => pick(o.at)}>
              <span>{sellTime(o)}</span>
              <Price n={o.sale} />
              <span className="gain">+<Price n={o.gain} /></span>
            </button>
          ))}
        </div>
        <p className="small">
          {q.sold?.toLocaleString("en-GB")} estimated sales in 24h. Break even at{" "}
          <Price n={Math.ceil(100 * buy / 95)} /> per item.
        </p>
        <button className="soft" onClick={() => open(it)}>View market <ChevronRight size={16} /></button>
      </div>
      <div className="trade-math">
        <div className="row split">
          <h3>Quantity</h3>
          <Quantity n={n} change={change} label={it.name} />
        </div>
        <div className="row split"><span>Buy now</span><Price n={cost} /></div>
        <div className="row split"><span>Sell {sellTime(selected)}</span><Price n={gross} /></div>
        <div className="row split"><span>AH cut (5%)</span><Price n={(sale - afterCut(sale)) * n} /></div>
        <div className="row split gain"><strong>Estimated profit</strong><strong>+<Price n={profit} /></strong></div>
        {n > 1 && <small className={n > (q.depth ?? 0) ? "warn" : ""}>
          {n > (q.qty ?? 0) ? "More than the listed supply. " :
            n > (q.depth ?? 0) ? "Limited supply near this price. " : ""}
          Assumes all {n} units trade at the same prices.
        </small>}
        <button className="primary" onClick={() => remind({ id: it.id, at: selected.at, n, target: sale, minutes: 0 })}>
          <BellRing size={16} /> Remind me to sell
        </button>
      </div>
    </div>
  );
}

export function Profit({ plan, scopeTest, open, stale, now, done, count, p, save }: {
  p: Prefs; save: (p: Prefs) => void;
  plan: Entry[]; scopeTest: (id: number) => unknown; open: (i: Item) => void;
  stale: boolean; now: number; done: number; count: number;
}) {
  const [sort, order] = useState("Net profit");
  const [day, choose] = useState("all");
  const [expanded, expand] = useState<number>();
  const [draft, edit] = useState<Sale>();
  const sales = (p.sales ?? []).filter(s => s.at + H > now).sort((a,b) => a.at - b.at);
  const hours = saleHours(now);
  const rows = stale ? [] : plan.flatMap(({ it, q, slots }) => {
    if (!scopeTest(it.id) || it.quest || it.vendor) return [];
    const offers = resale(q, slots, hours).filter(o => day === "all" || o.slot.day === +day);
    if (!offers.length) return [];
    return [{ it, q, offers, best: offers[0] }];
  }).sort((a, b) =>
    (sort === "Return %" ? b.best.roi - a.best.roi :
      sort === "Lowest cost" ? a.best.buy - b.best.buy : b.best.gain - a.best.gain) ||
    a.best.at - b.best.at || a.it.id - b.it.id
  );
  return (
    <>
    <SellReminders sales={sales} now={now} add={edit}
      remove={s => save({ ...p, sales: sales.filter(item => item !== s) })} />
    {draft && <SaleEditor initial={draft} sales={sales} now={now}
      close={() => edit(undefined)} commit={newSales => {
        save({ ...p, sales: newSales });
        edit(undefined);
      }} />}
    <section className="panel trades">
      <div className="trade-head row split">
        <div>
          <h2>Buy now, sell later</h2>
          <p className="small">Estimated profit per item after the 5% AH cut. Times are in Oslo.</p>
        </div>
        <div className="row">
          <Drop label="Sell day" value={day} set={choose}>
            <option value="all">Next 7 days</option>
            {days.map((d, i) => <option value={i} key={d}>{d}</option>)}
          </Drop>
          <Drop label="Sort opportunities by" value={sort} set={order}>
            {["Net profit", "Return %", "Lowest cost"].map(s => <option key={s}>{s}</option>)}
          </Drop>
        </div>
      </div>
      {rows.length ? <>
        <div className="trade-grid trade-labels">
          <span>Item</span><span>Buy now</span><span>Sell at</span>
          <span>Target price</span><span>Est. profit</span>
        </div>
        {rows.map(({ it, q, offers, best }) => {
          const active = it.id === expanded;
          return <div key={it.id} className="trade">
            <button className="trade-grid trade-row" aria-expanded={active}
              onClick={() => expand(active ? undefined : it.id)}>
              <span className="row trade-item"><Icon i={it} /><strong>{it.name}</strong></span>
              <span className="trade-buy"><small>Buy now</small><Price n={best.buy} /></span>
              <span className="trade-time"><small>Sell </small>{sellTime(best)}</span>
              <span className="trade-sell"><small>Target</small><Price n={best.sale} /></span>
              <span className="gain trade-net">
                +<Price n={best.gain} />
                <small><TrendingUp size={13} /> {signed(best.roi)}</small>
              </span>
              <ChevronDown className="trade-arrow" size={17} />
            </button>
            {active && <Breakdown remind={edit} offers={offers} it={it} q={q} open={open} />}
          </div>;
        })}
      </> : <div className="empty" role="status">
        {stale ? "Waiting for fresh buyouts before suggesting trades." :
          done < plan.length ? "Checking hourly prices and sales…" :
          !count ? "Hourly price history is unavailable. Refresh to try again." :
          "No profitable trades with repeat sales evidence for this selection. Try another day or item group."}
      </div>}
      <div className="trade-foot small">
        {count} of {plan.length} histories loaded across watched items, selected items, raid supplies and materials.
        {" "}Targets use repeated highs across two weeks with nearby sales activity. Prices can change and a sale isn’t guaranteed.
        Lost deposits and relisting costs are excluded.
      </div>
    </section>
    </>
  );
}
