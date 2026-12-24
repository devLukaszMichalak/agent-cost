// What a view hands to the stage.

import type { Box3, Group, InstancedMesh, Object3D, Sprite, Vector3 } from "three";

import type { Hover } from "../../components/HoverBox.tsx";
import type { LegendEntry } from "../../components/Legend.tsx";

/** Copies of one shape, and the details each copy shows under the mouse. */
export interface Copies {
  mesh: InstancedMesh;
  hovers: readonly Hover[];
}

/** The three.js objects of a view. */
export interface World {
  root: Group;
  /** Everything that reacts to the mouse. */
  pick: readonly Copies[];
  /** What has to fit in the window. */
  box: Box3;
  /** The direction the camera looks from. */
  from: Vector3;
  /** Rises from the ground when the view opens. */
  grow?: Object3D;
  /** Names that may cover each other, most important first. */
  names?: readonly Sprite[];
  /** Moves things. Called for every frame. */
  interactive?: boolean;
  tick?: (now: number) => void | boolean;
}

/** A view worked out from the data, but not drawn yet. */
export interface Plan {
  legend: readonly LegendEntry[];
  build: () => World;
  /** Changes when the camera has to be placed again for new data. */
  extent?: number;
}
