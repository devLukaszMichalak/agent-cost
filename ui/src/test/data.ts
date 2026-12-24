// Small, valid API replies for tests. Override only what a test is about.

import type { Amounts, Insights, ModelUse, Project, SessionUse, Summary } from "../api/types.ts";

/** Usage of a cost, with 1,000 tokens and 2 calls per dollar. */
export function used(cost: number): Amounts {
  return { cost, tokens: cost * 1000, calls: cost * 2 };
}

export function makeSession(overrides: Partial<SessionUse> = {}): SessionUse {
  return {
    id: "session",
    provider: "claude",
    project: "web-shop",
    path: "C:\\code\\web-shop",
    started: new Date(2026, 11, 17, 14, 30).getTime(),
    ended: new Date(2026, 11, 18, 9, 5).getTime(),
    activeMinutes: 65,
    calls: 120,
    tokens: 1_500_000,
    cost: 12.5,
    models: ["opus"],
    ...overrides,
  };
}

export function makeSummary(overrides: Partial<Summary> = {}): Summary {
  return {
    total: 30,
    sessions: 3,
    providers: [
      { id: "claude", name: "Claude Code", cost: 20, tokens: 2_000_000, sessions: 2, share: 2 / 3 },
      { id: "codex", name: "Codex", cost: 10, tokens: 1_000_000, sessions: 1, share: 1 / 3 },
    ],
    bucket: "day",
    buckets: [
      { key: "2026-12-16", providers: { claude: used(5) }, models: { opus: used(5) } },
      { key: "2026-12-17", providers: {}, models: {} },
      {
        key: "2026-12-18",
        providers: { claude: used(15), codex: used(10) },
        models: { opus: used(15), gpt: used(10) },
      },
    ],
    totals: {
      processed: 3_000_000,
      cacheRead: 2_500_000,
      cacheWrite: 300_000,
      uncached: 100_000,
      output: 100_000,
      savings: 42,
    },
    byType: { input: 5, cacheRead: 10, cacheWrite: 5, thinking: 4, written: 6 },
    bySpeed: { standard: 30, fast: 0 },
    models: [
      {
        model: "opus",
        provider: "claude",
        cost: 20,
        tokens: 2_000_000,
        calls: 200,
        share: 2 / 3,
        priced: true,
      },
      {
        model: "gpt",
        provider: "codex",
        cost: 10,
        tokens: 1_000_000,
        calls: 100,
        share: 1 / 3,
        priced: true,
      },
    ],
    months: [
      { month: "2026-12", cost: 30, tokens: 3_000_000, providers: { claude: 20, codex: 10 } },
    ],
    unpriced: {},
    ranks: { claude: ["opus"], codex: ["gpt"] },
    store: { records: 1234, firstDay: "2026-12-16", dataDir: "C:\\data" },
    ...overrides,
  };
}

export function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    name: "web-shop",
    path: "C:\\code\\web-shop",
    cost: 20,
    sessions: [
      { provider: "claude", cost: 15, day: "2026-12-16" },
      { provider: "codex", cost: 5, day: "2026-12-18" },
    ],
    providers: { claude: 15, codex: 5 },
    ...overrides,
  };
}

export function makeModelUse(overrides: Partial<ModelUse> = {}): ModelUse {
  return {
    provider: "claude",
    model: "opus",
    calls: 100,
    cost: 20,
    context: 50_000,
    output: 800,
    days: { "2026-12-16": 5, "2026-12-18": 15 },
    ...overrides,
  };
}

export function makeInsights(overrides: Partial<Insights> = {}): Insights {
  return {
    total: 30,
    savings: 60,
    activeDays: 2,
    busiest: { day: "2026-12-18", cost: 25 },
    topSession: { cost: 15, project: "web-shop", provider: "Claude Code" },
    streak: { days: 2, end: "2026-12-18" },
    activity: { hours: 4.5, atOnce: 3, atOnceTs: 1_797_580_800_000, written: 120_000 },
    forecast: {
      months: [
        { month: "2026-11", cost: 40 },
        { month: "2026-12", cost: 30 },
      ],
      rest: 12,
    },
    models: [makeModelUse()],
    ranks: { claude: ["opus"], codex: ["gpt"] },
    projects: [makeProject()],
    hours: Array.from({ length: 7 }, (_, day) =>
      Array.from({ length: 24 }, (__, hour) => (day === 2 && hour === 9 ? 25 : 0)),
    ),
    calendar: {
      start: "2025-12-22",
      end: "2026-12-24",
      days: { "2026-12-16": 5, "2026-12-18": 25 },
    },
    ...overrides,
  };
}
