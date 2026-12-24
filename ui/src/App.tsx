import {
  createEffect,
  Errored,
  Loading,
  Match,
  Switch,
  createSignal,
  latest,
  lazy,
  onSettled,
} from "solid-js";
import type { ParentProps } from "solid-js";

import { getStatus, listenToScans, log } from "./api/client.ts";
import type { Status } from "./api/types.ts";
import { HoverBox, hideHover } from "./components/HoverBox.tsx";
import { InsightsTab } from "./features/insights/InsightsTab.tsx";
import { OverviewTab } from "./features/overview/OverviewTab.tsx";
import { createSelection } from "./features/overview/selection.ts";
import { Header, TABS } from "./Header.tsx";
import type { TabId } from "./Header.tsx";
import { DEFAULT_PERIOD, PERIODS, periodById } from "./lib/periods.ts";
import { createSetting } from "./lib/settings.ts";

// three.js is large, so it is loaded when the tab is first opened.
const SpaceTab = lazy(async () => {
  const { SpaceTab: component } = await import("./features/space/SpaceTab.tsx");
  return { default: component };
});

const TAB_IDS = TABS.map((tab) => tab.id);
const PERIOD_IDS = PERIODS.map((period) => period.id);

export function App() {
  const [tab, setTab] = createSetting("view", TAB_IDS, "overview");
  const [periodId, setPeriodId] = createSetting("days", PERIOD_IDS, DEFAULT_PERIOD);
  const [status, setStatus] = createSignal<Status | null>(null);
  const [scans, setScans] = createSignal(0); // the tabs read their data again when this changes
  const selection = createSelection(); // kept here so it survives switching tabs

  onSettled(() => {
    const updateStatus = () => void getStatus().then(setStatus);
    updateStatus();
    return listenToScans(updateStatus, () => {
      updateStatus();
      setScans((n) => n + 1);
    });
  });

  const openTab = (next: TabId) => {
    hideHover();
    setTab(next);
    scrollTo(0, 0);
  };

  const period = () => periodById(periodId());
  return (
    <>
      <Header
        status={status()}
        tab={latest(tab)}
        onTab={openTab}
        periodId={latest(periodId)}
        onPeriod={setPeriodId}
      />
      <Errored fallback={(error) => <Failure error={String(error())} />}>
        <Loading fallback={<Message>Loading…</Message>}>
          <Switch>
            <Match when={tab() === "overview"}>
              <OverviewTab period={period()} scans={scans()} selection={selection} />
            </Match>
            <Match when={tab() === "insights"}>
              <InsightsTab period={period()} scans={scans()} />
            </Match>
            <Match when={tab() === "3d"}>
              <SpaceTab period={period()} scans={scans()} />
            </Match>
          </Switch>
        </Loading>
      </Errored>
      <HoverBox />
    </>
  );
}

function Message(props: ParentProps) {
  return <p class="text-muted py-20 text-center">{props.children}</p>;
}

function Failure(props: { error: string }) {
  createEffect(
    () => props.error,
    (error) => void log(error),
  );
  return <Message>Something went wrong: {props.error}</Message>;
}
