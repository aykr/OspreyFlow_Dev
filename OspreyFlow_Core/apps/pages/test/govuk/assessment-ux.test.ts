/**
 * A case's assessment against the UX rows of 0.7.5 (batch 3, slice A1). The page has no rows of its own in the workbook: it gets the
 * every-page rows (`checkPage`) in every state, the review's form rules (REQ-072's reading, `checkForms`), a refusal for want of a right
 * said in words (REQ-044), its forms with scripts off, and the template on the pack's components in `views/`. The answers are the
 * scenario's fixture's (`assessmentConduit.ts`), recorded.
 *
 * Which test fails if this is broken:
 *  - a state that breaks an every-page rule or a review rule (the view chooser a short select: REQ-006; a problem of the whole form
 *    linked from the error summary to a heading: REQ-008)                                                     -> AX1
 *  - the judgements' 403 right_required, or a save's, drawn as "Page not found"                                  -> AX2
 *  - the view chooser drawn as a select of fewer than seven choices                                              -> AX3
 *  - choosing a view or recording a judgement, a gap or an assumption that needs a script                        -> AX4
 *  - the template still in tree-govuk/                                                                           -> AX5
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ASSESSMENT_WORDS as W } from "../../server/views/assessmentWords.js";
import { RIGHT_NEEDED_WORDS } from "../../server/views/rightNeededWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";
import { checkForms, checkPageWithGroups } from "../support/formRules.js";

afterEach(closeAll);
// Each state is drawn, then checked for accessibility: a case of several states takes some seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

const PAGE = "/cases/assessment?case=c-supply";
const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dom = (html: string): Document => new JSDOM(html).window.document;

describe("a case's assessment and the UX rows (batch 3, slice A1)", () => {
  it("AX1: every state keeps the every-page rows and the review's rules", async () => {
    for (const [path, recording] of [
      [PAGE, "assessment-senior"],
      [`${PAGE}&view=v-orders`, "assessment-senior"],
      [`${PAGE}&view=v-all`, "assessment-senior"],
      [PAGE, "assessment-reader"],
      [PAGE, "assessment-no-right"],
    ] as const) {
      const page = await openPage(path, { recording });
      await checkPage(page);
      checkForms(page);
    }
    // A judgement sent empty, with a view and without one; an export with no view (a problem of the whole form).
    for (const path of [`${PAGE}&view=v-orders`, PAGE]) {
      const at = await openPage(path, { recording: "assessment-senior" });
      const problems = await submit(at, { button: W.saveJudgement }, {});
      expect(problems.status, path).toBe(422);
      await checkPageWithGroups(problems);
      checkForms(problems);
    }
  });

  it("AX2: the judgements' refusal, and a save's, for want of a right say which right and to ask an administrator", async () => {
    const page = await openPage(PAGE, { recording: "assessment-no-right" });
    expect(page.status).toBe(403);
    expect(page.text).toContain(RIGHT_NEEDED_WORDS.happened("investigate", W.rightDoing.investigate));
    expect(page.text).toContain(RIGHT_NEEDED_WORDS.todo);
    expect(page.text).not.toContain("Page not found");
    const at = await openPage(`${PAGE}&view=v-orders`, { recording: "assessment-save-refused" });
    const refused = await submit(at, { button: W.saveJudgement }, { statement: "Northgate paid late", band: "likely", supporting: "n-supplier" });
    expect(refused.status).toBe(403);
    expect(refused.text).toContain(RIGHT_NEEDED_WORDS.happened("record_assessment", W.rightDoing.record_assessment));
  });

  it("AX3: the view chooser is radios when there are fewer than seven views", async () => {
    const doc = dom((await openPage(PAGE, { recording: "assessment-senior" })).html);
    expect(doc.querySelector("main select")).toBeNull();
    expect(Array.from(doc.querySelectorAll("main input[name=view][type=radio]")).map((i) => i.getAttribute("value"))).toEqual(["v-orders", "v-all"]);
  });

  it("AX4: with scripts off, a view is chosen and a judgement, a gap and an assumption are recorded", async () => {
    const page = await openPage(PAGE, { recording: "assessment-senior" });
    const chosen = await submit(page, { button: W.chooseButton }, { view: "v-orders" });
    expect(chosen.url).toBe(`${PAGE}&view=v-orders`);
    expect(chosen.text).toContain(W.chosen("Orders this month"));
    const judged = await submit(chosen, { button: W.saveJudgement }, { statement: "Northgate paid late", band: "likely", supporting: "n-supplier" });
    expect(judged.text).toContain(W.done.judgement);
    const gap = await submit(chosen, { button: W.saveGap }, { question: "Who paid?" });
    expect(gap.text).toContain(W.done.gap);
    const assumed = await submit(chosen, { button: W.saveAssumption }, { statement: "The ledger is whole", if_false: "Totals are low" });
    expect(assumed.text).toContain(W.done.assumption);
  });

  it("AX5: the template is in views/, on the pack's components", () => {
    expect(existsSync(join(PAGES_DIR, "views", "assessment.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "assessment.njk"))).toBe(false);
  });
});
