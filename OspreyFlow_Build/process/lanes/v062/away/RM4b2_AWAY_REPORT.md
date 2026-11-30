# RM4b2 — an influencer written by form; connection strength closes: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning. This session resumed after a
restart at RM2a2. Branch `away/RM4b2`, cut from `away/RM4b1`. Brief:
`drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/RM4b2.md`, its questions (a).

## What was built

On `/connection-strength` (RM4a's page), "Add an influencer" is a form in steps that needs no script.

**Entry links.** It opens from two links:
- "Add an influencer to a new version", in the installation set's section, drawn for a holder of `manage_strength_influencers`;
- "Add an influencer to this case", under the override form, drawn for the case's Author.

**Steps 1 to 4** are each a GET form. What has been chosen so far travels in the address and in hidden fields, and the page keeps
nothing between requests (Q1 (a)).
1. "Label in the legend" (1 to 80 characters), then "What triggers it": "A kind of record", "Dataset it is in" or "Always: these
   are direct links".
2. For a record, "Kind of record" (radios of the ontology's entity types).
3. "Its property" (radios of the type's properties).
4. The trigger's values and the link types:
   - for an enumerated property, its values as checkboxes; otherwise a text area, one value on each line, at most 20;
   - for a dataset, checkboxes of the datasets the reader's own cases read;
   - "Link types it changes": the ontology's non-system link types and "A pair linked through a shared value";
   - "How it changes the strength": the four changes, in the brief's words.

**Step 5** is a POST, "Add this influencer":
- the size, labelled for the chosen change; "No stronger than its stored weight" asks no size and sends 0;
- for a new version, "The new version" (the set in force plus this one, in words), "How strength is worked out", "How
  shared-attribute rarity is measured" and "Why, in words, for the approver";
- for the case, "This case's own influencers, once it is added".

**The last POST is checked whole again**, against reads made afresh for it:
- the target's read comes first, so the route decides who may write: the history read for a new version, the case read and its
  `can_override` for the case;
- then `GET /v1/ontology`, and `GET /v1/investigations` for a dataset trigger;
- a choice the reads do not offer, posted by hand, is the unknown path's page, and nothing is sent;
- a bound broken is the error summary, and nothing is sent.

**What is sent:**
- **A new version:** `POST /v1/strength-influencers` with the version in force's influencers exactly as the history read sent them,
  plus this one; the composition and rarity measure (the in-force version's are pre-checked; "As the installation chooses" sends
  null); and the words. A 303 says "Proposed. It changes nothing until a second person who holds the right approves it."
- **The case:** RM4a's `PUT`, with the case's own added influencers, switch-offs, composition and words exactly as read, plus this one.
- **Refusals:**
  - 409 is "A version is already waiting for a second person: decide it first.";
  - 422 `influencer_refused` is said against its row in the route's words;
  - the history read's refusal is the unknown path's page;
  - a non-Author is the level's sentence.
- **The influencer's id** is made from its label, as React's `slug` makes it, and kept distinct from the ids it joins.

**The row's route:** `connection-strength` is routed at `/connection-strength`. The CN check now requires that route, and its plant
(the route emptied) is red. `test_tree_parity.py`'s pin of the routed rows now holds connection-strength.

**Goldens:** `strength_routes.py` gains:
- the real `get_ontology_route` and `list_investigations` over a synthetic ontology (three kinds of record, the Payment's `method`
  an enumeration; the world "narrow" without Vehicle);
- each case reading its own dataset (the older case a ledger extract);
- `MemoryInfluencers.propose`, which models the real store's refusal of a second waiting version;
- seven readers: `set-proposer`, `set-proposer-2`, `set-proposer-3`, `set-narrow`, `strength-adder`, `strength-adder-old`, and the
  engineer's history read.

**Scenario:** CN22 to CN34, inside CN after CN21.

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/connection-strength-form.test.ts`): **12 failed, 1 passed**.
  CN32 passed from the start, because the token check is the service's own.
- After the page: 11 of 13 passed. CN33 (the row not yet routed) and CN34 (CNK3 and CNO3 not yet written) stayed red until the row and
  the specs were done.
- Green:
  - `connection-strength-form.test.ts` **13/13**;
  - keyboard and scripts off **6/6** (CNK1–3, CNO1–3);
  - the CN check 25/25 (the "route emptied" plant red);
  - the goldens checks (the form's clean case and both plants red).
- The fuller run:
  - pages suite **1,461 of 1,464**. Two failures are the pre-existing traversal probes. The third is `case-views.test.ts` CS61, which
    timed out at 5,012 ms under the run's load and passes alone (23/23 rerun). It is untouched by this part.
  - lint, typecheck, no-React and ruff clean;
  - pytest (the brief's list and all of `tests/glass_trees`) **2,560 passed, 24 skipped**;
  - `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | 1 → CN22; 2 → CN23; 3 → CN24 (also a size that is no number, and 31 link types at the detail step); 4 → CN25; 5 → CN26; 6 → CN27; 7 → CN28 (its plant's source, another reader's ontology holding Vehicle, is asserted); 8 → CN29; 9 → CN30; 10 → CN31; 11 → CN32; 12 → CN33 and the CN check; 13 → CN34, CNK3 (each step by keyboard, a proposal) and CNO3 (by forms alone, a case addition). |
| A test proves the real call site | The 409 is the real route's handler over the store's `propose` refusal. The 422 is the real `check_influencers` refusing the case's own `OLD_LINK`. The listing is the real `list_investigations`. The ontology is the real `get_ontology_route`. The form goldens check is shown red twice: a store with no version waiting (its `propose` then takes a second), and the reader given the other case (the listing then names the ledger extract). |
| Every read has an access-control case | Ontology: CN28. Datasets: CN29. The history (a non-holder): CN30. The case (a non-Author): CN30. The token: CN32. |
| A refused read is the 404 page byte for byte | CN28, CN29 and CN30 compare with `/nothing-is-served-here`, the token and nonce masked. |
| A hidden item and a missing item answer alike | A dataset not held and a type not declared both take the "not offered" path, the same 404. No test posts a dataset id that exists nowhere (a gap below). |
| Citations moved | `app.py`: `/v1/ontology` :9385 → **:9420**; the propose route :16035 → **:16080**. Unmoved: `StrengthPanel.tsx:5-6`, `:84`; `strength.py:65`, `:66`, `:70-71`, `:73`, `:78`, `:98`, `:118-132`, `:187-200`, `:250`; `strength_influencers.py:262-266`; `App.tsx:2250`. **Wrong:** "the datasets the reader holds" from `/v1/me` (case 8). `MeResponse` carries no datasets (`app.py:20713-20724`), so the form offers the datasets of the reader's own cases from `GET /v1/investigations`, as the person (finding 1). |
| New folder-walking test | None. The CN check's scan row is proposed again (`scan_rows/RM4b2.tsv`). |
| Fixed port | None. |
| Scenario placement | CN22–CN34 are inside CN, after CN21. |

**Findings and fixes**
1. **`/v1/me` names no dataset** (case 8's citation). The person's datasets come from the case listing, as the person. The access case
   is unchanged: only those are offered, and another posted by hand is refused. A dataset trigger names dataset ids (what
   `principal.datasets` holds, ADR-099); the page shows their names.
2. **Case 7's "a reader whose case model lacks a type".** The brief's read is `GET /v1/ontology`, which is deployment-wide, not per
   case. The page offers exactly what that read answers as the person. The golden world "narrow" is an ontology without Vehicle, so a
   case model narrower than the ontology is not modelled. React's panel takes its link types from the case's link types where read
   (`App.tsx:729-731`); this page takes the ontology's, as the brief says, since `check_influencers` accepts only the ontology's
   declared types.
3. **CN28's first wording repeated "a 404 with the very same page as a path nothing serves"**, so the prose check's refusal plant no
   longer bit. It was reworded; the plant is red again.
4. Each step's errors are drawn only once that step has been posted (`stage`). On the last post, every step is checked as if posted.

## Gaps in a test (listed, not built)

- No test posts a dataset id that exists nowhere; the page sends it down the same path as CN29's.
- The SHARED_VALUE rule's sentence (a record trigger, or a change other than add) has no page case. The route's own schema refuses the
  same, and the page's check is a convenience before it.
- The 401 and 502 branches of the form's reads have no case. They are RM4a's own shape.
- Composition and rarity chosen on a new version: only "As the installation chooses" is sent in a test.

## What was not done

Nothing in the brief was left out. Editing or removing an influencer in place is out of scope.

## Questions

None of the owner's kind.

## Diffs for the owner

None.
