"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Check, Cloud, MonitorSmartphone } from "lucide-react";
import { InstallApp } from "./install";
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
