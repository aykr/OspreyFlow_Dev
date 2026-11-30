# AD3e2: away report (29 November 2026, overnight away session)

Branch `away/AD3e2`, cut from `away/AD3e1`. Built to `drafts/admin-frame:…/admin_frame/AD3e2.md`. Nothing pushed, merged into
main or rebased. This is the last part of tonight's list.

## What was built

- **Scenario AP's lifecycle rows, written first** (AP38 to AP50, in place after AP37).
  - AP's prose names the new actions. AP7 and AX10 add the `GET /v1/admin/people/rows` read, and AP7's stale "not the
    rows route" is dropped.
  - The `admin` row lists AP1 to AP50, then AX1 to AX15.
- **Disable…** (an enabled person's page links to `&disable=plan`).
  - The plan page reads the list, then `GET …/{id}/disable-plan`, then the scheme.
  - It says React's sentence ("{name} answers for N things…"; N is the plan's own items, sent whole: Q3's reasoning
    applies), and lists the kinds not yet listed.
  - There is one *Transfer to…* select per item. It offers only enabled people who are not service accounts and not the
    person, and who clear the item's marking (`clearsMarking`).
  - **Q1 (a):** a choice left empty is refused on the page, the error summary naming the item, and nothing is sent.
  - *Transfer and disable* makes one `POST …/disable` with exactly `{transfers: [{kind, id, to}]}`, then a `303` and "{name}
    is disabled.". With nothing owned the button is *Confirm disabling*.
  - Refusals come back as the plan again, read afresh:
    - `cannot_disable_yourself` and `locks_out_administrators` in the page's words;
    - `untransferred`, `recipient_refused`, `other_unit` and the withheld refusal in the Conduit's own sentence, as React.
  - **Q2 (a):** 502 `disable_incomplete` says what stands in the page's words and draws the plan again. **The
    identity provider's own error text is not shown** (the fixture plants a host in it; AP42 checks it is absent). This
    follows O-A6 (a)'s reasoning by extension: React shows it.
