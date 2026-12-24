import { For, Show, createMemo, createSignal } from "solid-js";

import { getSessions } from "../../api/client.ts";
import type { ProviderId, Ranks, SessionUse } from "../../api/types.ts";
import { hoverProps } from "../../components/HoverBox.tsx";
import { count, tokens } from "../../lib/format.ts";
import type { Period } from "../../lib/periods.ts";
import { modelColor, PROVIDER_COLORS } from "../../lib/providers.ts";
import {
  formatCost,
  formatMinutes,
  formatStart,
  nextSort,
  sessionHover,
  sortSessions,
} from "./sessions.ts";
import type { Sort, SortKey } from "./sessions.ts";
import { SortCell } from "./SortCell.tsx";
import { Cell, HeadCell } from "./TableCells.tsx";

const FIRST_ROWS = 25;
const MORE_ROWS = 100;

interface Props {
  period: Period;
  provider: ProviderId | null;
  scans: number;
  ranks: Ranks;
}

/** Every session of the period. The column heads sort it. */
export function SessionTable(props: Props) {
  const sessions = createMemo(() => load(props.period, props.provider, props.scans));
  const [sort, setSort] = createSignal<Sort>({ key: "cost", descending: true });
  const [limit, setLimit] = createSignal(FIRST_ROWS);
  const sorted = createMemo(() => sortSessions(sessions(), sort()));
  const head = (key: SortKey, label: string, title?: string) => (
    <SortCell
      label={label}
      title={title}
      right={key !== "project"}
      descending={sort().key === key ? sort().descending : null}
      onSort={() => setSort((current) => nextSort(current, key))}
    />
  );
  return (
    <>
      <table class="w-full table-fixed border-collapse">
        <colgroup>
          <col class="w-[19%]" />
          <col class="w-[23%]" />
          <col class="w-[16%]" />
        </colgroup>
        <thead>
          <tr>
            {head("project", "Project")}
            <HeadCell>Models</HeadCell>
            {head("started", "Started")}
            {head("activeMinutes", "Active", "Every five minutes in which the session made a call")}
            {head("calls", "Calls")}
            {head("tokens", "Tokens")}
            {head("cost", "Cost")}
          </tr>
        </thead>
        <tbody>
          <For each={sorted().slice(0, limit())}>
            {(session) => <Row session={session} ranks={props.ranks} />}
          </For>
        </tbody>
      </table>
      <Show when={sorted().length > limit()}>
        <button
          type="button"
          class="text-muted hover:text-text mt-2 cursor-pointer text-[12.5px] underline"
          onClick={() => setLimit((rows) => rows + MORE_ROWS)}
        >
          Show more ({count(limit())} of {count(sorted().length)})
        </button>
      </Show>
      <Show when={sorted().length === 0}>
        <p class="text-muted py-6 text-center">No sessions in this period</p>
      </Show>
    </>
  );
}

function Row(props: { session: SessionUse; ranks: Ranks }) {
  return (
    <tr class="hover:bg-row-hover" {...hoverProps(() => sessionHover(props.session))}>
      <Cell class="truncate">
        <Dot color={PROVIDER_COLORS[props.session.provider]} />
        {props.session.project}
      </Cell>
      <Cell muted class="truncate">
        <For each={props.session.models}>
          {(model) => (
            <span class="mr-3">
              <Dot color={modelColor(props.ranks, model, props.session.provider)} />
              {model}
            </span>
          )}
        </For>
      </Cell>
      <Cell right muted>
        {formatStart(props.session.started)}
      </Cell>
      <Cell right muted>
        {formatMinutes(props.session.activeMinutes)}
      </Cell>
      <Cell right muted>
        {count(props.session.calls)}
      </Cell>
      <Cell right muted>
        {tokens(props.session.tokens)}
      </Cell>
      <Cell right>{formatCost(props.session.cost)}</Cell>
    </tr>
  );
}

function Dot(props: { color: string }) {
  return (
    <span
      class="mr-2 inline-block size-2 rounded-full"
      style={{ "background-color": props.color }}
    />
  );
}

/** The number of scans is only passed so the data is read again after each one. */
function load(period: Period, provider: ProviderId | null, _scans: number): Promise<SessionUse[]> {
  return getSessions(period, provider);
}
