"use client";

import { useMemo } from "react";
import { PRICE_STOPS, isAnyPrice, priceRangeLabel, type PriceRange } from "@/lib/priceRange";

/**
 * A budget slider: two handles on one track, with a small histogram above it
 * showing how many bottles sit at each price. The handles snap to round
 * prices; the far left and far right mean "no minimum" and "no maximum".
 */

interface Props {
  /** Every bottle's price, before the range is applied. */
  prices: number[];
  value: PriceRange;
  onChange: (range: PriceRange) => void;
  /** How many bottles the range leaves on the chart. */
  shown: number;
}

/** Half the handle's width: native range thumbs stop this far short of each end. */
const INSET = 6;
const BAR_HEIGHT = 20;

export default function PriceRangeSlider({ prices, value, onChange, shown }: Props) {
  // Position 0 is "no minimum", position `last` is "no maximum", and the
  // stops lie between. Bar k counts the bottles from position k to k + 1.
  const last = PRICE_STOPS.length + 1;
  const counts = useMemo(() => {
    const bins = new Array<number>(last).fill(0);
    for (const price of prices) {
      let k = 0;
      while (k < PRICE_STOPS.length && price >= PRICE_STOPS[k]) k++;
      bins[k]++;
    }
    return bins;
  }, [prices, last]);
  const tallest = Math.max(1, ...counts);

  const low = value[0] === null ? 0 : PRICE_STOPS.indexOf(value[0]) + 1;
  const high = value[1] === null ? last : PRICE_STOPS.indexOf(value[1]) + 1;
  const priceAt = (position: number) => (position <= 0 || position >= last ? null : PRICE_STOPS[position - 1]);
  const set = (nextLow: number, nextHigh: number) => onChange([priceAt(nextLow), priceAt(nextHigh)]);

  const filtered = !isAnyPrice(value);
  const percent = (position: number) => `${(position / last) * 100}%`;

  return (
    <div className="cc-range" role="group" aria-label="Price range">
      <div className="cc-range-head">
        <span>
          <span className="cc-range-title">Budget</span>
          <span className="cc-range-value" aria-live="polite">{priceRangeLabel(value)}</span>
        </span>
        <span>
          {shown.toLocaleString("en-US")} bottle{shown === 1 ? "" : "s"}
          {filtered && (
            <button type="button" className="cc-range-reset" onClick={() => onChange([null, null])}>
              Reset
            </button>
          )}
        </span>
      </div>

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
          aria-label="Lowest price"
          aria-valuetext={value[0] === null ? "No minimum" : `$${value[0]}`}
          onChange={(e) => set(Math.min(Number(e.target.value), high - 1), high)}
        />
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={high}
          aria-label="Highest price"
          aria-valuetext={value[1] === null ? "No maximum" : `$${value[1]}`}
          onChange={(e) => set(low, Math.max(Number(e.target.value), low + 1))}
        />
      </div>
    </div>
  );
}
