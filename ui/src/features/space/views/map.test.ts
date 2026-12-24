import { expect, test } from "vitest";

import { makeModelUse } from "../../../test/data.ts";
import { axisEnd, mapLayout } from "./map.ts";

test.each([
  [0, 1],
  [100, 120],
  [0.9, 1],
  [140_000, 160_000],
  [95, 120],
])("the axis for values up to %d ends at %d", (highest, end) => {
  expect(axisEnd(highest)).toBeCloseTo(end);
});

test("places models by context, cost and output, most expensive first", () => {
  const big = makeModelUse({ model: "big", cost: 80, calls: 100, context: 100_000, output: 1000 });
  const small = makeModelUse({ model: "small", cost: 10, calls: 100, context: 50_000, output: 0 });
  const rare = makeModelUse({ model: "rare", calls: 19 });
  const { balls, ends } = mapLayout({ models: [small, rare, big], ranks: {} });

  expect(balls.map((ball) => ball.name)).toEqual(["big", "small"]);
  expect(ends).toEqual({ context: 120_000, rate: 100, output: 1200 });
  expect(balls[0]?.position[1]).toBeCloseTo(8.8);
  expect(balls[1]?.position[2]).toBe(-10);
  // an eighth of the cost is half the radius
  expect(balls[1]?.radius).toBeCloseTo((balls[0]?.radius ?? 0) / 2);
  expect(balls[0]?.hover.rows[0]).toEqual({ label: "Cost per 100 calls", value: "$80.00" });
});
