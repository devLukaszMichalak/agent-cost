import { For } from "solid-js";

import type { ModelShare, Summary } from "../../api/types.ts";
import { percent, tokens, usd } from "../../lib/format.ts";
import { modelColor } from "../../lib/providers.ts";
import { Cell, HeadCell } from "./TableCells.tsx";

interface Props {
  data: Summary;
  selected: string | null;
  onSelect: (model: string | null) => void;
}

/** Cost per model with a price. Clicking a row shows only that model in the chart, or all of them again. */
export function ModelTable(props: Props) {
  return (
    <table class="w-full border-collapse">
      <thead>
        <tr>
          <HeadCell>#</HeadCell>
          <HeadCell>Model</HeadCell>
          <HeadCell right>Cost</HeadCell>
          <HeadCell right>Share</HeadCell>
          <HeadCell right>Tokens</HeadCell>
        </tr>
      </thead>
      <tbody>
        <For
          each={props.data.models.filter((model) => model.priced)}
          keyed={(row) => `${row.provider}/${row.model}`}
        >
          {(row, index) => (
            <Row
              row={row()}
              number={index() + 1}
              color={modelColor(props.data.ranks, row().model, row().provider)}
              selected={row().model === props.selected}
              onSelect={props.onSelect}
            />
          )}
        </For>
      </tbody>
    </table>
  );
}

interface RowProps {
  row: ModelShare;
  number: number;
  color: string;
  selected: boolean;
  onSelect: (model: string | null) => void;
}

function Row(props: RowProps) {
  return (
    <tr
      class={[
        "relative",
        props.selected
          ? "bg-row-selected shadow-[inset_2px_0_0_var(--color-text)]"
          : "hover:bg-row-hover",
      ]}
    >
      <Cell class="text-faint w-8">{props.number}</Cell>
      <Cell>
        <span
          class="mr-2.5 inline-block size-2 rounded-full"
          style={{ "background-color": props.color }}
        />
        {/* The button reaches over the whole row, so a click anywhere counts. */}
        <button
          type="button"
          class="cursor-pointer after:absolute after:inset-0"
          aria-pressed={props.selected ? "true" : "false"}
          title={`Show only ${props.row.model} in the chart`}
          onClick={() => props.onSelect(props.selected ? null : props.row.model)}
        >
          {props.row.model}
        </button>
        <span
          class="mt-1.5 block h-0.5 rounded-[1px]"
          style={{
            width: `${Math.max(2, props.row.share * 100)}%`,
            "background-color": props.color,
          }}
        />
      </Cell>
      <Cell right>{usd(props.row.cost)}</Cell>
      <Cell right muted>
        {percent(props.row.share)}
      </Cell>
      <Cell right muted>
        {tokens(props.row.tokens)}
      </Cell>
    </tr>
  );
}
