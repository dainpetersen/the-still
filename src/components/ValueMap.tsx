"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import type { Brand, GroupMode } from "@/types/whiskey";
import {
  bottleTooltipHtml,
  buildChartNodes,
  buildColorFn,
  createChartTooltip,
  groupKeyOf,
  matchesQuery,
  prefersReducedMotion,
  type BubblePositions,
  type ChartNode,
  type ChartTooltip,
  type ScaleColorMode,
} from "@/lib/chartNodes";
import { MIN_RATINGS_TO_RANK, type RatingMap } from "@/lib/ratings";
import type { ChartTheme } from "@/lib/colorScales";
import { ANY_PRICE, inPriceRange, type PriceRange } from "@/lib/priceRange";
import PriceRangeSlider from "@/components/PriceRangeSlider";

/**
 * Every bottle placed by what it costs and how it is rated.
 *
 * Rated bottles sit on the plot: price across (a log scale, because prices
 * run from $12 to five figures), community rating up, and a bigger bubble for
 * more ratings. A dotted line traces the best-rated bottle at each price.
 * Bottles nobody has rated yet wait in a strip along the bottom, still in
 * price order, so the whole catalog stays on screen.
 *
 * A price range above the plot narrows it to a budget: bottles outside the
 * range leave, and the price axis stretches to fill the width with the rest.
 */

interface Props {
  brands: Brand[];
  ratings: RatingMap;
  theme: ChartTheme;
  colorMode: ScaleColorMode;
  /** The ratings the rating colours are spread across. */
  ratingDomain?: [number, number];
  /** Hovering a bottle lights up the rest of its group. */
  groupMode: GroupMode;
  searchQuery?: string;
  /** The budget to show. Without a handler the range control is left out. */
  priceRange?: PriceRange;
  onPriceRangeChange?: (range: PriceRange) => void;
  onBottleClick: (id: string) => void;
  /** Where the bubbles were in the view being left, so they can travel from there. */
  from?: BubblePositions | null;
}

interface Placed extends d3.SimulationNodeDatum {
  node: ChartNode;
  /** Where the data says it belongs. */
  tx: number;
  ty: number;
  /** Where it is drawn, after neighbours are nudged apart. */
  x: number;
  y: number;
  r: number;
  rated: boolean;
  /** Has a rating, but too few to count toward the line. */
  thin: boolean;
}

interface Layout {
  width: number;
  height: number;
  plot: { l: number; r: number; t: number; b: number };
  strip: { t: number; b: number };
  xTicks: { value: number; x: number }[];
  yTicks: { value: number; y: number }[];
  placed: Placed[];
  unratedCount: number;
  frontier: Placed[];
}

/**
 * Prices worth a gridline, roundest first. A tick is drawn when it has room,
 * so the whole catalog gets $25, $50, $100… and a narrow budget gets the
 * steps in between.
 */
const PRICE_TICK_TIERS = [
  [10, 100, 1000, 10000],
  [25, 50, 250, 500, 2500, 5000],
  [15, 20, 30, 40, 75, 150, 200, 300, 400, 750, 1500, 2000, 3000, 4000, 7500],
  [35, 45, 60, 70, 80, 90, 125, 175, 225, 350, 450, 600, 700, 800, 900],
  [55, 65, 85, 95, 110, 120, 130, 140, 160, 170, 180, 190],
];
const MIN_TICK_GAP = 58;
/** How long the bubbles get to settle: the simulation cools to rest in this many steps. */
const SETTLE_TICKS = 90;
const SETTLE_DECAY = 1 - Math.pow(0.001, 1 / SETTLE_TICKS);
/** The chart redraws once the handles have been still this long, so a drag stays smooth. */
const RANGE_SETTLE_MS = 90;
/** Below this width the range control takes its own row under the search box. */
const WIDE_ENOUGH_FOR_ONE_ROW = 860;
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

function money(value: number): string {
  return `$${value.toLocaleString("en-US")}`;
}

