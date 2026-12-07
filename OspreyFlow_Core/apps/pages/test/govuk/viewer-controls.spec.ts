/**
 * FE12 with scripts on (R100; the conductor's 09:40: "no write within a page, a button that posts inside a drawer or menu, and what is
 * drawn only with scripts on"): each page a Reports viewer opens, run in a browser with its modules, offers no control that writes.
 * Every button, menu item and summary in the main landmark is pressed in turn (its drawer or menu opened, then closed), and the Conduit
 * fake (`viewerWorld.ts`) records every request that is not a read: none may be sent but the dashboards' own guest pass, which each
 * dashboard asks for itself on load to draw its frame (a read's pass, minted for the reader's reports alone).                -> FV3
 */
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { CASE, withViewer } from "./viewerWorld.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** The pages FV1 finds a Reports viewer drawn (a 200), each opened here with its scripts. */
const PAGES = [
  "/",
  `/reports?case=${CASE}`,
  `/reports?case=${CASE}&weeks=26`,
  `/reports/published?case=${CASE}`,
  `/reports/published?case=${CASE}&report=r-estuary`,
  `/reports/published?case=${CASE}&dossier=d-estuary`,
  `/reports/data-feeds?case=${CASE}`,
  `/reports/dashboards?case=${CASE}`,
  `/reports/dashboards?case=${CASE}&dashboard=harbour-weekly`,
  `/alert-queue?case=${CASE}`,
];
/** A dashboard's own pass, asked for on load to draw its frame: the one request not a GET a Reports viewer's page may send. */
const PASS = /^POST \/v1\/reports\/dashboards\/[^/]+\/guest-token$/;

test("FV3: with scripts on, no control on a Reports viewer's pages writes: every button, menu item and summary pressed", async ({ page }) => {
  test.setTimeout(180_000);
  await withViewer(assets, async (base, conduit) => {
    await page.goto(`${base}/session/sign-in`);
    const pressed: string[] = [];
    const sent: string[] = [];
    const loaded: string[] = [];
    // What the browser itself sends that is not a read (a form posted back to the page, a module's fetch): a write offered, whether or
    // not it would reach the Conduit. Sign-in and sign-out are the session's, not a page's.
    let at = "";
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (request.method() !== "GET" && !url.pathname.startsWith("/session/") && !PASS.test(`${request.method()} ${url.pathname}`)) sent.push(`${at}: the browser sent ${request.method()} ${url.pathname}`);
    });
    for (const path of PAGES) {
      at = path;
      await page.goto(`${base}${path}`);
      await page.waitForLoadState("networkidle");
      if ((await page.locator("main h1").count()) > 0 && !/Page not found|could not be read/i.test(await page.locator("main h1").first().innerText())) loaded.push(path);
      conduit.writes.length = 0;
      const controls = page.locator("main").locator("button, [role=menuitem], [role=button], summary, input[type=submit]");
      const count = await controls.count();
      for (let i = 0; i < count; i += 1) {
        const control = controls.nth(i);
        if (!(await control.isVisible()) || !(await control.isEnabled())) continue;
        const said = ((await control.textContent()) ?? "").replace(/\s+/g, " ").trim();
        await control.click({ timeout: 2000 }).catch(() => undefined);
        await page.waitForTimeout(150);
        pressed.push(`${path}: "${said}"`);
        await page.keyboard.press("Escape").catch(() => undefined);
        // A control that sent the browser on (a GET form's button) is followed back, so the rest of this page is pressed too.
        if (new URL(page.url()).pathname + new URL(page.url()).search !== path) {
          await page.goto(`${base}${path}`);
          await page.waitForLoadState("networkidle");
        }
      }
      for (const write of conduit.writes) if (!PASS.test(write)) sent.push(`${path}: ${write}`);
    }
    // The walk's own coverage (rule 15): every page was drawn with its heading, and its controls were found and pressed, so a world
    // that drew nothing fails here, never passes on nothing. A Reports viewer's pages hold few controls: the reads' own filters.
    expect(PAGES.filter((path) => !loaded.includes(path))).toEqual([]);
    expect(pressed.length, `pressed: ${pressed.join("; ")}`).toBeGreaterThan(0);
    expect(sent).toEqual([]);
  });
});
