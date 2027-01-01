"use client";
import { useContext, useState } from "react";
import { BellRing, Trash2 } from "lucide-react";
import { byId, items, H, days, type Sale } from "../lib/market";
import { osloWallTime, osloDeadline } from "../lib/session-plan";
import { osloWhen, reminderAt } from "../lib/visit-check";
import { PushSettings } from "./reminder";
import { Dialog } from "./character";
import { Device } from "./alerts";
import { Quantity } from "./quantity";
import { Price, Icon, Drop } from "./visual";

const options = items.filter(i => !i.quest && !i.vendor)
  .sort((a,b) => a.name.localeCompare(b.name));
const local = (at: number) => new Date(osloWallTime(at)).toISOString().slice(0, 16);
const when = (at: number) => days[(new Date(osloWallTime(at)).getUTCDay() + 6) % 7].slice(0,3)
  + " " + osloWhen(at) + " Oslo";
const same = (a: Sale, b: Sale) => a.at === b.at && a.id === b.id;

export function SaleEditor({ initial, sales, now, close, commit }: {
  initial: Sale; sales: Sale[]; now: number; close: () => void; commit: (sales: Sale[]) => void;
}) {
  const settings = useContext(PushSettings)!;
  const [id, select] = useState(initial.id);
  const [n, change] = useState(initial.n);
  const [minutes, lead] = useState(initial.minutes);
  const [date, setDate] = useState(local(initial.at));
  const at = date === local(initial.at) ? initial.at : osloDeadline(date);
  const target = initial.id === id && initial.at === at ? initial.target : undefined;
  const value = { id, n, minutes, at, target };
  const due = reminderAt(at, minutes);
  const valid = Number.isSafeInteger(at) && at % 900000 === 0 && at <= now + 365 * 24 * H && due > now;
  const rest = sales.filter(s => !same(s, value));
  return <Dialog title="Sell reminder" close={close} styleName="sell-editor">
    <div className="dialog-body">
      <Drop value={id} label="Item to sell" set={v => select(+v)}>
        {options.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
      </Drop>
      <div className="row split"><span>Quantity</span><Quantity n={n} change={change} label="sale" /></div>
      <label>Sell time in Oslo
        <input type="datetime-local" step={900} min={local(Math.ceil((now + 1)/900000)*900000)}
          value={date} onChange={e => setDate(e.target.value)} />
      </label>
      <div className="row split">
        <span>Remind me</span>
        <Drop label="Sell reminder lead time" value={minutes} set={v => lead(+v)}>
          {[0,15,30,60].map(m => <option key={m} value={m}>{m ? m + " min before" : "At sell time"}</option>)}
        </Drop>
      </div>
      {target && <small>Estimated target <Price n={target} /> each. Check the AH before posting.</small>}
      <div className="kit-reminder">
        {settings.profile === "guest" ? <p>Sign in with Discord to sync reminders and receive notifications.</p> :
          <><p className="small">Use Sync in WoW to load this reminder into the addon.</p><Device {...settings} compact /></>}
      </div>
    </div>
    <div className="dialog-bottom">
      <small className={valid && rest.length < 36 ? "" : "warn"}>
        {!valid ? "Choose a future reminder in the next year, in 15-minute steps." :
          rest.length >= 36 ? "Remove a reminder to make room." : "Reminder · " + when(due)}
      </small>
      <button className="primary" disabled={settings.profile === "guest" || !valid || rest.length >= 36}
        onClick={() => commit([...rest, value])}>
        <BellRing size={16} />{rest.length === sales.length ? "Save reminder" : "Update reminder"}
      </button>
    </div>
  </Dialog>;
}

export function SellReminders({ sales, now, remove, add }: {
  sales: Sale[]; now: number; remove: (s: Sale) => void; add: (s: Sale) => void;
}) {
  return <div className="sales">
    <div className="row split">
      <h3 className="row"><BellRing size={17} className="gold" />Sell reminders</h3>
      <button className="soft" onClick={() => add({ id: options[0].id, at: (Math.floor(now/H)+1)*H, minutes: 0, n: 1 })}>
        Add reminder
      </button>
    </div>
    {sales.map(s => <div key={s.id + "." + s.at} className="row saved-sale">
      <Icon i={byId[s.id]} />
      <div className="grow">
        <strong>{s.n} × {byId[s.id].name}</strong>
        <small>{s.at <= now ? "Sell now" : "Sell " + when(s.at)}
          {s.target && <> · Target <Price n={s.target} /> each</>}
          {s.minutes > 0 && <> · Reminder {s.minutes} min before</>}
        </small>
      </div>
      <button className="soft" aria-label={"Remove sell reminder for " + byId[s.id].name} onClick={() => remove(s)}>
        <Trash2 size={16} />
      </button>
    </div>)}
  </div>;
}
