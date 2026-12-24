// Building blocks the views share.

import {
  CanvasTexture,
  Color,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
} from "three";
import type { BufferGeometry } from "three";

import type { Hover } from "../../components/HoverBox.tsx";
import { resolveColor } from "../../lib/providers.ts";
import type { Copies } from "./world.ts";

export const TEXT = "var(--color-text)";
export const MUTED = "var(--color-muted)";
const BACKGROUND = "var(--color-bg)";
const FONT = `600 48px "Segoe UI", system-ui, sans-serif`;

export interface Item {
  position: readonly [x: number, y: number, z: number];
  size: readonly [x: number, y: number, z: number];
  color: string;
  hover: Hover;
}

/** Many copies of one shape, each with its own place, size, color and details. */
export function makeCopies(geometry: BufferGeometry, items: readonly Item[]): Copies {
  const mesh = new InstancedMesh(geometry, new MeshLambertMaterial(), items.length);
  const colors = new Map<string, Color>();
  for (const [index, { position, size, color }] of items.entries()) {
    const shade = colors.get(color) ?? makeColor(color);
    colors.set(color, shade);
    mesh.setMatrixAt(index, new Matrix4().makeScale(...size).setPosition(...position));
    mesh.setColorAt(index, shade);
  }
  return { mesh, hovers: items.map((item) => item.hover) };
}

/** Accepts `var(--name)`, unlike three.js. */
export function makeColor(color: string): Color {
  return new Color(resolveColor(color));
}

interface LabelOptions {
  height: number;
  color?: string;
  /** Drawn over everything, with an outline. */
  front?: boolean;
  /** The part of the text placed at x: 0 its left end, 0.5 its middle, 1 its right end. */
  anchor?: number;
}

/** Text that always faces the camera. */
export function makeLabel(
  text: string,
  position: readonly [x: number, y: number, z: number],
  { height, color = MUTED, front = false, anchor = 0.5 }: LabelOptions,
): Sprite {
  const canvas = drawText(text, color, front);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const material = new SpriteMaterial({
    map,
    transparent: true,
    depthWrite: false,
    depthTest: !front,
  });
  const sprite = new Sprite(material);
  if (front) sprite.renderOrder = 1;
  sprite.scale.set((height * canvas.width) / canvas.height, height, 1);
  sprite.center.set(anchor, 0.5);
  sprite.position.set(...position);
  return sprite;
}

function drawText(text: string, color: string, outline: boolean): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const pen = canvas.getContext("2d");
  if (!pen) return canvas;
  pen.font = FONT;
  canvas.width = Math.ceil(pen.measureText(text).width) + 24;
  canvas.height = 64;
  pen.font = FONT; // resizing a canvas resets it
  pen.textBaseline = "middle";
  if (outline) {
    pen.strokeStyle = resolveColor(BACKGROUND);
    pen.lineWidth = 14;
    pen.lineJoin = "round";
    pen.strokeText(text, 12, 34);
  }
  pen.fillStyle = resolveColor(color);
  pen.fillText(text, 12, 34);
  return canvas;
}
