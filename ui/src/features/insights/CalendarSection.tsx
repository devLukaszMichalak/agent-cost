import { createMemo } from "solid-js";

import type { Calendar } from "../../api/types.ts";
import { Legend } from "../../components/Legend.tsx";
import { Section } from "../../components/Section.tsx";
import { heatLegend, heatLimits } from "../../lib/heat.ts";
import { CALENDAR_ROWS, calendarCells, monthLabels, WEEKS } from "./calendar.ts";
import { HeatMap } from "./HeatMap.tsx";

export function CalendarSection(props: { calendar: Calendar }) {
  const limits = createMemo(() => heatLimits(Object.values(props.calendar.days)));
  return (
    <Section
      title="Activity calendar"
      note="Cost per day over the past year, whichever period is selected."
    >
      <HeatMap
        label="Cost per day over the past year"
        columns={WEEKS}
        cells={calendarCells(props.calendar, limits())}
        columnLabels={monthLabels(props.calendar)}
        rowLabels={CALENDAR_ROWS}
      />
      <Legend entries={heatLegend(limits())} />
    </Section>
  );
}
