import { For, Show } from "solid-js";

import type { ProviderId, ProviderShare } from "../../api/types.ts";
import { percent, plural, tokens, usd } from "../../lib/format.ts";
import { PROVIDER_COLORS } from "../../lib/providers.ts";

interface Props {
  providers: readonly ProviderShare[];
  selected: ProviderId | null;
  onSelect: (provider: ProviderId | null) => void;
}

/** Cost per provider. Clicking one narrows the tab down to it, clicking it again undoes that. */
export function ProviderList(props: Props) {
  return (
    <div class="mt-4.5">
      <For each={props.providers} keyed={(provider) => provider.id}>
        {(provider) => (
          <button
            type="button"
            data-provider={provider().id}
            aria-pressed={props.selected === provider().id ? "true" : "false"}
            title={`Click to show only ${provider().name}`}
            class={[
              "hover:bg-surface -mx-2 grid w-[calc(100%+--spacing(4))] cursor-pointer grid-cols-[10px_1fr_auto] items-baseline gap-x-2.5 rounded-lg p-2 py-2.5 text-left",
              { "opacity-40": props.selected !== null && props.selected !== provider().id },
            ]}
            onClick={() => props.onSelect(props.selected === provider().id ? null : provider().id)}
          >
            <span
              class="size-2 self-center rounded-full"
              style={{ "background-color": PROVIDER_COLORS[provider().id] }}
            />
            <span class="font-semibold">
              {provider().name}
              <small class="text-muted ml-1.5 text-[11.7px] font-normal">
                {plural(provider().sessions, "session")}
              </small>
            </span>
            <span class="font-semibold tabular-nums">{usd(provider().cost)}</span>
            <span class="text-muted col-span-2 col-start-2 text-[12.5px] tabular-nums">
              {percent(provider().share)} of cost · {tokens(provider().tokens)} tokens
            </span>
          </button>
        )}
      </For>
      <Show when={props.selected}>
        <button
          type="button"
          class="text-muted mt-1.5 cursor-pointer text-xs underline"
          onClick={() => props.onSelect(null)}
        >
          Show all providers
        </button>
      </Show>
    </div>
  );
}
