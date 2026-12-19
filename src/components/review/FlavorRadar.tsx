import { FLAVOR_AXES, FLAVOR_MAX, type ReviewFlavor } from "@/types/review";

/**
 * What the bottle tastes like: seven flavor intensities (0–5) on a radar.
 *
 * A radar suits this because the *shape* is the message — a sweet-and-oak
 * bourbon and a spice-forward rye draw visibly different outlines — and the
 * values spread across the whole scale. Each axis label carries its number, so
 * nothing has to be read off the rings.
 *
 * Plain SVG with no client code, so it renders in the page HTML.
 */

// Kept compact so that at the ~270px the chart gets beside the scores, the
// axis labels still render at about 12px.
const W = 300;
const H = 252;
const CX = W / 2;
const CY = 130;
const R = 84;

function point(i: number, r: number): [number, number] {
  const angle = -Math.PI / 2 + (i * 2 * Math.PI) / FLAVOR_AXES.length;
  return [CX + r * Math.cos(angle), CY + r * Math.sin(angle)];
}

function ring(level: number): string {
  return FLAVOR_AXES.map((_, i) => point(i, (level / FLAVOR_MAX) * R).map((n) => n.toFixed(1)).join(",")).join(" ");
}

export default function FlavorRadar({ flavor }: { flavor: ReviewFlavor }) {
  const values = FLAVOR_AXES.map((a) => flavor[a.key]);
  const shape = values
    .map((v, i) => point(i, ((v ?? 0) / FLAVOR_MAX) * R).map((n) => n.toFixed(1)).join(","))
    .join(" ");
  const summary = FLAVOR_AXES.map((a, i) => `${a.label.toLowerCase()} ${values[i] ?? "not set"}`).join(", ");

  return (
    <figure>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        role="img"
        aria-label={`Flavor profile on a scale of 0 to ${FLAVOR_MAX}: ${summary}.`}
        style={{ maxWidth: 360, display: "block", margin: "0 auto" }}
      >
        {/* Scale: one ring per point, the outer one a little firmer. */}
        {[1, 2, 3, 4, 5].map((level) => (
          <polygon
            key={level}
            points={ring(level)}
            fill="none"
            stroke={`rgb(var(--ink-rgb) / ${level === FLAVOR_MAX ? 0.28 : 0.1})`}
            strokeWidth={1}
          />
        ))}
        {FLAVOR_AXES.map((a, i) => {
          const [x, y] = point(i, R);
          return <line key={a.key} x1={CX} y1={CY} x2={x} y2={y} stroke="rgb(var(--ink-rgb) / 0.1)" strokeWidth={1} />;
        })}

        <polygon
          points={shape}
          fill="rgb(var(--accent-rgb) / 0.16)"
          stroke="var(--accent)"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {FLAVOR_AXES.map((a, i) => {
          const v = values[i];
          if (v == null) return null;
          const [x, y] = point(i, (v / FLAVOR_MAX) * R);
          return (
            <g key={a.key}>
              <circle cx={x} cy={y} r={4} fill="var(--accent)" stroke="var(--bg)" strokeWidth={2} />
              {/* A generous invisible target so the tooltip is easy to hit. */}
              <circle cx={x} cy={y} r={12} fill="transparent">
                <title>{`${a.label}: ${v} of ${FLAVOR_MAX} (${a.hint})`}</title>
              </circle>
            </g>
          );
        })}

        {FLAVOR_AXES.map((a, i) => {
          const [x, y] = point(i, R + 13);
          const cos = Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / FLAVOR_AXES.length);
          const anchor = Math.abs(cos) < 0.2 ? "middle" : cos > 0 ? "start" : "end";
          const v = values[i];
          return (
            <text key={a.key} x={x} y={y} textAnchor={anchor} dominantBaseline="middle" fontSize={14}>
              <title>{a.hint}</title>
              <tspan fill="rgb(var(--ink-rgb) / 0.75)">{a.label}</tspan>
              <tspan
                dx={4}
                fill="var(--ink)"
                fontWeight={600}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {v ?? "–"}
              </tspan>
            </text>
          );
        })}
      </svg>
      <figcaption className="mt-1 text-center text-[13px]" style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}>
        Intensity from 0 (absent) to {FLAVOR_MAX} (dominant). Not a quality score.
      </figcaption>
    </figure>
  );
}
