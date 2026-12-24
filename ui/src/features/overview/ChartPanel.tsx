import { Show, createMemo } from "solid-js";

import type { ModelShare, ProviderId, Summary } from "../../api/types.ts";
import { Legend } from "../../components/Legend.tsx";
import { Segmented } from "../../components/Segmented.tsx";
import { createSetting } from "../../lib/settings.ts";
import { buildChart, hasUsage } from "./chartData.ts";
import type { ChartType, Unit } from "./chartData.ts";
import { METRICS } from "./metrics.ts";
import type { Metric } from "./metrics.ts";
import { ModelChip } from "./ModelChip.tsx";
import { UsagePlot } from "./UsagePlot.tsx";

const TYPES: readonly { id: ChartType; label: string }[] = [
  { id: "bar", label: "Bars" },
  { id: "line", label: "Lines" },
];
const TITLES: Record<Unit, string> = {
  hour: "Hourly",
  day: "Daily",
  week: "Weekly",
};

interface Props {
  data: Summary;
  provider: ProviderId | null;
  model: ModelShare | null;
  onClearModel: () => void;
}

/** The chart with its title, legend, and what it measures and how. */
export function ChartPanel(props: Props) {
  const [type, setType] = createSetting("chartType", ["bar", "line"], "bar");
  const [metric, setMetric] = createSetting<Metric>("metric", ["cost", "tokens", "calls"], "cost");
  const chart = createMemo(() =>
    buildChart(props.data, metric(), props.provider, props.model, new Date()),
  );
  const legend = () =>
    chart().series.length > 1
      ? chart().series.map(({ name, color }) => ({ label: name, color }))
      : [];
  return (
    <div>
      <div class="flex items-start gap-3">
        <h2 class="min-w-0 flex-1 text-sm font-semibold">
          {TITLES[chart().unit]} {metric()}
          <Show when={props.model}>
            {(model) => (
              <ModelChip
                model={model()}
                metric={metric()}
                ranks={props.data.ranks}
                onClear={props.onClearModel}
              />
            )}
          </Show>
        </h2>
        <Segmented small label="Measure" options={METRICS} value={metric()} onChange={setMetric} />
        <Segmented small label="Chart type" options={TYPES} value={type()} onChange={setType} />
      </div>
      <Legend entries={legend()} class="mt-1.5 mb-2 min-h-[18px]" />
      <div class="relative h-[250px]">
        <Show
          when={hasUsage(chart())}
          fallback={
            <p class="text-muted absolute inset-0 grid place-items-center">
              No usage in this period
            </p>
          }
        >
          <UsagePlot chart={chart()} type={type()} />
        </Show>
      </div>
    </div>
  );
}
