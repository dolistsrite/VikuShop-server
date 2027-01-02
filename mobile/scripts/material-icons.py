"""Writes src/icons/icons.ts: the app's Material icons as SVG paths, read from
the Flutter SDK's icon font (Apache-2.0), so that nothing is loaded at runtime.

Usage, from mobile/:
    python3 -I scripts/material-icons.py <flutter sdk directory>
"""
import re
import struct
import sys
from pathlib import Path

# The names of Flutter's Icons.
ICONS = """add delete_outline arrow_back arrow_drop_down check chevron_right close content_copy date_range_outlined
event_available_outlined event_busy_outlined expand_more flag_outlined format_list_bulleted
label_outline logout more_horiz more_vert notes open_in_browser person_add_outlined person_outline
repeat search search_off star star_outline tune unfold_more""".split()

sdk = Path(sys.argv[1])
font = (sdk / "bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf").read_bytes()
dart = (sdk / "packages/flutter/lib/src/material/icons.dart").read_text(encoding="utf-8")


def u16(at):
    return struct.unpack_from(">H", font, at)[0]


def u32(at):
    return struct.unpack_from(">I", font, at)[0]


tables = {font[12 + 16 * i:16 + 16 * i].decode(): u32(20 + 16 * i) for i in range(u16(4))}
units = u16(tables["head"] + 18)
ascender = struct.unpack_from(">h", font, tables["hhea"] + 4)[0]


def glyph_of(code):
    cmap = tables["cmap"]
    for i in range(u16(cmap + 2)):
        table = cmap + u32(cmap + 8 + 8 * i)
        if u16(table) == 12:
            for g in range(u32(table + 12)):
                start, end, glyph = struct.unpack_from(">III", font, table + 16 + 12 * g)
                if start <= code <= end:
                    return glyph + code - start
    raise KeyError(hex(code))


def index(at):
    count = u16(at)
    if not count:
        return [], at + 2
    size = font[at + 2]
    offsets = [int.from_bytes(font[at + 3 + size * i:at + 3 + size * (i + 1)], "big") for i in range(count + 1)]
    base = at + 3 + size * (count + 1) - 1
    return [font[base + offsets[i]:base + offsets[i + 1]] for i in range(count)], base + offsets[-1]


def number(data, i):
    b = data[i]
    if b == 28:
        return struct.unpack_from(">h", data, i + 1)[0], i + 3
    if 32 <= b <= 246:
        return b - 139, i + 1
    if 247 <= b <= 250:
        return (b - 247) * 256 + data[i + 1] + 108, i + 2
    return -(b - 251) * 256 - data[i + 1] - 108, i + 2


def read_dict(data):
    out, stack, i = {}, [], 0
    while i < len(data):
        b = data[i]
        if b <= 21:
            if b == 12:
                b = 1200 + data[i + 1]
                i += 1
            out[b], stack = stack, []
            i += 1
        elif b == 29:
            stack.append(struct.unpack_from(">i", data, i + 1)[0])
            i += 5
        elif b == 30:
            i += 1
            while data[i] & 0x0F != 0x0F and data[i] >> 4 != 0x0F:
                i += 1
            i += 1
            stack.append(0)
        else:
            value, i = number(data, i)
            stack.append(value)
    return out


cff = tables["CFF "]
_, at = index(cff + font[cff + 2])
tops, at = index(at)
_, at = index(at)
global_subrs, _ = index(at)
top = read_dict(tops[0])
char_strings, _ = index(cff + top[17][0])


def local_subrs(private):
    size, offset = private
    data = read_dict(font[cff + offset:cff + offset + size])
    return index(cff + offset + data[19][0])[0] if 19 in data else []


def subrs_of(glyph):
    if 1230 not in top:  # not CID-keyed
        return local_subrs(top[18]) if 18 in top else []
    fonts, _ = index(cff + top[1236][0])
    select = cff + top[1237][0]
    if font[select] == 0:
        fd = font[select + 1 + glyph]
    else:
        for r in range(u16(select + 1)):
            first, fd_of, following = struct.unpack_from(">HBH", font, select + 3 + 3 * r)
            if first <= glyph < following:
                fd = fd_of
                break
    return local_subrs(read_dict(fonts[fd])[18])


