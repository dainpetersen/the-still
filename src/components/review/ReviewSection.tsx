import { REVIEW_AUTHOR, SITE_TIME_ZONE } from "@/lib/site";
import { paragraphs, type ReviewFields } from "@/types/review";
import ScoreBars from "./ScoreBars";
import FlavorRadar from "./FlavorRadar";

/**
 * The review as it appears on a bottle page. Also used, unchanged, as the live
 * preview beside the admin form — so what is typed there is what is published.
 */

function formatDay(iso: string): string {
  // A bare date ("2026-12-18") is already a calendar day, so it must not shift.
  const dayOnly = iso.length === 10;
  const d = new Date(dayOnly ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: dayOnly ? "UTC" : SITE_TIME_ZONE,
  });
}

export default function ReviewSection({
  review,
  publishedAt,
}: {
  review: ReviewFields;
  publishedAt?: string | null;
}) {
  const body = paragraphs(review.body);
  const notes = [
    { label: "Nose", text: review.noseNotes },
    { label: "Palate", text: review.palateNotes },
    { label: "Finish", text: review.finishNotes },
  ].filter((n) => n.text.trim());
  const details = [
    review.tastedOn ? `Tasted ${formatDay(review.tastedOn)}` : null,
    review.batch.trim() || null,
    review.pricePaid != null && review.pricePaid > 0 ? `Paid $${review.pricePaid.toLocaleString("en-US")}` : null,
  ].filter(Boolean);

  return (
    <section aria-labelledby="review-heading">
      <h2 id="review-heading" className="cc-mono-label">
        {REVIEW_AUTHOR} review
        {publishedAt ? (
          <>
            {" · "}
            <time dateTime={publishedAt}>{formatDay(publishedAt)}</time>
          </>
        ) : null}
      </h2>

      {review.headline.trim() && (
        <p
          className="cc-serif mt-3 leading-[1.3]"
          style={{ fontSize: "clamp(1.35rem, 2.6vw, 1.7rem)", color: "var(--ink)", textWrap: "balance" }}
        >
          {review.headline.trim()}
        </p>
      )}

      <div
        className="mt-6 grid gap-x-8 gap-y-8 rounded-sm p-5 sm:grid-cols-2"
        style={{ border: "1px solid rgb(var(--ink-rgb) / 0.14)", background: "rgb(var(--panel-rgb) / 0.7)" }}
      >
        <div>
          <h3 className="cc-mono-label mb-3">Score</h3>
          <ScoreBars scores={review.scores} value={review.value} pricePaid={review.pricePaid} />
        </div>
        <div>
          <h3 className="cc-mono-label mb-1">Flavor profile</h3>
          <FlavorRadar flavor={review.flavor} />
        </div>
      </div>

      {body.length > 0 && (
        <div className="cc-serif mt-7 flex flex-col gap-4 text-[18px] leading-[1.65]" style={{ color: "rgb(var(--ink-rgb) / 0.88)" }}>
          {body.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      )}

      {notes.length > 0 && (
        <dl className="mt-7">
          {notes.map((n) => (
            <div
              key={n.label}
              className="grid gap-x-4 py-3 sm:grid-cols-[5.5rem_minmax(0,1fr)]"
              style={{ borderTop: "1px solid rgb(var(--ink-rgb) / 0.1)" }}
            >
              <dt className="cc-mono-label pt-1">{n.label}</dt>
              <dd className="cc-serif text-[17px] leading-[1.6]" style={{ color: "rgb(var(--ink-rgb) / 0.85)" }}>
                {n.text.trim()}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {details.length > 0 && (
        <p className="mt-5 text-[13px]" style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}>
          {details.join(" · ")}
        </p>
      )}
    </section>
  );
}
