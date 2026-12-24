import type { Insights, ModelUse, Project, ProviderId, SpaceData } from "../../api/types.ts";
import { count, dayKey, tokens, usd } from "../../lib/format.ts";
import { modelColor } from "../../lib/providers.ts";

export const METRICS = [
  { id: "cost", label: "Cost" },
  { id: "tokens", label: "Tokens" },
  { id: "calls", label: "Calls" },
  { id: "reasoning", label: "Reasoning" },
] as const;
export type Metric = (typeof METRICS)[number]["id"];
export function unit(metric: Metric) {
  return metric === "reasoning" ? "Reasoning tokens" : metric[0]?.toUpperCase() + metric.slice(1);
}
export function amount(metric: Metric, value: number) {
  return metric === "cost" ? usd(value) : count(Math.round(value));
}
export function compact(metric: Metric, value: number) {
  return metric === "cost" ? usd(value) : tokens(Math.round(value));
}
export interface Call {
  ts: number;
  session: number;
  model: string;
  provider: ProviderId;
  project: string;
  folder: number;
  color: string;
  cost: number | null;
  tokens: number;
  reasoning: number;
  written: number;
  input: number;
  cached: number;
  calls: 1;
}
export function callsOf(data: SpaceData, ranks: Insights["ranks"]): Call[] {
  return data.events.map(([ts, session, mid, cost, input, read, write, reasoning, written]) => {
    const info = data.sessions[session],
      model = data.models[mid];
    if (!info || !model) throw new Error("Missing session or model");
    const [provider, folder] = info;
    return {
      ts,
      session,
      model,
      provider,
      folder,
      project: data.projects[folder] ?? "Unknown",
      color: modelColor(ranks, model, provider),
      cost,
      input,
      cached: read + write,
      reasoning,
      written,
      tokens: input + read + write + reasoning + written,
      calls: 1,
    };
  });
}
export function sum(calls: readonly Call[], metric: Metric) {
  return calls.reduce((n, c) => n + (c[metric] ?? 0), 0);
}
export function groupBy(calls: readonly Call[], key: (c: Call) => string | number) {
  const groups = new Map<string | number, [Call, ...Call[]]>();
  for (const c of calls) {
    const k = key(c),
      list = groups.get(k);
    if (list) list.push(c);
    else groups.set(k, [c]);
  }
  return [...groups.values()];
}
export function ranked(calls: readonly Call[], metric: Metric, key: (c: Call) => string | number) {
  return groupBy(calls, key)
    .map((list) => ({ list, first: list[0], value: sum(list, metric) }))
    .filter((g) => g.value > 0)
    .toSorted((a, b) => b.value - a.value);
}
export const modelKey = (c: Call) => c.provider + "/" + c.model;
export interface Dataset {
  calls: Call[];
  metric: Metric;
}
export function callRows(c: Call) {
  return [
    {
      label: "Cost",
      value:
        c.cost === null
          ? "Unpriced"
          : c.cost > 0 && c.cost < 0.01
            ? "$" + c.cost.toFixed(5)
            : usd(c.cost),
    },
    { label: "Context", value: count(c.input + c.cached) },
    { label: "Reasoning", value: count(c.reasoning) },
    { label: "Written", value: count(c.written) },
  ];
}

// Older layouts use the field named cost as their numeric weight. Preserve actual
// dollar rates on the map and scale galaxy units to keep the camera in range.
export function projectMetric(base: Insights, { calls, metric }: Dataset): Insights {
  if (metric === "cost") return base;
  const hours = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  const days: Record<string, number> = {};
  for (const c of calls) {
    const d = new Date(c.ts),
      key = dayKey(d),
      row = hours[(d.getDay() + 6) % 7] ?? [],
      h = d.getHours();
    row[h] = (row[h] ?? 0) + c[metric];
    if (key >= base.calendar.start && key <= base.calendar.end && c[metric])
      days[key] = (days[key] ?? 0) + c[metric];
  }
  const models = ranked(calls, metric, modelKey).map(({ list, first, value }): ModelUse => {
    const daily: Record<string, number> = {};
    let output = 0,
      context = 0;
    for (const c of list) {
      const key = dayKey(new Date(c.ts));
      daily[key] = (daily[key] ?? 0) + c[metric];
      output += c.reasoning + c.written;
      context += c.input + c.cached;
    }
    return {
      model: first.model,
      provider: first.provider,
      cost: value,
      calls: list.length,
      days: daily,
      context: context / list.length,
      output: output / list.length,
    };
  });
  const projects = ranked(calls, metric, (c) => c.folder).map(({ list, first, value }): Project => {
    const providers: Project["providers"] = {};
    const sessions = ranked(list, metric, (c) => c.session).map((g) => {
      const { provider, ts } = g.first;
      providers[provider] = (providers[provider] ?? 0) + g.value;
      return { provider, cost: g.value, day: dayKey(new Date(ts)) };
    });
    return { name: first.project, path: "", cost: value, sessions, providers };
  });
  return {
    ...base,
    calendar: { ...base.calendar, days },
    total: sum(calls, metric),
    hours,
    models,
    projects,
  };
}
