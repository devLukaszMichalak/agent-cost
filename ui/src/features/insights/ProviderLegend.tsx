import type { ProviderId } from "../../api/types.ts";
import { Legend } from "../../components/Legend.tsx";
import { PROVIDER_COLORS, PROVIDER_NAMES } from "../../lib/providers.ts";

export function ProviderLegend(props: { ids: readonly ProviderId[] }) {
  return (
    <Legend
      entries={props.ids.map((id) => ({ label: PROVIDER_NAMES[id], color: PROVIDER_COLORS[id] }))}
    />
  );
}
