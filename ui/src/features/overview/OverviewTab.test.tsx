import { render } from "@solidjs/web";
import { Loading, createSignal, flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ProviderId, SessionUse, Summary } from "../../api/types.ts";
import { periodById } from "../../lib/periods.ts";
import { makeSession, makeSummary } from "../../test/data.ts";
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
const getSessions = vi.fn<(days: number, provider: ProviderId | null) => Promise<SessionUse[]>>();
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
  getSessions
    .mockReset()
    .mockResolvedValue([
      makeSession(),
      makeSession({ id: "cheap", project: "api", cost: 0.5, calls: 900 }),
      makeSession({ id: "free", project: "zoo", cost: null }),
    ]);
  vi.stubGlobal("pywebview", {
    api: {
      get_sessions: getSessions,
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

it("can chart tokens or calls, and remembers which", async () => {
  await reply(0);
  await press('[data-value="calls"]');
  expect(text()).toContain("Daily calls");
  expect(plot.setOption.mock.lastCall?.[0]).toMatchObject({
    series: [{ data: [{ value: 10 }, { value: 0 }, { value: 30 }] }, {}],
  });
  await press(modelButton("gpt"));
  expect(text()).toContain("gpt · 100");
  expect(localStorage.getItem("metric")).toBe("calls");
});

it("shows thinking apart from the rest of the output", async () => {
  await reply(0);
  expect(text()).toContain("Thinking$4.00");
  expect(text()).toContain("Written output$6.00");
});

describe("session list", () => {
  const projects = () =>
    [...document.querySelectorAll("tbody tr")].map((row) => row.querySelector("td")?.textContent);
  const sortBy = async (name: string) => {
    const head = [...document.querySelectorAll<HTMLElement>("th button")].find((b) =>
      b.textContent.startsWith(name),
    );
    head?.click();
    await settle();
  };

  beforeEach(async () => {
    await reply(0);
    await press('[data-value="session"]');
  });

  it("starts with the most expensive session", () => {
    expect(projects()).toEqual(["web-shop", "api", "zoo"]);
    expect(text()).toContain("Dec 17, 14:30");
    expect(text()).toContain("1 h 5 min");
    expect(document.querySelector('[aria-sort="descending"]')?.textContent).toContain("Cost");
  });

  it("sorts by the column you click, and back", async () => {
    await sortBy("Calls");
    expect(projects()[0]).toBe("api");
    await sortBy("Project");
    expect(projects()).toEqual(["api", "web-shop", "zoo"]);
    await sortBy("Project");
    expect(projects()).toEqual(["zoo", "web-shop", "api"]);
  });

  it("follows the chosen provider and new scans", async () => {
    expect(getSessions).toHaveBeenCalledTimes(1);
    await press('[data-provider="claude"]');
    await reply(1);
    expect(getSessions.mock.lastCall?.[1]).toBe("claude");
    setScans(1);
    await settle();
    expect(getSessions).toHaveBeenCalledTimes(3);
  });

  it("shows long lists in parts", async () => {
    getSessions.mockResolvedValue(
      Array.from({ length: 130 }, (_, n) => makeSession({ id: String(n), cost: n })),
    );
    setPeriod("7");
    await settle();
    await reply(1);
    expect(projects()).toHaveLength(25);
    const more = [...document.querySelectorAll("button")].find((b) =>
      b.textContent.startsWith("Show more"),
    );
    expect(more?.textContent).toBe("Show more (25 of 130)");
    more?.click();
    await settle();
    expect(projects()).toHaveLength(125);
  });
});
