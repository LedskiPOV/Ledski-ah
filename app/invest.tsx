"use client";
import { useState } from "react";
import { BellRing } from "lucide-react";
import { days, hour, H, shortDate, type Item, type Prefs, type Sale } from "../lib/market";
import { gold, invest, type Entry } from "../lib/invest";
import { Drop, Icon, Price, signed } from "./visual";
import { SaleEditor } from "./sell-reminder";
import "./invest.css";

function Net({ n }: { n: number }) {
  return <strong className={n < 0 ? "loss" : "gain"}>
    {n < 0 ? "−" : n > 0 ? "+" : ""}<Price n={Math.abs(n)} />
  </strong>;
}

export function Invest({ plan, stale, now, done, count, total, p, save, open }: {
  plan: Entry[]; stale: boolean; now: number; done: number; count: number; total: number;
  p: Prefs; save: (p: Prefs) => void; open: (it: Item) => void;
}) {
  const [amount, setAmount] = useState("300");
  const [horizon, choose] = useState("48");
  const [draft, edit] = useState<Sale>();
  const budget = gold(amount);
  const result = invest(plan, budget, +horizon, now, stale);
  const { rows, cost, left, profit, fee, roi, gross } = result;
  const sales = (p.sales ?? []).filter(s => s.at + H > now);
  return <section className="panel trades investments">
    {draft && <SaleEditor initial={draft} now={now} sales={sales} close={() => edit(undefined)}
      commit={sales => { save({ ...p, sales }); edit(undefined); }} />}
    <div className="trade-head row split">
      <div>
        <h2>Investment plan</h2>
        <p className="small">Buy now and list at the suggested Oslo times.</p>
      </div>
      <div className="row invest-controls">
        <label className="invest-input">Budget in gold
          <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)}
            onFocus={e => e.target.select()} aria-invalid={!budget} />
        </label>
        <div>Sell within
          <Drop label="Sell within" value={horizon} set={choose}>
            <option value="24">24 hours</option><option value="48">48 hours</option><option value="168">7 days</option>
          </Drop>
        </div>
      </div>
    </div>
    {rows.length > 0 ? <>
      <div className="invest-metrics" aria-live="polite">
        <div><small>Buy total</small><Price n={cost} /></div>
        <div><small>Unspent</small><Price n={left} /></div>
        <div><small>Gross sales</small><Price n={gross} /></div>
        <div><small>AH cut (5%)</small><Price n={fee} /></div>
        <div><small>Est. net profit</small><Net n={profit} /></div>
        <div><small>Return on spend</small><strong className="gain">{signed(roi)}</strong></div>
      </div>
      <div className="invest-strip" aria-hidden="true">
        {rows.map(r => <span key={r.it.id} style={{width: 100 * r.n * r.buy / budget + "%"}} />)}
      </div>
      <div className="portfolio portfolio-head">
        <span>Consumable</span><span>Buy each</span><span>Buy total</span>
        <span>List each · Oslo</span><span>Est. net</span><span />
      </div>
      {rows.map(r => {
        const previous = sales.find(s => s.id === r.it.id && s.at === r.at);
        return <div key={r.it.id} className="portfolio">
          <button className="holding row" onClick={() => open(r.it)} title="View market">
            <Icon i={r.it} /><span><strong>{r.n} × {r.it.name}</strong>
              <small>{(r.n * r.buy * 100 / budget).toFixed(1)}% of budget · ~{r.sold.toLocaleString("en-GB")} sold in 24h</small>
            </span>
          </button>
          <span><small className="narrow">Buy each</small><Price n={r.buy} /></span>
          <span><small className="narrow">Buy total</small><Price n={r.buy * r.n} /></span>
          <span className="list-at"><small className="narrow">List each</small><Price n={r.sale} />
            <small>{days[r.slot.day].slice(0,3)} {shortDate(r.at)} · {hour(r.slot.hour)}</small>
          </span>
          <span className="position-net"><small className="narrow">Est. net</small><Net n={r.n * r.gain} /><small>{signed(r.roi)}</small></span>
          <button className="soft set-alert" aria-label={"Sell reminder for " + r.it.name} title="Sell reminder"
            onClick={() => edit(previous ?? { id:r.it.id, at:r.at, n:r.n, minutes:0, target:r.sale })}>
            <BellRing size={16} className={previous ? "gold" : ""} />
          </button>
        </div>;
      })}
    </> : <div className="empty" role="status">
      {!budget ? "Enter a positive gold amount with up to four decimal places." :
        stale ? "Waiting for fresh market prices." :
        done < total ? "Checking sell times and recent sales…" :
        !count ? "No hourly data available. Refresh to try again." :
        result.eligible < 2 ? "Fewer than two items meet the sales and profit requirements. Try a longer window or another group." :
        "Too few items fit the budget and supply limits. Keep the gold or try another window."}
    </div>}
    <div className="trade-foot small">
      {count} of {total} histories loaded. {done < total && "Suggestions update as data arrives. "}
      Assumes the full quantity trades at the prices shown. Check live supply before buying. Lost deposits are excluded.
      <details><summary>How the plan divides your gold</summary>
        <p>Up to five items, at most two per category. Each gets up to 20% of the budget, rounded down to whole units.
          Unused gold stays in reserve. The plan requires two or more items and caps each flask type at five.</p>
        <p>Each item needs a recurring sell window across two weeks, at least 5% after fees and 20 estimated sales in 24 hours.
          Daily volume must cover at least a quarter of listed stock. Quantities are limited to 5% of that volume and supply
          within 5% of the ask. Higher returns, faster turnover and earlier windows rank first. These estimates do not guarantee a sale.</p>
      </details>
    </div>
  </section>;
}
