// Turns numbers and dates into text.

const DAY_MONTH: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };

export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

/** $1,234.50 */
export function usd(value: number): string {
  const digits = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return `$${value.toLocaleString("en-US", digits)}`;
}

/** $1.2k, for chart axes */
export function usdShort(value: number): string {
  if (value >= 1000) return `$${Number((value / 1000).toFixed(value >= 10_000 ? 0 : 1))}k`;
  return `$${Number(value.toFixed(value >= 10 ? 1 : 2))}`;
}

/** 1.2M */
export function tokens(value: number): string {
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(value >= 1e8 ? 0 : 1)}M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return String(value);
}

/** 1,234 */
export function count(value: number): string {
  return value.toLocaleString("en-US");
}

/** 12.3%, from a share between 0 and 1 */
export function percent(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}

/** "1 day", "2 days" */
export function plural(value: number, word: string): string {
  return `${count(value)} ${word}${value === 1 ? "" : "s"}`;
}

/** 09:00. 24 becomes 00:00. */
export function hourName(hour: number): string {
  return `${String(hour % 24).padStart(2, "0")}:00`;
}

/** A day key such as 2026-12-17 as a local date. Noon avoids daylight saving changes. */
export function parseDay(key: string): Date {
  return new Date(`${key}T12:00:00`);
}

/** A local date as a day key such as 2026-12-17. */
export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, "0")}`;
}

/** A day key as text, by default "Dec 17". */
export function formatDay(key: string, options: Intl.DateTimeFormatOptions = DAY_MONTH): string {
  return parseDay(key).toLocaleDateString("en-US", options);
}

/** "Thu, Dec 17, 2026" */
export function formatFullDay(key: string): string {
  return formatDay(key, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

/** A month key such as 2026-12 as text. */
export function formatMonth(key: string, options: Intl.DateTimeFormatOptions): string {
  return formatDay(`${key}-15`, options);
}
