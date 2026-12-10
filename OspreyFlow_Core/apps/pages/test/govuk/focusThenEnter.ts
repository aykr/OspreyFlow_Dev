// Focus, then Enter, for a keyboard test with scripts on or off (0.7.5 UX item 2; `CLAUDE.md` rules 13 and 15).
//
// The flake this ends: PC12 and AO9 (run 3 r2's test-pages, one in each attempt) each focused an element just after a navigation to an
// address with a fragment (`…#drawer`, `…#marker`) whose target can take focus (`tabindex="-1"`). The HTML spec's "scroll to the fragment"
// step focuses that target, and Chromium runs it as the page finishes loading: at rest before the test's `focus()`, under load after it,
// so the focus the test gave was taken away (PC12: `toBeFocused` saw its box "inactive") or Enter landed on the target (AO9: nothing
// navigated). That focus is the browser's correct behaviour, which keyboard users rely on: the tests wait for it, the pages keep it.
// `scripts-off/focus-then-enter.spec.ts` shows today's bare `focus()` then Enter failing at PC12's own page with the step made late, and
// this passing; and that an address with no fragment, or one naming nothing that can take focus, is not waited on.
import type { Locator, Page } from "@playwright/test";

// How long a focus must hold before Enter: a backstop for a fragment target that cannot take focus, whose step clears the focus instead
// and so leaves nothing to wait for. (`requestAnimationFrame` cannot be the wait: with scripts off its callbacks never run.)
const HOLD_MS = 100;
// How long a focus has to come to hold (`focusHeld`), and, for `settledForKeys`, how long the browser is given to run its own focus step
// for a fragment that can take focus before the page is taken as settled without it.
const SETTLE_MS = 10_000;
const STEP_MS = 3_000;

/** What holds the focus now, in words: "the drawer (#drawer)", "the page itself (body)", "no element". */
async function holder(page: Page): Promise<string> {
  return page
    .evaluate(() => {
      const at = document.activeElement;
      if (at === null) return "no element";
      if (at === document.body) return `the page itself (body)${document.hasFocus() ? "" : ", and the page does not have the focus"}`;
      const name = at.getAttribute("aria-label") ?? at.textContent?.trim().replace(/\s+/g, " ").slice(0, 60) ?? "";
      const id = at.id === "" ? "" : `#${at.id}`;
      return `${at.tagName.toLowerCase()}${id} “${name}”${document.hasFocus() ? "" : ", and the page does not have the focus"}`;
    })
    .catch((e: unknown) => `unknown (${String(e)})`);
}

/**
 * The page has settled for keyboard input: loaded, and, when its address names a fragment whose target can take focus, the browser has
 * run its own step for it. That step is taken as done once the target has the focus, or something other than the page itself has it.
 * An address with no fragment, or one naming nothing that can take focus, is not waited on: no focus will come to wait for.
 * Nor is a step that does not come waited on for long: a history restore (`page.goBack()` to `…#main`) does not run it again (AK2, the
 * fifth narrowed run at `3b3eb6fc7`), so after `STEP_MS` the page is taken as settled and `focusHeld` proves the focus holds.
 */
export async function settledForKeys(page: Page, within = STEP_MS): Promise<void> {
  const deadline = Date.now() + within;
  let id = "";
  for (;;) {
    try {
      // The whole look is made again whenever a navigation lands in the middle of it (PE55 and PE56 under load: a form's page was
      // still being replaced when the first look was made, and `page.evaluate` said its context was destroyed): the page read is the
      // one now showing, never the one a step ago.
      await page.waitForLoadState("load");
      id = decodeURIComponent(new URL(page.url()).hash.slice(1));
      if (id === "") return;
      const state = await page.evaluate((target) => {
        const t = document.getElementById(target);
        const focusable = t !== null && t.matches("a[href], area[href], button, input, select, textarea, summary, [tabindex], [contenteditable]");
        const at = document.activeElement;
        return { focusable, done: at === t || (at !== null && at !== document.body) };
      }, id);
      if (!state.focusable || state.done) return;
    } catch (error) {
      if (!/Execution context was destroyed|because of a navigation/i.test(String(error))) throw error;
    }
    if (Date.now() > deadline) return;
    await page.waitForTimeout(25);
  }
}

/** Give `target` the focus and hold it: focused, and still focused `HOLD_MS` later, else focused again. Fails naming what took it. */
export async function focusHeld(page: Page, target: Locator, within = SETTLE_MS): Promise<void> {
  await settledForKeys(page);
  const deadline = Date.now() + within;
  let tries = 0;
  for (;;) {
    tries += 1;
    await target.focus();
    const isHeld = (): Promise<boolean> =>
      target.evaluate((el) => el === document.activeElement && document.hasFocus()).catch(() => false);
    if (await isHeld()) {
      await page.waitForTimeout(HOLD_MS);
      if (await isHeld()) return;
    }
    if (Date.now() > deadline) {
      throw new Error(`The focus would not stay on ${target.toString()} (${String(tries)} tries in ${String(within / 1000)} s); ${await holder(page)} took it.`);
    }
  }
}

/** Focus `target` once the page has settled, prove it holds the focus, then press Enter on it. */
export async function focusThenEnter(page: Page, target: Locator, within = SETTLE_MS): Promise<void> {
  await focusHeld(page, target, within);
  await page.keyboard.press("Enter");
}
