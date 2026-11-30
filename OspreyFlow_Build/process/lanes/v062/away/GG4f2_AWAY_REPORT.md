# GG4f2: away report (a drawn item's picture on a board, GOV.UK tree)

Away round (D246; the owner's word D295, 28 November 2026). Branch `away/GG4f2`, cut from `away/GG4f1`. Not pushed, not
merged. Built from `slices/GG4f2.md`: the owner's standing (a) (D274) and his ruling on question 3b, SE9g first. SE9g is on
main (`b79164850`), and its check is not repeated in the page. No question was the owner's kind.

## What was built

- **A board reads its pictures once** (`GET .../boards/{id}/pictures`). It shows each as an `<img>` whose `src` is that
  node's own picture route through the page service's `/v1` forwarder
  (`/v1/investigations/{id}/boards/{board_id}/nodes/{node_id}/picture`), with alt text "Picture of {label}", and only for
  the nodes the route names. **The page's server never reads a picture's file.** There is no `data:` address, and nothing
  marks a picture as missing or withheld (rule 3). CSP `img-src 'self'` already allows it.
- **Each of the reader's own drawn items gains "Picture {label}"**, leading to `&picture=<item id>`, a page with two forms:
  - **Upload.** A multipart form (`upload: true` on the page module): the anti-forgery token first, the marking and the note,
    then the file. `upload.ts` reads it under `OSPREY_PAGES_UPLOAD_MAX_BYTES`, refusing a post that is not this form before
    a byte of the file. Then one `PUT .../nodes/{node_id}/picture` sends the file's bytes raw, with `name` (the person's own
    file name, unchanged), `marking` and `source_note` as the only query fields.
  - **Choose.** The board's own image Documents as radios, offered as the React editor offers them, then one `POST` of
    exactly `{"document_id", "marking"}`, with "It is marked at least as the picture already is.". With no image Document
    on the board, the page says "No pictures on this board to choose from." and draws no form.
  - **Each refusal is the page's own sentence:** not a picture, too large (the route's own words), a type that may have
    none, no store, a marking, no note. Another's board or item gets the 404 page. A failure says nothing has changed.
- **`server/conduit.ts` gains a raw body** (`raw: { data, contentType }`): the bytes are copied into a buffer of their own
  and sent unchanged. GG3e reuses it.

