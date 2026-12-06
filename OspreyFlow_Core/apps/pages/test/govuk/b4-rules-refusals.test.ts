/**
 * Batch 4 (0.7.5), REQ-044 on Rules and alerts' pages (the F1 look of 2 December 2026, findings 3 and 5): a refusal that is about
 * the person, not the case, says which right is missing and what to do, never "Page not found". The Conduit's three such refusals
 * are each checked before the case (`services/api/app.py`: `require_right`, then `require_rules_place` or `require_queue_rows`, in
 * the route's own `dependencies`), so naming them says nothing about whether the case exists (rule 3):
 *  - `right_required` with the right;
 *  - `place_required`, the rights any one of which opens Rules and alerts;
 *  - `queue_rows_not_offered`, a role that reads the alerts' counts and not the alerts.
 * Any other refusal (a case's level, a case not there) stays the page of a path nothing serves.
 */
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { rightName } from "../../server/views/helpWords.js";

afterEach(closeAll);

describe("batch 4: Rules and alerts names a missing right (REQ-044)", () => {
  it("B4R1: the new-rule page, refused for author_rules, names the right and what to do, and is no 'Page not found'", async () => {
    const page = await openPage("/rules?case=case-b4&new=1", { recording: "b4-new-rule-no-right" });
    expect(page.status).toBe(403);
    expect(page.text).toContain("You need the right “Author rules” to write a rule.");
    // The final prototype's words for a missing right (Rules and alerts, step 12), and its link to what each right lets you do.
    expect(page.text).toContain("Ask an administrator to give you this right.");
    expect(page.html).toMatch(/<a [^>]*href="\/help#help-rights"[^>]*>What each right lets you do<\/a>/);
    expect(page.text).not.toContain("Page not found");
    expect(page.text).not.toMatch(/right_required|author_rules/);
    expect(page.html).toMatch(/<a [^>]*href="\/rules\?case=case-b4"/);
    await checkPage(page);
  });

  const PLACE = "Rules and alerts is open to people with the right “Author rules” or “Triage alerts”.";
  const NAMED: [string, string, string, string][] = [
    ["B4R3: the alert queue, for a role that reads counts only", "/alert-queue?case=case-b4", "b4-refused-queue-rows", "Your role shows how many alerts a case has, not the alerts themselves."],
    ["B4R4: what raises alerts, for the place", "/rules?case=case-b4", "b4-refused-rules-place", PLACE],
    ["B4R5: one rule, for the place", "/rules?case=case-b4&rule=rule-1", "b4-refused-rule-place", PLACE],
    ["B4R6: the changes to rules, for read_rule_audit", "/rules?case=case-b4&changes=1", "b4-refused-changes-right", `You need the right “${rightName("read_rule_audit")}” to read the changes to rules.`],
    // B4R7 (the held rows, for read_held_rows) left with held rows for Load data > the dataset > Runs (WP-DS item 3, Q1): its refusal
    // is `held-rows.test.ts`'s RU34, on the dataset's route.
    ["B4R8: watches and hotlists, for keep_watches", "/watches?case=case-b4", "b4-refused-watches-right", `You need the right “${rightName("keep_watches")}” to keep watches and hotlists.`],
    ["B4R9: an alert's own page, for the place", "/alerts?alert=al-b4", "b4-refused-alert-place", PLACE],
  ];
  for (const [name, path, rec, says] of NAMED) {
    it(`${name}: says what is missing and what to do, never 'Page not found'`, async () => {
      const page = await openPage(path, { recording: rec });
      expect(page.status).toBe(403);
      expect(page.text).toContain(says);
      expect(page.text).toMatch(/Ask an administrator/);
      expect(page.text).not.toContain("Page not found");
      expect(page.text).not.toMatch(/right_required|place_required|queue_rows_not_offered|read_|keep_watches|triage_alerts/);
      await checkPage(page);
    });
  }

  it("B4R10: an alert the Conduit says is not there stays the not-found page (rule 3)", async () => {
    const page = await openPage("/alerts?alert=al-b4", { recording: "b4-refused-alert-missing" });
    expect(page.status).toBe(404);
    expect(page.text).not.toMatch(/Rules and alerts is open|Ask an administrator/);
  });

  it("B4R2: a refusal for the case's own level stays the page of a path nothing serves (rule 3)", async () => {
    const page = await openPage("/rules?case=case-b4&new=1", { recording: "b4-new-rule-case-level" });
    expect(page.status).toBe(404);
    expect(page.text).toContain("Page not found");
    expect(page.text).not.toMatch(/Author rules|author access/);
  });
});
