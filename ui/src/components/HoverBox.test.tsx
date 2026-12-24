import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, beforeEach, expect, test } from "vitest";

import { HoverBox, hideHover, showHover } from "./HoverBox.tsx";

let host: HTMLElement;
let dispose = () => {};

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  dispose = render(() => <HoverBox />, host);
});

afterEach(() => {
  hideHover();
  flush();
  dispose();
  host.remove();
});

const box = () => host.querySelector<HTMLElement>("[role=tooltip]");

test("shows a title and rows until hidden", () => {
  expect(box()).toBeNull();
  showHover(
    { clientX: 10, clientY: 10 },
    { title: "<b>web</b>", rows: [{ label: "Cost", value: "$1.00", color: "red" }] },
  );
  flush();
  expect(box()?.textContent).toBe("<b>web</b>Cost$1.00");
  hideHover();
  flush();
  expect(box()).toBeNull();
});

test("opens away from the edges of the window", () => {
  const hover = { title: "Day", rows: [] };
  showHover({ clientX: 0, clientY: 0 }, hover);
  flush();
  expect(box()?.style.left).toBe("14px");
  expect(box()?.style.top).toBe("16px");
  showHover({ clientX: innerWidth, clientY: innerHeight }, hover);
  flush();
  expect(box()?.style.right).toBe("14px");
  expect(box()?.style.bottom).toBe("12px");
  expect(box()?.style.left).toBe("");
  expect(box()?.style.top).toBe("");
});
