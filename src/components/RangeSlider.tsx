"use client";

import { useMemo } from "react";
import { ANY_RANGE, isAnyRange, type NumRange } from "@/lib/chartRanges";

/**
 * A range slider: two handles on one track, with a small histogram beside it
 * showing how many bottles sit at each value. The handles snap to the stops
 * given; the two ends of the track mean "no minimum" and "no maximum".
 *
 * Upright, it is drawn as the same slider turned a quarter turn, so the low
 * end is at the bottom, the bars point left, and its readout stays level
 * above it.
 */

interface Props {
  title: string;
  /** The values the handles snap to, ascending. */
  stops: number[];
  /** One value per bottle, for the histogram. */
  values: number[];
  value: NumRange;
  onChange: (range: NumRange) => void;
  /** The range in words, e.g. "$50 – $150". */
  label: string;
  /** Shown at the far end of the readout, e.g. "563 bottles". */
  note?: string;
  /** What the two handles are called, e.g. "Lowest price". */
  lowName: string;
  highName: string;
  /** How a stop is spoken, e.g. "$50". */
  speak: (stop: number) => string;
  /** Stand the slider upright, this many pixels tall. */
  upright?: number;
}

/** Half the handle's width: native range thumbs stop this far short of each end. */
const INSET = 6;
const BAR_HEIGHT = 20;
/** Bars plus track: how wide an upright slider is. */
export const UPRIGHT_WIDTH = BAR_HEIGHT + 16;

export default function RangeSlider({ title, stops, values, value, onChange, label, note, lowName, highName, speak, upright }: Props) {
  // Position 0 is "no minimum", position `last` is "no maximum", and the
  // stops lie between. Bar k counts the bottles from position k to k + 1.
  const last = stops.length + 1;
  const counts = useMemo(() => {
    const bins = new Array<number>(last).fill(0);
    for (const v of values) {
      let k = 0;
      while (k < stops.length && v >= stops[k]) k++;
      bins[k]++;
    }
    return bins;
  }, [values, stops, last]);
  const tallest = Math.max(1, ...counts);

  const low = value[0] === null ? 0 : stops.indexOf(value[0]) + 1;
  const high = value[1] === null ? last : stops.indexOf(value[1]) + 1;
  const stopAt = (position: number) => (position <= 0 || position >= last ? null : stops[position - 1]);
  const set = (nextLow: number, nextHigh: number) => onChange([stopAt(nextLow), stopAt(nextHigh)]);
  const percent = (position: number) => `${(position / last) * 100}%`;

  const head = (
    <div className="cc-range-head">
      <span>
        <span className="cc-range-title">{title}</span>
        <span className="cc-range-value" aria-live="polite">{label}</span>
      </span>
      <span>
        {note}
        {!isAnyRange(value) && (
          <button type="button" className="cc-range-reset" onClick={() => onChange(ANY_RANGE)}>
            Reset
          </button>
        )}
      </span>
    </div>
  );

  const body = (
    <>
      <div className="cc-range-bars" aria-hidden="true" style={{ height: BAR_HEIGHT, margin: `0 ${INSET}px` }}>
        {counts.map((count, k) => (
          <span
            key={k}
            data-in={k >= low && k < high}
            style={{ height: count === 0 ? 0 : Math.max(2, Math.round((count / tallest) * BAR_HEIGHT)) }}
          />
        ))}
      </div>
      <div className="cc-range-track">
        <div className="cc-range-rail" style={{ left: INSET, right: INSET }}>
          <div className="cc-range-fill" style={{ left: percent(low), right: `${100 - (high / last) * 100}%` }} />
        </div>
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={low}
          aria-label={lowName}
          aria-orientation={upright ? "vertical" : undefined}
          aria-valuetext={value[0] === null ? "No minimum" : speak(value[0])}
          onChange={(e) => set(Math.min(Number(e.target.value), high - 1), high)}
        />
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={high}
          aria-label={highName}
          aria-orientation={upright ? "vertical" : undefined}
          aria-valuetext={value[1] === null ? "No maximum" : speak(value[1])}
          onChange={(e) => set(low, Math.max(Number(e.target.value), low + 1))}
        />
      </div>
    </>
  );

  if (!upright) {
    return (
      <div className="cc-range" role="group" aria-label={title}>
        {head}
        {body}
      </div>
    );
  }

  return (
    <div className="cc-range cc-range-upright" role="group" aria-label={title} style={{ width: UPRIGHT_WIDTH, height: upright }}>
      <div className="cc-range-upright-head">{head}</div>
      {/* The level slider, as long as this one is tall, turned to stand on its low end. */}
      <div style={{ width: upright, transformOrigin: "0 0", transform: `translateY(${upright}px) rotate(-90deg)` }}>{body}</div>
    </div>
  );
}
