import { For } from "solid-js";

import type { Summary } from "../../api/types.ts";
import { formatMonth, tokens, usd } from "../../lib/format.ts";
import { PROVIDER_NAMES } from "../../lib/providers.ts";
import { Cell, HeadCell } from "./TableCells.tsx";

/** Cost per month and provider, newest month first. */
export function MonthTable(props: { data: Summary }) {
  const providers = () => props.data.providers.filter((p) => p.tokens > 0).map((p) => p.id);
  return (
    <table class="w-full border-collapse">
      <thead>
        <tr>
          <HeadCell>Month</HeadCell>
          <For each={providers()}>
            {(provider) => <HeadCell right>{PROVIDER_NAMES[provider]}</HeadCell>}
          </For>
          <HeadCell right>Total</HeadCell>
          <HeadCell right>Tokens</HeadCell>
        </tr>
      </thead>
      <tbody>
        <For each={props.data.months}>
          {(month) => (
            <tr>
              <Cell>{formatMonth(month.month, { month: "long", year: "numeric" })}</Cell>
              <For each={providers()}>
                {(provider) => (
                  <Cell right muted>
                    {usd(month.providers[provider] ?? 0)}
                  </Cell>
                )}
              </For>
              <Cell right>{usd(month.cost)}</Cell>
              <Cell right muted>
                {tokens(month.tokens)}
              </Cell>
            </tr>
          )}
        </For>
      </tbody>
    </table>
  );
}
