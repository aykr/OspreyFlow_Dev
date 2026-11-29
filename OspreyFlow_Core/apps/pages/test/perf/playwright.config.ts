import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig } from "@playwright/test";

// The page service's perf runner (slice GG2a; ADR-152 I12): `graph.spec.ts`, the budget page drawing the 50,000-node /
// 250,000-link fixture with Sigma 4, against the workspace's CI gate unchanged (`apps/workspace/perf/perf.spec.ts`). Chromium,
// as the workspace's runner uses, with no server, port, stack or network: the spec builds the drawing module and the stylesheet
// to a scratch folder and serves them by the browser's own request interception. `npm run test:perf --workspace apps/pages`.
//
// By default, and in CI, the browser is Playwright's own headless one, whose WebGL is software (SwiftShader). `PAGES_PERF_GPU=1`
// (opt-in, for measuring a machine's GPU; `graph.spec.ts` then refuses a software renderer) changes two things:
//   channel: "chromium"        the full Chromium in its headless mode, which draws with the GPU. The default headless one
//                              is a separate build (`chromium-headless-shell`) that reports SwiftShader even without the flag
//                              below (seen on macOS, 26 November 2026).
//   without --enable-unsafe-swiftshader
//                              Playwright adds this to every Chromium launch; it lets WebGL fall back to software. Without
//                              it, a browser that cannot use the GPU gives no WebGL context, which the spec refuses.
// No `--use-angle` or other GPU flag is forced: Chromium picks the platform's own backend (Metal on macOS, seen there).
const GPU = process.env["PAGES_PERF_GPU"] === "1";

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts$/,
  timeout: 120_000,
  workers: 1,
  // Results go to the machine's temporary folder, never into the checkout.
  outputDir: join(tmpdir(), "ospreyflow-pages-perf-results"),
  use: {
    locale: "en-GB",
    browserName: "chromium",
    ...(GPU ? { channel: "chromium", launchOptions: { ignoreDefaultArgs: ["--enable-unsafe-swiftshader"] } } : {}),
  },
});
