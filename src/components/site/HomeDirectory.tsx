import Link from "next/link";
import type { CSSProperties } from "react";
import { bottleCount, type BottleEntry, type Catalog } from "@/lib/catalog";
import type { WhiskeyStyle } from "@/types/whiskey";
import RatingBadge from "@/components/site/RatingBadge";
import RevealOnScroll from "@/components/site/RevealOnScroll";

const STYLE_ORDER: WhiskeyStyle[] = [
  "Bourbon",
  "Wheated Bourbon",
  "High Rye Bourbon",
  "Rye Whiskey",
  "Tennessee Whiskey",
  "Wheat Whiskey",
  "American Single Malt",
  "Blended American",
  "Canadian Whisky",
];

/** Ceiling for the "best value" list, in dollars. */
const VALUE_PRICE = 50;

/** One width and one pair of margins for everything below the explorer. */
const PAGE = "mx-auto w-full max-w-[2200px] px-5 sm:px-6";
const RULE = "1px solid rgb(var(--ink-rgb) / 0.12)";

function delay(ms: number): CSSProperties {
  return { "--reveal-delay": `${ms}ms` } as CSSProperties;
}

function RankedItem({
  entry,
  rank,
  detail,
  className = "",
}: {
  entry: BottleEntry;
  rank?: number;
  detail?: string;
  className?: string;
}) {
  return (
    <li className={`cc-row ${className}`}>
      <Link href={entry.path} className="flex items-baseline gap-3 py-2.5">
        {rank !== undefined && (
          <span className="font-mono tabular-nums text-[12px] w-5 text-right flex-shrink-0" style={{ color: "var(--ink-muted)" }}>
            {rank}
          </span>
        )}
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] leading-snug">{entry.bottle.name}</span>
          <span className="cc-serif block text-[13px]" style={{ fontStyle: "italic", color: "rgb(var(--ink-rgb) / 0.6)" }}>
            {entry.brand.name}
            {detail ? <span style={{ fontStyle: "normal" }}> · {detail}</span> : null}
          </span>
        </span>
        <RatingBadge rating={entry.rating} />
      </Link>
    </li>
  );
}

/**
 * The part of the home page that exists in the HTML before any JavaScript
 * runs: what the site is, rankings the explorer doesn't show, and a link to
 * every distillery. The explorer above it is a client-only canvas, so without
 * this a crawler sees a page with almost no text and a single link.
 *
 * Laid out on one wide grid with the same side margins as the explorer's
 * header, so the page reads as one piece from top to bottom.
 */
