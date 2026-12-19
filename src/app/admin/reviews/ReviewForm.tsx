"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import ReviewSection from "@/components/review/ReviewSection";
import {
  FLAVOR_AXES,
  FLAVOR_MAX,
  SCORE_FIELDS,
  SCORE_MAX,
  SCORE_MIN,
  SCORE_STEP,
  emptyFlavor,
  emptyScores,
  missingForPublish,
  overallScore,
  type Review,
  type ReviewFields,
  type ReviewStatus,
} from "@/types/review";
import { deleteReview, saveReview, type SaveIntent } from "./actions";

export interface BottleOption {
  id: string;
  name: string;
  brand: string;
  detail: string;
  path: string;
  /** Another review already covers this bottle. */
  reviewed: boolean;
}

const FIELD_STYLE: React.CSSProperties = {
  background: "rgba(255,255,255,0.05)",
  border: "1px solid rgba(255,255,255,0.14)",
  color: "#f5f5f5",
};
const LABEL = "block text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1.5";
const HINT = "text-xs text-gray-500 mt-1";

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function blank(): ReviewFields {
  return {
    bottleId: "",
    headline: "",
    body: "",
    noseNotes: "",
    palateNotes: "",
    finishNotes: "",
    scores: emptyScores(),
    value: null,
    flavor: emptyFlavor(),
    pricePaid: null,
    batch: "",
    tastedOn: today(),
  };
}

