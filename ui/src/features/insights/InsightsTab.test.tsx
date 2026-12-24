import { render } from "@solidjs/web";
import { Loading, createSignal, flush } from "solid-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { getInsights } from "../../api/client.ts";
import type { Insights } from "../../api/types.ts";
import { HoverBox } from "../../components/HoverBox.tsx";
import { periodById } from "../../lib/periods.ts";
import { makeInsights, makeProject } from "../../test/data.ts";
import { InsightsTab } from "./InsightsTab.tsx";

vi.mock("../../api/client.ts", () => ({ getInsights: vi.fn<() => Promise<Insights>>() }));

const resizes: (() => void)[] = [];
let width = 0;
let host: HTMLElement;
let dispose = () => {};

beforeEach(() => {
  width = 1064;
  resizes.length = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resizes.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width);
  host = document.body.appendChild(document.createElement("div"));
});

afterEach(() => {
  dispose();
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function open(insights: Insights) {
  vi.mocked(getInsights).mockReset().mockResolvedValue(insights);
  const [scans, setScans] = createSignal(0);
  dispose = render(
    () => (
      <Loading fallback="Loading">
        <InsightsTab period={periodById("30")} scans={scans()} />
        <HoverBox />
      </Loading>
    ),
    host,
  );
  await vi.waitFor(() => expect(host.querySelector("main")).not.toBeNull());
  flush();
  return { rescan: () => setScans((n) => n + 1) };
}

const button = () => host.querySelector("button");

test("shows every section", async () => {
  await open(makeInsights());
  expect([...host.querySelectorAll("h2")].map((h) => h.textContent)).toEqual([
    "December forecast: $42.00",
    "Cost by project",
    "Cost per 100 calls",
    "Activity calendar",
    "When you work",
  ]);
  expect(host.textContent).toContain("web-shop · Claude Code");
});

test("explains missing usage", async () => {
  await open(makeInsights({ projects: [], models: [] }));
  expect(host.textContent).toContain("No usage in this period");
  expect(host.textContent).toContain("No model has 20 calls in this period");
});

test("shows ten projects until asked for all", async () => {
  const projects = Array.from({ length: 12 }, (_, i) => makeProject({ name: `project-${i}.` }));
  await open(makeInsights({ projects }));
  expect(host.textContent).not.toContain("project-11.");
  expect(button()?.textContent).toBe("Show all 12 projects");
  button()?.click();
  flush();
  expect(host.textContent).toContain("project-11.");
  expect(button()?.textContent).toBe("Show fewer");
  button()?.click();
  flush();
  expect(host.textContent).not.toContain("project-11.");
});

test("sizes the heat maps to the window", async () => {
  await open(makeInsights());
  const cells = () => host.querySelectorAll("svg[aria-label='Cost by weekday and hour'] rect");
  expect(cells()).toHaveLength(168);
  expect(cells()[0]?.getAttribute("width")).toBe("40");
  width = 800;
  for (const resize of resizes) resize();
  flush();
  expect(cells()[0]?.getAttribute("width")).toBe("29");
});

test("shows details of the cell under the mouse", async () => {
  await open(makeInsights());
  const cell = host.querySelectorAll("svg[aria-label='Cost by weekday and hour'] rect")[2 * 24 + 9];
  cell?.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
  flush();
  const box = () => host.querySelector("[role=tooltip]");
  expect(box()?.textContent).toContain("Wednesday · 09:00–10:00");
  cell?.dispatchEvent(new MouseEvent("mouseleave"));
  flush();
  expect(box()).toBeNull();
});

test("reads the data again after a scan", async () => {
  const { rescan } = await open(makeInsights());
  vi.mocked(getInsights).mockResolvedValue(makeInsights({ activeDays: 5 }));
  rescan();
  await vi.waitFor(() => expect(host.textContent).toContain("5 active days"));
  expect(getInsights).toHaveBeenCalledTimes(2);
});
