// The five views of the 3D tab.

import type { Insights } from "../../api/types.ts";
import { planGalaxy } from "./views/galaxy.ts";
import { LEAST_CALLS, planMap } from "./views/map.ts";
import { planModels } from "./views/models.ts";
import { planWeek } from "./views/week.ts";
import { planYear } from "./views/year.ts";
import type { Plan } from "./world.ts";

export type SceneId = "year" | "week" | "models" | "map" | "galaxy";

interface Scene {
  id: SceneId;
  label: string;
  note: string;
  plan: (data: Insights) => Plan;
  /** Why there is nothing to draw, or null if there is something. */
  emptyText: (data: Insights) => string | null;
}

const NO_USAGE = "No usage in this period";

export const SCENES: readonly Scene[] = [
  {
    id: "year",
    label: "Year skyline",
    note: "Every day of the past year. Taller means more expensive. The period buttons don't change this view.",
    plan: planYear,
    emptyText: (data) => (Object.keys(data.calendar.days).length > 0 ? null : NO_USAGE),
  },
  {
    id: "week",
    label: "Work week",
    note: "Cost by weekday and hour in the selected period. Taller means more expensive.",
    plan: planWeek,
    emptyText: (data) => (data.total > 0 ? null : NO_USAGE),
  },
  {
    id: "models",
    label: "Model timeline",
    note: "What each model cost over time, newest model in front.",
    plan: planModels,
    emptyText: (data) => (data.models.length > 0 ? null : NO_USAGE),
  },
  {
    id: "map",
    label: "Model map",
    note: "Each sphere is a model. Its volume shows its total cost.",
    plan: planMap,
    emptyText: (data) => {
      if (data.models.some((model) => model.calls >= LEAST_CALLS)) return null;
      return data.models.length > 0 ? `No model has ${LEAST_CALLS} calls in this period` : NO_USAGE;
    },
  },
  {
    id: "galaxy",
    label: "Project galaxy",
    note: "Each blue sphere is a project, and the spheres around it are its sessions. Volume shows cost.",
    plan: planGalaxy,
    emptyText: (data) => (data.projects.length > 0 ? null : NO_USAGE),
  },
];
