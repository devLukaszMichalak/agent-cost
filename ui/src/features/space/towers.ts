// A grid of towers: the shared shape of the year, week and model views.

import { Box3, BoxGeometry, Group, Vector3 } from "three";

import type { Hover } from "../../components/HoverBox.tsx";
import type { LegendEntry } from "../../components/Legend.tsx";
import { heatColor, heatLegend, heatLevel, heatLimits } from "../../lib/heat.ts";
import { compact } from "./metrics.ts";
import type { Metric } from "./metrics.ts";
import { TEXT, makeCopies, makeLabel } from "./shapes.ts";
import type { Plan, World } from "./world.ts";

export interface Tower {
  x: number;
  z: number;
  cost: number;
  hover: Hover;
  /** By default towers are colored by cost. */
  color?: string;
}

/** Text on the ground. */
export interface GroundLabel {
  text: string;
  x: number;
  z: number;
  height: number;
  anchor?: number;
}

export interface TowerGrid {
  towers: readonly Tower[];
  labels: readonly GroundLabel[];
  /** Distance between the centers of the first and the last column, and row. */
  width: number;
  depth: number;
  /** The footprint of a tower. */
  footprint: { x: number; z: number };
  /** Height of the most expensive tower. */
  top: number;
  /** Room for the labels on the left. */
  left?: number;
  from: readonly [x: number, y: number, z: number];
  /** By default the heat levels. */
  legend?: readonly LegendEntry[];
}

const GROUND = 0.08; // days without a cost stay visible as flat tiles

export function planTowers(grid: TowerGrid, metric: Metric = "cost"): Plan {
  const limits = heatLimits(grid.towers.map((tower) => tower.cost));
  return {
    legend: grid.legend ?? heatLegend(limits, (v) => compact(metric, v)),
    build: () => buildTowers(grid, metric, (cost) => heatColor(heatLevel(cost, limits))),
  };
}

/** Height follows cost. */
export function towerHeight(cost: number, highest: number, top: number): number {
  return GROUND + (highest > 0 ? cost / highest : 0) * top;
}

function buildTowers(grid: TowerGrid, metric: Metric, colorOf: (cost: number) => string): World {
  const { width, depth, top, footprint } = grid;
  const peak = grid.towers.reduce<Tower | undefined>(
    (best, tower) => (best && best.cost >= tower.cost ? best : tower),
    undefined,
  );
  const highest = peak?.cost ?? 0;

  const root = new Group();
  const grow = new Group();
  const copies = makeCopies(
    new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), // stands on the ground
    grid.towers.map((tower) => ({
      position: [tower.x - width / 2, 0, tower.z - depth / 2],
      size: [footprint.x, towerHeight(tower.cost, highest, top), footprint.z],
      color: tower.color ?? colorOf(tower.cost),
      hover: tower.hover,
    })),
  );
  grow.add(copies.mesh);
  root.add(grow);
  for (const { text, x, z, ...options } of grid.labels) {
    root.add(makeLabel(text, [x - width / 2, 0, z - depth / 2], options));
  }
  if (peak && highest > 0) {
    const y = towerHeight(highest, highest, top) + top * 0.1;
    const options = { height: top * 0.11, color: TEXT };
    root.add(
      makeLabel(compact(metric, highest), [peak.x - width / 2, y, peak.z - depth / 2], options),
    );
  }
  return {
    root,
    grow,
    pick: [copies],
    box: new Box3(
      new Vector3(-width / 2 - (grid.left ?? 2), 0, -depth / 2 - 1),
      new Vector3(width / 2 + 1, top * 1.15, depth / 2 + 3),
    ),
    from: new Vector3(...grid.from),
  };
}
