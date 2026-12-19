import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { unstable_noStore as noStore } from "next/cache";
import { Brand, Bottle, SubBrand, Submission, SubmissionData, SubmissionType, Profile, WhiskeyStyle } from "@/types/whiskey";

// ── Browser (authenticated) client ────────────────────────────────────────────
// Full auth client for sign-in/sign-out and authenticated writes (submitRating,
// submitEntry, upsertProfile, etc.).  Uses localStorage for session persistence.
let _client: SupabaseClient | null = null;

function getClient(): SupabaseClient | null {
  if (_client) return _client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url === "your-project-url" || key === "your-anon-key") return null;
  try {
    _client = createClient(url, key);
    return _client;
  } catch {
    return null;
  }
}

// ── Anonymous read-only client ────────────────────────────────────────────────
// PostgREST validates the JWT *before* applying RLS policies.  Even a table with
// `using (true)` returns 401 when the request carries an expired bearer token.
// To guarantee public reads always succeed, this client has NO session — it never
// sends an Authorization header.  PostgREST falls through to the `anon` role,
// which satisfies all our `using (true)` SELECT policies.
let _anonClient: SupabaseClient | null = null;

export function getAnonClient(): SupabaseClient | null {
  if (_anonClient) return _anonClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url === "your-project-url" || key === "your-anon-key") return null;
  try {
    _anonClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return _anonClient;
  } catch {
    return null;
  }
}

// ── Server (service role) client — only used in Server Components / Actions ───
export function getServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  try {
    return createClient(url, key, { auth: { persistSession: false } });
  } catch {
    return null;
  }
}

// ── Catalog ───────────────────────────────────────────────────────────────────
// Returns null if Supabase is not configured or tables are empty (caller falls back to static data)
export async function fetchCatalog(): Promise<Brand[] | null> {
  const client = getAnonClient();
  if (!client) return null;

  const [{ data: brandsData, error: be }, { data: subData, error: se }, { data: bottleData, error: bte }] =
    await Promise.all([
      client.from("brands").select("*").order("name"),
      client.from("sub_brands").select("*"),
      client.from("bottles").select("*"),
    ]);

  if (be || se || bte || !brandsData?.length) return null;

  return brandsData.map((b): Brand => ({
    id: b.id,
    name: b.name,
    country: b.country ?? "USA",
    region: b.region ?? "",
    isNDP: b.is_ndp ?? false,
    subBrands: (subData ?? [])
      .filter((s) => s.brand_id === b.id)
      .map((s): SubBrand => ({
        id: s.id,
        name: s.name,
        brandId: s.brand_id,
        bottles: (bottleData ?? [])
          .filter((bt) => bt.sub_brand_id === s.id)
          .map((bt): Bottle => ({
            id: bt.id,
            name: bt.name,
            subBrandId: bt.sub_brand_id,
            price: bt.price ?? 0,
            abv: bt.abv ?? 0,
            age: bt.age ?? undefined,
            rarity: bt.rarity ?? "common",
            rarityScore: bt.rarity_score ?? 0,
            description: bt.description ?? "",
            sourceDistillery: bt.source_distillery ?? undefined,
            source: (bt.entry_source as "official" | "community") ?? "official",
            availability: (bt.availability as "current" | "limited_release" | "discontinued") ?? "current",
            style: bt.style ? (bt.style as WhiskeyStyle) : undefined,
          })),
      })),
  }));
}

// ── Ratings ───────────────────────────────────────────────────────────────────

