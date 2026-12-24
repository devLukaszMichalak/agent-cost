"""Minimal protobuf decoder that needs no schema: bytes -> {field number: [values]}."""

Value = int | bytes
Message = dict[int, list[Value]]


def decode(data: bytes) -> Message:
    """Raises ValueError or IndexError when `data` is not a protobuf message."""
    fields: Message = {}
    at, end = 0, len(data)
    while at < end:
        key, at = _varint(data, at)
        number, wire_type = key >> 3, key & 7
        if number == 0:
            raise ValueError("field 0")
        value: Value
        if wire_type == 0:
            value, at = _varint(data, at)
        elif wire_type == 2:
            length, at = _varint(data, at)
            value = data[at : at + length]
            at += length
            if at > end:
                raise ValueError("value runs past the end")
        elif wire_type in (1, 5):
            size = 8 if wire_type == 1 else 4
            value = int.from_bytes(data[at : at + size], "little")
            at += size
        else:
            raise ValueError(f"wire type {wire_type}")
        fields.setdefault(number, []).append(value)
    return fields


def message(value: Value) -> Message:
    """The message in `value`, or an empty one if there is none."""
    if not isinstance(value, bytes):
        return {}
    try:
        return decode(value)
    except (ValueError, IndexError):
        return {}


def child(parent: Message, number: int) -> Message:
    """The first message stored under a field."""
    values = parent.get(number)
    return message(values[0]) if values else {}


def integer(parent: Message, number: int) -> int:
    value = parent.get(number, [0])[0]
    return value if isinstance(value, int) else 0


def text(parent: Message, number: int) -> str | None:
    value = parent.get(number, [0])[0]
    return value.decode("utf8", "replace") if isinstance(value, bytes) else None


def _varint(data: bytes, at: int) -> tuple[int, int]:
    shift = value = 0
    while True:
        byte = data[at]
        at += 1
        value |= (byte & 0x7F) << shift
        if byte < 0x80:
            return value, at
        shift += 7
