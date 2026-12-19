export type RarityLevel = "common" | "limited" | "rare" | "allocated" | "unicorn";
export type ColorMode = "price" | "rating" | "rarity" | "brand";
export type DataSource = "official" | "community";
export type AvailabilityStatus = "current" | "limited_release" | "discontinued";
export type SubmissionType = "brand" | "sub_brand" | "bottle" | "correction";
export type SubmissionStatus = "pending" | "approved" | "rejected";

// Whiskey style taxonomy for Group By feature
export type WhiskeyStyle =
  | "Bourbon"
  | "Wheated Bourbon"
  | "High Rye Bourbon"
  | "Rye Whiskey"
  | "Wheat Whiskey"
  | "Tennessee Whiskey"
  | "Blended American"
  | "American Single Malt"
  | "Canadian Whisky";

// Treemap grouping modes
export type GroupMode = "distillery" | "style" | "state" | "ageTier" | "priceTier";

// Bubble chart size encoding modes
export type BubbleSizeMode = "price" | "rating" | "uniform";

// The explorer's three ways of drawing the catalog
export type ViewMode = "clusters" | "value" | "treemap";

// What the reader picks under "Color by": a specific measure, or whatever suits the view
export type ColorChoice = "auto" | Exclude<ColorMode, "brand">;

export interface Bottle {
  id: string;
  name: string;
  subBrandId: string;
  age?: number;             // years, undefined = NAS
  abv: number;             // percent
  price: number;           // USD retail
  rarity: RarityLevel;
  rarityScore: number;     // 1–100
  description: string;
  imageUrl?: string;        // bottle photo, e.g. "/bottles/peerless-small-batch-bourbon.webp"
  sourceDistillery?: string; // for NDP bottles, e.g. "MGP" or "Undisclosed"
  source?: DataSource;     // "official" | "community"
  availability?: AvailabilityStatus; // "current" | "limited_release" | "discontinued"
  style?: WhiskeyStyle;    // whiskey style for Group By feature
  // Populated from Supabase at runtime
  avgRating?: number;
  ratingCount?: number;
}

export interface SubBrand {
  id: string;
  name: string;
  brandId: string;
  bottles: Bottle[];
  source?: DataSource;
}

export interface Brand {
  id: string;
  name: string;
  country: string;
  region: string;
  state?: string;          // US state for Group By feature, e.g. "Kentucky"
  description?: string;
  subBrands: SubBrand[];
  isNDP?: boolean;         // Non-Distilling Producer
  source?: DataSource;
}

// D3 hierarchy node shapes
export interface TreemapDatum {
  name: string;
  type: "brand" | "subBrand" | "bottle" | "group";
  id?: string;
  value?: number;          // leaf value (drives rectangle size)
  price?: number;
  rarityScore?: number;
  rarity?: string;
  avgRating?: number;
  ratingCount?: number;
  abv?: number;
  age?: number;
  description?: string;
  isNDP?: boolean;
  source?: DataSource;
  sourceDistillery?: string;
  availability?: AvailabilityStatus;
  children?: TreemapDatum[];
}

export interface UserRating {
  bottleId: string;
  rating: number;          // 1–10
  nose?: string;
  palate?: string;
  finish?: string;
  createdAt: string;
}

// Submission types

// Used in bundled "New Distillery" submissions to carry bottle data inline
export interface BundledBottleData {
  name: string;
  abv: number;
  price: number;
  age?: number;
  rarity: RarityLevel;
  style?: WhiskeyStyle;
  description?: string;
  sourceDistillery?: string;
}

// Used in bundled "New Distillery" submissions to carry sub-brand + bottles inline
export interface BundledSubBrandData {
  name: string;
  bottles: BundledBottleData[];
}

export interface SubmissionData {
  // Brand fields
  brandName?: string;
  brandRegion?: string;
  brandIsNDP?: boolean;
  // Bundled sub-brands + bottles (new distillery path)
  bundledSubBrands?: BundledSubBrandData[];
  // Sub-brand fields (legacy separate submission)
  subBrandName?: string;
  // Bottle fields (legacy separate submission)
  bottleName?: string;
  bottleAbv?: number;
  bottlePrice?: number;
  bottleAge?: number;
  bottleRarity?: RarityLevel;
  bottleRarityScore?: number;
  bottleDescription?: string;
  bottleSourceDistillery?: string;
  bottleStyle?: WhiskeyStyle;
  bottleAvailability?: AvailabilityStatus;
  /**
   * Set by the weekly release watch. A curated entry is shown like the rest
   * of the catalog once approved, rather than marked as a community entry.
   */
  curated?: boolean;
  /** Where a release-watch entry came from, shown to the admin when reviewing. */
  release?: ReleaseSource;
}

export interface ReleaseSource {
  /** Producer name, for display. */
  producer?: string;
  /** Publication the release was found in. */
  source?: string;
  url?: string;
  /** The line as the source printed it. */
  listedAs?: string;
  details?: string;
  month?: string;
}

/** `session_id` of submissions queued by the weekly release watch. */
export const RELEASE_WATCH_SESSION = "release-watch";

export interface Submission {
  id: string;
  type: SubmissionType;
  data: SubmissionData;
  parentId?: string;
  parentName?: string;
  sessionId: string;
  status: SubmissionStatus;
  adminNote?: string;
  submittedAt: string;
  reviewedAt?: string;
}

// User profile (extends Supabase auth.users)
export interface Profile {
  id: string;
  displayName: string | null;
  location: string | null;
  favoriteStyle: string | null;
  favoriteBrand: string | null;
  avatarUrl: string | null;
}
