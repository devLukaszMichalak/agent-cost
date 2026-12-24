import { afterEach, expect, test } from "vitest";

import { modelColor, resolveColor } from "./providers.ts";

const ranks = { claude: Array.from({ length: 12 }, (_, i) => `m${i}`) };

afterEach(() => {
  document.documentElement.removeAttribute("style");
});

test("models of a provider get different shades until the list runs out", () => {
  const colors = ranks.claude.map((model) => modelColor(ranks, model, "claude"));
  expect(new Set(colors.slice(0, 10)).size).toBe(10);
  expect(colors[10]).toBe(colors[0]);
});

test("a model without a rank gets the last shade", () => {
  expect(modelColor(ranks, "new", "claude")).toBe(modelColor(ranks, "m9", "claude"));
  expect(modelColor({}, "new", "codex")).toMatch(/^#/);
});

test("reads colors from the style sheet", () => {
  document.documentElement.style.setProperty("--color-claude", "#e76624");
  expect(resolveColor("var(--color-claude)")).toBe("#e76624");
  expect(resolveColor("#123456")).toBe("#123456");
});