- **Enable** (a disabled person's page) makes one `POST …/enable` with no body, then a `303` and a banner.
- **Remove…**: `&remove=confirm` shows React's `removalWords`, *Remove the account* and *Keep it*. Confirming makes one
  `DELETE`, then a `303` to People and a banner. It is not offered on Entra ID or for a service account, and its address
  there is the 404 page. `cannot_remove_yourself`, the lock-out and a team's lead are each said in words.
- **Cases with no Author** above the People table, from `GET /v1/admin/people/rows`' `without_author`.
  - React's sentence with its count (Q3 (a): the route sends these cases to the administrator whole, in their own unit),
    then per case a select "Author for {case}" and *Name an Author of {case}*.
  - Each press makes one `PUT /v1/admin/cases/{case}/authors/{account}`, then a `303` and a banner. 409 `has_an_author` is
    said in words.
  - Case and person ids are only in hidden fields and option values, never in the text.
- **Convention 5.** `removalWords` and `clearsMarking` moved to `packages/glass-shared/src/admin/personWords.ts`
  (`removalWords` now takes `{name, username}`). React imports them back and re-exports them. Workspace unit: 4005 passed.
- **The People fixture** models the plan, disable (in the route's order), enable, delete, the rows' `without_author` and
  the author `PUT` with `has_an_author`.
- **The code** is in `server/admin/personLifecycle.ts`, with its words in `server/views/adminLifecycleWords.ts`.
  `people.ts` dispatches to it and adds the person page's links and the no-Author block.
- **Tests**:
  - `admin-person-lifecycle.test.ts` (AP38 to AP50, holding the stub to the package's types);
  - two new keyboard cases: Disable then Enable, and Remove;
  - the People and index scenario tests (AP1 to AP50).

## Red, then green

- Red (`~/osprey-d246/admin/AD3e2-red.log`): `Cannot find module '../../server/views/adminLifecycleWords.js'`.
- Green (`AD3e2-green1.log`): the new file passed 13 of 13 on its first run. After moving the call lists for the rows
  read, all the Admin People tests pass, 72 of 72.

## The checks

`AD3e2-checks.log` and `AD3e2-workspace.log`:
- pages: green but for the known traversal probes (the wrapper's `TMPDIR`).
- lint, typecheck, `no_react_check` and ruff: clean.
- Keyboard: 9 passed. Workspace unit: 4005 passed.
- All of `glass_trees`: 1756 passed, 24 skipped. Words, client-name and pages-setting tests: 538 passed.

## Not done

AD3e3 (reset sign-in, the organisation, guests, the Entra add) was not in tonight's list.

## Questions

None of the owner's kind. For the conductor: the incomplete disable's provider text is withheld by extension of O-A6 (a),
and the transfer refusals show the Conduit's sentence, as React does.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (worktree `~/away-cu-admin`), on the owner's word of 29
November. Nothing pushed, merged into main or rebased.

**For the owner (not decided here).**

1. **An incomplete disable's words depart from the brief.** The brief's question 2 (a) asks for "the React words". The
   page uses a sentence of its own and holds back the identity provider's text, "by extension of O-A6 (a)". O-A6 was
   ruled for a component's failure text. Extending it narrows what an administrator sees compared with React, so it is
   the owner's to confirm. The first report's "None of the owner's kind" understates this.
2. **Recorded, and decided here only within the part's own rule.** The Conduit's transfer refusals name account ids
   (`recipient_refused` begins "`<item>: <account id> is not cleared …`") and item ids (`not_in_plan`). React shows them
   as sent. This page now puts each account id it knows as the person's name, and says `not_in_plan` in its own words
   (finding 2). That follows AP46's own rule (no id in the text), not a new one. If the owner would rather the page said
   none of the Conduit's sentence, that is his to say.

**`away/AD3e2` was checked out in `~/away-admin`.** The overnight session that built it was still running, idle at its
prompt (about 0.3 s of CPU a minute, no child processes, last commit 9 hours earlier). The worktree was clean, so it was
detached (`git -C ~/away-admin switch --detach`) to free the branch, as the owner's word allows. That changes no files.

**Level with main at `ac0fb1d5e`**, through `away/AD3e1`. One conflict, in AP's prose in `spec/08`, resolved keeping
both sides: AD3e2's writes and the catch-up's list of reads, with AD3e2's own reads added (the rows for cases with no
Author; the disable plan and the scheme). AP38 to AP50 still sit inside AP's table.

**Tests and checks**, through `d246_ns.sh` (nice 19); logs in `~/osprey-d246/cu-admin/AD3e2-*.log`:
- acceptance (`admin-person-lifecycle`, `admin-person`, `admin-people-invite`, `admin-people`, `admin-index`): 74
  passed.
- `npm test --workspace apps/pages`: 1311 passed, 3 failed. Two are the known traversal probes; the third is CS61's
  timeout under load.
- typecheck: red on the first run, because of this session's own AX15 edit (a `people` option the test's type did not
  declare). Fixed in `8e764124b`, and now clean. The fix commit `db032f8a9` therefore does not typecheck on its own.
- lint, `no_react_check`, ruff: clean.
- workspace unit run: 4004 passed, 1 failed. The failure was `MatrixView.test.tsx` "pages a long view…", a file no Admin
  part touches. It passed twice when run alone.
- pytest: 878 passed.
- keyboard and scripts off: 20 passed.
- the five checks: all exit 0.

**Findings and fixes**

1. **A choice could transfer the wrong item.**
   - **The defect.** The selects were named by place (`to_1`, `to_2`…). They were matched against the plan read again at
     the post. A plan that changed in between (an item added, or the order changed) gave a choice to another item, and
     after a refusal the old choices were re-selected by place.
   - **Red, `13ca3bf13`.** A new AP40 case reads the page's own field names, reverses the plan, and posts. Board-ferry
     went to the wrong person.
   - **Green, `db032f8a9`.** Each select is named by its item (`to:<kind>:<id>`, `transferField`). The answers kept after
     a refusal are keyed the same way.
2. **A refusal's words could show account and item ids.**
   - The fixture's `recipient_refused` sentence named no id, so AP42 could not see this. The real sentence begins with
     the item's label and the recipient's account id, and `not_in_plan` names items by kind and id.
   - **Red, `13ca3bf13`.** The fixture sends the real sentences.
   - **Green, `db032f8a9`.** Each known account id is put as the person's name, and `not_in_plan` is said in the page's
     own words.
3. **The fixture did what the real Conduit cannot** (rule 15), in three ways, all fixed in `db032f8a9`.
   - After an incomplete disable the transfers stand, so the fresh plan is empty. The fixture kept the old plan, and AP42
     expected three selects. It now empties the plan, and AP42 expects none.
   - A removal of a person Keycloak cannot find is 502 `identity_provider_refused`, not 404.
   - **AD3c's finding, carried here.** A DELETE on the rows path is a person's removal: the fixture's "rows" exclusion was
     dropped. With the real lock-out check modelled, AX15 gives its world a manager, as the real removal needs.
4. **AP45's team-lead refusal had no test.** The row and the title named it, but no case set a lead. It is added in
   `13ca3bf13`. It was shown red by a plant that drops the page's words for `lead_leaves_team`.
5. **Name an Author had no keyboard case, and no *Transfer to…* select was ever operated by keyboard** (rule 13; the
   brief's case 15). Two cases were added in `62f2f83c2`, each shown red by its button taken out of the tab order. The
   People scripts-off twin carries them too, shown red by a script-only button. They are named in AP50's row.
6. **Planted faults on record (rule 15).** The harness (`~/osprey-d246/cu-admin/plant.py`, `plants-AD3e2.json`) planted
   nine faults, and **all 9 went red, each for its stated reason** (`AD3e2-plants.log`):
   - AP40: selects named by place again;
   - AP41: an empty choice sent on;
   - AP42: account ids left in the words;
   - AP44: Remove offered for a service account;
   - AP45: the team-lead refusal drawn as the 502 page;
   - AP49: `/admin` left outside the anti-forgery check;
   - AP50 by keyboard, twice;
   - AP50 with scripts off.

**Still open (the conductor's)**
- `has_an_author` is reachable only from a state the real Conduit never holds. `authorPost` gives the 404 page for any
  case not in `without_author`, so a case that gained an Author since the page was drawn meets the 404 page, not the
  brief's case 12 words. AP47's 409 comes only because the fixture lists `case-moorland` both with and without an Author.
- `other_unit` and the withheld refusal (each "N transferred, and those stand") are not modelled by the fixture, and the
  brief's case 6 names `other_unit`.
- A rows read that fails is silent: the no-Author warning is dropped, and the page says nothing about it.
- A posted account outside the enabled, non-service people gives the 404 page. The real route checks neither, so the page
  narrows what the Conduit allows (it does not widen it).
- The fixture's `nameAuthor` checks `has_an_author` before the case exists, unlike the real route.
- A refused Remove is drawn under the heading "Disable <name>".
