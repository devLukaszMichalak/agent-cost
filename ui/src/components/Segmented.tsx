import { For } from "solid-js";

interface Option<T extends string> {
  id: T;
  label: string;
}

interface Props<T extends string> {
  /** What the buttons choose, for screen readers. */
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  small?: boolean;
}

/** A row of buttons of which one is selected. */
export function Segmented<T extends string>(props: Props<T>) {
  return (
    <fieldset
      class="border-line bg-surface inline-flex flex-none rounded-lg border p-0.5"
      aria-label={props.label}
    >
      <For each={props.options}>
        {(option) => (
          <button
            type="button"
            data-value={option.id}
            aria-pressed={props.value === option.id ? "true" : "false"}
            class={[
              "text-muted hover:text-text aria-pressed:bg-pressed aria-pressed:text-text cursor-pointer rounded-md",
              props.small ? "px-2.25 py-0.5 text-xs" : "wide:px-2.75 px-2 py-1.25 text-[13px]",
            ]}
            onClick={() => props.onChange(option.id)}
          >
            {option.label}
          </button>
        )}
      </For>
    </fieldset>
  );
}
