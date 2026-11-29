// The board page's picture under the page service's own security policy (slice GG4e1; ADR-152 decision 8; scenario BD51 to BD54 of
// `spec/08_ACCEPTANCE_SCENARIOS.md`), in Chromium and WebKit. The pages service is the real one, started for the GOV.UK tree with the
// real security headers, the real built stylesheet and the boards page's fixture Conduit (`../govuk/boardsServer.ts`); nothing of the
// policy is copied or stood in for here.
//
// For each page this records every `securitypolicyviolation` event (by an init script that listens before the page is parsed), the
// policy the response went out with, and what the browser drew: the picture's name, and each line's and item's computed stroke and dash,
// which only the linked stylesheet gives. `failures()` turns a record into what is wrong; the real page must have none. The planted
// fault (rule 15) is the real response with one thing changed, a `style` attribute on a line, its headers as the service sent them, and
// it runs through the same `failures()`, which must name it.
//
//   npm run test:csp --workspace apps/pages -- board-picture.spec.ts
import { expect, test } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../govuk/helpServer.js";
import type { Assets } from "../govuk/helpServer.js";
import { BOARD_TAB_ORDER, KEYBOARD_CASE, KEYBOARD_PERSON, QUAY_PATH, withBoards } from "../govuk/boardsServer.js";
import type { BoardsWorld } from "../govuk/boardsServer.js";

const PICTURE_NAME = "A picture of the board; the same items and links are in the tables below";
const TOO_LARGE = "This board is too large to draw here. Its items and links are all in the tables below.";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context, page }) => {
  await viaProxy(context);
  await page.addInitScript(() => {
    const scope = globalThis as unknown as { __CSP__?: string[]; addEventListener(type: string, listener: (e: { effectiveDirective: string; blockedURI: string }) => void): void };
    if (scope.__CSP__) return;
    const seen: string[] = [];
    scope.__CSP__ = seen;
    scope.addEventListener("securitypolicyviolation", (e) => {
      seen.push(`${e.effectiveDirective} refused ${e.blockedURI}`);
    });
  });
});

interface Painted {
  drawn: boolean;
  stroke: string;
  dash: string;
}

interface Run {
  policy: string;
  violations: string[];
  pictures: number;
  lines: Painted[];
  items: Painted[];
  /** The tokens' own values on the page, as `rgb(…)`. */
  warning: string;
  plain: string;
}

async function record(page: Page, policy: string): Promise<Run> {
  const painted = await page.evaluate(() => {
    const token = (name: string): string => {
      const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const parts = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
      return parts ? `rgb(${parts.slice(1).map((p) => parseInt(p, 16)).join(", ")})` : hex;
    };
    const resolve = (value: string): string => (/^var\((--[a-z0-9-]+)\)$/.exec(value) ? token(/^var\((--[a-z0-9-]+)\)$/.exec(value)?.[1] as string) : value);
    const read = (selector: string) =>
      [...document.querySelectorAll(selector)].map((el) => {
        const style = getComputedStyle(el);
        return { drawn: [...el.classList].some((c) => c.endsWith("--drawn")), stroke: style.stroke, dash: style.strokeDasharray };
      });
    return {
      violations: (globalThis as unknown as { __CSP__: string[] }).__CSP__,
      pictures: document.querySelectorAll("svg.board-picture").length,
      lines: read(".board-picture__line"),
      items: read(".board-picture__item"),
      warning: resolve("var(--warning)"),
      plain: resolve("var(--border-strong)"),
    };
  });
  return { policy, ...painted };
}

const dashes = (value: string): string => value.replace(/px/g, "").replace(/,/g, " ").replace(/\s+/g, " ").trim();