/** A small seeded generator, so the same catalog always settles the same way. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function layoutValueMap(nodes: ChartNode[], width: number, height: number, range: PriceRange): Layout {
  // The search box and "Submit a Bottle" sit along the top of the chart and
  // the availability toggle along the bottom; the plot keeps clear of both.
  const stripHeight = Math.max(84, Math.min(140, height * 0.16));
  const strip = { b: height - 50, t: height - 50 - stripHeight };
  const plot = { l: 56, r: width - 26, t: width >= WIDE_ENOUGH_FOR_ONE_ROW ? 94 : 152, b: strip.t - 54 };

  // An end of the budget that is set pins that end of the axis, so the chart
  // shows the range asked for; an open end follows the bottles.
  const prices = nodes.map((n) => n.price).filter((p) => p > 0);
  const minPrice = prices.length ? Math.min(...prices) : 10;
  const maxPrice = prices.length ? Math.max(...prices) : 1000;
  const [low, high] = range;
  const x = d3
    .scaleLog()
    .domain([low !== null ? low * 0.94 : Math.max(8, minPrice * 0.88), high !== null ? high * 1.06 : maxPrice * 1.12])
    .range([plot.l, plot.r]);
  const floor = x.domain()[0];

  const rated = nodes.filter((n) => n.avgRating && n.ratingCount);
  const lowest = rated.length ? Math.floor(Math.min(...rated.map((n) => n.avgRating!))) : 5;
  const y = d3.scaleLinear().domain([Math.min(lowest, 9), 10]).range([plot.b, plot.t]);

  const scale = Math.max(0.75, Math.min(1.15, width / 1150));
  const maxCount = Math.max(2, ...rated.map((n) => n.ratingCount ?? 1));
  const size = d3.scaleSqrt().domain([1, maxCount]).range([3.2 * scale, 17 * scale]);

  const onPlot: Placed[] = rated.map((node) => {
    const tx = x(Math.max(node.price, floor));
    const ty = y(node.avgRating!);
    return { node, tx, ty, x: tx, y: ty, r: size(node.ratingCount ?? 1), rated: true, thin: (node.ratingCount ?? 0) < MIN_RATINGS_TO_RANK };
  });
  // Neighbours are nudged apart just far enough to stop them overlapping.
  // The run is kept short (the pull eases off over SETTLE_TICKS) because it
  // happens again each time the budget changes.
  d3.forceSimulation(onPlot)
    .alphaDecay(SETTLE_DECAY)
    .randomSource(seeded(11))
    .force("x", d3.forceX<Placed>((d) => d.tx).strength(0.9))
    .force("y", d3.forceY<Placed>((d) => d.ty).strength(0.9))
    .force("collide", d3.forceCollide<Placed>((d) => d.r + 0.7).iterations(3))
    .stop()
    .tick(SETTLE_TICKS);

  const stripMid = (strip.t + strip.b) / 2 + 6;
  const dot = Math.max(2.4, Math.min(3.6, (width / 1400) * 3.4));
  const inStrip: Placed[] = nodes
    .filter((n) => !(n.avgRating && n.ratingCount))
    .map((node) => {
      const tx = x(Math.max(node.price, floor));
      return { node, tx, ty: stripMid, x: tx, y: stripMid, r: dot, rated: false, thin: false };
    });
  d3.forceSimulation(inStrip)
    .alphaDecay(SETTLE_DECAY)
    .randomSource(seeded(23))
    .force("x", d3.forceX<Placed>((d) => d.tx).strength(1))
    .force("y", d3.forceY<Placed>(stripMid).strength(0.06))
    .force("collide", d3.forceCollide<Placed>((d) => d.r + 0.6).iterations(4))
    .force("bounds", () => {
      for (const d of inStrip) d.y = Math.max(strip.t + 20 + d.r, Math.min(strip.b - d.r, d.y));
    })
    .stop()
    .tick(SETTLE_TICKS);

  // The line: ranked bottles that out-score every cheaper ranked bottle.
  const ranked = onPlot
    .filter((d) => !d.thin)
    .sort((a, b) => a.node.price - b.node.price || b.node.avgRating! - a.node.avgRating!);
  const frontier: Placed[] = [];
  let best = -Infinity;
  for (const d of ranked) {
    if (d.node.avgRating! > best) {
      frontier.push(d);
      best = d.node.avgRating!;
    }
  }

  const [lo, hi] = x.domain();
  const [yLo] = y.domain();
  const xTicks: { value: number; x: number }[] = [];
  for (const tier of PRICE_TICK_TIERS) {
    for (const value of tier) {
      if (value < lo || value > hi) continue;
      const at = x(value);
      if (xTicks.every((t) => Math.abs(t.x - at) >= MIN_TICK_GAP)) xTicks.push({ value, x: at });
    }
  }
  return {
    width,
    height,
    plot,
    strip,
    xTicks,
    yTicks: d3.range(yLo, 10.01, 1).map((value) => ({ value, y: y(value) })),
    placed: [...inStrip, ...onPlot.sort((a, b) => b.r - a.r)],
    unratedCount: inStrip.length,
    frontier,
  };
}

export default function ValueMap({
  brands,
  ratings,
  theme,
  colorMode,
  ratingDomain,
  groupMode,
  searchQuery,
  priceRange = ANY_PRICE,
  onPriceRangeChange,
  onBottleClick,
  from,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const tooltipRef = useRef<ChartTooltip | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  // The draw effect's event handlers read these, so a new callback or new
  // ratings don't force the whole chart to be redrawn.
  const onBottleClickRef = useRef(onBottleClick);
  const ratingsRef = useRef(ratings);
  useEffect(() => {
    onBottleClickRef.current = onBottleClick;
    ratingsRef.current = ratings;
  }, [onBottleClick, ratings]);
  /** The bubbles' starting places, used once: on the first draw after switching here. */
  const fromRef = useRef(from ?? null);
  /** Bottles that join after the first draw grow in, so a widened budget reads as arrivals. */
  const drawnRef = useRef(false);
  const hoverRef = useRef<string | null>(null);
  const focusRef = useRef<() => void>(() => {});

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const measure = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w > 0 && h > 0) setSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const tooltip = createChartTooltip();
    tooltipRef.current = tooltip;
    return () => {
      tooltip.destroy();
      tooltipRef.current = null;
    };
  }, []);

  const allNodes = useMemo(() => buildChartNodes(brands, ratings), [brands, ratings]);
  const allPrices = useMemo(() => allNodes.map((n) => n.price), [allNodes]);
  // The handles and the count move at once; the chart follows when they rest.
  const [range, setRange] = useState(priceRange);
  useEffect(() => {
    const timer = setTimeout(() => setRange(priceRange), RANGE_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [priceRange]);
  const nodes = useMemo(() => allNodes.filter((n) => inPriceRange(n.price, range)), [allNodes, range]);
  const layout = useMemo(() => (size ? layoutValueMap(nodes, size.w, size.h, range) : null), [nodes, size, range]);
  // Groups and colours come from the whole catalog, so a bottle keeps its
  // colour whatever the budget is.
  const groupOf = useMemo(() => new Map(allNodes.map((n) => [n.id, groupKeyOf(n, groupMode)])), [allNodes, groupMode]);
  const colorOf = useMemo(() => buildColorFn(colorMode, allNodes, theme, ratingDomain), [colorMode, allNodes, theme, ratingDomain]);
  const shown = useMemo(() => allNodes.filter((n) => inPriceRange(n.price, priceRange)).length, [allNodes, priceRange]);

  // ── Draw ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || !layout) return;
    const { width, height, plot, strip } = layout;
    const svg = d3.select(svgEl).attr("width", width).attr("height", height);
    const still = prefersReducedMotion();

    const layer = (name: string) => {
      let g = svg.select<SVGGElement>(`g.${name}`);
      if (g.empty()) g = svg.append("g").attr("class", name);
      return g;
    };
    const axes = layer("vm-axes");
    const bubbles = layer("bubbles-layer");
    const notes = layer("vm-notes").style("pointer-events", "none");

    // Axes and gridlines are cheap: redraw them whole.
    axes.selectAll("*").remove();
    const rule = "rgb(var(--ink-rgb) / 0.09)";
    for (const tick of layout.yTicks) {
      axes.append("line").attr("x1", plot.l).attr("x2", plot.r).attr("y1", tick.y).attr("y2", tick.y).style("stroke", rule);
      axes.append("text").attr("x", plot.l - 10).attr("y", tick.y + 4).attr("text-anchor", "end").text(tick.value);
    }
    for (const tick of layout.xTicks) {
      axes.append("line").attr("x1", tick.x).attr("x2", tick.x).attr("y1", plot.t).attr("y2", strip.b).style("stroke", "rgb(var(--ink-rgb) / 0.06)");
      axes.append("text").attr("x", tick.x).attr("y", plot.b + 20).attr("text-anchor", "middle").text(money(tick.value));
    }
    axes.append("text").attr("x", plot.l).attr("y", plot.t - 12).attr("letter-spacing", "0.14em").text("COMMUNITY RATING, OUT OF 10");
    axes.append("text").attr("x", plot.r).attr("y", plot.b + 40).attr("text-anchor", "end").attr("letter-spacing", "0.14em").text("SUGGESTED RETAIL PRICE →");
    axes.append("line").attr("x1", plot.l).attr("x2", plot.r).attr("y1", strip.t).attr("y2", strip.t).style("stroke", "rgb(var(--ink-rgb) / 0.2)");
    axes
      .append("text")
      .attr("x", plot.l)
      .attr("y", strip.t + 16)
      .attr("letter-spacing", "0.14em")
      .text(`NOT YET RATED · ${layout.unratedCount} BOTTLE${layout.unratedCount === 1 ? "" : "S"}, BY PRICE`);
    axes.selectAll("text").attr("font-family", MONO).attr("font-size", 11).style("fill", "var(--ink-muted)");

    // Bubbles: the same element follows a bottle from one place to the next.
    const start = fromRef.current;
    fromRef.current = null;
    const travelling = !!start && start.size > 0 && !still;
    const arriving = drawnRef.current && !still;
    drawnRef.current = true;

    const circles = bubbles
      .selectAll<SVGCircleElement, Placed>("circle.bubble")
      .data(layout.placed, (d) => d.node.id)
      .join(
        (enter) =>
          enter
            .append("circle")
            .attr("class", "bubble")
            .attr("cx", (d) => start?.get(d.node.id)?.x ?? d.x)
            .attr("cy", (d) => start?.get(d.node.id)?.y ?? d.y)
            .attr("r", (d) => start?.get(d.node.id)?.r ?? (arriving ? 0 : d.r))
            .style("cursor", "pointer")
            .style("transition", "opacity 0.15s"),
        (update) => update,
        (exit) => exit.remove()
      );

    circles
      .attr("fill", (d) => colorOf(d.node))
      .attr("fill-opacity", (d) => (!d.rated ? 0.6 : d.thin ? 0.28 : 1))
      .style("stroke", (d) => (d.thin ? colorOf(d.node) : d.rated ? "var(--bubble-line)" : "none"))
      .attr("stroke-width", (d) => (d.thin ? 1.3 : 0.8))
      .order();

    circles
      .transition()
      .duration(travelling ? 950 : still ? 0 : 350)
      .ease(d3.easeCubicInOut)
      .delay((d) => (travelling ? ((d.tx - plot.l) / Math.max(1, plot.r - plot.l)) * 220 : 0))
      .attr("cx", (d) => d.x)
      .attr("cy", (d) => d.y)
      .attr("r", (d) => d.r);

    circles
      .on("mouseover", (event: MouseEvent, d) => {
        tooltipRef.current?.show(event, bottleTooltipHtml(d.node, ratingsRef.current[d.node.id]));
        hoverRef.current = d.node.id;
        focusRef.current();
      })
      .on("mousemove", (event: MouseEvent) => tooltipRef.current?.move(event))
      .on("mouseout", () => {
        tooltipRef.current?.hide();
        hoverRef.current = null;
        focusRef.current();
      })
      .on("click", (event: MouseEvent, d) => {
        event.stopPropagation();
        onBottleClickRef.current(d.node.id);
      });

    // The line, the rings on its bottles, and their names.
    notes.selectAll("*").remove();
    if (layout.frontier.length > 0) {
      let path = "";
      layout.frontier.forEach((d, i) => {
        path += i === 0 ? `M${d.x},${d.y}` : `H${d.x}V${d.y}`;
      });
      path += `H${plot.r}`;
      notes
        .append("path")
        .attr("d", path)
        .attr("fill", "none")
        .style("stroke", "var(--accent)")
        .attr("stroke-width", 1.5)
        .attr("stroke-dasharray", "2 5")
        .attr("stroke-linecap", "round");

      for (const d of layout.frontier) {
        notes
          .append("circle")
          .attr("cx", d.x)
          .attr("cy", d.y)
          .attr("r", d.r + 3.5)
          .attr("fill", "none")
          .style("stroke", "var(--ink)")
          .attr("stroke-width", 1.2);
      }

      // A name sits up and to the left of its point: that corner is empty by
      // definition, since nothing cheaper is rated higher. Each keeps a clear
      // line above the one before it. Where the room to the left is short the
      // price goes first, then the end of the name.
      const names = layout.frontier.map((d) => ({ d, label: notes.append("text") }));
      notes
        .selectAll<SVGTextElement, unknown>("text")
        .attr("font-family", "Georgia, 'Times New Roman', serif")
        .attr("font-size", 13)
        .style("fill", "var(--ink)")
        .attr("paint-order", "stroke")
        .style("stroke", "var(--bg)")
        .attr("stroke-width", 4)
        .attr("stroke-linejoin", "round");

      let lastY = Infinity;
      for (const { d, label } of names) {
        const right = d.x - d.r - 9;
        const room = right - 6;
        const fits = (text: string) => label.text(text).node()!.getComputedTextLength() <= room;
        let name = d.node.name;
        if (!fits(`${name} · ${money(d.node.price)}`) && !fits(name)) {
          while (name.length > 4 && !fits(`${name.trimEnd()}…`)) name = name.slice(0, -1);
          // A stub of a name says less than the ring alone.
          if (name.length < 14) {
            label.remove();
            continue;
          }
        }
        // A name that would have to climb far from its bottle, or out of the
        // top of the plot, is left off: the ring still marks the bottle.
        const natural = d.y - d.r - 5;
        const ty = Math.min(natural, lastY - 17);
        if (natural - ty > 26 || ty < plot.t + 4) {
          label.remove();
          continue;
        }
        lastY = ty;
        label.attr("x", right).attr("y", ty).attr("text-anchor", "end");
      }
    }
    // The line and names wait for the bubbles to arrive.
    notes.interrupt().style("opacity", travelling ? 0 : 1);
    if (travelling) notes.transition().delay(900).duration(450).style("opacity", 1);

    focusRef.current();
  }, [layout, colorOf]);

  // ── Focus: the search, and the group of whatever is under the pointer ──────
  useEffect(() => {
    focusRef.current = () => {
      const svgEl = svgRef.current;
      if (!svgEl) return;
      const query = searchQuery ?? "";
      const hovered = hoverRef.current ? groupOf.get(hoverRef.current) : null;
      d3.select(svgEl)
        .selectAll<SVGCircleElement, Placed>("circle.bubble")
        .style("opacity", (d) => {
          if (!matchesQuery(d.node, query)) return 0.07;
          if (hovered && groupOf.get(d.node.id) !== hovered) return 0.16;
          return 1;
        });
      // With something singled out, the line and names step back.
      const quiet = !!hovered || !!query.trim();
      d3.select(svgEl).select("g.vm-notes").style("opacity", quiet ? 0.25 : 1);

      const caption = d3.select(wrapRef.current).select<HTMLDivElement>("div.vm-caption");
      if (hovered) {
        const members = nodes.filter((n) => groupOf.get(n.id) === hovered);
        const ratedCount = members.filter((n) => n.avgRating).length;
        caption.text(`${hovered} · ${members.length} bottle${members.length === 1 ? "" : "s"}, ${ratedCount} rated`).style("opacity", 1);
      } else {
        caption.style("opacity", 0);
      }
    };
    focusRef.current();
  }, [searchQuery, groupOf, nodes, layout]);

  return (
    <div ref={wrapRef} style={{ width: "100%", height: "100%", position: "relative" }}>
      <svg
        ref={svgRef}
        role="img"
        aria-label="Bottles plotted by suggested retail price and community rating"
        style={{ width: "100%", height: "100%", display: "block" }}
      />
      <div
        className="vm-caption cc-mono-label absolute pointer-events-none"
        aria-hidden="true"
        style={{
          left: 290,
          top: (layout?.plot.t ?? 94) - 23,
          opacity: 0,
          transition: "opacity 0.15s",
          color: "var(--accent)",
          whiteSpace: "nowrap",
        }}
      />
      {onPriceRangeChange && size && (
        <div
          className="absolute z-10"
          style={
            size.w >= WIDE_ENOUGH_FOR_ONE_ROW
              ? { top: 10, left: 264, right: 190 }
              : { top: 68, left: 20, right: 20 }
          }
        >
          <div style={{ maxWidth: 520, margin: "0 auto" }}>
            <PriceRangeSlider prices={allPrices} value={priceRange} onChange={onPriceRangeChange} shown={shown} />
          </div>
        </div>
      )}
    </div>
  );
}
