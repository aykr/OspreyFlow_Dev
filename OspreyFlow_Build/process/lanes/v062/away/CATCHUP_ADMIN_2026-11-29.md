# Admin catch-up, 29 November 2026: summary

A catch-up and self-review session on the server's build account, on the owner's word of 29 November 2026. It worked
alone in worktree `~/away-cu-admin`. Nothing was pushed, merged into main or rebased. Main was not touched. Each part's
own report, `<ID>_AWAY_REPORT.md`, has a section headed "Catch-up, 29 November 2026" on its branch with the detail.

**What every part shares**
- Each part is level with main at **`ac0fb1d5e`** (`git fetch origin` once at the start).
- Each part's own tests, its brief's row checks and the five named checks were run through `d246_ns.sh` (nice 19).
- Each part was reviewed against its brief and INDEX.md's conventions 1 to 8. The review was done by read-only
  reviewers, one per AD part, and each finding was checked here before it was acted on.
- Every brief-named fault was planted in the real module by a harness that restores the file. The harness is
  `~/osprey-d246/cu-admin/plant.py`, and each part has a `plants-<ID>.json` and an `<ID>-plants.log`. This gives each
  part an on-record red (rule 15), because the first reports' only red was "Cannot find module". A plant that stayed
  green is a finding.
- **Known in the namespace and not these parts' own:**
  - the two traversal probes (the dot-named `TMPDIR`);
  - under the full suite at nice 19, CS61's 5 s timeout, the closed-address cases (AP4, DR11) and one MatrixView case.
    Each passed alone.

## One line per part

| Part | Tip | Level with | Findings fixed | Open questions |
| --- | --- | --- | --- | --- |
| F2 | `cde7a4fff` | `ac0fb1d5e` | none needed (12/12; all 11 rows planted in the test already) | build id GR2 (conductor) |
| AD3c | `6f1c6acd9` | `ac0fb1d5e` (with `away/F1` at `51ebbbad1`, level when looked at) | the fixture's false 405 for `DELETE …/people/rows` (the real router sends it to `remove_person_route`; probed), red then green, with a pure check tying AX15 to `app.py`; AX5's citation; 12/12 plants red | conductor: AX10's order against the brief; F1's unused admin place; no scripts-off spec for the index |
| AD3l | `1714c756c` | `ac0fb1d5e` | the "Ran as" column named a run's owner (convention 3); a non-list part of the body threw a 500 rather than 502; OP12 scripts off in a browser; 10/10 plants red | **owner:** the scheduler's refusal reasons may name a schedule's owner |
| AD3m | `0c8bd8dac` | `ac0fb1d5e` | a pausing id with a colon was shown (fails closed now); Resume and Run now by keyboard; the fixture keeps its schedules; 5/5 plants red | **owner:** no form for a new quota (client-facing scope); carried from AD3l. Conductor: brief rows 8 and 9 (an out-of-range value from someone without the right) |
| AD3n | `c1002ccee` | `ac0fb1d5e` | the Conduit's 422 drawn as 502; the fixture refuses a non-JSON body; SY9 scripts off; 10/10 plants red | **owner:** the update check's raw failure text (it can carry an origin's credential) |
| AD3o | `ffcd87a54` | `ac0fb1d5e` | the brief's "the fixture cannot send a key" test written; MO4 now checks the session store and the log; MO3's "nothing more asked"; MO8 scripts off; 9/9 plants red | **owner:** the engines' history cut at 200 with nothing said (rule 2, as O-A5); the usage 502 held back by extending O-A6; an engine address could carry a key |
| AD3d | `6e0fc122d` | `ac0fb1d5e` | the brief's `scripts-off/admin-people.spec.ts` written; AP's "reads nothing else" corrected; 7 plants red | **owner** (the brief makes access findings his): AP15 cannot fail (a planted page-side check stayed green); the sign-in read has no access-control case; AP21 and AP24 unproven; the fixture accepts invitations the real route refuses |
| AD3e1 | `2d5d625b2` | `ac0fb1d5e` | AP36 with scripts off; 4 plants red | **owner** (access): a save drops codes the giver does not hold; O-A2 unproven (AP37 green under a plant); Entra's `setter_cannot_set` shown as the 404 page; AP32 and AP33 cannot fail; preset, trim, AP31 |
| AD3e2 | `28549f0f1` | `ac0fb1d5e` | a choice could transfer the wrong item (selects named by place): red then green; refusal words showed account and item ids; the fixture now models transfers that stand, Keycloak's 502 and the rows DELETE; AP45 team lead; Name an Author and a Transfer select by keyboard and scripts off; 9/9 plants red | **owner:** an incomplete disable's words extend O-A6; the id-to-name choice in refusal words is recorded |

## Not done, and why

- **No part was left aside.** `away/AD3e2` was checked out in `~/away-admin`. Its overnight session's process was still
  alive but idle at its prompt (about 0.3 s of CPU a minute, no child processes, last commit 9 hours earlier). The
  worktree was clean, so it was detached as the owner's word allows.
- **No diff for the owner was needed.** No change touched a Makefile, CI, `06_DECISIONS.md` or `ADR_RESERVATIONS.md`.
- `graphify update .` was not run. It writes the root's graph, which belongs to the main checkout.
- **This session's own slips, each found by a gate and fixed:**
  - a report citation without its `tests/` prefix (the citation check);
  - a case title run together (the System scenario test);
  - a test type that did not declare `people` (typecheck, on AD3e2).
