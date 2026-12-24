import { createSignal } from "solid-js";

import type { ProviderId } from "../../api/types.ts";

/** What the Overview is narrowed down to, and which breakdown it shows. */
export function createSelection() {
  const [provider, setProvider] = createSignal<ProviderId | null>(null);
  const [model, setModel] = createSignal<string | null>(null);
  const [breakdown, setBreakdown] = createSignal<"model" | "month" | "session">("model");
  return { provider, setProvider, model, setModel, breakdown, setBreakdown };
}

export type Selection = ReturnType<typeof createSelection>;