/** A 1–10 score: drag the slider or type the number. Empty until touched. */
function ScoreInput({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  const id = `score-${label.toLowerCase()}`;
  return (
    <div>
      <div className="flex items-center gap-3">
        <label htmlFor={id} className="w-24 text-sm font-medium">
          {label}
        </label>
        <input
          id={id}
          type="range"
          min={SCORE_MIN}
          max={SCORE_MAX}
          step={SCORE_STEP}
          value={value ?? 5.5}
          onChange={(e) => onChange(Number(e.target.value))}
          className="flex-1"
          style={{ accentColor: "#f59e0b", opacity: value == null ? 0.45 : 1 }}
        />
        <input
          type="number"
          aria-label={`${label} score`}
          min={SCORE_MIN}
          max={SCORE_MAX}
          step={SCORE_STEP}
          value={value ?? ""}
          placeholder="—"
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
          className="w-16 rounded-lg px-2 py-1.5 text-sm text-center font-mono"
          style={FIELD_STYLE}
        />
      </div>
      {hint && <p className={`${HINT} ml-[6.75rem]`}>{hint}</p>}
    </div>
  );
}

/** A 0–5 flavor intensity: one tap. */
function FlavorInput({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: number | null;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-24">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-[11px] text-gray-500 leading-tight">{hint}</div>
      </div>
      <div className="flex gap-1.5" role="radiogroup" aria-label={`${label} intensity`}>
        {Array.from({ length: FLAVOR_MAX + 1 }, (_, n) => {
          const on = value === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(n)}
              className="h-9 w-9 rounded-lg text-sm font-mono transition-colors"
              style={
                on
                  ? { background: "rgba(245,158,11,0.25)", border: "1px solid #f59e0b", color: "#fbbf24" }
                  : { background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.12)", color: "#9ca3af" }
              }
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function ReviewForm({
  review,
  bottles,
  justSaved,
}: {
  review: Review | null;
  bottles: BottleOption[];
  /** Set on the first load after a new review was saved, to confirm it. */
  justSaved?: boolean;
}) {
  const router = useRouter();
  const id = review?.id ?? null;
  const [status, setStatus] = useState<ReviewStatus>(review?.status ?? "draft");
  const [fields, setFields] = useState<ReviewFields>(() => {
    if (!review) return blank();
    // Keep only the editable fields; id, status and dates live in their own state.
    const base = blank();
    return Object.fromEntries(Object.keys(base).map((k) => [k, review[k as keyof ReviewFields]])) as unknown as ReviewFields;
  });
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string; path?: string | null } | null>(() =>
    justSaved && review
      ? review.status === "published"
        ? {
            kind: "ok",
            text: "Published. It's on the site now.",
            path: bottles.find((b) => b.id === review.bottleId)?.path,
          }
        : { kind: "ok", text: "Draft saved. Only you can see it." }
      : null
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [isPending, startTransition] = useTransition();

  function set<K extends keyof ReviewFields>(key: K, value: ReviewFields[K]) {
    setFields((f) => ({ ...f, [key]: value }));
    setDirty(true);
  }

  const bottle = bottles.find((b) => b.id === fields.bottleId);
  const matches = useMemo(() => {
    // "blantons" should find "Blanton's", and "makers 46" "Maker's Mark 46".
    const plain = (t: string) =>
      t
        .toLowerCase()
        .replace(/['’.]/g, "")
        .replace(/[^a-z0-9]+/g, " ");
    const words = plain(query).split(" ").filter(Boolean);
    if (words.length === 0) return [];
    return bottles
      .filter((b) => {
        const hay = plain(`${b.name} ${b.brand}`);
        return words.every((w) => hay.includes(w));
      })
      .slice(0, 8);
  }, [query, bottles]);

  const missing = missingForPublish(fields);
  const overall = overallScore(fields.scores);
  const words = fields.body.trim() ? fields.body.trim().split(/\s+/).length : 0;

  function submit(intent: SaveIntent) {
    setMessage(null);
    setConfirmDelete(false);
    startTransition(async () => {
      const result = await saveReview(id, fields, intent);
      if (!result.ok) {
        setMessage({ kind: "error", text: result.error });
        return;
      }
      if (!id) {
        // A first save gives the review its own address. Load that page (it
        // confirms the save itself) so a reload or a later edit lands on the
        // saved review rather than on a second blank one.
        setDirty(false);
        router.replace(`/admin/reviews/${result.id}?saved=1`);
        return;
      }
      setDirty(false);
      setStatus(result.status);
      setMessage({
        kind: "ok",
        text:
          intent === "publish"
            ? "Published. It's on the site now."
            : intent === "unpublish"
              ? "Taken off the site. It's a draft again."
              : result.status === "published"
                ? "Saved. The live review is updated."
                : "Draft saved. Only you can see it.",
        path: result.status === "published" ? result.path : null,
      });
    });
  }

  function remove() {
    if (!id) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    startTransition(async () => {
      const result = await deleteReview(id);
      if (!result.ok) {
        setMessage({ kind: "error", text: result.error ?? "That didn't delete." });
        return;
      }
      router.push("/admin/reviews");
    });
  }

  const live = status === "published";

  return (
    <div className="max-w-[1400px] mx-auto px-6 py-8 grid gap-10 xl:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
      {/* ── The form ─────────────────────────────────────────────── */}
      <div className="space-y-9">
        <section>
          <span className={LABEL}>Bottle</span>
          {bottle ? (
            <div className="rounded-xl p-4 flex items-center gap-3" style={{ background: "rgba(10,10,20,0.85)", border: "1px solid rgba(245,158,11,0.25)" }}>
              <span className="flex-1 min-w-0">
                <span className="block font-semibold text-sm">{bottle.name}</span>
                <span className="block text-xs text-gray-400">{[bottle.brand, bottle.detail].filter(Boolean).join(" · ")}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  set("bottleId", "");
                  setQuery("");
                }}
                className="text-xs px-3 py-1.5 rounded-lg"
                style={{ border: "1px solid rgba(255,255,255,0.14)", color: "#9ca3af" }}
              >
                Change
              </button>
            </div>
          ) : (
            <div>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Eagle Rare 10"
                aria-label="Find a bottle"
                autoFocus
                className="w-full rounded-lg px-3 py-2.5 text-sm"
                style={FIELD_STYLE}
              />
              {query.trim() && (
                <ul className="mt-2 space-y-1">
                  {matches.length === 0 && (
                    <li className="text-sm text-gray-500 italic px-1 py-2">
                      No bottle by that name. It has to be in the catalog before it can be reviewed.
                    </li>
                  )}
                  {matches.map((b) => (
                    <li key={b.id}>
                      <button
                        type="button"
                        disabled={b.reviewed}
                        onClick={() => set("bottleId", b.id)}
                        className="w-full text-left rounded-lg px-3 py-2 text-sm transition-colors hover:bg-white/5 disabled:opacity-40"
                        style={{ border: "1px solid rgba(255,255,255,0.08)" }}
                      >
                        <span className="font-medium">{b.name}</span>
                        <span className="text-xs text-gray-400">
                          {" "}
                          · {b.brand}
                          {b.detail ? ` · ${b.detail}` : ""}
                          {b.reviewed ? " · already reviewed" : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <section>
          <label htmlFor="headline" className={LABEL}>
            Verdict in one line
          </label>
          <input
            id="headline"
            value={fields.headline}
            onChange={(e) => set("headline", e.target.value)}
            maxLength={160}
            placeholder="A rich, oak-forward bourbon that earns its price."
            className="w-full rounded-lg px-3 py-2.5 text-sm"
            style={FIELD_STYLE}
          />
          <p className={HINT}>Shown above the review and in Google results. {fields.headline.length}/160</p>
        </section>

        <section>
          <span className={LABEL}>
            Scores, 1 to 10{overall != null ? ` — overall ${overall.toFixed(1)}` : ""}
          </span>
          <div className="space-y-3">
            {SCORE_FIELDS.map((f) => (
              <ScoreInput
                key={f.key}
                label={f.label}
                value={fields.scores[f.key]}
                onChange={(v) => set("scores", { ...fields.scores, [f.key]: v })}
              />
            ))}
            <div className="pt-3" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
              <ScoreInput
                label="Value"
                hint="For the price you paid. Kept out of the overall."
                value={fields.value}
                onChange={(v) => set("value", v)}
              />
            </div>
          </div>
        </section>

        <section>
          <span className={LABEL}>Flavor, 0 (absent) to 5 (dominant)</span>
          <div className="space-y-2.5">
            {FLAVOR_AXES.map((a) => (
              <FlavorInput
                key={a.key}
                label={a.label}
                hint={a.hint}
                value={fields.flavor[a.key]}
                onChange={(v) => set("flavor", { ...fields.flavor, [a.key]: v })}
              />
            ))}
          </div>
        </section>

        <section>
          <label htmlFor="body" className={LABEL}>
            The review
          </label>
          <textarea
            id="body"
            value={fields.body}
            onChange={(e) => set("body", e.target.value)}
            rows={14}
            placeholder="Paste or dictate the review here. Leave a blank line between paragraphs."
            className="w-full rounded-lg px-3 py-2.5 text-sm leading-relaxed"
            style={FIELD_STYLE}
          />
          <p className={HINT}>
            {words} {words === 1 ? "word" : "words"}. A blank line starts a new paragraph.
          </p>
        </section>

        <section className="space-y-4">
          <span className={LABEL}>Short tasting notes (optional)</span>
          {(
            [
              ["noseNotes", "Nose", "Caramel, toasted oak, a little orange peel."],
              ["palateNotes", "Palate", "Brown sugar and baking spice, thick on the tongue."],
              ["finishNotes", "Finish", "Long and dry, with cocoa and char."],
            ] as const
          ).map(([key, label, example]) => (
            <div key={key} className="flex items-start gap-3">
              <label htmlFor={key} className="w-24 text-sm font-medium pt-2">
                {label}
              </label>
              <textarea
                id={key}
                value={fields[key]}
                onChange={(e) => set(key, e.target.value)}
                rows={2}
                placeholder={example}
                className="flex-1 rounded-lg px-3 py-2 text-sm"
                style={FIELD_STYLE}
              />
            </div>
          ))}
        </section>

        <section>
          <span className={LABEL}>About this bottle (optional)</span>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="pricePaid" className="block text-xs text-gray-400 mb-1">
                Price paid ($)
              </label>
              <input
                id="pricePaid"
                type="number"
                min={0}
                step={1}
                value={fields.pricePaid ?? ""}
                onChange={(e) => set("pricePaid", e.target.value === "" ? null : Number(e.target.value))}
                placeholder="85"
                className="w-full rounded-lg px-3 py-2 text-sm"
                style={FIELD_STYLE}
              />
            </div>
            <div>
              <label htmlFor="tastedOn" className="block text-xs text-gray-400 mb-1">
                Tasted on
              </label>
              <input
                id="tastedOn"
                type="date"
                value={fields.tastedOn}
                onChange={(e) => set("tastedOn", e.target.value)}
                className="w-full rounded-lg px-3 py-2 text-sm"
                style={{ ...FIELD_STYLE, colorScheme: "dark" }}
              />
            </div>
            <div>
              <label htmlFor="batch" className="block text-xs text-gray-400 mb-1">
                Batch or barrel
              </label>
              <input
                id="batch"
                value={fields.batch}
                onChange={(e) => set("batch", e.target.value)}
                maxLength={80}
                placeholder="Batch C925"
                className="w-full rounded-lg px-3 py-2 text-sm"
                style={FIELD_STYLE}
              />
            </div>
          </div>
          <p className={HINT}>These show under the review. They tell readers, and Google, that you tasted this exact bottle.</p>
        </section>

        {/* ── Save bar ──────────────────────────────────────────── */}
        <section className="pt-6" style={{ borderTop: "1px solid rgba(245,158,11,0.2)" }}>
          <p className="text-xs text-gray-400 mb-3">
            {live ? "This review is live on the site." : id ? "This is a draft. Only you can see it." : "Not saved yet."}
            {dirty ? " You have unsaved changes." : ""}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => submit("save")}
              disabled={isPending}
              className="px-4 py-2.5 rounded-lg text-sm font-semibold transition-opacity disabled:opacity-40"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.2)", color: "#e5e7eb" }}
            >
              {isPending ? "Saving…" : live ? "Save changes" : "Save draft"}
            </button>
            {live ? (
              <button
                type="button"
                onClick={() => submit("unpublish")}
                disabled={isPending}
                className="px-4 py-2.5 rounded-lg text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ background: "rgba(245,158,11,0.1)", border: "1px solid rgba(245,158,11,0.4)", color: "#f59e0b" }}
              >
                Take off the site
              </button>
            ) : (
              <button
                type="button"
                onClick={() => submit("publish")}
                disabled={isPending}
                className="px-4 py-2.5 rounded-lg text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ background: "rgba(34,197,94,0.16)", border: "1px solid rgba(34,197,94,0.45)", color: "#4ade80" }}
              >
                Publish
              </button>
            )}
            {id && (
              <button
                type="button"
                onClick={remove}
                disabled={isPending}
                className="ml-auto px-3 py-2 rounded-lg text-xs font-semibold transition-opacity disabled:opacity-40"
                style={{ border: "1px solid rgba(220,38,38,0.4)", color: "#f87171" }}
              >
                {confirmDelete ? "Delete for good — press again" : "Delete review"}
              </button>
            )}
          </div>

          {!live && missing.length > 0 && (
            <p className="mt-3 text-xs text-gray-500">Still needed before publishing: {missing.join("; ")}.</p>
          )}
          {message && (
            <p role="status" className="mt-3 text-sm" style={{ color: message.kind === "ok" ? "#4ade80" : "#fca5a5" }}>
              {message.text}
              {message.path && (
                <>
                  {" "}
                  <a href={message.path} target="_blank" rel="noopener noreferrer" className="underline">
                    View the page
                  </a>
                </>
              )}
            </p>
          )}
        </section>
      </div>

      {/* ── Live preview, drawn exactly as the bottle page draws it ── */}
      <aside className="xl:sticky xl:top-6 xl:self-start">
        <span className={LABEL}>Preview</span>
        <div className="rounded-xl p-6 sm:p-8" style={{ background: "var(--bg)", color: "var(--ink)" }}>
          <p className="cc-serif text-[26px] leading-tight mb-6">{bottle ? bottle.name : "Pick a bottle"}</p>
          <ReviewSection review={fields} />
        </div>
      </aside>
    </div>
  );
}
