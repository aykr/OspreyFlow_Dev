/**
 * Packs against the UX rows (0.7.5 batch 4, slice R3; REQ-072 read as batch 3 read it: every rule the review raised, with the every-page
 * rows), and the pack's way to its trends shown together. Through the kit: the page opened against `test/recorded/reports-packs.json`,
 * every state through `checkPage` (`checkPageWithGroups` where a group of radios is in error) and `checkForms`, its forms and links taken
 * with scripts off.
 *
 * Which test fails if a row is broken:
 *  - a state that breaks an every-page or a review rule (one main button a form, the pack's buttons and fields, a legend for each group
 *    of choices, no internal name), or the template not on the pack                                                       -> RPK1
 *  - a refusal for want of `record_assessment` said as not found, or the right not named (REQ-044)                          -> RPK2
 *  - a case not there said as anything but not found (rule 3)                                                               -> RPK3
 *  - an empty list, an empty pack, an empty choice or no version said with no next step and its link (REQ-040)              -> RPK4
 *  - a problem not in a summary linked to its field, or the field without its own message (REQ-008)                         -> RPK5
 *  - a pack holding a trend with no link to its trends shown together, or a pack with none linked to an empty page         -> RPK6
 *  - the places missing, or a form or a link that does not work with scripts off                                            -> RPK7
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { checkForms, checkPageWithGroups } from "../support/formRules.js";
import { emptyNext, isNotFound, reportsPlaces, rightRefusal } from "../support/reportsRules.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const REC = "reports-packs";
const list = (c = "case-estuary"): string => `/packs?case=${c}`;
const pack = (p: string, more = "", c = "case-estuary"): string => `/packs?case=${c}&pack=${p}${more}`;

afterEach(closeAll);

async function keeps(page: Pick<OpenedPage, "html" | "url">): Promise<void> {
  await checkPageWithGroups(page);
  checkForms(page);
}

/** Each link of the error summary, and whether the field it goes to (or its group's fieldset) says its own message. */
function summaryLinks(html: string): { href: string; fieldSays: boolean }[] {
  const dom = new JSDOM(html);
  try {
    const doc = dom.window.document;
    const says = (el: Element | null | undefined): boolean =>
      (el?.getAttribute("aria-describedby") ?? "").split(/\s+/).map((id) => doc.getElementById(id)).some((m) => m !== null && /-error$/.test(m.id) && (m.textContent ?? "").trim() !== "");
    return Array.from(doc.querySelectorAll("main .govuk-error-summary a[href^='#']")).map((a) => {
      const href = a.getAttribute("href") ?? "";
      const field = doc.getElementById(href.slice(1));
      return { href, fieldSays: says(field) || says(field?.closest("fieldset")) };
    });
  } finally {
    dom.window.close();
  }
}

const linkTo = (html: string, words: string): string | undefined => {
  const dom = new JSDOM(html);
  try {
    return Array.from(dom.window.document.querySelectorAll("main a")).find((a) => (a.textContent ?? "").replace(/\s+/g, " ").trim() === words)?.getAttribute("href") ?? undefined;
  } finally {
    dom.window.close();
  }
};

