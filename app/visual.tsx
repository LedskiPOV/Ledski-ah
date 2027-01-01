"use client";
import { useState, type ReactNode } from "react";
import { ChevronDown, TrendingDown, TrendingUp, Clock3 } from "lucide-react";
import {
  D,
  H,
  days,
  hour,
  shortDate,
  mean,
  dayFloor,
  coins,
  byId,
  type Item,
  type Quote,
} from "../lib/market";
import { type Point, type Slot } from "../lib/timing";
import { uses } from "../lib/basket";

export function Price({ n }: { n?: number | null }) {
  if (n == null || !Number.isFinite(n)) return <span className="muted">—</span>;
  const p = Math.round(n),
    g = Math.floor(p / 10000),
    s = Math.floor((p % 10000) / 100),
    c = p % 100;
  return (
    <span className="money" aria-label={coins(n)}>
      {g > 0 && (
        <span>
          {g}
          <b className="gold">g</b>
        </span>
      )}
      {(s > 0 || g > 0) && (
        <span>
          {s}
          <b className="silver">s</b>
        </span>
      )}
      {(c > 0 || (!g && !s)) && (
        <span>
          {c}
          <b className="copper">c</b>
        </span>
      )}
    </span>
  );
}
export const signed = (d: number) => (d > 0 ? "+" : "") + d.toFixed(1) + "%";
export function Icon({ i, big = false }: { i: Item; big?: boolean }) {
  return (
    <img
      className={"item-icon" + (big ? " big" : "")}
      loading={big ? "eager" : "lazy"}
      src={"/items/" + i.id + ".jpg"}
      alt=""
    />
  );
}
export const matLinks = Object.fromEntries(
  Object.values(byId).map((i) => [i.id, uses(i.id)]),
) as Record<number, Item[]>;
export function subtitle(i: Item) {
  const used = matLinks[i.id];
  if (i.category === "Materials")
    return used.length
      ? "For " +
          used[0].name +
          (used.length > 1 ? " +" + (used.length - 1) : "")
      : "Material";
  return i.quest
    ? "Quest reward"
    : i.category === "Food"
      ? "Raid food"
      : i.category;
}
export function Drop({
  children,
  value,
  set,
  label,
}: {
  children: ReactNode;
  value: string | number;
  set: (v: string) => void;
  label: string;
}) {
  return (
    <label className="drop">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        {children}
      </select>
      <ChevronDown size={15} />
    </label>
  );
}
export function Spark({
  values,
  up,
}: {
  values: (number | null)[];
  up: boolean;
}) {
  const vals = values.filter((x): x is number => !!x);
  if (!vals.length) return <span>—</span>;
  const lo = Math.min(...vals),
    hi = Math.max(...vals);
  let path = "";
  values.forEach((v, i) => {
    if (v)
      path +=
        (values[i - 1] ? "L" : "M") +
        (2 + (92 * i) / Math.max(values.length - 1, 1)).toFixed(1) +
        " " +
        (hi === lo ? 16 : 28 - ((v - lo) * 24) / (hi - lo)).toFixed(1);
  });
  return (
    <svg
      className="spark"
      aria-hidden
      viewBox="0 0 96 32"
      preserveAspectRatio="none"
    >
      <path
        d={path}
        fill="none"
        stroke={up ? "var(--green)" : "var(--red)"}
        strokeWidth="1.9"
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function axis(n: number, unit: number, range: number) {
  const digits = range / unit < 1 ? 2 : range / unit < 10 ? 1 : 0;
  return (
    (n / unit).toFixed(digits) +
    (unit === 10000 ? "g" : unit === 100 ? "s" : "c")
  );
}
export function Chart({
  points,
  q,
  at,
  loading,
  quest,
}: {
  points: Point[];
  q: Quote;
  at: number;
  loading: boolean;
  quest: boolean;
}) {
  const [period, range] = useState(14),
    [cursor, mark] = useState<number | null>(null);
  const [show, setShow] = useState([true, true]);
  const dates = Array.from(
    { length: period },
    (_, i) => dayFloor(at) - (period - 1 - i) * D,
  );
  const daily = dates.map((t) => [
    mean(points.filter((p) => dayFloor(p[0]) === t).map((p) => p[1])),
    q.daily.find((r) => r[0] === t)?.[1] ?? null,
  ]);
  const nums = daily.flatMap((r) =>
    r.filter((a, j): a is number => a != null && show[j]),
  );
  const low = Math.min(...nums),
    high = Math.max(...nums),
    g = high - low || high * 0.1 || 1;
  const lo = Math.max(0, low - g * 0.12),
    hi = high + g * 0.12;
  const unit = hi >= 10000 ? 10000 : hi >= 100 ? 100 : 1;
  const x = (i: number) => (i * 100) / (period - 1),
    y = (p: number) => ((hi - p) / (hi - lo)) * 100;
  const day = cursor ?? period - 1;
  const colors = ["var(--gold)", "var(--blue)"];
  const lines = [quest ? "Turn-in cost" : "Min buyout", "Market value"];
  return (
    <div className="chart">
      <div className="row split">
        <h3>Price history</h3>
        <div className="segment">
          {[7, 14].map((d) => (
            <button
              key={d}
              className={period === d ? "on" : ""}
              onClick={() => {
                range(d);
                mark(null);
              }}
            >
              {d}D
            </button>
          ))}
        </div>
      </div>
      <div className="legend">
        {lines.map((l, j) => (
          <button
            key={l}
            aria-pressed={show[j]}
            style={{ opacity: show[j] ? 1 : 0.48 }}
            onClick={() =>
              setShow((s) =>
                s[1 - j] ? s.map((v, k) => (k === j ? !v : v)) : [!s[0], !s[1]],
              )
            }
          >
            <i style={{ background: colors[j] }} />
            {l}
          </button>
        ))}
      </div>
      {nums.length ? (
        <div
          className="plot"
          onPointerLeave={() => mark(null)}
          onPointerMove={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            mark(
              Math.min(
                period - 1,
                Math.max(
                  0,
                  Math.round(((e.clientX - b.x) / b.width) * (period - 1)),
                ),
              ),
            );
          }}
          onClick={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            mark(
              Math.min(
                period - 1,
                Math.max(
                  0,
                  Math.round(((e.clientX - b.x) / b.width) * (period - 1)),
                ),
              ),
            );
          }}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              mark(
                Math.min(
                  period - 1,
                  Math.max(0, day + (e.key === "ArrowLeft" ? -1 : 1)),
                ),
              );
            } else if (e.key === "Escape") mark(null);
          }}
          aria-label="Daily price averages. Use arrow keys to explore."
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="gridline" style={{ top: i * 25 + "%" }}>
              <span>{axis(hi - (i * (hi - lo)) / 4, unit, hi - lo)}</span>
            </div>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#ffc656" stopOpacity=".17" />
                <stop offset="1" stopColor="#ffc656" stopOpacity=".005" />
              </linearGradient>
            </defs>
            {[1, 0].map((j) => {
              const chunks: number[][] = [];
              daily.forEach((r, k) => {
                if (r[j] != null) {
                  if (!k || daily[k - 1][j] == null) chunks.push([]);
                  chunks.at(-1)!.push(k);
                }
              });
              return (
                show[j] &&
                chunks.map((c) => {
                  const path = c
                    .map(
                      (k, l) => (l ? "L" : "M") + x(k) + " " + y(daily[k][j]!),
                    )
                    .join("");
                  return (
                    <g key={c[0]}>
                      {!j && (
                        <path
                          d={
                            path +
                            " L" +
                            x(c.at(-1)!) +
                            " 100 L" +
                            x(c[0]) +
                            " 100Z"
                          }
                          fill="url(#fill)"
                        />
                      )}
                      <path
                        d={path}
                        fill="none"
                        stroke={colors[j]}
                        vectorEffect="non-scaling-stroke"
                        strokeLinejoin="round"
                        strokeWidth={j ? 2.1 : 2.5}
                        strokeLinecap="round"
                        strokeDasharray={j ? "5 4" : undefined}
                      />
                    </g>
                  );
                })
              );
            })}
          </svg>
          {dates.map(
            (t, k) =>
              (k === 0 ||
                k === period - 1 ||
                (period === 14 ? [3, 6, 9] : [2, 4]).includes(k)) && (
                <small key={t} style={{ left: x(k) + "%" }}>
                  {shortDate(t, true)}
                </small>
              ),
          )}
          {daily.map((r, k) =>
            r.map(
              (p, j) =>
                show[j] &&
                p != null &&
                (k === day || (!daily[k - 1]?.[j] && !daily[k + 1]?.[j])) && (
                  <i
                    key={k + "-" + j}
                    className="endDot"
                    style={{
                      left: x(k) + "%",
                      top: y(p) + "%",
                      background: colors[j],
                    }}
                  />
                ),
            ),
          )}
          {cursor !== null && (
            <>
              <div className="hoverline" style={{ left: x(day) + "%" }} />
              <div
                role="status"
                className="tip"
                style={
                  day >= period / 2
                    ? { right: 100 - x(day) + "%" }
                    : { left: x(day) + "%" }
                }
              >
                <strong>{shortDate(dates[day], true)} · UTC</strong>
                {lines.map((l, j) => (
                  <div key={l}>
                    <span>{l}</span>
                    <Price n={daily[day][j]} />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="no-chart">
          {loading ? "Loading daily prices…" : "No history in this period"}
        </div>
      )}
      <div className="averages">
        <span>
          {period}d avg. buyout{" "}
          <Price
            n={mean(
              points
                .filter(
                  (p) => p[0] >= (Math.floor(at / H) - period * 24 + 1) * H,
                )
                .map((p) => p[1]),
            )}
          />
        </span>
        <span>
          Avg. market{" "}
          <Price n={mean(daily.flatMap((r) => (r[1] ? [r[1]] : [])))} />
        </span>
      </div>
      {(!points.length || !q.daily.length) && (
        <p className="small">
          {!points.length
            ? loading
              ? "Loading hourly buyouts…"
              : "Hourly buyout history unavailable."
            : "Market value history unavailable."}
        </p>
      )}
    </div>
  );
}
export function best(slots: Slot[], sell: boolean) {
  return slots
    .filter(
      (s) =>
        s.consistent && (sell ? s.delta > 0 && (s.sold || 0) > 0 : s.delta < 0),
    )
    .sort((a, b) => (sell ? b.delta - a.delta : a.delta - b.delta))[0];
}
export const when = (s: Slot) => days[s.day].slice(0, 3) + " " + hour(s.hour);
export function Windows({
  slots,
  quest,
  plan,
}: {
  slots: Slot[];
  quest: boolean;
  plan: (s: Slot, sell: boolean) => void;
}) {
  return (
    <div className="timing">
      <div className="row split">
        <h3>Trading windows</h3>
        <span className="meta">
          <Clock3 size={14} /> Oslo time
        </span>
      </div>
      <div className="windows">
        {[false, true].map((sell) => {
          const s = best(slots, sell);
          if (quest && sell) return null;
          return (
            <button
              key={String(sell)}
              className={"window " + (sell ? "sell" : "buy")}
              disabled={!s}
              onClick={() => s && plan(s, sell)}
            >
              <span>
                {sell ? <TrendingUp size={18} /> : <TrendingDown size={18} />}{" "}
                Best {sell ? "sell" : "buy"}
              </span>
              {s ? (
                <>
                  <strong>
                    {days[s.day]} <b>{hour(s.hour)}</b>
                  </strong>
                  <small>{signed(s.delta)} vs. usual</small>
                </>
              ) : (
                <small>No repeated pattern</small>
              )}
            </button>
          );
        })}
      </div>
      <p className="small">
        Based on two weeks of trend-adjusted prices within one hour of each
        time.{" "}
        {quest ? "Track individual materials to sell." : "Sales are estimated."}
      </p>
    </div>
  );
}
