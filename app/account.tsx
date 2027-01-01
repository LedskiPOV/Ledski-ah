"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Cloud, Copy, Gamepad2, MonitorSmartphone } from "lucide-react";
import { InstallApp } from "./install";
import { Dialog } from "./character";
import { time } from "../lib/market";
import styles from "./account.module.css";

export type AccountState = { profile: string; loginAvailable: boolean };

export function DiscordAccess({ profile, loginAvailable }: AccountState) {
  if (profile !== "guest")
    return (
      <span className={styles.connected} role="status" aria-label="Signed in with Discord">
        <Check size={16} /> Discord
      </span>
    );
  if (!loginAvailable) return null;
  return (
    <a className={styles.login} href="/auth/login">
      Sign in with <strong>Discord</strong>
    </a>
  );
}

type AddonStatus = { connected: boolean; lastSync: number | null };

function Addon({ profile }: { profile: string }) {
  const [status, setStatus] = useState<AddonStatus | null>();
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [confirm, ask] = useState<"New key" | "Disconnect">();
  const [key, show] = useState("");
  const [copied, setCopied] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const headers = { "X-Ledski-Profile": profile, "Content-Type": "application/json" };

  useEffect(() => {
    if (busy) return;
    let serial = 0;
    const check = async () => {
      if (document.hidden) return;
      const n = ++serial;
      try {
        const res = await fetch("/api/addon/key", { headers, cache: "no-store" });
        if (!res.ok) throw Error();
        const data = (await res.json()) as AddonStatus;
        if (n === serial) setStatus(data);
      } catch {
        if (n === serial) setStatus(null);
      }
    };
    void check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      serial++;
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [profile, busy]);

  const change = async () => {
    const method = confirm === "Disconnect" ? "DELETE" : "POST";
    ask(undefined);
    setBusy(true);
    fail("");
    try {
      const res = await fetch("/api/addon/key", { method, headers });
      if (!res.ok) throw Error();
      const data = (await res.json()) as { key?: string };
      setStatus({ connected: !!data.key, lastSync: null });
      setCopied("");
      show(data.key || "");
    } catch {
      fail("Couldn’t update the addon. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(key);
      setCopied("Copied");
    } catch {
      field.current?.focus();
      field.current?.select();
      setCopied("Copy the selected key manually.");
    }
  };

  let label = "Checking connection…";
  if (status === null) label = "Couldn’t check connection. Refresh to retry.";
  else if (status?.connected)
    label = "Connected · " + (status.lastSync ? "last sync " + time(status.lastSync) : "not synced yet");
  else if (status) label = "Not connected";

  return (
    <div className={styles.addon}>
      <div className={styles.status}>
        <Gamepad2 size={19} />
        <div>
          <strong>WoW addon</strong>
          <small role="status">{error || label}</small>
        </div>
      </div>
      <div className={styles.actions}>
        {status?.connected ? (
          <>
            <button className="soft" disabled={busy} onClick={() => ask("New key")}>New key</button>
            <button className="soft" disabled={busy} onClick={() => ask("Disconnect")}>Disconnect</button>
          </>
        ) : (
          <button className="soft" disabled={busy || !status} onClick={change}>Connect addon</button>
        )}
      </div>
      {confirm && (
        <Dialog title={confirm === "Disconnect" ? "Disconnect addon?" : "Create a new key?"} close={() => ask(undefined)}>
          <div className="dialog-body">
            <p>The old key will stop working immediately.</p>
            <div className="row split">
              <button className="soft" onClick={() => ask(undefined)}>Cancel</button>
              <button className="primary" onClick={change}>{confirm}</button>
            </div>
          </div>
        </Dialog>
      )}
      {key && (
        <Dialog title="WoW addon" close={() => show("")}>
          <div className="dialog-body">
            <p>Paste this key into the LedskiAH helper on your PC. It is shown only once.</p>
            <textarea ref={field} aria-label="Addon key" readOnly rows={2} value={key}
              spellCheck={false} onFocus={(e) => e.currentTarget.select()} />
            <button className="primary wide" onClick={copy}>
              <Copy size={17} /> Copy key
            </button>
            {copied && <p className="small" role="status">{copied}</p>}
          </div>
        </Dialog>
      )}
    </div>
  );
}

export function Account({ profile, loginAvailable }: AccountState) {
  const guest = profile === "guest";
  return (
    <section className={styles.strip} aria-label="Account and installation">
      <div className={styles.status}>
        {guest ? <MonitorSmartphone size={19} /> : <Cloud size={19} />}
        <div>
          <strong>
            {guest ? "Guest · Saved in this browser" : "Signed in with Discord"}
          </strong>
          <small>
            {!guest
              ? "Kits, lists and alerts sync by auction house."
              : loginAvailable
                ? "Sign in to sync a separate set of kits and lists across devices."
                : "Your kits and lists are available on this device."}
          </small>
        </div>
      </div>
      <div className={styles.actions}>
        {!guest && (
          <form action="/auth/logout" method="post">
            <button className="soft" type="submit">Sign out</button>
          </form>
        )}
        <InstallApp />
      </div>
      {!guest && <Addon profile={profile} />}
    </section>
  );
}

// A push subscription is shared by tabs of this origin. Don't keep using it
// on a shared browser when its player signs out or changes accounts.
async function retireOldDevice(profile: string) {
  const previous = localStorage.getItem("deviceEnabled");
  if (!previous || previous === profile) return;
  if ("serviceWorker" in navigator) {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (localStorage.getItem("deviceEnabled") !== previous) return;
    if (sub) await sub.unsubscribe();
  }
  localStorage.removeItem("deviceEnabled");
}

export function Session({
  children,
}: {
  children: (session: AccountState) => ReactNode;
}) {
  const [session, setSession] = useState<AccountState>();
  const [error, fail] = useState(false);
  useEffect(() => {
    let serial = 0;
    const check = async () => {
      if (document.hidden) return;
      const n = ++serial;
      try {
        const res = await fetch("/api/session", { cache: "no-store" });
        if (!res.ok) throw Error();
        const { profile, loginAvailable } = (await res.json()) as AccountState;
        if (!profile || typeof profile !== "string") throw Error();
        if (n !== serial) return;
        setSession({ profile, loginAvailable });
        fail(false);
        void retireOldDevice(profile).catch(() => {});
      } catch {
        if (n === serial) fail(true);
      }
    };
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) void check();
    };
    void check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", restore);
    window.addEventListener("focus", check);
    return () => {
      serial++;
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("focus", check);
    };
  }, []);
  if (error)
    return (
      <main className="welcome">
        <div className="panel inset">
          <h2>Couldn’t connect to Ledski Auction House</h2>
          <p className="small">
            Check your connection and try again to load your lists.
          </p>
          <button className="soft" onClick={() => location.reload()}>
            Try again
          </button>
        </div>
      </main>
    );
  if (!session)
    return (
      <main className="welcome" aria-label="Loading Ledski Auction House">
        <div className="welcome-brand row">
          <img alt="" src="/pepe-elixir.webp" />
          <strong>
            Ledski <span>Auction House</span>
          </strong>
        </div>
      </main>
    );
  return children(session);
}
