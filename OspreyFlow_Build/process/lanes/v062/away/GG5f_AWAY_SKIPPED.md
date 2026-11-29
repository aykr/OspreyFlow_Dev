# GG5f skipped (29 November 2026, away build session in `~/away-misc`)

**GG5f, the graph drawn over the map on the GOV.UK pages, was not started.** Branch `away/GG5f`, made from `origin/main`
(`a76e0d067`, after `git fetch origin`), holds this note only. Nothing was merged into it.

## Why

The brief (`OspreyFlow_Build/process/lanes/v062/slices/GG5f.md` on main) says "It needs GG5b (the map module) and GG2b (the graph module
drawing a saved view) built", and its first question is what **replaces GG5b's circles on the case map**: the case map page itself.

- **The case map page is GG5b2's, and GG5b2 is not built.** `away/GG5b2`'s report (`308cbff35`, 11:28) says "stopped, GG2b and GG2d are
  not merged". At 15:31 another session merged `away/GG2g4` into `away/GG5b2` (`fb4cd0beb`, "the owner's exception of 29 November
  2026") and holds it checked out in `~/away-map`: GG5b2 is being built now, by someone else, with no report of a build yet.
- **`away/GG5e2`, the branch named for this part, holds no map page**: its report (`374201014`) is "stopped before building … Nothing was
  built; this branch holds this report only", because GG5e1 and GG5d are not built; and those are stopped on GG5b2, GG5c.
- None of GG5b2, GG5c, GG5d, GG5e1 or GG5e2 is on `origin/main`.

Merging `away/GG5e2` and `away/GG2g4` would give this part the map module (GG5b1) and the graph spine, but no page to draw the graph
on, and building the case map page here would be GG5b2's work, done twice and beside a session that is doing it.

## What it waits for

GG5b2 built and reported (the case map page with its circles and places table); then, as the brief says, WS4b merged (decision 9) and
the owner's WS4b questions 1 (the look), 2 (WebGL 2), 3 (a marker's fixed size) and 8 (the budget).
