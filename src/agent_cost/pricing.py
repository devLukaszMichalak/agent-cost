"""Prices usage with LiteLLM's public price table.

Costs are worked out when a view is opened, so a price change applies to the whole history.
"""

import json
import logging
import re
import time
import urllib.request
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any, NamedTuple

from agent_cost.paths import HOME, PRICES

log = logging.getLogger(__name__)

URL = "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json"
DAY = 24 * 60 * 60
T3_CODE_PRICES = HOME / ".t3" / "userdata" / "usage-model-rates.json"

# The table lists some models only under their maker or host.
PREFIXES = ("", "anthropic/", "openai/", "gemini/", "vertex_ai/", "xai/")

Rates = Mapping[str, Any]


class Tokens(NamedTuple):
    input: int = 0  # without cached tokens
    cache_read: int = 0
    cache_write_5m: int = 0
    cache_write_1h: int = 0
    thinking: int = 0  # hidden reasoning, billed as output
    written: int = 0  # the rest of the output

    @property
    def total(self) -> int:
        return sum(self)

    @property
    def output(self) -> int:
        return self.thinking + self.written

    @property
    def context(self) -> int:
        """Everything the model was given to read."""
        return self.total - self.output


class Cost(NamedTuple):
    """Dollars per kind of token. `savings` is what caching saved, not part of the total."""

    input: float = 0.0
    cache_read: float = 0.0
    cache_write: float = 0.0
    thinking: float = 0.0
    written: float = 0.0
    savings: float = 0.0

    @property
    def total(self) -> float:
        return self.input + self.cache_read + self.cache_write + self.thinking + self.written


class PriceTable:
    def __init__(self, models: Mapping[str, Rates]) -> None:
        self._models = models
        self._found: dict[str, Rates | None] = {}

    @classmethod
    def load(cls) -> "PriceTable":
        """The saved table. T3 Code's copy wins, as it sometimes lists newer models."""
        return cls(_read_json(PRICES) | _read_json(T3_CODE_PRICES).get("document", {}))

    def rates(self, model: str | None) -> Rates | None:
        """The prices of a model, or None if it has none."""
        if not model:
            return None
        if model not in self._found:
            self._found[model] = self._find(_names(model))
        return self._found[model]

    def cost(
        self, provider: str, model: str | None, speed: str | None, geo: str | None, tokens: Tokens
    ) -> Cost | None:
        """What the tokens cost, or None if the model has no price."""
        rates = self.rates(model)
        if rates is None:
            return None
        # Codex has its own price for fast mode; other models charge a multiple.
        fast_price = provider == "codex" and "input_cost_per_token_priority" in rates
        fast = "_priority" if speed == "fast" and fast_price else ""
        input_ = rates[f"input_cost_per_token{fast}"]
        output = _rate(rates, "output_cost_per_token", fast, 0.0)
        read = _rate(rates, "cache_read_input_token_cost", fast, input_)
        write_5m = rates.get("cache_creation_input_token_cost", rates["input_cost_per_token"])
        write_1h = rates.get("cache_creation_input_token_cost_above_1hr", write_5m)

        multipliers = rates.get("provider_specific_entry") or {}
        times = 1.0
        if speed == "fast" and not fast:
            times *= multipliers.get("fast", 1)
        if geo:
            times *= multipliers.get(geo, 1)
        return Cost(
            input=tokens.input * input_ * times,
            cache_read=tokens.cache_read * read * times,
            cache_write=(tokens.cache_write_5m * write_5m + tokens.cache_write_1h * write_1h)
            * times,
            thinking=tokens.thinking * output * times,
            written=tokens.written * output * times,
            savings=tokens.cache_read * max(0.0, input_ - read) * times,
        )

    def _find(self, names: Iterable[str]) -> Rates | None:
        for name in names:
            rates = self._models.get(self._models.get(name, {}).get("alias_of", name), {})
            if "input_cost_per_token" in rates:
                return rates
        return None


def refresh_prices() -> bool:
    """Download the price table at most once a day. Keeps the last good copy on failure."""
    try:
        if PRICES.exists() and time.time() - PRICES.stat().st_mtime < DAY:
            return False
        request = urllib.request.Request(URL, headers={"User-Agent": "agent-cost-estimator"})
        with urllib.request.urlopen(request, timeout=20) as reply:
            table = json.loads(reply.read())
        partial = PRICES.with_suffix(".tmp")
        partial.write_text(json.dumps(table), encoding="utf8")
        partial.replace(PRICES)
    except (OSError, ValueError) as error:
        log.warning("price download failed: %s", error)
        return False
    return True


def _names(model: str) -> list[str]:
    """Names to look a model up by: as written, without its date, without its effort level."""
    without_date = re.sub(r"-\d{8}$", "", model)
    without_effort = re.sub(r"-(high|medium|low|thinking)$", "", model)
    return [prefix + name for name in (model, without_date, without_effort) for prefix in PREFIXES]


def _rate(rates: Rates, name: str, suffix: str, fallback: float) -> float:
    """The price with the suffix if there is one, otherwise the normal price."""
    rate: float = rates.get(name + suffix, rates.get(name, fallback))
    return rate


def _read_json(path: Path) -> dict[str, Any]:
    try:
        content = json.loads(path.read_text(encoding="utf8"))
    except (OSError, ValueError):
        return {}
    return content if isinstance(content, dict) else {}
