import { Color, Group, Mesh, MeshBasicMaterial, SphereGeometry, TorusGeometry } from "three";

import { count, percent } from "../../../lib/format.ts";
import type { Dataset } from "../metrics.ts";
import { modelKey, ranked } from "../metrics.ts";
import { makeCopies } from "../shapes.ts";
import type { Plan } from "../world.ts";
import { ball, blue, gold, label, mint, row, violet, world } from "./common.ts";
import type { Point } from "./common.ts";

const parts = [
  { label: "Cached input", color: blue },
  { label: "Fresh input", color: gold },
  { label: "Written", color: mint },
  { label: "Reasoning", color: violet },
];
export function composition({ calls, metric }: Dataset, cache: boolean): Plan {
  const groups = ranked(calls, metric, modelKey).slice(0, 12);
  const columns = Math.min(4, Math.ceil(Math.sqrt(groups.length * 1.6)));
  const rows = Math.ceil(groups.length / columns);
  return {
    legend: cache ? parts : parts.slice(2),
    extent: groups.length,
    build: () => {
      const root = new Group();
      const scene = world(root, [], [], [columns * 3.4, rows * 2.35, 2], [0, 0.12, 1]);
      const names = [],
        pick = [];
      for (const [i, { first, list, value }] of groups.entries()) {
        const x = ((i % columns) - (columns - 1) / 2) * 6.8,
          y = ((rows - 1) / 2 - Math.floor(i / columns)) * 4.7;
        const p: Point = [x, y, 0],
          radius = 0.36 + Math.cbrt(value / (groups[0]?.value ?? 1)) * (cache ? 0.86 : 1.28);
        const { total, totals, out, share } = breakdown(list);
        const hover = describe(first.model, metric, value, cache, totals);
        const sphere = new SphereGeometry(1, 48, 48);
        if (cache) {
          addRings(root, p, radius, totals, total);
        } else paintOutput(sphere, out, share);
        const copies = makeCopies(sphere, [
          ball(p, radius, cache ? first.color : "#ffffff", hover),
        ]);
        if (!Array.isArray(copies.mesh.material)) copies.mesh.material.vertexColors = !cache;
        pick.push(copies);
        root.add(copies.mesh);
        const title = first.model.length > 26 ? first.model.slice(0, 24) + "…" : first.model;
        names.push(label(title, [x, y - 1.95, 0], 0.44));
        if (!cache)
          names.push(label(out ? percent(share) + " thinking" : "No output", [x, y, 1.7], 0.46));
      }
      root.add(...names);
      return { ...scene, names, pick };
    },
  };
}
function addRings(root: Group, p: Point, radius: number, totals: number[], total: number) {
  let angle = 0;
  for (const [j, n] of totals.entries()) {
    if (!n) continue;
    const arc = (Math.PI * 2 * n) / total;
    const ring = new Mesh(
      new TorusGeometry(radius + 0.68, 0.105, 10, Math.max(3, Math.ceil((96 * n) / total)), arc),
      new MeshBasicMaterial({ color: parts[j]?.color ?? blue }),
    );
    ring.rotation.order = "ZXY";
    ring.rotation.z = 0.22;
    ring.rotation.x = 1.05;
    ring.rotateZ(angle);
    ring.position.set(...p);
    root.add(ring);
    angle += arc;
  }
}
function paintOutput(sphere: SphereGeometry, out: number, share: number) {
  // A spherical cap of height 2f covers fraction f of the surface.
  const pos = sphere.getAttribute("position");
  const colors = pos.clone();
  const purple = new Color(violet),
    green = new Color(mint);
  for (let j = 0; j < pos.count; j++) {
    const color = !out ? null : share > 0 && pos.getY(j) >= 1 - 2 * share ? purple : green;
    colors.setXYZ(j, color?.r ?? 0.3, color?.g ?? 0.3, color?.b ?? 0.3);
  }
  sphere.setAttribute("color", colors);
}
function describe(
  model: string,
  metric: Dataset["metric"],
  value: number,
  cache: boolean,
  totals: number[],
) {
  return {
    title: model,
    rows: [
      row(metric, value),
      ...parts.slice(cache ? 0 : 2).map(({ color, label: titleText }, j) => ({
        label: titleText,
        color,
        value: count(totals[j + (cache ? 0 : 2)] ?? 0),
      })),
    ],
  };
}
function breakdown(list: Dataset["calls"]) {
  const totals: [number, number, number, number] = [0, 0, 0, 0];
  for (const c of list) {
    for (const [j, n] of [c.cached, c.input, c.written, c.reasoning].entries())
      totals[j] = (totals[j] ?? 0) + n;
  }
  const total = totals.reduce((a, b) => a + b, 0),
    out = totals[2] + totals[3];
  const share = out ? totals[3] / out : 0;
  return { total, totals, out, share };
}
