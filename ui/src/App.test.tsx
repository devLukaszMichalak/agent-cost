import { render } from "@solidjs/web";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { Status, Summary } from "./api/types.ts";
import { App } from "./App.tsx";
import { makeInsights, makeSummary } from "./test/data.ts";

vi.mock("echarts/core", () => ({
  use: vi.fn(),
  init: () => ({ setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() }),
}));
vi.mock("./features/space/SpaceTab.tsx", () => ({ SpaceTab: () => <main>3D scene</main> }));

const IDLE: Status = { scanning: false, done: 0, total: 0, last: null, error: null };

/** A reply the test sends when it wants to. */
interface Pending {
  days: number;
  send: (total: number) => void;
  fail: (reason: string) => void;
}

let pending: Pending[] = [];
let close = () => {};
const mark = vi.fn(async () => {});

beforeEach(() => {
  pending = [];
  localStorage.clear();
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  window.pywebview = {
    api: {
      get_summary: (days) =>
        new Promise<Summary>((resolve, reject) => {
          pending.push({
            days,
            send: (total) => resolve(makeSummary({ total })),
            fail: (reason) => reject(new Error(reason)),
          });
        }),
      get_insights: async () => makeInsights(),
      get_status: async () => IDLE,
      rescan: async () => {},
      mark,
    },
  };
  const root = document.body.appendChild(document.createElement("div"));
  const dispose = render(() => <App />, root);
  close = () => {
    dispose();
    root.remove();
  };
});

afterEach(() => {
  close();
  delete window.pywebview;
  vi.unstubAllGlobals();
});

const page = () => document.body.textContent;
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find((b) => b.textContent === name);
  if (!found) throw new Error(`no button "${name}"`);
  return found;
}

async function click(name: string): Promise<void> {
  button(name).click();
  await settle();
}

async function reply(days: number, total: number): Promise<void> {
  const request = pending.findLast((p) => p.days === days);
  if (!request) throw new Error(`nothing asked for ${days} days`);
  request.send(total);
  await settle();
}

test("a slow reply to an earlier click does not replace a newer one", async () => {
  await vi.waitFor(() => expect(pending).toHaveLength(1));
  await reply(90, 900);
  expect(page()).toContain("$900.00");

  await click("All");
  await click("7 days");
  await reply(7, 60);
  expect(page()).toContain("$60.00");
  await reply(0, 2666);
  expect(page()).toContain("$60.00");
  expect(page()).not.toContain("$2,666.00");
});

test("a period button reacts at once, while the old numbers stay on screen", async () => {
  await vi.waitFor(() => expect(pending).toHaveLength(1));
  await reply(90, 900);
  await click("All");
  expect(button("All").getAttribute("aria-pressed")).toBe("true");
  expect(button("90 days").getAttribute("aria-pressed")).toBe("false");
  expect(page()).toContain("$900.00");
});

test("a finished scan reads the data again", async () => {
  await vi.waitFor(() => expect(pending).toHaveLength(1));
  await reply(90, 900);
  window.onScanDone?.();
  await vi.waitFor(() => expect(pending).toHaveLength(2));
  await reply(90, 950);
  expect(page()).toContain("$950.00");
});

test("switches tabs and remembers the last one", async () => {
  await vi.waitFor(() => expect(pending).toHaveLength(1));
  await reply(90, 900);
  await click("Insights");
  await vi.waitFor(() => expect(page()).toContain("Busiest day"));
  await click("3D");
  await vi.waitFor(() => expect(page()).toContain("3D scene"));
  expect(localStorage.getItem("view")).toBe("3d");
});

test("shows and logs an error, and recovers with the next period", async () => {
  await vi.waitFor(() => expect(pending).toHaveLength(1));
  pending[0]?.fail("database is locked");
  await vi.waitFor(() => expect(page()).toContain("database is locked"));
  expect(mark).toHaveBeenCalledWith(expect.stringContaining("database is locked"));
  await click("7 days");
  await vi.waitFor(() => expect(pending).toHaveLength(2));
  await reply(7, 60);
  expect(page()).toContain("$60.00");
});
