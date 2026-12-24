// Calls into the Python app (src/agent_cost/api.py). pywebview provides them on `window`.

import type { Period } from "../lib/periods.ts";
import type { Insights, ProviderId, SessionUse, SpaceData, Status, Summary } from "./types.ts";

interface PythonApi {
  get_summary: (
    days: number,
    provider: ProviderId | null,
    hourly: boolean,
    today: boolean,
  ) => Promise<Summary>;
  get_sessions: (
    days: number,
    provider: ProviderId | null,
    hourly: boolean,
    today: boolean,
  ) => Promise<SessionUse[]>;
  get_insights: (days: number, hourly: boolean, today: boolean) => Promise<Insights>;
  get_space: (days: number, hourly: boolean, today: boolean) => Promise<SpaceData>;
  get_status: () => Promise<Status>;
  rescan: () => Promise<void>;
  mark: (message: string) => Promise<void>;
}

declare global {
  interface Window {
    pywebview?: { api?: Partial<PythonApi> };
    onScanProgress?: () => void;
    onScanDone?: () => void;
  }
}

function isReady(api: Partial<PythonApi> | undefined): api is PythonApi {
  return api?.get_summary !== undefined;
}

/** The app's functions. pywebview can add them after the page has started. */
async function python(): Promise<PythonApi> {
  const now = window.pywebview?.api;
  if (isReady(now)) return now;
  await new Promise((resolve) => {
    window.addEventListener("pywebviewready", resolve, { once: true });
  });
  return python();
}

export async function getSummary(period: Period, provider: ProviderId | null): Promise<Summary> {
  return (await python()).get_summary(period.days, provider, period.hourly, period.today);
}

export async function getSessions(
  period: Period,
  provider: ProviderId | null,
): Promise<SessionUse[]> {
  return (await python()).get_sessions(period.days, provider, period.hourly, period.today);
}

export async function getInsights(period: Period): Promise<Insights> {
  return (await python()).get_insights(period.days, period.hourly, period.today);
}

export async function getStatus(): Promise<Status> {
  return (await python()).get_status();
}

/** Starts reading new logs. The listeners below hear about its progress. */
export async function rescan(): Promise<void> {
  await (await python()).rescan();
}

/** Writes a line to the app's log. */
export async function log(message: string): Promise<void> {
  await (await python()).mark(message);
}

export function listenToScans(onProgress: () => void, onDone: () => void): () => void {
  window.onScanProgress = onProgress;
  window.onScanDone = onDone;
  return () => {
    delete window.onScanProgress;
    delete window.onScanDone;
  };
}

export async function getSpace(period: Period): Promise<SpaceData> {
  return (await python()).get_space(period.days, period.hourly, period.today);
}
