import {
  CubicBezierCurve3,
  Group,
  Matrix4,
  InstancedMesh,
  MeshLambertMaterial,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from "three";

import { modelKey, ranked, sum } from "../metrics.ts";
import type { Call, Dataset } from "../metrics.ts";
import { makeColor } from "../shapes.ts";
import type { Plan } from "../world.ts";
import { ball, blue, label, row, world } from "./common.ts";
import type { Point } from "./common.ts";

export interface Playback {
  progress: number;
  playing: boolean;
  speed: number;
  report: (progress: number) => void;
}
interface Node {
  name: string;
  color: string;
  position: Point;
  calls: Call[];
}
function nodes(data: Dataset, projects: boolean) {
  const { calls, metric } = data;
  const groups = ranked(calls, metric, (c) => (projects ? c.folder : modelKey(c)));
  const lookup = new Map<Call, Node>();
  const n = Math.min(10, groups.length);
  const nodesByRank = groups.slice(0, n).map(({ first, list }, i) => {
    const other = i === 9 && groups.length > 10;
    const node: Node = {
      name: other
        ? projects
          ? "Other projects"
          : "Other models"
        : projects
          ? first.project
          : first.model,
      color: projects ? blue : first.color,
      position: [projects ? -8 : 8, ((n - 1) / 2 - i) * 1.62, Math.cos(i * 1.6) * 1.6],
      calls: other ? groups.slice(i).flatMap((g) => g.list) : list,
    };
    for (const c of node.calls) lookup.set(c, node);
    return node;
  });
  return { lookup, list: nodesByRank };
}
interface Route {
  curve: CubicBezierCurve3;
  calls: Call[];
  from: Node;
  to: Node;
}
export function network(data: Dataset, clock?: Playback): Plan {
  const { metric, calls } = data;
  const left = nodes(data, true),
    right = nodes(data, false);
  const links = new Map<string, Route>();
  const flights: { c: Call; route: Route }[] = [];
  for (const c of calls) {
    const from = left.lookup.get(c),
      to = right.lookup.get(c);
    if (!from || !to || !c[metric]) continue;
    const key = left.list.indexOf(from) + "/" + right.list.indexOf(to);
    let route = links.get(key);
    if (!route) {
      const a = new Vector3(...from.position),
        b = new Vector3(...to.position);
      const bend = (a.y - b.y) * 0.45;
      route = {
        from,
        to,
        calls: [],
        curve: new CubicBezierCurve3(a, new Vector3(-2, a.y, bend), new Vector3(2, b.y, bend), b),
      };
      links.set(key, route);
    }
    route.calls.push(c);
    flights.push({ c, route });
  }
  const peak = Math.max(...Array.from(links.values(), (r) => sum(r.calls, metric)));
  const all = [...left.list, ...right.list];
  return {
    legend: [
      { label: "Projects", color: blue },
      ...right.list.map((n) => ({ label: n.name, color: n.color })),
    ],
    extent: all.length,
    build: () => {
      const scene = drawNetwork(all, links, metric, peak, Boolean(clock));
      if (clock && flights.length) animate(scene, flights, data, clock);
      return scene;
    },
  };
}
function drawNetwork(
  all: Node[],
  links: Map<string, Route>,
  metric: Dataset["metric"],
  peak: number,
  clock: boolean,
) {
  const root = new Group(),
    items = [],
    names = [];
  for (const node of all) {
    const [x, y, z] = node.position;
    const value = sum(node.calls, metric);
    const connected = Array.from(links.values())
      .filter((r) => r.from === node || r.to === node)
      .map((r) => ({
        name: (node === r.from ? r.to : r.from).name,
        value: sum(r.calls, metric),
      }))
      .toSorted((a, b) => b.value - a.value);
    items.push(
      ball(node.position, 0.22 + 0.38 * Math.cbrt(value / peak), node.color, {
        title: node.name,
        rows: [
          row(metric, value),
          ...connected.map((g) => ({ label: g.name, value: row(metric, g.value).value })),
        ],
      }),
    );
    names.push(
      label(
        node.name.length > 26 ? node.name.slice(0, 24) + "…" : node.name,
        [x + Math.sign(x) * 4.3, y, z],
        0.54,
      ),
    );
  }
  for (const r of links.values()) {
    const value = sum(r.calls, metric),
      radius = clock ? 0.018 : 0.025 + 0.21 * Math.sqrt(value / peak);
    for (const glow of clock ? [false] : [false, true]) {
      root.add(
        new Mesh(
          new TubeGeometry(r.curve, 30, radius * (glow ? 1.9 : 1), 8),
          new MeshBasicMaterial({
            color: makeColor(r.to.color),
            transparent: true,
            opacity: clock ? 0.16 : glow ? 0.11 : 0.78,
            depthWrite: false,
          }),
        ),
      );
    }
    if (!clock)
      items.push(
        ball(r.curve.getPoint(0.5).toArray(), radius + 0.07, r.to.color, {
          title: r.from.name + " → " + r.to.name,
          rows: [row(metric, value)],
        }),
      );
  }
  const scene = world(root, items, names, [16, Math.max(4, all.length * 0.43), 5], [0, 0.15, 1]);
  return scene;
}
function animate(
  scene: ReturnType<typeof world>,
  flights: { c: Call; route: Route }[],
  { calls, metric }: Dataset,
  clock: Playback,
) {
  const root = scene.root;
  const mesh = new InstancedMesh(
    new SphereGeometry(1, 8, 6),
    new MeshLambertMaterial(),
    flights.length,
  );
  const colors = new Map(
    [...new Set(flights.map(({ c }) => c.color))].map((color) => [color, makeColor(color)]),
  );
  mesh.setColorAt(0, makeColor(blue));
  mesh.frustumCulled = false;
  mesh.count = 0;
  root.add(mesh);
  const start = calls[0]?.ts ?? 0,
    end = calls.at(-1)?.ts ?? start;
  const duration = Math.max(1, end - start);
  const span = end === start ? 1 : 45;
  const max = flights.reduce((n, { c }) => Math.max(n, c[metric] ?? 0), 0);
  const matrix = new Matrix4(),
    point = new Vector3();
  let previous = 0,
    last = -1;
  let head = 0;
  scene.interactive = true;
  scene.tick = (now) => {
    advance(clock, previous, now);
    previous = now;
    if (last === clock.progress) return false;
    if (last > clock.progress) head = 0;
    last = clock.progress;
    if (last === 1) clock.playing = false;
    clock.report(last);
    let count = 0;
    for (let i = head; i < flights.length; i++) {
      const flight = flights[i];
      if (!flight) break;
      const { c, route } = flight;
      const t = last * span - ((c.ts - start) / duration) * (span - 1);
      if (t < 0) break;
      if (t > 1) {
        head = i + 1;
        continue;
      }
      const r = 0.075 + 0.15 * Math.cbrt((c[metric] ?? 0) / max);
      mesh.setMatrixAt(
        count,
        matrix.makeScale(r, r, r).setPosition(route.curve.getPoint(t, point)),
      );
      mesh.setColorAt(count, colors.get(c.color) ?? makeColor(c.color));
      count++;
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return true;
  };
}
function advance(clock: Playback, previous: number, now: number) {
  if (clock.playing && previous)
    clock.progress = Math.min(
      1,
      clock.progress + (Math.min(100, now - previous) * clock.speed) / 60000,
    );
}
