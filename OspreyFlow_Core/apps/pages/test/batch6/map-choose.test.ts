/**
 * The map without a view chooses one (0.7.5 batch 6, slice M1; the F1 look of 2 December 2026: "`/cases/map` answers 404 even with a
 * case"). The case map is a saved view's places (`/cases/map?case=…&view=…`); with a case and no view the page lists the case's saved
 * views, each a link to its map, instead of the page of a path nothing serves. Run with the kit against recorded answers
 * (`test/recorded/map-choose*.json`).
 *
 * Which test fails if it is broken (rule 12):
 *  - `/cases/map?case=…` answering 404, or listing no view                                       -> MC1
 *  - a view's link going anywhere but its own map, or a view's id in the page's words              -> MC1
 *  - a case with no view said as nothing, or with no next step                                     -> MC2
 *  - a case the reader may not see answered as anything but the page of a path nothing serves      -> MC3
 *  - any of these pages breaking an every-page rule (the kit's `checkPage`)                          -> MC1, MC2
 */
import { afterEach, describe, expect, it } from "vitest";

import { MAP_CHOOSE_WORDS } from "../../server/views/batch6MapWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow } from "../kit/scriptsOff.js";

afterEach(closeAll);

const CHOOSE = "/cases/map?case=c-harbour";

describe("the map without a view chooses one (slice M1)", () => {
  it("MC1: a case's map with no view lists its saved views, each a link to its own map", async () => {
    const page = await openPage(CHOOSE, { recording: "map-choose" });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(page.text).toContain(MAP_CHOOSE_WORDS.title);
    expect(page.html).toContain('href="/cases/map?case=c-harbour&amp;view=v-depots"');
    expect(page.html).toContain('href="/cases/map?case=c-harbour&amp;view=v-mine"');
    expect(page.text).toContain("Depots and yards");
    expect(page.text).toContain("My working set");
    // No view's id in the page's words.
    expect(page.text).not.toMatch(/v-depots|v-mine/);
    expect(page.calls).toContain("GET /v1/investigations/c-harbour/views");
    // Scripts off: the link is followed like any other, and asks for that view's map.
    const opened = await follow(page, "Depots and yards");
    expect(opened.url).toBe("/cases/map?case=c-harbour&view=v-depots");
  }, 30_000);

  it("MC2: a case with no saved view says so and how to make one", async () => {
    const page = await openPage(CHOOSE, { recording: "map-choose-none" });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(page.text).toContain(MAP_CHOOSE_WORDS.noView);
    // How to make one: save a view on the case's page, where saving is; the way back opens the case's graph (the R54 fixes' review, N3).
    expect(page.html).toContain('href="/cases?case=c-harbour#saved-views"');
    expect(page.html).toContain('href="/cases/graph?case=c-harbour"');
  }, 30_000);

  it("MC3: a case the reader may not see, or none, is the page of a path nothing serves", async () => {
    const page = await openPage(CHOOSE, { recording: "map-choose-no-case" });
    const unknown = await openPage("/nothing-is-served-here", { recording: "map-choose-no-case" });
    expect(page.status).toBe(404);
    expect(page.text.replace(/\s+/g, " ")).toBe(unknown.text.replace(/\s+/g, " "));
  }, 30_000);
});
