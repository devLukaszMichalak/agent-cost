import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { init, use as useParts } from "echarts/core";
import type { EChartsType } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { createEffect, onSettled } from "solid-js";

import type { ChartType, UsageChart } from "./chartData.ts";
import { chartOptions } from "./chartOptions.ts";

useParts([BarChart, LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

/** Draws the chart with ECharts. */
export function UsagePlot(props: { chart: UsageChart; type: ChartType }) {
  let host: HTMLDivElement | undefined;
  let plot: EChartsType | undefined;

  createEffect(
    () => chartOptions(props.chart, props.type),
    (options) => {
      if (host) plot ??= init(host);
      plot?.setOption(options, { notMerge: true });
    },
  );
  onSettled(() => {
    const observer = new ResizeObserver(() => plot?.resize());
    if (host) observer.observe(host);
    return () => {
      observer.disconnect();
      plot?.dispose();
    };
  });

  return (
    <div
      ref={(element) => {
        host = element;
      }}
      class="absolute inset-0"
    />
  );
}
