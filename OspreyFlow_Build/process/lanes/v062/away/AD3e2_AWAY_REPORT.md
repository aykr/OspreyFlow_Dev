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
