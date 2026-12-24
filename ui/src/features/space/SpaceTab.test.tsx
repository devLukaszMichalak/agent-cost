import { render } from "@solidjs/web";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { Insights, SpaceData } from "../../api/types.ts";
import { periodById } from "../../lib/periods.ts";
import { makeInsights, makeModelUse } from "../../test/data.ts";
import { SpaceTab } from "./SpaceTab.tsx";
import type { World } from "./world.ts";

const stage = vi.hoisted(() => ({
  webGL: true,
  shown: [] as { world: World; view: string }[],
  calls: [] as string[],
}));
const getInsights = vi.hoisted(() => vi.fn<() => Promise<Insights>>());

const getSpace = vi.hoisted(() => vi.fn<() => Promise<SpaceData>>());
vi.mock("../../api/client.ts", () => ({ getInsights, getSpace }));
// jsdom cannot draw, so this stands in for the real stage.
vi.mock("./Stage.ts", () => ({
  Stage: class {
    canvas = document.createElement("canvas");
    viewpoint = null;
    constructor() {
      if (!stage.webGL) throw new Error("no WebGL");
    }
    show(world: World, view: string) {
      stage.shown.push({ world, view });
    }
    clear = () => stage.calls.push("clear");
    forgetView = () => stage.calls.push("forgetView");
    resetView = () => stage.calls.push("resetView");
    dispose = () => stage.calls.push("dispose");
  },
}));

let dispose: (() => void) | undefined;

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = `<div id="root"></div>`;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  stage.webGL = true;
  stage.shown = [];
  stage.calls = [];
});
afterEach(() => {
  dispose?.();
  dispose = undefined;
});

async function open(insights: Insights): Promise<void> {
  getInsights.mockResolvedValue(insights);
  const root = document.querySelector("#root");
  if (!root) throw new Error("no root");
  dispose = render(() => <SpaceTab period={periodById("90")} scans={0} />, root);
  await vi.waitFor(() => expect(document.querySelector("main")).not.toBeNull());
}

function press(label: string): void {
  const button = [...document.querySelectorAll("button")].find((b) => b.textContent === label);
  button?.click();
}

test("draws the year first and remembers another choice", async () => {
  await open(makeInsights());
  await vi.waitFor(() => expect(stage.shown.at(-1)?.view).toContain("year"));
  expect(document.body.textContent).toContain("Drag to turn");

  const picker = document.querySelector("select");
  if (!picker) throw new Error("Missing picker");
  picker.value = "galaxy";
  picker.dispatchEvent(new Event("change", { bubbles: true }));
  await vi.waitFor(() => expect(stage.shown.at(-1)?.view).toContain("galaxy"));
  expect(document.body.textContent).toContain("Claude Code session");
  expect(localStorage.getItem("scene")).toBe("galaxy");
});

test("resets the view and cleans up when closed", async () => {
  await open(makeInsights());
  await vi.waitFor(() => expect(stage.shown).toHaveLength(1));
  press("Reset view");
  expect(stage.calls).toContain("resetView");
  dispose?.();
  dispose = undefined;
  expect(stage.calls).toContain("dispose");
});

test("explains why the map is empty", async () => {
  localStorage.setItem("scene", "map");
  await open(makeInsights({ models: [makeModelUse({ calls: 3 })] }));
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("No model has 20 calls in this period"),
  );
  expect(document.body.textContent).not.toContain("Drag to turn");
  expect(stage.shown).toHaveLength(0);
  expect(stage.calls).toContain("clear");
});

test("says so when there is no usage", async () => {
  localStorage.setItem("scene", "galaxy");
  await open(makeInsights({ projects: [] }));
  await vi.waitFor(() => expect(document.body.textContent).toContain("No usage in this period"));
});

test("works without 3D graphics", async () => {
  stage.webGL = false;
  await open(makeInsights());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("3D graphics are not available on this computer"),
  );
});

test("switches metrics, sessions and replay controls without reloading the same calls", async () => {
  localStorage.setItem("scene", "dna");
  getSpace.mockResolvedValue({
    projects: ["p"],
    models: ["opus"],
    sessions: [
      ["claude", 0],
      ["claude", 0],
    ],
    events: [
      [1000, 0, 0, 1, 1, 1, 1, 3, 2],
      [2000, 1, 0, null, 0, 0, 0, 0, 0],
    ],
  });
  await open(makeInsights());
  await vi.waitFor(() => expect(stage.shown.at(-1)?.view).toContain("dna"));
  press("Calls");
  const picker = () => document.querySelector<HTMLSelectElement>('select[aria-label="Session"]');
  await vi.waitFor(() => expect(picker()?.options).toHaveLength(2));
  const input = picker();
  if (!input) throw new Error("Missing session selector");
  input.value = "1";
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await vi.waitFor(() =>
    expect(stage.shown.at(-1)?.world.pick[0]?.hovers[0]?.rows).toContainEqual({
      label: "Cost",
      value: "Unpriced",
    }),
  );
  const view = document.querySelector<HTMLSelectElement>('select[aria-label="3D view"]');
  if (!view) throw new Error("Missing view selector");
  view.value = "replay";
  view.dispatchEvent(new Event("change", { bubbles: true }));
  await vi.waitFor(() => expect(stage.shown.at(-1)?.view).toContain("replay"));
  press("Play");
  await vi.waitFor(() => expect(document.body.textContent).toContain("Pause"));
  expect(localStorage.getItem("spaceMetric")).toBe("calls");
  expect(getSpace).toHaveBeenCalledTimes(1);
});
