import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshLambertMaterial,
} from "three";

import { dayKey, formatDay, percent } from "../../../lib/format.ts";
import { modelKey, ranked } from "../metrics.ts";
import type { Dataset } from "../metrics.ts";
import type { Plan } from "../world.ts";
import { ball, label, line, row, world } from "./common.ts";
import type { Point } from "./common.ts";
import { timeColumns } from "./models.ts";

export function terrain({ calls, metric }: Dataset, stream: boolean): Plan {
  const groups = ranked(calls, metric, modelKey).slice(0, 10);
  const time = timeColumns(calls.map((c) => dayKey(new Date(c.ts))));
  const totals = Array<number>(time.count).fill(0);
  const series = groups.map(({ list, first }) => {
    const values = Array<number>(time.count).fill(0);
    for (const c of list) {
      const i = time.indexOf(dayKey(new Date(c.ts))),
        v = c[metric] ?? 0;
      values[i] = (values[i] ?? 0) + v;
      totals[i] = (totals[i] ?? 0) + v;
    }
    return { values, color: first.color, label: first.model };
  });
  const peak = Math.max(1e-12, ...(stream ? totals : series.flatMap((s) => s.values)));
  const prefix = time.weekly ? "Week of " : "";
  const depth = stream ? 3 : groups.length * 1.2;
  return {
    legend: series.map((s) => ({ label: s.label, color: s.color })),
    extent: depth,
    build: () => {
      const root = new Group(),
        items = [],
        names = [];
      const x = (i: number) => 26 * ((i + 0.5) / time.count - 0.5);
      const base = totals.map((n) => (-5 * n) / peak);
      for (const [j, s] of series.entries()) {
        const points: Point[] = [],
          verts: number[] = [],
          indices: number[] = [];
        const z = stream ? j * 0.16 : (j - (groups.length - 1) / 2) * 2.4;
        for (let i = -1; i <= time.count; i++) {
          const { p, edge, v, bottom } = sample(i, s.values, base, peak, stream, z, x);
          points.push(p);
          if (!edge) {
            const day = prefix + formatDay(time.dayOf(i));
            if (v > 0)
              items.push(
                ball(p, 0.205, s.color, {
                  title: s.label,
                  rows: [
                    { label: day, value: percent(v / (totals[i] ?? 0)) + " of top models" },
                    row(metric, v),
                  ],
                }),
              );
          }
          appendSection(verts, indices, stream, p, bottom);
        }
        if (stream) stackSeries(base, s.values, peak);
        const geo = new BufferGeometry();
        geo.setAttribute("position", new Float32BufferAttribute(verts, 3));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        root.add(new Mesh(geo, new MeshLambertMaterial({ color: s.color, side: DoubleSide })));
        line(root, points, s.color, stream ? 1 : 0.65);
      }
      for (let i = 0; i < time.count; i += Math.ceil(time.count / 7))
        names.push(label(formatDay(time.dayOf(i)), [x(i), stream ? -5.7 : -3.6, depth], 0.62));
      return world(
        root,
        items,
        names,
        [14, 6, depth + 1],
        stream ? [0.2, 0.26, 1] : [-0.32, 0.87, 1],
      );
    },
  };
}
function appendSection(
  verts: number[],
  indices: number[],
  stream: boolean,
  [at, top, z]: Point,
  bottom: number,
) {
  // Two sloping faces meet at the ridge. Streams have a flat top and vertical sides.
  const w = stream ? 0.32 : Math.min(1.05, Math.sqrt(top - bottom) * 0.63);
  const section = stream
    ? [at, bottom, z + w, at, top, z + w, at, top, z - w, at, bottom, z - w]
    : [at, bottom, z + w, at, top, z, at, bottom, z - w];
  const stride = section.length / 3,
    start = verts.length / 3;
  verts.push(...section);
  if (start)
    for (let k = start; k < start + stride - 1; k++)
      indices.push(k - stride, k, k + 1, k - stride, k + 1, k + 1 - stride);
}
function sample(
  i: number,
  values: number[],
  base: number[],
  peak: number,
  stream: boolean,
  z: number,
  x: (i: number) => number,
) {
  const index = Math.max(0, Math.min(values.length - 1, i));
  const v = values[index] ?? 0,
    edge = i !== index;
  const bottom = stream ? (base[index] ?? 0) : -3;
  const top = bottom + ((stream ? 10 : 8) * v) / peak;
  const at = edge ? (i < 0 ? -13 : 13) : x(i);
  const p: Point = [at, top, z];
  return { p, edge, v, bottom };
}
function stackSeries(base: number[], values: number[], peak: number) {
  for (const [i, v] of values.entries()) base[i] = (base[i] ?? 0) + (10 * v) / peak;
}
