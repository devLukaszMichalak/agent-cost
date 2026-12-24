import pytest
from protobuf_encoder import encode, varint

from agent_cost.sources.protobuf import child, decode, integer, message, text


def test_reads_numbers_and_text() -> None:
    fields = decode(encode((1, 300), (2, "hello")))
    assert (integer(fields, 1), text(fields, 2)) == (300, "hello")


def test_keeps_every_value_of_a_repeated_field() -> None:
    assert decode(encode((1, 5), (1, 6))) == {1: [5, 6]}


def test_reads_fixed_size_numbers() -> None:
    eight_bytes = varint(1 << 3 | 1) + (7).to_bytes(8, "little")
    four_bytes = varint(2 << 3 | 5) + (8).to_bytes(4, "little")
    assert decode(eight_bytes + four_bytes) == {1: [7], 2: [8]}


def test_reads_nested_messages() -> None:
    assert integer(child(decode(encode((1, encode((2, 9))))), 1), 2) == 9


def test_missing_fields_are_empty() -> None:
    assert (integer({}, 1), text({}, 1), child({}, 1)) == (0, None, {})


@pytest.mark.parametrize(
    "broken",
    [
        b"\x00",  # field number 0 does not exist
        b"\x0a\x05ab",  # announces five bytes, has two
        b"\x0b",  # an unknown kind of value
        b"\x80",  # stops in the middle of a number
    ],
)
def test_broken_data_is_not_a_message(broken: bytes) -> None:
    with pytest.raises((ValueError, IndexError)):
        decode(broken)
    assert message(broken) == {}
