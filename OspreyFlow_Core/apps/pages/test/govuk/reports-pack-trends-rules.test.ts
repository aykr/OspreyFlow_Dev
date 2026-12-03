/**
 * Trends shown together against the UX rows (0.7.5 batch 4, slice R4; REQ-072 read as batch 3 read it), and the F1 look's `/packs/trends`
 * answering 404 "even with a case". The page needs the pack as well as the case (`?case=&pack=`): reached with a case and no pack it now
 * says what it needs and links to the case's packs (REQ-044), and each pack holding a trend links to it (R3's RPK6). Through the kit: the
 * page opened against `test/recorded/reports-pack-trends.json`, every state through `checkPage` and `checkForms`, the moves and links
 * taken with scripts off.
 *
 * Which test fails if a row is broken:
 *  - a state that breaks an every-page or a review rule (the moves the pack's secondary buttons), or the template not on the pack -> RPT1
 *  - a case with no pack answered 404, or with no way to the case's packs                                                           -> RPT2
 *  - a reader who may read neither the working pack nor its published version not told the right (REQ-044); a pack not there or no
 *    case at all said as anything but not found (rule 3)                                                                             -> RPT3
 *  - a pack with no trend said with no next step and its link (REQ-040)                                                              -> RPT4
 *  - the places, or the way back to the pack, missing; a move that does not work with scripts off                                    -> RPT5
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { checkForms } from "../support/formRules.js";
import { emptyNext, isNotFound, reportsPlaces, rightRefusal } from "../support/reportsRules.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const REC = "reports-pack-trends";
const at = (pack: string | null, c: string | null = "case-estuary"): string => `/packs/trends?${[c === null ? "" : `case=${c}`, pack === null ? "" : `pack=${pack}`].filter(Boolean).join("&")}`;

afterEach(closeAll);

async function keeps(page: Pick<OpenedPage, "html" | "url">): Promise<void> {
  await checkPage(page);
  checkForms(page);
}

describe("Trends shown together against the UX rows (batch 4, R4)", () => {
  it("RPT1: every state keeps the every-page and review rules, on the pack's components in views/", async () => {
    for (const path of [at("pack-order"), at("pack-kinds"), at("pack-made-1"), at("pack-published"), at("pack-kinds", "case-locked"), at(null)]) {
      await keeps(await openPage(path, { recording: REC }));
    }
    expect(existsSync(join(PAGES_DIR, "views", "pack-trends.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "pack-trends.njk"))).toBe(false);
  }, 30_000);

  it("RPT2: a case and no pack says the page shows one pack's trends, and links to the case's packs to choose one", async () => {
    const page = await openPage(at(null), { recording: REC });
    expect(page.status).toBe(200);
    expect(isNotFound(page.html)).toBe(false);
    expect(page.text).toContain("Choose a pack");
    expect(page.calls).not.toContain("GET /v1/investigations/case-estuary/packs");
    const packs = await follow(page, "Choose a pack from the case's packs");
    expect(packs.url).toBe("/packs?case=case-estuary");
    expect(packs.status).toBe(200);
  });

  it("RPT3: a reader who may read neither the pack nor its published version is told the right; a pack not there, and no case, stay not found", async () => {
    const refused = await openPage(at("pack-kinds", "case-locked"), { recording: REC });
    expect(refused.status).toBe(403);
    expect(rightRefusal(refused.html, "Read reports")).toBe(true);
    for (const path of [at("pack-gone"), at("pack-kinds", null), "/packs/trends"]) {
      const page = await openPage(path, { recording: REC });
      expect(page.status, path).toBe(404);
      expect(isNotFound(page.html), path).toBe(true);
    }
  });

  it("RPT4: a working pack with no trend links to add one", async () => {
    expect(emptyNext((await openPage(at("pack-made-1"), { recording: REC })).html, "This pack has no trends to show you.")).toBe("/packs?case=case-estuary&pack=pack-made-1&add=trend");
  });

  it("RPT5: the places and the way back to the pack are drawn, and a move works with scripts off", async () => {
    const page = await openPage(at("pack-order"), { recording: REC });
    expect(reportsPlaces(page.html).map((p) => [p.text, p.href])).toEqual([
      ["Figures", "/reports?case=case-estuary"],
      ["Trends", "/reports/trends?case=case-estuary"],
      ["Packs", null],
      ["Published", "/reports/published?case=case-estuary"],
      ["Data feeds", "/reports/data-feeds?case=case-estuary"],
      ["Dashboards", "/reports/dashboards?case=case-estuary"], // merged with the dashboards builder: its place, last
    ]);
    const back = await follow(page, "Back to the pack");
    expect(back.url).toBe("/packs?case=case-estuary&pack=pack-order");
    const published = await openPage(at("pack-published"), { recording: REC });
    expect((await follow(published, "Back to the pack")).url).toBe("/reports/published?case=case-estuary&pack=pack-published");
    const moved = await submit(page, { button: "Move 'Harbour meetings' down" }, {});
    expect(moved.status).toBe(200);
    expect(moved.calls).toContain("PUT /v1/investigations/case-estuary/packs/pack-order/order");
  });
});
