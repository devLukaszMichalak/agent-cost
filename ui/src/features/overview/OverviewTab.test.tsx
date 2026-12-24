import { render } from "@solidjs/web";
import { Loading, createSignal, flush } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ProviderId, Summary } from "../../api/types.ts";
import { periodById } from "../../lib/periods.ts";
import { makeSummary } from "../../test/data.ts";
import type { ChartOptions } from "./chartOptions.ts";
import { OverviewTab } from "./OverviewTab.tsx";
import { createSelection } from "./selection.ts";

const plot = vi.hoisted(() => ({
  setOption: vi.fn<(options: ChartOptions) => void>(),
  resize: vi.fn<() => void>(),
  dispose: vi.fn<() => void>(),
}));
vi.mock("echarts/core", () => ({ init: () => plot, use: vi.fn<() => void>() })); // needs a real canvas

interface Request {
  days: number;
  provider: ProviderId | null;
  resolve: (data: Summary) => void;
}

let requests: Request[] = [];
let dispose: () => void;
let setPeriod: (id: string) => void;
let setScans: (count: number) => void;
let warnings: unknown[][] = [];

beforeEach(async () => {
  requests = [];
  warnings = [];
  for (const level of ["warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void warnings.push(args));
  }
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn<() => void>();
      disconnect = vi.fn<() => void>();
    },
  );
  vi.stubGlobal("pywebview", {
    api: {
      get_summary: (days: number, provider: ProviderId | null) =>
        new Promise<Summary>((resolve) => {
          requests.push({ days, provider, resolve });
        }),
    },
  });
  dispose = render(() => {
    const [period, changePeriod] = createSignal("90");
    const [scans, changeScans] = createSignal(0);
    setPeriod = changePeriod;
    setScans = changeScans;
    const selection = createSelection();
    return (
      <Loading fallback="Loading…">
        <OverviewTab period={periodById(period())} scans={scans()} selection={selection} />
      </Loading>
    );
  }, document.body);
  await settle();
});

afterEach(() => {
  dispose();
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  if (warnings.length > 0) throw new Error(`Solid reported misuse: ${warnings.join("; ")}`);
});

/** Lets replies arrive and the page update. */
async function settle(): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve);
  });
  flush();
}

async function reply(index: number, data: Partial<Summary> = {}): Promise<void> {
  requests[index]?.resolve(makeSummary(data));
  await settle();
}

async function press(selector: string): Promise<void> {
  document.querySelector<HTMLElement>(selector)?.click();
  await settle();
}

const text = () => document.body.textContent;
const pressed = (selector: string) =>
  document.querySelector(selector)?.getAttribute("aria-pressed");
const modelButton = (name: string) => `button[title="Show only ${name} in the chart"]`;

it("shows the totals of the period", async () => {
  expect(text()).toBe("Loading…");
  await reply(0);
  expect(text()).toContain("$30.00");
  expect(text()).toContain("3 sessions · API-equivalent estimate");
  expect(text()).toContain("1,234 stored model calls since Dec 16, 2026");
  expect(plot.setOption).toHaveBeenCalled();
});

it("ignores a slow reply to an earlier click", async () => {
  await reply(0);
  setPeriod("0");
  await settle();
  setPeriod("7");
  await settle();
  expect(requests.map((r) => r.days)).toEqual([90, 0, 7]);
  await reply(2, { total: 60 });
  expect(text()).toContain("$60.00");
  await reply(1, { total: 2666 });
  expect(text()).toContain("$60.00");
  expect(text()).not.toContain("$2,666.00");
});

it("keeps the old numbers on screen but marks a provider at once", async () => {
  await reply(0);
  await press('[data-provider="claude"]');
  expect(requests.at(-1)?.provider).toBe("claude");
  expect(pressed('[data-provider="claude"]')).toBe("true");
  expect(text()).toContain("$30.00");
  await reply(1, { total: 20 });
  expect(text()).toContain("$20.00");
  await press('[data-provider="claude"]');
  expect(requests.at(-1)?.provider).toBeNull();
});

it("reads the data again after a scan", async () => {
  await reply(0);
  setScans(1);
  await settle();
  await reply(1, { total: 31 });
  expect(text()).toContain("$31.00");
});

it("narrows the chart down to a model until Escape is pressed", async () => {
  await reply(0);
  await press(modelButton("gpt"));
  expect(pressed(modelButton("gpt"))).toBe("true");
  expect(text()).toContain("gpt · $10.00");
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await settle();
  expect(pressed(modelButton("gpt"))).toBe("false");
  expect(text()).not.toContain("gpt · $10.00");
});

it("ignores a chosen model that has no usage in the new period", async () => {
  await reply(0);
  await press(modelButton("gpt"));
  setPeriod("7");
  await settle();
  await reply(1, { models: makeSummary().models.slice(0, 1) });
  expect(document.querySelector('[aria-label="Show all models"]')).toBeNull();
  expect(plot.setOption.mock.lastCall?.[0]).toMatchObject({
    series: [{ name: "Claude Code" }, { name: "Codex" }],
  });
});

it("remembers bars or lines", async () => {
  await reply(0);
  await press('[data-value="line"]');
  expect(localStorage.getItem("chartType")).toBe("line");
  expect(plot.setOption.mock.lastCall?.[0]).toMatchObject({ series: [{ type: "line" }, {}] });
});

it("shows months, and models without a price", async () => {
  await reply(0, { unpriced: { mystery: 5000 } });
  expect(text()).toContain("Not priced (no rate in the price table): mystery (5.0K tokens)");
  await press('[data-value="month"]');
  expect(text()).toContain("December 2026");
});

it("says when there is nothing to draw", async () => {
  await reply(0, { buckets: [] });
  expect(text()).toContain("No usage in this period");
});
