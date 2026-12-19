/**
 * Common Cask's own bottle reviews — one per bottle, written in the admin.
 *
 * Two different things are recorded, and they are charted differently:
 *   • scores  (1–10)  — how good it is. Nose, palate, finish and complexity
 *                       average into the overall; value is kept apart because
 *                       it depends on the price paid, which changes.
 *   • flavor  (0–5)   — what it tastes like. Intensities, not quality; these
 *                       draw the radar.
 */

export const SCORE_FIELDS = [
  { key: "nose", label: "Nose" },
  { key: "palate", label: "Palate" },
  { key: "finish", label: "Finish" },
  { key: "complexity", label: "Complexity" },
] as const;

export type ScoreKey = (typeof SCORE_FIELDS)[number]["key"];

export const FLAVOR_AXES = [
  { key: "sweet", label: "Sweet", hint: "caramel, vanilla, honey" },
  { key: "fruit", label: "Fruit", hint: "cherry, apple, citrus, dried fruit" },
  { key: "spice", label: "Spice", hint: "rye spice, cinnamon, pepper" },
  { key: "oak", label: "Oak", hint: "char, tannin, leather, tobacco" },
  { key: "grain", label: "Grain", hint: "corn, bread, nuts" },
  { key: "floral", label: "Floral", hint: "flowers, herbs, mint" },
  { key: "heat", label: "Heat", hint: "how hot it drinks" },
] as const;

export type FlavorKey = (typeof FLAVOR_AXES)[number]["key"];

export const SCORE_MIN = 1;
export const SCORE_MAX = 10;
export const SCORE_STEP = 0.5;
export const FLAVOR_MAX = 5;

export type ReviewScores = Record<ScoreKey, number | null>;
export type ReviewFlavor = Record<FlavorKey, number | null>;

export type ReviewStatus = "draft" | "published";

/** Everything the admin form edits. */
export interface ReviewFields {
  bottleId: string;
  /** One-sentence verdict; also the search-result description. */
  headline: string;
  /** The review itself. Blank lines separate paragraphs. */
  body: string;
  noseNotes: string;
  palateNotes: string;
  finishNotes: string;
  scores: ReviewScores;
  value: number | null;
  flavor: ReviewFlavor;
  /** What the reviewer paid, in dollars. */
  pricePaid: number | null;
  /** Batch, barrel or bottling details from the label. */
  batch: string;
  /** YYYY-MM-DD */
  tastedOn: string;
}

export interface Review extends ReviewFields {
  id: string;
  status: ReviewStatus;
  publishedAt: string | null;
  updatedAt: string;
}

export function emptyScores(): ReviewScores {
  return { nose: null, palate: null, finish: null, complexity: null };
}

export function emptyFlavor(): ReviewFlavor {
  return { sweet: null, fruit: null, spice: null, oak: null, grain: null, floral: null, heat: null };
}

/** Average of the four quality scores, to one decimal; null until all are set. */
export function overallScore(scores: ReviewScores): number | null {
  const values = SCORE_FIELDS.map((f) => scores[f.key]);
  if (values.some((v) => v == null)) return null;
  const sum = (values as number[]).reduce((a, b) => a + b, 0);
  return Math.round((sum / values.length) * 10) / 10;
}

/** The review body as paragraphs. */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);
}

/** What still has to be filled in before a review can go live. */
export function missingForPublish(r: ReviewFields): string[] {
  const missing: string[] = [];
  if (!r.bottleId) missing.push("a bottle");
  if (r.headline.trim().length < 10) missing.push("a one-line verdict");
  if (r.body.trim().length < 200) missing.push("the review text (at least a short paragraph or two)");
  for (const f of SCORE_FIELDS) if (r.scores[f.key] == null) missing.push(`a ${f.label.toLowerCase()} score`);
  if (r.value == null) missing.push("a value score");
  const unset = FLAVOR_AXES.filter((a) => r.flavor[a.key] == null).map((a) => a.label.toLowerCase());
  if (unset.length > 0) missing.push(`flavor: ${unset.join(", ")}`);
  return missing;
}
