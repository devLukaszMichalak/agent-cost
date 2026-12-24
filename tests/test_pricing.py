from typing import Any

import pytest

from agent_cost.pricing import Cost, PriceTable, Tokens

BASE = {"input_cost_per_token": 2.0, "output_cost_per_token": 10.0}


def cost(
    tokens: Tokens, rates: dict[str, Any], provider: str = "claude", speed: str = "standard"
) -> Cost:
    result = PriceTable({"model": BASE | rates}).cost(provider, "model", speed, None, tokens)
    assert result is not None
    return result


@pytest.mark.parametrize(
    ("listed", "asked"),
    [
        ("opus", "opus"),
        ("opus", "opus-20261224"),
        ("gemini-4", "gemini-4-high"),
        ("xai/grok", "grok"),
        ("openai/gpt", "gpt-20261224"),
    ],
)
def test_finds_a_model_under_its_other_names(listed: str, asked: str) -> None:
    assert PriceTable({listed: BASE}).rates(asked) == BASE


def test_follows_an_alias() -> None:
    table = PriceTable({"gemini-4-helium": {"alias_of": "gemini-helium"}, "gemini-helium": BASE})
    assert table.rates("gemini-4-helium") == BASE


@pytest.mark.parametrize("model", ["unknown", None, "listed without a price"])
def test_a_model_without_a_price_has_no_cost(model: str | None) -> None:
    table = PriceTable({"listed without a price": {"max_tokens": 1}})
    assert table.cost("claude", model, "standard", None, Tokens(input=1)) is None


def test_each_kind_of_token_has_its_own_price() -> None:
    rates = {
        "cache_read_input_token_cost": 0.5,
        "cache_creation_input_token_cost": 3.0,
        "cache_creation_input_token_cost_above_1hr": 4.0,
    }
    tokens = Tokens(
        input=1, cache_read=1, cache_write_5m=1, cache_write_1h=1, thinking=1, written=2
    )
    result = cost(tokens, rates)
    assert (result.input, result.cache_read, result.cache_write) == (2, 0.5, 7)
    assert (result.thinking, result.written) == (10, 20)
    assert result.total == 39.5


def test_caching_saves_the_difference_to_the_input_price() -> None:
    result = cost(Tokens(cache_read=10), {"cache_read_input_token_cost": 0.5})
    assert (result.total, result.savings) == (5, 15)


def test_cached_tokens_cost_the_input_price_if_none_is_listed() -> None:
    result = cost(Tokens(cache_read=1, cache_write_5m=1, cache_write_1h=1), {})
    assert (result.cache_read, result.cache_write, result.savings) == (2, 4, 0)


def test_codex_has_its_own_price_for_fast_mode() -> None:
    rates = {
        "input_cost_per_token_priority": 5.0,
        "output_cost_per_token_priority": 20.0,
        "cache_read_input_token_cost": 0.5,
        "cache_read_input_token_cost_priority": 1.0,
    }
    tokens = Tokens(input=1, cache_read=1, written=1)
    assert cost(tokens, rates, "codex", "fast").total == 5 + 1 + 20
    assert cost(tokens, rates, "codex", "standard").total == 2 + 0.5 + 10


def test_a_fast_price_is_not_multiplied_again() -> None:
    rates = {"input_cost_per_token_priority": 5.0, "provider_specific_entry": {"fast": 6}}
    assert cost(Tokens(input=1), rates, "codex", "fast").total == 5


def test_other_models_multiply_the_price_in_fast_mode() -> None:
    rates = {"provider_specific_entry": {"fast": 6}}
    assert cost(Tokens(input=1), rates, "claude", "fast").total == 12


def test_a_region_can_cost_more() -> None:
    table = PriceTable({"model": BASE | {"provider_specific_entry": {"us": 1.1}}})
    in_us = table.cost("claude", "model", "standard", "us", Tokens(input=1))
    elsewhere = table.cost("claude", "model", "standard", "eu", Tokens(input=1))
    assert in_us and elsewhere
    assert in_us.total == pytest.approx(2.2)
    assert elsewhere.total == 2
