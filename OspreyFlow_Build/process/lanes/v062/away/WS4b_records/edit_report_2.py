p = "/home/ospreyflow_build/away-ws4b/OspreyFlow_Build/process/lanes/v062/away/WS4b_AWAY_REPORT.md"
s = open(p).read()


def rep(a, b):
    global s
    assert s.count(a) == 1, a[:80]
    s = s.replace(a, b)


rep("""## The outcome in one paragraph: stopped at the look, by the draft's own rule""",
    """## The outcome in one paragraph: stopped twice, at the look and at the budget, by the draft's own rules""")
rep("""So the look work stopped there, **no reference was remade**, and the look is question 1 below, the owner's.""",
    """So the look work stopped there, **no reference was remade**, and the look is question 1 below, the owner's.
**The budget gate also misses, here, by a wide margin**: first frame 36.8 s and the sweep 15.5 s a frame (gate 3 s),
where WS4a measured about 12 s and 2 s on Sigma 3 on this machine. Draft question 6 says to stop on a miss and bring
the figures; three bounded experiments found one cost of the port's own (a third of it) and did not locate the rest
(question 8).""")
rep("""| 6 | Community links zoomed out (ADR-119) | **red in the comparison (1.33%); a placement change** | the layer draws, but **over the labels**: Sigma 3 put it between its nodes canvas and its labels canvas, and Sigma 4 draws both on one stage (question 4). `perf/community-links.spec.ts`: see the suite |""",
    """| 6 | Community links zoomed out (ADR-119) | **red in the comparison (1.33%); a placement change; its perf spec red** | the layer draws, but **over the labels**: Sigma 3 put it between its nodes canvas and its labels canvas, and Sigma 4 draws both on one stage (question 4). `perf/community-links.spec.ts` red: after a zoom-in, link `e1` not drawn within 30 s, consistent with the budget's slowness (a refresh of the large set takes that long) and not separated from it |""")
rep("""| 9 | The budget gate, CI, three runs | **not run on CI** | this round cannot push. Here: see "The whole suite" |""",
    """| 9 | The budget gate | **red here; not run on CI** (this round cannot push) | `perf.spec.ts`: first frame 36,845 ms, sweep 15,455 ms a frame, `readyAt` 6,546 ms (the readiness mark unchanged, "mounted", WS4a Q3 (a)); load 0.87 at the start. Question 8 |""")
rep("""| 12 | The keyboard walk and a11y | see "The whole suite" | |""",
    """| 12 | The keyboard walk and a11y | **green** | keyboard 1,518 passed (5 skipped, as on WS4a's branch), a11y 1,226 passed, at `ff41c0b49` |""")

rep("""7. **The colour drift check's blind spot.**""", """7. **The colour drift check's blind spot.**""")
rep("""   eight digits too, with a planted `#rrggbbaa` case shown red first (rule 15), a slice of its own; (b) leave it.""",
    """   eight digits too, with a planted `#rrggbbaa` case shown red first (rule 15), a slice of its own; (b) leave it.
8. **The budget on Sigma 4** (draft question 6: a miss stops the slice and brings the figures). On this server, one run
   each, `perf.spec.ts` alone, nothing else of mine running (`perf-experiments/`):

   | Variant | First frame (ms) | Sweep (ms a frame) |
   | --- | --- | --- |
   | as committed (`ff41c0b49`, in the whole suite) | 36,845 | 15,455 |
   | the label side not measured (`labelSideOf` returns "right") | 25,038 | 10,745 |
   | both reducers return their input (measurement only) | 42,894 | 15,147 |
   | the label side off, every layer plain | 23,919 | 10,331 |
   | the label side off, the theme's styles constant | 25,421 | 9,025 |
   | Sigma 3 on this server (WS4a's report) | about 12,000 | about 2,000 |

   The label side (a `graphToViewport` and a `measureText` per labelled node at every refresh, added by this port to
   keep Sigma 3's left-of-the-edge labels) costs about a third, and is the port's own: it can be cached or decided only
   near the right edge. The rest is not the reducers' own work, the layers' shaders or the style functions. GG2a's
   Sigma 4 page, drawing the same fixture with Sigma's defaults, swept at 1.2 to 2.5 s, so the remainder is in how this
   canvas uses Sigma 4, not located. Proposal: (a) **a profiling slice of its own** (a Chrome performance trace of one
   sweep frame on this canvas and on GG2a's page, side by side), before any ADR for leaving links out of the program
   (WS4c); (b) WS4c now. The figures are this server's (SwiftShader), not CI's and not the Mac's.""")