export async function fetchBottleRatings(bottleId: string) {
  const client = getAnonClient();
  if (!client) return [];
  const { data, error } = await client
    .from("ratings")
    .select("rating, nose, palate, finish, created_at")
    .eq("bottle_id", bottleId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function fetchAllAverageRatings(): Promise<
  Record<string, { avg: number; count: number }>
> {
  const client = getAnonClient();
  if (!client) return {};

  // Fast path: one grouped aggregate from the database instead of paging the
  // whole ratings table (~17k rows across ~21 requests on every load). The RPC
  // returns the raw per-bottle sum and count; the 0.1 rounding stays below so
  // the numbers are identical to the paging path.
  const { data: summary, error: summaryError } = await client.rpc("bottle_rating_summary");
  if (!summaryError && Array.isArray(summary)) {
    const fast: Record<string, { avg: number; count: number }> = {};
    for (const row of summary as {
      bottle_id: string;
      rating_sum: number | string;
      rating_count: number | string;
    }[]) {
      const count = Number(row.rating_count);
      if (!count) continue;
      fast[row.bottle_id] = {
        avg: Math.round((Number(row.rating_sum) / count) * 10) / 10,
        count,
      };
    }
    return fast;
  }

  // Fallback: paginate in 1000-row pages (PostgREST default max) until the
  // aggregate function above is deployed.
  const PAGE = 1_000;
  const map: Record<string, { sum: number; count: number }> = {};
  let offset = 0;

  while (true) {
    const { data, error } = await client
      .from("ratings")
      .select("bottle_id, rating")
      .range(offset, offset + PAGE - 1);
    // Don't throw — expired JWT causes PostgREST to reject even public reads.
    if (error || !data?.length) break;

    for (const row of data) {
      if (!map[row.bottle_id]) map[row.bottle_id] = { sum: 0, count: 0 };
      map[row.bottle_id].sum += row.rating;
      map[row.bottle_id].count += 1;
    }

    if (data.length < PAGE) break; // last page
    offset += PAGE;
  }

  return Object.fromEntries(
    Object.entries(map).map(([id, { sum, count }]) => [
      id,
      { avg: Math.round((sum / count) * 10) / 10, count },
    ])
  );
}

/**
 * How many ratings there are in total, and how many of those were imported
 * from public Reddit reviews (their session_id is "reddit_<post id>") rather
 * than entered by a Common Cask member. Two HEAD requests — no rows returned.
 */
export async function fetchRatingSourceCounts(): Promise<{ total: number; imported: number } | null> {
  const client = getAnonClient();
  if (!client) return null;
  const [all, imported] = await Promise.all([
    client.from("ratings").select("id", { count: "exact", head: true }),
    client.from("ratings").select("id", { count: "exact", head: true }).like("session_id", "reddit_%"),
  ]);
  if (all.error || imported.error || all.count == null || imported.count == null) return null;
  return { total: all.count, imported: imported.count };
}

export async function submitRating(payload: {
  bottleId: string;
  rating: number;
  nose?: string;
  palate?: string;
  finish?: string;
  sessionId: string;
  userId?: string;
}) {
  const client = getClient();
  if (!client) throw new Error("Supabase is not configured. Add credentials to .env.local");
  const { error } = await client.from("ratings").upsert(
    {
      bottle_id: payload.bottleId,
      rating: payload.rating,
      nose: payload.nose ?? null,
      palate: payload.palate ?? null,
      finish: payload.finish ?? null,
      session_id: payload.sessionId,
      user_id: payload.userId ?? null,
    },
    { onConflict: "bottle_id,session_id" }
  );
  if (error) throw error;
}

// ── Community Submissions ─────────────────────────────────────────────────────

export async function submitEntry(payload: {
  type: SubmissionType;
  data: SubmissionData;
  parentId?: string;
  parentName?: string;
  sessionId: string;
  userId?: string;
}) {
  const client = getClient();
  if (!client) throw new Error("Supabase is not configured. Add credentials to .env.local");
  const { error } = await client.from("submissions").insert({
    type: payload.type,
    data: payload.data,
    parent_id: payload.parentId ?? null,
    parent_name: payload.parentName ?? null,
    session_id: payload.sessionId,
    user_id: payload.userId ?? null,
  });
  if (error) throw error;
}

export async function fetchApprovedSubmissions(): Promise<Submission[]> {
  const client = getAnonClient();
  if (!client) return [];
  const { data, error } = await client
    .from("submissions")
    .select("*")
    .eq("status", "approved")
    .order("reviewed_at", { ascending: true });
  if (error) {
    console.warn("Could not load community submissions:", error.message);
    return [];
  }
  return (data ?? []).map(rowToSubmission);
}

export async function submitCorrection(payload: {
  bottleId: string;
  bottleName: string;
  note: string;
  sessionId: string;
  userId?: string;
}) {
  const client = getClient();
  if (!client) throw new Error("Supabase is not configured. Add credentials to .env.local");
  const { error } = await client.from("submissions").insert({
    type: "correction",
    data: { bottleDescription: payload.note },
    parent_id: payload.bottleId,
    parent_name: payload.bottleName,
    session_id: payload.sessionId,
    user_id: payload.userId ?? null,
  });
  if (error) throw error;
}

// ── Admin functions (use service role client) ─────────────────────────────────

export async function fetchPendingSubmissions(): Promise<Submission[]> {
  noStore(); // Always fetch live — never serve a cached result
  const client = getServiceClient();
  if (!client) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  const { data, error } = await client
    .from("submissions")
    .select("*")
    .eq("status", "pending")
    .order("submitted_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(rowToSubmission);
}

export async function fetchReviewedSubmissions(): Promise<Submission[]> {
  noStore(); // Always fetch live — never serve a cached result
  const client = getServiceClient();
  if (!client) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  const { data, error } = await client
    .from("submissions")
    .select("*")
    .neq("status", "pending")
    .order("reviewed_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []).map(rowToSubmission);
}

export async function reviewSubmission(
  id: string,
  status: "approved" | "rejected",
  adminNote?: string
) {
  const client = getServiceClient();
  if (!client) throw new Error("Service role key not configured");
  const { error } = await client
    .from("submissions")
    .update({
      status,
      admin_note: adminNote ?? null,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw error;
}

// ── Auth ──────────────────────────────────────────────────────────────────────

/** Approve or reject several submissions at once. */
export async function reviewSubmissions(
  ids: string[],
  status: "approved" | "rejected",
  adminNote?: string
) {
  if (ids.length === 0) return;
  const client = getServiceClient();
  if (!client) throw new Error("Service role key not configured");
  const { error } = await client
    .from("submissions")
    .update({
      status,
      admin_note: adminNote ?? null,
      reviewed_at: new Date().toISOString(),
    })
    .in("id", ids);
  if (error) throw error;
}

export async function signInWithGoogle() {
  const client = getClient();
  if (!client) throw new Error("Supabase is not configured");
  return client.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${typeof window !== "undefined" ? window.location.origin : ""}/auth/callback`,
    },
  });
}

export async function signInWithEmail(email: string, password: string) {
  const client = getClient();
  if (!client) throw new Error("Supabase is not configured");
  const { error } = await client.auth.signInWithPassword({ email, password });
  return { error };
}

export async function signUpWithEmail(email: string, password: string) {
  const client = getClient();
  if (!client) throw new Error("Supabase is not configured");
  const { data, error } = await client.auth.signUp({ email, password });
  return { user: data.user, error };
}

export async function signOut() {
  const client = getClient();
  if (!client) return;
  await client.auth.signOut();
}

export function getAuthClient() {
  return getClient();
}

// ── Profiles ──────────────────────────────────────────────────────────────────

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const client = getAnonClient();
  if (!client) return null;
  const { data, error } = await client
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();
  if (error || !data) return null;
  return rowToProfile(data);
}

export async function upsertProfile(userId: string, fields: Partial<Omit<Profile, "id">>) {
  const client = getClient();
  if (!client) throw new Error("Supabase is not configured");
  const { error } = await client.from("profiles").upsert({
    id: userId,
    display_name: fields.displayName,
    location: fields.location,
    favorite_style: fields.favoriteStyle,
    favorite_brand: fields.favoriteBrand,
    avatar_url: fields.avatarUrl,
  });
  if (error) throw error;
}

function rowToProfile(row: Record<string, unknown>): Profile {
  return {
    id: row.id as string,
    displayName: (row.display_name as string | null) ?? null,
    location: (row.location as string | null) ?? null,
    favoriteStyle: (row.favorite_style as string | null) ?? null,
    favoriteBrand: (row.favorite_brand as string | null) ?? null,
    avatarUrl: (row.avatar_url as string | null) ?? null,
  };
}

// ── Helper ────────────────────────────────────────────────────────────────────

function rowToSubmission(row: Record<string, unknown>): Submission {
  return {
    id: row.id as string,
    type: row.type as Submission["type"],
    data: row.data as SubmissionData,
    parentId: (row.parent_id as string | null) ?? undefined,
    parentName: (row.parent_name as string | null) ?? undefined,
    sessionId: row.session_id as string,
    status: row.status as Submission["status"],
    adminNote: (row.admin_note as string | null) ?? undefined,
    submittedAt: row.submitted_at as string,
    reviewedAt: (row.reviewed_at as string | null) ?? undefined,
  };
}
