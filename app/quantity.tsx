"use client";
import { Plus, Minus } from "lucide-react";

export function Quantity({
  n,
  change,
  label,
}: {
  label?: string;
  n: number;
  change: (n: number) => void;
}) {
  return (
    <div className="stepper">
      <button
        aria-label={label ? "Decrease " + label : "Decrease quantity"}
        disabled={n === 1}
        onClick={() => change(n - 1)}
      >
        <Minus size={15} />
      </button>
      <input
        key={n}
        aria-label={label ? "Quantity of " + label : "Quantity"}
        type="text"
        inputMode="numeric"
        defaultValue={n}
        onFocus={(e) => e.target.select()}
        onBlur={(e) => {
          const x = Math.min(
            9999,
            Math.max(1, Math.floor(+e.target.value) || 1),
          );
          e.target.value = String(x);
          if (x !== n) change(x);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <button
        aria-label={label ? "Increase " + label : "Increase quantity"}
        disabled={n === 9999}
        onClick={() => change(n + 1)}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}