Files: `server/boardsPictures.ts` (new), `server/boards.ts`, `server/conduit.ts`, `server/views/boardsWords.ts`,
`tree-govuk/boards.njk`, `FUNCTIONS.yaml` (BD1 to BD77), and `spec/08` (BD63 to BD77 plus a paragraph). Tests:
`test/govuk/boards-pictures.test.ts` (new); `boardsConduit.ts`, which gains the four picture routes in the routes' order
(SE9g's stored-type check included) and records each call's bytes; `keyboard/boards.spec.ts` BK12; and
`scripts-off/boards.spec.ts` BO6.

## Red, then green (through `~/osprey-d246/d246_ns.sh`)

- **Scenario test, red** (`fe30b13ae`). The first reasons: "BD63 names boards-pictures.test.ts but no case of it is titled
  BD63", and "boardsWords.ts does not hold the drawing words 'Picture added to'".
- **Acceptance test, red on GG4f1's page** (`504efddb7`): 13 of 15 fail. Two pass before the build:
  - BD66: today's anti-forgery check refuses a multipart post to a page that takes no upload.
  - BD75: the fixture's own order.
- **BK12 and BO6, red on GG4f1's page.** Run in the throwaway worktree at `away/GG4f1`, both failed.
- **Green** (`5e99a8a85` plus BD74's own case), with the brief's whole check list (`~/boards-tmp/checks.sh` through d246):
  - pytest: 890 passed;
  - lint, typecheck, `no_react_check` and ruff: clean;
  - keyboard and scripts-off: 18 passed;
  - vitest: 1210 passed, and the same two environment probes red (`assetsTraversal`, `foundation`). Both are red on the
    untouched base too (GG4d's report).

## The questions, and what was chosen (standing (a))

1. **Scope:** shown, uploaded, chosen. Icons are left to GG4e's module.
2. **The upload:** a page route that takes it, then one `PUT` with `conduit.ts`'s raw body. It does not go through the
   forwarder's translation, which would answer with JSON.
3. **Shown:** `<img>` through the forwarder, by node, only for the nodes `BoardPictures` names.
   **3b:** SE9g is merged. I relied on it and did not repeat it: the page offers every image Document on the board, and
   the route's `not_a_picture` is said as "That is not one of this board's pictures" (BD69 shows SE9g's refusal arriving).
4. **The file's type:** the name is sent unchanged, and the route's refusal is said in words. The page reads no bytes and
   gives no `accept` hint.
5. **Marking:** the board's `markings` as radios, none chosen. A chosen picture carries the "at least as the picture"
   sentence.
6. **Size:** the page's own limit and the Conduit's 413 are both "That file is larger than the upload limit.". No figure
   is given.
7. **Choosing:** the board's own image Documents, by title, as radios. When there are none, a sentence and no form.
8. **Refusals:** a sentence each.

**Found while building, decided on the brief's word:**

- The word `tooLarge` already existed in GG4a's words (the cap's sentence), so the file's sentence is `fileTooLarge`.
- An upload refused before its fields can be known (the declared size, a stalled body) is a short page, "The picture was not
  added", carrying the reason and a way back. The form cannot be drawn again for a node the page never read.

**The earlier parts' tests, moved where GG4f2 changes the board itself:**

- the board's fifth read (`/pictures`) in GG4a BD9, GG4c BD22, GG4d BD32 and GG4f1 BD58;
- the "Picture {label}" stop in GG4c BD28 and GG4d BD45;
- GG4a's id check, which sets aside `&picture=` link queries as it does change and withdraw.

## What the Mac's verifier should look at first

1. `boards.ts`'s multipart branch and `boardsPictures.ts` `uploadPost`. The token comes first, and a post that is not the
   upload is refused before its file (BD66 and BD70). The `PUT` carries the bytes raw and only three query fields (BD65,
   with its BD77 plants).
2. `picturesView`: the image's address is the node's, never the Document's (BD63 and its plant).
3. `conduit.ts`'s `raw` (BD73): bytes unchanged, the content type named, no JSON header.
4. On the Mac: a real browser fetching the `<img>` through the forwarder, to confirm `X-Content-Type-Options: nosniff`
   reaches it (helmet's default; not asserted here).

## Catch-up, 29 November 2026

Unit BRD1's review, done on 30 November 2026 on branch `catchup/boards`. The branch is **level with origin/main `dfd946fe4`**. It holds `away/GG4f3` and so this part.

- **Renumbered.** GG4e1 (on main) had taken BD48–BD55, so this stream's rows moved up by 8, to BD56–BD101. This part's rows are now BD71–BD85 (`boards-pictures.test.ts`). The numbers in this report above are the old ones: add 8 to any number of BD48 or above.
- **Tests run**, through `d246_ns.sh` at nice 19:
  - the pages vitest suite: every boards file green (two flaky cases outside the unit, green alone);
  - all of `tests/glass_trees`: 2,068 passed;
  - lint, typecheck and the build checks: green;
  - the GOV.UK Playwright suite: 230 passed;
  - the CSP Playwright suite: Chromium all green; WebKit cannot launch on this host.
- **Fixed** (for the whole unit):
  - the merge's eight conflicts (`cbe7005ca`);
  - `conduit.ts`'s deadline call typed for the raw body (`947db2225`);
  - two scenario plants at moved anchors (`947db2225`);
  - GG4e1's picture test, now expecting the board's six reads (`ce1b4a2cd`).

  This part's `raw` on `Call` now sits beside GA1b's `deadline`. The deadline path (`waiting()`) was retyped to take bytes, though no call combines the two.
- `BRD1_UNIT_REPORT.md` has the rest.
