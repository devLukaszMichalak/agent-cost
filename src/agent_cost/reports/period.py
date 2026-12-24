"""The time range a view covers."""

import datetime as dt
from dataclasses import dataclass


@dataclass(frozen=True)
class Period:
    """Whole calendar days, the last N*24 hours by clock hour, or today from 00:00 to 24:00."""

    now: dt.datetime
    days: int | None = None  # None covers everything
    by_hour: bool = False
    today: bool = False

    @classmethod
    def choose(
        cls, days: int | None, hourly: bool, today: bool, now: dt.datetime | None = None
    ) -> "Period":
        """A single day is always shown by hour."""
        by_hour = today or (bool(days) and (hourly or days == 1))
        return cls(now or dt.datetime.now(), days or None, by_hour, today)

    @property
    def since(self) -> int | None:
        """Start of an hourly period in epoch milliseconds."""
        if not self.by_hour:
            return None
        hours = 0 if self.today else (self.days or 0) * 24
        start = self._midnight if self.today else self.now
        return int((start.timestamp() - hours * 3600) * 1000)

    @property
    def first_day(self) -> str | None:
        """First day of a daily period."""
        if self.by_hour or not self.days:
            return None
        return (self.now.date() - dt.timedelta(days=self.days - 1)).isoformat()

    def keys(self, first_used: str | None) -> list[str]:
        """Every day or hour on the chart's axis, including those without usage."""
        if self.today:
            return [f"{self._midnight:%Y-%m-%d}T{hour:02d}" for hour in range(24)]
        if self.by_hour:  # every clock hour the period touches, so 25 for 24 hours
            hours = range((self.days or 0) * 24, -1, -1)
            return [f"{self.now - dt.timedelta(hours=h):%Y-%m-%dT%H}" for h in hours]
        today = self.now.date()
        start = dt.date.fromisoformat(self.first_day or first_used or today.isoformat())
        count = (today - start).days + 1
        return [(start + dt.timedelta(days=n)).isoformat() for n in range(count)]

    @property
    def _midnight(self) -> dt.datetime:
        return self.now.replace(hour=0, minute=0, second=0, microsecond=0)
