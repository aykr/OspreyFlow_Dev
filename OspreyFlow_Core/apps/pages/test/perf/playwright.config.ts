import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig } from "@playwright/test";

// The page service's perf runner (slice GG2a; ADR-152 I12): `graph.spec.ts`, the budget page drawing the 50,000-node /
// 250,000-link fixture with Sigma 4, against the workspace's CI gate unchanged (`apps/workspace/perf/perf.spec.ts`). Chromium,
// as the workspace's runner uses, with no server, port, stack or network: the spec builds the drawing module and the stylesheet
// to a scratch folder and serves them by the browser's own request interception. `npm run test:perf --workspace apps/pages`.
export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts$/,
  timeout: 120_000,
  workers: 1,
  // Results go to the machine's temporary folder, never into the checkout.
  outputDir: join(tmpdir(), "ospreyflow-pages-perf-results"),
  use: { locale: "en-GB", browserName: "chromium" },
});
