"use client";

// A row of buttons that work as one radio group: one choice at a time, arrow
// keys move between them, and a screen reader hears the group's label.

import { useRef } from "react";

export interface Choice<T extends string> {
  value: T;
  label: string;
}

interface ChoiceGroupProps<T extends string> {
  label: string;
  /** Show the label above the buttons; otherwise it is only read out. */
  showLabel?: boolean;
  choices: Choice<T>[];
  value: T | "";
  onChange: (value: T) => void;
  size?: "sm" | "md";
}

export default function ChoiceGroup<T extends string>({
  label,
  showLabel = false,
  choices,
  value,
  onChange,
  size = "md",
}: ChoiceGroupProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = choices.findIndex((c) => c.value === value);

  function move(from: number, step: number) {
    const next = (from + step + choices.length) % choices.length;
    onChange(choices[next].value);
    refs.current[next]?.focus();
  }

  return (
    <div>
      {showLabel && <p className="block text-sm font-semibold text-slate-800 mb-2">{label}</p>}
      <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1.5">
        {choices.map((choice, i) => {
          const selected = choice.value === value;
          // Only one button in the group takes Tab: the chosen one, or the first.
          const tabbable = selected || (selectedIndex === -1 && i === 0);
          return (
            <button
              key={choice.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={tabbable ? 0 : -1}
              onClick={() => onChange(choice.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                  e.preventDefault();
                  move(i, 1);
                } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                  e.preventDefault();
                  move(i, -1);
                }
              }}
              className={`rounded-lg border font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm"
              } ${
                selected
                  ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50"
              }`}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
