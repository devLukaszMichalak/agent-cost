import { BoxGeometry, Group } from "three";

import { count } from "../../../lib/format.ts";
import { PROVIDER_COLORS, PROVIDER_NAMES } from "../../../lib/providers.ts";
import { callRows, modelKey, ranked, sum } from "../metrics.ts";
import type { Dataset } from "../metrics.ts";
import { makeCopies } from "../shapes.ts";
import type { Item } from "../shapes.ts";
import type { Plan } from "../world.ts";
import { ball, label, line, row, world } from "./common.ts";
import type { Point } from "./common.ts";

export function dna({ calls, metric }: Dataset, session: number): Plan {
  const list = calls.filter((c) => c.session === session);
  const max = list.reduce((n, c) => Math.max(n, c[metric] ?? 0), 0);
  const turns = Math.max(1, Math.ceil(Math.sqrt(list.length) / 2.5));
  const length = Math.max(16, turns * 1.6);
  const legend = ranked(list, "calls", modelKey).map(({ first }) => ({
    label: first.model,
    color: first.color,
  }));
  return {
    legend,
    extent: length,
    build: () => {
      const root = new Group(),
        points: Point[] = [];
      const items = list.map((c, i) => {
        const f = list.length === 1 ? 0.5 : i / (list.length - 1);
        const angle = f * turns * Math.PI * 2;
        const p: Point = [length * (f - 0.5), 3 * Math.sin(angle), 3 * Math.cos(angle)];
        points.push(p);
        const r =
          Math.min(0.52, 10 / Math.sqrt(list.length)) *
          (0.2 + 0.8 * Math.cbrt((c[metric] ?? 0) / max));
        return ball(p, r, c[metric] ? c.color : "#525760", {
          title: "#" + count(i + 1) + " · " + c.model,
          rows: [{ label: "Time", value: new Date(c.ts).toLocaleString() }, ...callRows(c)],
        });
      });
      if (points.length > 1) line(root, points, "#88a4c8", 0.48);
      return world(
        root,
        items,
        [
          label("First call", [-length / 2, -4, 0]),
          label(count(list.length) + " calls", [length / 2, -4, 0]),
        ],
        [length / 2 + 2, 5, 4],
        [0.36, 0.28, 1],
      );
    },
  };
}

// Five-minute windows match the definition of simultaneous activity in Insights.
export function parallel({ calls, metric }: Dataset): Plan {
  const sessions = ranked(calls, metric, (c) => c.session).toSorted(
    (a, b) => a.first.ts - b.first.ts,
  );
  const step = 300000;
  const bin = (ts: number) => Math.floor(ts / step);
  const start = bin(calls[0]?.ts ?? 0),
    end = bin(calls.at(-1)?.ts ?? 0) + 1;
  const lanes: number[] = [];
  const blocks: Item[] = [];
  const agents = new Set(calls.map((c) => c.provider));
  const x = (t: number) => 30 * ((t - start) / (end - start) - 0.5);
  const spans = assignLanes(sessions, lanes, bin);
  const peak = spans.reduce((n, s) => s.runs.reduce((m, r) => Math.max(m, sum(r, metric)), n), 0);
  const pitch = Math.min(1.6, 18 / lanes.length);
  for (const { lane, runs } of spans)
    for (const run of runs) {
      const c = run[0],
        a = bin(c.ts),
        b = bin(run.at(-1)?.ts ?? c.ts) + 1,
        v = sum(run, metric);
      if (!v) continue;
      const h = 0.15 + 4 * Math.sqrt(v / peak);
      blocks.push({
        position: [(x(a) + x(b)) / 2, h / 2 - 2, (lane - (lanes.length - 1) / 2) * pitch],
        size: [Math.max(0.055, x(b) - x(a)), h, pitch * 0.72],
        color: PROVIDER_COLORS[c.provider],
        hover: {
          title: c.project + " · " + PROVIDER_NAMES[c.provider],
          rows: [
            { label: "Session", value: "#" + (c.session + 1) },
            { label: "From", value: new Date(c.ts).toLocaleString() },
            { label: "To", value: new Date(run.at(-1)?.ts ?? c.ts).toLocaleString() },
            row(metric, v),
          ],
        },
      });
    }
  const depth = (lanes.length * pitch) / 2;
  return {
    legend: [...agents].map((id) => ({ label: PROVIDER_NAMES[id], color: PROVIDER_COLORS[id] })),
    extent: depth,
    build: () => {
      const root = new Group(),
        names = [];
      for (let i = 0; i < lanes.length; i++) {
        const z = (i - (lanes.length - 1) / 2) * pitch;
        line(
          root,
          [
            [-15, -2, z],
            [15, -2, z],
          ],
          "#687a97",
          0.35,
        );
      }
      for (let i = 0; i <= 5; i++) {
        const d = new Date((start + ((end - start) * i) / 5) * step);
        names.push(
          label(
            end - start < 288
              ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
              : d.toLocaleDateString([], { month: "short", day: "numeric" }),
            [i * 6 - 15, -2, depth + 1],
            0.65,
          ),
        );
      }
      const scene = world(root, [], names, [17, 3, depth + 2], [-0.22, 1, 1]);
      const bars = makeCopies(new BoxGeometry(), blocks);
      root.add(bars.mesh);
      return { ...scene, pick: [bars] };
    },
  };
}
function assignLanes(
  sessions: ReturnType<typeof ranked>,
  lanes: number[],
  bin: (ts: number) => number,
) {
  return sessions.map(({ list, first }) => {
    const free = lanes.findIndex((t) => t < bin(first.ts));
    const lane = free < 0 ? lanes.length : free;
    lanes[lane] = bin(list.at(-1)?.ts ?? first.ts);
    const runs: (typeof list)[] = [];
    for (const c of list) {
      const last = runs.at(-1);
      if (last && bin(c.ts) - bin(last.at(-1)?.ts ?? c.ts) <= 1) last.push(c);
      else runs.push([c]);
    }
    return { lane, runs };
  });
}
