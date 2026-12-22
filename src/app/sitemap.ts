import type { MetadataRoute } from "next";
import { getCatalog } from "@/lib/catalog";
import { absoluteUrl } from "@/lib/site";
import { countPublishedReviews } from "@/lib/reviews";
import { releaseMonths } from "@/lib/releases";

export const revalidate = 3600;

// Every URL here must be the final, canonical URL (www, no redirect) and must
// match the page's own <link rel="canonical">.
//
// lastModified is deliberately omitted: the catalog has no per-row "updated"
// timestamp we can trust, and Google ignores lastmod once it catches a site
// reporting dates that don't match real content changes.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [catalog, reviewCount] = await Promise.all([getCatalog(), countPublishedReviews()]);

  const months = releaseMonths(catalog);

  return [
    { url: absoluteUrl("/"), changeFrequency: "daily", priority: 1 },
    { url: absoluteUrl("/brands"), changeFrequency: "weekly", priority: 0.9 },
    { url: absoluteUrl("/about"), changeFrequency: "monthly", priority: 0.4 },
    ...(months.length > 0 ? [{ url: absoluteUrl("/releases"), changeFrequency: "weekly" as const, priority: 0.8 }] : []),
    ...months.map((m) => ({ url: absoluteUrl(m.path), changeFrequency: "weekly" as const, priority: 0.7 })),
    // Listed only once there is something on it.
    ...(reviewCount > 0 ? [{ url: absoluteUrl("/reviews"), changeFrequency: "weekly" as const, priority: 0.8 }] : []),
    ...[...catalog.brandBySlug.keys()].map((slug) => ({
      url: absoluteUrl(`/brands/${slug}`),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...catalog.bottles.map((entry) => ({
      url: absoluteUrl(entry.path),
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
  ];
}
