import { Show, createMemo } from "solid-js";

import type { ModelUse } from "../../api/types.ts";
import { Section } from "../../components/Section.tsx";
import { PROVIDER_IDS } from "../../lib/providers.ts";
import { BarList } from "./BarList.tsx";
import { modelRate, modelRow, topModels } from "./modelRates.ts";
import { ProviderLegend } from "./ProviderLegend.tsx";

export function ModelRatesSection(props: { models: readonly ModelUse[] }) {
  const top = createMemo(() => topModels(props.models));
  const max = () => {
    const first = top()[0];
    return first ? modelRate(first) : 1;
  };
  return (
    <Section
      title="Cost per 100 calls"
      note="Your most used models. Calls with more context cost more, so this also reflects how you use each model."
    >
      <Show
        when={top().length > 0}
        fallback={<p class="text-muted text-[12.5px]">No model has 20 calls in this period</p>}
      >
        <BarList rows={top().map(modelRow)} max={max()} />
        <ProviderLegend
          ids={PROVIDER_IDS.filter((id) => top().some((model) => model.provider === id))}
        />
      </Show>
    </Section>
  );
}
