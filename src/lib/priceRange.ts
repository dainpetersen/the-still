/**
 * A budget: the lowest and highest price to show. `null` on either side means
 * that side is open ("any").
 */
export type PriceRange = [number | null, number | null];

export const ANY_PRICE: PriceRange = [null, null];

/**
 * The prices the range slider stops at. They sit closer together where most
 * bottles are ($30 to $200) so each step moves a similar number of bottles.
 */
export const PRICE_STOPS = [15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000];

export function isAnyPrice(range: PriceRange): boolean {
  return range[0] === null && range[1] === null;
}

/** Both ends count: a $150 bottle is inside $50 to $150. */
export function inPriceRange(price: number, range: PriceRange): boolean {
  const [low, high] = range;
  return (low === null || price >= low) && (high === null || price <= high);
}

function money(value: number): string {
  return `$${value.toLocaleString("en-US")}`;
}

export function priceRangeLabel(range: PriceRange): string {
  const [low, high] = range;
  if (low === null && high === null) return "Any price";
  if (low === null) return `Up to ${money(high!)}`;
  if (high === null) return `${money(low)} and up`;
  return `${money(low)} – ${money(high)}`;
}
