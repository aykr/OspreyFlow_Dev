/**
 * Adding a site plan asks for the case's Editor level before the form (0.7.5 batch 7; batch 6's review W3: "the add page checks the right
 * `edit_graph` but not the case's Editor level, which the upload route also needs (`services/api/app.py`, `InvestigationEditorDep`). A
 * Viewer holding the right fills the form and is refused only after the upload"). The page reads the person's own level from their case
 * list (`GET /v1/investigations`, as `viewResolution.ts` and `search.ts` do) and says first what is missing (REQ-044). The Conduit still
 * refuses the upload all the same; the page decides nothing that matters to access, it only says it sooner.
 *
 * Which test fails if it is broken (rule 12):
 *  - a Viewer holding `edit_graph` offered the form, or not told the level is missing, or told "Page not found"   -> SE1
 *  - an Editor holding the right no longer offered the form                                                     -> SE2
 *  - a case missing from the reader's list offered the form                                                      -> SE3
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { SITE_ADD_WORDS } from "../../server/views/batch6SitesWords.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";

afterEach(closeAll);

const ADD = "/cases/sites?case=c-harbour&add=1";
const doc = (html: string): Document => new JSDOM(html).window.document;
const mainText = (html: string): string => (doc(html).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();

/** Batch 6's add-page recording (the reader holds `edit_graph`), with the reader's case list giving them `level` on c-harbour. */
function withLevel(level: "viewer" | "editor" | "absent"): Recording {
  const base = recording("sites-add");
  const rows = level === "absent" ? [] : [{ id: "c-harbour", name: "Harbour watch", level, created_at: "2026-08-01T09:00:00Z", created_by: "acct-senior", domains: [], tab_hidden: false, datasets: [], dataset_ids: [] }];
  return { about: `${base.about ?? ""} The reader's level on c-harbour: ${level}.`, answers: [...base.answers.filter((a) => a.request !== "GET /v1/investigations"), { request: "GET /v1/investigations", status: 200, body: rows }] };
}

describe("adding a site plan needs the Editor level, said before the form (batch 6's review W3)", () => {
  it("SE1: a Viewer holding the right is told the Editor level is needed and who gives it, with no form", async () => {
    const page = await openPage(ADD, { recording: withLevel("viewer") });
    expect(page.status).toBe(403);
    await checkPage(page);
    expect(mainText(page.html)).toContain(SITE_ADD_WORDS.needsEditor);
    expect(mainText(page.html)).not.toMatch(/page not found/i);
    expect(doc(page.html).querySelector("main form")).toBeNull();
    expect(page.calls).toContain("GET /v1/investigations");
  }, 30_000);

  it("SE2: an Editor holding the right is offered the form", async () => {
    const page = await openPage(ADD, { recording: withLevel("editor") });
    expect(page.status).toBe(200);
    // B2 FE8: the add page is step 1 of Add a site, the name and the marking; the upload is step 2's.
    expect(doc(page.html).querySelector("main form input[name='action'][value='named']")).not.toBeNull();
  }, 30_000);

  it("SE3: a case that is not in the reader's list is not offered the form either", async () => {
    const page = await openPage(ADD, { recording: withLevel("absent") });
    expect(page.status).toBe(403);
    expect(doc(page.html).querySelector("main form")).toBeNull();
  }, 30_000);
});
