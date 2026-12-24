// What the app sends to the page. Keep in step with src/agent_cost/reports/types.py.

export type ProviderId = "claude" | "codex" | "antigravity" | "cursor";
type PerProvider<T = number> = Partial<Record<ProviderId, T>>;
/** Each provider's models, ordered by recent cost. */
export type Ranks = Partial<Record<ProviderId, string[]>>;

export interface ProviderShare {
  id: ProviderId;
  name: string;
  cost: number;
  tokens: number;
  sessions: number;
  share: number;
}

export interface Amounts {
  cost: number;
  tokens: number;
  calls: number;
}

/** One bar of the chart. The key is a day, or an hour such as 2026-12-17T14. */
export interface Bucket {
  key: string;
  providers: PerProvider<Amounts>;
  models: Record<string, Amounts>;
}

export interface ModelShare {
  model: string;
  provider: ProviderId;
  cost: number;
  tokens: number;
  calls: number;
  share: number;
  /** False if the price table does not list the model. */
  priced: boolean;
}

export interface Month {
  month: string;
  cost: number;
  tokens: number;
  providers: PerProvider;
}

/** The Overview tab. */
export interface Summary {
  total: number;
  sessions: number;
  providers: ProviderShare[];
  bucket: "hour" | "day";
  buckets: Bucket[];
  totals: {
    processed: number;
    cacheRead: number;
    cacheWrite: number;
    uncached: number;
    output: number;
    savings: number;
  };
  byType: {
    input: number;
    cacheRead: number;
    cacheWrite: number;
    /** Hidden reasoning, billed as output. */
    thinking: number;
    /** The rest of the output. */
    written: number;
  };
  bySpeed: { standard: number; fast: number };
  models: ModelShare[];
  months: Month[];
  /** Tokens of the models without a price. */
  unpriced: Record<string, number>;
  ranks: Ranks;
  store: { records: number; firstDay: string | null; dataDir: string };
}

/** A row of the session list. */
export interface SessionUse {
  id: string;
  provider: ProviderId;
  project: string;
  path: string;
  /** Epoch milliseconds, also when that was before the period. */
  started: number;
  ended: number;
  activeMinutes: number;
  calls: number;
  tokens: number;
  /** Null if none of its models has a price. */
  cost: number | null;
  /** Most expensive first. */
  models: string[];
}

export interface Activity {
  hours: number;
  atOnce: number;
  atOnceTs: number | null;
  written: number;
}

export interface Forecast {
  months: { month: string; cost: number }[];
  /** Expected cost of the rest of this month. */
  rest: number;
}

export interface ModelUse {
  provider: ProviderId;
  model: string;
  calls: number;
  cost: number;
  /** Average tokens per call. */
  context: number;
  output: number;
  /** Cost per day. */
  days: Record<string, number>;
}

export interface ProjectSession {
  provider: ProviderId;
  cost: number;
  /** The day it started. */
  day: string;
}

export interface Project {
  name: string;
  path: string;
  cost: number;
  sessions: ProjectSession[];
  providers: PerProvider;
}

export interface Calendar {
  start: string;
  end: string;
  days: Record<string, number>;
}

/** The Insights and 3D tabs. */
export interface Insights {
  total: number;
  savings: number;
  activeDays: number;
  busiest: { day: string; cost: number } | null;
  topSession: { cost: number; project: string; provider: string } | null;
  streak: { days: number; end: string } | null;
  activity: Activity;
  forecast: Forecast;
  models: ModelUse[];
  ranks: Ranks;
  projects: Project[];
  /** Cost for seven weekdays, Monday first, of 24 hours each. */
  hours: number[][];
  calendar: Calendar;
}

export interface Status {
  scanning: boolean;
  done: number;
  total: number;
  last: { files: number; records: number; at: number } | null;
  error: string | null;
}

export interface SpaceData {
  sessions: [provider: ProviderId, project: number][];
  projects: string[];
  models: string[];
  events: [
    ts: number,
    session: number,
    model: number,
    cost: number | null,
    input: number,
    read: number,
    write: number,
    thinking: number,
    written: number,
  ][];
}
