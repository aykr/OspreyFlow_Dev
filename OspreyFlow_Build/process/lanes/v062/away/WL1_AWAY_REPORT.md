# WL1: away report (29 November 2026, away build session)

This session restarted during GF2 (see GF2's report); WL1 was built after the restart. Branch `away/WL1`, cut from `away/NY1`.

**Built under the owner's O-H1 (b):** Welcome is a section of Help, so this part was built. Brief:
`drafts/admin-frame:…/admin_frame/WL1.md`. Nothing was pushed, merged into main or rebased. Logs: `~/osprey-d246/gframe/WL1-*.log`.

## What was built

- **The keys, kept once.** The React Welcome's `KEYS` and its heading "Keys worth knowing" moved to `packages/glass-shared/src/
  welcome/statement.ts` as `CANVAS_KEYS` and `CANVAS_KEYS_HEADING`. `WorkspaceWelcome.tsx` imports them back
  (`const KEYS = CANVAS_KEYS;`), and none of the words is written again there.
- **Help's last section**, at `/help#keys`:
  - the heading;
  - the keys as a definition list (`dt` the key in `<kbd>`, `dd` what it does), in React's words;
  - the user guide's link, `/v1/guides/user`, in `GUIDE_FOR_PLACE.glass`'s words. A plain GET through the page service's
    forwarder carries the session's bearer, and the guide's route decides who may read it ("Home's link is a convenience, never
    the gate", `services/api/app.py`).
  - The contents list gains its link.
  - It has no history, no restore and no count: the case's history is on the case's page (GR1e).
- **The pins:**
  - Help's HP1 (the headings, React's five, then this one);
  - HP2 (three definition lists);
  - HP5 (the guide's link before the way back);
  - `HELP_TAB_ORDER` (the keyboard and scripts-off walks).
- **Scenario HP** gains HP11 to HP14, after HP10, all in `help.test.ts`: the Help scenario test holds the page test as that one
  file. The `help` row names them, and its slice stays GR2a, which that test pins.

## Red, then green

- **Red** (`WL1-red.log`): HP11 to HP14 against NY1's `help.njk`, without the section. HP11 and HP14 failed. HP12 (no read)
  passed, as it held already. HP13 passed vacuously, so I strengthened it to require the section.
- **Green:**
  - `help.test.ts`: 31 passed;
  - lint and typecheck pass;
  - `test_govuk_help_scenario.py`: 26 passed;
  - `test:keyboard:govuk`: 54 passed, with the walk through the new stops.

## The fuller run

`WL1-checks.log`:

- `npm test --workspace apps/pages`: 1333 passed, 3 failed:
  - two are the namespace's known traversal probes;
  - CS61's reader case is the load-dependent failure HM1's report records. It passes alone.
- `test:keyboard:govuk`: 54 passed.
- Lint, typecheck, `no_react_check`, every gate and ruff pass.
- pytest, the standing list plus the home, account, frame, status-bar, Studio frame and pages-setting files: 1166 passed.
- The React workspace's unit run (the moved keys): 413 files and 4005 tests passed.

## Review against the brief (as the line's verifier would)

**Acceptance points:**

| Brief case | Covered by |
| --- | --- |
| 1 | HP11 |
| 2 | HP12 |
| 3 | HP13 |
| 4 | HP14, plus the keyboard walk |

**Access control:** HP12 checks that Help's own calls are the frame's two reads alone. The guide's link is a link: its route
decides who reads the guide.

**Clear on:**
- secrets: none;
- who made it: nothing;
- ports: none fixed;
- folder walks: none new.

## Gaps in a test (listed, not worked)

- **Enter on the guide's link is not followed to the PDF in a browser case.** The keyboard walk reaches it by Tab.
- **The link is drawn for every reader.** A reader whose rights do not open the Glass gets the guide's route's refusal through
  the forwarder, not a missing link. React draws it only under the Glass's card. Narrowing it would need the rights read on
  Help, which today reads nothing; recorded rather than built.
- **The keys are canvas keys**, which mean nothing until the GOV.UK canvas (GG2e) is built. The section says what React's
  Welcome says.

## Not done

- No `slices.tsv` row.
- No `graphify update`.
- No Default twin.

## Questions

None new: O-H1 (b) is the owner's answer.
