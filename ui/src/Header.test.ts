import { expect, test } from "vitest";

import type { Status } from "./api/types.ts";
import { statusText } from "./Header.tsx";

const idle: Status = { scanning: false, done: 0, total: 0, last: null, error: null };

test.each<[string, Status | null]>([
  ["Starting…", null],
  ["Checking for new logs…", { ...idle, scanning: true }],
  ["Scanning logs… 25/842 files", { ...idle, scanning: true, done: 25, total: 842 }],
  ["Scan failed: disk full", { ...idle, error: "disk full" }],
  ["", idle],
])("says %j", (text, status) => {
  expect(statusText(status)).toBe(text);
});

test("says what the last scan found", () => {
  expect(statusText({ ...idle, last: { files: 0, records: 0, at: 0 } })).toMatch(
    /^Up to date · checked /,
  );
  expect(statusText({ ...idle, last: { files: 3, records: 1200, at: 0 } })).toMatch(
    /^Updated .+ · read 3 changed log files, 1,200 new model calls$/,
  );
});
