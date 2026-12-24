// The time ranges the page offers.

export interface Period {
  id: string;
  label: string;
  /** 0 means all time. */
  days: number;
  /** One bar per hour. A single day is always shown by hour. */
  hourly: boolean;
  /** From 00:00 to 24:00 today. */
  today: boolean;
}

function period(id: string, label: string, days: number, options: Partial<Period> = {}): Period {
  return { id, label, days, hourly: false, today: false, ...options };
}

const DEFAULT = period("90", "90 days", 90);

export const PERIODS: readonly Period[] = [
  period("today", "Today", 1, { today: true }),
  period("1", "24h", 1),
  period("7h", "7d hourly", 7, { hourly: true }),
  period("7", "7 days", 7),
  period("30", "30 days", 30),
  DEFAULT,
  period("365", "1 year", 365),
  period("0", "All", 0),
];

export const DEFAULT_PERIOD = DEFAULT.id;

export function periodById(id: string): Period {
  return PERIODS.find((p) => p.id === id) ?? DEFAULT;
}
