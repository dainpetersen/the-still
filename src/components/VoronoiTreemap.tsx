"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { voronoiTreemap } from "d3-voronoi-treemap";
import type { Brand, BubbleSizeMode, GroupMode } from "@/types/whiskey";
import {
  bottleTooltipHtml,
  buildChartNodes,
  buildColorFn,
  canonicalOrder,
  computeRadius,
  createChartTooltip,
  groupKeyOf,
  matchesQuery,
  prefersReducedMotion,
  type ChartNode,
  type ChartTooltip,
  type ScaleColorMode,
} from "@/lib/chartNodes";
import { shortLabel } from "@/components/bubbleTerritories";
import type { RatingMap } from "@/lib/ratings";
import type { ChartTheme } from "@/lib/colorScales";

/**
 * The whole catalog with no gaps: every bottle is one cell, cells are packed
 * into their group (distillery, style, state…), and a cell's area follows the
 * same measure the bubbles use for their size. A wider seam between groups is
 * what separates them.
 */

interface Props {
  brands: Brand[];
  ratings: RatingMap;
  theme: ChartTheme;
  colorMode: ScaleColorMode;
  /** The ratings the rating colours are spread across. */
  ratingDomain?: [number, number];
  groupMode: GroupMode;
  sizeMode: BubbleSizeMode;
  searchQuery?: string;
  onBottleClick: (id: string) => void;
}

type Point = [number, number];

interface Cell {
  node: ChartNode;
  points: string;
}
interface Group {
  key: string;
  points: string;
  x: number;
  y: number;
  /** Widest the group is, for fitting its name. */
  span: number;
  cells: Cell[];
}
interface Layout {
  width: number;
  height: number;
  groups: Group[];
}

type Datum = { key?: string; node?: ChartNode; weight?: number; children?: Datum[] };

/** A small seeded generator: the same catalog always produces the same map. */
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

const round = (v: number) => Math.round(v * 10) / 10;
const toPoints = (polygon: Point[]) => polygon.map(([x, y]) => `${round(x)},${round(y)}`).join(" ");

function layoutTreemap(nodes: ChartNode[], groupMode: GroupMode, sizeMode: BubbleSizeMode, width: number, height: number): Layout {
  // Clear of the search box and "Submit a Bottle" above, and the availability toggle below.
  const box = { l: 18, r: width - 18, t: 72, b: height - 50 };
  const cx = (box.l + box.r) / 2;
  const cy = (box.t + box.b) / 2;
  const rx = Math.max(60, (box.r - box.l) / 2);
  const ry = Math.max(60, (box.b - box.t) / 2);

  const byGroup = new Map<string, ChartNode[]>();
  for (const node of nodes) {
    const key = groupKeyOf(node, groupMode);
    const list = byGroup.get(key);
    if (list) list.push(node);
    else byGroup.set(key, [node]);
  }
  const keys = canonicalOrder([...byGroup.keys()], groupMode);
  const root = d3
    .hierarchy<Datum>({
      children: keys.map((key) => ({
        key,
        children: byGroup.get(key)!.map((node) => ({ node, weight: computeRadius(node, sizeMode) ** 2 })),
      })),
    })
    .sum((d) => d.weight ?? 0);

  let ok = true;
  try {
    // A slab with soft corners: it fills a wide screen without hard edges.
    const steps = 96;
    const power = 2 / 3.2;
    const clip: Point[] = Array.from({ length: steps }, (_, i) => {
      const angle = (i / steps) * 2 * Math.PI;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      return [cx + rx * Math.sign(c) * Math.abs(c) ** power, cy + ry * Math.sign(s) * Math.abs(s) ** power];
    });
    voronoiTreemap<Datum>().clip(clip).prng(seeded(7)).convergenceRatio(0.015).maxIterationCount(90)(root);
    ok = root.leaves().every((leaf) => Array.isArray((leaf as unknown as { polygon?: Point[] }).polygon));
  } catch {
    ok = false;
  }

  const polygonOf = (n: d3.HierarchyNode<Datum>): Point[] => {
    if (ok) return (n as unknown as { polygon: Point[] }).polygon;
    const r = n as d3.HierarchyRectangularNode<Datum>;
    return [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];
  };
  if (!ok) {
    // The organic layout can fail on unusual data; fall back to plain rectangles
    // rather than show nothing.
    d3.treemap<Datum>().size([box.r - box.l, box.b - box.t]).paddingInner(1).paddingOuter(2)(root);
    root.each((n) => {
      const r = n as d3.HierarchyRectangularNode<Datum>;
      r.x0 += box.l; r.x1 += box.l; r.y0 += box.t; r.y1 += box.t;
    });
  }

  const groups: Group[] = (root.children ?? []).map((g) => {
    const polygon = polygonOf(g);
    const [x, y] = d3.polygonCentroid(polygon);
    // The width through the centroid's row is the room a name really has there.
    const crossings: number[] = [];
    for (let i = 0; i < polygon.length; i++) {
      const [x0, y0] = polygon[i];
      const [x1, y1] = polygon[(i + 1) % polygon.length];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) crossings.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
    }
    const span = crossings.length >= 2 ? Math.max(...crossings) - Math.min(...crossings) : 0;
    return {
      key: g.data.key ?? "",
      points: toPoints(polygon),
      x,
      y,
      span,
      cells: (g.children ?? []).map((leaf) => ({ node: leaf.data.node!, points: toPoints(polygonOf(leaf)) })),
    };
  });
  return { width, height, groups };
}

