import type { BottleEntry, Catalog } from "@/lib/catalog";
import { SITE_TIME_ZONE } from "@/lib/site";

/**
 * The release calendar: bottles grouped by the month they came out.
 *
 * There is no release-date column. Every bottle added from a release calendar
 * (the 2026 backfill and the weekly release watch) ends its description with
 * "Released <Month> <Year>.", so the month is read from there. A bottle
 * without that sentence simply isn't on the calendar.
 */

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const RELEASED = new RegExp(`\\bReleased (?:in )?(${MONTHS.join("|")}) (\\d{4})\\b`, "i");

/** A month needs this many releases before it gets a page of its own. */
export const MIN_RELEASES_FOR_PAGE = 3;

export interface ReleaseMonth {
  year: number;
  /** 1–12 */
  month: number;
  /** "December 2026" */
  label: string;
  /** "december-2026" */
  slug: string;
  /** "/releases/december-2026" */
  path: string;
  /** Sorted by producer, then bottle name. */
  entries: BottleEntry[];
  /** After the current month: announced, not yet out. */
  upcoming: boolean;
}

export function releaseDateOf(description: string | undefined): { year: number; month: number } | null {
  const m = description?.match(RELEASED);
  if (!m) return null;
  const month = MONTHS.findIndex((name) => name.toLowerCase() === m[1].toLowerCase()) + 1;
  return month > 0 ? { year: Number(m[2]), month } : null;
}

function monthSlug(year: number, month: number): string {
  return `${MONTHS[month - 1].toLowerCase()}-${year}`;
}

/** The current year and month where the site's readers are. */
function thisMonth(): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: SITE_TIME_ZONE, year: "numeric", month: "numeric" }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return get("year") * 12 + get("month");
}

/** Every month that has its own page, newest first. */
export function releaseMonths(catalog: Catalog): ReleaseMonth[] {
  const now = thisMonth();
  const byKey = new Map<number, ReleaseMonth>();
  for (const entry of catalog.bottles) {
    const date = releaseDateOf(entry.bottle.description);
    if (!date) continue;
    const key = date.year * 12 + date.month;
    let group = byKey.get(key);
    if (!group) {
      const slug = monthSlug(date.year, date.month);
      group = {
        ...date,
        label: `${MONTHS[date.month - 1]} ${date.year}`,
        slug,
        path: `/releases/${slug}`,
        entries: [],
        upcoming: key > now,
      };
      byKey.set(key, group);
    }
    group.entries.push(entry);
  }
  return [...byKey.entries()]
    .filter(([, group]) => group.entries.length >= MIN_RELEASES_FOR_PAGE)
    .sort(([a], [b]) => b - a)
    .map(([, group]) => {
      group.entries.sort(
        (a, b) => a.brand.name.localeCompare(b.brand.name) || a.bottle.name.localeCompare(b.bottle.name)
      );
      return group;
    });
}

/** The calendar page a bottle belongs on, if its month has one. */
export function releaseMonthOf(entry: BottleEntry, months: ReleaseMonth[]): ReleaseMonth | undefined {
  const date = releaseDateOf(entry.bottle.description);
  return date ? months.find((m) => m.year === date.year && m.month === date.month) : undefined;
}

/** "14 producers", "1 producer" */
export function producerCount(month: ReleaseMonth): number {
  return new Set(month.entries.map((e) => e.brand.id)).size;
}
