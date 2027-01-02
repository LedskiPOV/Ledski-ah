"use client";
import { useState, useEffect, useMemo, useRef } from "react";
import {
  ChartNoAxesCombined,
  TrendingUp,
  Bell,
  Star,
  Backpack,
  ShoppingBasket,
  RefreshCw,
  Globe2,
  Search,
  ArrowUpDown,
  Plus,
  Check,
  ChevronLeft,
  Settings2,
  X,
  Info,
} from "lucide-react";
import {
  markets,
  byId,
  items,
  empty,
  defaultKey,
  standard,
  reference,
  time,
  shortDate,
  H,
  pct,
  type Rule,
  type History,
  type Item,
  type Prefs,
  type Snapshot,
  type Hit,
} from "../lib/market";
import { consumable } from "../lib/invest";
import { PushSettings } from "./reminder";
import { premium } from "../lib/economy";
import { PriceCheck } from "./economy";
import { Recipes } from "./professions";
import { breakdown } from "../lib/basket";
import { timing, type Slot } from "../lib/timing";
import {
  Price,
  Icon,
  subtitle,
  Chart,
  Windows,
  Drop,
  Spark,
  signed,
  matLinks,
} from "./visual";
import {
  Compare,
  Planner,
  Bag,
  UsedBy,
  type Shared,
  type Selection,
} from "./plan";
import { EditRule, Alerts } from "./alerts";
import { Account, DiscordAccess, Session, type AccountState } from "./account";
import { CharacterButton, CharacterPicker, Dialog, Welcome } from "./character";
import { kitDefaults, presetById, type Preset } from "../lib/kits";

