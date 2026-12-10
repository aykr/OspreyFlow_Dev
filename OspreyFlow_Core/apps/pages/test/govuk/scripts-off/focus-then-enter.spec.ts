// The shared focus-then-Enter helper with scripts off (0.7.5 UX item 2; `CLAUDE.md` rules 13 and 15): the flake PC12 and AO9 hit under
// load, made on purpose. The page an Enter opens has an address naming a fragment that can take focus (`#drawer`), and the browser's own
// "scroll to the fragment" step, which focuses the drawer as loading ends, is made to come between the test's `focus()` and its Enter:
// the order a loaded runner gave by chance.
// The old `canvasWalk`'s own red is the CI run, not a local plant: PC12 and AO9 failed in run 3 r2 (48489267558) through the existing
// code. It could not be planted here, because `canvasWalk` waits for `load` first, so the step would have to land after the load event.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { DATASET, PIPELINE_ID, startEditorService } from "../../support/pipelineEditorConduit.js";
import { focusHeld, focusThenEnter } from "../focusThenEnter.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

// The next page's stylesheet is held back this long at most, so its load, and with it the browser's step for `#drawer`, waits.
const HELD_MS = 1_500;

/** The same page, but its Enter first lets the held stylesheet through and waits for the load to end and the step to run. */
function enterLate(page: Page, release: () => void): Page {
  const keyboard = new Proxy(page.keyboard, {
    get(target, key) {
      if (key === "press") {
        return async (...args: Parameters<Page["keyboard"]["press"]>): Promise<void> => {
          release();
          await page.waitForLoadState("load");
          await page.waitForTimeout(300);
          await target.press(...args);
        };
      }
      const v: unknown = Reflect.get(target, key);
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
  return new Proxy(page, {
    get(target, key) {
      if (key === "keyboard") return keyboard;
      const v: unknown = Reflect.get(target, key);
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}

/**
 * PC12's walk to the step's drawer (`pipelineCanvasWalk.ts`), by Enter on the list's step, with the next page's stylesheet held back;
 * ends once the address has moved, with the page still loading. Returns the page as `enterLate` gives it.
 */
async function toStepDrawerWithLoadHeld(page: Page, base: string): Promise<Page> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}`);
  let release = (): void => undefined;
  const held = new Promise<void>((done) => {
    release = done;
    setTimeout(done, HELD_MS);
  });
  await page.route(/\.css(\?|$)/, async (route) => {
    await held;
    await route.continue();
  });
  await page.getByRole("link", { name: /^Step \d+ Join Orders with suppliers$/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/&step=join_suppliers#drawer$/);
  return enterLate(page, release);
}

const box = (page: Page) => page.locator("figure.pipeline-canvas a[data-key='item:1']");

test.describe("focus then Enter, with scripts switched off, while the page is still loading", () => {
  test("the plant works: a bare focus() is taken by the browser's own step for #drawer as loading ends", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await toStepDrawerWithLoadHeld(page, s.base);
      await box(page).focus();
      await expect(box(page)).toBeFocused();
      await page.waitForLoadState("load");
      await expect(page.locator("#drawer")).toBeFocused();
      await expect(box(page)).not.toBeFocused();
    } finally {
      await s.stop();
    }
  });

  test("focusThenEnter waits for that step, so Enter on the box opens its drawer", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      const slow = await toStepDrawerWithLoadHeld(page, s.base);
      await focusThenEnter(slow, box(page));
      await expect(page).toHaveURL(/&item=1#drawer$/);
      await expect(page.getByRole("complementary", { name: "The drawer of Organisation" })).toBeVisible();
    } finally {
      await s.stop();
    }
  });
});

// Each branch where no focus will come is not waited on (the conductor's point 1): well under the helper's 10 s, whatever the load.
const NOT_WAITED_MS = 3_000;
const PIPELINE = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}`;
const stepLink = (page: Page) => page.getByRole("link", { name: /^Step \d+ Join Orders with suppliers$/ });

async function timedEnter(page: Page): Promise<number> {
  const started = Date.now();
  await focusThenEnter(page, stepLink(page));
  const took = Date.now() - started;
  await expect(page).toHaveURL(/&step=join_suppliers#drawer$/);
  return took;
}

test.describe("focus then Enter, with scripts switched off, where no fragment's focus will come", () => {
  test("an address with no fragment is not waited on", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}${PIPELINE}`);
      expect(await timedEnter(page)).toBeLessThan(NOT_WAITED_MS);
    } finally {
      await s.stop();
    }
  });

  test("a fragment naming an element that cannot take focus is not waited on", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}${PIPELINE}#made-heading`);
      const heading = page.locator("#made-heading");
      await expect(heading).toHaveCount(1);
      expect(await heading.evaluate((el) => el.matches("a[href], button, input, select, textarea, summary, [tabindex]"))).toBe(false);
      expect(await timedEnter(page)).toBeLessThan(NOT_WAITED_MS);
    } finally {
      await s.stop();
    }
  });

  test("a fragment naming no element at all is not waited on", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}${PIPELINE}#nothing-has-this-id`);
      expect(await timedEnter(page)).toBeLessThan(NOT_WAITED_MS);
    } finally {
      await s.stop();
    }
  });

  test("a focus that will not hold fails in words, naming what has the focus", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}${PIPELINE}`);
      const notFocusable = page.locator("#made-heading");
      await expect(focusHeld(page, notFocusable, 1_000)).rejects.toThrow(
        /^The focus would not stay on locator\('#made-heading'\) \(\d+ tries in 1 s\); the page itself \(body\) took it\.$/,
      );
    } finally {
      await s.stop();
    }
  });
});

// A navigation landing in the middle of the helper's own look at the page (PE55 and PE56 at `aec8b4732`, under load: a form's page was still
// being replaced when the helper's first `page.evaluate` ran, and the browser said "Execution context was destroyed, most likely because of
// a navigation"). The plant is that same error, made by the browser itself: the first `evaluate` the helper makes starts a navigation from
// inside the page, as the evaluation itself, and never returns, so it rejects the moment the old page goes.
function navigatesDuringFirstLook(page: Page, to: string): Page {
  let looks = 0;
  return new Proxy(page, {
    get(target, key) {
      if (key === "evaluate") {
        return (...args: unknown[]): Promise<unknown> => {
          looks += 1;
          if (looks === 1) {
            // Synchronously: with scripts off a page's own timers never run, but the evaluation does.
            return target.evaluate((next) => {
              location.href = next;
              return new Promise<never>(() => undefined);
            }, to);
          }
          return (target.evaluate as (...a: unknown[]) => Promise<unknown>)(...args);
        };
      }
      const v: unknown = Reflect.get(target, key);
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}

// A fragment whose focus step does not come (AK2 in the fifth narrowed run at `3b3eb6fc7`: the address was `…#main` after `page.goBack()`, and
// a history restore does not run the browser's focus step again, so `#main` never had the focus and the helper waited its whole 10 s and threw).
// The plant is that state: the address names a focusable target and the focus is on the page itself.
test.describe("focus then Enter, with scripts switched off, when the browser's focus step for the fragment does not come", () => {
  test("it waits only a little, then goes on, and Enter opens the step's drawer", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}${PIPELINE}&item=1#drawer`);
      await page.waitForLoadState("load");
      await expect(page.locator("#drawer")).toBeFocused();
      await page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
      });
      await expect(page.locator("#drawer")).not.toBeFocused();
      const started = Date.now();
      await focusThenEnter(page, stepLink(page));
      expect(Date.now() - started).toBeLessThan(8_000);
      await expect(page).toHaveURL(/&step=join_suppliers#drawer$/);
    } finally {
      await s.stop();
    }
  });
});

test.describe("focus then Enter, with scripts switched off, when a navigation lands in the middle of its look", () => {
  test("it looks again at the page now showing, and Enter opens the step's drawer", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}${PIPELINE}&item=1#drawer`);
      await page.waitForLoadState("load");
      const meanwhile = navigatesDuringFirstLook(page, `${PIPELINE}&item=2#drawer`);
      await focusThenEnter(meanwhile, stepLink(page));
      await expect(page).toHaveURL(/&step=join_suppliers#drawer$/);
    } finally {
      await s.stop();
    }
  });
});
