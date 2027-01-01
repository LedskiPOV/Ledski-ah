"use client";
import { createContext, useContext } from "react";
import { reminderChoices } from "../lib/kits";
import { osloWhen, reminderAt } from "../lib/visit-check";
import type { Visit } from "../lib/session-plan";
import { Device } from "./alerts";
import { Drop } from "./visual";

export const PushSettings = createContext<{
  market: string;
  profile: string;
  publicKey: string;
  loginAvailable: boolean;
} | null>(null);

export function Reminder({
  minutes,
  onChange,
  visits,
  bought = [],
  now = Date.now(),
}: {
  minutes?: number;
  onChange: (minutes?: number) => void;
  visits?: Visit[];
  bought?: number[];
  now?: number;
}) {
  const settings = useContext(PushSettings)!;
  const signedIn = settings.profile !== "guest";
  const next = visits?.find(
    (v) => v.at > now && v.lines.some((l) => !bought.includes(l.id)),
  );
  const at = next && minutes && reminderAt(next.at, minutes);
  return (
    <div className="kit-reminder">
      <label className="row">
        <img src="/pepe-bell.webp" width="34" height="34" alt="" />
        <span className="grow">
          Purchase reminders
          <small>
            {!signedIn
              ? settings.loginAvailable
                ? "Sign in with Discord to get reminders"
                : "Available with a signed-in account"
              : minutes
                ? "Before each saved visit"
                : "Off · 30 min before each visit"}
          </small>
        </span>
        <input
          type="checkbox"
          aria-label="Purchase reminders"
          disabled={!signedIn}
          checked={!!minutes}
          onChange={(e) => onChange(e.target.checked ? 30 : undefined)}
        />
      </label>
      {!!minutes && signedIn && (
        <>
          <div className="row split">
            <span>Remind me</span>
            <Drop
              label="Reminder time"
              value={minutes}
              set={(v) => onChange(+v)}
            >
              {reminderChoices.map((m) => (
                <option key={m} value={m}>
                  {m} min before
                </option>
              ))}
            </Drop>
          </div>
          <small>
            {!visits
              ? "Save a purchase plan to schedule reminders."
              : at && at >= now
                ? "Next reminder · " + osloWhen(at) + " Oslo"
                : next
                  ? "Lead time has passed. A reminder may still arrive before this visit."
                  : "No upcoming visits to remind you about."}
          </small>
          <Device {...settings} compact />
        </>
      )}
    </div>
  );
}
