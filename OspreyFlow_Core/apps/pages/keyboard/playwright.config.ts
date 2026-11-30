import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig } from "@playwright/test";

// The pages' own keyboard runner (slice IS5a; `CLAUDE.md` rule 13): Playwright against the pages server started in the test
// itself, with a fake Conduit, the real assets built to a scratch folder, and the in-memory store. No port is fixed: each
// case starts its own server on a free one, and no deployment, stack or Valkey is touched.
export default defineConfig({
  // The run's folder for keyboard proofs (`apps/provedActions.ts`, slice I7a): PL8b's `panel-frames.spec.ts` proves
  // `PANEL_FRAME_ACTIONS` with `registerCovered` and `assertAllCovered`, which moved out of the shared package (CO3e) while PL8b was
  // built beside it; named here when the two met (GG3d1's base, 29 November 2026).
  globalSetup: "../../provedActions.ts",
  testDir: ".",
  testMatch: /.*\.spec\.ts$/,
  // A new folder for this run's keyboard proofs, shared by its workers, so that a worker replaced
  // after a failed case loses none of them (`apps/provedActions.ts`).
  globalSetup: "../../provedActions.ts",
  timeout: 60_000,
  workers: 1,
  // Results go to the machine's temporary folder, never into the checkout.
  outputDir: join(tmpdir(), "ospreyflow-pages-keyboard-results"),
  // Chromium unless `PAGES_KEYBOARD_BROWSER` names `firefox` or `webkit` (the folder form's file names are worth seeing in each).
  use: { locale: "en-GB", browserName: (process.env["PAGES_KEYBOARD_BROWSER"] ?? "chromium") as "chromium" | "firefox" | "webkit" },
});
