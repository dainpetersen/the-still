/**
 * The two ranges the value map can be narrowed to: a budget (price) and a
 * band of ratings. `null` on either side of a range means that side is open.
 */
export type NumRange = [number | null, number | null];

export const ANY_RANGE: NumRange = [null, null];

export function isAnyRange(range: NumRange): boolean {
  return range[0] === null && range[1] === null;
}

/** Both ends count: a $150 bottle is inside $50 to $150. */
export function inRange(value: number, range: NumRange): boolean {
  const [low, high] = range;
  return (low === null || value >= low) && (high === null || value <= high);
}

/**
 * The prices the budget slider stops at. They sit closer together where most
 * bottles are ($30 to $200) so each step moves a similar number of bottles.
 */
export const PRICE_STOPS = [15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000];

/** The ratings the rating slider stops at: half points where the bottles are. */
export const RATING_STOPS = [4, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5];

function money(value: number): string {
  return `$${value.toLocaleString("en-US")}`;
}

export function priceRangeLabel(range: NumRange): string {
  const [low, high] = range;
  if (low === null && high === null) return "Any price";
  if (low === null) return `Up to ${money(high!)}`;
  if (high === null) return `${money(low)} and up`;
  return `${money(low)} – ${money(high)}`;
}

export function ratingRangeLabel(range: NumRange): string {
  const [low, high] = range;
  if (low === null && high === null) return "Any";
  if (low === null) return `Up to ${high}`;
  if (high === null) return `${low} and up`;
  return `${low} – ${high}`;
}
