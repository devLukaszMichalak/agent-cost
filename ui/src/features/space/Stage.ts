// The three.js side of the tab: draws one world at a time and handles the mouse.

import {
  AmbientLight,
  Color,
  DirectionalLight,
  InstancedMesh,
  Line,
  Mesh,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Sprite,
  Vector2,
  WebGLRenderer,
} from "three";
import type { Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import { hideHover, showHover } from "../../components/HoverBox.tsx";
import { declutter, fitCamera } from "./camera.ts";
import type { World } from "./world.ts";

const GROW_MS = 800;
const WHITE = new Color("#ffffff");

/** The angle the user chose for a view. */
export interface Viewpoint {
  view: string;
  position: Vector3;
  target: Vector3;
}

interface Highlight {
  mesh: InstancedMesh;
  index: number;
  color: Color;
}

/** Throws if the computer has no WebGL. */
export class Stage {
  readonly canvas: HTMLCanvasElement;
  readonly #host: HTMLElement;
  readonly #renderer = new WebGLRenderer({ antialias: true, alpha: true });
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(38, 1, 0.1, 2000);
  readonly #controls: OrbitControls;
  readonly #resizes: ResizeObserver;
  readonly #ray = new Raycaster();
  readonly #calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  #world: World | null = null;
  #view: string | null = null; // the view the camera was last placed for
  #frame = 0;
  #opened = 0;
  #grown = false;
  #changed = true;
  #dragging = false;
  #highlight: Highlight | null = null;

  constructor(host: HTMLElement) {
    this.#host = host;
    this.canvas = this.#renderer.domElement;
    this.canvas.setAttribute("role", "img");
    this.#renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    host.append(this.canvas);

    const sun = new DirectionalLight("#ffffff", 2.4);
    sun.position.set(-0.6, 1.5, 1);
    this.#scene.add(new AmbientLight("#ffffff", 1.5), sun);

    this.#controls = new OrbitControls(this.#camera, this.canvas);
    this.#controls.enableDamping = true;
    this.#controls.maxPolarAngle = Math.PI * 0.48; // stay above the ground
    this.#controls.addEventListener("start", () => {
      this.#dragging = true;
      this.#unhover();
    });
    this.#controls.addEventListener("end", () => {
      this.#dragging = false;
    });
    this.canvas.addEventListener("pointermove", this.#hover);
    this.canvas.addEventListener("pointerleave", this.#unhover);
    this.#resizes = new ResizeObserver(this.#resize);
    this.#resizes.observe(host);
  }

  /** Shows a world. A new `view` places the camera; the same one keeps the current angle. */
  show(world: World, view: string): void {
    this.clear();
    this.#world = world;
    this.#scene.add(world.root);
    this.canvas.hidden = false;
    this.#resize();
    if (this.#view !== view) {
      this.#view = view;
      this.resetView();
    }
    this.#opened = performance.now();
    this.#grown = false;
    this.#frame = requestAnimationFrame(this.#draw);
  }

  /** Removes the current world and stops drawing. */
  clear(): void {
    cancelAnimationFrame(this.#frame);
    this.#unhover();
    this.canvas.hidden = true;
    if (!this.#world) return;
    this.#scene.remove(this.#world.root);
    disposeOf(this.#world);
    this.#world = null;
  }

  /** Forgets the angle, so the next world places the camera again. */
  forgetView(): void {
    this.#view = null;
  }

  resetView(): void {
    if (!this.#world) return;
    const { box, from } = this.#world;
    const { position, target, distance } = fitCamera(
      box,
      from,
      this.#camera.fov,
      this.#camera.aspect,
    );
    this.#camera.position.copy(position);
    this.#controls.target.copy(target);
    this.#controls.minDistance = distance * 0.1;
    this.#controls.maxDistance = distance * 2;
    this.#controls.update();
    this.#changed = true;
  }

  get viewpoint(): Viewpoint | null {
    if (this.#view === null) return null;
    return {
      view: this.#view,
      position: this.#camera.position.clone(),
      target: this.#controls.target.clone(),
    };
  }

  /** Goes back to an angle, if it belongs to the view on screen. */
  restore({ view, position, target }: Viewpoint): void {
    if (view !== this.#view) return;
    this.#camera.position.copy(position);
    this.#controls.target.copy(target);
    this.#controls.update();
    this.#changed = true;
  }

  dispose(): void {
    this.clear();
    this.#resizes.disconnect();
    this.canvas.removeEventListener("pointermove", this.#hover);
    this.canvas.removeEventListener("pointerleave", this.#unhover);
    this.#controls.dispose();
    this.#renderer.dispose();
    this.#renderer.forceContextLoss(); // browsers allow only a few contexts at once
    this.canvas.remove();
  }

  readonly #resize = (): void => {
    const { clientWidth: width, clientHeight: height } = this.#host;
    if (width === 0 || height === 0) return;
    this.#renderer.setSize(width, height);
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    this.#changed = true;
  };

  readonly #draw = (now: number): void => {
    const world = this.#world;
    if (!world) return;
    this.#frame = requestAnimationFrame(this.#draw);
    this.#grow(world, now);
    if (world.tick && (world.interactive || (!this.#calm && !this.#highlight))) {
      if (world.tick(now) !== false) this.#changed = true;
    }
    if (this.#controls.update()) this.#changed = true;
    if (!this.#changed) return; // nothing moved: leave the GPU alone
    this.#changed = false;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (world.names) declutter(world.names, this.#camera, { width, height });
    this.#renderer.render(this.#scene, this.#camera);
  };

  #grow(world: World, now: number): void {
    if (!world.grow || this.#grown) return;
    const time = this.#calm ? 1 : Math.min(1, Math.max(0, (now - this.#opened) / GROW_MS));
    world.grow.scale.y = Math.max(0.001, 1 - (1 - time) ** 3);
    this.#grown = time === 1;
    this.#changed = true;
  }

  readonly #hover = (event: PointerEvent): void => {
    if (this.#dragging || !this.#world) return;
    const { x, y, width, height } = this.canvas.getBoundingClientRect();
    const mouse = new Vector2(
      ((event.clientX - x) / width) * 2 - 1,
      1 - ((event.clientY - y) / height) * 2,
    );
    this.#ray.setFromCamera(mouse, this.#camera);
    const [hit] = this.#ray.intersectObjects(this.#world.pick.map(({ mesh }) => mesh));
    const copies = this.#world.pick.find(({ mesh }) => mesh === hit?.object);
    const index = hit?.instanceId ?? -1;
    const hover = copies?.hovers[index];
    if (!copies || !hover) {
      this.#unhover();
      return;
    }
    this.#brighten(copies.mesh, index);
    showHover(event, hover);
  };

  readonly #unhover = (): void => {
    if (this.#highlight) {
      const { mesh, index, color } = this.#highlight;
      this.#paint(mesh, index, color);
      this.#highlight = null;
    }
    hideHover();
  };

  #brighten(mesh: InstancedMesh, index: number): void {
    if (this.#highlight?.mesh === mesh && this.#highlight.index === index) return;
    this.#unhover();
    const color = new Color();
    mesh.getColorAt(index, color);
    this.#highlight = { mesh, index, color };
    this.#paint(mesh, index, color.clone().lerp(WHITE, 0.45));
  }

  #paint(mesh: InstancedMesh, index: number, color: Color): void {
    mesh.setColorAt(index, color);
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.#changed = true;
  }
}

/** Frees what a world keeps on the graphics card. */
function disposeOf({ root }: World): void {
  root.traverse((object) => {
    if (object instanceof InstancedMesh) object.dispose();
    if (object instanceof Sprite) object.material.map?.dispose();
    if (object instanceof Mesh || object instanceof Line || object instanceof Sprite) {
      object.geometry.dispose();
      for (const material of [object.material].flat()) material.dispose();
    }
  });
}