const tabs = ["Market", "Profit", "Raid list", "Alerts"];
const icons = [ChartNoAxesCombined, TrendingUp, ShoppingBasket, Bell];
const categories = [...new Set(items.map((i) => i.category))];
const alias: Record<number, string> = {
  10646: "sapper gsc",
  13452: "mongoose",
  13457: "gfpp",
  13456: "gfrop",
  13458: "gnpp",
  13459: "gspp",
  13461: "gapp",
  3387: "lip",
  5634: "fap",
  8410: "roids",
  13442: "mrp",
  13506: "petri",
  13512: "flask sp",
  12460: "frostmaul",
  12451: "winterfall",
  8412: "scorpok assey",
};
const text = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const searchable = items.map((i) => ({
  i,
  name: text(i.name),
  more: text(
    [i.id, i.effect, alias[i.id], ...matLinks[i.id].map((it) => it.name)].join(
      " ",
    ),
  ),
}));
function Detail({
  it,
  open,
  snap,
  h,
  p,
  save,
  edit,
  plan,
  ready,
  notify,
  back,
}: {
  it: Item;
  h?: History;
  edit: (i: Item) => void;
  plan: (s: Slot, b: boolean) => void;
  ready: boolean;
  notify: (s: string) => void;
  back: () => void;
} & Shared) {
  const q = snap.quotes[it.id],
    tracking = !!p.watch[it.id],
    inList = p.bag[it.id];
  const [draft, setDraft] = useState<{ n: number; mode: number }>();
  const n = draft?.n ?? (inList || 1);
  const mode = draft?.mode ?? (it.quest ? 1 : (p.modes?.[it.id] ?? 0));
  const slots = useMemo(() => timing(h?.points || []), [h]);
  const [showCost, setCost] = useState(false);
  const [warning, warn] = useState<ReturnType<typeof premium>>();
  const add = (confirmed?: number) => {
    const diff = mode === 0 && !confirmed && premium(snap, it.id, n);
    if (diff) return warn(diff);
    warn(undefined);
    const id = confirmed ?? it.id;
    const bag = { ...p.bag }, modes = { ...p.modes };
    if (id !== it.id) {
      delete bag[it.id];
      delete modes[it.id];
    }
    bag[id] = id === it.id ? n : Math.max(n, bag[id] || 0);
    modes[id] = mode;
    save({ ...p, bag, modes });
    setDraft(undefined);
    notify("Raid list updated · " + bag[id] + " × " + byId[id].name);
  };
  const diff = pct(q.ask, q.open);
  const normal = reference(h?.points ?? []);
  const versus = pct(q.ask, normal);
  return (
    <section className="panel detail">
      {warning && <PriceCheck difference={warning} close={() => warn(undefined)} choose={add} />}
      <div className="mobileback">
        <button onClick={back}>
          <ChevronLeft size={18} /> Market
        </button>
      </div>
      <div className="headItem">
        <div className="identity">
          <Icon i={it} big />
          <div className="grow">
            <h2>
              <a
                href={
                  it.quest
                    ? "https://questing.wiki/wow-forever/quests/" +
                      it.quest +
                      "/"
                    : "https://umbralmarket.com/forever/item/" + it.id
                }
                target="_blank"
                rel="noreferrer"
              >
                {it.name}
              </a>
            </h2>
            <small>
              {it.category === "Materials" ? subtitle(it) : it.effect}
            </small>
          </div>
          <button
            className={"bare bell " + (tracking ? "lit" : "")}
            aria-label="Configure price alert"
            title="Configure price alert"
            disabled={!ready}
            onClick={() => edit(it)}
          >
            <Bell size={20} fill={tracking ? "currentColor" : "none"} />
          </button>
        </div>
        <div className="stats">
          <div>
            <small>{it.quest ? "Cost per reward" : "Min buyout"}</small>
            <strong>
              <Price n={q.ask} />
            </strong>
            {q.live && <small>Your scan {time(q.live)}</small>}
          </div>
          <div>
            <small>Market value</small>
            <strong>
              <Price n={q.mkt} />
            </strong>
          </div>
          <div>
            <small>24h change</small>
            <strong
              className={diff == null ? "muted" : diff >= 0 ? "mint" : "rose"}
            >
              {diff == null ? "—" : signed(diff)}
            </strong>
          </div>
        </div>
        {versus !== null && normal && Date.now() - snap.at <= 2 * H && (
          <div className="benchmark">
            <span>
              {Math.abs(versus) < 0.05
                ? "At the 14-day average"
                : Math.abs(versus).toFixed(1) +
                  "% " +
                  (versus < 0 ? "below" : "above") +
                  " the 14-day average"}
            </span>
            <Price n={normal} />
          </div>
        )}
        {it.quest && (
          <p className="small">
            Bound reward · prices reflect the materials per item.
          </p>
        )}
      </div>
      <div className="detailtabs">
        <button
          className={!showCost ? "active" : ""}
          onClick={() => setCost(false)}
        >
          Price trends
        </button>
        <button
          className={showCost ? "active" : ""}
          onClick={() => setCost(true)}
        >
          {it.quest
            ? "Quest materials"
            : it.category === "Materials"
              ? "Uses & cost"
              : it.craft
                ? "Buy vs. craft"
                : "Shopping cost"}
        </button>
      </div>
      {!showCost ? (
        <>
          <Chart
            q={q}
            points={h?.points || []}
            at={snap.at}
            quest={!!it.quest}
            loading={!h}
          />
          <Windows slots={slots} quest={!!it.quest} plan={plan} />
        </>
      ) : (
        <>
          <UsedBy it={it} open={open} />
          <Compare
            it={it}
            n={n}
            change={(n) => setDraft({ n, mode })}
            mode={mode}
            setMode={(mode) => setDraft({ n, mode })}
            open={open}
            snap={snap}
          />
        </>
      )}
      <div className="actions">
        <button className="soft" disabled={!ready} onClick={() => edit(it)}>
          {tracking ? <Settings2 size={17} /> : <Bell size={17} />}
          {tracking ? "Edit alert" : "Set alert"}
        </button>
        <button
          className="primary"
          disabled={!ready}
          onClick={() => (showCost ? add() : setCost(true))}
        >
          {inList ? <Check size={18} /> : <Plus size={18} />}
          {showCost
            ? inList
              ? "Update list"
              : "Add to raid list"
            : inList
              ? "Edit raid list"
              : "Plan quantity"}
        </button>
      </div>
      <div className="fine">
        {!it.quest && (
          <span>
            {q.qty?.toLocaleString("en-GB") ?? "No"} listed ·{" "}
            {q.sold?.toLocaleString("en-GB") ?? "—"} sold est. (24h)
          </span>
        )}
        <a
          href="https://umbralmarket.com/forever"
          target="_blank"
          rel="noreferrer"
        >
          Data by Umbral Market
        </a>
      </div>
    </section>
  );
}
async function load(url: string, init?: RequestInit) {
  const res = await fetch(url, { cache: "no-store", ...init });
  if (!res.ok) throw Error("Request failed");
  return res.json() as Promise<any>;
}
export default function Page() {
  return (
    <Session>
      {(session) => <Companion key={session.profile} {...session} />}
    </Session>
  );
}

