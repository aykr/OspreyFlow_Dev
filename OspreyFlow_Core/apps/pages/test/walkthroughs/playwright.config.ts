import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig } from "@playwright/test";

// The pack walkthroughs (owner ruling R200, 9 December 2026): Chromium against a fresh deployment seeded with the three demo packs,
// behaviour only (`checks.ts`: each step loads, its key elements are found by role or label, no 5xx, no console error; no pixels).
//   * `walkthroughs`: one spec per pack (`packs/`), its steps read from `steps/<pack>.json`. The deployment is `OSPREY_WALK_ORIGIN`, the
//     account `OSPREY_WALK_USER` and `OSPREY_WALK_PASSWORD`, all set by CI's `pack-walkthroughs` job. `npm run test:walkthroughs`.
//   * `selftest`: the checks shown red on planted faults, on a plain local server, no stack (rule 15). `npm run test:walkthroughs:selftest`.
// A local-lite deployment serves its own certificate authority's certificates, which the runner's Chromium does not trust: the
// walkthroughs check behaviour, not the certificate, so HTTPS errors are ignored here.
export default defineConfig({
  testDir: ".",
  timeout: 120_000,
  workers: 1,
  // Results go to the machine's temporary folder, never into the checkout.
  outputDir: join(tmpdir(), "ospreyflow-pages-walkthroughs-results"),
  use: { locale: "en-GB", browserName: "chromium", screenshot: "off" },
  projects: [
    {
      name: "walkthroughs",
      testMatch: /packs\/.*\.spec\.ts$/,
      use: { baseURL: process.env["OSPREY_WALK_ORIGIN"], ignoreHTTPSErrors: true },
    },
    { name: "selftest", testMatch: /selftest\/.*\.spec\.ts$/ },
  ],
});
