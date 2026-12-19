"use client";

import { useEffect } from "react";

/**
 * A short fade-and-rise for every `[data-reveal]` block as it scrolls into
 * view, once.
 *
 * Nothing is hidden in the HTML or the CSS: this hides a block only after the
 * page has loaded, only if it is still below the screen, and only when the
 * visitor hasn't asked for reduced motion. So crawlers, no-JavaScript visitors
 * and anything already on screen get the content exactly as it was rendered.
 *
 * Give a block `style={{ "--reveal-delay": "80ms" }}` to stagger it.
 */
export default function RevealOnScroll() {
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const blocks = [...document.querySelectorAll<HTMLElement>("[data-reveal]")];
    const fold = window.innerHeight;
    const waiting = blocks.filter((el) => el.getBoundingClientRect().top >= fold);
    for (const el of waiting) el.classList.add("cc-reveal-wait");

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("cc-reveal-in");
          observer.unobserve(entry.target);
        }
      },
      // Start a little after the block's top edge clears the bottom of the screen.
      { rootMargin: "0px 0px -6% 0px", threshold: 0.01 }
    );
    for (const el of waiting) observer.observe(el);

    return () => {
      observer.disconnect();
      for (const el of blocks) el.classList.remove("cc-reveal-wait", "cc-reveal-in");
    };
  }, []);

  return null;
}