export default function VoronoiTreemap({ brands, ratings, theme, colorMode, ratingDomain, groupMode, sizeMode, searchQuery, onBottleClick }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const tooltipRef = useRef<ChartTooltip | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const drawnRef = useRef<Layout | null>(null);

  const onBottleClickRef = useRef(onBottleClick);
  const ratingsRef = useRef(ratings);
  useEffect(() => {
    onBottleClickRef.current = onBottleClick;
    ratingsRef.current = ratings;
  }, [onBottleClick, ratings]);

  // Laying the map out takes a moment, so a window being dragged to a new
  // size is only followed once it stops.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const measure = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w > 0 && h > 0) setSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    const observer = new ResizeObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(measure, 140);
    });
    observer.observe(wrap);
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const tooltip = createChartTooltip();
    tooltipRef.current = tooltip;
    return () => {
      tooltip.destroy();
      tooltipRef.current = null;
    };
  }, []);

  const nodes = useMemo(() => buildChartNodes(brands, ratings), [brands, ratings]);
  const layout = useMemo(
    () => (size ? layoutTreemap(nodes, groupMode, sizeMode, size.w, size.h) : null),
    [nodes, groupMode, sizeMode, size]
  );
  const colorOf = useMemo(() => buildColorFn(colorMode, nodes, theme, ratingDomain), [colorMode, nodes, theme, ratingDomain]);

  // ── Draw ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || !layout) return;
    const svg = d3.select(svgEl).attr("width", layout.width).attr("height", layout.height);
    const fresh = drawnRef.current !== layout;
    drawnRef.current = layout;

    let stage = svg.select<SVGGElement>("g.tm-stage");
    if (stage.empty()) stage = svg.append("g").attr("class", "tm-stage");

    if (fresh) {
      stage.selectAll("*").remove();
      const groups = stage
        .selectAll<SVGGElement, Group>("g.tm-group")
        .data(layout.groups, (d) => d.key)
        .join("g")
        .attr("class", "tm-group")
        .style("transition", "opacity 0.18s");

      groups
        .selectAll<SVGPolygonElement, Cell>("polygon.tm-cell")
        .data((d) => d.cells, (d) => d.node.id)
        .join("polygon")
        .attr("class", "tm-cell")
        .attr("points", (d) => d.points)
        .style("stroke", "var(--bg)")
        .attr("stroke-width", 0.9)
        .attr("stroke-linejoin", "round")
        .style("cursor", "pointer")
        .style("transition", "opacity 0.15s")
        .on("mouseover", (event: MouseEvent, d) => {
          tooltipRef.current?.show(event, bottleTooltipHtml(d.node, ratingsRef.current[d.node.id]));
        })
        .on("mousemove", (event: MouseEvent) => tooltipRef.current?.move(event))
        .on("mouseout", () => tooltipRef.current?.hide())
        .on("click", (event: MouseEvent, d) => {
          event.stopPropagation();
          onBottleClickRef.current(d.node.id);
        });

      // The seam between groups: a wide line in the page colour over the cells.
      groups
        .append("polygon")
        .attr("class", "tm-seam")
        .attr("points", (d) => d.points)
        .attr("fill", "none")
        .style("stroke", "var(--bg)")
        .attr("stroke-width", 5)
        .attr("stroke-linejoin", "round")
        .style("pointer-events", "none");

      groups
        .on("mouseenter", function () {
          stage.selectAll<SVGGElement, Group>("g.tm-group").style("opacity", 0.4);
          d3.select(this).style("opacity", 1);
        })
        .on("mouseleave", () => {
          stage.selectAll<SVGGElement, Group>("g.tm-group").style("opacity", 1);
        });

      // Names go on last so no cell covers them, and only where they fit.
      const labels = stage.append("g").attr("class", "tm-labels").style("pointer-events", "none");
      for (const g of layout.groups) {
        const name = (groupMode === "distillery" ? shortLabel(g.key) : g.key).toUpperCase();
        const fontSize = Math.min(16, (g.span * 0.84) / (name.length * 0.74));
        if (fontSize < 10) continue;
        labels
          .append("text")
          .attr("x", g.x)
          .attr("y", g.y + fontSize * 0.35)
          .attr("text-anchor", "middle")
          .attr("font-family", "ui-monospace, SFMono-Regular, Menlo, monospace")
          .attr("font-size", fontSize)
          .attr("letter-spacing", "0.12em")
          .style("fill", "var(--ink)")
          .attr("paint-order", "stroke")
          .style("stroke", "var(--bg)")
          .attr("stroke-width", 3.5)
          .attr("stroke-linejoin", "round")
          .text(name);
      }

      if (!prefersReducedMotion()) {
        stage.interrupt().style("opacity", 0).transition().duration(320).style("opacity", 1);
      }
    }

    stage.selectAll<SVGPolygonElement, Cell>("polygon.tm-cell").attr("fill", (d) => colorOf(d.node));
  }, [layout, colorOf, groupMode]);

  // ── Search: cells that don't match step back ───────────────────────────────
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || !layout) return;
    const query = searchQuery ?? "";
    d3.select(svgEl)
      .selectAll<SVGPolygonElement, Cell>("polygon.tm-cell")
      .style("opacity", (d) => (matchesQuery(d.node, query) ? 1 : 0.12));
  }, [searchQuery, layout]);

  return (
    <div ref={wrapRef} style={{ width: "100%", height: "100%", position: "relative" }}>
      <svg
        ref={svgRef}
        role="img"
        aria-label="Every bottle as a cell, packed into its group"
        style={{ width: "100%", height: "100%", display: "block" }}
      />
    </div>
  );
}
