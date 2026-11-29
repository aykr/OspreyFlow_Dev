# The pages' keyboard runner: runs on record (slice IS5a, round 3)

The runner is `npm run test:keyboard --workspace apps/pages` (Playwright, Chromium, the real pages server and a fake Conduit that
refuses what the real one refuses). Its CI job is `ci-wiring.patch`, for the owner to apply: until it is applied, nothing in
`make ci` or `npm test --workspace apps/pages` runs it, so the run below is the record, and it is run by hand before a report.

Rule 15: each case was shown red against a fault planted in the page's own code, then green again.

| Planted fault (restored after) | Red | Green after |
| --- | --- | --- |
| `bundlePath` keeps the folder's own name (a browser's relative paths are not stripped) | SK2, SK3, SO2, SO3 and the replace-alone case | all eight |
| the download route serves nothing (`text` undefined, a 404 page) | SK1, SO1 (the download is `canceled`) | all eight |
| the help panel is a `div`, not a `details` (it does not open) | SK4 | all eight |

A first attempt at the download fault removed `Content-Disposition`; SK1 and SO1 stayed green, because the link's `download`
attribute already names the file. The cases then checked only the suggested file name, which a failed download also has. They
now also require no failure and the file's own text (`savedAs` in the spec); the 404 fault above is the one that shows them red.

Green run, 22 November 2026, on the round's tree: 8 passed (SK1 to SK4 with scripts; SO1 to SO3 and the replace-alone case with
scripts switched off). SO2 is the evidence that a real browser (Chromium) sends a `webkitdirectory` input's files named by their
path below the folder: the fake Conduit received the bundle with both of its files, at their relative paths.

## The dataset map (slice IS3, 22 November 2026)

`studio-dataset-map.spec.ts`: DK1 with scripts and DO1 with scripts switched off, run in the same runner (no new job: the CI job
`pages-keyboard` in `ci-wiring.patch` runs `npm run test:keyboard --workspace apps/pages`, which takes every `*.spec.ts` here). Each
reads the page by Tab alone, in its own order (the skip link, Sign out, the dataset switch, Switch dataset, the help, the five
places), reads the table by its roles (a table named by its caption, four column headers, a row header and three cells for each
pipeline), and presses Enter on Switch dataset to come back to the same map.

Rule 15: shown red against a fault planted in the page's own template, then green again.

| Planted fault (restored after) | Red | Green after |
| --- | --- | --- |
| each pipeline's row header made a tab stop (`tabindex="0"` on the `th`) | DK1 and DO1 (two extra stops, "th: Calls" and "th: Visits") | both |

Green run, 22 November 2026: 2 passed (Chromium).

## The Model step (slice IS2a, 23 November 2026)

