"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { presets, type Preset } from "../lib/kits";

const colors: Record<string, string> = {
  Druid: "#ff9946",
  Hunter: "#abd473",
  Mage: "#69ccf0",
  Paladin: "#f58cba",
  Priest: "#ffffff",
  Rogue: "#fff569",
  Shaman: "#559ffa",
  Warlock: "#b3a6ea",
  Warrior: "#cfa37c",
};
export const classes = Object.keys(colors);
export function ClassIcon({ name }: { name: string }) {
  return (
    <img
      className="class-icon"
      alt=""
      src={"/classes/" + name.toLowerCase() + ".jpg"}
    />
  );
}

export function Dialog({
  title,
  close,
  children,
  styleName = "",
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  styleName?: string;
}) {
  const element = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = element.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={element}
      aria-label={title}
      className={"panel raid-dialog " + styleName}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        if (e.target === element.current) close();
      }}
    >
      <div className="dialog-top row split">
        <h2>{title}</h2>
        <button className="bare" aria-label="Close" onClick={close}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function CharacterButton({
  preset,
  change,
}: {
  preset: Preset;
  change: () => void;
}) {
  return (
    <button
      className="character-button"
      onClick={change}
      aria-label={"Change class and spec, currently " + preset.id}
      title={preset.id}
    >
      <ClassIcon name={preset.character} />
      <span>
        <strong style={{ color: colors[preset.character] }}>
          {preset.character}
        </strong>
        <small>{preset.spec}</small>
      </span>
      <ChevronDown size={15} />
    </button>
  );
}

export function CharacterPicker({
  current,
  choose,
}: {
  current?: Preset;
  choose: (p: Preset) => void;
}) {
  const [character, select] = useState(current?.character ?? "Warrior");
  return (
    <div className="profile-picker">
      <div role="group" aria-label="Class" className="class-grid">
        {classes.map((name) => (
          <button
            key={name}
            aria-pressed={name === character}
            onClick={() => select(name)}
            style={{ color: colors[name] }}
          >
            <ClassIcon name={name} />
            {name}
          </button>
        ))}
      </div>
      <div className="row split spec-title">
        <h3>{character} specialization</h3>
        <small>WoW Forever · P1</small>
      </div>
      <div className="spec-grid" role="group" aria-label="Specialization">
        {presets
          .filter((p) => p.character === character)
          .map((p) => (
            <button
              className="soft"
              key={p.id}
              aria-pressed={current?.id === p.id}
              onClick={() => choose(p)}
            >
              {p.spec}
              {current?.id === p.id && <Check size={15} />}
            </button>
          ))}
      </div>
      <p className="small">
        Your spec sets the featured items and new raid kits. Switch from the
        header anytime.
      </p>
    </div>
  );
}

export function Welcome({
  choose,
  discord,
  children,
}: {
  choose: (p: Preset) => void;
  discord: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="welcome">
      <div className="welcome-brand row">
        <img src="/pepe-elixir.webp" alt="" />
        <strong>
          Ledski <span>Auction House</span>
        </strong>
      </div>
      <div className="panel inset">
        <div className="row split welcome-title">
          <h1>Choose your class</h1>
          {discord}
        </div>
        <CharacterPicker choose={choose} />
      </div>
      {children}
    </main>
  );
}
