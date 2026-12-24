import { render } from "@solidjs/web";
import { createSignal, flush } from "solid-js";
import { expect, test } from "vitest";

import { Segmented } from "./Segmented.tsx";

const OPTIONS = [
  { id: "bar", label: "Bars" },
  { id: "line", label: "Lines" },
] as const;

test("marks the chosen button", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const [chart, setChart] = createSignal<"bar" | "line">("bar");
  const dispose = render(
    () => <Segmented label="Chart type" options={OPTIONS} value={chart()} onChange={setChart} />,
    host,
  );
  const pressed = () =>
    [...host.querySelectorAll("button")].map((b) => b.getAttribute("aria-pressed"));
  expect(host.querySelector("fieldset")?.getAttribute("aria-label")).toBe("Chart type");
  expect(pressed()).toEqual(["true", "false"]);
  host.querySelector<HTMLButtonElement>("[data-value=line]")?.click();
  flush();
  expect(chart()).toBe("line");
  expect(pressed()).toEqual(["false", "true"]);
  dispose();
  host.remove();
});
