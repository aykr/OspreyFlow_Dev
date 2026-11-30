# Slice AD4d · AD4 · (optional) Admin › Themes in the React workspace, and the workspace reading `GET /v1/appearance`: proposed not to be cut (a draft)

**Status: a draft, not ruled.** Written on 29 November 2026 by an away drafting session on the server's build account
(worktree `~/away-dthemes`, branch `drafts/themes-assess`, cut at `cb78fbec1`). No row in `slices.tsv`. **Re-read every
citation before cutting.** **Size S, if cut.** The gap paper's AD4d (§4: "new, optional … Not needed for the GOV.UK tree").
**This is the one React part in stream T**, so under the owner's ruling of 28 November (about 12:10 UTC, item 6, "every
brief written from now builds the GOV.UK page only") it could only ever be a default twin for 0.7.5.

- **Build id:** AD4. **After:** AD4a2 and AD4c, if cut.
- **The recommendation is that it is not cut** (question 1 (a)). What follows is the part's shape, should the owner want it.

## Why it is proposed not to be cut (read first)

- **On a default deployment nothing draws these settings.** The workspace draws the organisation, the service name, the
  phase banner and the footer only inside the GOV.UK branch of its frame (`apps/workspace/src/brand/BrandFrame.tsx:91-108`:
  `GovukHeader` with `governmentHeaderNames`, `PhaseBanner`, `GovukFooter`); no other file of the workspace reads
  `serviceName` (a search outside `brand/govuk/` and the tests finds only that line). A Themes screen on a default
  deployment would change nothing anyone sees.
- **On a GOV.UK deployment the React workspace is gone in 0.7.0.** The release needs the GOV.UK tree complete (the owner,
  28 November, item 1), and a GOV.UK deployment whose tree is complete renders no workspace (ADR-152 Amendment 1, I22;
  `harness/pages_service.py:80-83`). So the workspace's GOV.UK look never stands beside Admin's settings in 0.7.0, and its
  reading `/deployment.json` (`apps/workspace/src/auth/oidcConfig.ts:126`, `:149`, `:178`) stays correct for the one
  look that remains.
- **Decision 14's sentence "pages and the React workspace both read that route"** is then met for the front end that
  exists; Amendment 6 point 7 keeps `/deployment.json`'s section "until both front ends read the route", which, with the
  workspace's GOV.UK look retired (Amendment 4 item 8), is never needed again for a GOV.UK deployment.

## What (only if cut)

1. **The workspace reads `GET /v1/appearance`** at start in place of `/deployment.json`'s `appearance` section, falling
   back to that section when the route does not answer (as AD4c's fallback), with `readAppearance`'s strict reading
   (`oidcConfig.ts:149`) applied to the route's body.
2. **A Themes section** in `apps/workspace/src/admin/sections.json` (group Running, after Maps, right
   `administer_system`, `screen` `admin/sections/Themes.tsx`), its screen in `AdminPlace.tsx`'s `SCREENS` (:56), the same
   fields, facts and sentences as AD4b, calling the same routes.
3. Acceptance as AD4b's table, on the Default tree's harness: an access case for the section's read (hidden without the
   right is an offer; the Conduit's refusal the control) and for every write; `keyboard.spec.ts` gains its steps (rule 13).

## Questions (the proposal first)

1. **(owner) Whether AD4d is cut at all.** (a) **Not cut, and not listed as a 0.7.5 twin**, for the two reasons above;
   if the default look ever draws these settings, the part is drafted then. (b) Cut for 0.7.5 as a default twin, its row
   after AD4c. (c) Cut for 0.7.0: against the ruling of 28 November, item 6.

## What exists today (read at `cb78fbec1`)

`apps/workspace/src/admin/sections.json:19-27` (Running: Operations, System, Models, Maps); `AdminPlace.tsx:15`, `:52`,
`:56`; `BrandFrame.tsx:91-108`; `oidcConfig.ts:126-178`; `main.tsx:35`.

## Where its scenario goes

Only if cut: rows in Scenario TH marked "Default tree".

## Out of scope

Everything in 0.7.0 under (a).
