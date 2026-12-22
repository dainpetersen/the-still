import Link from "next/link";
import type { Metadata } from "next";
import { getCatalog, qualifiedName } from "@/lib/catalog";
import { producerCount, releaseMonths } from "@/lib/releases";
import { OG_IMAGES, absoluteUrl } from "@/lib/site";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";

export const revalidate = 3600;

const TITLE = "Bourbon & American Whiskey Release Calendar";

export async function generateMetadata(): Promise<Metadata> {
  const months = releaseMonths(await getCatalog());
  const total = months.reduce((sum, m) => sum + m.entries.length, 0);
  const description = `New bourbon, rye and American whiskey releases by month: ${total} bottles${months.length ? ` from ${months[months.length - 1].label} to ${months[0].label}` : ""}, each with proof, age, suggested retail price and community rating.`;
  return {
    title: TITLE,
    description,
    alternates: { canonical: "/releases" },
    openGraph: { title: `${TITLE} | Common Cask`, description, url: absoluteUrl("/releases"), images: OG_IMAGES },
  };
}

export default async function ReleasesIndexPage() {
  const months = releaseMonths(await getCatalog());
  const total = months.reduce((sum, m) => sum + m.entries.length, 0);
  const years = [...new Set(months.map((m) => m.year))];

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)", color: "var(--ink)" }}>
      <SiteHeader />

      <main className="max-w-5xl mx-auto px-5 sm:px-8 pt-10">
        <header className="pb-8" style={{ borderBottom: "1px solid rgb(var(--ink-rgb) / 0.15)" }}>
          <h1
            className="cc-serif leading-[1.05] tracking-tight"
            style={{ fontSize: "clamp(2.2rem, 5vw, 3.4rem)", fontWeight: 400, textWrap: "balance" }}
          >
            American whiskey release calendar
          </h1>
          <p className="cc-serif mt-4 max-w-2xl text-[17px] leading-[1.65]" style={{ color: "rgb(var(--ink-rgb) / 0.8)" }}>
            {total} new bourbon, rye and American whiskey releases, month by month. Each bottle is listed with its
            proof, age, suggested retail price and how the community has rated it so far.
          </p>
        </header>

        {months.length === 0 && (
          <p className="cc-serif mt-8 text-[17px]" style={{ color: "rgb(var(--ink-rgb) / 0.7)" }}>
            No releases are on the calendar yet.
          </p>
        )}

        <div className="flex flex-col gap-10 mt-8">
          {years.map((year) => (
            <section key={year}>
              <div className="flex items-center gap-3 mb-4">
                <h2 className="cc-serif text-[22px]" style={{ fontWeight: 400 }}>{year}</h2>
                <span aria-hidden="true" className="flex-1 h-px" style={{ background: "rgb(var(--ink-rgb) / 0.12)" }} />
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {months
                  .filter((m) => m.year === year)
                  .map((m) => {
                    const producers = producerCount(m);
                    return (
                      <li key={m.slug}>
                        <Link href={m.path} className="cc-card flex flex-col gap-1.5 rounded-sm p-4 h-full">
                          <span className="flex items-start justify-between gap-2">
                            <h3 className="text-[16px] font-medium leading-snug">{m.label}</h3>
                            {m.upcoming && (
                              <span className="cc-mono-label px-1 rounded-sm flex-shrink-0" style={{ border: "1px solid rgb(var(--ink-rgb) / 0.25)" }}>
                                Upcoming
                              </span>
                            )}
                          </span>
                          <span className="cc-serif text-[14px] leading-snug" style={{ fontStyle: "italic", color: "rgb(var(--ink-rgb) / 0.6)" }}>
                            {m.entries.slice(0, 3).map(qualifiedName).join(", ")}
                            {m.entries.length > 3 ? " and more" : ""}
                          </span>
                          <span className="font-mono text-[12px] mt-auto pt-1" style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}>
                            {m.entries.length} releases · {producers} {producers === 1 ? "producer" : "producers"}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
              </ul>
            </section>
          ))}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
