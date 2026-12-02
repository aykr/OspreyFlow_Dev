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

afterEach(closeAll);

describe("batch 4: Rules and alerts names a missing right (REQ-044)", () => {
  it("B4R1: the new-rule page, refused for author_rules, names the right and what to do, and is no 'Page not found'", async () => {
    const page = await openPage("/rules?case=case-b4&new=1", { recording: "b4-new-rule-no-right" });
    expect(page.status).toBe(403);
    expect(page.text).toContain("You need the right “Author rules” to write a rule.");
    expect(page.text).toContain("Ask an administrator to give you the right, then try again.");
    expect(page.text).not.toContain("Page not found");
    expect(page.text).not.toMatch(/right_required|author_rules/);
    expect(page.html).toMatch(/<a [^>]*href="\/rules\?case=case-b4"/);
    await checkPage(page);
  });

  it("B4R2: a refusal for the case's own level stays the page of a path nothing serves (rule 3)", async () => {
    const page = await openPage("/rules?case=case-b4&new=1", { recording: "b4-new-rule-case-level" });
    expect(page.status).toBe(404);
    expect(page.text).toContain("Page not found");
    expect(page.text).not.toMatch(/Author rules|author access/);
  });
});
