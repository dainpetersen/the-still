import * as d3 from "d3";
import type { Bottle, Brand, BubbleSizeMode, ColorMode, GroupMode, WhiskeyStyle } from "@/types/whiskey";
import { getAgeTier, getPriceTier } from "@/data/whiskeys";
import {
  buildPriceScale,
  chartPalette,
  rarityScale,
  ratingScale,
  type ChartTheme,
} from "@/lib/colorScales";
import type { RatingMap } from "@/lib/ratings";

/**
 * What the explorer's three views (clusters, value map, treemap) share: one
 * flat record per bottle, how bottles are grouped and sized, the colour for a
 * bottle, and the words in its tooltip.
 */

export interface ChartNode {
  id: string;
  name: string;
  brandId: string;
  brandName: string;
  subBrandName: string;
  price: number;
  abv: number;
  age?: number;
  rarity: string;
  rarityScore: number;
  style?: WhiskeyStyle;
  state?: string;
  description: string;
  source?: string;
  isNDP?: boolean;
  availability?: string;
  sourceDistillery?: string;
  avgRating?: number;
  ratingCount?: number;
}

// ── Grouping ─────────────────────────────────────────────────────────────────

export function getGroupKey(bt: Pick<Bottle, "style" | "age" | "price">, brand: Pick<Brand, "name" | "state">, mode: GroupMode): string {
  switch (mode) {
    case "distillery": return brand.name;
    case "style":      return bt.style ?? "Unknown";
    case "state":      return brand.state ?? "Unknown";
    case "ageTier":    return getAgeTier(bt.age);
    case "priceTier":  return getPriceTier(bt.price);
  }
}

/** The same grouping, for a bottle that has already been flattened. */
export function groupKeyOf(node: ChartNode, mode: GroupMode): string {
  return getGroupKey(node, { name: node.brandName, state: node.state }, mode);
}

const STYLE_ORDER = [
  "Bourbon", "Wheated Bourbon", "High Rye Bourbon",
  "Rye Whiskey", "Wheat Whiskey", "Tennessee Whiskey", "Blended American",
  "American Single Malt", "Canadian Whisky",
];
const AGE_ORDER = ["NAS", "Young (1–7yr)", "Standard (8–12yr)", "Aged (13–17yr)", "Very Old (18+yr)"];
const PRICE_ORDER = ["Under $50", "$50–100", "$100–250", "$250+"];

export function canonicalOrder(groups: string[], mode: GroupMode): string[] {
  let order: string[] = [];
  if (mode === "style")     order = STYLE_ORDER;
  if (mode === "ageTier")   order = AGE_ORDER;
  if (mode === "priceTier") order = PRICE_ORDER;
  if (order.length) {
    const sorted = order.filter((g) => groups.includes(g));
    const rest   = groups.filter((g) => !order.includes(g)).sort();
    return [...sorted, ...rest];
  }
  return [...groups].sort();
}

/** "Distillery" → what a hovered group is called in a sentence. */
export const GROUP_NOUN: Record<GroupMode, string> = {
  distillery: "distillery",
  style: "style",
  state: "state",
  ageTier: "age tier",
  priceTier: "price tier",
};

// ── Size ─────────────────────────────────────────────────────────────────────

export function computeRadius(node: { avgRating?: number; price: number }, mode: BubbleSizeMode): number {
  if (mode === "uniform") return 12;
  if (mode === "rating") {
    const r = node.avgRating;
    if (!r) return 10;
    return d3.scaleSqrt().domain([0, 10]).range([6, 22]).clamp(true)(r);
  }
  // price
  return d3.scaleSqrt().domain([0, 3500]).range([6, 24]).clamp(true)(node.price);
}

// ── Nodes ────────────────────────────────────────────────────────────────────

export function buildChartNodes(brands: Brand[], ratings: RatingMap): ChartNode[] {
  const nodes: ChartNode[] = [];
  for (const brand of brands) {
    for (const sb of brand.subBrands) {
      for (const bt of sb.bottles) {
        const r = ratings[bt.id];
        nodes.push({
          id: bt.id,
          name: bt.name,
          brandId: brand.id,
          brandName: brand.name,
          subBrandName: sb.name,
          price: bt.price,
          abv: bt.abv,
          age: bt.age,
          rarity: bt.rarity,
          rarityScore: bt.rarityScore,
          style: bt.style,
          state: brand.state,
          description: bt.description,
          source: bt.source,
          isNDP: brand.isNDP,
          availability: bt.availability,
          sourceDistillery: bt.sourceDistillery,
          avgRating: r?.avg ?? bt.avgRating,
          ratingCount: r?.count ?? bt.ratingCount,
        });
      }
    }
  }
  return nodes;
}

// ── Colour ───────────────────────────────────────────────────────────────────

/** The colour modes the value map and treemap offer (they never colour by brand). */
export type ScaleColorMode = Exclude<ColorMode, "brand">;

export function buildColorFn(
  mode: ScaleColorMode,
  nodes: ChartNode[],
  theme: ChartTheme,
  /** The ratings the colours are spread across; see ratingColorDomain. */
  ratingDomain?: [number, number]
): (node: ChartNode) => string {
  if (mode === "price") {
    const scale = buildPriceScale(nodes.map((n) => n.price), theme);
    return (n) => scale.color(n.price);
  }
  if (mode === "rarity") {
    const scale = rarityScale(theme);
    return (n) => scale(n.rarityScore ?? 0);
  }
  const scale = ratingScale(theme, ratingDomain);
  const noData = chartPalette(theme).noData;
  return (n) => (n.avgRating ? scale(n.avgRating) : noData);
}

// ── Search ───────────────────────────────────────────────────────────────────

