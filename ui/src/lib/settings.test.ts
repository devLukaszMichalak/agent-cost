import { createRoot, flush } from "solid-js";
import { afterEach, expect, test } from "vitest";

import { createSetting } from "./settings.ts";

const open = () => createRoot(() => createSetting("size", ["small", "large"], "small"));

afterEach(() => localStorage.clear());

test("remembers a choice", () => {
  const [size, setSize] = open();
  expect(size()).toBe("small");
  setSize("large");
  flush();
  expect(size()).toBe("large");
  expect(open()[0]()).toBe("large");
});

test("ignores a stored value that is no longer offered", () => {
  localStorage.setItem("size", "huge");
  expect(open()[0]()).toBe("small");
});
