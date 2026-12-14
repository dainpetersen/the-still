import { cache } from "react";
import { unstable_noStore as noStore } from "next/cache";
import { getAnonClient, getServiceClient } from "@/lib/supabase";
import {
  FLAVOR_AXES,
  FLAVOR_MAX,
  SCORE_FIELDS,
  SCORE_MAX,
  SCORE_MIN,
  emptyFlavor,
  emptyScores,
  type Review,
  type ReviewFields,
  type ReviewStatus,
} from "@/types/review";

/**
 * Reading and writing the `reviews` table.
 *
 * Public pages read through the anonymous client, so row-level security is
 * what keeps drafts private. The admin reads and writes with the service role
 * key, which only exists on the server.
 *
 * Every public read returns "no reviews" rather than throwing — a missing
 * table or an unreachable database must never take a bottle page down.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function rowToReview(row: Row): Review {
  const scores = emptyScores();
  for (const f of SCORE_FIELDS) scores[f.key] = num(row[`${f.key}_score`]);
  const flavor = emptyFlavor();
  for (const a of FLAVOR_AXES) flavor[a.key] = num(row.flavor?.[a.key]);
  return {
    id: row.id,
    bottleId: row.bottle_id,
    status: row.status as ReviewStatus,
    headline: row.headline ?? "",
    body: row.body ?? "",
    noseNotes: row.nose_notes ?? "",
    palateNotes: row.palate_notes ?? "",
    finishNotes: row.finish_notes ?? "",
    scores,
    value: num(row.value_score),
    flavor,
    pricePaid: num(row.price_paid),
    batch: row.batch ?? "",
    tastedOn: row.tasted_on ?? "",
    publishedAt: row.published_at ?? null,
    updatedAt: row.updated_at,
  };
}

/** Round to the nearest half point and keep inside the scale. */
function cleanScore(v: number | null): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  return Math.min(SCORE_MAX, Math.max(SCORE_MIN, Math.round(v * 2) / 2));
}

function cleanFlavor(v: number | null): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  return Math.min(FLAVOR_MAX, Math.max(0, Math.round(v)));
}

function fieldsToRow(f: ReviewFields): Row {
  const flavor: Record<string, number> = {};
  for (const a of FLAVOR_AXES) {
    const v = cleanFlavor(f.flavor[a.key]);
    if (v != null) flavor[a.key] = v;
  }
  const row: Row = {
    bottle_id: f.bottleId,
    headline: f.headline.trim(),
    body: f.body.trim(),
    nose_notes: f.noseNotes.trim(),
    palate_notes: f.palateNotes.trim(),
    finish_notes: f.finishNotes.trim(),
    value_score: cleanScore(f.value),
    flavor,
    price_paid: f.pricePaid != null && f.pricePaid > 0 ? Math.round(f.pricePaid * 100) / 100 : null,
    batch: f.batch.trim(),
    tasted_on: /^\d{4}-\d{2}-\d{2}$/.test(f.tastedOn) ? f.tastedOn : null,
  };
  for (const s of SCORE_FIELDS) row[`${s.key}_score`] = cleanScore(f.scores[s.key]);
  return row;
}

// ── Public reads ──────────────────────────────────────────────────────────────

/**
 * The published review of one bottle, if there is one. Wrapped in cache() so a
 * page's metadata and body share a single query per render.
 */
export const fetchPublishedReview = cache(async function fetchPublishedReview(bottleId: string): Promise<Review | null> {
  const client = getAnonClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from("reviews")
      .select("*")
      .eq("bottle_id", bottleId)
      .eq("status", "published")
      .maybeSingle();
    if (error || !data) return null;
    return rowToReview(data);
  } catch {
    return null;
  }
});

/** Every published review, newest first. */
export async function fetchPublishedReviews(): Promise<Review[]> {
  const client = getAnonClient();
  if (!client) return [];
  try {
    const { data, error } = await client
      .from("reviews")
      .select("*")
      .eq("status", "published")
      .order("published_at", { ascending: false });
    if (error || !data) return [];
    return data.map(rowToReview);
  } catch {
    return [];
  }
}

/** How many reviews are live — decides whether the site links to /reviews. */
export const countPublishedReviews = cache(async function countPublishedReviews(): Promise<number> {
  const client = getAnonClient();
  if (!client) return 0;
  try {
    const { count, error } = await client
      .from("reviews")
      .select("id", { count: "exact", head: true })
      .eq("status", "published");
    return error ? 0 : (count ?? 0);
  } catch {
    return 0;
  }
});

// ── Admin (service role) ──────────────────────────────────────────────────────

function admin() {
  const client = getServiceClient();
  if (!client) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  return client;
}

/** True when the reviews table hasn't been created in Supabase yet. */
export function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "PGRST205" || error.code === "42P01" || /could not find the table|does not exist/i.test(error.message ?? "");
}

/** Drafts and published reviews, most recently edited first. */
export async function fetchAllReviews(): Promise<{ reviews: Review[]; tableMissing: boolean }> {
  noStore();
  const { data, error } = await admin().from("reviews").select("*").order("updated_at", { ascending: false });
  if (isMissingTable(error)) return { reviews: [], tableMissing: true };
  if (error) throw error;
  return { reviews: (data ?? []).map(rowToReview), tableMissing: false };
}

export async function fetchReviewById(id: string): Promise<Review | null> {
  noStore();
  const { data, error } = await admin().from("reviews").select("*").eq("id", id).maybeSingle();
  if (error || !data) return null;
  return rowToReview(data);
}

/**
 * Create or update a review. `status` is only changed when given; publishing
 * stamps the publish date the first time and keeps it on later edits.
 */
export async function saveReviewRow(
  id: string | null,
  fields: ReviewFields,
  status?: ReviewStatus
): Promise<Review> {
  const client = admin();
  const now = new Date().toISOString();
  const row: Row = { ...fieldsToRow(fields), updated_at: now };

  if (id) {
    if (status) {
      row.status = status;
      if (status === "published") {
        const { data: existing } = await client.from("reviews").select("published_at").eq("id", id).maybeSingle();
        if (!existing?.published_at) row.published_at = now;
      }
    }
    const { data, error } = await client.from("reviews").update(row).eq("id", id).select("*").single();
    if (error) throw error;
    return rowToReview(data);
  }

  row.status = status ?? "draft";
  if (row.status === "published") row.published_at = now;
  const { data, error } = await client.from("reviews").insert(row).select("*").single();
  if (error) throw error;
  return rowToReview(data);
}

export async function deleteReviewRow(id: string): Promise<void> {
  const { error } = await admin().from("reviews").delete().eq("id", id);
  if (error) throw error;
}