`studio-model.spec.ts`: MK1 to MK3 with scripts and MO1 to MO3 with scripts switched off, in the same runner (no new job). MK1 and
MO1 read the page by Tab alone, in its own order (the frame's stops, then the three pack fields, Save draft and Discard draft), and
read the draft's types by their roles (a table named by its caption, five column headers, a row header and four cells for the
type). MK2 and MO2 type a pin and save it with Enter on Save draft, then discard the draft with Enter on Discard draft, each
carried out by the fake Conduit (the draft's own type is still there after the save). MK3 and MO3 save after the draft changed
since the page was read: the page says the copy was out of date and the typed pin is still in the field.

Rule 15: shown red against a fault planted in the page's own template, then green again.

| Planted fault (restored after) | Red | Green after |
| --- | --- | --- |
| each type's row header made a tab stop (`tabindex="0"` on the `th`) | all six (an extra stop in the tab order, and the Tab count to Save draft is off by one in the others) | all six |
| Save draft made a `type="button"` instead of a submit | MK2, MK3, MO2, MO3 (Enter saves nothing) | all six |

A first attempt typed the pin with `Control+A`, which on macOS moves to the start of the line, so "9" was inserted before the
"3": the cases now use `ControlOrMeta+A`.

Green run, 23 November 2026: 6 passed (Chromium).

## The dataset map's order form (slice IS6a, 24 November 2026)

`studio-dataset-map.spec.ts`: DK1 and DO1 (the tab order through the page, now ending in the order form's tick boxes and its button),
DK2 and DO2 (the edit action end to end: Space ticks a link, Tab reaches *Save the run order*, Enter saves it; the fake Conduit holds
version 1 and the page has its "Runs after" column), DK3 and DO3 (a cycle saved from the keyboard is refused in words naming its
pipelines, the tick is still there and nothing is saved), each with scripts and with scripts switched off, in the same runner (no new
job). DK1 and DO1 were red before the page changed (they said there was no "runs after" text anywhere), as the spec required.

Rule 15: shown red against a fault planted in the page's own template, then green again.

| Planted fault (restored after) | Red | Green after |
| --- | --- | --- |
| *Save the run order* made a `type="button"` instead of a submit | DK2, DK3, DO2, DO3 (Enter saves nothing) | all six |
| each tick box's label pointed at another id (`for="x-…"`) | all six (no tick box is found by its name) | all six |
| each tick box made `tabindex="-1"` | all six (the tab order loses its stops) | all six |

Green run, 24 November 2026: 6 passed (Chromium).

## The Pipelines page (slice IS4a, 28 November 2026)

`studio-pipelines.spec.ts`: PPK1 with scripts and PPO1 with scripts switched off, in the same runner (no new job). Each walks the
list by Tab alone in its own order, opens a pipeline with Enter, reaches all six of its steps by Tab in the order drawn, in a window
640 px wide (narrower than the row), presses Enter on a step and goes back by Enter. Each also reads from the browser where the lines
and the steps are: each line starts over the step it comes from and ends over the step it feeds.

Two things the first runs showed, which the cases now say. A step brought into view by Tab may be partly cut (Chromium showed 32% of
one): it is never wholly hidden, which is what WCAG 2.2's 2.4.11 asks, and Enter on it brings the whole of it into view. And after
Enter on a step, the next Tab is that step's own link again: the browser starts from the element the address names.

Rule 15: each fault was planted, run, and the files restored byte for byte.

| Planted fault (restored after) | Red | Green after |
| --- | --- | --- |
| each step drawn as a `span` instead of a link, in both trees' templates | PPK1, PPO1, and the GOV.UK tree's PPK2 and PPO2 | all four |
| the stylesheet's step column made `9rem` while the drawing's stays 12rem | PPK1 and PPO1 (the lines end over other steps) | both |

Green run, 28 November 2026: 2 passed (Chromium).

## The panel frame (slice PL8b, 28 November 2026)

`panel-frames.spec.ts`, in the same runner (no new job: the `pages-keyboard` job in `ci-wiring.patch` runs every spec here; the
diff that names this one is the developer repository's `process/lanes/v062/PL8B_CI_WIRING.diff`, for the owner to apply). The
page is a fixture that only this spec serves. For each tree (Default and GOV.UK): one case for each of the ten ids of
`PANEL_FRAME_ACTIONS` with scripts and one with scripts switched off, a page that passes no timeline and no Details, panels
the Glass does not know in the shared storage, a page with no frame, the frame-scroll case, and the coverage lists
(`assertAllCovered`). Then the refusal of a fifth panel id, the check that no served page is the fixture, and the coverage
list over the whole file. With scripts, every control is reached by Tab.

Red first, on main's code: every case that opens the page was red with the server's `template not found: panel-frame.njk`.

Found by the frame-scroll case while building: with `overscroll-behavior: contain` on the frame's boxes (the first
stylesheet), a wheel over a panel with nothing to scroll no longer scrolled the page. Chromium holds a wheel at such a box,
as the workspace had measured on 15 November 2026. The frame now uses the workspace's own rule, `containInnerScroll`, shared.

Rule 15: each fault was planted in the module (M) or in the partial (P; in both trees' unless it says), the whole spec run,
and the file put back and its hash checked. The coverage lists also go red after any failure (Playwright starts a new worker,
which empties the list); they are left out of the "red" column.

| Planted fault (restored after) | Red, in both trees unless it says |
| --- | --- |
| M1 focus is not moved from *Hide* to *Show* | hide and show the side panel; resize the side panel; the page with no timeline |
| M2 the canvas is not made inert at the full width | full width |
| M3 the timeline's *Hide* stays when it is folded | hide and show the timeline |
| M4 *Move up* is given *Move down*'s action | move up and down |
| M5 *Arrange* is put outside the header | move with Alt and the arrows; fold |
| M6 the fold toggle names no panel | fold; unknown stored panels; frame scroll |
| M7 the column's width is not put on it | resize the side panel |
| M8 a panel that shares the column is not measured | resize a stacked panel |
| M9 the timeline's height is not put on it | resize the timeline |
| M10 no *Details* button is made | Details |
| M11 an unknown stored panel id is made an error | unknown stored panels |
| M12 a store is made on a page with no frame | the page with no frame |
| M13 the wheel rule is not installed | frame scroll |
| M14 the module sets a `style` attribute (the policy refuses it) | all 14 cases with scripts |
| M15 the last panel keeps its sash | resize a stacked panel |
| P1 the column is written collapsed | scripts off: side panel, full width, fold, resize side, resize stacked, Details |
| P2 a *Full width* button is written in the markup | full width; scripts off: full width, resize stacked |
| P3 the timeline's plot is written `hidden` | hide and show, resize the timeline, frame scroll; scripts off: both timeline cases |
| P4 the panels are drawn in the order passed | scripts off: move up and down, move with Alt |
| P5 a header is made a tab stop | scripts off: move with Alt |
| P6 all but the Inspector are written folded | scripts off: fold |
| P7 a `style` attribute is written in the markup | all 14 cases with scripts; scripts off: resize the side panel |
| P8 the Inspector is written with a height of its own | scripts off: fold, resize stacked |
| P9 a timeline sash is written in the markup | scripts off: nine of the ten action cases (all but move with Alt) |
| P10 a *Details* button is written in the markup | Details, with scripts and without |
| P11 *Details* is drawn though not passed | the page with no timeline and no Details |
| P12 a fifth panel id is not refused | the refusal of a fifth panel id |
| P13 the GOV.UK partial loses its button class (GOV.UK only) | hide and show the side panel, GOV.UK tree |
| the fixture's path added to `tree-govuk/routes.yaml` | no served page is the fixture |

P5 was first green: the case looked for a tab stop inside a header, not on the header itself. The case was widened and the
fault shown red. P1 was first written as `hidden` on the column, which the stylesheet's `display` overrides, so the column
was still shown; a column written collapsed is the fault as it would happen.

In `packages/glass-shared` (vitest), the same way: the module writing `side.style.width`, and `containInnerScroll.ts`
writing a style, each turn "the one CSSOM write" red; an order normaliser that keeps an unknown id, and a fold normaliser
that throws on one, turn `panelFrameUnknownIds.test.ts` red; the helper writing unrounded pixels turns its three cases red.

Green run, 28 November 2026: `--repeat-each=3`, 168 passed (Chromium: 56 cases, three times).

**Round 2.** Two faults on a page with *Details* below 1200px, each shown red on the code that had it, in both trees, then
green with its fix:

| Fault (the code as it was) | Red | Green after |
| --- | --- | --- |
| after the column's own *Hide*, focus was sent to *Show*, which is not drawn there, and so was lost to the page | the new case, "the column's own Hide ... leaves focus on Details" | *Details* takes focus |
| the open column covered the *Details* button, which had focus (WCAG 2.4.11) | the Details case, at its new check that nothing lies on *Details* (1100px and 400px) | *Details* has a row of its own, and the column starts under it |
