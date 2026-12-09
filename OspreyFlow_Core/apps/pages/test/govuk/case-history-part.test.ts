/**
 * The History seam for Case settings (B3's FE11; B5's reply of 6 December 2026, 15:41): FS7's section is one read and one partial, so
 * Case settings includes the History the page draws, with no second reader and no second copy of the access logic.
 *
 *  - `readCaseHistory(conduit, caseId, kind, { mayRestore, hrefFor })` (`server/caseHistoryAll.ts`) makes the one `GET …/case-history`,
 *    reads it with `historyOf`, and answers the section's view, or the right, ended, unreadable or not-found answer;
 *  - `views/case-history-part.njk`'s `caseHistoryPart(view, words, { heading })` draws it: under the page's own `<h1>` (heading 1), or
 *    under `<h2 id="history">` where it is included (heading 2).
 *
 * Which test fails if the seam is broken (rule 12):
 *  - a second read, or the filters linked anywhere but where the includer says                                   -> HS1
 *  - Restore offered where the includer says it may not be, or its words changed                                 -> HS1
 *  - a refusal answered as an empty History (rule 2), or the right not named                                    -> HS2
 *  - the partial not drawn under the heading asked for, or the History page changed by the factoring            -> HS3
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import nunjucks from "nunjucks";
import { afterEach, describe, expect, it } from "vitest";

import { readCaseHistory } from "../../server/caseHistoryAll.js";
import type { Conduit } from "../../server/conduit.js";
import { DEFAULT_PACK, packTemplateFolders } from "../../server/pack.js";
import { CASE_HISTORY_WORDS } from "../../server/views/caseHistoryAllWords.js";
import { bearer } from "../support/studioWorld.js";
import { CASE, dossiersConduit } from "./dossiersConduit.js";
import type { DossiersConduit } from "./dossiersConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const env = new nunjucks.Environment(
  new nunjucks.FileSystemLoader([join(PAGES_DIR, "views"), ...packTemplateFolders(DEFAULT_PACK), join(PAGES_DIR, "tree-govuk")], { noCache: true }),
  { autoescape: true },
);
const conduits: DossiersConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

/** The person's Conduit over the fixture, as `conduit.ts` would make it: one call, its answer read as JSON. */
async function conduitAs(as: string): Promise<{ conduit: Conduit; fixture: DossiersConduit }> {
  const token = bearer();
  const fixture = await dossiersConduit([{ token, key: as }]);
  conduits.push(fixture);
  const conduit: Conduit = async (call) => {
    const res = await fetch(`${fixture.url}${call.path}`, { method: call.method ?? "GET", headers: { authorization: `Bearer ${token}` } });
    const text = await res.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: res.status, json, text } as Awaited<ReturnType<Conduit>>;
  };
  return { conduit, fixture };
}

const settingsHref = (kind: string | undefined): string => `/cases?case=${CASE}&settings=1${kind === undefined ? "" : `&kind=${kind}`}#history`;
const part = (view: unknown, heading: 1 | 2): string =>
  env.renderString(`{% from "case-history-part.njk" import caseHistoryPart %}{{ caseHistoryPart(view, words, { heading: heading }) }}`, {
    view, words: CASE_HISTORY_WORDS, heading,
  });

describe("the History seam for Case settings", () => {
  it("HS1: one read; the filters link where the includer says; Restore only where it may be offered", async () => {
    const { conduit, fixture } = await conduitAs("alex");
    fixture.calls.splice(0);
    const read = await readCaseHistory(conduit, CASE, "case_step", { mayRestore: false, hrefFor: settingsHref });
    expect(fixture.calls.map((c) => `${c.method} ${c.url}`)).toEqual([`GET /v1/investigations/${CASE}/case-history`]);
    expect(read.kind).toBe("history");
    if (read.kind !== "history") return;
    expect(read.filters.map((f) => [f.text, f.href, f.current])).toEqual([
      ["All (13)", settingsHref(undefined), false],
      ["Case steps (3)", settingsHref("case_step"), true],
      ["Dossiers (6)", settingsHref("dossier"), false],
      ["Data (2)", settingsHref("data"), false],
      ["Case (2)", settingsHref("case"), false],
    ]);
    expect(read.rows.every((r) => r.kind === "case_step")).toBe(true);
    expect(read.rows.some((r) => r.restoreHref !== undefined)).toBe(false);
    const may = await readCaseHistory(conduit, CASE, undefined, { mayRestore: async () => true, hrefFor: settingsHref });
    expect(may.kind === "history" && may.rows.some((r) => r.restoreHref !== undefined)).toBe(true);
  });

  it("HS2: a reader without the right is told the right, never an empty History", async () => {
    const { conduit } = await conduitAs("reports");
    const read = await readCaseHistory(conduit, CASE, undefined, { mayRestore: false, hrefFor: settingsHref });
    expect(read).toEqual({ kind: "right", status: 403, said: CASE_HISTORY_WORDS.rightNeeded("investigate") });
  });

  it("HS3: the partial under <h2 id=\"history\"> where included, and the table and tabs as the History page draws them", async () => {
    const { conduit } = await conduitAs("alex");
    const read = await readCaseHistory(conduit, CASE, undefined, { mayRestore: true, hrefFor: settingsHref });
    const doc = new JSDOM(part(read, 2)).window.document;
    const h2 = doc.querySelector("h2");
    expect([h2?.id, h2?.textContent]).toEqual(["history", "History"]);
    expect(doc.querySelectorAll("h1").length).toBe(0);
    expect(doc.querySelectorAll("#history-table tbody tr").length).toBe(13);
    expect(Array.from(doc.querySelectorAll('nav[aria-label="Kinds of change"] a')).map((a) => a.getAttribute("href"))).toContain(settingsHref("data"));
    const refused = new JSDOM(part({ kind: "right", status: 403, said: "You need the right to investigate." }, 2)).window.document;
    expect([refused.querySelector("h2")?.id, refused.body.textContent]).toEqual(["history", expect.stringContaining("You need the right to investigate.")]);
    // At heading 1 the page draws its own <h1>: the partial draws none.
    expect(new JSDOM(part(read, 1)).window.document.querySelectorAll("h1, h2").length).toBe(0);
  });
});
