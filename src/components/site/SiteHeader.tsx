import Link from "next/link";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import { countPublishedReviews } from "@/lib/reviews";

/** Header for the catalog pages (the explorer on "/" has its own). */
export default async function SiteHeader() {
  // The Reviews link appears with the first published review.
  const hasReviews = (await countPublishedReviews()) > 0;
  return (
    <header style={{ borderBottom: "1px solid rgb(var(--ink-rgb) / 0.12)" }}>
      <div className="max-w-5xl mx-auto px-5 sm:px-8 h-[52px] flex items-center gap-6">
        <Link href="/" aria-label="Common Cask — home">
          <Logo />
        </Link>
        <nav aria-label="Primary" className="ml-auto flex items-center gap-5 text-[13px]">
          <Link href="/" className="cc-link" style={{ textDecoration: "none" }}>
            Explorer
          </Link>
          <Link href="/brands" className="cc-link" style={{ textDecoration: "none" }}>
            Distilleries
          </Link>
          <Link href="/releases" className="cc-link" style={{ textDecoration: "none" }}>
            New releases
          </Link>
          {hasReviews && (
            <Link href="/reviews" className="cc-link" style={{ textDecoration: "none" }}>
              Reviews
            </Link>
          )}
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
