// Models as spheres, placed by context, output and cost per call.

import {
  Box3,
  BufferGeometry,
  Group,
  Line,
  LineBasicMaterial,
  SphereGeometry,
  Vector3,
} from "three";

import type { Insights, ModelUse } from "../../../api/types.ts";
import type { Hover } from "../../../components/HoverBox.tsx";
import { count, tokens, usd, usdShort } from "../../../lib/format.ts";
import { modelColor } from "../../../lib/providers.ts";
import { amount, unit } from "../metrics.ts";
import type { Metric } from "../metrics.ts";
import { TEXT, makeColor, makeCopies, makeLabel } from "../shapes.ts";
import type { Plan, World } from "../world.ts";

export const LEAST_CALLS = 20; // fewer calls say little about a model

const WIDTH = 20;
const HEIGHT = 11;
const TICKS = 4;
const LEFT = -WIDTH / 2;
const RIGHT = WIDTH / 2;
const ROUND_ENDS = [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10] as const;

type Point = readonly [x: number, y: number, z: number];

export interface Ball {
  name: string;
  position: Point;
  radius: number;
  color: string;
  hover: Hover;
}

export interface ModelMap {
  /** Most expensive first. */
  balls: Ball[];
  /** The highest value on each axis. */
  ends: { context: number; rate: number; output: number };
}

export function planMap(data: Insights, metric: Metric = "cost", original = data): Plan {
  const layout = mapLayout(data, metric, original.models);
  return {
    legend: layout.balls.map(({ name, color }) => ({ label: name, color })),
    build: () => buildMap(layout),
  };
}

export function mapLayout(
  { models, ranks }: Pick<Insights, "models" | "ranks">,
  metric: Metric = "cost",
  original = models,
): ModelMap {
  const shown = models
    .filter((model) => model.calls >= LEAST_CALLS)
    .toSorted((a, b) => b.cost - a.cost);
  const priced = (m: ModelUse) =>
    original.find((o) => o.model === m.model && o.provider === m.provider);
  const rate = (m: ModelUse) => costPer100Calls(priced(m) ?? { ...m, cost: 0 });
  const end = (value: (model: ModelUse) => number) => axisEnd(Math.max(...shown.map(value)));
  const ends = {
    context: end((model) => model.context),
    rate: end(rate),
    output: end((model) => model.output),
  };
  const highest = shown[0]?.cost ?? 1;
  const balls = shown.map((model) => ({
    name: model.model,
    position: [
      LEFT + (model.context / ends.context) * WIDTH,
      (rate(model) / ends.rate) * HEIGHT,
      LEFT + (model.output / ends.output) * WIDTH,
    ] as const,
    radius: Math.max(0.16, 1.25 * Math.cbrt(model.cost / highest)), // volume follows cost
    color: modelColor(ranks, model.model, model.provider),
    hover: describe(model, metric, priced(model)),
  }));
  return { balls, ends };
}

/** A round number that leaves some room above the highest value and divides into round ticks. */
export function axisEnd(highest: number): number {
  if (!(highest > 0)) return 1;
  const target = highest * 1.08;
  const power = 10 ** Math.floor(Math.log10(target));
  return power * (ROUND_ENDS.find((end) => end >= target / power - 1e-9) ?? 10);
}

function costPer100Calls({ cost, calls }: ModelUse): number {
  return (cost / calls) * 100;
}

function describe(model: ModelUse, metric: Metric, priced: ModelUse | undefined): Hover {
  return {
    title: model.model,
    rows: [
      { label: "Cost per 100 calls", value: priced ? usd(costPer100Calls(priced)) : "Unpriced" },
      { label: "Context per call", value: `${tokens(Math.round(model.context))} tokens` },
      { label: "Output per call", value: `${tokens(Math.round(model.output))} tokens` },
      { label: "Calls", value: count(model.calls) },
      { label: unit(metric), value: amount(metric, model.cost) },
    ],
  };
}

function buildMap({ balls, ends }: ModelMap): World {
  const root = new Group();
  addAxes(root, ends);

  const drop = new LineBasicMaterial({ color: makeColor("var(--color-faint)") });
  for (const { position } of balls)
    root.add(makeLine(drop, [position[0], 0, position[2]], position));
  const copies = makeCopies(
    new SphereGeometry(1, 32, 20),
    balls.map(({ radius, ...ball }) => ({ ...ball, size: [radius, radius, radius] })),
  );
  const names = balls.map(({ name, radius, position: [x, y, z] }) =>
    makeLabel(name, [x, y + radius + 0.45, z], { height: 0.7, color: TEXT, front: true }),
  );
  root.add(copies.mesh, ...names);
  return {
    root,
    names,
    pick: [copies],
    box: new Box3(new Vector3(LEFT - 3, 0, LEFT), new Vector3(RIGHT + 5, HEIGHT + 1.5, RIGHT + 3)),
    from: new Vector3(0.55, 0.5, 1),
  };
}

/** The floor, the two walls behind the spheres, and the numbers along their edges. */
function addAxes(root: Group, ends: ModelMap["ends"]): void {
  const grid = new LineBasicMaterial({ color: "#383838" });
  const number = { height: 0.75 };
  for (let index = 0; index <= TICKS; index++) {
    const share = index / TICKS;
    const at = LEFT + share * WIDTH;
    const up = share * HEIGHT;
    root.add(
      makeLine(grid, [at, 0, LEFT], [at, 0, RIGHT]),
      makeLine(grid, [LEFT, 0, at], [RIGHT, 0, at]),
      makeLine(grid, [LEFT, up, RIGHT], [LEFT, up, LEFT], [RIGHT, up, LEFT]),
      makeLine(grid, [at, 0, LEFT], [at, HEIGHT, LEFT]),
      makeLine(grid, [LEFT, 0, at], [LEFT, HEIGHT, at]),
      makeLabel(tick(ends.context * share), [at, 0, RIGHT + 1], number),
    );
    if (index > 0) {
      root.add(
        makeLabel(tick(ends.output * share), [RIGHT + 0.6, 0, at], { ...number, anchor: 0 }),
        makeLabel(usdShort(ends.rate * share), [LEFT - 0.4, up, RIGHT], { ...number, anchor: 1 }),
      );
    }
  }
  const title = { height: 0.85, color: TEXT };
  root.add(
    makeLabel("Context per call (tokens)", [0, 0, RIGHT + 2.6], title),
    makeLabel("Output per call", [RIGHT + 3.2, 0, 0], { ...title, anchor: 0 }),
    makeLabel("Cost per 100 calls", [LEFT - 0.4, HEIGHT + 1, RIGHT], title),
  );
}

function tick(value: number): string {
  return tokens(Math.round(value)).replace(".0", "");
}

function makeLine(material: LineBasicMaterial, ...points: Point[]): Line {
  const corners = points.map((point) => new Vector3(...point));
  return new Line(new BufferGeometry().setFromPoints(corners), material);
}