export default function HomeDirectory({ catalog }: { catalog: Catalog }) {
  const { brands, bottles, ranked } = catalog;
  // The overall top ten is already in the explorer's leaderboard, directly
  // above; this list answers a different question.
  const bestValue = ranked.filter((e) => e.bottle.price > 0 && e.bottle.price <= VALUE_PRICE).slice(0, 10);
  const byStyle = STYLE_ORDER.map((style) => ({
    style,
    total: bottles.filter((e) => e.bottle.style === style).length,
    best: ranked.filter((e) => e.bottle.style === style).slice(0, 2),
  })).filter((g) => g.best.length > 0);
  const directory = brands
    .filter((b) => catalog.brandPaths.has(b.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const ratingTotal = Object.values(catalog.ratings).reduce((sum, r) => sum + r.count, 0);

  const sections = [
    { href: "#catalog", label: "About the catalog" },
    ...(bestValue.length > 0 ? [{ href: "#best-value", label: `Best under $${VALUE_PRICE}` }] : []),
    ...(byStyle.length > 0 ? [{ href: "#by-style", label: "Best by style" }] : []),
    { href: "#distilleries", label: `All ${directory.length} distilleries` },
  ];

  return (
    <div>
      <RevealOnScroll />

      {/* The seam: closes the explorer and says what is further down. */}
      <nav
        aria-label="On this page"
        style={{ borderTop: RULE, borderBottom: RULE, background: "rgb(var(--panel-rgb) / 0.7)" }}
      >
        {/* On a phone the links scroll sideways; the scrollbar itself is hidden. */}
        <div
          className={`${PAGE} h-12 flex items-center gap-x-6 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
        >
          <span className="cc-mono-label flex-shrink-0" aria-hidden="true" style={{ color: "rgb(var(--ink-rgb) / 0.45)" }}>
            Below ↓
          </span>
          {sections.map((s) => (
            <a key={s.href} href={s.href} className="cc-mono-label cc-link flex-shrink-0" style={{ textDecoration: "none" }}>
              {s.label}
            </a>
          ))}
        </div>
      </nav>

      {/* ── What this is, and the best-value list ── */}
      <div className={`${PAGE} pt-7 pb-14`}>
        <div className="grid gap-x-16 gap-y-12 lg:grid-cols-12">
          <section id="catalog" className="lg:col-span-6 xl:col-span-5 scroll-mt-[68px]">
            <p className="cc-mono-label">About the catalog</p>
            <div data-reveal>
              <h1
                className="cc-serif mt-4 leading-[1.08] tracking-tight"
                style={{ fontSize: "clamp(2rem, 4vw, 3.25rem)", fontWeight: 400, textWrap: "balance" }}
              >
                A community catalog of American whiskey
              </h1>
              <p className="cc-serif mt-5 max-w-[38rem] text-[18px] leading-[1.65]" style={{ color: "rgb(var(--ink-rgb) / 0.8)" }}>
                Common Cask maps {bottles.length} bottles from {brands.length} distilleries and independent bottlers —
                bourbon, rye, wheated bourbon, Tennessee whiskey and American single malt — each with its proof, age,
                suggested retail price, rarity and a community rating out of 10
                {ratingTotal > 0 ? `, drawn from ${ratingTotal.toLocaleString("en-US")} ratings` : ""}. No sponsored
                placements and no paid rankings.
              </p>
              <p className="mt-4 max-w-[38rem] text-[15px] leading-relaxed" style={{ color: "rgb(var(--ink-rgb) / 0.7)" }}>
                Use the explorer above to search, sort and group every bottle, and select one to see its details or
                rate it. Most ratings are scores from public whiskey reviews on Reddit; the rest come from members
                here. <Link href="/about#ratings" className="cc-link">How ratings work</Link>.
              </p>
              <p className="mt-3 max-w-[38rem] text-[15px] leading-relaxed" style={{ color: "rgb(var(--ink-rgb) / 0.7)" }}>
                Missing something? Sign in and use <em>Submit a Bottle</em> — every entry is reviewed before it goes
                live.
              </p>
            </div>
          </section>

          {bestValue.length > 0 && (
            <section id="best-value" className="lg:col-span-6 xl:col-span-7 scroll-mt-[68px]" data-reveal style={delay(90)}>
              <p className="cc-mono-label hidden lg:block" aria-hidden="true">
                &nbsp;
              </p>
              <h2 className="cc-serif text-[24px] lg:mt-4" style={{ fontWeight: 400 }}>
                Best under ${VALUE_PRICE}
              </h2>
              <p className="text-[13px] mt-1" style={{ color: "var(--ink-muted)" }}>
                The highest-rated bottles with a suggested retail price of ${VALUE_PRICE} or less.
              </p>
              {/* Reads down the first column, then the second. */}
              <ol className="mt-3 xl:columns-2 xl:gap-x-12">
                {bestValue.map((e, i) => (
                  <RankedItem
                    key={e.bottle.id}
                    entry={e}
                    rank={i + 1}
                    detail={`$${e.bottle.price.toLocaleString("en-US")}`}
                    className="break-inside-avoid"
                  />
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>

      {/* ── Best by style ── */}
      {byStyle.length > 0 && (
        <section id="by-style" className="scroll-mt-[52px]" style={{ borderTop: RULE }}>
          <div className={`${PAGE} py-14`}>
            <div data-reveal>
              <h2 className="cc-serif text-[24px]" style={{ fontWeight: 400 }}>Best by style</h2>
              <p className="text-[13px] mt-1" style={{ color: "var(--ink-muted)" }}>
                The two highest-rated bottles in each style.
              </p>
            </div>
            <div className="mt-6 grid gap-x-12 gap-y-8 sm:grid-cols-2 xl:grid-cols-4">
              {byStyle.map((group, i) => (
                <div key={group.style} data-reveal style={delay((i % 4) * 70)}>
                  <h3 className="cc-mono-label pb-2" style={{ borderBottom: "1px solid rgb(var(--ink-rgb) / 0.25)" }}>
                    {group.style} <span style={{ color: "var(--ink-muted)" }}>· {group.total} bottles</span>
                  </h3>
                  <ul>
                    {group.best.map((e) => (
                      <RankedItem key={e.bottle.id} entry={e} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Every distillery ── */}
      <section id="distilleries" className="scroll-mt-[52px]" style={{ borderTop: RULE }}>
        <div className={`${PAGE} py-14`}>
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1" data-reveal>
            <h2 className="cc-serif text-[24px]" style={{ fontWeight: 400 }}>Browse by distillery</h2>
            <Link href="/brands" className="cc-link text-[14px]">All distilleries by state →</Link>
            <Link href="/releases" className="cc-link text-[14px]">New releases by month →</Link>
          </div>
          {/* Columns, not a grid: an A–Z list is scanned down, then across. */}
          <ul className="mt-5 sm:columns-2 lg:columns-4 2xl:columns-6 gap-x-10" data-reveal style={delay(70)}>
            {directory.map((brand) => (
              <li key={brand.id} className="cc-row break-inside-avoid">
                <Link href={catalog.brandPaths.get(brand.id)!} className="flex items-baseline justify-between gap-3 py-2.5">
                  <span className="text-[15px]">{brand.name}</span>
                  <span className="font-mono text-[12px] flex-shrink-0" style={{ color: "var(--ink-muted)" }}>
                    {bottleCount(catalog, brand)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
