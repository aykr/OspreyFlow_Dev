import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig } from "@playwright/test";

// The pages' own keyboard runner (slice IS5a; `CLAUDE.md` rule 13): Playwright against the pages server started in the test
// itself, with a fake Conduit, the real assets built to a scratch folder, and the in-memory store. No port is fixed: each
// case starts its own server on a free one, and no deployment, stack or Valkey is touched.
export default defineConfig({
  // The run's folder for keyboard proofs (`apps/provedActions.ts`), as the GOV.UK runner's and the workspace's configs name it: PL8b's
  // `panel-frames.spec.ts` is this runner's first spec to prove a registry's ids, and with no folder `registerCovered` refuses in words.
  globalSetup: "../../provedActions.ts",
  testDir: ".",
  testMatch: /.*\.spec\.ts$/,
  timeout: 60_000,
  workers: 1,
  // Results go to the machine's temporary folder, never into the checkout.
  outputDir: join(tmpdir(), "ospreyflow-pages-keyboard-results"),
  // Chromium unless `PAGES_KEYBOARD_BROWSER` names `firefox` or `webkit` (the folder form's file names are worth seeing in each).
  use: { locale: "en-GB", browserName: (process.env["PAGES_KEYBOARD_BROWSER"] ?? "chromium") as "chromium" | "firefox" | "webkit" },
});
