"use client";

import type { ViewMode } from "@/types/whiskey";

const VIEWS: { mode: ViewMode; label: string; hint: string }[] = [
  { mode: "value", label: "Value map", hint: "Price across, rating up: what your money buys." },
  { mode: "clusters", label: "Clusters", hint: "Every bottle, gathered into its group." },
  { mode: "treemap", label: "Treemap", hint: "The whole shelf with no gaps." },
];

interface Props {
  viewMode: ViewMode;
  onChange: (mode: ViewMode) => void;
}

/** Which of the explorer's three drawings is showing. */
export default function ViewControl({ viewMode, onChange }: Props) {
  const current = VIEWS.find((v) => v.mode === viewMode) ?? VIEWS[0];
  return (
    <div>
      <p className="cc-mono-label mb-2">View</p>
      <div className="flex flex-col gap-1">
        {VIEWS.map(({ mode, label }) => (
          <button key={mode} type="button" className="cc-choice" aria-pressed={viewMode === mode} onClick={() => onChange(mode)}>
            {label}
          </button>
        ))}
      </div>
      <p className="cc-serif text-[12px] mt-2 leading-snug" style={{ color: "var(--ink-muted)", fontStyle: "italic" }}>
        {current.hint}
      </p>
    </div>
  );
}
