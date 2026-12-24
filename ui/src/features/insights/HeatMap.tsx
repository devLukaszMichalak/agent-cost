import { For, Show, createMemo, createSignal, onSettled } from "solid-js";

import { hideHover, showHover } from "../../components/HoverBox.tsx";
import type { Hover } from "../../components/HoverBox.tsx";

export interface HeatCell {
  column: number;
  row: number;
  color: string;
  hover: Hover;
}

export interface AxisLabel {
  /** Column or row. */
  at: number;
  text: string;
}

interface Props {
  /** What the map shows, for screen readers. */
  label: string;
  columns: number;
  cells: readonly HeatCell[];
  columnLabels: readonly AxisLabel[];
  rowLabels: readonly AxisLabel[];
  /** Height of a row. Without it the cells are square. */
  rowHeight?: number;
}

const ROWS = 7; // one per weekday
const LEFT = 34; // room for the row labels
const TOP = 18; // room for the column labels
const GAP = 2;

/** Colored cells in a grid as wide as the page allows. */
export function HeatMap(props: Props) {
  const [width, setWidth] = createSignal(0);
  let host: HTMLDivElement | undefined;
  onSettled(() => {
    const element = host;
    if (!element) return undefined;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  });

  const cell = createMemo(() => {
    const across = Math.floor((width() - LEFT) / props.columns);
    return { across, down: props.rowHeight ?? across };
  });
  const x = (column: number) => LEFT + column * cell().across;
  const y = (row: number) => TOP + row * cell().down;
  return (
    <div ref={(element) => (host = element)}>
      <Show when={cell().across > GAP}>
        <svg
          class="block"
          width={x(props.columns)}
          height={y(ROWS)}
          role="img"
          aria-label={props.label}
        >
          <g class="fill-faint text-[11px]">
            <For each={props.columnLabels}>
              {(label) => (
                <text x={x(label.at)} y={10}>
                  {label.text}
                </text>
              )}
            </For>
            <For each={props.rowLabels}>
              {(label) => (
                <text x={0} y={y(label.at) + cell().down / 2 + 3}>
                  {label.text}
                </text>
              )}
            </For>
          </g>
          <For each={props.cells}>
            {(item) => (
              <rect
                class="hover:stroke-text hover:stroke-[1.5]"
                x={x(item.column)}
                y={y(item.row)}
                width={cell().across - GAP}
                height={cell().down - GAP}
                rx={3}
                fill={item.color}
                onMouseMove={(event) => showHover(event, item.hover)}
                onMouseLeave={hideHover}
              />
            )}
          </For>
        </svg>
      </Show>
    </div>
  );
}
