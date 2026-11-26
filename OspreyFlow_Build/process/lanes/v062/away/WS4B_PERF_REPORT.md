# WS4b-perf away round: report (26 November 2026, overnight, the server's build account, D246)

Draft, written as the round goes; finished at the end.

Branch `away/WS4b-perf` in `~/away-ws4b-perf`, from `away/WS4b` at `004dc7bd6`. Records: `WS4B_PERF_records/` beside
this report.

## (1) The port's own cost: a label's side, measured once

**What it was.** WS4b's port decides which side of its node each label goes (`labelPlacement`: on the left when the
right would run past the canvas's edge) inside the node reducer, because Sigma 4 draws labels itself and has no
label-drawing function to decide it in. For every labelled node, at every refresh, it set a 2D context's font and
called `measureText` on the label's text. WS4b measured that as about a third of the budget's time (its question 8).

**What changed** (`b6b6e488d`; `src/canvas/labelStyle.ts`, `labelSides`; the reducer's call in `GlassCanvas.tsx`):

- a text's width is kept per face, so a label is measured once, not at every refresh;
- the kept widths are forgotten when a face finishes loading (`document.fonts`' `loadingdone`), so a width measured
  in a fallback face before the real one arrived is measured again; and the listener is removed when the canvas is
  taken down;
- the store is bounded (200,000 texts), and starts again past the bound;
- a label that would not fit on the right even with no width (it would start past the edge) goes on the left without
  being measured, which is `labelStartX`'s own rule (a width is never negative), asked with a width of 0 so the gap
  is not written twice.

The answer is `labelPlacement`'s, unchanged: the same function decides, from the same width. Nothing about what is
drawn, or when the side is decided (each time the reducers run, WS4b's question 5), is changed. No gate, threshold or
readiness mark is touched.

**Red first** (rule 15): the refactor that moved the rule into `labelSides` unchanged (`96c88e2ed`), with the five new
cases written against it: three red for the reasons they name (`labelsides-red.log`: the text measured three times
for three refreshes; measured past the edge; a disposed instance still measuring again), and two that could not be red
there, since nothing was kept: those two were then shown red by plants in the cached code.
Then green (`labelsides-green.log`, 13 of 13). **Plants**, each in `labelSides` itself, each red on the case meant to
catch it, the file restored by md5 (`plant_labelsides.py`, `plant_labelsides.log`):

| Plant | Red case |
| --- | --- |
| the `loadingdone` listener left out | measures again once a face has finished loading |
| the kept widths keyed by the text alone, not its face | gives `labelPlacement`'s answer … the same text in two faces apart |
| the edge test given a width it does not have (20 px) | the same |
| the listener never removed | stops listening for faces when the canvas is taken down |

Typecheck (`npm run typecheck`, the whole tree): 0 errors. ESLint over the three files: clean.

**One narrow window, recorded rather than guessed away:** a refresh that runs after a face has finished loading but
before its `loadingdone` event is dispatched uses the width measured in the fallback face. Before the change, that
refresh would have measured the loaded face. The event then clears the kept widths, and the next refresh decides from
the loaded face; until a refresh comes, a label near the right-hand edge can be on the side the fallback width gave. The
window is one event dispatch long.
