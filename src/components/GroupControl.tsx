"use client";

import { GroupMode } from "@/types/whiskey";

const GROUPS: { mode: GroupMode; label: string }[] = [
  { mode: "distillery", label: "Distillery" },
  { mode: "style",      label: "Style" },
  { mode: "state",      label: "State" },
  { mode: "ageTier",    label: "Age tier" },
  { mode: "priceTier",  label: "Price tier" },
];

interface GroupControlProps {
  groupMode: GroupMode;
  onChange: (mode: GroupMode) => void;
  /** The heading; a view where the groups only highlight says so here. */
  label?: string;
  /** A line under the options, for a view where grouping works differently. */
  hint?: string;
}

export default function GroupControl({ groupMode, onChange, label = "Group by", hint }: GroupControlProps) {
  return (
    <div>
      <p className="cc-mono-label mb-2">{label}</p>
      <div className="grid grid-cols-2 gap-1">
        {GROUPS.map(({ mode, label }) => (
          <button key={mode} type="button" className="cc-choice" aria-pressed={groupMode === mode} onClick={() => onChange(mode)}>
            {label}
          </button>
        ))}
      </div>
      {hint && (
        <p className="cc-serif text-[12px] mt-2 leading-snug" style={{ color: "var(--ink-muted)", fontStyle: "italic" }}>
          {hint}
        </p>
      )}
    </div>
  );
}
