"""The text of a PDF the app writes with fpdf2 (receipts, order records): each drawn cell, glyph
by glyph in drawing order. Embedded Unicode fonts are read through their ToUnicode map (their text
is glyph numbers in the page), standard fonts as Latin-1. Streams may be compressed."""

import re
import zlib

MISSING = "�"  # a drawn glyph with no Unicode value (Arabic dots and joins drawn apart)


def _objects(data: bytes) -> dict[int, tuple[bytes, bytes | None]]:
    """Object number -> (dictionary, decompressed stream or None)."""
    starts = list(re.finditer(rb"(?m)^(\d+) 0 obj\s", data))
    out: dict[int, tuple[bytes, bytes | None]] = {}
    for i, m in enumerate(starts):
        segment = data[m.end() : starts[i + 1].start() if i + 1 < len(starts) else len(data)]
        at = segment.find(b"stream")
        if at == -1:
            out[int(m.group(1))] = (segment, None)
            continue
        head = segment[:at]
        length = int(re.search(rb"/Length (\d+)", head).group(1))
        begin = at + len(b"stream") + (2 if segment[at + 6 : at + 8] == b"\r\n" else 1)
        raw = segment[begin : begin + length]
        out[int(m.group(1))] = (head, zlib.decompress(raw) if b"/FlateDecode" in head else raw)
    return out


def _unescape(s: bytes) -> bytes:
    out, i = bytearray(), 0
    named = {b"n": b"\n", b"r": b"\r", b"t": b"\t", b"b": b"\b", b"f": b"\f"}
    while i < len(s):
        if s[i : i + 1] != b"\\":
            out += s[i : i + 1]
            i += 1
            continue
        nxt = s[i + 1 : i + 2]
        octal = re.match(rb"[0-7]{1,3}", s[i + 1 :])
        if octal:
            out.append(int(octal.group(0), 8))
            i += 1 + len(octal.group(0))
        else:
            out += named.get(nxt, nxt)
            i += 2
    return bytes(out)


def read_cells(data: bytes) -> tuple[list[str], set[str]]:
    """The text of each drawn cell, glyph by glyph in drawing (visual) order, and the fonts used.
    Embedded fonts are decoded through their ToUnicode map, standard fonts as Latin-1."""
    objs = _objects(data)
    fonts: dict[str, tuple[str, dict[int, str] | None]] = {}
    contents: list[int] = []
    for head, _ in objs.values():
        if not re.search(rb"/Type /Page\b", head):
            continue
        contents.append(int(re.search(rb"/Contents (\d+) 0 R", head).group(1)))
        resources = objs[int(re.search(rb"/Resources (\d+) 0 R", head).group(1))][0]
        font_refs = re.search(rb"/Font <<(.*?)>>", resources, re.S).group(1)
        for name, num in re.findall(rb"/(\w+) (\d+) 0 R", font_refs):
            font = objs[int(num)][0]
            base = re.search(rb"/BaseFont /(?:\w+\+)?(\w+)", font).group(1).decode()
            to_unicode = re.search(rb"/ToUnicode (\d+) 0 R", font)
            cmap = None
            if to_unicode:
                cmap = {}
                cmap_stream = objs[int(to_unicode.group(1))][1]
                for block in re.findall(rb"beginbfchar(.*?)endbfchar", cmap_stream, re.S):
                    for src, dst in re.findall(rb"<([0-9A-F]+)> <([0-9A-F]+)>", block):
                        cmap[int(src, 16)] = bytes.fromhex(dst.decode()).decode("utf-16-be")
            fonts[name.decode()] = (base, cmap)
    cells: list[str] = []
    used: set[str] = set()
    # A string, a font choice, a cell (BT), or saving / restoring the state with the font (q / Q).
    token = re.compile(rb"\(((?:\\.|[^\\)])*)\)|/(\w+) [\d.]+ Tf|\bBT\b|\bq\b|\bQ\b", re.S)
    for number in contents:
        current: list[str | None] = [None]  # the font, one level per q
        for m in token.finditer(objs[number][1]):
            if m.group(0) == b"BT":
                cells.append("")
            elif m.group(0) == b"q":
                current.append(current[-1])
            elif m.group(0) == b"Q":
                current.pop()
            elif m.group(2):
                current[-1] = m.group(2).decode()
            else:
                base, cmap = fonts[current[-1]]
                raw = _unescape(m.group(1))
                if cmap is None:
                    text = raw.decode("latin-1")
                else:
                    codes = (int.from_bytes(raw[i : i + 2]) for i in range(0, len(raw), 2))
                    text = "".join(cmap.get(code, MISSING) for code in codes)
                used.add(base)
                cells[-1] += text
    return [cell for cell in cells if cell], used


def pdf_text(data: bytes) -> str:
    """Every cell's text, one per line."""
    return "\n".join(read_cells(data)[0])
