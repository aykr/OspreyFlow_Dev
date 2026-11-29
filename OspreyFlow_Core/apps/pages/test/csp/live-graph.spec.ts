// The live graph page under the page service's own security policy (slice GG2e1; ADR-152 decision 8; I2 and I3; scenario GW11), in
// Chromium and WebKit (this folder's config): the real page and its stream through the real proxy, with no `securitypolicyviolation`, no
// request to another origin, and the socket on the page's own origin.
//   npm run test:csp --workspace apps/pages -- live-graph.spec.ts
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../govuk/helpServer.js";
import type { Assets } from "../govuk/helpServer.js";
import { READY, openLive, withLive } from "../govuk/liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

interface InBrowser {
  __CSP__?: unknown[];
  addEventListener(type: "securitypolicyviolation", listener: (e: { effectiveDirective: string; violatedDirective: string; blockedURI: string }) => void): void;
}

function recordViolations(): void {
  const scope = globalThis as unknown as InBrowser;
  if (scope.__CSP__) return;
  const seen: unknown[] = [];
  scope.__CSP__ = seen;
  scope.addEventListener("securitypolicyviolation", (e) => seen.push({ directive: e.effectiveDirective || e.violatedDirective, blocked: e.blockedURI }));
}

test("GW11: the live graph draws under the policy, its socket on the page's own origin, with no request elsewhere", async ({ page }) => {
  await withLive(assets, async ({ base }) => {
    const origin = new URL(base);
    const outside: string[] = [];
    const sockets: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (!/^(data|blob):/.test(url) && new URL(url).origin !== origin.origin) outside.push(url);
    });
    page.on("websocket", (ws) => sockets.push(ws.url()));
    await page.addInitScript(recordViolations);
    await openLive(page, base);
    await expect(page.locator(READY)).toHaveCount(1);
    expect(await page.evaluate(() => (globalThis as unknown as InBrowser).__CSP__ ?? null)).toEqual([]);
    expect(outside).toEqual([]);
    expect(sockets.map((url) => new URL(url).host)).toEqual([origin.host]);
  });
});
