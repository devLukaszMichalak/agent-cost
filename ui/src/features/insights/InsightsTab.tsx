import { createMemo } from "solid-js";

import { getInsights } from "../../api/client.ts";
import type { Insights } from "../../api/types.ts";
import type { Period } from "../../lib/periods.ts";
import { CalendarSection } from "./CalendarSection.tsx";
import { ForecastSection } from "./ForecastSection.tsx";
import { HoursSection } from "./HoursSection.tsx";
import { ModelRatesSection } from "./ModelRatesSection.tsx";
import { ProjectsSection } from "./ProjectsSection.tsx";
import { Records } from "./Records.tsx";

/** Records, a forecast, and cost by project, model, day and hour. */
export function InsightsTab(props: { period: Period; scans: number }) {
  const insights = createMemo(() => load(props.period, props.scans));
  return (
    <main class="mx-auto max-w-280 px-7 pt-6 pb-10">
      <Records insights={insights()} />
      <ForecastSection forecast={insights().forecast} today={insights().calendar.end} />
      <ProjectsSection projects={insights().projects} total={insights().total} />
      <ModelRatesSection models={insights().models} />
      <CalendarSection calendar={insights().calendar} />
      <HoursSection hours={insights().hours} total={insights().total} />
    </main>
  );
}

/** The number of scans is only passed so the data is read again after each one. */
function load(period: Period, _scans: number): Promise<Insights> {
  return getInsights(period);
}
