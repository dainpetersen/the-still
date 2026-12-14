"use server";

import { revalidatePath } from "next/cache";
import { isAdminRequest } from "@/lib/adminAuth";
import { getCatalog } from "@/lib/catalog";
import { deleteReviewRow, fetchReviewById, isMissingTable, saveReviewRow } from "@/lib/reviews";
import { missingForPublish, type ReviewFields, type ReviewStatus } from "@/types/review";

export type SaveIntent = "save" | "publish" | "unpublish";

export type SaveResult =
  | { ok: true; id: string; status: ReviewStatus; path: string | null }
  | { ok: false; error: string };

/** Pages that show a review, so a change is visible without waiting an hour. */
async function refresh(bottleId: string): Promise<string | null> {
  const catalog = await getCatalog();
  const path = catalog.bottleById.get(bottleId)?.path ?? null;
  if (path) revalidatePath(path);
  revalidatePath("/reviews");
  revalidatePath("/sitemap.xml");
  revalidatePath("/admin/reviews");
  return path;
}

/**
 * Save the form. "save" keeps the review's current state (a new one starts as
 * a draft), "publish" puts it on the site and "unpublish" takes it back down.
 * Problems come back as a message rather than an exception so the form can
 * show them.
 */
export async function saveReview(id: string | null, fields: ReviewFields, intent: SaveIntent): Promise<SaveResult> {
  if (!(await isAdminRequest())) return { ok: false, error: "You're signed out. Sign in again, then save." };

  if (!fields.bottleId) return { ok: false, error: "Pick the bottle this review is for." };
  const catalog = await getCatalog();
  if (!catalog.bottleById.has(fields.bottleId)) {
    return { ok: false, error: "That bottle isn't in the catalog any more. Pick another." };
  }

  const existing = id ? await fetchReviewById(id) : null;
  const willBeLive = intent === "publish" || (intent === "save" && existing?.status === "published");
  if (willBeLive) {
    const missing = missingForPublish(fields);
    if (missing.length > 0) return { ok: false, error: `Before this can be published it needs ${missing.join("; ")}.` };
  }

  const status: ReviewStatus | undefined =
    intent === "publish" ? "published" : intent === "unpublish" ? "draft" : undefined;

  try {
    const saved = await saveReviewRow(id, fields, status);
    const path = await refresh(saved.bottleId);
    // Moving a review to a different bottle leaves the old page to clear too.
    if (existing && existing.bottleId !== saved.bottleId) await refresh(existing.bottleId);
    return { ok: true, id: saved.id, status: saved.status, path };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    if (isMissingTable(err)) {
      return { ok: false, error: "The reviews table hasn't been created in Supabase yet." };
    }
    if (err.code === "23505") {
      return { ok: false, error: "That bottle already has a review. Open it from the reviews list instead." };
    }
    return { ok: false, error: "That didn't save. Nothing was changed; try again." };
  }
}

export async function deleteReview(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!(await isAdminRequest())) return { ok: false, error: "You're signed out. Sign in again, then delete." };
  try {
    const existing = await fetchReviewById(id);
    await deleteReviewRow(id);
    if (existing) await refresh(existing.bottleId);
    return { ok: true };
  } catch {
    return { ok: false, error: "That didn't delete. Nothing was changed; try again." };
  }
}