/** Everything wrong with a record. No refusal is excused: the page needs nothing the policy refuses. */
function failures(run: Run): string[] {
  const out = run.violations.map((v) => `policy violation: ${v}`);
  const styles = /(?:^|;)\s*style-src ([^;]*)/.exec(run.policy)?.[1] ?? "";
  if (!/'nonce-[^']+'/.test(styles) || styles.includes("unsafe-")) out.push(`the page was not served with the nonce-only style policy: ${run.policy || "(no policy)"}`);
  if (run.pictures !== 1) out.push(`${run.pictures} pictures`);
  if (run.lines.length === 0 || run.items.length === 0) out.push("nothing of the picture is drawn");
  for (const [kind, list] of [["line", run.lines], ["item", run.items]] as const) {
    for (const one of list) {
      if (one.drawn && (one.stroke !== run.warning || dashes(one.dash) !== "6 4")) out.push(`a drawn ${kind} is not dashed on the drawn colour: ${one.stroke}, ${one.dash}`);
      if (!one.drawn && (one.stroke !== run.plain || dashes(one.dash) !== "none")) out.push(`a loaded ${kind} is not plain: ${one.stroke}, ${one.dash}`);
    }
  }
  return out;
}

/** Signs in through the real route and gives the browser the session cookie. The service's cookie is `Secure` (the front proxy ends TLS
 * in a deployment), and WebKit keeps no `Secure` cookie from a loopback `http` address, where Chromium does: the sign-in is therefore
 * asked from outside the page, and the same cookie is given to the browser without that flag. Nothing else of it is changed. */
async function signIn(context: BrowserContext, base: string): Promise<void> {
  const answer = await fetch(`${base}/session/sign-in`, { redirect: "manual", headers: { "x-forwarded-proto": "https" } });
  const [pair = ""] = (answer.headers.get("set-cookie") ?? "").split(";");
  const [name = "", value = ""] = [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)];
  expect(name, "the sign-in set a session cookie").not.toBe("");
  await context.addCookies([{ name, value, domain: new URL(base).hostname, path: "/", httpOnly: true, secure: false, sameSite: "Lax" }]);
}

/** The Quay board's page, signed in; the policy is the one its own response carried. */
async function openQuay(page: Page, base: string): Promise<string> {
  await signIn(page.context(), base);
  const response = await page.goto(`${base}${QUAY_PATH}`);
  expect(response?.status()).toBe(200);
  return response?.headers()["content-security-policy"] ?? "";
}

/** A board of `count` loaded references with no stored place, each linked to the one before. */
function selection(count: number): BoardsWorld {
  const items = Array.from({ length: count }, (_, i) => ({ id: `k-ref-${i}`, type: "Vessel", properties: { name: `Ref ${i}` }, marking: "OFFICIAL" as const }));
  return {
    items,
    links: items.slice(1).map((item, i) => ({ id: `k-tie-${i}`, type: "KNOWS", source: `k-ref-${i}`, target: item.id, marking: "OFFICIAL" as const })),
    boards: [{ id: "k-quay", case_id: KEYBOARD_CASE, name: "Quay sketch", created_by: KEYBOARD_PERSON, created_at: "2026-11-10T09:30:00Z", shared: true, references: items.map((i) => i.id), drawn: [], layout: {}, storedOnly: true }],
  };
}

/** The pairs of item boxes that lie one on another, as the browser laid them out. */
const overlaps = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const boxes = [...document.querySelectorAll(".board-picture__item")].map((el) => el.getBoundingClientRect());
    let found = 0;
    boxes.forEach((a, i) => {
      for (const b of boxes.slice(i + 1)) if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) found += 1;
    });
    return found;
  });

