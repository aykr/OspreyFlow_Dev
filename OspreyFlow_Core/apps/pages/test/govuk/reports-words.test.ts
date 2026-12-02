/**
 * The Reports pages' words against REQ-058 (0.7.5 batch 4, slice R7): internal and tool names kept off the screen. The review's list and
 * batch 3's (`formRules.ts`'s `INTERNAL_WORDS`) are checked on every state by `checkForms`; this adds the one the Reports pages carried that
 * neither list names: "ontology", where the screens say "domain model" (ADR-140 Amendment 9 decision 1: the code keeps `TargetModel`, the
 * screens say "domain model"). It is read from the whole main landmark, a chart's own description included, which a screen reader is given.
 *
 * Which test fails if the row is broken: a flagged data feed or the figures' POLE summary saying "ontology" -> RW1.
 */
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";

const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? "";

afterEach(closeAll);

describe("the Reports pages' words (batch 4, R7)", () => {
  it("RW1: a flagged data feed and the figures say the domain model, never the ontology", async () => {
    const feeds = await openPage("/reports/data-feeds?case=case-wing", { recording: "reports-data-feeds" });
    expect(feeds.text).toContain("Stopped:");
    expect(mainOf(feeds.html)).not.toMatch(/ontolog/i);
    expect(feeds.text).toContain("domain model");
    const figures = await openPage("/reports?case=case-wing", { recording: "reports-figures" });
    expect(figures.text).toContain("POLE");
    expect(mainOf(figures.html)).not.toMatch(/ontolog/i);
  });
});
