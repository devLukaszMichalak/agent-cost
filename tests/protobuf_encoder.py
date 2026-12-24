"""Writes the protobuf messages the tests need: (field number, value) pairs."""


def encode(*fields: tuple[int, int | str | bytes]) -> bytes:
    message = b""
    for number, value in fields:
        if isinstance(value, int):
            message += varint(number << 3) + varint(value)
        else:
            data = value.encode() if isinstance(value, str) else value
            message += varint(number << 3 | 2) + varint(len(data)) + data
    return message


def varint(value: int) -> bytes:
    """Seven bits per byte, lowest first. The top bit says that more bytes follow."""
    data = b""
    while value > 0x7F:
        data += bytes([value & 0x7F | 0x80])
        value >>= 7
    return data + bytes([value])