test.describe("the board's picture under the page service's policy (scenario BD)", () => {
  test("the page draws the picture by class, with no refusal, as an image with its name and no stop of its own", async ({ page, browserName }) => {
    await withBoards(assets, async (base) => {
      const policy = await openQuay(page, base);
      await expect(page.getByRole("img", { name: PICTURE_NAME })).toBeVisible();
      const run = await record(page, policy);
      expect(failures(run)).toEqual([]);
      expect(run.items.map((i) => i.drawn)).toEqual([false, true]);
      expect(run.lines.map((l) => l.drawn)).toEqual([true]);
      expect(run.warning).not.toBe(run.plain);
      await expect(page.locator("[style]")).toHaveCount(0);
      // Nothing in the picture takes the focus, in either browser.
      const focusable = await page.evaluate(() =>
        [...document.querySelectorAll<SVGElement>("svg.board-picture, svg.board-picture *")].filter((el) => {
          el.focus();
          return document.activeElement === el;
        }).length,
      );
      expect(focusable).toBe(0);
      // And the page's stops are what they were. Walked by Tab in Chromium: WebKit on macOS leaves links and buttons out of the Tab
      // walk unless the system asks for them, so the walk there would say nothing of the picture.
      if (browserName === "chromium") expect(await tabOrder(page)).toEqual(BOARD_TAB_ORDER);
    });
  });

  test("a style attribute on a line, in the page as the service sends it, is refused by the policy and named", async ({ page }) => {
    await withBoards(assets, async (base) => {
      let planted = 0;
      await page.route(/\/cases\/boards\?/, async (route) => {
        const response = await route.fetch({ headers: { ...route.request().headers(), "x-forwarded-proto": "https" } });
        const body = await response.text();
        const changed = body.replace("<line ", '<line style="stroke-width:9" ');
        if (changed !== body) planted += 1;
        await route.fulfill({ response, body: changed });
      });
      const policy = await openQuay(page, base);
      await expect(page.getByRole("img", { name: PICTURE_NAME })).toBeVisible();
      await expect.poll(async () => (await record(page, policy)).violations.length).toBeGreaterThan(0);
      expect(planted).toBe(1);
      expect(failures(await record(page, policy)).join("\n")).toMatch(/policy violation: style-src(?:-attr)? refused/);
    });
  });

  test("references with no stored place stand on a grid, none on another, scaled to the page by the picture's own box", async ({ page }) => {
    await withBoards(
      assets,
      async (base) => {
        const policy = await openQuay(page, base);
        const run = await record(page, policy);
        expect(failures(run)).toEqual([]);
        expect(run.items).toHaveLength(61);
        expect(await overlaps(page)).toBe(0);
        const size = async () => (await page.locator("svg.board-picture").boundingBox()) as { width: number; height: number };
        const wide = await size();
        expect(wide.width).toBeGreaterThan(900);
        expect(wide.width).toBeLessThanOrEqual(960);
        expect(wide.height / wide.width).toBeCloseTo(1320 / 960, 1);
        // Never past 960 on a wide screen; narrower with a narrow one, its shape kept.
        await page.setViewportSize({ width: 1600, height: 900 });
        expect((await size()).width).toBeLessThanOrEqual(960);
        await page.setViewportSize({ width: 420, height: 700 });
        const narrow = await size();
        expect(narrow.width).toBeLessThanOrEqual(420);
        expect(narrow.height / narrow.width).toBeCloseTo(1320 / 960, 1);
        expect(await overlaps(page)).toBe(0);
      },
      ["investigate"],
      selection(61),
    );
  });

  test("500 items are drawn with no refusal, and the time to the first frame is recorded; 501 are not drawn", async ({ page, browserName }) => {
    await withBoards(
      assets,
      async (base) => {
        await signIn(page.context(), base);
        const times: number[] = [];
        let policy = "";
        for (let i = 0; i < 3; i += 1) {
          const started = Date.now();
          const response = await page.goto(`${base}${QUAY_PATH}`);
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
          times.push(Date.now() - started);
          policy = response?.headers()["content-security-policy"] ?? "";
        }
        const run = await record(page, policy);
        expect(failures(run)).toEqual([]);
        expect(run.items).toHaveLength(500);
        expect(run.lines).toHaveLength(499);
        console.log(`500 items, 499 links, ${browserName}: asked to first frame ${times.join(", ")} ms (the service, the fixture and the tables included)`);
      },
      ["investigate"],
      selection(500),
    );
    await withBoards(
      assets,
      async (base) => {
        await openQuay(page, base);
        await expect(page.getByText(TOO_LARGE)).toBeVisible();
        await expect(page.locator("svg")).toHaveCount(0);
        await expect(page.getByRole("table", { name: "Loaded items on this board" }).getByRole("row")).toHaveCount(502);
      },
      ["investigate"],
      selection(501),
    );
  });

  test("with scripts switched off the picture is there, and the tables with it", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      await viaProxy(context);
      const page = await context.newPage();
      await withBoards(assets, async (base) => {
        await openQuay(page, base);
        await expect(page.getByRole("img", { name: PICTURE_NAME })).toBeVisible();
        await expect(page.locator(".board-picture__item")).toHaveCount(2);
        await expect(page.getByRole("table", { name: "Links on this board" })).toBeVisible();
      });
    } finally {
      await context.close();
    }
  });
});
