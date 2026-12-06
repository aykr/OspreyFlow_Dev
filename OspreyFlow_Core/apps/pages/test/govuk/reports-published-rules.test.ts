/**
 * Reports › Published against the UX rows (0.7.5 batch 4, slice R2; REQ-072; FC12 and R124: the published dossiers, in place of the
 * published packs). Through the kit: the page opened against `test/recorded/reports-published.json`, every state through `checkPage`
 * and `checkForms`, every link taken with scripts off.
 *
 * Which test fails if a row is broken:
 *  - a state that breaks an every-page or a review rule (a published report's read and withdrawal among them), or the
 *    template not on the design system's components                                                                   -> RPB1
 *  - a refusal for want of `read_reports` said as not found, or the right not named (REQ-044)                           -> RPB2
 *  - a case not there, or a dossier or report never published, said as anything but not found (rule 3)                  -> RPB3
 *  - no publication said with no next step and its link (REQ-040)                                                       -> RPB4
 *  - the withdrawal's problem not in a summary linked to the field, or the field without its own message (REQ-008)      -> RPB5
 *  - the places missing, Packs drawn (R124), or a link that does not work with scripts off                              -> RPB6
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { checkForms } from "../support/formRules.js";
import { emptyNext, isNotFound, reportsPlaces, rightRefusal } from "../support/reportsRules.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const REC = "reports-published";
const list = (c = "case-estuary"): string => `/reports/published?case=${c}`;
const one = (dossier: string, c = "case-estuary"): string => `/reports/published?case=${c}&dossier=${dossier}`;
const report = (r: string, c = "case-estuary"): string => `/reports/published?case=${c}&report=${r}`;

afterEach(closeAll);

async function keeps(page: Pick<OpenedPage, "html" | "url">): Promise<void> {
  await checkPage(page);
  checkForms(page);
}

/** Each link of the error summary, and whether the field it goes to says its own message. */
function summaryLinks(html: string): { href: string; fieldSays: boolean }[] {
  const dom = new JSDOM(html);
  try {
    const doc = dom.window.document;
    return Array.from(doc.querySelectorAll("main .govuk-error-summary a[href^='#']")).map((a) => {
      const href = a.getAttribute("href") ?? "";
      const field = doc.getElementById(href.slice(1));
      const said = (field?.getAttribute("aria-describedby") ?? "").split(/\s+/).map((id) => doc.getElementById(id)).some((el) => el !== null && /-error$/.test(el.id) && (el.textContent ?? "").trim() !== "");
      return { href, fieldSays: said };
    });
  } finally {
    dom.window.close();
  }
}

describe("Reports › Published against the UX rows (batch 4, R2; FC12, R124)", () => {
  it("RPB1: every state keeps the every-page and review rules, on the design system's components in views/", async () => {
    for (const path of [list(), list("case-quiet"), list("case-locked"), one("d-estuary"), `${one("d-estuary")}&withdraw=2`, report("r-estuary"), `${report("r-estuary")}&withdraw=3`]) {
      await keeps(await openPage(path, { recording: REC }));
    }
    const form = await openPage(`${one("d-estuary")}&withdraw=2`, { recording: REC });
    const wrong = await submit(form, { button: "Withdraw from Published" }, { reason: "" });
    expect(wrong.status).toBe(400);
    await keeps(wrong);
    expect(existsSync(join(PAGES_DIR, "views", "published.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "published.njk"))).toBe(false);
  }, 30_000);

  it("RPB2: a reader without the right to read reports is told the right by name and to ask an administrator", async () => {
    const page = await openPage(list("case-locked"), { recording: REC });
    expect(page.status).toBe(403);
    expect(rightRefusal(page.html, "Read reports")).toBe(true);
  });

  it("RPB3: a case that is not there, and a dossier or a report never published, stay the one not-found page", async () => {
    for (const path of [list("case-gone"), one("d-never"), report("r-estuary-draft")]) {
      const page = await openPage(path, { recording: REC });
      expect(page.status, path).toBe(404);
      expect(isNotFound(page.html), path).toBe(true);
    }
  });

  it("RPB4: no publication says what to do next, linked: the case's dossiers, where a closed one is published", async () => {
    const page = await openPage(list("case-quiet"), { recording: REC });
    expect(emptyNext(page.html, "No dossier has been published in this case yet.")).toBe("/cases/dossiers?case=case-quiet");
  });

  it("RPB5: the withdrawal's problem is in a summary, linked to its field, and the field says its own", async () => {
    const form = await openPage(`${one("d-estuary")}&withdraw=2`, { recording: REC });
    const wrong = await submit(form, { button: "Withdraw from Published" }, { reason: "" });
    expect(summaryLinks(wrong.html)).toEqual([{ href: "#reason", fieldSays: true }]);
  });

  it("RPB6: the places are drawn with no Packs, and a published dossier opens from its link, with scripts off", async () => {
    const page = await openPage(list(), { recording: REC });
    expect(reportsPlaces(page.html).map((p) => [p.text, p.href])).toEqual([
      ["Figures", "/reports?case=case-estuary"],
      ["Trends", "/reports/trends?case=case-estuary"],
      ["Published", null],
      ["Data feeds", "/reports/data-feeds?case=case-estuary"],
      ["Dashboards", "/reports/dashboards?case=case-estuary"], // merged with the dashboards builder: its place, last
    ]);
    const opened = await follow(page, "The ferry carries the parcels");
    expect(opened.status).toBe(200);
    expect(opened.text).toContain("Dossier · Version 2 · Published, so frozen");
    const back = await follow(opened, "Back to Published");
    expect(back.url).toBe(list());
  });
});
