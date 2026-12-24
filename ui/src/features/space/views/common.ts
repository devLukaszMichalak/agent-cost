import { Box3, BufferGeometry, Line, LineBasicMaterial, SphereGeometry, Vector3 } from "three";
import type { Sprite, Group } from "three";

import type { Hover } from "../../../components/HoverBox.tsx";
import { amount, unit } from "../metrics.ts";
import type { Metric } from "../metrics.ts";
import { makeColor, makeCopies, makeLabel, TEXT } from "../shapes.ts";
import type { Item } from "../shapes.ts";
import type { World } from "../world.ts";
export type Point = [number, number, number];
export const blue = "#69acff",
  mint = "#48d6b1",
  violet = "#b495ff",
  gold = "#ffb45c";
export function ball(position: Point, r: number, color: string, hover: Hover): Item {
  return { position, size: [r, r, r], color, hover };
}
export function label(text: string, p: Point, height = 0.56) {
  return makeLabel(text, p, { height, color: TEXT, front: true });
}
export function line(root: Group, points: Point[], color: string, opacity = 0.5) {
  root.add(
    new Line(
      new BufferGeometry().setFromPoints(points.map((p) => new Vector3(...p))),
      new LineBasicMaterial({
        color: makeColor(color),
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    ),
  );
}
export function world(
  root: Group,
  items: Item[],
  names: Sprite[],
  half: Point,
  from: Point = [0, 0.42, 1],
): World {
  const pick = items.length ? [makeCopies(new SphereGeometry(1, 16, 12), items)] : [];
  for (const dots of pick) root.add(dots.mesh);
  if (names.length) root.add(...names);
  return {
    root,
    names,
    pick,
    box: new Box3(new Vector3(...half).negate(), new Vector3(...half)),
    from: new Vector3(...from),
  };
}
export function row(m: Metric, n: number) {
  return { label: unit(m), value: amount(m, n) };
}
