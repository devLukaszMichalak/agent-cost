import { beforeEach, expect, test, vi } from "vitest";

import type { ProjectSession } from "../../../api/types.ts";
import { makeInsights, makeProject } from "../../../test/data.ts";
import { ballRadius, fillRings, galaxyLegend, placeSystems, planGalaxy } from "./galaxy.ts";

// jsdom has no canvas; labels are then left empty.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

const session = (cost: number): ProjectSession => ({ provider: "claude", cost, day: "2026-12-16" });

test("volume follows cost", () => {
  expect(ballRadius(80)).toBeCloseTo(ballRadius(10) * 2);
});

test("sessions fill rings without touching", () => {
  const sessions = Array.from({ length: 60 }, (_, i) => session(60 - i));
  const rings = fillRings(ballRadius(1000), sessions);
  expect(rings.flatMap((ring) => ring.sessions)).toEqual(sessions);
  expect(rings.length).toBeGreaterThan(1);
  let edge = ballRadius(1000);
  for (const { radius, sessions: inRing } of rings) {
    const size = ballRadius(inRing[0]?.cost ?? 0);
    expect(radius - size).toBeGreaterThan(edge);
    edge = radius + size;
    const around = inRing.reduce((sum, { cost }) => sum + 2 * ballRadius(cost), 0);
    expect(around).toBeLessThan(2 * Math.PI * radius);
  }
});

test("projects do not overlap and end up centered", () => {
  const projects = Array.from({ length: 12 }, (_, i) =>
    makeProject({ name: `p${i}`, cost: 120 - i * 10 }),
  );
  const systems = placeSystems(projects);
  for (const [index, a] of systems.entries()) {
    for (const b of systems.slice(index + 1)) {
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.radius + b.radius);
    }
  }
  const left = Math.min(...systems.map((s) => s.x - s.radius));
  const right = Math.max(...systems.map((s) => s.x + s.radius));
  expect(left).toBeCloseTo(-right);
});

test("the legend names only the agents in use", () => {
  expect(galaxyLegend([makeProject()]).map((entry) => entry.label)).toEqual([
    "Project",
    "Claude Code session",
    "Codex session",
  ]);
});

test("a project and each of its sessions show details", () => {
  const { pick, tick } = planGalaxy(makeInsights()).build();
  expect(pick.map(({ hovers }) => hovers.length)).toEqual([1, 2]);
  expect(pick[0]?.hovers[0]?.rows[1]).toEqual({ label: "Sessions", value: "2" });
  expect(pick[1]?.hovers[0]).toMatchObject({
    title: "web-shop",
    rows: [
      { label: "Claude Code", value: "$15.00" },
      { label: "Started", value: "Dec 16" },
    ],
  });
  expect(tick).toBeDefined();
});
