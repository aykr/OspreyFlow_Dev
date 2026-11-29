// The saved view page under the page service's own security policy (slice GG2b; ADR-152 decisions 3 and 8; I2 and I3; scenario GV12), in
// Chromium and WebKit (this folder's config): the real page, served by the real service for the `govuk` tree with the assets the production
// build writes, drawing the view with the graph module. It holds:
//   (a) no `securitypolicyviolation` event in the document, from before the page's first script until the graph is drawn and walked;
//   (b) no request to any origin but the page's own.
// A style attribute written by `setAttribute` is a violation under this policy (style-src has no 'unsafe-inline'), so (a) catches it;
// a CSSOM write (`element.style.height = …`, the module's one named helper, and Sigma's own) is allowed by it, as decision 3 allows.
//   npm run test:csp --workspace apps/pages
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../govuk/helpServer.js";
import type { Assets } from "../govuk/helpServer.js";
import { FORTY_PATH, READY, openView, withSavedView } from "../govuk/savedViewServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

interface InBrowser {
  __CSP__?: unknown[];
  addEventListener(type: "securitypolicyviolation", listener: (e: { effectiveDirective: string; violatedDirective: string; blockedURI: string; sourceFile: string; lineNumber: number }) => void): void;
}

function recordViolations(): void {
  const scope = globalThis as unknown as InBrowser;
  if (scope.__CSP__) return;
  const seen: unknown[] = [];
  scope.__CSP__ = seen;
  scope.addEventListener("securitypolicyviolation", (e) => {
    seen.push({ directive: e.effectiveDirective || e.violatedDirective, blocked: e.blockedURI, source: e.sourceFile, line: e.lineNumber });
  });
}

test("GV12: the saved view draws under the policy, with no violation and no request to another origin", async ({ page }) => {
  await withSavedView(assets, async ({ base }) => {
    const origin = new URL(base).origin;
    const outside: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (!/^(data|blob):/.test(url) && new URL(url).origin !== origin) outside.push(url);
    });
    await page.addInitScript(recordViolations);
    await openView(page, base, FORTY_PATH);
    await expect(page.locator(READY)).toHaveCount(1);
    // Walk it a little, so a style written on a focus or a zoom would be seen too.
    await page.getByRole("application", { name: "The saved view as a graph" }).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("+");
    await page.waitForTimeout(400);
    const violations = await page.evaluate(() => (globalThis as unknown as InBrowser).__CSP__ ?? null);
    expect(violations).toEqual([]);
    expect(outside).toEqual([]);
  });
});
