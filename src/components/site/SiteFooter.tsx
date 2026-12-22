import Link from "next/link";
import { countPublishedReviews } from "@/lib/reviews";

/** `wide` matches the home page, which runs edge to edge under the explorer. */
export default async function SiteFooter({ wide = false }: { wide?: boolean }) {
  const hasReviews = (await countPublishedReviews()) > 0;
  return (
    <footer
      className={wide ? "" : "mt-16"}
      style={{ borderTop: "1px solid rgb(var(--ink-rgb) / 0.12)", color: "rgb(var(--ink-rgb) / 0.6)" }}
    >
      <div
        className={`${wide ? "max-w-[2200px] px-5 sm:px-6" : "max-w-5xl px-5 sm:px-8"} mx-auto py-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]`}
      >
        <span className="cc-serif" style={{ fontStyle: "italic" }}>
          Common Cask — a community catalog of American whiskey. No paid rankings.
        </span>
        <nav aria-label="Footer" className="sm:ml-auto flex gap-5">
          <Link href="/" className="cc-link">Explorer</Link>
          <Link href="/brands" className="cc-link">All distilleries</Link>
          <Link href="/releases" className="cc-link">Release calendar</Link>
          {hasReviews && <Link href="/reviews" className="cc-link">Reviews</Link>}
          <Link href="/about" className="cc-link">About &amp; ratings</Link>
        </nav>
      </div>
    </footer>
  );
}
