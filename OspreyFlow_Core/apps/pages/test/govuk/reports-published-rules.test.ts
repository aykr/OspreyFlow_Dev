/**
 * Published packs against the UX rows (0.7.5 batch 4, slice R2; REQ-072 read as batch 3 read it: every rule the review raised, with the
 * every-page rows). Through the kit: the page opened against `test/recorded/reports-published.json`, every state through `checkPage` and
 * `checkForms`, every link and form taken with scripts off.
 *
 * Which test fails if a row is broken:
 *  - a state that breaks an every-page or a review rule (one main button, the pack's buttons and fields, no internal name), or the
 *    template not on the pack                                                                                            -> RPB1
 *  - a refusal for want of `read_reports` or `export` said as not found, or the right not named (REQ-044)                -> RPB2
 *  - a case not there said as anything but not found (rule 3)                                                            -> RPB3
 *  - no published pack said with no next step and its link (REQ-040)                                                     -> RPB4
 *  - the override's problems not in a summary linked to the fields, each field without its own message (REQ-008)         -> RPB5
 *  - the places missing, or a link or a form that does not work with scripts off                                         -> RPB6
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
const one = (pack: string, c = "case-estuary"): string => `/reports/published?case=${c}&pack=${pack}`;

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

describe("Published packs against the UX rows (batch 4, R2)", () => {
  it("RPB1: every state keeps the every-page and review rules, on the pack's components in views/", async () => {
    for (const path of [list(), list("case-quiet"), list("case-locked"), one("pack-pub-read"), one("pack-export"), one("pack-pub-read", "case-locked")]) {
      await keeps(await openPage(path, { recording: REC }));
    }
    const consult = await openPage(one("pack-consult"), { recording: REC });
    const override = await submit(consult, { button: "Export PDF" }, {});
    expect(override.status).toBe(422);
    await keeps(override);
    const wrong = await submit(override, { button: "Export with override" }, { justification: "", originator_reference: "" });
    expect(wrong.status).toBe(400);
    await keeps(wrong);
    const printed = await submit(await openPage(one("pack-export"), { recording: REC }), { button: "Export PDF" }, {});
    expect(printed.status).toBe(200);
    await keeps(printed);
    expect(existsSync(join(PAGES_DIR, "views", "published.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "published.njk"))).toBe(false);
  }, 30_000);

  it("RPB2: a reader without the right to read reports, or to export, is told the right by name and to ask an administrator", async () => {
    for (const path of [list("case-locked"), one("pack-pub-read", "case-locked")]) {
      const page = await openPage(path, { recording: REC });
      expect(page.status, path).toBe(403);
      expect(rightRefusal(page.html, "Read reports"), path).toBe(true);
    }
    const refused = await submit(await openPage(one("pack-noexport"), { recording: REC }), { button: "Export PDF" }, {});
    expect(refused.status).toBe(403);
    expect(rightRefusal(refused.html, "Export")).toBe(true);
    await keeps(refused);
  });

  it("RPB3: a case that is not there stays the one not-found page", async () => {
    const page = await openPage(list("case-gone"), { recording: REC });
    expect(page.status).toBe(404);
    expect(isNotFound(page.html)).toBe(true);
  });

  it("RPB4: no published pack says what to do next, linked: the case's packs, where a pack is published", async () => {
    const page = await openPage(list("case-quiet"), { recording: REC });
    expect(emptyNext(page.html, "No pack has been published in this case yet.")).toBe("/packs?case=case-quiet");
  });

  it("RPB5: the override's problems are in a summary, each linked to its field, and each field says its own", async () => {
    const override = await submit(await openPage(one("pack-consult"), { recording: REC }), { button: "Export PDF" }, {});
    const wrong = await submit(override, { button: "Export with override" }, { justification: "", originator_reference: "" });
    expect(summaryLinks(wrong.html)).toEqual([
      { href: "#export-justification", fieldSays: true },
      { href: "#export-reference", fieldSays: true },
    ]);
  });

  it("RPB6: the places are drawn, and a published pack opens from its link, with scripts off", async () => {
    const page = await openPage(list(), { recording: REC });
    expect(reportsPlaces(page.html).map((p) => [p.text, p.href])).toEqual([
      ["Figures", "/reports?case=case-estuary"],
      ["Trends", "/reports/trends?case=case-estuary"],
      ["Packs", "/packs?case=case-estuary"],
      ["Published", null],
      ["Data feeds", "/reports/data-feeds?case=case-estuary"],
      ["Dashboards", "/reports/dashboards?case=case-estuary"], // merged with the dashboards builder: its place, last
    ]);
    const first = /<a href="(\/reports\/published\?case=case-estuary&amp;pack=pack-pub-a)">([^<]+)<\/a>/.exec(page.html);
    expect(first, "the list links pack-pub-a").not.toBeNull();
    const opened = await follow(page, (first?.[2] ?? "").replace(/&#39;/g, "'").replace(/&amp;/g, "&"));
    expect(opened.status).toBe(200);
    expect(reportsPlaces(opened.html).length).toBe(6); // with Dashboards (the dashboards builder)
    const back = await follow(opened, "All published packs of this case");
    expect(back.url).toBe(list());
  });
});
