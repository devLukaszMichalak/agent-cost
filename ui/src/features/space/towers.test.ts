import { beforeEach, expect, test, vi } from "vitest";

import { heatColor } from "../../lib/heat.ts";
import { planTowers, towerHeight } from "./towers.ts";
import type { Tower } from "./towers.ts";

// jsdom has no canvas; labels are then left empty.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

const hover = { title: "", rows: [] };

test("height follows cost, and nothing is still visible", () => {
  expect(towerHeight(0, 10, 12)).toBeCloseTo(0.08);
  expect(towerHeight(5, 10, 12)).toBeCloseTo(6.08);
  expect(towerHeight(10, 10, 12)).toBeCloseTo(12.08);
  expect(towerHeight(0, 0, 12)).toBeCloseTo(0.08);
});

test("builds a centered grid that grows from the ground", () => {
  const towers: Tower[] = [
    { x: 0, z: 0, cost: 0, hover },
    { x: 4, z: 2, cost: 10, hover },
  ];
  const plan = planTowers({
    towers,
    labels: [],
    width: 4,
    depth: 2,
    footprint: { x: 1, z: 1 },
    top: 10,
    from: [0, 1, 1],
  });
  expect(plan.legend).toHaveLength(5);
  expect(plan.legend[0]).toEqual({ label: "None", color: heatColor(0) });

  const world = plan.build();
  expect(world.pick[0]?.mesh.count).toBe(2);
  expect(world.pick[0]?.hovers).toEqual([hover, hover]);
  expect(world.grow?.children).toEqual([world.pick[0]?.mesh]);
  expect(world.box.min.toArray()).toEqual([-4, 0, -2]);
  expect(world.box.max.x).toBe(3);
});
