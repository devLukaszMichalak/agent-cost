import type { Project, ProviderId } from "../../api/types.ts";
import { count, percent, usd } from "../../lib/format.ts";
import { PROVIDER_COLORS, PROVIDER_IDS, PROVIDER_NAMES } from "../../lib/providers.ts";
import type { BarRow } from "./BarList.tsx";

export const TOP_PROJECTS = 10;

/** A bar per project, split by agent. */
export function projectRow(project: Project, total: number): BarRow {
  const parts = usedProviders([project]).map((id) => ({
    label: PROVIDER_NAMES[id],
    value: project.providers[id] ?? 0,
    color: PROVIDER_COLORS[id],
  }));
  return {
    label: project.name,
    value: usd(project.cost),
    parts,
    hover: {
      title: project.path || project.name,
      rows: [
        ...parts.map(({ label, value, color }) => ({ label, value: usd(value), color })),
        { label: "Share of cost", value: percent(total > 0 ? project.cost / total : 0) },
        { label: "Sessions", value: count(project.sessions.length) },
      ],
    },
  };
}

/** The agents used in any of the projects, in the page's order. */
export function usedProviders(projects: readonly Project[]): ProviderId[] {
  return PROVIDER_IDS.filter((id) => projects.some((p) => (p.providers[id] ?? 0) > 0));
}