a = s.index("## The whole suite (on this branch)")
b = s.index("## Not done")
s = s[:a] + """## The whole suite (on this branch)

At `ff41c0b49`, one run after another, nothing of mine running and nothing edited during it (the two files the
summary counts as changed are this report's records, which no suite reads). `suite-final/`.

| Step | Result |
| --- | --- |
| `npm run test` (vitest) | 410 files passed; the budget config: `MatrixView.budget.test.tsx` over its 5 s (8.6 s), the timing failure WS4a also saw on the base; it draws no graph |
| `test:keyboard` | **1,518 passed, 5 skipped, 0 failed** |
| `test:a11y` | **1,226 passed, 0 failed** |
| `test:perf` | 1 passed, **3 failed**: the first frame, the sweep (question 8), `community-links.spec.ts` (case 6) |

**Two earlier runs were spoiled by me, and stopped.** Twice I edited the workspace's source while a Playwright suite was
running from it (at 15:34, three minutes into round 1's a11y step; and at 16:08, into round 2's a11y step), which can
reload the pages under test. Each was stopped when I saw it and its a11y and perf results discarded; only round 1's
keyboard step (14.2 minutes, finished before the edit) was used, to find the failures fixed since. The figures above
come from the run at `ff41c0b49`, with no edit during it. Round 1's keyboard failures, each fixed and shown red first
where a test was changed: `selection-look` (case 5), `map-tiles` ×2 (case 7), `canvas-look` ×3 and `link-selection`'s
label colour (the specs read Sigma 3's separate canvases: now the canvas's `linksOnly` and a screen reading, each red
on its plant), `link-style` (link widths); `alerts` ×2 and `refresh-sign-in` passed alone and in the final run;
`account-unread` ×2 failed once in round 2 and passed in the final run.

""" + s[b:]

rep("""- **The budget on CI's runner, three runs**, and the owner's Mac figures: this round cannot push.""",
    """- **The budget**: red here (question 8); not run on CI's runner (this round cannot push), nor on the owner's Mac.""")

a = s.index("## Commits on `away/WS4b` (oldest first)")
s = s[:a] + """## Commits on `away/WS4b` (oldest first)

| Commit | What |
| --- | --- |
| `727e01716` | The bump alone, red (case 1) |
| `40793f34c` | Round 1: the canvas, the map and the Studio preview on Sigma 4 (work in progress) |
| `dbadcbdad` | Sizes in screen pixels; link widths, patterns, arrowheads, label gap |
| `3b899b6bf` | The Map view's and the preview's sizes; a marker its size at every zoom |
| `69a63de63` | The settings read back, red with one at the top level (cases 4, 8) |
| `75c5e0665` | I20 on the ported tree and its plants (cases 10, 11) |
| `c7a53f8eb` | I20's and I13's tests for the workspace on Sigma 4 |
| `c51272ad8` | The selection's rings drawn again (and a width change undone later) |
| `8ab8537ee` | Each map marker on its place; the WebGL 2 message |
| `ada5589bd` | A link measured alone on one stage (`canvas-look.spec`) |
| `43922fb7e` | Labels' light ink read from the screen (`link-selection.spec`) |
| `460d17e54` | This report, draft |
| `5c89478f0` | `NOTICE` no longer names the removed local port |
| `ff41c0b49` | Links twice their size, as Sigma 3 drew; `transparent`; an unused import |
| `9c421a020` | This report: the final figures |
| this commit | This report, finished: the suite, the budget, the records |
"""
open(p, "w").write(s)
print("ok")
