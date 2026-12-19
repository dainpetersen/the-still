"use client";

import { useMemo } from "react";
import * as d3 from "d3";
import type { ColorChoice } from "@/types/whiskey";
import type { ScaleColorMode } from "@/lib/chartNodes";
import { buildPriceScale, chartPalette, FULL_RATING_DOMAIN, priceRamp, type ChartTheme } from "@/lib/colorScales";

interface Props {
  /** What the reader picked: a measure, or "auto". */
  choice: ColorChoice;
  /** The measure actually on the chart (what "auto" resolved to). */
  colorMode: ScaleColorMode;
  onChange: (choice: ColorChoice) => void;
  /** Said under the options while "auto" is picked: why this view shows what it shows. */
  autoNote: string;
  /** Said when the measure picked is one the view already shows on an axis. */
  axisNote?: string;
  /** The ratings the rating colours are spread across; the bar is labelled with its ends. */
  ratingDomain?: [number, number];
  /** Prices of the bottles on the chart — the price colours are ranked from these. */
  prices: number[];
  /** Which theme is showing; the chart's colours differ between them. */
  theme: ChartTheme;
}

const CHOICES: { value: ColorChoice; label: string }[] = [
  { value: "auto",   label: "Auto" },
  { value: "price",  label: "Price" },
  { value: "rating", label: "Rating" },
  { value: "rarity", label: "Rarity" },
];

const BAR_WIDTH = 200;
const BAR_HEIGHT = 10;
const LABEL_COLOR = "var(--ink-muted)";

/** "$45", "$3.5k" — short enough for five values to share the bar's width. */
function formatPrice(value: number): string {
  if (value < 1000) return `$${value}`;
  const thousands = Math.round(value / 100) / 10;
  return `$${thousands}k`;
}

function Bar({ id, stops }: { id: string; stops: string[] }) {
  return (
    <svg width={BAR_WIDTH} height={BAR_HEIGHT} role="presentation">
      <defs>
        <linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="0%">
          {stops.map((color, i) => (
            <stop key={i} offset={`${(i / (stops.length - 1)) * 100}%`} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={BAR_WIDTH} height={BAR_HEIGHT} fill={`url(#${id})`} rx={1} ry={1} />
    </svg>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[12px] mt-1.5 leading-snug" style={{ color: LABEL_COLOR, fontFamily: "Georgia,serif", fontStyle: "italic" }}>
      {children}
    </p>
  );
}

/**
 * Price is coloured by rank, so the bar is marked at the quartiles: each
 * quarter of the bar holds a quarter of the bottles.
 */
function PriceLegend({ prices, theme }: { prices: number[]; theme: ChartTheme }) {
  const ticks = useMemo(() => buildPriceScale(prices, theme).ticks, [prices, theme]);
  const stops = useMemo(() => {
    const ramp = priceRamp(theme);
    return d3.range(0, 1.0001, 0.125).map((t) => ramp(t));
  }, [theme]);
  if (ticks.length === 0) return null;

  return (
    <div className="mt-3">
      <Bar id="legend-gradient-price" stops={stops} />
      <div
        className="flex justify-between mt-1 text-[11px] tabular-nums"
        style={{ width: BAR_WIDTH, color: LABEL_COLOR }}
      >
        {ticks.map((value, i) => (
          <span key={i}>{formatPrice(value)}</span>
        ))}
      </div>
      <Note>Each quarter of the bar is a quarter of the bottles.</Note>
    </div>
  );
}

function RangeLegend({
  colorMode,
  theme,
  ratingDomain = FULL_RATING_DOMAIN,
}: {
  colorMode: "rating" | "rarity";
  theme: ChartTheme;
  ratingDomain?: [number, number];
}) {
  const stops = chartPalette(theme)[colorMode];
  const [low, high] = ratingDomain;
  // The ends of the bar are open: everything past them takes the end colour.
  const [min, max] =
    colorMode === "rating"
      ? [low > 1 ? `${low} or lower` : "1", high < 10 ? `${high} or higher` : "10"]
      : ["Common", "Unicorn"];

  return (
    <div className="mt-3">
      <Bar id={`legend-gradient-${colorMode}`} stops={[...stops]} />
      <div className="flex justify-between mt-1 text-[11px]" style={{ width: BAR_WIDTH, color: LABEL_COLOR }}>
        <span>{min}</span>
        <span>{max}</span>
      </div>
      {colorMode === "rating" && <Note>Dull, flat-coloured bubbles are not yet rated.</Note>}
    </div>
  );
}

export default function ColorLegend({ choice, colorMode, onChange, autoNote, axisNote, ratingDomain, prices, theme }: Props) {
  return (
    <div className="select-none">
      <p className="cc-mono-label mb-2">Color by</p>

      <div className="grid grid-cols-2 gap-1">
        {CHOICES.map((c) => (
          <button key={c.value} type="button" className="cc-choice" aria-pressed={choice === c.value} onClick={() => onChange(c.value)}>
            {c.label}
          </button>
        ))}
      </div>

      {colorMode === "price" && <PriceLegend prices={prices} theme={theme} />}
      {(colorMode === "rating" || colorMode === "rarity") && <RangeLegend colorMode={colorMode} theme={theme} ratingDomain={ratingDomain} />}
      {choice === "auto" && <Note>{autoNote}</Note>}
      {choice !== "auto" && axisNote && <Note>{axisNote}</Note>}
    </div>
  );
}
