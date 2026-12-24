import { For, Show, createSignal } from "solid-js";

import { Swatch } from "./Legend.tsx";

export interface HoverRow {
  label: string;
  value: string;
  color?: string;
}

export interface Hover {
  title: string;
  rows: readonly HoverRow[];
}

interface Position {
  clientX: number;
  clientY: number;
}

// There is one mouse, so the whole page shares one box.
const [current, setCurrent] = createSignal<(Hover & Position) | null>(null);

/** Shows details next to the mouse. */
export function showHover(at: Position, hover: Hover): void {
  setCurrent({ ...hover, clientX: at.clientX, clientY: at.clientY });
}

export function hideHover(): void {
  setCurrent(null);
}

/** Props that show details while the mouse is over an element. */
export function hoverProps(hover: () => Hover) {
  return {
    onMouseMove: (event: MouseEvent) => showHover(event, hover()),
    onMouseLeave: hideHover,
  };
}

const WIDTH = 320;

export function HoverBox() {
  return (
    <Show when={current()}>
      {(hover) => (
        <div
          role="tooltip"
          class="border-raised-line bg-raised pointer-events-none fixed z-10 min-w-32 rounded-lg border px-2.5 py-2 text-[12.5px] shadow-lg shadow-black/50"
          style={{ ...place(hover()), "max-width": `${WIDTH}px` }}
        >
          <div class="mb-1 font-semibold wrap-anywhere">{hover().title}</div>
          <For each={hover().rows}>
            {(row) => (
              <div class="flex justify-between gap-3.5">
                <span class="text-muted">
                  <Show when={row.color}>{(color) => <Swatch color={color()} />}</Show>
                  {row.label}
                </span>
                <span class="tabular-nums">{row.value}</span>
              </div>
            )}
          </For>
        </div>
      )}
    </Show>
  );
}

/** Opens towards the middle of the window, so the box never leaves the screen. */
function place(at: Position) {
  return {
    ...(at.clientX + WIDTH > innerWidth
      ? { right: `${innerWidth - at.clientX + 14}px` }
      : { left: `${at.clientX + 14}px` }),
    ...(at.clientY > innerHeight / 2
      ? { bottom: `${innerHeight - at.clientY + 12}px` }
      : { top: `${at.clientY + 16}px` }),
  };
}
