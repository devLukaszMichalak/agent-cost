import { Box3, PerspectiveCamera, Vector3 } from "three";
import { expect, test } from "vitest";

import { fitCamera, visibleLabels } from "./camera.ts";

test.each([
  [0.6, new Vector3(-0.45, 0.6, 1)],
  [2.4, new Vector3(0, 1, 1)],
])("keeps the whole box in view at aspect %d", (aspect, from) => {
  const box = new Box3(new Vector3(-20, 0, -4), new Vector3(25, 12, 9));
  const { position, target } = fitCamera(box, from, 38, aspect);
  const camera = new PerspectiveCamera(38, aspect, 0.1, 2000);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();

  const seen = [box.min.x, box.max.x].flatMap((x) =>
    [box.min.y, box.max.y].flatMap((y) =>
      [box.min.z, box.max.z].map((z) => new Vector3(x, y, z).project(camera)),
    ),
  );
  const furthest = Math.max(...seen.flatMap(({ x, y }) => [Math.abs(x), Math.abs(y)]));
  expect(furthest).toBeLessThanOrEqual(1);
  expect(furthest).toBeGreaterThan(0.9); // and not needlessly far away
});

test("a name hides later names it would cover, but not those behind a hidden one", () => {
  const label = (x: number) => ({ x, y: 0, a: 10, b: 5 });
  expect(visibleLabels([label(0), label(15), label(25)])).toEqual([true, false, true]);
});
