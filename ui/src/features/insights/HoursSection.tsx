import { createMemo } from "solid-js";

import { Legend } from "../../components/Legend.tsx";
import { Section } from "../../components/Section.tsx";
import { heatLegend, heatLimits } from "../../lib/heat.ts";
import { HeatMap } from "./HeatMap.tsx";
import { HOUR_COLUMNS, HOUR_ROWS, hourCells, HOURS, hoursNote } from "./hours.ts";

export function HoursSection(props: { hours: number[][]; total: number }) {
  const limits = createMemo(() => heatLimits(props.hours.flat()));
  return (
    <Section title="When you work" note={hoursNote(props.hours)}>
      <HeatMap
        label="Cost by weekday and hour"
        columns={HOURS}
        rowHeight={24}
        cells={hourCells(props.hours, props.total, limits())}
        columnLabels={HOUR_COLUMNS}
        rowLabels={HOUR_ROWS}
      />
      <Legend entries={heatLegend(limits())} />
    </Section>
  );
}