describe("Packs against the UX rows (batch 4, R3)", () => {
  it("RPK1: every state keeps the every-page and review rules, on the pack's components in views/", async () => {
    const paths = [
      list(), list("case-quiet"), list("case-locked"),
      pack("pack-kinds"), pack("pack-made-1"), pack("pack-versions"), pack("pack-versions", "&history=1"),
      pack("pack-kinds", "&add=trend"), pack("pack-kinds", "&add=assessment"), pack("pack-kinds", "&add=note"), pack("pack-kinds", "&add=alert"),
      pack("pack-empty", "&add=trend", "case-quiet"), pack("pack-kinds", "&publish=1"), pack("pack-kinds", "&remove=item-kinds-note"),
    ];
    for (const path of paths) await keeps(await openPage(path, { recording: REC }));
    expect(existsSync(join(PAGES_DIR, "views", "packs.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "packs.njk"))).toBe(false);
  }, 60_000);

  it("RPK2: a reader without the right to record assessments is told the right by name and to ask an administrator", async () => {
    for (const path of [list("case-locked"), pack("pack-kinds", "", "case-locked")]) {
      const page = await openPage(path, { recording: REC });
      expect(page.status, path).toBe(403);
      expect(rightRefusal(page.html, "Record assessment"), path).toBe(true);
    }
  });

  it("RPK3: a case that is not there stays the one not-found page", async () => {
    const page = await openPage(list("case-gone"), { recording: REC });
    expect(page.status).toBe(404);
    expect(isNotFound(page.html)).toBe(true);
  });

  it("RPK4: each empty state says what to do next, linked", async () => {
    expect(emptyNext((await openPage(list("case-quiet"), { recording: REC })).html, "No packs have been made in this case yet.")).toBe("#pack-title");
    const empty = (await openPage(pack("pack-made-1"), { recording: REC })).html;
    expect(emptyNext(empty, "This pack has no items yet.")).toBe("#pack-add");
    expect(emptyNext(empty, "This pack has not been published.")).toBe("/packs?case=case-estuary&pack=pack-made-1&publish=1");
    const quiet = "case-quiet";
    expect(emptyNext((await openPage(pack("pack-empty", "&add=trend", quiet), { recording: REC })).html, "No trends are saved in this case")).toBe("/reports/trends?case=case-quiet&new=1");
    expect(emptyNext((await openPage(pack("pack-empty", "&add=assessment", quiet), { recording: REC })).html, "No assessments have been recorded in this case")).toBe("/cases/assessment?case=case-quiet");
    expect(emptyNext((await openPage(pack("pack-empty", "&add=alert", quiet), { recording: REC })).html, "No alerts in this case's queue that you can add")).toBe("/alert-queue?case=case-quiet");
  }, 30_000);

  it("RPK5: a title, a choice and a reason left out are each in a summary linked to the field, and said at the field", async () => {
    const made = await submit(await openPage(list(), { recording: REC }), { button: "Create pack" }, { title: "" });
    expect(made.status).toBe(422);
    expect(summaryLinks(made.html)).toEqual([{ href: "#pack-title", fieldSays: true }]);
    await keeps(made);
    const step = await openPage(pack("pack-kinds", "&add=trend"), { recording: REC });
    const added = await submit(step, { button: "Add item" }, {});
    expect(added.status).toBe(422);
    expect(summaryLinks(added.html)).toEqual([{ href: "#pack-add-trend", fieldSays: true }]);
    await keeps(added);
    const versions = await openPage(pack("pack-versions"), { recording: REC });
    const withdrawn = await submit(versions, { button: "Withdraw version 2" }, { reason: "" });
    expect(withdrawn.status).toBe(422);
    expect(summaryLinks(withdrawn.html)).toEqual([{ href: "#pack-withdraw-2", fieldSays: true }]);
    await keeps(withdrawn);
  }, 30_000);

  it("RPK6: a pack holding a trend links to its trends shown together, with the case and the pack; a pack with none does not", async () => {
    const kinds = await openPage(pack("pack-kinds"), { recording: REC });
    expect(linkTo(kinds.html, "Trends shown together")).toBe("/packs/trends?case=case-estuary&pack=pack-kinds");
    const together = await follow(kinds, "Trends shown together");
    expect(together.status).toBe(200);
    expect(together.text).toContain("Trends shown together");
    for (const p of ["pack-made-1", "pack-versions"]) expect(linkTo((await openPage(pack(p), { recording: REC })).html, "Trends shown together"), p).toBeUndefined();
  });

  it("RPK7: the places are drawn on the list and a pack, and a pack and an add step work with scripts off", async () => {
    const page = await openPage(list(), { recording: REC });
    expect(reportsPlaces(page.html).map((p) => [p.text, p.href])).toEqual([
      ["Figures", "/reports?case=case-estuary"],
      ["Trends", "/reports/trends?case=case-estuary"],
      ["Packs", null],
      ["Published", "/reports/published?case=case-estuary"],
      ["Data feeds", "/reports/data-feeds?case=case-estuary"],
      ["Dashboards", "/reports/dashboards?case=case-estuary"], // merged with the dashboards builder: its place, last
    ]);
    const opened = await follow(page, "Quayside review");
    expect(opened.status).toBe(200);
    expect(reportsPlaces(opened.html).map((p) => p.text)).toContain("Packs");
    const step = await submit(opened, { button: "Continue" }, { add: "note" });
    expect(step.status).toBe(200);
    expect(step.text).toContain("The note");
    expect(step.html).toMatch(/<textarea\b[^>]*name="text"/);
    const back = await follow(opened, "All packs of this case");
    expect(back.url).toBe(list());
  });
});
