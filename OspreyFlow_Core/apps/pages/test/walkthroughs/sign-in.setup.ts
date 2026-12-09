// Signs in once, as the account CI's job names, through the deployment's own sign-in (its Keycloak's form), and keeps the session for
// every walkthrough (`SESSION_FILE`). Held to the same checks as a walkthrough: the sign-in itself must give no 5xx.

import { signIn } from "./walk.js";
import { SESSION_FILE, test } from "./fixtures.js";

test("sign in as the demo analyst", async ({ page }) => {
  await signIn(page);
  await page.context().storageState({ path: SESSION_FILE });
});
