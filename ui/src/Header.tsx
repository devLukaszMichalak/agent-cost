import { rescan } from "./api/client.ts";
import type { Status } from "./api/types.ts";
import { Segmented } from "./components/Segmented.tsx";
import { count } from "./lib/format.ts";
import { PERIODS } from "./lib/periods.ts";

export type TabId = "overview" | "insights" | "3d";

export const TABS: readonly { id: TabId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "insights", label: "Insights" },
  { id: "3d", label: "3D" },
];

interface Props {
  status: Status | null;
  tab: TabId;
  onTab: (tab: TabId) => void;
  periodId: string;
  onPeriod: (id: string) => void;
}

export function Header(props: Props) {
  return (
    <header class="border-line bg-bg wide:gap-4 wide:px-7 sticky top-0 z-5 flex items-center gap-3 border-b px-5 py-3.5">
      <h1 class="flex-none text-[15px] font-semibold">Agent Cost</h1>
      <Segmented label="View" options={TABS} value={props.tab} onChange={props.onTab} />
      <output class="text-muted block min-w-0 flex-1 truncate text-[12.5px]">
        {statusText(props.status)}
      </output>
      <Segmented
        label="Period"
        options={PERIODS}
        value={props.periodId}
        onChange={props.onPeriod}
      />
      <button
        type="button"
        class="border-line bg-surface flex-none cursor-pointer rounded-lg border px-3 py-1.5 text-[13px] disabled:cursor-default disabled:opacity-50"
        disabled={props.status?.scanning ?? false}
        onClick={() => void rescan()}
      >
        Rescan
      </button>
    </header>
  );
}

export function statusText(status: Status | null): string {
  if (!status) return "Starting…";
  if (status.scanning) {
    return status.total > 0
      ? `Scanning logs… ${status.done}/${status.total} files`
      : "Checking for new logs…";
  }
  if (status.error !== null) return `Scan failed: ${status.error}`;
  if (!status.last) return "";
  const { at, files, records } = status.last;
  const time = new Date(at * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return files > 0
    ? `Updated ${time} · read ${files} changed log files, ${count(records)} new model calls`
    : `Up to date · checked ${time}`;
}
