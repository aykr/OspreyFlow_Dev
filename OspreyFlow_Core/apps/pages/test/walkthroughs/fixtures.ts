// The walkthroughs' `test` (owner ruling R200): every walkthrough runs signed in as the demo analyst (the session `sign-in.setup.ts`
// keeps), and every one of them is held to `checks.ts`'s 5xx and console checks from its first request to its last, whatever its own
// assertions are, so a step a spec forgets to check is still checked.

import { join } from "node:path";
import { tmpdir } from "node:os";

import { test as base } from "@playwright/test";

import { Watch } from "./checks.js";

/** The demo analyst's signed-in session: in the run's own walk home (deleted by `deployment.sh down`), else the temporary folder. */
export const SESSION_FILE = join(process.env["OSPREY_WALK_HOME"] ?? tmpdir(), "walkthroughs-session.json");

export const test = base.extend<{ watch: Watch }>({
  watch: [
    async ({ page }, use, testInfo) => {
      const watch = new Watch(page);
      await use(watch);
      watch.assertClean(testInfo.title);
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";
