// The GOV.UK tree's brief page by keyboard alone, with scripts on (slice GR1g1; `CLAUDE.md` rule 13; scenario CS99): the priority set, a
// requirement added, changed, marked answered and removed after the page that asks first (and *Cancel* first, which sends nothing), and a
// refusal's summary followed to its field. No `page.mouse`, no `.click()`. `../scripts-off/case-brief.spec.ts` is the same walk with
// scripts off.
import { test } from "@playwright/test";

import { walkBrief, withBrief } from "../caseBriefServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the brief page with scripts", () => {
  test("BRK1 (CS99, CS110): every form of the brief, its attach and take off among them, reached and sent by keyboard alone, each ending at its banner", async ({ page }) => {
    await withBrief(assets, (base) => walkBrief(page, base));
  });
});