export function matchesQuery(node: ChartNode, query: string): boolean {
  const q = query.toLowerCase().trim();
  return (
    !q ||
    node.name.toLowerCase().includes(q) ||
    node.brandName.toLowerCase().includes(q) ||
    node.subBrandName.toLowerCase().includes(q) ||
    (node.style ?? "").toLowerCase().includes(q)
  );
}

// ── Tooltip ──────────────────────────────────────────────────────────────────

/** Escape text before it goes into the tooltip's HTML. */
export function esc(text: string | number | undefined | null): string {
  return String(text ?? "").replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;"
  );
}

export function bottleTooltipHtml(d: ChartNode, rating?: { avg: number; count: number }): string {
  const ratingLine = rating
    ? `<div style="color:var(--accent);margin-top:5px;font-family:Georgia,serif;font-size:13px;">★ ${rating.avg.toFixed(1)} <span style="color:rgb(var(--ink-rgb) / 0.6);font-size:12px;">(${rating.count} rating${rating.count !== 1 ? "s" : ""})</span></div>`
    : `<div style="color:var(--ink-muted);margin-top:5px;font-size:12px;">Not yet rated</div>`;
  const ageStr = d.age ? `${d.age}yr` : "NAS";
  const badges = [
    d.source === "community" ? `<span style="color:rgb(var(--community-rgb));font-size:11px;border:1px solid rgb(var(--community-rgb) / 0.4);padding:1px 5px;border-radius:2px;">Community</span>` : "",
    d.isNDP ? `<span style="color:rgb(var(--brown-rgb) / 0.85);font-size:11px;border:1px solid rgb(var(--brown-rgb) / 0.3);padding:1px 5px;border-radius:2px;">NDP</span>` : "",
  ].filter(Boolean).join(" ");

  return `
    <div style="font-weight:700;font-size:14px;color:var(--ink);margin-bottom:2px;font-family:Georgia,serif;">${esc(d.name)}</div>
    <div style="font-size:12px;color:rgb(var(--ink-rgb) / 0.6);margin-bottom:4px;">${esc(d.brandName)} · ${esc(d.subBrandName)}</div>
    <div style="font-size:12.5px;color:rgb(var(--ink-rgb) / 0.8);">$${esc(d.price)} · ${esc(d.abv)}% ABV · ${esc(ageStr)}</div>
    <div style="font-size:12px;color:rgb(var(--ink-rgb) / 0.6);text-transform:capitalize;">${esc(d.rarity)}</div>
    ${ratingLine}
    ${d.sourceDistillery ? `<div style="font-size:12px;color:var(--ink-muted);margin-top:3px;">Source: ${esc(d.sourceDistillery)}</div>` : ""}
    ${d.description ? `<div style="font-size:12px;color:rgb(var(--ink-rgb) / 0.65);margin-top:6px;max-width:240px;line-height:1.45;">${esc(d.description.slice(0, 120))}${d.description.length > 120 ? "…" : ""}</div>` : ""}
    ${badges ? `<div style="margin-top:6px;display:flex;gap:4px;">${badges}</div>` : ""}
    <div style="font-size:11px;color:var(--ink-muted);margin-top:6px;">Click for details</div>
  `;
}

export interface ChartTooltip {
  show: (event: MouseEvent, html: string) => void;
  move: (event: MouseEvent) => void;
  hide: () => void;
  destroy: () => void;
}

/** A tooltip that follows the pointer and stays inside the window. */
export function createChartTooltip(): ChartTooltip {
  const tip = document.createElement("div");
  tip.style.cssText = `
    position: fixed; pointer-events: none; display: none; opacity: 0;
    z-index: 9999; padding: 10px 13px; border-radius: 2px;
    background: rgb(var(--panel-rgb) / 0.97); border: 1px solid rgb(var(--ink-rgb) / 0.18);
    box-shadow: 2px 3px 12px rgba(0,0,0,0.12);
    font-family: inherit; font-size: 12px; color: var(--ink);
    transition: opacity 0.12s ease;
    max-width: 260px;
  `;
  document.body.appendChild(tip);

  const move = (event: MouseEvent) => {
    const margin = 12;
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    let x = event.clientX + margin;
    let y = event.clientY - th / 2;
    if (x + tw > window.innerWidth - margin) x = event.clientX - tw - margin;
    if (y < margin) y = margin;
    if (y + th > window.innerHeight - margin) y = window.innerHeight - th - margin;
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  };

  return {
    show(event, html) {
      tip.innerHTML = html;
      tip.style.display = "block";
      tip.style.opacity = "1";
      move(event);
    },
    move,
    hide() {
      tip.style.opacity = "0";
      tip.style.display = "none";
    },
    destroy() {
      tip.remove();
    },
  };
}

// ── Carrying bubbles from one view to the next ───────────────────────────────

export type BubblePositions = Map<string, { x: number; y: number; r: number }>;

/**
 * Where every bubble is on screen right now, relative to `container`. The
 * value map starts its bubbles from these, so switching to it reads as the
 * same bottles travelling to new places.
 */
export function captureBubblePositions(container: HTMLElement): BubblePositions {
  const origin = container.getBoundingClientRect();
  const positions: BubblePositions = new Map();
  container.querySelectorAll<SVGCircleElement>("circle.bubble").forEach((el) => {
    const id = (el as unknown as { __data__?: { id?: string } }).__data__?.id;
    if (!id) return;
    const box = el.getBoundingClientRect();
    if (box.width === 0) return;
    positions.set(id, {
      x: box.left + box.width / 2 - origin.left,
      y: box.top + box.height / 2 - origin.top,
      r: box.width / 2,
    });
  });
  return positions;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
