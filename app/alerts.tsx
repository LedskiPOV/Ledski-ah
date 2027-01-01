"use client";
import { useState, useEffect } from "react";
import {
  BellRing,
  Bell,
  Smartphone,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";
import {
  byId,
  standard,
  signal,
  reference,
  time,
  shortDate,
  type Rule,
  type Hit,
  type Item,
  type History,
} from "../lib/market";
import { InstallApp, isAppleMobile, isInstalled } from "./install";
import { Price, Icon } from "./visual";
import type { Shared } from "./plan";

export function EditRule({
  it,
  current,
  price,
  close,
  commit,
}: {
  it: Item;
  current?: Rule;
  price?: number | null;
  close: () => void;
  commit: (r?: Rule) => void;
}) {
  const [rule, set] = useState<Rule>(
    current || { ...standard, sell: !it.quest },
  );
  const [fixed, mode] = useState(!!(current?.low || current?.high));
  const [low, lo] = useState(current?.low ? String(current.low / 10000) : "");
  const [high, hi] = useState(
    current?.high ? String(current.high / 10000) : "",
  );
  const toPrice = (s: string) =>
    Math.round(Number(s.replace(",", ".")) * 10000);
  const a = toPrice(low),
    b = toPrice(high);
  const valid =
    (rule.buy || rule.sell) &&
    (fixed
      ? (!rule.buy || a > 0) &&
        (!rule.sell || b > 0) &&
        (!rule.buy || !rule.sell || a < b)
      : rule.pct >= 1 && rule.pct <= 99);
  return (
    <div className="scrim" onClick={close}>
      <section
        className="modal panel inset"
        role="dialog"
        aria-modal="true"
        aria-label="Price alert"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row split">
          <h2>Price alert</h2>
          <button className="bare" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        <div className="line">
          <Icon i={it} />
          <span className="grow">
            <strong>{it.name}</strong>
            <small>
              {it.quest ? "Material cost per reward" : "Min buyout"}{" "}
              <Price n={price} />
            </small>
          </span>
        </div>
        <div className="segment wide">
          <button className={!fixed ? "on" : ""} onClick={() => mode(false)}>
            14-day average
          </button>
          <button className={fixed ? "on" : ""} onClick={() => mode(true)}>
            Gold targets
          </button>
        </div>
        <div className="form">
          {!fixed && (
            <label>
              Price difference (%)
              <input
                type="number"
                min={1}
                max={99}
                inputMode="decimal"
                value={rule.pct || ""}
                onChange={(e) => set({ ...rule, pct: +e.target.value })}
              />
            </label>
          )}
          <label>
            <input
              type="checkbox"
              checked={rule.buy}
              onChange={(e) => set({ ...rule, buy: e.target.checked })}
            />
            {fixed
              ? "Buy at or below (g)"
              : "Buy " + rule.pct + "% below average"}
            {fixed && (
              <input
                placeholder="0.4500"
                disabled={!rule.buy}
                value={low}
                inputMode="decimal"
                onChange={(e) => lo(e.target.value)}
              />
            )}
          </label>
          {!it.quest && (
            <label>
              <input
                type="checkbox"
                checked={rule.sell}
                onChange={(e) => set({ ...rule, sell: e.target.checked })}
              />
              {fixed
                ? "Sell at or above (g)"
                : "Sell " + rule.pct + "% above average"}
              {fixed && (
                <input
                  placeholder="0.8500"
                  disabled={!rule.sell}
                  value={high}
                  inputMode="decimal"
                  onChange={(e) => hi(e.target.value)}
                />
              )}
            </label>
          )}
        </div>
        <p className="small">
          {fixed
            ? "Enter prices in gold. 0.1250 is 12s 50c. Buy must be lower than sell."
            : "Compared with the 14-day mean of hourly lowest prices. At least 48 scans across 7 days are required."}{" "}
          {it.quest
            ? "Rewards are bound. Sell alerts are available on their materials."
            : ""}
        </p>
        <button
          className="primary wide"
          disabled={!valid}
          onClick={() =>
            commit({
              buy: rule.buy,
              sell: rule.sell,
              pct: fixed ? 15 : rule.pct,
              ...(fixed && rule.buy ? { low: a } : {}),
              ...(fixed && rule.sell ? { high: b } : {}),
            })
          }
        >
          <Bell size={17} /> Save alert
        </button>
        {current && (
          <button className="remove wide" onClick={() => commit()}>
            Remove from watchlist
          </button>
        )}
      </section>
    </div>
  );
}
export function Device({
  compact = false,
  publicKey,
  market,
  profile,
}: {
  compact?: boolean;
  profile: string;
  publicKey: string;
  market: string;
}) {
  const [state, set] = useState("checking"),
    [msg, say] = useState("");
  useEffect(() => {
    if (isAppleMobile() && !isInstalled()) {
      set("install");
      return;
    }
    if (
      !(
        "Notification" in window &&
        "serviceWorker" in navigator &&
        "PushManager" in window
      )
    ) {
      set("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      set("denied");
      return;
    }
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        const enabled = localStorage.getItem("deviceEnabled");
        const matches = enabled === profile;
        set(sub && matches && Notification.permission === "granted" ? "on" : "off");
      })
      .catch(() => set("unsupported"));
  }, [profile]);
  const change = async (test = false) => {
    const disable = state === "on" && !test;
    try {
      say("");
      set("working");
      if (!disable) {
        const auth = await Notification.requestPermission();
        if (auth !== "granted") {
          set(auth === "denied" ? "denied" : "off");
          return;
        }
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      const device =
        localStorage.getItem("ledskiDevice") || crypto.randomUUID();
      localStorage.setItem("ledskiDevice", device);
      if (!sub && !disable) {
        const key = Uint8Array.from(
          atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")),
          (c) => c.charCodeAt(0),
        );
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
      }
      const res = await fetch("/api/device?market=" + market, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "X-Ledski-Profile": profile,
        },
        body: JSON.stringify({
          device,
          sub: disable ? null : sub,
          test: !disable,
        }),
      });
      if (!res.ok) throw Error();
      if (disable) {
        if (sub) await sub.unsubscribe();
        localStorage.removeItem("deviceEnabled");
      } else localStorage.setItem("deviceEnabled", profile);
      set(disable ? "off" : "on");
      say(
        disable ? "Push notifications turned off." : "Test notification sent.",
      );
    } catch {
      set(state);
      say(
        "Could not change notifications. Check your device permission and try again.",
      );
    }
  };
  if (compact && state === "on")
    return <small className="mint" role="status">Notifications enabled on this device</small>;
  return (
    <div className={compact ? "device-setup" : "panel inset"}>
      {!compact && <div className="row">
        <Smartphone size={21} />
        <h2>Device notifications</h2>
      </div>}
      <p className="small">
        {state === "install"
          ? "Add Ledski AH to your Home Screen first. Open the new icon to enable notifications."
          : state === "denied"
            ? "Allow notifications for Ledski AH in your device settings."
            : state === "unsupported"
              ? "Web Push is unavailable in this browser. On iPhone, open the app from your Home Screen."
              : compact
                ? "Enable notifications on this device to receive reminders. This sends a test."
                : "Enable push for sell reminders, purchase reminders and price alerts. Turn on reminders in each kit. Starred items send a new alert when prices cross your threshold again."}
      </p>
      {state === "install" && <InstallApp />}
      {["on", "off", "working"].includes(state) && (
        <div className="row">
          <button
            className={state === "on" ? "soft" : "primary"}
            disabled={!publicKey || state === "working"}
            onClick={() => change()}
          >
            <BellRing size={16} />
            {state === "on"
              ? "Turn off"
              : state === "working"
                ? "Connecting…"
                : "Enable notifications"}
          </button>
          {state === "on" && (
            <button className="soft" onClick={() => change(true)}>
              Send test
            </button>
          )}
        </div>
      )}
      {!publicKey && state === "off" && (
        <p className="small">Push setup unavailable on this host.</p>
      )}
      {msg && (
        <p role="status" className="small">
          {msg}
        </p>
      )}
    </div>
  );
}
export function Alerts({
  profile,
  loginAvailable,
  p,
  snap,
  open,
  hist,
  edit,
  events,
  publicKey,
  last,
  browse,
  stale,
}: Shared & {
  profile: string;
  loginAvailable: boolean;
  hist: Record<number, History>;
  edit: (i: Item) => void;
  events: Hit[];
  publicKey: string;
  last: number;
  browse: () => void;
  stale: boolean;
}) {
  const guest = profile === "guest";
  const ids = Object.keys(p.watch).map(Number);
  return (
    <div className="columns">
      <section className="panel inset">
        <div className="row split">
          <h2>Watchlist</h2>
          <button className="soft" onClick={browse}>
            <Star size={16} /> Track items
          </button>
        </div>
        <p className="small">
          Buy and sell signals default to ±15% of the 14-day average. Choose an
          item’s settings to change the rule.
        </p>
        {ids.length === 0 && (
          <div className="empty">
            <img className="mascot" src="/pepe-bell.webp" alt="" />
            <h3>No items tracked yet</h3>
            <p>Tap a star in Market to track an item.</p>
          </div>
        )}
        {ids.map((id) => {
          const it = byId[id],
            q = snap.quotes[id],
            rule = p.watch[id],
            avg = reference(hist[id]?.points || []);
          const status = !stale && signal(rule, q?.ask, avg, !!it.quest);
          return (
            <div className="line" key={id}>
              <button className="identity grow" onClick={() => open(it)}>
                <Icon i={it} />
                <span>
                  <strong>{it.name}</strong>
                  <small>
                    {rule.buy && (
                      <>
                        Buy{" "}
                        {rule.low ? (
                          <Price n={rule.low} />
                        ) : (
                          "−" + rule.pct + "%"
                        )}
                      </>
                    )}
                    {rule.sell && rule.buy ? " · " : ""}
                    {rule.sell && (
                      <>
                        Sell{" "}
                        {rule.high ? (
                          <Price n={rule.high} />
                        ) : (
                          "+" + rule.pct + "%"
                        )}
                      </>
                    )}
                  </small>
                </span>
              </button>
              <span className="right">
                <Price n={q?.ask} />
                <small
                  className={status === "buy" ? "mint" : status ? "rose" : ""}
                >
                  {status
                    ? status === "buy"
                      ? "Buy signal"
                      : "Sell signal"
                    : !avg && !rule.high && !rule.low
                      ? "Awaiting history"
                      : "Watching"}
                </small>
              </span>
              <button
                className="bare"
                aria-label={"Edit " + it.name}
                onClick={() => edit(it)}
              >
                <SlidersHorizontal size={18} />
              </button>
            </div>
          );
        })}
        {!guest && last > 0 && (
          <p className="small">
            Last monitored scan · {shortDate(last)} {time(last)} Oslo
          </p>
        )}
      </section>
      {guest ? (
        <aside>
          <div className="panel inset">
            <div className="row">
              <BellRing size={21} />
              <h2>{loginAvailable ? "Sync and price alerts" : "Guest watchlist"}</h2>
            </div>
            <p className="small">
              Guest kits and lists stay in this browser.{" "}
              {loginAvailable
                ? "Sign in to sync a separate set of lists across devices and get price alerts and purchase reminders."
                : "Check your starred items here. Account sync and notifications are currently unavailable."}
            </p>
            {loginAvailable && (
              <a className="primary" href="/auth/login">
                Sign in with Discord
              </a>
            )}
          </div>
        </aside>
      ) : (
        <aside>
          <Device
            key={profile}
            publicKey={publicKey}
            market={snap.key}
            profile={profile}
          />
          <p className="small">
            Hourly checks run at half past the hour.{" "}
            Unstar an item to stop tracking it.
          </p>
          <div className="panel inset">
            <h2>Recent alerts</h2>
            {!events.length && (
              <p className="small">Price crossings will appear here.</p>
            )}
            {events.map((e) => (
              <button
                className="line"
                key={e.id + "-" + e.at + "-" + e.kind}
                onClick={() => open(byId[e.id])}
              >
                <Icon i={byId[e.id]} />
                <span className="grow">
                  <strong>{byId[e.id].name}</strong>
                  <small>
                    {shortDate(e.at)} · {time(e.at)} Oslo
                  </small>
                </span>
                <span className="right">
                  <Price n={e.price} />
                  <small className={e.kind === "buy" ? "mint" : "rose"}>
                    {e.kind === "buy" ? "Buy" : "Sell"}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}
