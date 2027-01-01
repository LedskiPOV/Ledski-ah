"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  Download,
  Share,
  Smartphone,
  EllipsisVertical,
} from "lucide-react";
import { Dialog } from "./character";
import styles from "./install.module.css";

export function InstallApp() {
  const [open, setOpen] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const mode = window.matchMedia("(display-mode: standalone)");
    setInstalled(
      mode.matches ||
        !!(navigator as Navigator & { standalone?: boolean }).standalone,
    );
  }, []);

  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {installed ? <Share size={16} /> : <Download size={16} />}
        {installed ? "Share app" : "Install app"}
      </button>
      {open &&
        createPortal(
          <InstallDialog installed={installed} close={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}

function InstallDialog({
  installed,
  close,
}: {
  installed: boolean;
  close: () => void;
}) {
  const [status, setStatus] = useState("");
  const url = window.location.origin + "/";
  const ios =
    /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Link copied");
    } catch {
      setStatus("Select the link above and copy it manually.");
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "Ledski Auction House", url });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        setStatus("Sharing is unavailable. Copy the link instead.");
    }
  }

  return (
    <Dialog title={installed ? "Share app" : "Install app"} close={close}>
      <div className={"dialog-body " + styles.body}>
        {!installed && !android && (
          <section>
            <h3>
              <Smartphone size={17} /> iPhone &amp; iPad
            </h3>
            <ol>
              <li>
                Open this link in <strong>Safari</strong> and tap{" "}
                <Share size={15} /> <strong>Share</strong>.
              </li>
              <li>
                Choose <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Turn on <strong>Open as Web App</strong> if shown, then tap{" "}
                <strong>Add</strong>.
              </li>
            </ol>
          </section>
        )}
        {!installed && !ios && (
          <section>
            <h3>
              <Smartphone size={17} /> Android
            </h3>
            <ol>
              <li>
                Open this link in <strong>Chrome</strong> and tap the{" "}
                <EllipsisVertical size={16} /> <strong>menu</strong>.
              </li>
              <li>
                Choose <strong>Install and create shortcut</strong> or{" "}
                <strong>Add to Home screen</strong>, then{" "}
                <strong>Install</strong>.
              </li>
            </ol>
          </section>
        )}
        <section>
          <h3>{installed ? "Ledski Auction House" : "On your computer"}</h3>
          <p>
            {installed
              ? "Share this link with your raid."
              : "Open the link in your browser and bookmark it."}
          </p>
          <a
            className={styles.link}
            href={url}
            target="_blank"
            rel="noreferrer"
          >
            {url}
          </a>
          <div className={styles.actions}>
            <button type="button" className="primary" onClick={copy}>
              {status === "Link copied" ? (
                <Check size={16} />
              ) : (
                <Copy size={16} />
              )}
              Copy link
            </button>
            {typeof navigator.share === "function" && (
              <button type="button" className="soft" onClick={share}>
                <Share size={16} /> Share
              </button>
            )}
          </div>
          <div role="status" className={styles.status}>
            {status}
          </div>
        </section>
      </div>
    </Dialog>
  );
}
