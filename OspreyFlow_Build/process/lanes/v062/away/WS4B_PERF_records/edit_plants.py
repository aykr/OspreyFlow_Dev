"""WS4b-perf, on review: plant_labelsides.py's plants follow the bound's new code, and two plants for the bound."""

import pathlib
import shutil

R = pathlib.Path("/home/ospreyflow_build/away-ws4b-perf/OspreyFlow_Build/process/lanes/v062/away/WS4B_PERF_records")
shutil.copy(R / "plant_labelsides.log", R / "plant_labelsides-first.log")
p = R / "plant_labelsides.py"
s = p.read_text()
old_key = '''    (
        "the cache keyed by the text alone, not its face",
        "widths.get(font);\\n    if (inFace === undefined) {\\n      inFace = new Map();\\n      widths.set(font, inFace);",
        'widths.get("");\\n    if (inFace === undefined) {\\n      inFace = new Map();\\n      widths.set("", inFace);',
        "the same text in two faces apart",
    ),'''
new_key = '''    (
        "the cache keyed by the text alone, not its face",
        "widths.get(font)?.get(text);\\n    if (width === undefined) {\\n      if (kept >= limit) forget();\\n"
        "      let inFace = widths.get(font);\\n      if (inFace === undefined) {\\n        inFace = new Map();\\n"
        "        widths.set(font, inFace);",
        'widths.get("")?.get(text);\\n    if (width === undefined) {\\n      if (kept >= limit) forget();\\n'
        '      let inFace = widths.get("");\\n      if (inFace === undefined) {\\n        inFace = new Map();\\n'
        '        widths.set("", inFace);',
        "the same text in two faces apart",
    ),'''
assert s.count(old_key) == 1
s = s.replace(old_key, new_key)
old_edge = '''        "labelPlacement({ x, size, textWidth: 20, canvasWidth })",
        "the same text in two faces apart",'''
new_edge = '''        "labelPlacement({ x, size, textWidth: 20, canvasWidth })",
        "decides a label by the right-hand edge from its width, to the pixel",'''
assert s.count(old_edge) == 1
s = s.replace(old_edge, new_edge)
old_end = '''        "stops listening for faces when the canvas is taken down",
    ),
]'''
new_end = '''        "stops listening for faces when the canvas is taken down",
    ),
    (
        "the count of kept widths never reset when it starts again",
        "    widths.clear();\\n    kept = 0;\\n",
        "    widths.clear();\\n",
        "keeps no more widths than its bound, and starts again past it",
    ),
    (
        "the bound never applied",
        "if (kept >= limit) forget();",
        "if (kept < 0) forget();",
        "keeps no more widths than its bound, and starts again past it",
    ),
]'''
assert s.count(old_end) == 1
s = s.replace(old_end, new_end)
p.write_text(s)
print("plants edited")
