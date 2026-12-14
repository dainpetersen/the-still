import { SCORE_FIELDS, SCORE_MAX, overallScore, type ReviewScores } from "@/types/review";

/**
 * How good the bottle is: four quality scores as bars on a shared 0–10 scale,
 * the overall they average to, and value on its own row.
 *
 * Bars rather than a radar because these numbers sit close together (most
 * bottles land between 6 and 9) and a bar's length is the one encoding people
 * read accurately; every bar also carries its number.
 */

const TICKS = [2.5, 5, 7.5];

function fmt(v: number | null): string {
  return v == null ? "—" : v.toFixed(1);
}

function Bar({ label, value, color, note }: { label: string; value: number | null; color: string; note?: string }) {
  const pct = value == null ? 0 : Math.min(100, (value / SCORE_MAX) * 100);
  return (
    <div
      className="grid items-center gap-x-3"
      style={{ gridTemplateColumns: "5.75rem minmax(0,1fr) 2.25rem" }}
      title={value == null ? `${label}: not scored yet` : `${label}: ${fmt(value)} out of 10`}
    >
      <dt className="text-[14px]" style={{ color: "rgb(var(--ink-rgb) / 0.8)" }}>
        {label}
      </dt>
      <dd className="contents">
        <span aria-hidden="true" className="relative block h-[10px]" style={{ background: "rgb(var(--ink-rgb) / 0.08)" }}>
          <span
            className="absolute inset-y-0 left-0 block"
            style={{ width: `${pct}%`, background: color, borderRadius: "0 4px 4px 0" }}
          />
          {TICKS.map((t) => (
            <span
              key={t}
              className="absolute inset-y-0 block w-px"
              style={{ left: `${(t / SCORE_MAX) * 100}%`, background: "rgb(var(--bg-rgb) / 0.55)" }}
            />
          ))}
        </span>
        <span className="font-mono tabular-nums text-[14px] text-right" style={{ color: "var(--ink)" }}>
          {fmt(value)}
        </span>
        {note && (
          <span className="col-start-2 col-span-2 mt-1 text-[13px] leading-snug" style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}>
            {note}
          </span>
        )}
      </dd>
    </div>
  );
}

export default function ScoreBars({
  scores,
  value,
  pricePaid,
}: {
  scores: ReviewScores;
  value: number | null;
  pricePaid?: number | null;
}) {
  const overall = overallScore(scores);
  return (
    <div>
      <p className="flex items-baseline gap-2">
        <span className="cc-serif tabular-nums" style={{ fontSize: "3rem", lineHeight: 1, color: "var(--accent)" }}>
          {fmt(overall)}
        </span>
        <span className="text-[15px]" style={{ color: "var(--ink-muted)" }}>
          / 10 overall
        </span>
      </p>

      <dl className="mt-5 flex flex-col gap-3">
        {SCORE_FIELDS.map((f) => (
          <Bar key={f.key} label={f.label} value={scores[f.key]} color="var(--accent)" />
        ))}
      </dl>
      <p className="mt-3 text-[13px] leading-snug" style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}>
        Overall is the average of these four.
      </p>

      <dl className="mt-4 pt-4" style={{ borderTop: "1px solid rgb(var(--ink-rgb) / 0.12)" }}>
        <Bar
          label="Value"
          value={value}
          color="rgb(var(--ink-rgb) / 0.45)"
          note={
            pricePaid != null && pricePaid > 0
              ? `At $${pricePaid.toLocaleString("en-US")} paid. Scored separately — not part of the overall.`
              : "Scored separately — not part of the overall."
          }
        />
      </dl>
    </div>
  );
}
