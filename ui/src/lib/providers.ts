// Names and colors of the agents and their models.

import type { ProviderId, Ranks } from "../api/types.ts";

/** In the order the page lists them. */
export const PROVIDER_IDS: readonly ProviderId[] = ["claude", "codex", "antigravity", "cursor"];

export const PROVIDER_NAMES: Record<ProviderId, string> = {
  claude: "Claude Code",
  codex: "Codex",
  antigravity: "Antigravity",
  cursor: "Cursor / Grok Build",
};

/** Defined in styles.css. */
export const PROVIDER_COLORS: Record<ProviderId, string> = {
  claude: "var(--color-claude)",
  codex: "var(--color-codex)",
  antigravity: "var(--color-antigravity)",
  cursor: "var(--color-cursor)",
};

// Each provider's models get their own shade of its hue. The lists are ordered so neighbours in
// a stack contrast. Past the end of a list, shades repeat.
// oxfmt-ignore
const SHADES: Record<ProviderId, readonly string[]> = {
  claude:      ["#e76624", "#fbc49c", "#9c4216", "#f5935a", "#f2b33d", "#c9531a",
                "#ffe3cc", "#d9472b", "#7a3412", "#e8a273"],
  codex:       ["#f2f2f2", "#8c8c8c", "#c9c9c9", "#5e5e5e", "#b8c4d6", "#a89f91",
                "#e3ddd2", "#6f7b8c", "#9fb3a6", "#4a4d52"],
  antigravity: ["#9887ef", "#d2cafa", "#6a55d6", "#b3a6f5", "#c99cf0", "#7f8cf0",
                "#ebe6ff", "#5546a8", "#a77be0", "#8f86b8"],
  cursor:      ["#00a888", "#86e2ce", "#00705a", "#3fc4a6", "#5fcfd6", "#2e8f7a",
                "#c2f2e6", "#0f8c9c", "#7bc49a", "#00595f"],
};

/**
 * The color of a model. The ranking does not depend on the period on screen, so a model keeps its
 * color, and the models in current use get the first, most distinct shades.
 */
export function modelColor(ranks: Ranks, model: string, provider: ProviderId): string {
  const shades = SHADES[provider];
  const rank = ranks[provider]?.indexOf(model) ?? -1;
  return shades.at(rank < 0 ? -1 : rank % shades.length) ?? PROVIDER_COLORS[provider];
}

/** A color for a canvas, which cannot read `var(--name)` itself. */
export function resolveColor(color: string): string {
  const name = /^var\((.+)\)$/.exec(color)?.[1];
  if (name === undefined) return color;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