def path_of(glyph):
    local = subrs_of(glyph)
    out, stack = [], []
    state = {"x": 0.0, "y": 0.0, "stems": 0, "open": False, "width": False, "done": False}

    def fmt(v):
        return f"{v:.2f}".rstrip("0").rstrip(".")

    def point():
        return f"{fmt(state['x'])} {fmt(ascender - state['y'])}"

    def move(dx, dy):
        if state["open"]:
            out.append("Z")
        state["x"] += dx
        state["y"] += dy
        out.append("M" + point())
        state["open"] = True

    def line(dx, dy):
        state["x"] += dx
        state["y"] += dy
        out.append("L" + point())

    def curve(a, b, c, d, e, f):
        points = []
        for dx, dy in ((a, b), (c, d), (e, f)):
            state["x"] += dx
            state["y"] += dy
            points.append(point())
        out.append("C" + " ".join(points))

    def width(expected_even):
        # The first stack-clearing operator may carry the advance width.
        if not state["width"]:
            if (len(stack) % 2 != 0) if expected_even is None else len(stack) > expected_even:
                stack.pop(0)
            state["width"] = True

    def run(code):
        i = 0
        while i < len(code) and not state["done"]:
            b = code[i]
            if b == 28 or 32 <= b <= 254:
                value, i = number(code, i)
                stack.append(value)
                continue
            if b == 255:
                stack.append(struct.unpack_from(">i", code, i + 1)[0] / 65536)
                i += 5
                continue
            i += 1
            if b in (1, 3, 18, 23):
                width(None)
                state["stems"] += len(stack) // 2
                stack.clear()
            elif b in (19, 20):
                width(None)
                state["stems"] += len(stack) // 2
                stack.clear()
                i += (state["stems"] + 7) // 8
            elif b == 21:
                width(2)
                move(*stack)
                stack.clear()
            elif b == 22:
                width(1)
                move(stack[0], 0)
                stack.clear()
            elif b == 4:
                width(1)
                move(0, stack[0])
                stack.clear()
            elif b == 5:
                for j in range(0, len(stack), 2):
                    line(stack[j], stack[j + 1])
                stack.clear()
            elif b in (6, 7):
                horizontal = b == 6
                for v in stack:
                    line(v, 0) if horizontal else line(0, v)
                    horizontal = not horizontal
                stack.clear()
            elif b == 8:
                for j in range(0, len(stack), 6):
                    curve(*stack[j:j + 6])
                stack.clear()
            elif b == 24:
                for j in range(0, len(stack) - 2, 6):
                    curve(*stack[j:j + 6])
                line(*stack[-2:])
                stack.clear()
            elif b == 25:
                for j in range(0, len(stack) - 6, 2):
                    line(stack[j], stack[j + 1])
                curve(*stack[-6:])
                stack.clear()
            elif b in (26, 27):
                extra = stack.pop(0) if len(stack) % 4 else 0
                for j in range(0, len(stack), 4):
                    a, c, d, e = stack[j:j + 4]
                    if b == 26:
                        curve(extra, a, c, d, 0, e)
                    else:
                        curve(a, extra, c, d, e, 0)
                    extra = 0
                stack.clear()
            elif b in (30, 31):
                horizontal = b == 31
                j = 0
                while len(stack) - j >= 4:
                    a, c, d, e = stack[j:j + 4]
                    last = stack[j + 4] if len(stack) - j == 5 else 0
                    if horizontal:
                        curve(a, 0, c, d, last, e)
                    else:
                        curve(0, a, c, d, e, last)
                    horizontal = not horizontal
                    j += 5 if len(stack) - j == 5 else 4
                stack.clear()
            elif b in (10, 29):
                subrs = local if b == 10 else global_subrs
                bias = 107 if len(subrs) < 1240 else 1131 if len(subrs) < 33900 else 32768
                run(subrs[int(stack.pop()) + bias])
            elif b == 11:
                return
            elif b == 14:
                width(0)
                state["done"] = True
            else:
                raise NotImplementedError(f"charstring operator {b}")

    run(char_strings[glyph])
    if state["open"]:
        out.append("Z")
    return "".join(out)


lines = [
    "// Written by scripts/material-icons.py; Material icons, Apache-2.0.",
    f"export const viewBox = '0 0 {units} {units}'",
    "",
    "export const icons = {",
]
for name in ICONS:
    code = int(re.search(rf"static const IconData {name} = IconData\(\s*0x([0-9a-f]+)", dart).group(1), 16)
    lines.append(f"\t{name}: '{path_of(glyph_of(code))}',")
lines.append("}")
target = Path(__file__).resolve().parent.parent / "src/icons/icons.ts"
target.write_text("\n".join(lines) + "\n", encoding="utf-8")
print(units, ascender, target.stat().st_size)
