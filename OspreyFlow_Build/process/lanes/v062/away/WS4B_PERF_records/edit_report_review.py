"""WS4b-perf, on review: the report's section (1), the outcome and E10, brought to what was measured after review."""

import pathlib

p = pathlib.Path("/home/ospreyflow_build/away-ws4b-perf/OspreyFlow_Build/process/lanes/v062/away/WS4B_PERF_REPORT.md")
s = p.read_text()


def rep(old: str, new: str) -> None:
    global s
    assert s.count(old) == 1, old
    s = s.replace(old, new)


rep(
    """The fix stays (a label's text is no longer measured at every refresh: 0 measurements
in a sweep, against one per labelled node at each refresh before), and it changes nothing drawn, but the budget is not
nearer.""",
    """The fix stays (a label's text is no longer measured at every refresh: 0 measurements
in a sweep, against 41,722 on the tree before it), and it changes nothing drawn (the canvas-look comparison's ten
scenes give WS4b's pixel counts exactly), but the budget is not nearer.""",
)
rep(
    """(counted: four full passes in a two-frame sweep, of
which two go when that dependency is removed and two, the canvas's own band-change refreshes, stay).""",
    """(counted: four full passes in E1's two-frame sweep; with
that dependency removed, two in E2's eight-frame sweep, both from the canvas's own band-change refresh).""",
)
rep(
    """fault: one zoom into the neighbourhood band blocks the page for 21 s.""",
    """fault: after the spec's own steps, link `e1` is drawn 41.9 s after the zoom into the neighbourhood band, against
the spec's 30 s.""",
)
rep(
    """- the store is bounded (200,000 texts), and starts again past the bound;""",
    """- the store is bounded (200,000 texts, an argument so a test can reach it), and starts again past the bound;""",
)
rep(
    """Then green (`labelsides-green.log`, 13 of 13). **Plants**, each in `labelSides` itself, each red on the case meant to
catch it, the file restored by md5 (`plant_labelsides.py`, `plant_labelsides.log`):

| Plant | Red case |
| --- | --- |
| the `loadingdone` listener left out | measures again once a face has finished loading |
| the kept widths keyed by the text alone, not its face | gives `labelPlacement`'s answer … the same text in two faces apart |
| the edge test given a width it does not have (20 px) | the same |
| the listener never removed | stops listening for faces when the canvas is taken down |

Typecheck (`npm run typecheck`, the whole tree): 0 errors. ESLint over the three files: clean.""",
    """Then green (`labelsides-green.log`, 13 of 13).

**On review** (an adversarial read-only review of the branch): the bound had no test and its reset no plant, a reset
left out would have recursed without end, and the edge shortcut's plant was caught only through an empty text the
canvas never sends. So: the bound is an argument (default unchanged), starting again no longer recurses, the empty text
is out of the seeded walk, and two cases are added: the edge to the pixel with a one-letter text, and the bound
(`64eb27daf`; `labelsides-green-2.log`, 15 of 15). **Plants**, each in `labelSides` itself, each red on the case
meant to catch it, the file restored by md5 (`plant_labelsides.py`, `plant_labelsides.log`; the first four's first
run, `plant_labelsides-first.log`):

| Plant | Red case |
| --- | --- |
| the `loadingdone` listener left out | measures again once a face has finished loading |
| the kept widths keyed by the text alone, not its face | gives `labelPlacement`'s answer … the same text in two faces apart |
| the edge test given a width it does not have (20 px) | decides a label by the right-hand edge from its width, to the pixel (and the walk) |
| the listener never removed | stops listening for faces when the canvas is taken down |
| the count of kept widths never reset when it starts again | keeps no more widths than its bound, and starts again past it |
| the bound never applied | the same |

**Not covered by any plant:** the face chosen at the call site (`GlassCanvas.tsx`, plain against literal, from
precomputed strings that equal the old inline template): swapping them would measure a literal in the wrong face and no
unit test sees the canvas. The canvas-look comparison would, only for a literal label near the right-hand edge, which
none of its scenes has. Recorded, not closed.

Typecheck (`npm run typecheck`, the whole tree) 0 errors and ESLint over the three files clean, at `64eb27daf`
(`typecheck-lint.log`).""",
)
rep(
    """**Where it is used, shown at the real call site** (E1, `runs/e1-count-s4after.log`): the probe counts every 2D
context's `measureText` in the page. From load to settled, 20,872 (each labelled node once, and Sigma's glyph atlas);
**in the sweep, 0**, where the reducers ran 200,000 times for nodes. Before the fix every one of those node calls with a
label measured it.""",
    """**Where it is used, shown at the real call site, with its control** (E1; `runs/e1-count-s4after.log`,
`runs/e1-count-s4before.log`): the probe counts every 2D context's `measureText` in the page. **In the sweep: 41,722 on
the tree before the fix, 0 after**, the reducers running 200,000 times for nodes in both; from load to settled,
41,733 before and 20,872 after. The before tree's sweep read 10,723 ms a frame, the after tree's 10,635: those
measurements were not what made it slow.

**Nothing drawn changed** (`compare-after-fix.log`, the canvas-look comparison at the fix): every one of its ten scenes
gives exactly WS4b's counts at `ff41c0b49` (`WS4b_records/compare-final.log`), both the pixels past its threshold and
the pixels that differ at all. It is red, as it was for WS4b (Sigma 4's look, WS4b's question 1); what it shows here is
that the fix moved no pixel. **The suites** at the fix (`suite/`): vitest 410 files, 3,983 tests and the 3 budget files
passed; keyboard 1,518 passed and 5 skipped, a11y 1,226 passed, the same as WS4b's. After review's change, again at
`64eb27daf` (`suite2/`): see "After review" at the end.""",
)
rep(
    """| E10 | community links' steps, then the canvas asked once a second after `zoomTo(0.3)` | – | – | **the first answer came 21.3 s after the zoom**, with the camera at 0.3, `e1` drawn and `n1` full: the band-change refresh and the first draw of all 250,000 links block the page; after the spec's earlier steps that passes its 30 s |""",
    """| E10 | some of community links' steps, then the canvas asked once a second after `zoomTo(0.3)` | – | – | the first answer came 21.3 s after the zoom, `e1` drawn. **On review: this skipped four of the spec's steps**, so it did not reproduce the spec's state |
| E10b | **every one of community links' steps, in its order, each timed** (`ws4bperf-zoomfull.spec.ts`), the zoom watched for 60 s | – | – | the steps pass (ready +34.6 s, grouped +63.5 s, `n0` full when highlighted +74.3 s, `e0` drawn when selected +88.0 s); **`e1` first reported drawn 41.9 s after `zoomTo(0.3)`**, against the spec's 30 s: drawn, late. Slowness, not a fault |""",
)
p.write_text(s)
print("report edited")
