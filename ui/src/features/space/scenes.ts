import type { Insights } from "../../api/types.ts";
import type { Dataset } from "./metrics.ts";
import { projectMetric, sum } from "./metrics.ts";
import { composition } from "./views/composition.ts";
import { planGalaxy } from "./views/galaxy.ts";
import { LEAST_CALLS, planMap } from "./views/map.ts";
import { planModels } from "./views/models.ts";
import { network } from "./views/network.ts";
import type { Playback } from "./views/network.ts";
import { dna, parallel } from "./views/sessions.ts";
import { terrain } from "./views/terrain.ts";
import { planWeek } from "./views/week.ts";
import { planYear } from "./views/year.ts";
import type { Plan } from "./world.ts";

export const SCENES = [
  {
    id: "year",
    label: "Year skyline",
    note: "Daily height over the past year, independent of the selected period.",
  },
  { id: "week", label: "Work week", note: "Height by weekday and local hour." },
  {
    id: "models",
    label: "Model timeline",
    note: "Top 12 models by height over time. Newest in front.",
  },
  {
    id: "map",
    label: "Model map",
    note: "Volume shows the selected total. Axes show context, output and cost per 100 calls. Minimum 20 calls.",
  },
  {
    id: "galaxy",
    label: "Project galaxy",
    note: "Volume shows usage. Each project has its sessions in orbit.",
  },
  {
    id: "thinking",
    label: "Thinking vs Writing",
    note: "Top 12 models by size. Color splits output into reasoning and written tokens.",
  },
  {
    id: "network",
    label: "Project × Model Network",
    note: "Thicker links mean more usage. Hover a project or model for its connections.",
  },
  {
    id: "mountains",
    label: "Token Mountains",
    note: "Each ridge tracks a model over time. Hover a peak for details. Top 10 models.",
  },
  {
    id: "dna",
    label: "Session DNA",
    note: "One dot per call, in order. Size shows usage. Gray marks zero or unpriced calls.",
  },
  {
    id: "parallel",
    label: "Parallel Agents",
    note: "Overlapping sessions occupy separate lanes. Bars group consecutive active five-minute blocks. Height shows usage.",
  },
  {
    id: "cache",
    label: "Cache Solar System",
    note: "Top 12 models by planet size. Ring arcs show each token type’s share, including writes in cached input.",
  },
  {
    id: "evolution",
    label: "Model Evolution",
    note: "Band thickness tracks usage over time for the top 10 models.",
  },
  {
    id: "replay",
    label: "Activity Replay",
    note: "Calls travel from projects to models. Size shows usage. Choose Calls to replay every call.",
  },
] as const;
export type SceneId = (typeof SCENES)[number]["id"];
export function needsEvents(id: SceneId) {
  return SCENES.findIndex((s) => s.id === id) >= 5;
}
export function makePlan(
  id: SceneId,
  base: Insights,
  data: Dataset,
  session: number,
  clock: Playback,
): Plan | string {
  const { metric, calls } = data;
  const empty =
    metric === "reasoning"
      ? "No reasoning tokens recorded in this period"
      : "No usage in this period";
  if (needsEvents(id) && !sum(calls, metric)) return empty;
  if (needsEvents(id)) return detailed(id, data, session, clock);
  return overview(id, base, data, empty);
}
function detailed(id: SceneId, data: Dataset, session: number, clock: Playback) {
  switch (id) {
    case "thinking":
    case "cache":
      return composition(data, id === "cache");
    case "network":
      return network(data);
    case "replay":
      return network(data, clock);
    case "mountains":
    case "evolution":
      return terrain(data, id === "evolution");
    case "parallel":
      return parallel(data);
    case "dna":
      return dna(data, session);
  }
  throw new Error("Unknown detailed view");
}
function overview(id: SceneId, base: Insights, data: Dataset, empty: string) {
  const { metric } = data;
  const d = projectMetric(base, data);
  switch (id) {
    case "year":
      return Object.keys(d.calendar.days).length ? planYear(d, metric) : empty;
    case "week":
      return d.total ? planWeek(d, metric) : empty;
    case "models":
      return d.models.length ? planModels(d, metric) : empty;
    case "map":
      return d.models.some((m) => m.calls >= LEAST_CALLS)
        ? planMap(d, metric, base)
        : d.models.length
          ? "No model has 20 calls in this period"
          : empty;
    case "galaxy":
      return d.projects.length ? planGalaxy(d, metric) : empty;
    default:
      return empty;
  }
}
