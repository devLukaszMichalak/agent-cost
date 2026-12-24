import type { Activity, Insights } from "../../api/types.ts";
import { count, formatDay, plural, tokens, usd } from "../../lib/format.ts";

export interface RecordTile {
  label: string;
  value: string;
  detail: string;
}

const WORDS_PER_TOKEN = 0.75;
const WORDS_PER_NOVEL = 90_000;
const NOTHING = ["—", ""] as const;

type ValueAndDetail = readonly [value: string, detail: string];

export function recordTiles(insights: Insights): RecordTile[] {
  const { activity, busiest, topSession, streak, activeDays, total, savings } = insights;
  const tiles: [label: string, ValueAndDetail][] = [
    [
      "Busiest day",
      busiest
        ? [
            usd(busiest.cost),
            formatDay(busiest.day, { weekday: "short", month: "short", day: "numeric" }),
          ]
        : NOTHING,
    ],
    [
      "Most expensive session",
      topSession
        ? [usd(topSession.cost), `${topSession.project} · ${topSession.provider}`]
        : NOTHING,
    ],
    [
      "Longest streak",
      streak ? [plural(streak.days, "day"), `until ${formatDay(streak.end)}`] : NOTHING,
    ],
    [
      "Average active day",
      activeDays > 0 ? [usd(total / activeDays), plural(activeDays, "active day")] : NOTHING,
    ],
    [
      "Saved by caching",
      total > 0 ? [usd(savings), `${(savings / total).toFixed(1)}× the total cost`] : NOTHING,
    ],
    ["Agents at once", agentsAtOnce(activity)],
    ["Agent hours", agentHours(activity.hours)],
    ["Words written", wordsWritten(activity.written)],
  ];
  return tiles.map(([label, [value, detail]]) => ({ label, value, detail }));
}

function agentsAtOnce({ atOnce, atOnceTs }: Activity): ValueAndDetail {
  if (atOnce === 0 || atOnceTs === null) return NOTHING;
  const when = new Date(atOnceTs).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return [plural(atOnce, "session"), when];
}

function agentHours(hours: number): ValueAndDetail {
  if (hours === 0) return NOTHING;
  const value = hours < 10 ? hours.toFixed(1) : count(Math.round(hours));
  return [value, "sessions side by side add up"];
}

function wordsWritten(outputTokens: number): ValueAndDetail {
  const words = Math.round(outputTokens * WORDS_PER_TOKEN);
  if (words === 0) return NOTHING;
  const novels = words / WORDS_PER_NOVEL;
  const comparison = novels >= 1 ? `about ${plural(Math.round(novels), "novel")}, ` : "";
  return [tokens(words), `${comparison}code included`];
}
