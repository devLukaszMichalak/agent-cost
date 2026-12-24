// Sorts and describes the rows of the session list.

import type { SessionUse } from "../../api/types.ts";
import type { Hover } from "../../components/HoverBox.tsx";
import { count, dayKey, formatFullDay, tokens, usd } from "../../lib/format.ts";
import { PROVIDER_NAMES } from "../../lib/providers.ts";

export type SortKey = "project" | "started" | "activeMinutes" | "calls" | "tokens" | "cost";

export interface Sort {
  key: SortKey;
  descending: boolean;
}

/** Sorts by another column, or turns the order around. Text starts at A, numbers at the highest. */
export function nextSort(current: Sort, key: SortKey): Sort {
  if (current.key === key) return { key, descending: !current.descending };
  return { key, descending: key !== "project" };
}

/** Sessions without a price always come last when sorting by cost. */
export function sortSessions(sessions: readonly SessionUse[], sort: Sort): SessionUse[] {
  const direction = sort.descending ? -1 : 1;
  return sessions.toSorted((a, b) => {
    const [x, y] = [a[sort.key], b[sort.key]];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    if (typeof x === "string" || typeof y === "string") {
      return direction * String(x).localeCompare(String(y));
    }
    return direction * (x - y);
  });
}

/** "45 min", "2 h 5 min" */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** "Dec 17, 14:30" */
export function formatStart(time: number): string {
  return new Date(time).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

export function formatCost(cost: number | null): string {
  return cost === null ? "—" : usd(cost);
}

export function sessionHover(session: SessionUse): Hover {
  return {
    title: session.path === "" ? session.project : session.path,
    rows: [
      { label: "Agent", value: PROVIDER_NAMES[session.provider] },
      { label: session.models.length === 1 ? "Model" : "Models", value: session.models.join(", ") },
      { label: "Started", value: formatMoment(session.started) },
      { label: "Last call", value: formatMoment(session.ended) },
      { label: "Calls", value: count(session.calls) },
      { label: "Tokens", value: tokens(session.tokens) },
      ...(session.cost === null ? [{ label: "Cost", value: "No price for its models" }] : []),
    ],
  };
}

function formatMoment(time: number): string {
  const date = new Date(time);
  const clock = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  return `${formatFullDay(dayKey(date))}, ${clock}`;
}
