/**
 * A mouse user with scripts off can click a site plan's corner again (0.7.5 batch 7; batch 6's review W2: "a mouse user with scripts off
 * can no longer click a plan's corner; it is typed. Ask for the pack's `imageButton` component"). The pack gains `imageButton`, an
 * `<input type="image">` with its alt text (the browser sends the click's pixel as `pick.x` and `pick.y`, which `pixelOf` already reads,
 * `test/govuk/site-plans.test.ts`), and the plan's point step draws it, out of the tab order, beside the typed pixel fields that stay
 * for the keyboard.
 *
 * Which test fails if it is broken (rule 12):
 *  - the pack without the component, or a component that drops its alt text or is not accessible       -> `kit/pack.test.ts` S1a to S1c
 *  - the point step with no picture button, a button with no alt text, or one named other than `pick`   -> SP1
 *  - the picture button in the tab order (a keyboard user meets a control they cannot aim)              -> SP1
 *  - the typed pixel fields gone (the keyboard's way)                                                     -> SP1
 *  - the step page breaking an every-page rule                                                          -> SP1
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";

afterEach(closeAll);

describe("clicking a site plan's corner with scripts off (batch 6's review W2)", () => {
  it("SP1: the point step draws the plan as an image button named pick, with alt text, out of the tab order, and keeps the typed pixel", async () => {
    // B2 FE8: the points are placed on step 3 of Add a site, the site's own pin page.
    const page = await openPage("/cases/sites?case=c-harbour&site=site-new&pin=1", { recording: "sites-add" });
    expect(page.status).toBe(200);
    await checkPage(page);
    const form = new JSDOM(page.html).window.document.querySelector("main form input[name='p1x']")?.closest("form");
    const pick = form?.querySelector("input[type='image']");
    expect(pick?.getAttribute("name")).toBe("pick");
    expect((pick?.getAttribute("alt") ?? "").trim()).not.toBe("");
    expect(pick?.getAttribute("src")).toMatch(/^\/v1\/investigations\/c-harbour\/sites\/site-new\/image/);
    expect(pick?.getAttribute("tabindex")).toBe("-1");
    for (const n of [1, 2, 3]) expect(form?.querySelector(`input[name='p${n}y']`)).not.toBeNull();
  }, 30_000);
});
