"use client";
import { useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  Download,
  Share,
  Ellipsis,
  EllipsisVertical,
  SquarePlus,
} from "lucide-react";
import { Dialog } from "./character";
import styles from "./install.module.css";

export const isAppleMobile = () =>
  /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export const isInstalled = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  !!(navigator as Navigator & { standalone?: boolean }).standalone;

export function InstallApp() {
  const [open, setOpen] = useState(false);
  const installed = isInstalled();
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
  const ios = isAppleMobile();
  const android = /Android/i.test(navigator.userAgent);
  const chrome = /CriOS/i.test(navigator.userAgent);
  const [apple, setApple] = useState(!android);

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

  const link = (
    <>
      <a className={styles.link} href={url} target="_blank" rel="noreferrer">
        {url}
      </a>
      <div className={styles.actions}>
        <button type="button" className="soft" onClick={copy}>
          {status === "Link copied" ? <Check size={16} /> : <Copy size={16} />}{" "}
          Copy link
        </button>
        {installed && typeof navigator.share === "function" && (
          <button type="button" className="primary" onClick={share}>
            <Share size={16} /> Share
          </button>
        )}
      </div>
      <div role="status">{status}</div>
    </>
  );

  return (
    <Dialog
      title={
        installed
          ? "Share app"
          : ios
            ? "Add to Home Screen"
            : "Install Ledski AH"
      }
      close={close}
    >
      <div className={"dialog-body " + styles.body}>
        {installed ? (
          <>
            <div className="row">
              <img src="/pepe-elixir.webp" alt="" width="56" height="56" />
              <div>
                <strong>Ledski Auction House</strong>
                <br />
                Send the link to your raid.
              </div>
            </div>
            {link}
          </>
        ) : (
          <>
            {!ios && !android && (
              <div className="segment export-mode">
                {["iPhone & iPad", "Android"].map((name, index) => (
                  <button
                    key={name}
                    aria-pressed={apple === !index}
                    className={apple === !index ? "on" : ""}
                    onClick={() => setApple(!index)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
            <div className={styles.guide} aria-hidden="true">
              <div className={styles.toolbar}>
                {apple && (
                  <span>
                    <Share size={22} />
                  </span>
                )}
                <b>{window.location.hostname}</b>
                {apple ? (
                  <Ellipsis size={19} />
                ) : (
                  <span>
                    <EllipsisVertical size={22} />
                  </span>
                )}
              </div>
              <img src="/pepe-guide.webp" alt="" />
              <strong>{apple ? "Browser Share" : "Chrome menu"}</strong>
            </div>
            <ol>
              {apple ? (
                <>
                  <li>
                    <strong>
                      Tap Share <Share size={16} /> in the browser toolbar.
                    </strong>
                    <div>
                      {chrome
                        ? "In Chrome, look beside the address bar, usually at the top left."
                        : "Look beside the address bar or along the bottom. In compact Safari, open the ••• menu first."}
                    </div>
                  </li>
                  <li>
                    Scroll down and choose{" "}
                    <strong>
                      <SquarePlus size={16} /> Add to Home Screen
                    </strong>
                    .
                  </li>
                  <li>
                    Turn on <strong>Open as Web App</strong> if shown, then tap{" "}
                    <strong>Add</strong>.
                  </li>
                </>
              ) : (
                <>
                  <li>
                    Open this page in <strong>Chrome</strong> and tap its{" "}
                    <EllipsisVertical size={16} /> <strong>menu</strong>.
                  </li>
                  <li>
                    Choose <strong>Add to Home screen</strong> or{" "}
                    <strong>Install app</strong>, then <strong>Install</strong>.
                  </li>
                </>
              )}
            </ol>
            <p>
              For notifications, open the new icon, sign in with Discord and go
              to <strong>Alerts</strong>.
            </p>
            {ios || android ? (
              <details>
                <summary>Can’t find the option?</summary>
                {ios && (
                  <p>
                    In Safari, scroll to <strong>Edit Actions</strong> in the
                    Share menu. Sharing a link from inside a page only sends the
                    link.
                  </p>
                )}
                <p>
                  If you opened this inside another app, copy the link and paste
                  it into {ios ? "Safari or Chrome" : "Chrome"}.
                </p>
                {link}
              </details>
            ) : (
              <section>
                <strong>On your computer</strong>
                <p>
                  Bookmark this page or copy the link to open it on your phone.
                </p>
                {link}
              </section>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
