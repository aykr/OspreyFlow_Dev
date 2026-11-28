# The boards stream: away report (GG4d, GG4f1, GG4f2, GG4f3)

Away round on the server's build account (D246; the owner's word D295, 28 November 2026), worktree `~/away-boards`. All
four parts are built, each green through `~/osprey-d246/d246_ns.sh` at nice 19, apart from two pre-existing environment
probes. Nothing is pushed or merged, and `main` is untouched. Each part is its own branch, each cut from the one before:

| Part | Branch | Report | What a person can now do on the GOV.UK board page, with no script |
| --- | --- | --- | --- |
| GG4d | `away/GG4d` | `GG4d_AWAY_REPORT.md` | add a drawn item (type, then form), draw a link, change and withdraw one's own item |
| GG4f1 | `away/GG4f1` | `GG4f1_AWAY_REPORT.md` | see each drawn item's watch, and *Looks like a loaded item*; decide *Same* / *Not the same* |
| GG4f2 | `away/GG4f2` | `GG4f2_AWAY_REPORT.md` | see a drawn item's picture; upload one, or choose one of the board's own image Documents |
| GG4f3 | `away/GG4f3` | `GG4f3_AWAY_REPORT.md` | *Promote…* by checkboxes; see *Promotions from this board* |

`away/GG4f3` holds all four. Scenario BD runs to **BD93**, with every row inside BD's own section of `spec/08`. Each part
wrote its rows first and showed them red first (scenario test, acceptance test, and keyboard/scripts-off cases run on the
previous part's page), then green.

## What needs the owner

1. **The line is frozen (your 06:05 ruling: "no new away rounds").** This round ran on D295, as its instructions say. Its
   four branches wait for whatever the line decides after 0.7.0. Nothing here asks to be merged before then.
2. **GG4d's `slices.tsv` row** is proposed at the end of `slices/GG4d.md`. `slices.tsv` itself was not edited. GG4f1 to
   GG4f3 already have rows, and their brief paths are unchanged.
3. **Scope a user would see (your call, recommendation (a) for each):**
   - (a) a later page part that offers a **source document** on GG4d's add and change forms, chosen from the board's own
     Documents as the React editor does (GG4b's read-time check already withholds it);
   - (a) the **backlog row** in `GG4f1_AWAY_REPORT.md` question 9: `may_draw` should ask the Editor level the drawing
     routes ask (a Conduit amendment under ADR-152 decision 11, its access case first);
   - (a) for sturdiness, a **Conduit-side guarantee** that no route words the deployment's highest marking to a reader. The
     page's `unnamed()` (GG4f3) rewrites the two phrasings it knows; a new phrasing would get through. This is a security
     hardening, so it is the owner's to rule; the page already meets your Q8b ruling for every phrasing the Conduit uses
     today.
4. **No decision record, key, permission or guarded file was touched.** Neither Makefile, nor `ci.yml`, `06_DECISIONS.md`,
   `ADR_RESERVATIONS.md`, `osprey.yaml`, `data/`, `pageList.ts` or `routes.yaml` changed. No diff file was needed.

## What changed in the earlier parts' tests, and why

Each later part changes the board page itself, so the earlier parts' **pins of that page** moved with it. No row's
behaviour changed.

- **The board's reads per render** went from 1 to 6: GG4f1's matches, drawn watches and `/v1/me`, GG4f2's pictures, and
  GG4f3's promotions. GG4a's BD9 sentence says so.
- **The drawn table's fifth column**, "Watched". BD3's sentence and the scenario test's no-source pin now name five
  columns, still with no source.
- **The board page's tab order** gains drawing's stops, and its **headings** gain the matches and the promotions parts.
- **GG4a's "no item id on the page" check** sets aside the change, withdraw and picture links' `href`, as it already set
  aside GG4c's form fields. GG4d's ruling Q5 (a) puts ids in a link's query.
- **GG4a's census.** `may_promote` became drawn. `items`, `Board.created_by` and `asserted_by` stay "left out" of the
  tables' census, which is drawn for a reader who may not draw; BD32 proves what they offer.

## Two words changed, to get past rules the repository already has

- GG4f1's tag says "Suggested, not **yet decided**", not "not confirmed": `test_copy_says_no_client.py` bans "not
  confirmed".
- GG4d's note sentence ends "…comes from." with a full stop, as the React editor's does: the build test's bare-import
  heuristic read `from"` as an import.

## The environment

Two vitest probes are red **on the untouched base `b79164850` too**, inside the D246 namespace:
`test/server/assetsTraversal.test.ts` "the probe is red against a route that filters by type and hash and nothing else",
and `test/server/foundation.test.ts` "the traversal probe is red against a route that joins the decoded path". GG5a's away
logs show the same. They are not this stream's, and the Mac's run should be green on them. `graphify` is not on this
account's PATH, so `graphify update .` was not run.

## For the Mac's verifier, first

1. Each part's **write bodies are built from named fields**, never `req.body`. The scenario test greps for `itemBody(`,
   `linkBody(` and `json: changed`; GG4f1's three named fields; GG4f2's raw `PUT`; GG4f3's `item_ids`.
2. **Rule 3 on every new read.** The page filters nothing after an answer. A picture, a watch, a promotion or a suggestion
   the route withholds leaves no sign. Each "could not be read" part says so, and the rest of the board is still drawn
   (rule 2).
3. **GG4f2's upload path:** `upload: true` on the page module, the token first, refusal before the file, one raw `PUT`.
4. **GG4f3's `unnamed()`** (item 3 above).
5. Then each part's own "look at first" list, in its report.
