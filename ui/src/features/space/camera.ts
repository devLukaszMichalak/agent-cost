// Where to put the camera, and which names fit on the screen.

import { Vector3 } from "three";
import type { Box3, PerspectiveCamera, Sprite } from "three";

const MARGIN = 1.03;

export interface Placement {
  position: Vector3;
  target: Vector3;
  distance: number;
}

/** As close as the camera can be with every corner of the box still visible. */
export function fitCamera(box: Box3, from: Vector3, fov: number, aspect: number): Placement {
  const toCamera = from.clone().normalize();
  const right = new Vector3(0, 1, 0).cross(toCamera).normalize();
  const up = toCamera.clone().cross(right);
  const tall = Math.tan((fov * Math.PI) / 360);
  const wide = tall * aspect;
  const target = box.getCenter(new Vector3());
  let distance = 1;
  for (let pass = 0; pass < 8; pass++) {
    const seen = corners(box).map((corner) => {
      const offset = corner.sub(target);
      return { x: offset.dot(right), y: offset.dot(up), near: offset.dot(toCamera) };
    });
    distance = Math.max(
      ...seen.map(({ x, y, near }) => Math.max(Math.abs(x) / wide, Math.abs(y) / tall) + near),
    );
    // Near corners look bigger, so shift the target until opposite margins are equal.
    const shift = (axis: "x" | "y") => {
      const edges = seen.map((corner) => corner[axis] / (distance - corner.near));
      return ((Math.max(...edges) + Math.min(...edges)) / 2) * distance;
    };
    target.addScaledVector(right, shift("x")).addScaledVector(up, shift("y"));
  }
  distance *= MARGIN;
  return { position: toCamera.multiplyScalar(distance).add(target), target, distance };
}

function corners({ min, max }: Box3): Vector3[] {
  return [min.x, max.x].flatMap((x) =>
    [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z))),
  );
}

export interface Label {
  x: number;
  y: number;
  /** Half its width and height. */
  a: number;
  b: number;
}

/** Whether each label is free of the visible ones before it in the list. */
export function visibleLabels(labels: readonly Label[]): boolean[] {
  const taken: Label[] = [];
  return labels.map((label) => {
    const free = taken.every(
      (t) => Math.abs(t.x - label.x) >= t.a + label.a || Math.abs(t.y - label.y) >= t.b + label.b,
    );
    if (free) taken.push(label);
    return free;
  });
}

/** Hides names that would cover a name earlier in the list. */
export function declutter(
  names: readonly Sprite[],
  camera: PerspectiveCamera,
  { width, height }: { width: number; height: number },
): void {
  const scale = height / 2 / Math.tan((camera.fov * Math.PI) / 360);
  camera.updateMatrixWorld();
  const labels = names.map((sprite) => {
    const at = sprite.getWorldPosition(new Vector3());
    const size = scale / -at.clone().applyMatrix4(camera.matrixWorldInverse).z;
    at.project(camera);
    return {
      x: ((at.x + 1) / 2) * width,
      y: ((1 - at.y) / 2) * height,
      a: (sprite.scale.x * size) / 2,
      b: sprite.scale.y * size * 0.4, // a little less than half: the texture has empty edges
    };
  });
  for (const [index, visible] of visibleLabels(labels).entries()) {
    const sprite = names[index];
    if (sprite) sprite.visible = visible;
  }
}
