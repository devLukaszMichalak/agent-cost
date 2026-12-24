// Projects as spheres with their sessions in orbit.

import {
  Box3,
  BufferGeometry,
  Group,
  Line,
  LineBasicMaterial,
  SphereGeometry,
  Vector3,
} from "three";

import type { Insights, Project, ProjectSession } from "../../../api/types.ts";
import type { LegendEntry } from "../../../components/Legend.tsx";
import { count, formatDay } from "../../../lib/format.ts";
import { heatColor } from "../../../lib/heat.ts";
import { PROVIDER_COLORS, PROVIDER_IDS, PROVIDER_NAMES } from "../../../lib/providers.ts";
import { amount, unit } from "../metrics.ts";
import type { Metric } from "../metrics.ts";
import { TEXT, makeCopies, makeLabel } from "../shapes.ts";
import type { Item } from "../shapes.ts";
import type { Plan, World } from "../world.ts";

const PROJECT_COLOR = heatColor(2);
const TURN = 2 * Math.PI;

export interface Ring {
  radius: number;
  sessions: ProjectSession[];
}

interface Circle {
  x: number;
  z: number;
  radius: number;
}

export interface System extends Circle {
  project: Project;
  rings: Ring[];
}

export function planGalaxy(data: Insights, metric: Metric = "cost"): Plan {
  const scale = metric === "cost" ? 1 : data.total / 1000;
  const systems = placeSystems(
    data.projects.map((p) => ({
      ...p,
      cost: p.cost / scale,
      sessions: p.sessions.map((s) => ({ ...s, cost: s.cost / scale })),
    })),
  );
  const half = halfSize(systems);
  return {
    legend: galaxyLegend(data.projects),
    build: () => buildGalaxy(systems, half, metric, scale),
    extent: half.x,
  };
}

/** Volume follows cost. */
export function ballRadius(cost: number): number {
  return 0.12 * Math.cbrt(cost);
}

/** Fills rings from the inside out, with the sessions in the given order. */
export function fillRings(core: number, sessions: readonly ProjectSession[]): Ring[] {
  const rings: Ring[] = [];
  let ring: Ring | undefined;
  let edge = core;
  let used = 0;
  for (const session of sessions) {
    const size = ballRadius(session.cost);
    const needed = 2 * size + 0.08;
    if (!ring || used + needed / ring.radius > TURN) {
      ring = { radius: edge + size + 0.1, sessions: [] };
      rings.push(ring);
      edge = ring.radius + size; // the first session of a ring is its biggest
      used = 0;
    }
    used += needed / ring.radius;
    ring.sessions.push(session);
  }
  return rings;
}

/** Gives every project a free spot, the first ones in the middle. The result is centered. */
export function placeSystems(projects: readonly Project[]): System[] {
  const placed: System[] = [];
  for (const project of projects) {
    const core = ballRadius(project.cost);
    const rings = fillRings(core, project.sessions);
    const last = rings.at(-1);
    const radius = last ? last.radius + ballRadius(last.sessions[0]?.cost ?? 0) : core;
    placed.push({ project, rings, radius, ...freeSpot(placed, radius) });
  }
  const middle = (axis: "x" | "z") => {
    const low = Math.min(...placed.map((system) => system[axis] - system.radius));
    const high = Math.max(...placed.map((system) => system[axis] + system.radius));
    return (low + high) / 2;
  };
  const center = { x: middle("x"), z: middle("z") };
  return placed.map(({ project, rings, radius, x, z }) => ({
    project,
    rings,
    radius,
    x: x - center.x,
    z: z - center.z,
  }));
}

/** Walks outwards along a spiral that is wider than deep, like the window. */
export function freeSpot(taken: readonly Circle[], radius: number): { x: number; z: number } {
  for (let step = 0; ; step += 0.1) {
    const x = Math.cos(step * 1.7) * step * 0.35 * 1.35;
    const z = Math.sin(step * 1.7) * step * 0.35;
    if (taken.every((c) => Math.hypot(c.x - x, c.z - z) >= c.radius + radius + 0.35)) {
      return { x, z };
    }
  }
}

