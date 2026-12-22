import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { RARITY_LABEL, decodeSlug, getCatalog, proofOf, qualifiedName } from "@/lib/catalog";
import { producerCount, releaseMonths, type ReleaseMonth } from "@/lib/releases";
import { OG_IMAGES, absoluteUrl } from "@/lib/site";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";
import Breadcrumbs from "@/components/site/Breadcrumbs";
import RatingBadge from "@/components/site/RatingBadge";

// A month's page picks up bottles approved after the build within the hour,
// and a month that didn't exist at build time renders on first request.
export const revalidate = 3600;
export const dynamicParams = true;

export async function generateStaticParams() {
  return releaseMonths(await getCatalog()).map((m) => ({ month: m.slug }));
}

type Params = { params: Promise<{ month: string }> };

async function findMonth(params: Params["params"]): Promise<{ months: ReleaseMonth[]; month?: ReleaseMonth }> {
  const slug = decodeSlug((await params).month);
  const months = releaseMonths(await getCatalog());
  return { months, month: months.find((m) => m.slug === slug) };
}

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;

/** One factual sentence about the month, built from its bottles. */
function summarize(month: ReleaseMonth): string {
  const producers = producerCount(month);
  const prices = month.entries.map((e) => e.bottle.price).filter((p) => p > 0);
  const range =
    prices.length > 1 && Math.min(...prices) !== Math.max(...prices)
      ? `, priced from ${dollars(Math.min(...prices))} to ${dollars(Math.max(...prices))}`
      : "";
  return `${month.entries.length} American whiskey releases from ${producers} ${producers === 1 ? "producer" : "producers"} ${month.upcoming ? "are expected" : "came out"} in ${month.label}${range}.`;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { month } = await findMonth(params);
  if (!month) return {};
  const title = `New Bourbon & Whiskey Releases: ${month.label}`;
  const names = month.entries.slice(0, 3).map(qualifiedName).join(", ");
  const description = `${summarize(month)} Including ${names}. Proof, age, suggested retail price and community ratings for each.`;
  return {
    title,
    description,
    alternates: { canonical: month.path },
    openGraph: { title: `${title} | Common Cask`, description, url: absoluteUrl(month.path), images: OG_IMAGES },
  };
}

export default async function ReleaseMonthPage({ params }: Params) {
  const { months, month } = await findMonth(params);
  if (!month) notFound();

  // `months` runs newest first.
  const at = months.indexOf(month);
  const newer = months[at - 1];
  const older = months[at + 1];

  const listJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `American whiskey releases, ${month.label}`,
    numberOfItems: month.entries.length,
    itemListElement: month.entries.map((e, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: qualifiedName(e),
      url: absoluteUrl(e.path),
    })),
  };

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)", color: "var(--ink)" }}>
      <SiteHeader />

      <main className="max-w-5xl mx-auto px-5 sm:px-8 pt-8">
        <Breadcrumbs currentPath={month.path} trail={[{ name: "Release calendar", path: "/releases" }, { name: month.label }]} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(listJsonLd) }} />

        <header className="pb-8" style={{ borderBottom: "1px solid rgb(var(--ink-rgb) / 0.15)" }}>
          <h1
            className="cc-serif leading-[1.05] tracking-tight"
            style={{ fontSize: "clamp(2.2rem, 5vw, 3.4rem)", fontWeight: 400, textWrap: "balance" }}
          >
            New whiskey releases: {month.label}
          </h1>
          <p className="cc-serif mt-4 max-w-2xl text-[17px] leading-[1.65]" style={{ color: "rgb(var(--ink-rgb) / 0.8)" }}>
            {summarize(month)} Prices are suggested retail; ratings are the community average so far.
          </p>
        </header>

        <ul className="mt-6">
          {month.entries.map((entry) => {
            const { bottle, brand, rating } = entry;
            const facts = [
              bottle.abv > 0 ? `${proofOf(bottle.abv)} proof` : null,
              bottle.age ? `${bottle.age} years` : null,
              RARITY_LABEL[bottle.rarity] ?? null,
            ].filter(Boolean);
            return (
              <li key={bottle.id} className="cc-row">
                <Link href={entry.path} className="flex items-center gap-4 py-3">
                  <span className="flex-1 min-w-0">
                    <h2 className="text-[16px] font-medium leading-snug">{bottle.name}</h2>
                    <span className="block text-[13px] mt-0.5" style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}>
                      {[brand.name, bottle.style, ...facts].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {bottle.price > 0 && (
                    <span className="font-mono tabular-nums text-[14px] flex-shrink-0">{dollars(bottle.price)}</span>
                  )}
                  <span className="w-[72px] text-right flex-shrink-0">
                    <RatingBadge rating={rating} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        <nav aria-label="Other months" className="mt-10 flex flex-wrap items-center justify-between gap-4 text-[14px]">
          {older ? <Link href={older.path} className="cc-link">← {older.label}</Link> : <span />}
          <Link href="/releases" className="cc-link">All months</Link>
          {newer ? <Link href={newer.path} className="cc-link">{newer.label} →</Link> : <span />}
        </nav>
      </main>

      <SiteFooter />
    </div>
  );
}