function Companion({ profile, loginAvailable }: AccountState) {
  const guest = profile === "guest";
  const suffix = "." + profile;
  const revisions = useRef<Record<string, number>>({});
  const localKey = "ledski.guest.";
  const [character, setCharacter] = useState<Preset>();
  const [switching, switchCharacter] = useState(false);
  const featured = useMemo(
    () => (character ? kitDefaults(character).items : {}),
    [character],
  );
  const [market, setMarket] = useState(defaultKey),
    [tab, setTab] = useState(0),
    [it, select] = useState(items[0]),
    [focus, show] = useState(false);
  const [draft, edit] = useState<Item | null>(null),
    [group, choose] = useState(0),
    [cat, category] = useState("All categories"),
    [query, search] = useState(""),
    [sort, order] = useState("Featured");
  const [sel, setSel] = useState<Selection>({
    day: 2,
    hour: 14,
    sell: false,
    mode: "Week ahead",
  });
  const [snap, display] = useState<Snapshot | null>(null),
    [hist, fill] = useState<Record<number, History>>({});
  const [p, update] = useState<Prefs>(empty),
    [ready, enable] = useState(false),
    [events, log] = useState<Hit[]>([]),
    [last, checked] = useState(0),
    [pub, key] = useState("");
  const [refresh, reload] = useState(0),
    [busy, spin] = useState(true),
    [error, fail] = useState(""),
    [msg, say] = useState(""),
    [now, clock] = useState(0);
  const pending = useRef(Promise.resolve()),
    count = useRef(0),
    table = useRef<HTMLDivElement>(null);
  const [info, explain] = useState(false);
  const [hydrated, hydrate] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const k =
      params.get("market") ||
      localStorage.getItem("ledskiHouse" + suffix) ||
      defaultKey;
    if (markets.some((m) => m.key === k)) setMarket(k);
    const previous = presetById.get(
      localStorage.getItem("ledskiSpec" + suffix) || "",
    );
    if (previous) {
      setCharacter(previous);
      select(byId[previous.elixirs[0] || previous.food]);
    }
    if (params.get("tab") === "raid") setTab(2);
    if (params.get("tab") === "alerts") setTab(3);
    if (params.get("tab") === "profit" || params.get("tab") === "planner") setTab(1);
    const tabName = params.get("tab");
    if (tabName === "invest" || tabName === "history") {
      setTab(1);
      setSel(s => ({ ...s, section: tabName === "invest" ? "Invest" : "History" }));
    }
    const id = Number(params.get("item"));
    if (byId[id]) {
      select(byId[id]);
      show(true);
    }
    clock(Date.now());
    hydrate(true);
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    let t = Math.floor((Date.now() - 25 * 60000) / H);
    const tick = () => {
      const d = Date.now();
      clock(d);
      const slot = Math.floor((d - 25 * 60000) / H);
      if (t !== slot && document.visibilityState === "visible") {
        t = slot;
        reload((v) => v + 1);
      }
    };
    const sync = () => {
      if (document.visibilityState === "visible") reload((v) => v + 1);
    };
    const interval = setInterval(tick, 60000);
    document.addEventListener("visibilitychange", sync);
    if (!guest) window.addEventListener("focus", sync);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => say(""), 3600);
    return () => clearTimeout(t);
  }, [msg]);
  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem("ledskiHouse" + suffix, market);
    display(null);
    fill({});
    update(empty);
    enable(false);
    log([]);
    checked(0);
    edit(null);
    count.current++;
  }, [market, hydrated]);
  useEffect(() => {
    if (!hydrated) return;
    let mounted = true;
    spin(true);
    fail("");
    const n = count.current;
    const prefs = pending.current
      .then(() =>
        guest
          ? {
              prefs:
                JSON.parse(localStorage.getItem(localKey + market) || "null") ||
                empty,
              publicKey: "",
              events: [],
              lastCheck: 0,
              revision: 0,
            }
          : load("/api/preferences?market=" + market, {
              headers: { "X-Ledski-Profile": profile },
            }),
      )
      .then((r) => {
        if (!mounted) return;
        log(r.events || []);
        key(r.publicKey);
        checked(r.lastCheck || 0);
        // A quantity commits on blur. Leave open editors on their original revision.
        const editing = document.querySelector('dialog[open], [role="dialog"], .stepper input:focus');
        if (count.current === n && (!ready || !editing)) {
          revisions.current[market] = r.revision;
          update(r.prefs);
          enable(true);
        }
      })
      .catch(() => {
        if (mounted) fail("Lists are unavailable. Refresh to reconnect.");
      });
    const tick = load("/api/market?market=" + market)
      .then((r) => {
        if (mounted) {
          display(r);
          clock(Date.now());
        }
      })
      .catch(() => {
        if (mounted) fail("Could not reach the auction house. Try refreshing.");
      });
    Promise.all([prefs, tick]).finally(() => {
      if (mounted) spin(false);
    });
    return () => {
      mounted = false;
    };
  }, [market, refresh, hydrated]);
  const save = (next: Prefs) => {
    if (!ready) {
      say("Waiting for your lists.");
      return;
    }
    if (Object.keys(next.watch).length > 36) {
      say("Watchlist full. Remove an alert to track another item.");
      return;
    }
    update(next);
    const v = ++count.current;
    if (guest) {
      try {
        localStorage.setItem(localKey + market, JSON.stringify(next));
      } catch {
        say("Browser storage is full or disabled. Changes won’t be saved.");
      }
      return;
    }
    pending.current = pending.current
      .then(async () => {
        const result = await load("/api/preferences?market=" + market, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "X-Ledski-Profile": profile,
            "X-Ledski-Revision": String(revisions.current[market]),
          },
          body: JSON.stringify(next),
        });
        revisions.current[market] = result.revision;
      })
      .catch(() => {
        if (v === count.current) {
          say(
            "Couldn’t save. Reloading the latest list. Please retry your change.",
          );
          reload((v) => v + 1);
        }
      });
  };
  const tracked = Object.keys(p.watch).map(Number);
  const planner = useMemo(() => {
    if (sel.section === "History") return [];
    if (sel.section === "Invest") return items.filter(consumable).map(i => i.id);
    const bagIds = Object.keys(p.bag).map(Number);
    const mats = snap
      ? breakdown(snap.quotes, p.bag, p.modes, p.professions ?? {})
          .lines.filter((l) => !l.vendor)
          .map((l) => l.it.id)
      : [];
    return [
      ...new Set([
        ...Object.keys(p.watch).map(Number),
        ...bagIds,
        it.id,
        ...mats,
        ...Object.keys(featured).map(Number),
        ...items.slice(0, 22).map((i) => i.id),
      ]),
    ];
  }, [p, it, snap, featured, sel.section]);
  const wanted =
    tab === 1 ? planner : tab === 3 ? tracked : tab === 0 ? [it.id] : [];
  const sig = wanted.join(",");
  useEffect(() => {
    if (!snap || snap.key !== market) return;
    let active = true;
    (async () => {
      for (const id of wanted) {
        if (!active) break;
        if (hist[id]?.at === snap.at && hist[id]?.points.length) continue;
        const val = await load(
          "/api/history?market=" + market + "&id=" + id,
        ).catch(() => ({ at: snap.at, points: [] }));
        if (active && val.at === snap.at) fill((h) => ({ ...h, [id]: val }));
        else if (active && val.at > snap.at) {
          reload((x) => x + 1);
          break;
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [snap?.at, market, sig, refresh]);
  const commit = (i: Item, r?: Rule) => {
    const watch = { ...p.watch };
    if (r) watch[i.id] = r;
    else delete watch[i.id];
    edit(null);
    say(r ? "Tracking " + i.name : "Stopped tracking " + i.name);
    save({ ...p, watch });
  };
  const browse = () => {
    setTab(0);
    show(false);
    search("");
    choose(0);
    category("All categories");
    window.scrollTo(0, 0);
  };
  const open = (i: Item) => {
    select(i);
    show(true);
    setTab(0);
    if (window.innerWidth <= 920 || window.scrollY > 150) window.scrollTo(0, 0);
  };
  const change = (j: number) => {
    setTab(j);
    show(false);
    window.scrollTo(0, 0);
  };
  const plan = (s: Slot, sell: boolean) => {
    setSel({ day: s.day, hour: s.hour, mode: "Pick a time", sell, guide: true });
    change(1);
  };
  const rows = useMemo(() => {
    const needle = text(query);
    const found = searchable
      .filter(({ i, name, more }) => {
        if (
          (group === 1 && !p.watch[i.id]) ||
          (group === 2 && i.category !== "Materials" && i.id !== 10507)
        )
          return false;
        // Preserve access to existing saved lists and watches for the old item.
        if (i.id === 5206 && !p.watch[i.id] && !p.bag[i.id]) return false;
        if (cat !== "All categories" && i.category !== cat) return false;
        if (
          !needle &&
          group === 0 &&
          i.category === "Materials" &&
          cat !== "Materials"
        )
          return false;
        return !needle || name.includes(needle) || more.includes(needle);
      })
      .map((x) => x.i);
    if (!snap) return found;
    const value = (i: Item) => {
      const q = snap.quotes[i.id];
      return sort.includes("24h") ? pct(q.ask, q.open) : q.ask;
    };
    if (sort === "Name") found.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort !== "Featured")
      found.sort((a, b) => {
        const l = value(a),
          r = value(b);
        return l == null
          ? 1
          : r == null
            ? -1
            : (l - r) *
              (sort === "Lowest price" || sort === "24h drops" ? 1 : -1);
      });
    else if (needle)
      found.sort(
        (a, b) =>
          Number(text(b.name).includes(needle)) -
          Number(text(a.name).includes(needle)),
      );
    else if (group === 0)
      found.sort((a, b) => Number(!!featured[b.id]) - Number(!!featured[a.id]));
    return found;
  }, [group, cat, query, p, snap, sort, featured]);
  useEffect(() => {
    if (table.current) table.current.scrollTop = 0;
  }, [group, cat, query, sort]);
  const stale = !!snap && now - snap.at > 2 * H;
  const currentHistory = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(hist).filter(([, h]) => h.at === snap?.at),
      ),
    [hist, snap?.at],
  );
  const shared = { snap: snap!, p, save, open };
  const pickSpec = (value: Preset) => {
    localStorage.setItem("ledskiSpec" + suffix, value.id);
    setCharacter(value);
    switchCharacter(false);
    if (switching || !focus) {
      select(byId[value.elixirs[0] || value.food]);
      show(false);
      if (table.current) table.current.scrollTop = 0;
    }
  };
  if (!hydrated)
    return <main className="welcome" aria-label="Loading Ledski Auction House" />;
  const discord = <DiscordAccess profile={profile} loginAvailable={loginAvailable} />;
  if (!character)
    return (
      <Welcome choose={pickSpec} discord={discord}>
        <Account profile={profile} loginAvailable={loginAvailable} />
      </Welcome>
    );
  return (
    <PushSettings.Provider value={{ market, profile, publicKey: pub, loginAvailable }}>
    <Recipes.Provider key={market} value={{
      book: p.professions ?? {}, ready,
      save: (professions) => save({ ...p, professions }),
    }}>
      <header>
        <div className="container header">
          <button
            className="brand"
            aria-label="Ledski Auction House"
            onClick={browse}
          >
            <img src="/pepe-elixir.webp" alt="" />
            <span>
              Ledski<small>Auction House</small>
            </span>
          </button>
          <nav>
            {tabs.map((label, j) => {
              const I = icons[j];
              return (
                <button
                  key={j}
                  className={tab === j ? "current" : ""}
                  onClick={() => {
                    if (j === 1) setSel({ ...sel, guide: false, section: undefined });
                    change(j);
                  }}
                >
                  <I size={19} />
                  {label}
                  {j === 2 && !!Object.keys(p.bag).length && (
                    <sup>{Object.keys(p.bag).length}</sup>
                  )}
                </button>
              );
            })}
          </nav>
          <div className="character-tools row">
            {discord}
            <CharacterButton
              preset={character}
              change={() => switchCharacter(true)}
            />
            <div className="realm">
              <Globe2 size={16} />
              <Drop
                label="Auction house"
                value={market}
                set={(v) => {
                  setMarket(v);
                  show(false);
                }}
              >
                {markets.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </Drop>
            </div>
          </div>
        </div>
      </header>
      {switching && (
        <Dialog
          title="Change class and spec"
          close={() => switchCharacter(false)}
          styleName="switcher"
        >
          <CharacterPicker current={character} choose={pickSpec} />
        </Dialog>
      )}
      <main className={"container " + (focus && tab === 0 ? "focused" : "")}>
        <div className="title">
          <div>
            <h1>
              {
                ["Auction House", "Profit", "Raid list", "Price alerts"][
                  tab
                ]
              }
            </h1>
            <button
              aria-label="About this app and pricing"
              onClick={() => explain(true)}
            >
              <Info size={17} />
            </button>
          </div>
          <div className="status">
            <span
              data-short={
                snap
                  ? (stale ? "Stale · " : "") + time(snap.at) + " Oslo"
                  : busy
                    ? "Updating…"
                    : "Unavailable"
              }
              className={stale || error ? "bad" : ""}
            >
              <i />
              {snap
                ? (stale ? "Stale · " + shortDate(snap.at) + " " : "Updated ") +
                  time(snap.at) +
                  " Oslo"
                : busy
                  ? "Updating…"
                  : "Unavailable"}
            </span>
            <button
              onClick={() => reload((x) => x + 1)}
              aria-label="Refresh prices"
              disabled={busy}
            >
              <RefreshCw size={16} className={busy ? "spin" : ""} />
            </button>
          </div>
        </div>
        {error && (
          <div className="notice">
            {error}{" "}
            <button onClick={() => reload((x) => x + 1)}>Refresh</button>
          </div>
        )}
        {stale && (
          <div className="notice">
            This snapshot is over two hours old. Current trading signals are
            paused.
          </div>
        )}
        {!snap || snap.key !== market ? (
          <div className="panel wait">
            {busy ? (
              <>
                <RefreshCw className="spin" />
                Loading auction prices…
              </>
            ) : (
              "No auction data available."
            )}
          </div>
        ) : tab === 0 ? (
          <div className="columns market">
            <section className="panel listings">
              <div className="list-tabs tabs">
                {["All items", "Watchlist", "Materials"].map((v, j) => (
                  <button
                    key={v}
                    className={group === j ? "active" : ""}
                    onClick={() => {
                      choose(j);
                      category("All categories");
                      search("");
                    }}
                  >
                    {j === 1 && <Star size={15} />}
                    {v}
                    {j === 1 && !!tracked.length && <sup>{tracked.length}</sup>}
                  </button>
                ))}
              </div>
              <div className="toolbar">
                <label className="search">
                  <Search size={18} />
                  <input
                    type="search"
                    placeholder="Search…"
                    aria-label="Search items"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                {group !== 2 ? (
                  <Drop label="Category" value={cat} set={category}>
                    <option>All categories</option>
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </Drop>
                ) : null}
                <label className={"sort " + (sort !== "Featured" ? "lit" : "")}>
                  <ArrowUpDown size={17} />
                  <select
                    aria-label="Sort items"
                    value={sort}
                    onChange={(e) => order(e.target.value)}
                  >
                    {[
                      "Featured",
                      "Lowest price",
                      "Highest price",
                      "24h drops",
                      "24h rises",
                      "Name",
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="marketHead">
                <span>Item</span>
                <button
                  onClick={() =>
                    order(
                      sort === "Lowest price"
                        ? "Highest price"
                        : "Lowest price",
                    )
                  }
                >
                  Min buyout
                </button>
                <span>Trend</span>
                <button
                  onClick={() =>
                    order(sort === "24h drops" ? "24h rises" : "24h drops")
                  }
                >
                  24h
                </button>
                <span />
              </div>
              <div className="list-scroll" ref={table}>
                {!rows.length && (
                  <div className="empty">
                    {!query && group === 1 ? (
                      <>
                        <img className="mascot" src="/pepe-bell.webp" alt="" />
                        <h3>Start your watchlist</h3>
                        <p>Tap a star to track prices and set ±15% alerts.</p>
                      </>
                    ) : (
                      <>
                        <img className="mascot" src="/pepe-search.webp" alt="" />
                        <h3>No matches</h3>
                        <button className="gold" onClick={browse}>Clear filters</button>
                      </>
                    )}
                  </div>
                )}
                {rows.map((i) => {
                  const q = snap.quotes[i.id],
                    diff = pct(q.ask, q.open),
                    watch = p.watch[i.id];
                  return (
                    <div
                      className={"entry " + (i.id === it.id ? "selected" : "")}
                      key={i.id}
                    >
                      <button className="pick" onClick={() => open(i)}>
                        <span className="identity">
                          <Icon i={i} />
                          <span className="grow">
                            <strong>
                              {q.live && <i className="scan-dot" role="img" aria-label="Your scan" />}
                              {i.name}
                            </strong>
                            <small>{subtitle(i)}</small>
                          </span>
                        </span>
                        <Price n={q.ask} />
                        <span className="trend">
                          <Spark values={q.s} up={(diff ?? 0) >= 0} />
                        </span>
                        <span
                          className={
                            diff == null ? "muted" : diff >= 0 ? "mint" : "rose"
                          }
                        >
                          {diff == null ? "—" : signed(diff)}
                        </span>
                      </button>
                      <button
                        disabled={!ready}
                        title={
                          watch ? "Stop tracking" : "Track with 15% alerts"
                        }
                        aria-label={(watch ? "Untrack " : "Track ") + i.name}
                        aria-pressed={!!watch}
                        className={"star " + (watch ? "lit" : "")}
                        onClick={() =>
                          commit(
                            i,
                            watch ? undefined : { ...standard, sell: !i.quest },
                          )
                        }
                      >
                        <Star
                          size={18}
                          fill={watch ? "currentColor" : "none"}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="list-foot">
                {rows.length} items <span>24h trends · per unit</span>
              </div>
            </section>
            <Detail
              {...shared}
              key={market + it.id + String(ready)}
              it={it}
              h={hist[it.id]?.at === snap.at ? hist[it.id] : undefined}
              edit={edit}
              plan={plan}
              ready={ready}
              notify={say}
              back={() => show(false)}
            />
          </div>
        ) : tab === 1 ? (
          <>
            <Planner
              {...shared}
              ids={planner}
              sel={sel}
              choose={setSel}
              hist={currentHistory}
              stale={stale}
              now={now}
            />
            <button className="panel plan-kits row" onClick={() => change(2)}>
              <Backpack size={21} className="gold" />
              <span className="grow">
                <strong>Raid kits</strong>
                <small>Plan shopping around your available hours.</small>
              </span>
              <span className="gold">
                {p.kits?.length ? "My kits" : "Get started"}
              </span>
            </button>
          </>
        ) : tab === 2 ? (
          <Bag
            {...shared}
            browse={browse}
            character={character}
            ready={ready}
            notify={say}
          />
        ) : (
          <Alerts
            profile={profile}
            loginAvailable={loginAvailable}
            {...shared}
            hist={currentHistory}
            edit={edit}
            events={events}
            publicKey={pub}
            last={last}
            browse={browse}
            stale={stale}
          />
        )}
        <Account profile={profile} loginAvailable={loginAvailable} />
        <footer>
          <span>WoW Forever · Hourly snapshots</span>
          <div>
            <a
              href="https://www.wowsims.com/forever/"
              target="_blank"
              rel="noreferrer"
            >
              WoWSims Forever
            </a>
            <a
              href="https://auctionhouse.tk.gg/"
              target="_blank"
              rel="noreferrer"
            >
              Auction House
            </a>
            <a
              href="https://umbralmarket.com/forever"
              target="_blank"
              rel="noreferrer"
            >
              Data by Umbral Market
            </a>
          </div>
        </footer>
      </main>
      {draft && (
        <EditRule
          it={draft}
          current={p.watch[draft.id]}
          price={snap?.quotes[draft.id]?.ask}
          close={() => edit(null)}
          commit={(r) => commit(draft, r)}
        />
      )}
      {info && (
        <div className="scrim" onClick={() => explain(false)}>
          <section
            className="panel modal inset"
            role="dialog"
            aria-modal="true"
            aria-label="About Ledski Auction House"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row split">
              <h2>Ledski Auction House</h2>
              <button
                className="bare"
                onClick={() => explain(false)}
                aria-label="Close"
              >
                <X />
              </button>
            </div>
            <p>
              On iPhone, use the Share button in the Safari or Chrome toolbar
              and choose Add to Home Screen.{loginAvailable && " Open the new app, sign in and enable notifications under Alerts."}
            </p>
            <h3>Raid kits</h3>
            <p>
              Choose your spec in the header, then open Raid list and select New
              kit. Tap an item to swap it or choose None to remove it. Use Add
              elixir or Add potion to pack several at once, then tap Done. Saved
              kits and purchase plans belong to the selected auction house.
              Changing your spec keeps existing kits. Use kit adds supplies to
              your raid list, or you can export directly to Auctionator.
            </p>
            <h3>Reading prices</h3>
            <p>
              Red means the buyout fell over 24 hours. Green means it rose. Use
              the comparison with the 14-day average to see how today's price
              compares with usual. Profit compares the current buyout to a future sale,
              subtracting the 5% AH cut. Select a trade to compare times and quantities.
            </p>
            <h3>Prices and history</h3>
            <p>
              Hourly snapshots come from Auction House. Each daily buyout point
              averages the lowest unit prices seen that UTC day. Today is
              partial. Umbral Market averages the cheapest 15% of listed units
              per scan. Its daily points average those scans. Missing prices are
              excluded.
            </p>
            <h3>Trading times</h3>
            <p>
              Oslo time. Profit compares the same weekday and hour in both
              weeks, including the hours immediately before and after. It
              adjusts for the median weekly change and only flags patterns when
              both weeks and a neighboring hour agree. Listed prices and
              estimated sales can change before you trade.
            </p>
            <h3>Crafting</h3>
            <p>
              New lists buy finished items. Save learned recipes in Raid list → Professions
              to craft only when cheaper. Manual crafting may require someone else. Vendor
              supplies use undiscounted prices per unit. Crafting margins include the 5% AH cut. Deposits, travel,
              procs and leftover resale are excluded.
            </p>
            <p>
              Raid catalog based on WoWSims Forever with utility items and
              repeatable quests. Auction house mappings for RP are inferred.
              Lists and alerts are separate per market.
            </p>
          </section>
        </div>
      )}
      {msg && (
        <div role="status" className="toast">
          {msg}
        </div>
      )}
    </Recipes.Provider>
    </PushSettings.Provider>
  );
}
