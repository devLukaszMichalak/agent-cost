import { createMemo } from "solid-js";

import type { Forecast } from "../../api/types.ts";
import { Section } from "../../components/Section.tsx";
import { BarList } from "./BarList.tsx";
import { forecastView } from "./forecast.ts";

export function ForecastSection(props: { forecast: Forecast; today: string }) {
  const view = createMemo(() => forecastView(props.forecast, props.today));
  return (
    <Section title={view().title} note={view().note}>
      <BarList rows={view().rows} max={view().max} />
    </Section>
  );
}
