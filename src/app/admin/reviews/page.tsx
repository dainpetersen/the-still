import Link from "next/link";
import { getCatalog } from "@/lib/catalog";
import { fetchAllReviews } from "@/lib/reviews";
import { SITE_TIME_ZONE } from "@/lib/site";
import { overallScore, type Review } from "@/types/review";

export const dynamic = "force-dynamic";

function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: SITE_TIME_ZONE });
}

export default async function AdminReviewsPage() {
  let reviews: Review[] = [];
  let tableMissing = false;
  let configError = false;
  try {
    ({ reviews, tableMissing } = await fetchAllReviews());
  } catch {
    configError = true;
  }
  const catalog = await getCatalog();

  const drafts = reviews.filter((r) => r.status === "draft");
  const published = reviews
    .filter((r) => r.status === "published")
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));

  const row = (r: Review) => {
    const entry = catalog.bottleById.get(r.bottleId);
    const overall = overallScore(r.scores);
    return (
      <li key={r.id}>
        <Link
          href={`/admin/reviews/${r.id}`}
          className="rounded-xl px-4 py-3 flex items-center gap-4 transition-colors hover:bg-white/5"
          style={{ background: "rgba(10,10,20,0.85)", border: "1px solid rgba(245,158,11,0.15)" }}
        >
          <span className="font-mono tabular-nums text-lg w-10" style={{ color: "#f59e0b" }}>
            {overall != null ? overall.toFixed(1) : "—"}
          </span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold text-sm truncate">
              {entry ? entry.bottle.name : `Unknown bottle (${r.bottleId})`}
            </span>
            <span className="block text-xs text-gray-400 truncate">
              {[entry?.brand.name, r.headline].filter(Boolean).join(" — ") || "No verdict yet"}
            </span>
          </span>
          <span className="text-xs text-gray-500 flex-shrink-0">
            {r.status === "published" ? `Published ${formatDate(r.publishedAt)}` : `Edited ${formatDate(r.updatedAt)}`}
          </span>
        </Link>
      </li>
    );
  };

  return (
    <main
      className="min-h-screen"
      style={{ background: "linear-gradient(160deg, #0a0608 0%, #0f0a18 50%, #080a0f 100%)", color: "#f5f5f5" }}
    >
      <header className="px-6 py-3 flex items-center gap-4" style={{ borderBottom: "1px solid rgba(245,158,11,0.2)" }}>
        <Link href="/admin" className="text-xs" style={{ color: "rgba(245,158,11,0.7)" }}>
          ← Admin
        </Link>
        <span className="font-bold text-sm">Reviews</span>
        <span className="ml-auto text-xs text-gray-500">
          {published.length} published · {drafts.length} {drafts.length === 1 ? "draft" : "drafts"}
        </span>
      </header>

      <div className="max-w-3xl mx-auto px-6 py-8 space-y-10">
        {configError && (
          <div
            className="rounded-xl p-4 text-sm"
            style={{ background: "rgba(220,38,38,0.1)", border: "1px solid rgba(220,38,38,0.3)", color: "#fca5a5" }}
          >
            Couldn&apos;t reach the database. Check that the service role key is set, then reload.
          </div>
        )}
        {tableMissing && (
          <div
            className="rounded-xl p-4 text-sm"
            style={{ background: "rgba(245,158,11,0.1)", border: "1px solid rgba(245,158,11,0.3)", color: "#fcd34d" }}
          >
            The reviews table hasn&apos;t been created in Supabase yet. Run the “Reviews” block at the end of{" "}
            <code className="font-mono">supabase-schema.sql</code> in the Supabase SQL editor, then reload this page.
          </div>
        )}

        <Link
          href="/admin/reviews/new"
          className="inline-block px-4 py-2.5 rounded-lg text-sm font-semibold"
          style={{ background: "rgba(245,158,11,0.16)", border: "1px solid rgba(245,158,11,0.45)", color: "#f59e0b" }}
        >
          Write a review
        </Link>

        <section>
          <h2 className="text-lg font-bold mb-4" style={{ color: "#f59e0b" }}>
            Drafts
          </h2>
          {drafts.length === 0 ? (
            <p className="text-sm text-gray-500 italic">No drafts. A review you save without publishing waits here.</p>
          ) : (
            <ul className="space-y-2">{drafts.map(row)}</ul>
          )}
        </section>

        <section>
          <h2 className="text-lg font-bold mb-4" style={{ color: "#4ade80" }}>
            Published
          </h2>
          {published.length === 0 ? (
            <p className="text-sm text-gray-500 italic">Nothing published yet.</p>
          ) : (
            <ul className="space-y-2">{published.map(row)}</ul>
          )}
        </section>
      </div>
    </main>
  );
}
