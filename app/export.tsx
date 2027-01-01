"use client";
import { useRef, useState } from "react";
import { Check, Copy, FileOutput } from "lucide-react";
import type { Prefs, Snapshot } from "../lib/market";
import { auctionatorList } from "../lib/auctionator";
import { craftModes } from "../lib/kit-shopping";
import { CraftWarning, useRecipes } from "./professions";
import { Dialog } from "./character";

type ExportProps = {
  name: string;
  snap: Snapshot;
  bag: Prefs["bag"];
  modes?: Prefs["modes"];
  bought?: number[];
  session?: boolean;
  sessionCrafts?: number[];
};

export function ExportButton(props: ExportProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="soft"
        onClick={() => setOpen(true)}
        title="Export to Auctionator"
        aria-label={"Export " + props.name + " to Auctionator"}
      >
        <FileOutput size={17} /> Auctionator
      </button>
      {open && <ExportDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}

function ExportDialog({
  name,
  snap,
  bag,
  modes,
  bought,
  session,
  sessionCrafts,
  close,
}: ExportProps & { close: () => void }) {
  const { book } = useRecipes();
  const [shopping, setShopping] = useState(!!bought);
  const [listName, rename] = useState("Ledski - " + name);
  const [copied, setCopied] = useState("");
  const [manual, fallback] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const { text, entries, made } = auctionatorList(
    listName,
    snap.quotes,
    bag,
    shopping ? (bought ? modes : craftModes(bag)) : undefined,
    shopping ? bought : [],
    book,
  );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      fallback(false);
    } catch {
      area.current?.focus();
      area.current?.select();
      fallback(true);
    }
  };
  return (
    <Dialog title="Export to Auctionator" close={close}>
      <div className="dialog-body">
        {!session && (
          <div className="segment export-mode">
            <button
              aria-pressed={!shopping}
              className={!shopping ? "on" : ""}
              onClick={() => setShopping(false)}
            >
              Finished items
            </button>
            <button
              aria-pressed={shopping}
              className={shopping ? "on" : ""}
              onClick={() => setShopping(true)}
            >
              {bought ? "Shopping list" : "Craft if cheaper"}
            </button>
          </div>
        )}
        <p className="small">
          {session
            ? "Only the remaining purchases for this visit."
            : shopping
              ? bought
                ? "Uses your sourcing choices and skips items marked bought."
                : "Uses your learned recipes when they save gold."
              : "Buy the finished consumables directly."}
          {!session &&
            " Quest rewards become turn-in materials. Vendor supplies are left out."}
        </p>
        <CraftWarning ids={sessionCrafts ?? [...made.keys()]} automatic={shopping && !bought} frozen={session} />
        {text ? (
          <>
            <label className="field">
              List name
              <input
                value={listName}
                maxLength={90}
                onChange={(e) => rename(e.target.value.replace(/[|^]/g, ""))}
              />
            </label>
            <small>
              Auctionator replaces an existing list with the same name.
            </small>
            <details className="export-preview">
              <summary>Review {entries.length} auction searches</summary>
              {entries.map(({ it, n }) => (
                <div key={it.id}>
                  {n} × {it.name}
                </div>
              ))}
            </details>
            <textarea
              ref={area}
              readOnly
              aria-label="Auctionator import string"
              value={text}
              rows={3}
              onFocus={(e) => e.target.select()}
            />
            <p className="small">
              In Auctionator, open <strong>Shopping</strong>, choose{" "}
              <strong>Import</strong> and paste this list. Uses English item
              names.
            </p>
            {manual && (
              <p role="status" className="warn small">
                Select and copy the text above.
              </p>
            )}
            <button className="primary wide" onClick={copy}>
              {copied === text ? (
                <>
                  <Check size={18} /> Copied
                </>
              ) : (
                <>
                  <Copy size={18} /> Copy import string
                </>
              )}
            </button>
          </>
        ) : (
          <p role="status">No auction purchases left for this list.</p>
        )}
      </div>
    </Dialog>
  );
}
