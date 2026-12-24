// Choices the page remembers between launches.

import { createSignal } from "solid-js";
import type { Accessor } from "solid-js";

/** A signal kept in localStorage. Unknown stored values are ignored. */
export function createSetting<const T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): [Accessor<T>, (value: T) => void] {
  const stored = localStorage.getItem(key);
  const initial = allowed.find((v) => v === stored) ?? fallback;
  const [value, setValue] = createSignal<T>(() => initial);
  return [
    value,
    (next) => {
      localStorage.setItem(key, next);
      setValue(() => next);
    },
  ];
}
