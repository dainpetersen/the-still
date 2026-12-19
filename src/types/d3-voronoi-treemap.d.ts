declare module "d3-voronoi-treemap" {
  import type { HierarchyNode } from "d3";

  export interface VoronoiTreemap<T> {
    /** Lays the hierarchy out in place: every node gains a `polygon`. */
    (root: HierarchyNode<T>): void;
    clip(polygon: [number, number][]): this;
    prng(random: () => number): this;
    convergenceRatio(ratio: number): this;
    maxIterationCount(count: number): this;
    minWeightRatio(ratio: number): this;
  }

  export function voronoiTreemap<T = unknown>(): VoronoiTreemap<T>;
}
