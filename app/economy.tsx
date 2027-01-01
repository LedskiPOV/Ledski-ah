"use client";
import { Coins, ChevronDown } from "lucide-react";
import { byId, H, type Prefs, type Snapshot } from "../lib/market";
import { compareBuffs, premium, sameBuff } from "../lib/economy";
import { Dialog } from "./character";
import { Price, Icon } from "./visual";

type Difference = NonNullable<ReturnType<typeof premium>>;

export function PriceCheck({
  difference,
  close,
  choose,
}: {
  difference: Difference;
  close: () => void;
  choose: (id: number) => void;
}) {
  const { from, to, n, saving } = difference;
  return (
    <Dialog
      title={saving == null ? "Price unavailable" : "Same buff, higher cost"}
      close={close}
      styleName="price-check"
    >
      <div className="dialog-body">
        <div className="row">
          <img alt="" src="/pepe-coin.webp" width="58" height="58" />
          <div>
            <h3>{byId[from].name}</h3>
            <small>{byId[from].effect}</small>
          </div>
        </div>
        <p role="alert">
          {saving == null ? (
            "The price is unavailable."
          ) : (
            <>
              You’ll pay{" "}
              <strong>
                <Price n={saving} /> more for {n}
              </strong>{" "}
              (<Price n={saving / n} /> more each).
            </>
          )}{" "}
          {byId[to].name} gives the same buff for the same duration.
        </p>
        <button className="primary wide" onClick={() => choose(to)}>
          <Icon i={byId[to]} /> Use {byId[to].name}
        </button>
        <button className="soft wide" onClick={() => choose(from)}>
          Choose {byId[from].name} anyway
        </button>
      </div>
    </Dialog>
  );
}

export function OptionPrice({
  snap,
  id,
  n,
}: {
  snap: Snapshot;
  id: number;
  n: number;
}) {
  if (Date.now() - snap.at > 2 * H) return null;
  const group = sameBuff.find((g) => g.includes(id));
  if (!group && ![12460, 12451, 9206, 9187, 10309].includes(id)) return null;
  const q = snap.quotes[id];
  const total = byId[id].quest
    ? compareBuffs(snap, { [id]: n }, id)?.rows.find((r) => r.active)?.price
    : q?.ask
      ? q.ask * n
      : null;
  const diff = premium(snap, id, n);
  const short = (q?.depth ?? q?.qty ?? Infinity) < n;
  return (
    <span className="option-price">
      {n} total · <Price n={total} />
      {total != null &&
        (short ? (
          <span className="gold">Low stock</span>
        ) : diff?.saving ? (
          <span className="gold">
            +<Price n={diff.saving} /> vs {byId[diff.to].name}
          </span>
        ) : (
          group &&
          group.some((k) => k !== id && snap.quotes[k]?.ask) && (
            <span className="mint">Lowest for this buff</span>
          )
        ))}
    </span>
  );
}

export function EconomyTip({
  id,
  bag,
  snap,
  swap,
}: {
  id: number;
  bag: Prefs["bag"];
  snap: Snapshot;
  swap: (id: number, n: number) => void;
}) {
  const comparison = compareBuffs(snap, bag, id);
  const diff = premium(snap, id, bag[id]);
  if (!comparison && !diff) return null;
  const current = comparison?.rows.find((r) => r.active);
  const cheapest = comparison?.rows
    .filter(
      (r) =>
        r.price != null && !r.short && !r.active && !bag[r.id] && r.n <= 9999,
    )
    .sort((a, b) => a.price! - b.price!)[0];
  const minutes = comparison?.minutes ?? 0;
  const time = [
    minutes >= 60 && Math.floor(minutes / 60) + "h",
    minutes % 60 && (minutes % 60) + "m",
  ]
    .filter(Boolean)
    .join(" ");
  const saving =
    current?.price && cheapest?.price ? current.price - cheapest.price : 0;
  return (
    <div className="economy">
      {diff && !bag[diff.to] && (
        <button className="row" onClick={() => swap(diff.to, diff.n)}>
          <Coins size={15} />
          <span>
            Use {byId[diff.to].name}
            {diff.saving ? (
              <>
                {" "}
                · Save <Price n={diff.saving} />
              </>
            ) : (
              " · Price available"
            )}
          </span>
        </button>
      )}
      {comparison && (
        <details>
          <summary>
            <Coins size={15} />
            <span className="grow">
              Economy tip ·{" "}
              {saving > 0 ? (
                <>
                  Save <Price n={saving} /> for {time}
                </>
              ) : (
                "Compare " + time + " of buffs"
              )}
            </span>
            <ChevronDown size={15} />
          </summary>
          <div className="comparison">
            <small>
              Cost to cover {time} without deaths. Includes whole quest
              turn-ins.
            </small>
            {comparison.rows.map((r) => (
              <div className="row" key={r.id}>
                <Icon i={byId[r.id]} />
                <span className="grow">
                  {r.n} × {byId[r.id].name}
                  <small>
                    {byId[r.id].effect}
                    {r.n !== r.supplied && " · Get " + r.supplied}
                    {r.short && " · Low stock"}
                  </small>
                </span>
                <Price n={r.price} />
              </div>
            ))}
            {[12460, 12820, 246948].includes(id) && (
              <small>
                Juju Might adds 5 more melee AP and also buffs ranged attacks.
                You need three doses per Firewater.
              </small>
            )}
            {saving > 0 && cheapest && !(diff && diff.to === cheapest.id) && (
              <button onClick={() => swap(cheapest.id, cheapest.n)}>
                Use {cheapest.n} × {byId[cheapest.id].name}
              </button>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
