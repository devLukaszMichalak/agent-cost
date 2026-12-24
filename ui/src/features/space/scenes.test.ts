import { beforeEach, expect, test, vi } from "vitest";

import type { SpaceData } from "../../api/types.ts";
import { makeInsights } from "../../test/data.ts";
import { callsOf, METRICS, sum } from "./metrics.ts";
import { makePlan, SCENES } from "./scenes.ts";
import { network } from "./views/network.ts";

const base = makeInsights();
const events: SpaceData["events"] = Array.from({ length: 24 }, (_, i) => [
  Date.UTC(2026, 11, 16, 12 + i),
  0,
  0,
  1,
  10,
  20,
  1,
  4,
  5,
]);
events.push([Date.UTC(2026, 11, 18), 1, 1, null, 10, 0, 0, 0, 1]);
const calls = callsOf(
  {
    events,
    models: ["opus", "gpt"],
    projects: ["web", "api"],
    sessions: [
      ["claude", 0],
      ["codex", 1],
    ],
  },
  base.ranks,
);
function playback() {
  return { progress: 0, playing: false, speed: 1, report: vi.fn<(p: number) => void>() };
}
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
for (const scene of SCENES) {
  test.each(METRICS)(scene.label + " supports $label", ({ id: metric }) => {
    const plan = makePlan(scene.id, base, { calls, metric }, 0, playback());
    if (typeof plan === "string") throw new Error(plan);
    const w = plan.build();
    w.tick?.(1);
    expect(w.box.isEmpty()).toBe(false);
    expect(w.pick.length).toBeGreaterThan(0);
    for (const { mesh, hovers } of w.pick) {
      expect(mesh.count).toBe(hovers.length);
      expect(mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
    }
  });
}
test("unpriced calls count and reasoning is part of output", () => {
  expect(sum(calls, "cost")).toBe(24);
  expect(sum(calls, "calls")).toBe(25);
  expect(sum(calls, "tokens")).toBe(971);
  expect(sum(calls, "reasoning")).toBe(96);
});
test("replay supports pause, seeking and stopping at the end", () => {
  const clock = playback();
  const w = network({ calls, metric: "calls" }, clock).build();
  w.tick?.(10);
  expect(w.tick?.(30)).toBe(false);
  clock.progress = 0.5;
  w.tick?.(40);
  expect(clock.report).toHaveBeenLastCalledWith(0.5);
  clock.playing = true;
  clock.speed = 2;
  w.tick?.(100);
  expect(clock.progress).toBeCloseTo(0.502, 5);
  clock.progress = 1;
  w.tick?.(130);
  expect(clock.playing).toBe(false);
});
