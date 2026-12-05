/**
 * Batch 8 (0.7.5; the owner's ruling R50 A): the places in the top bar, by the person's rights, through the kit. The places are the
 * shared table's (`packages/glass-shared/src/shell/places.json`, `placesFor`), and `placesByRole.json` says which each role is
 * offered: `super` holds every place's rights, `analyst` two.
 *
 * **A check, not a slice: this was green from the start** (at d4b06cb82, before anything of batch 8 was built). R50 A asked that a
 * person holding every place's rights see all four places, and an analyst only their own; the frame already drew exactly that, so
 * nothing was built and this file stands as a guard. Shown red once, by hand, with Admin's pages taken out of `server/places.ts`'s
 * `PLACE_PAGES` (B8A1 and B8A3 failed; B8A2 held, as it should), then put back.
 *
 * Which test fails if it is broken (rule 12):
 *  - a place left out of the top bar for a person who holds its rights, or the four out of order       -> B8A1
 *  - a place drawn for an analyst who does not hold its rights (Load data, Admin)                       -> B8A2
 *  - the table and the top bar disagreeing for any role in `placesByRole.json`                          -> B8A3
 *    (since the owner's answer of 5 December 2026, 12:21, point 3: a role's places, and Rules and alerts too where its rights open one of
 *    that section's pages, its Reports pages included, by `server/navSections.json`; the rule itself is `test/kit/nav-sections.test.ts`'s)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";

afterEach(closeAll);
vi.setConfig({ testTimeout: 30_000 });

const ROLES_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "packages", "glass-shared", "src", "shell", "placesByRole.json");
const ROLES = (JSON.parse(readFileSync(ROLES_FILE, "utf8")) as { roles: Record<string, { rights: string[]; places: string[] }> }).roles;
const NAME: Record<string, string> = { glass: "Analyse networks", ingest: "Load data", rules: "Rules and alerts", admin: "Admin" };
const SECTIONS_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "server", "navSections.json");
const RULES_PAGES = (JSON.parse(readFileSync(SECTIONS_FILE, "utf8")) as { sections: { place: string; pages: { checks?: string[] }[] }[] }).sections.find((s) => s.place === "rules")?.pages ?? [];
/** The role's places, and Rules and alerts where its rights open one of that section's pages (`place:rules` being the role's own gate). */
const shownFor = (rights: readonly string[], places: readonly string[]): string[] => {
  const opensRules = RULES_PAGES.some((page) => (page.checks ?? []).every((check) => (check === "place:rules" ? places.includes("rules") : rights.includes(check))));
  return ["glass", "ingest", "rules", "admin"].filter((p) => places.includes(p) || (p === "rules" && opensRules));
};

/** A case's timeline (any signed-in page draws the same top bar), its rights read answered with `rights`. */
const withRights = (rights: readonly string[]): Recording => {
  const base = recording("timeline-days");
  return { ...base, answers: base.answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights: [...rights] } } : a)) };
};

/** The places' words in the top bar: the links of the navigation labelled Places, in order. */
const placesIn = (html: string): string[] => {
  const nav = new JSDOM(html).window.document.querySelector("nav[aria-label='Places']");
  return Array.from(nav?.querySelectorAll("a") ?? []).map((a) => (a.textContent ?? "").trim());
};

const PAGE = "/cases/timeline?case=c-quay";

describe("the places in the top bar (R50 A)", () => {
  it("B8A1: a person holding every place's rights sees Analyse networks, Load data, Rules and alerts and Admin, in that order", async () => {
    const page = await openPage(PAGE, { recording: withRights(ROLES["super"]?.rights ?? []) });
    expect(page.status).toBe(200);
    expect(placesIn(page.html)).toEqual(["Analyse networks", "Load data", "Rules and alerts", "Admin"]);
    await checkPage(page);
  });

  it("B8A2: an analyst sees only their own two: Analyse networks and Rules and alerts", async () => {
    const page = await openPage(PAGE, { recording: withRights(ROLES["analyst"]?.rights ?? []) });
    expect(placesIn(page.html)).toEqual(["Analyse networks", "Rules and alerts"]);
  });

  it("B8A3: for every role in the table, the top bar draws the role's places, and Rules and alerts where it can open a page there, and no other", async () => {
    for (const [role, { rights, places }] of Object.entries(ROLES)) {
      const page = await openPage(PAGE, { recording: withRights(rights) });
      expect(placesIn(page.html), role).toEqual(shownFor(rights, places).map((p) => NAME[p]));
      await closeAll();
    }
  }, 120_000);
});