function halfSize(systems: readonly System[]): { x: number; z: number } {
  return {
    x: Math.max(...systems.map((system) => system.x + system.radius)) + 0.3,
    z: Math.max(...systems.map((system) => system.z + system.radius)) + 0.3,
  };
}

export function galaxyLegend(projects: readonly Project[]): LegendEntry[] {
  const used = PROVIDER_IDS.filter((id) => projects.some((p) => (p.providers[id] ?? 0) > 0));
  return [
    { label: "Project", color: PROJECT_COLOR },
    ...used.map((id) => ({ label: `${PROVIDER_NAMES[id]} session`, color: PROVIDER_COLORS[id] })),
  ];
}

function buildGalaxy(
  systems: readonly System[],
  half: { x: number; z: number },
  metric: Metric,
  scale: number,
): World {
  const root = new Group();
  const ball = new SphereGeometry(1, 24, 16);
  const orbit = new LineBasicMaterial({ color: "#333333" });
  const names = systems.map(({ project, x, z }) =>
    makeLabel(project.name, [x, ballRadius(project.cost) + 0.4, z], {
      height: 0.46,
      color: TEXT,
      front: true,
    }),
  );
  const built = systems.map((system, index) =>
    buildSystem(system, index, ball, orbit, metric, scale),
  );
  root.add(...built.map((system) => system.group), ...names);
  const corner = new Vector3(half.x, 0.6, half.z);
  return {
    root,
    names,
    pick: built.flatMap((system) => system.pick),
    box: new Box3(corner.clone().negate(), corner),
    from: new Vector3(0, 1, 1),
    tick: (now) => {
      for (const { disc, speed } of built) disc.rotation.y = (now / 1000) * speed;
    },
  };
}

function buildSystem(
  { project, rings, radius, x, z }: System,
  index: number,
  ball: SphereGeometry,
  orbit: LineBasicMaterial,
  metric: Metric,
  scale: number,
) {
  const middle = makeCopies(ball, [
    {
      ...sphereAt(0, 0, ballRadius(project.cost)),
      color: PROJECT_COLOR,
      hover: {
        title: project.name,
        rows: [
          { label: unit(metric), value: amount(metric, project.cost * scale) },
          { label: "Sessions", value: count(project.sessions.length) },
        ],
      },
    },
  ]);
  const sessions = makeCopies(
    ball,
    rings.flatMap((ring) => ringItems(ring, project.name, metric, scale)),
  );
  const disc = new Group();
  disc.add(...rings.map((ring) => makeCircle(ring.radius, orbit)), sessions.mesh);

  const group = new Group();
  group.add(middle.mesh, disc);
  group.rotation.set(Math.sin(index * 2.1) * 0.16, 0, Math.cos(index * 1.3) * 0.16);
  group.position.set(x, 0, z);
  return { group, disc, pick: [middle, sessions], speed: 0.05 / Math.sqrt(radius + 0.3) };
}

/** Spreads the sessions of a ring evenly. */
function ringItems(
  { radius, sessions }: Ring,
  title: string,
  metric: Metric,
  scale: number,
): Item[] {
  return sessions.map(({ provider, cost, day }, index) => {
    const angle = (index / sessions.length) * TURN + radius * 2.4;
    const color = PROVIDER_COLORS[provider];
    return {
      ...sphereAt(Math.cos(angle) * radius, Math.sin(angle) * radius, ballRadius(cost)),
      color,
      hover: {
        title,
        rows: [
          { label: PROVIDER_NAMES[provider], value: amount(metric, cost * scale), color },
          { label: "Started", value: formatDay(day) },
        ],
      },
    };
  });
}

function sphereAt(x: number, z: number, radius: number): Pick<Item, "position" | "size"> {
  return { position: [x, 0, z], size: [radius, radius, radius] };
}

function makeCircle(radius: number, material: LineBasicMaterial): Line {
  const points = Array.from({ length: 97 }, (_, index) => {
    const angle = (index / 96) * TURN;
    return new Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
  });
  return new Line(new BufferGeometry().setFromPoints(points), material);
}
