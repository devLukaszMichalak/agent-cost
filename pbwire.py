"""Minimal protobuf wire-format decoder (no schema): bytes -> {field: [values]}."""


def _varint(b, i):
    shift = val = 0
    while True:
        c = b[i]; i += 1
        val |= (c & 0x7F) << shift
        if c < 0x80:
            return val, i
        shift += 7


def decode(b):
    """Return dict field_number -> list of values (int, bytes). Raises on malformed input."""
    out, i, n = {}, 0, len(b)
    while i < n:
        key, i = _varint(b, i)
        f, wt = key >> 3, key & 7
        if f == 0:
            raise ValueError("field 0")
        if wt == 0:
            v, i = _varint(b, i)
        elif wt == 1:
            v = int.from_bytes(b[i:i + 8], "little"); i += 8
        elif wt == 2:
            ln, i = _varint(b, i)
            v = bytes(b[i:i + ln]); i += ln
            if i > n:
                raise ValueError("overrun")
        elif wt == 5:
            v = int.from_bytes(b[i:i + 4], "little"); i += 4
        else:
            raise ValueError(f"wire type {wt}")
        out.setdefault(f, []).append(v)
    return out


def try_msg(v):
    if not isinstance(v, (bytes, bytearray)) or not v:
        return None
    try:
        return decode(v)
    except Exception:
        return None


def dump(b, depth=0, max_depth=6, path=""):
    """Debug: recursively print a message."""
    m = try_msg(b)
    if m is None:
        return
    for f, vals in m.items():
        for v in vals:
            p = f"{path}.{f}"
            if isinstance(v, int):
                print("  " * depth + f"{p} = {v}")
            else:
                sub = try_msg(v) if depth < max_depth else None
                txt = None
                try:
                    txt = v.decode("utf8")
                except UnicodeDecodeError:
                    pass
                if txt is not None and (sub is None or (txt.isprintable() and len(txt) < 200)):
                    print("  " * depth + f"{p} = {txt[:120]!r}")
                elif sub is not None:
                    print("  " * depth + f"{p} {{")
                    dump(v, depth + 1, max_depth, p)
                else:
                    print("  " * depth + f"{p} = <{len(v)} bytes>")
