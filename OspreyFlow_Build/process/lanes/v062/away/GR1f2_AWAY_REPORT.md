# GR1f2 away report: changing who can open a case, as scripts-off forms (28 November 2026, D246 away build)

Branch `away/GR1f2`, cut from `away/GR1f1` (GR1f1 built and its report committed). Nothing was pushed or merged, and `main` is
untouched.

**State: stopped before any code, at an owner's question. No scenario row, test or page code was written for this part.** The
branch holds GR1f1's work and this report only.

## Why it stopped

The brief's **question 6, "the last Author grant"**, is marked "owner: access control". The drafts' index files it under
**Security** in "The owner's questions in one list" (`slices/drafts_2026-11-27/INDEX.md`). Its options are:
- (a) the React panel's rule: no Remove and no lower level offered for the last Author grant;
- (b) offer them, with a warning;
- (c) a Conduit guard, an ADR-052 §4 change.

**There is no recorded answer.**
- **`RULINGS.md`.** It names GR1f2 only in the 28 November 12:10 list of the Cases stream. Its 27 November 06:05 ruling took these
  drafts in under the standing (a), with: "Every question marked as the owner's goes in the next report, for the build adviser" and
  "**A slice whose own question is the owner's does not start until the owner answers it.**"
- **The slices.tsv row.** It is cut with "the last Author grant offered no Remove and no lowering (the owner's standing (a), D274)".
  That is the conductor's summary of the standing word, not an answer to a question the standing word does not cover.
- **The rest of the build record.** A search of `OspreyFlow_Build` found no answer to GR1f2 Q6 anywhere.

This session's rules say an owner's question (security, widening a permission, a decision record) is neither guessed nor built
past: it goes in the report, and the part stops. **I stopped the part.** The question decides what the remove and change forms
offer, so no useful part of GR1f2 can be built around it: the give form alone would set the write pattern and then be rebuilt.

## Re-read against this tree (`ee0ab51af` plus GR1f1)

The brief's facts hold. The lines have moved:
- `PUT .../access/grants/{account_id}` is `set_investigation_grant` (`services/api/app.py`, about line 4759). It checks
  `_grantee`, then `_may_hold_a_level` (409s `no_such_team` and `service_account`, about lines 4712 to 4747), then upserts.
- `DELETE .../access/grants/{account_id}` is `remove_investigation_grant`. **Nothing refuses removing, or lowering, the last
  Author grant.** The administrator's safety net (ADR-052 §4) is what rescues such a case.
- `PUT .../access` is `set_investigation_unit_level`: none, Viewer or Editor, never Author.
- The React panel keeps the last Author: `CaseAccessPanel.tsx:76-77`, "The last Author stays: removing them would leave nobody to
  manage the case.".

## The question for the owner, with my recommendation

**GR1f2 Q6: may the GOV.UK page offer Remove, or a lower level, on the last Author grant?**

**I recommend (a):** the React panel's rule, as the slices.tsv row already says.
- No Remove and no lower level are offered for the last Author grant in the `grants` the Conduit sent, with the panel's sentence.
- A hand post is still sent, and the route decides, as it does for React.
- Taking away one's own Author grant while another Author remains is offered, with the confirmation's extra sentence.

Why:
- It is parity with the screen the owner already ships, and narrower than the route.
- It needs no decision-record change.
- What it offers is decided only from what the Author was sent.

(c), a Conduit guard, is an ADR-052 §4 change: an amendment for the owner, and a security part of its own if he wants one, since a
hand post or a script can still remove the last Author today.

**On his word "(a)"**, GR1f2 can be built from its brief as it stands, every other question (a). Two things change from the
brief:
- **GR1f3 is already built**, on GR1f1's page (`away/GR1f3`, below). It set up the settings page's write pattern and its
  `GET /v1/me/rights` read, so GR1f2 adds its forms to that pattern rather than making it.
- **GR1f2's scenario rows follow GR1f3's**, so GR1f2 should take the next free CS ids after GR1f3's. Its brief places them first,
  but the ids are not fixed until a part is built.

## What was run on this branch

Only GR1f1's one check that was not in its green run: `npm test --workspace packages/glass-shared` (from GR1f1's frozen list), **475
passed**, through `REPO=~/away-cases bash ~/osprey-d246/d246_ns.sh`. This branch adds no code to GR1f1's.

## What the Mac's verifier should look at first

Nothing to verify for GR1f2. Its question goes to the owner in the morning batch.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 in unit DOC2 (`catchup/docs-f`): `away/GR1f3` (it holds GR1f1, GR1f2's report and GR1f3), merged at
`87b3ca559`, **level with origin/main `d0027a2a4`** (GRAPH1b merged). The one conflict, `spec/08_ACCEPTANCE_SCENARIOS.md`, kept
both sides whole: main's Scenarios MP and AC, then Scenario CS under this stream's wider heading.

- None of its own: it is a stop report with no code (its question 6, the last Author grant, waits for the owner). It is carried in the unit for its report only.
- `OspreyFlow_Build/tests/glass_trees`, all of it: **2,068 passed, 24 skipped**.
- `npm run typecheck`: clean.
- The page service's suite (`apps/pages`, vitest, plain `TMPDIR`): **1,530 of 1,533 passed**. The three red ones
  (`pack-trends` TS6, `saved-view` GV3, `view-matrix` GV19) are in no file of this stream, and pass alone (48 of 48): load
  timing. Under the wrapper's dot-named `TMPDIR` the traversal probes fail, as earlier reports found.
- **Fixed:** nothing; nothing was broken.
