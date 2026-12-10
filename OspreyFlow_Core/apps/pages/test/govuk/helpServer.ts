/**
 * What the GOV.UK tree's Playwright cases share (slice GR2a): the pages service started for the `govuk` tree in the test itself, the
 * front proxy's word that the request came over TLS (the session cookie is `Secure`), and the tab order read off the page. No Conduit
 * is needed: the Help page asks it nothing, so the service is started with no address for one.
 */
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { BrowserContext, Page } from "@playwright/test";

// @ts-expect-error -- the pack's build step is a plain ES module with no declaration of its own (as `kit/contrast.ts` imports it).
import { packStylesheet } from "../../../../packages/themes/govuk/pack.mjs";
import { buildAssets } from "../../scripts/assets.mjs";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";

export interface Assets {
  dir: string;
  manifest: Record<string, string>;
}

/** The real stylesheet, built once to a scratch folder, so that focus is drawn as it is in a deployment. */
export async function buildScratchAssets(): Promise<Assets> {
  const dir = mkdtempSync(join(tmpdir(), "ospreyflow-pages-govuk-assets-"));
  const built = await buildAssets({ outDir: dir });
  return { dir, manifest: built.manifest };
}

/** As `buildScratchAssets`, with the GOV.UK pack's stylesheet joined in as `apps/pages/scripts/build.mjs` joins it (the pinned rows, the frame's
 * own rules): for a walk that measures the page's layout as a deployment draws it (the Preview's graph gaps, 6 December 2026). */
export async function buildPackedAssets(): Promise<Assets> {
  const dir = mkdtempSync(join(tmpdir(), "ospreyflow-pages-govuk-packed-"));
  const packCss = join(dir, "pack.css");
  writeFileSync(packCss, packStylesheet());
  const built = await buildAssets({ outDir: join(dir, "assets"), extraStylesheets: [packCss] });
  return { dir: join(dir, "assets"), manifest: built.manifest };
}

export interface Govuk {
  base: string;
  stop(): Promise<void>;
}

/** The service for the `govuk` tree, on a free port, signing in as a person who holds no right at all. */
export async function startGovuk(assets: Assets): Promise<Govuk> {
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    { OSPREY_PAGES_PORT: "0", OSPREY_PAGES_SESSION_SECRET: generateSecret(48), OSPREY_PAGES_TREE: "govuk" },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: "not-used", refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  return { base: `http://127.0.0.1:${running.port}`, stop: () => running.stop() };
}

/** The front proxy says the request came over TLS, as it does in a deployment; the session cookie is `Secure`. */
export async function viaProxy(context: BrowserContext): Promise<void> {
  await context.route("**/*", (route) => route.continue({ headers: { ...route.request().headers(), "x-forwarded-proto": "https" } }));
}

/** Signs in through the real route, then opens the Help page. */
export async function openHelp(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/help`);
}

/** What the focused element is called, for the tab order: its accessible name or its text. */
async function focusedName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return "(page)";
    const label = el.getAttribute("aria-label") ?? el.textContent ?? "";
    return `${el.tagName.toLowerCase()}: ${label.replace(/\s+/g, " ").trim()}`;
  });
}

/** Tab through the whole page once, and say what each stop was, until focus leaves the page's last stop. */
export async function tabOrder(page: Page): Promise<string[]> {
  const seen: string[] = [];
  // 80: a case page's stops with the case bar's (R50 B, R54) are more than 40.
  const walkToken = `walk-${Date.now()}-${Math.random()}`;
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    const name = await focusedName(page);
    // The element itself, not its name, says the walk has come round: the breadcrumb's place shares the navigation's name.
    const again = await page.evaluate((token) => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return true;
      if (el.getAttribute("data-tab-walked") === token) return true;
      el.setAttribute("data-tab-walked", token);
      return false;
    }, walkToken);
    if (name === "(page)" || again) break;
    seen.push(name);
  }
  return seen;
}

/** The stops of the Help page, in the page's own order: the skip link, the layout's sign-out, a link to each section, the way back. */
export const HELP_TAB_ORDER: string[] = [
  "a: Skip to main content",
  "a: Home",
  "a: Search", "input: ", "button: Search", "a: Your account", "button: Sign out",
  // FC16 (R100): Welcome is reopened from Help, the first link in its main.
  "a: Welcome: where to start, for your role",
  "a: The places",
  "a: Roles",
  "a: Your level in a case",
  "a: Teams, leads and Authors",
  "a: What each right lets you do",
  // Welcome's keys (slice WL1): the contents' link to them, then the user guide's link in their section.
  "a: Keys worth knowing",
  "a: Read the user guide (PDF)",
  "a: Back to Home",
  ...FOOTER_TAB_STOPS,
];
