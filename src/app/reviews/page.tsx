import Link from "next/link";
import type { Metadata } from "next";
import { getCatalog, proofOf, qualifiedName } from "@/lib/catalog";
import { fetchPublishedReviews } from "@/lib/reviews";
import { OG_IMAGES, SITE_TIME_ZONE, absoluteUrl } from "@/lib/site";
import { overallScore } from "@/types/review";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";

export const revalidate = 3600;

async function loadReviews() {
  const [catalog, reviews] = await Promise.all([getCatalog(), fetchPublishedReviews()]);
  // A review whose bottle has left the catalog has no page to link to.
  return reviews
    .map((review) => ({ review, entry: catalog.bottleById.get(review.bottleId) }))
    .filter((r): r is { review: (typeof reviews)[number]; entry: NonNullable<typeof r.entry> } => Boolean(r.entry));
}

export async function generateMetadata(): Promise<Metadata> {
  const items = await loadReviews();
  const description =
    "Bourbon and American whiskey reviews from Common Cask: every bottle scored for nose, palate, finish, complexity and value, with a seven-point flavor profile.";
  return {
    title: "Bourbon & American Whiskey Reviews",
    description,
    alternates: { canonical: "/reviews" },
    // Nothing to index until the first review is out.
    ...(items.length === 0 ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title: "Bourbon & American Whiskey Reviews | Common Cask",
      description,
      url: absoluteUrl("/reviews"),
      images: OG_IMAGES,
    },
  };
}

function formatDay(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: SITE_TIME_ZONE });
}

export default async function ReviewsIndexPage() {
  const items = await loadReviews();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Common Cask whiskey reviews",
    itemListElement: items.map(({ entry }, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: absoluteUrl(entry.path),
      name: `${qualifiedName(entry)} review`,
    })),
  };

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)", color: "var(--ink)" }}>
      <SiteHeader />

      <main className="max-w-5xl mx-auto px-5 sm:px-8 pt-10">
        {items.length > 0 && (
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        )}

        <header className="pb-8" style={{ borderBottom: "1px solid rgb(var(--ink-rgb) / 0.15)" }}>
          <h1
            className="cc-serif leading-[1.05] tracking-tight"
            style={{ fontSize: "clamp(2.2rem, 5vw, 3.4rem)", fontWeight: 400, textWrap: "balance" }}
          >
            Whiskey reviews
          </h1>
          <p className="cc-serif mt-4 max-w-2xl text-[17px] leading-[1.65]" style={{ color: "rgb(var(--ink-rgb) / 0.8)" }}>
            Bottles we have bought, opened and tasted. Each one is scored from 1 to 10 for nose, palate, finish and
            complexity, rated separately for value at the price paid, and charted across seven flavors so two
            bottles can be compared at a glance.
          </p>
        </header>

        {items.length === 0 ? (
          <p className="cc-serif mt-8 text-[17px]" style={{ fontStyle: "italic", color: "rgb(var(--ink-rgb) / 0.65)" }}>
            The first reviews are on their way. In the meantime,{" "}
            <Link href="/brands" className="cc-link">browse the distilleries</Link>.
          </p>
        ) : (
          <ol className="mt-8 grid gap-2">
            {items.map(({ review, entry }) => {
              const overall = overallScore(review.scores);
              const { bottle, brand } = entry;
              return (
                <li key={review.id}>
                  <Link href={entry.path} className="cc-card flex items-start gap-5 rounded-sm p-5">
                    <span
                      className="cc-serif tabular-nums flex-shrink-0 w-[4.25rem]"
                      style={{ fontSize: "2.25rem", lineHeight: 1, color: "var(--accent)" }}
                      aria-label={overall != null ? `Scored ${overall.toFixed(1)} out of 10` : undefined}
                    >
                      {overall != null ? overall.toFixed(1) : "—"}
                    </span>
                    <span className="flex-1 min-w-0">
                      <h2 className="text-[18px] font-medium leading-snug">{bottle.name}</h2>
                      <span className="block text-[13px] mt-1" style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}>
                        {[
                          brand.name,
                          bottle.style,
                          bottle.abv > 0 ? `${proofOf(bottle.abv)} proof` : null,
                          review.value != null ? `Value ${review.value.toFixed(1)}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      {review.headline.trim() && (
                        <span className="cc-serif block mt-2 text-[16px] leading-[1.5]" style={{ color: "rgb(var(--ink-rgb) / 0.85)" }}>
                          {review.headline.trim()}
                        </span>
                      )}
                    </span>
                    <time
                      dateTime={review.publishedAt ?? undefined}
                      className="font-mono text-[12px] flex-shrink-0 hidden sm:block pt-1"
                      style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}
                    >
                      {formatDay(review.publishedAt)}
                    </time>
                  </Link>
                </li>
              );
            })}
          </ol>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
