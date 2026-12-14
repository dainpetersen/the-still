import Link from "next/link";
import { notFound } from "next/navigation";
import { getCatalog, proofOf } from "@/lib/catalog";
import { fetchAllReviews, fetchReviewById } from "@/lib/reviews";
import type { Review } from "@/types/review";
import ReviewForm, { type BottleOption } from "../ReviewForm";

export const dynamic = "force-dynamic";

/** /admin/reviews/new writes a new review; any other id edits that one. */
export default async function AdminReviewEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id } = await params;
  const { saved } = await searchParams;
  const isNew = id === "new";

  let review: Review | null = null;
  let taken = new Set<string>();
  try {
    if (!isNew) review = await fetchReviewById(id);
    const { reviews } = await fetchAllReviews();
    taken = new Set(reviews.filter((r) => r.id !== id).map((r) => r.bottleId));
  } catch {
    // Without the database there is nothing to edit; a new review can still be
    // typed, and saving it reports the problem.
  }
  if (!isNew && !review) notFound();

  const catalog = await getCatalog();
  const bottles: BottleOption[] = catalog.bottles.map((e) => ({
    id: e.bottle.id,
    name: e.bottle.name,
    brand: e.brand.name,
    detail: [e.bottle.abv > 0 ? `${proofOf(e.bottle.abv)} proof` : null, e.bottle.price > 0 ? `$${e.bottle.price}` : null]
      .filter(Boolean)
      .join(" · "),
    path: e.path,
    reviewed: taken.has(e.bottle.id),
  }));

  return (
    <main
      className="min-h-screen"
      style={{ background: "linear-gradient(160deg, #0a0608 0%, #0f0a18 50%, #080a0f 100%)", color: "#f5f5f5" }}
    >
      <header className="px-6 py-3 flex items-center gap-4" style={{ borderBottom: "1px solid rgba(245,158,11,0.2)" }}>
        <Link href="/admin/reviews" className="text-xs" style={{ color: "rgba(245,158,11,0.7)" }}>
          ← Reviews
        </Link>
        <span className="font-bold text-sm">{isNew ? "New review" : "Edit review"}</span>
      </header>
      {/* Keyed by review so opening another one always starts from its own data. */}
      <ReviewForm key={review?.id ?? "new"} review={review} bottles={bottles} justSaved={saved === "1"} />
    </main>
  );
}
