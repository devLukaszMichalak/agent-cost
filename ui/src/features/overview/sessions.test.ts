import { expect, it } from "vitest";

import { makeSession } from "../../test/data.ts";
import { formatMinutes, nextSort, sessionHover, sortSessions } from "./sessions.ts";

it("keeps sessions without a price last in both directions", () => {
  const sessions = [null, 1, 5].map((cost) => makeSession({ cost }));
  const costs = (descending: boolean) =>
    sortSessions(sessions, { key: "cost", descending }).map((s) => s.cost);
  expect(costs(true)).toEqual([5, 1, null]);
  expect(costs(false)).toEqual([1, 5, null]);
});

it("starts numbers at the highest and names at A, then turns around", () => {
  const byCost = { key: "cost", descending: true } as const;
  expect(nextSort(byCost, "calls")).toEqual({ key: "calls", descending: true });
  expect(nextSort(byCost, "project")).toEqual({ key: "project", descending: false });
  expect(nextSort(byCost, "cost")).toEqual({ key: "cost", descending: false });
});

it.each([
  [5, "5 min"],
  [60, "1 h"],
  [125, "2 h 5 min"],
])("writes %d minutes as %s", (minutes, text) => {
  expect(formatMinutes(minutes)).toBe(text);
});

it("explains a session under the mouse", () => {
  const { title, rows } = sessionHover(makeSession({ models: ["opus", "haiku"], cost: null }));
  const values = Object.fromEntries(rows.map((row) => [row.label, row.value]));
  expect(title).toBe("C:\\code\\web-shop");
  expect(values).toMatchObject({
    Agent: "Claude Code",
    Models: "opus, haiku",
    Started: "Thu, Dec 17, 2026, 14:30",
    "Last call": "Fri, Dec 18, 2026, 09:05",
    Cost: "No price for its models",
  });
});
