import { describe, expect, test } from "vitest";

import { heatColor } from "../../lib/heat.ts";
import { makeInsights, makeModelUse, makeProject } from "../../test/data.ts";
import { calendarCells, monthLabels } from "./calendar.ts";
import { forecastView } from "./forecast.ts";
import { hourCells, hoursNote } from "./hours.ts";
import { modelRow, topModels } from "./modelRates.ts";
import { projectRow, usedProviders } from "./projects.ts";
import { recordTiles } from "./records.ts";

describe("records", () => {
  test("describes each record", () => {
    const tiles = Object.fromEntries(
      recordTiles(makeInsights()).map(({ label, value, detail }) => [label, [value, detail]]),
    );
    expect(tiles).toMatchObject({
      "Busiest day": ["$25.00", "Fri, Dec 18"],
      "Most expensive session": ["$15.00", "web-shop · Claude Code"],
      "Longest streak": ["2 days", "until Dec 18"],
      "Average active day": ["$15.00", "2 active days"],
      "Saved by caching": ["$60.00", "2.0× the total cost"],
      "Agent hours": ["4.5", "sessions side by side add up"],
      "Words written": ["90.0K", "about 1 novel, code included"],
    });
    expect(tiles["Agents at once"]?.[0]).toBe("3 sessions");
  });

  test("shows dashes without usage", () => {
    const empty = makeInsights({
      total: 0,
      savings: 0,
      activeDays: 0,
      busiest: null,
      topSession: null,
      streak: null,
      activity: { hours: 0, atOnce: 0, atOnceTs: null, written: 0 },
    });
    expect(recordTiles(empty).map((tile) => tile.value)).toEqual(Array(8).fill("—"));
  });

  test("does not compare a short text with novels", () => {
    const tiles = recordTiles(
      makeInsights({ activity: { hours: 0, atOnce: 0, atOnceTs: null, written: 1000 } }),
    );
    expect(tiles.at(-1)).toMatchObject({ value: "750", detail: "code included" });
  });
});

describe("forecast", () => {
  test("extends the current month with what is expected", () => {
    const view = forecastView(makeInsights().forecast, "2026-12-24");
    expect(view.title).toBe("December forecast: $42.00");
    expect(view.note).toContain("$30.00 so far.");
    expect(view.max).toBe(42);
    expect(view.rows.map((row) => row.value)).toEqual(["$40.00", "$42.00"]);
    expect(view.rows[1]?.parts.map((part) => part.value)).toEqual([30, 12]);
    expect(view.rows[1]?.hover.rows[0]?.label).toBe("Until Dec 24");
  });

  test("works without any usage", () => {
    const view = forecastView({ months: [{ month: "2026-12", cost: 0 }], rest: 0 }, "2026-12-24");
    expect(view.max).toBeGreaterThan(0);
    expect(view.title).toBe("December forecast: $0.00");
  });
});

describe("projects", () => {
  test("splits a project by agent in the page's order", () => {
    const row = projectRow(makeProject({ providers: { codex: 5, claude: 15 } }), 80);
    expect(row.parts.map((part) => part.value)).toEqual([15, 5]);
    expect(row.hover).toMatchObject({
      title: "C:\\code\\web-shop",
      rows: [
        { label: "Claude Code", value: "$15.00" },
        { label: "Codex", value: "$5.00" },
        { label: "Share of cost", value: "25.0%" },
        { label: "Sessions", value: "2" },
      ],
    });
  });

  test("a project without a folder is titled by its name", () => {
    expect(projectRow(makeProject({ path: "", name: "Unknown folder" }), 20).hover.title).toBe(
      "Unknown folder",
    );
  });

  test("lists only agents that were used", () => {
    expect(usedProviders([makeProject({ providers: { codex: 1, cursor: 0 } })])).toEqual(["codex"]);
  });
});

describe("cost per 100 calls", () => {
  test("orders the most used models by rate and skips rarely used ones", () => {
    const cheap = makeModelUse({ model: "cheap", calls: 1000, cost: 10 });
    const dear = makeModelUse({ model: "dear", calls: 20, cost: 4 });
    const rare = makeModelUse({ model: "rare", calls: 19, cost: 100 });
    expect(topModels([cheap, dear, rare]).map((m) => m.model)).toEqual(["dear", "cheap"]);
    expect(modelRow(cheap).value).toBe("$1.00");
  });

  test("keeps the ten with the highest total cost", () => {
    const models = Array.from({ length: 12 }, (_, i) =>
      makeModelUse({ model: `m${i}`, cost: i + 1 }),
    );
    const shown = topModels(models).map((m) => m.model);
    expect(shown).toHaveLength(10);
    expect(shown).not.toContain("m0");
    expect(shown).not.toContain("m1");
  });
});

describe("calendar", () => {
  const { calendar } = makeInsights();

  test("has a cell per day, a column per week from Monday", () => {
    const cells = calendarCells(calendar, [6, 10, 20]);
    expect(cells).toHaveLength(368); // 52 full weeks and Monday to Thursday
    expect(cells.at(-1)).toMatchObject({
      column: 52,
      row: 3,
      color: heatColor(0),
      hover: { title: "Thu, Dec 24, 2026" },
    });
    const spent = cells.filter((cell) => cell.color !== heatColor(0));
    expect(spent.map((cell) => [cell.row, cell.color])).toEqual([
      [2, heatColor(1)],
      [4, heatColor(4)],
    ]);
  });

  test("names each month at its first full week", () => {
    const labels = monthLabels(calendar);
    expect(labels[0]).toEqual({ at: 2, text: "Jan" });
    expect(labels).toHaveLength(12);
  });

  test("leaves out a name that would touch the one before", () => {
    const short = { start: "2026-01-26", end: "2026-03-09", days: {} };
    const gaps = monthLabels(short).map((label) => label.at);
    expect(gaps).toEqual([1, 5]);
  });
});

describe("hours", () => {
  const { hours } = makeInsights();

  test("has a cell per weekday and hour", () => {
    const cells = hourCells(hours, 100, [5, 10, 20]);
    expect(cells).toHaveLength(168);
    expect(cells.find((cell) => cell.color !== heatColor(0))).toMatchObject({
      column: 9,
      row: 2,
      hover: {
        title: "Wednesday · 09:00–10:00",
        rows: [{ value: "$25.00" }, { label: "Share of cost", value: "25.0%" }],
      },
    });
  });

  test("names the most expensive hour, if there is one", () => {
    expect(hoursNote(hours)).toContain("Most expensive: Wednesday, 09:00–10:00.");
    expect(hoursNote(hours.map((row) => row.map(() => 0)))).toBe("Cost by weekday and hour.");
  });
});
