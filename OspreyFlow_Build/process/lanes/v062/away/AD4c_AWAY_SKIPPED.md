# AD4c · away note · skipped: the branch named to merge first does not hold GF1

**Written on 29 November 2026** by the away build session on the server's build account, on branch `away/AD4b`. AD4c was not
started: no `away/AD4c` branch was made, and nothing of it was built.

## Why

The owner's word for AD4c reads: "Branch away/AD4c from away/AD4b, with **away/AD3f2** merged in first (**the frame, GF1**,
built and not on main)." The two names do not agree.

- **`away/AD3f2` does not hold GF1.** It is *Admin › Roles: teams, their lead and their cover* (its report's own title,
  `away/AD3f2:OspreyFlow_Build/process/lanes/v062/away/AD3f2_AWAY_REPORT.md`), cut from `away/AD3f1`.
  - `git merge-base --is-ancestor away/GF1 away/AD3f2` is false.
  - `git grep OSPREY_PAGES_SERVICE_NAME away/AD3f2` (GF1's frame settings) finds nothing.
  - It does not hold `away/AD3w` either, so merging it would bring in a second, unrelated line of Admin work and still no
    frame.
- **GF1 is on its own branch, `away/GF1`.** It was cut from `origin/main` at `ab261230e`, with `away/F2` merged first, and its
  report is at `away/GF1:OspreyFlow_Build/process/lanes/v062/away/GF1_AWAY_REPORT.md`. It holds the frame's four settings
  (`apps/pages/server/config.ts`, `harness/pages_service.py`), which AD4c's brief names as its starting point ("GF1's
  middleware (`res.locals.frame`)", "GF1's environment variables … as that fallback").
- **This session may merge only the `away/` branches the owner named** ("NEVER … merge anything but the named away/
  branches"). `away/GF1` is not named. Merging `away/AD3f2` would follow the words but not their purpose: AD4c would still
  have no frame to feed.

By the session's rule for a part that waits for something not yet available, AD4c is skipped and this note is left.

## What it found, for whoever cuts AD4c

- **`git merge-tree --write-tree away/AD4b away/GF1` does not merge cleanly.** Five files conflict, and they are edits, not
  append-only lists, so the session's "keep both sides whole" rule would not settle them:
  - `OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py`
  - `OspreyFlow_Core/apps/pages/test/govuk/admin-people.test.ts`
  - `OspreyFlow_Core/apps/pages/test/govuk/boards-write.test.ts`
  - `OspreyFlow_Core/apps/pages/test/govuk/boardsServer.ts`
  - `OspreyFlow_Core/apps/pages/test/govuk/keyboard/admin-people.spec.ts`

  GF1 appends the footer's two links to every page's keyboard stops; AD3w's branch changed some of the same pins.
- **The pieces AD4c builds on are ready** on `away/AD4b`:
  - `GET /v1/appearance` with no principal (AD4a1);
  - the logo's route, with `nosniff` and its own policy (AD4a2);
  - `python -m services.api.appearance_admin show --json` for the sign-in renderer (AD4a2);
  - `Reply.type` in the page service's Conduit client (AD4b).
- **One choice of AD4b's that AD4c will meet:** Admin › Themes reads the logo's kind from the logo's own answer
  (`Reply.type`), because the public read tells only the address and the digest. AD4c's header needs no kind.

## What the owner may want to do

One of:
- (a) name `away/GF1` as AD4c's merge, and say how the five conflicts above are to be settled (or that GF1's keyboard pins
  win);
- (b) say that AD3f2 was meant and that something else of it is needed.

AD4e depends on AD4c (its own note: `AD4e_AWAY_SKIPPED.md`).
