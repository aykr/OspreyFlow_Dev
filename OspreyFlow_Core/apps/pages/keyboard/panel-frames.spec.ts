// The pages' panel frame, mounted on a page, by keyboard alone (slice PL8b; `CLAUDE.md` rule 13; ADR-152 decisions 3, 7 and 8;
// spec/02_GLASS_FRONTEND.md, "The ten panel actions"). One case per id of `PANEL_FRAME_ACTIONS` with scripts and one with
// scripts switched off, in the GOV.UK tree (the one tree since 0.7.5, slice D4), then the frame-scroll case (the owner's ruling of 24 November 2026) and the
// cases the brief's answers name: a page with no frame, a page that passes no timeline and no Details, and a browser whose
// shared storage names panels the Glass does not know.
//
// With scripts, every control is reached by Tab (`tabTo`: never `focus()`, so a control outside the tab order is a failure)
// and pressed with the keyboard. No `page.mouse` and no `.click()`, but for the frame-scroll case, which is about the wheel.
//
// **The page is a fixture of this runner and of nothing else.** No product page mounts the frame yet (the brief's answer 1),
// so the fixture is registered here, in the app this file builds, and never in `server/pageList.ts` or a tree's
// `routes.yaml` (the last case reads both). Everything else is the real thing: the real pages app with its real security
// headers, the tree's real layout and `panel-frame.njk`, the real assets built to a scratch folder (the stylesheet and
// `modules/panel-frame.ts`), and a real browser. The fixture's template is written to a temporary folder below. The server
// makes no call to a Conduit: there is none.
//
// What every scripted case also holds (`watch`): the browser reports no refusal by the page's security policy and no script
// error, the only `style` attributes in the live page are the frame's own custom properties (written by the one helper,
// through the CSSOM), and the frame makes no request.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { PANEL_FRAME_ACTIONS } from "@ospreyflow/glass-shared";

import { assertAllCovered, registerCovered } from "../../provedActions";
import { buildAssets } from "../scripts/assets.mjs";
import { createApp } from "../server/app.js";
import type { PagesTree } from "../server/config.js";
import { PAGES } from "../server/pageList.js";
import type { PageModule } from "../server/pages.js";
import { MemorySessionStore } from "../server/sessionStore.js";
import { generateSecret } from "../test/support/secret.js";

// ------------------------------------------------------------------------------------------------------- the fixture page

const FRAME_PATH = "/keyboard/panel-frames";
const SIDE_ONLY_PATH = "/keyboard/panel-frames-side-only";
const NO_FRAME_PATH = "/keyboard/panel-frames-none";
const UNKNOWN_PANEL_PATH = "/keyboard/panel-frames-unknown";

const SIDE_NAME = "side panel";
const FOUR_PANELS = [
  { id: "inspector", title: "Inspector" },
  { id: "metrics", title: "Metrics" },
  { id: "query-builder", title: "Query builder" },
  { id: "connections", title: "Find connections" },
];
const DEFAULT_ORDER = FOUR_PANELS.map((panel) => panel.id);

/** What each fixture page passes to its tree's frame. The four are passed out of order: the frame draws its own. */
const FRAMES = {
  [FRAME_PATH]: {
    side: { name: SIDE_NAME, panels: [FOUR_PANELS[3], FOUR_PANELS[1], FOUR_PANELS[0], FOUR_PANELS[2]] },
    timeline: { title: "Timeline" },
    details: true,
  },
  [SIDE_ONLY_PATH]: { side: { name: SIDE_NAME, panels: [FOUR_PANELS[0], FOUR_PANELS[1]] } },
  [UNKNOWN_PANEL_PATH]: { side: { name: SIDE_NAME, panels: [FOUR_PANELS[0], { id: "notes", title: "Notes" }] } },
} as const;

// Native elements only: the page has no stylesheet of its own and no inline style. A short list that scrolls is a textarea,
// a box that scrolls sideways is a textarea that does not wrap, and the page is made taller than the window by its own text.
const SCRIPT = `<script type="module" src="{{ asset('modules/panel-frame.ts') }}" nonce="{{ cspNonce }}"></script>`;
const ROWS = Array.from({ length: 40 }, (_, i) => `row ${i + 1}`).join("\n");
const VIEWS: Record<string, string> = {
  "fixture-panel-frames.njk": `{% extends "layout.njk" %}
{% from "panel-frame.njk" import panelFrame %}
{% set title = "Panel frame fixture" %}
{% set page = "keyboard-panel-frames" %}
{% block content %}
<h1>Panel frame fixture</h1>
{% call(part) panelFrame(frame) %}
{% if part == "main" %}<div id="canvas-stand-in"><label for="search">Search</label> <input id="search"></div>
{% elif part == "inspector" %}<label for="query">Query</label> <textarea id="query" rows="2"></textarea>
<label for="short-list">Short list</label> <textarea id="short-list" rows="2" data-box="short-list">${ROWS}</textarea>
<label for="sideways">Sideways</label> <textarea id="sideways" rows="1" cols="12" wrap="off" data-box="sideways">${"a long line that only scrolls sideways ".repeat(8)}</textarea>
{% for i in range(60) %}<p>Inspector row {{ i }}</p>{% endfor %}
{% elif part == "metrics" %}<p data-box="short-body">Metrics stand-in</p>
{% elif part == "query-builder" %}<p>Query builder stand-in</p>
{% elif part == "connections" %}<p>Find connections stand-in</p>
{% elif part == "timeline" %}<button type="button" class="btn">Play playback</button>
{% for i in range(60) %}<p>Event {{ i }}</p>{% endfor %}
{% endif %}
{% endcall %}
<section aria-label="Below the frame">{% for i in range(80) %}<p>Below the frame {{ i }}</p>{% endfor %}</section>
{% endblock %}
{% block scripts %}${SCRIPT}{% endblock %}
`,
  "fixture-no-frame.njk": `{% extends "layout.njk" %}
{% set title = "No panel frame fixture" %}
{% set page = "keyboard-no-frame" %}
{% block content %}
<h1>No panel frame</h1>
<div data-panel-header="inspector"><button type="button">A header that is not in a frame</button></div>
<button type="button" data-action="hide-side-panel">A button that is not in a frame</button>
{% endblock %}
{% block scripts %}${SCRIPT}{% endblock %}
`,
};

const fixturePage = (id: string, path: string, view: string, frame?: unknown): PageModule => ({
  id,
  path,
  methods: ["GET"],
  trees: ["govuk"],
  handler: (_req, res) => {
    res.render(view, { frame });
  },
});

const FIXTURE_PAGES: readonly PageModule[] = [
  fixturePage("fixture-frame", FRAME_PATH, "fixture-panel-frames", FRAMES[FRAME_PATH]),
  fixturePage("fixture-side-only", SIDE_ONLY_PATH, "fixture-panel-frames", FRAMES[SIDE_ONLY_PATH]),
  fixturePage("fixture-unknown-panel", UNKNOWN_PANEL_PATH, "fixture-panel-frames", FRAMES[UNKNOWN_PANEL_PATH]),
  fixturePage("fixture-no-frame", NO_FRAME_PATH, "fixture-no-frame"),
];

// ------------------------------------------------------------------------------------------------------------- the server

const TREES: readonly PagesTree[] = ["govuk"];
const servers = new Map<PagesTree, { base: string; stop(): Promise<void> }>();
let scratch = "";

async function startServer(tree: PagesTree, assets: { dir: string; manifest: Record<string, string> }, views: string) {
  const token = `eyJ${generateSecret(24)}.${generateSecret(40)}.${generateSecret(43)}`;
  const app = createApp({
    store: new MemorySessionStore(),
    sessionSecret: generateSecret(48),
    assets,
    tree,
    pages: FIXTURE_PAGES,
    functionIds: new Set(FIXTURE_PAGES.map((page) => page.id)),
    viewDirs: [views],
    log: () => undefined,
    identityProvider: {
      async signIn() {
        return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: `r-${token}`, idpSessionExpiresAt: Date.now() + 3_600_000 };
      },
    },
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  return {
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

test.beforeAll(async () => {
  scratch = mkdtempSync(join(tmpdir(), "ospreyflow-pages-panel-frames-"));
  for (const [name, text] of Object.entries(VIEWS)) writeFileSync(join(scratch, name), text);
  const dir = join(scratch, "assets");
  const built = await buildAssets({ outDir: dir });
  for (const tree of TREES) servers.set(tree, await startServer(tree, { dir, manifest: built.manifest }, scratch));
});

test.afterAll(async () => {
  for (const server of servers.values()) await server.stop();
  servers.clear();
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

// The front proxy says the request came over TLS, as it does in a deployment; the session cookie is `Secure`.
test.beforeEach(async ({ context }) => {
  await context.route("**/*", (route) => route.continue({ headers: { ...route.request().headers(), "x-forwarded-proto": "https" } }));
});

const baseOf = (tree: PagesTree): string => {
  const server = servers.get(tree);
  if (!server) throw new Error(`no server for the ${tree} tree`);
  return server.base;
};

/** Signs in and opens a fixture page, which must be served: on a refusal the message is the server's own page. */
async function open(page: Page, tree: PagesTree, path: string = FRAME_PATH): Promise<void> {
  await page.goto(`${baseOf(tree)}/session/sign-in`);
  const response = await page.goto(`${baseOf(tree)}${path}`);
  expect(response?.status(), await response?.text()).toBe(200);
}

/** Writes what this browser already holds, then loads the page again, so the frame starts from it. */
async function reloadHolding(page: Page, items: Record<string, unknown>): Promise<void> {
  await page.evaluate((held) => {
    localStorage.clear();
    for (const [key, value] of Object.entries(held)) localStorage.setItem(key, JSON.stringify(value));
  }, items);
  await page.reload();
}

const ORDER_KEY = "ospreyflow.side-panel-order";
const FOLDED_KEY = "ospreyflow.side-panels-folded";
const SIZES_KEY = "ospreyflow.layout-sizes";

const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null") as unknown, key);
const storedKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).sort());

// --------------------------------------------------------------------------------------------------------- what a case reads

const side = (page: Page) => page.locator('[data-panel-frame="side"]');
const timeline = (page: Page) => page.locator('[data-panel-frame="timeline"]');
const timelineBody = (page: Page) => page.locator("[data-panel-timeline-body]");
const work = (page: Page) => page.locator(".panel-frames__work");
const main = (page: Page) => page.locator(".panel-frames__main");
const slot = (page: Page, id: string) => page.locator(`[data-panel-slot="${id}"]`);
const body = (page: Page, id: string) => page.locator(`[data-panel-body="${id}"]`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const sash = (page: Page, name: string) => page.getByRole("separator", { name, exact: true });
/** The column's one *Arrange* menu (0.7.5 P5): a native `details`, so its summary is the control; it holds every panel's moves. The summary
 * reads "Arrange", as the prototype's panels do (`prototype_0606/INVENTORY.md`: "a: Arrange"), and its accessible name is "Arrange the
 * column" (`data-label-arrange` and `data-name-arrange` in `tree-govuk/panel-frame.njk`; `live-frame.test.ts` holds the pair), so it is found by
 * that name, as the other specs find it. Looking for "Arrange the column" as visible text never matched since P5. */
const arrange = (page: Page) => page.locator("summary[aria-label='Arrange the column']");

const slotOrder = (page: Page) => page.locator("[data-panel-slot]").evaluateAll((els) => els.map((el) => el.getAttribute("data-panel-slot")));

async function box(target: Locator) {
  const found = await target.boundingBox();
  if (!found) throw new Error("the element is not drawn");
  return found;
}
const widthOf = async (target: Locator) => Math.round((await box(target)).width);
const heightOf = async (target: Locator) => Math.round((await box(target)).height);
const cssOf = (target: Locator, property: string) => target.evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property);
/** Whether nothing lies on top of `target`: at its middle and just inside each corner, what is on top is the target. */
const uncovered = (target: Locator) =>
  target.evaluate((el) => {
    const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
    const points = [[left + width / 2, top + height / 2], [left + 3, top + 3], [right - 3, top + 3], [left + 3, bottom - 3], [right - 3, bottom - 3]];
    return points.every(([x, y]) => el.contains(document.elementFromPoint(x ?? 0, y ?? 0)));
  });

/** Reaches `target` by pressing Tab from where focus is: the proof that a keyboard can get to it. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  const here = () => target.evaluate((el) => el === document.activeElement);
  // Two passes of the page are more than enough: the page has fewer than sixty stops.
  for (let i = 0; i < 120; i += 1) {
    if (await here()) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press("Enter");
}

interface Watch {
  violations(): Promise<string[]>;
  errors: string[];
  requests: string[];
}

/** Watches a page from before it loads: the policy's refusals, script errors, and any request a script makes. */
async function watch(page: Page): Promise<Watch> {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("request", (request) => {
    if (["fetch", "xhr", "websocket", "eventsource", "ping"].includes(request.resourceType())) requests.push(request.url());
  });
  await page.addInitScript(() => {
    const held = window as unknown as { cspRefusals: string[] };
    held.cspRefusals = [];
    document.addEventListener("securitypolicyviolation", (event) => held.cspRefusals.push(`${event.violatedDirective} ${event.blockedURI}`));
  });
  return { errors, requests, violations: () => page.evaluate(() => (window as unknown as { cspRefusals: string[] }).cspRefusals) };
}

async function expectClean(page: Page, watched: Watch): Promise<void> {
  expect(await watched.violations(), "the security policy refused nothing").toEqual([]);
  expect(watched.errors, "no script error").toEqual([]);
  expect(watched.requests, "the frame makes no request").toEqual([]);
  const others = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>("[style]")).flatMap((el) =>
      Array.from(el.style)
        .filter((property) => !/^--panel-frame-(side-width|panel-height|timeline-height)$/.test(property))
        .map((property) => `${el.tagName.toLowerCase()}: ${property}`),
    ),
  );
  expect(others, "the only styles written are the frame's own sizes").toEqual([]);
}

function covered(tree: PagesTree, scripts: "on" | "off", id: (typeof PANEL_FRAME_ACTIONS)[number]): void {
  registerCovered("PANEL_FRAME_ACTIONS", id);
  registerCovered(`PANEL_FRAME_ACTIONS (${tree} tree, scripts ${scripts})`, id);
}

const BUTTON_CLASS: Record<PagesTree, RegExp> = { govuk: /(^| )govuk-button( |$)/ };

// ------------------------------------------------------------------------------------------------------------ with scripts

for (const tree of TREES) {
  test.describe(`${tree} tree, with scripts`, () => {
    test.use({ viewport: { width: 1200, height: 800 } });
    let watched: Watch;
    test.beforeEach(async ({ page }) => {
      watched = await watch(page);
    });
    test.afterEach(async ({ page }, info) => {
      // Every case that opened a page: the one that only reads the covered list opens none.
      if (info.status === "passed" && page.url() !== "about:blank") await expectClean(page, watched);
    });

    test("hide and show the side panel: Hide leaves a strip with the contents kept, Show brings it back, and a reload opens it", async ({ page }) => {
      await open(page, tree);
      await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
      expect(await widthOf(side(page))).toBe(340);
      await expect(button(page, "Hide the side panel")).toHaveClass(BUTTON_CLASS[tree]);
      await page.getByLabel("Query", { exact: true }).fill("person where family_name = Volkov");
      await press(page, button(page, "Hide the side panel"));
      await expect(side(page)).toHaveAttribute("data-panel-mode", "collapsed");
      expect(await widthOf(side(page))).toBeLessThan(60);
      await expect(slot(page, "inspector")).toBeHidden();
      await expect(button(page, "Hide the side panel")).toHaveCount(0);
      // The button just pressed is gone, so focus is on the one that undoes it, not lost to the page.
      await expect(button(page, "Show the side panel")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
      await expect(button(page, "Hide the side panel")).toBeFocused();
      await expect(page.getByLabel("Query", { exact: true })).toHaveValue("person where family_name = Volkov");
      await page.keyboard.press("Enter");
      await expect(side(page)).toHaveAttribute("data-panel-mode", "collapsed");
      // ADR-082 Amendment 1 (the owner, 5 December 2026): Hide is remembered in this browser, so a reload opens the panel hidden; Show is
      // remembered too, and a reload then opens it at its width.
      expect(await storedKeys(page)).toEqual(["ospreyflow.side-panel-hidden"]);
      expect(await page.evaluate(() => localStorage.getItem("ospreyflow.side-panel-hidden"))).toBe("true");
      await page.reload();
      await expect(side(page)).toHaveAttribute("data-panel-mode", "collapsed");
      await button(page, "Show the side panel").focus();
      await page.keyboard.press("Enter");
      await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
      expect(await page.evaluate(() => localStorage.getItem("ospreyflow.side-panel-hidden"))).toBe("false");
      await page.reload();
      await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
      expect(await widthOf(side(page))).toBe(340);
      covered(tree, "on", "hide-and-show-the-side-panel-by-keyboard");
    });

    test("open the side panel to the full width and return: it covers the whole work area and what it covers leaves the tab order", async ({ page }) => {
      await open(page, tree);
      await press(page, button(page, "Open the side panel to the full width"));
      await expect(side(page)).toHaveAttribute("data-panel-mode", "full");
      const area = await box(work(page));
      const full = await box(side(page));
      for (const key of ["x", "y", "width", "height"] as const) expect(Math.abs(full[key] - area[key]), key).toBeLessThanOrEqual(1);
      await expect(button(page, "Return the side panel to its normal width")).toBeFocused();
      await expect(button(page, "Open the side panel to the full width")).toHaveCount(0);
      // Focus is never put on what the panel covers (WCAG 2.4.11).
      await expect(main(page)).toHaveAttribute("inert", "");
      for (let i = 0; i < 40; i += 1) {
        await page.keyboard.press("Tab");
        expect(await page.evaluate(() => document.activeElement?.closest(".panel-frames__main") ?? null)).toBeNull();
      }
      await press(page, button(page, "Return the side panel to its normal width"));
      await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
      expect(await widthOf(side(page))).toBe(340);
      await expect(button(page, "Open the side panel to the full width")).toBeFocused();
      await expect(main(page)).not.toHaveAttribute("inert");
      await page.keyboard.press("Enter");
      await expect(side(page)).toHaveAttribute("data-panel-mode", "full");
      expect(await storedKeys(page)).toEqual([]);
      await page.reload();
      await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
      covered(tree, "on", "open-the-side-panel-to-the-full-width-and-return-by-keyboard");
    });

    test("hide and show the timeline: it opens folded, shows its 130px plot, and hidden it holds no tab stop", async ({ page }) => {
      await open(page, tree);
      await expect(timeline(page)).toHaveAttribute("data-panel-open", "false");
      await expect(timelineBody(page)).toBeHidden();
      expect(await heightOf(timeline(page))).toBeLessThanOrEqual(36);
      const workBefore = await heightOf(work(page));
      await expect(button(page, "Show the timeline")).toHaveAttribute("aria-expanded", "false");
      await press(page, button(page, "Show the timeline"));
      await expect(timeline(page)).toHaveAttribute("data-panel-open", "true");
      expect(await heightOf(timelineBody(page))).toBe(130);
      expect(await heightOf(work(page))).toBeLessThan(workBefore - 120);
      await expect(button(page, "Play playback")).toBeVisible();
      await expect(button(page, "Hide the timeline")).toBeFocused();
      await expect(button(page, "Hide the timeline")).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Enter");
      await expect(timeline(page)).toHaveAttribute("data-panel-open", "false");
      await expect(button(page, "Show the timeline")).toBeFocused();
      await expect(button(page, "Play playback")).toHaveCount(0);
      await expect(sash(page, "Resize the timeline")).toHaveCount(0);
      for (let i = 0; i < 4; i += 1) {
        await page.keyboard.press("Tab");
        expect(await page.evaluate(() => document.activeElement?.closest("[data-panel-timeline-body]") ?? null)).toBeNull();
      }
      await press(page, button(page, "Show the timeline"));
      expect(await storedKeys(page)).toEqual([]);
      await page.reload();
      await expect(timeline(page)).toHaveAttribute("data-panel-open", "false");
      covered(tree, "on", "hide-and-show-the-timeline-by-keyboard");
    });

    test("move a side panel up and down: from its Arrange menu, with Enter alone, and the order is kept", async ({ page }) => {
      await open(page, tree);
      expect(await slotOrder(page)).toEqual(DEFAULT_ORDER);
      await expect(button(page, "Move up the metrics")).toHaveCount(0); // in the menu, which is shut
      await press(page, arrange(page));
      await expect(button(page, "Move up the metrics")).toBeVisible();
      await press(page, button(page, "Move up the metrics"));
      await expect.poll(() => slotOrder(page)).toEqual(["metrics", "inspector", "query-builder", "connections"]);
      // Now at the top: the same button is unavailable, does nothing, and still has focus.
      await expect(button(page, "Move up the metrics")).toHaveAttribute("aria-disabled", "true");
      await expect(button(page, "Move up the metrics")).toBeFocused();
      await page.keyboard.press("Enter");
      expect(await slotOrder(page)).toEqual(["metrics", "inspector", "query-builder", "connections"]);
      await press(page, button(page, "Move down the metrics"));
      await expect.poll(() => slotOrder(page)).toEqual(DEFAULT_ORDER);
      await expect(button(page, "Move down the metrics")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect.poll(() => slotOrder(page)).toEqual(["inspector", "query-builder", "metrics", "connections"]);
      // This browser, under the workspace's own key.
      expect(await stored(page, ORDER_KEY)).toEqual(["inspector", "query-builder", "metrics", "connections"]);
      await page.reload();
      expect(await slotOrder(page)).toEqual(["inspector", "query-builder", "metrics", "connections"]);
      covered(tree, "on", "move-a-side-panel-up-and-down-by-keyboard");
    });

    test("move a side panel with Alt+Up and Alt+Down on its header, with no menu opened and focus kept", async ({ page }) => {
      await open(page, tree);
      const name = button(page, "Query builder");
      await tabTo(page, name);
      await page.keyboard.press("Alt+ArrowUp");
      await expect.poll(() => slotOrder(page)).toEqual(["inspector", "query-builder", "metrics", "connections"]);
      await expect(name).toBeFocused();
      await page.keyboard.press("Alt+ArrowUp");
      await expect.poll(() => slotOrder(page)).toEqual(["query-builder", "inspector", "metrics", "connections"]);
      await page.keyboard.press("Alt+ArrowUp"); // at the top: nothing
      expect(await slotOrder(page)).toEqual(["query-builder", "inspector", "metrics", "connections"]);
      await page.keyboard.press("Alt+ArrowDown");
      await expect.poll(() => slotOrder(page)).toEqual(["inspector", "query-builder", "metrics", "connections"]);
      await expect(name).toBeFocused();
      await expect(button(page, "Move up the query builder")).toHaveCount(0);
      // The Arrange control is the column's, not a header's: the keys belong to a header, so Alt+Down on it moves nothing.
      await tabTo(page, arrange(page));
      await page.keyboard.press("Alt+ArrowDown");
      expect(await slotOrder(page)).toEqual(["inspector", "query-builder", "metrics", "connections"]);
      await tabTo(page, name);
      await page.keyboard.press("Alt+ArrowDown");
      await expect.poll(() => slotOrder(page)).toEqual(DEFAULT_ORDER);
      await expect(name).toBeFocused();
      await page.keyboard.press("Alt+ArrowDown");
      await expect.poll(() => slotOrder(page)).toEqual(["inspector", "metrics", "connections", "query-builder"]);
      expect(await stored(page, ORDER_KEY)).toEqual(["inspector", "metrics", "connections", "query-builder"]);
      await page.reload();
      expect(await slotOrder(page)).toEqual(["inspector", "metrics", "connections", "query-builder"]);
      covered(tree, "on", "move-a-side-panel-with-alt-arrows-by-keyboard");
    });

    test("fold a side panel from its name: the Inspector alone opens at first, and what is folded is kept", async ({ page }) => {
      await open(page, tree);
      await expect(button(page, "Inspector")).toHaveAttribute("aria-expanded", "true");
      for (const name of ["Metrics", "Query builder", "Find connections"]) await expect(button(page, name)).toHaveAttribute("aria-expanded", "false");
      await expect(body(page, "metrics")).toBeHidden();
      expect(await heightOf(slot(page, "metrics"))).toBeLessThan(44); // the header alone
      const inspectorAlone = await heightOf(slot(page, "inspector"));
      await press(page, button(page, "Metrics"));
      await expect(button(page, "Metrics")).toHaveAttribute("aria-expanded", "true");
      await expect(body(page, "metrics")).toBeVisible();
      expect(await heightOf(slot(page, "metrics"))).toBeGreaterThan(80);
      expect(await heightOf(slot(page, "inspector"))).toBeLessThan(inspectorAlone);
      await expect(button(page, "Metrics")).toBeFocused();
      expect(await stored(page, FOLDED_KEY)).toEqual(["query-builder", "connections"]);
      await page.reload();
      await expect(button(page, "Metrics")).toHaveAttribute("aria-expanded", "true");
      await press(page, button(page, "Metrics"));
      await expect(button(page, "Metrics")).toHaveAttribute("aria-expanded", "false");
      await expect(body(page, "metrics")).toBeHidden();
      await expect(sash(page, "Resize the metrics")).toHaveCount(0);
      await page.reload();
      await expect(button(page, "Metrics")).toHaveAttribute("aria-expanded", "false");
      covered(tree, "on", "fold-a-side-panel-by-keyboard");
    });

    test("resize the side panel with its sash: the arrows step it, Home resets it, and the width is kept", async ({ page }) => {
      await open(page, tree);
      const edge = sash(page, "Resize the side panel");
      await tabTo(page, edge);
      await expect(edge).toHaveAttribute("aria-orientation", "vertical");
      await expect(edge).toHaveAttribute("aria-valuenow", "340");
      await expect(edge).toHaveAttribute("aria-valuemin", "300");
      await expect(edge).toHaveAttribute("aria-valuemax", "480");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await expect.poll(() => widthOf(side(page))).toBe(372);
      await expect(edge).toHaveAttribute("aria-valuenow", "372");
      // The canvas gave the room up: the two share the work area.
      expect(Math.abs((await widthOf(main(page))) + 372 - (await widthOf(work(page))))).toBeLessThanOrEqual(1);
      await page.keyboard.press("Shift+ArrowRight"); // a large step back
      await expect.poll(() => widthOf(side(page))).toBe(308);
      expect(await stored(page, SIZES_KEY)).toMatchObject({ sideWidth: 308 });
      await page.reload();
      expect(await widthOf(side(page))).toBe(308);
      await tabTo(page, sash(page, "Resize the side panel"));
      await page.keyboard.press("Home");
      await expect.poll(() => widthOf(side(page))).toBe(340);
      // Hidden, the strip is its own width, whatever width is kept; shown, it is the kept width again.
      await page.keyboard.press("ArrowLeft");
      await press(page, button(page, "Hide the side panel"));
      await expect.poll(() => widthOf(side(page))).toBeLessThan(60);
      await page.keyboard.press("Enter");
      await expect.poll(() => widthOf(side(page))).toBe(356);
      covered(tree, "on", "resize-the-side-panel-by-keyboard");
    });

    test("resize a stacked panel with the sash below it: it takes a height of its own, and Home lets it share again", async ({ page }) => {
      await open(page, tree);
      await reloadHolding(page, { [FOLDED_KEY]: [] });
      const before = await heightOf(slot(page, "inspector"));
      const edge = sash(page, "Resize the inspector");
      // The last panel takes what is left, so it has no sash.
      await expect(sash(page, "Resize the find connections")).toHaveCount(0);
      await expect(sash(page, "Resize the query builder")).toHaveCount(1);
      await tabTo(page, edge);
      await expect(edge).toHaveAttribute("aria-orientation", "horizontal");
      await expect(edge).toHaveAttribute("aria-valuemin", "48");
      await expect(edge).toHaveAttribute("aria-valuenow", String(before));
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await expect.poll(() => heightOf(slot(page, "inspector"))).toBe(before + 32);
      await expect(edge).toHaveAttribute("aria-valuenow", String(before + 32));
      expect(await stored(page, SIZES_KEY)).toMatchObject({ panelHeights: { inspector: before + 32 } });
      await page.reload();
      expect(await heightOf(slot(page, "inspector"))).toBe(before + 32);
      await tabTo(page, sash(page, "Resize the inspector"));
      await page.keyboard.press("Home");
      await expect.poll(() => heightOf(slot(page, "inspector"))).toBe(before);
      expect(await stored(page, SIZES_KEY)).toMatchObject({ panelHeights: {} });
      // The sash goes with the place, not the panel: moved to the bottom, a panel has none, and one with a height of its own
      // takes what is left while it is last.
      await page.keyboard.press("ArrowDown");
      await tabTo(page, button(page, "Inspector"));
      for (let i = 0; i < 3; i += 1) await page.keyboard.press("Alt+ArrowDown");
      await expect.poll(() => slotOrder(page)).toEqual(["metrics", "query-builder", "connections", "inspector"]);
      await expect(sash(page, "Resize the inspector")).toHaveCount(0);
      await expect(sash(page, "Resize the find connections")).toHaveCount(1);
      await expect(slot(page, "inspector")).not.toHaveAttribute("data-panel-height");
      covered(tree, "on", "resize-a-stacked-panel-by-keyboard");
    });

    test("resize the timeline with the sash above it: the arrows step it, the height is kept, and a small window only draws less", async ({ page }) => {
      await open(page, tree);
      await press(page, button(page, "Show the timeline"));
      const edge = sash(page, "Resize the timeline");
      await tabTo(page, edge);
      await expect(edge).toHaveAttribute("aria-valuenow", "130");
      await expect(edge).toHaveAttribute("aria-valuemin", "96");
      await expect(edge).toHaveAttribute("aria-valuemax", "560"); // seven tenths of 800
      await page.keyboard.press("ArrowUp");
      await expect.poll(() => heightOf(timelineBody(page))).toBe(146);
      expect(await stored(page, SIZES_KEY)).toMatchObject({ timelineHeight: 146 });
      await page.reload();
      await press(page, button(page, "Show the timeline"));
      await expect.poll(() => heightOf(timelineBody(page))).toBe(146);
      await tabTo(page, sash(page, "Resize the timeline"));
      await page.keyboard.press("Home");
      await expect.poll(() => heightOf(timelineBody(page))).toBe(130);
      // A kept height taller than a smaller window allows is drawn at the limit and left as it is kept.
      await reloadHolding(page, { [SIZES_KEY]: { sideWidth: 340, timelineHeight: 500, panelHeights: {} } });
      await press(page, button(page, "Show the timeline"));
      await expect.poll(() => heightOf(timelineBody(page))).toBe(500);
      await page.setViewportSize({ width: 1200, height: 600 });
      await expect.poll(() => heightOf(timelineBody(page))).toBe(420);
      await expect(sash(page, "Resize the timeline")).toHaveAttribute("aria-valuemax", "420");
      expect(await stored(page, SIZES_KEY)).toMatchObject({ timelineHeight: 500 });
      covered(tree, "on", "resize-the-timeline-by-keyboard");
    });

    test("Details closes and opens the side panel, docked at 1200px and wider and over the canvas below it", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await open(page, tree);
      const details = button(page, "Details");
      await expect(details).toHaveAttribute("aria-pressed", "true");
      expect(await cssOf(side(page), "position")).not.toBe("absolute");
      await press(page, details);
      await expect(details).toHaveAttribute("aria-pressed", "false");
      await expect(side(page)).toHaveAttribute("data-panel-mode", "collapsed");
      await expect(details).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(details).toHaveAttribute("aria-pressed", "true");
      await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");

      await page.setViewportSize({ width: 1100, height: 900 });
      await page.reload();
      // Closed to start with, and no strip: Details brings it back.
      await expect(side(page)).toBeHidden();
      await expect(button(page, "Show the side panel")).toHaveCount(0);
      await expect(details).toHaveAttribute("aria-pressed", "false");
      const canvasWidth = await widthOf(main(page));
      await press(page, details);
      await expect(side(page)).toBeVisible();
      await expect(details).toHaveAttribute("aria-pressed", "true");
      expect(await cssOf(side(page), "position")).toBe("absolute");
      expect(await cssOf(side(page), "box-shadow")).not.toBe("none");
      expect(await widthOf(side(page))).toBe(340);
      expect(await widthOf(main(page)), "the panel lies over the canvas, which keeps its width").toBe(canvasWidth);
      await expect(sash(page, "Resize the side panel")).toHaveCount(0);
      // Over the canvas, and not over *Details*: it has focus, and it is what closes the panel again (WCAG 2.4.11).
      await expect(details).toBeFocused();
      expect(await uncovered(details), "Details is not under the panel it opened").toBe(true);
      await page.setViewportSize({ width: 400, height: 900 });
      expect(await uncovered(details), "nor in a window the panel all but fills").toBe(true);
      await press(page, details);
      await expect(side(page)).toBeHidden();
      expect(await storedKeys(page)).toEqual([]);
      covered(tree, "on", "close-and-open-the-details-panel-by-keyboard");
    });

    // Below 1200px a closed column on a page with *Details* has no strip, so *Show* cannot be shown: *Details* is what undoes
    // the column's own *Hide* there, from the overlay and from the full width.
    test("below 1200px the column's own Hide, on a page with Details, leaves focus on Details, which opens it again", async ({ page }) => {
      await page.setViewportSize({ width: 1100, height: 900 });
      await open(page, tree);
      const details = button(page, "Details");
      await press(page, details);
      await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
      await press(page, button(page, "Hide the side panel"));
      await expect(side(page)).toBeHidden();
      await expect(details).toBeFocused();
      await expect(details).toHaveAttribute("aria-pressed", "false");
      // Focus is where the next key press does something: it opens the column again.
      await page.keyboard.press("Enter");
      await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
      // From the full width, where *Details* was under the column and out of reach until this press.
      await press(page, button(page, "Open the side panel to the full width"));
      await expect(main(page)).toHaveAttribute("inert", "");
      await press(page, button(page, "Hide the side panel"));
      await expect(side(page)).toBeHidden();
      await expect(details).toBeFocused();
      await expect(main(page)).not.toHaveAttribute("inert");
    });

    test("a page that passes no timeline and no Details gets neither, and its closed column keeps a strip that opens it", async ({ page }) => {
      await page.setViewportSize({ width: 1100, height: 800 });
      await open(page, tree, SIDE_ONLY_PATH);
      await expect(timeline(page)).toHaveCount(0);
      await expect(button(page, "Details")).toHaveCount(0);
      await expect(button(page, "Show the timeline")).toHaveCount(0);
      expect(await slotOrder(page)).toEqual(["inspector", "metrics"]);
      // Below 1200px the column starts closed; with no Details on the page, its strip is the way back.
      await expect(side(page)).toHaveAttribute("data-panel-mode", "collapsed");
      await press(page, button(page, "Show the side panel"));
      await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
      expect(await cssOf(side(page), "position")).toBe("absolute");
      await press(page, button(page, "Hide the side panel"));
      await expect(button(page, "Show the side panel")).toBeFocused();
    });

    test("panels the Glass does not know, written to the shared storage, are ignored and never an error", async ({ page }) => {
      await open(page, tree);
      await reloadHolding(page, { [ORDER_KEY]: ["notes", "connections", "inspector"], [FOLDED_KEY]: ["notes"] });
      expect(await slotOrder(page)).toEqual(["connections", "inspector", "metrics", "query-builder"]);
      // A fold that names no known panel is not a choice: the normal state is used (the Inspector alone open).
      await expect(button(page, "Inspector")).toHaveAttribute("aria-expanded", "true");
      await expect(button(page, "Metrics")).toHaveAttribute("aria-expanded", "false");
      await reloadHolding(page, { [FOLDED_KEY]: ["notes", "inspector"] });
      await expect(button(page, "Inspector")).toHaveAttribute("aria-expanded", "false");
      await expect(button(page, "Metrics")).toHaveAttribute("aria-expanded", "true");
      await press(page, button(page, "Metrics"));
      expect(await stored(page, FOLDED_KEY)).toEqual(["inspector", "metrics"]);
    });

    test("a page with no frame: the module is loaded and attaches nothing, adds no control and reads nothing", async ({ page }) => {
      await page.addInitScript(() => {
        const held = window as unknown as { storageReads: string[] };
        held.storageReads = [];
        const read = Storage.prototype.getItem;
        Storage.prototype.getItem = function (this: Storage, key: string) {
          held.storageReads.push(key);
          return read.call(this, key);
        };
      });
      const reads = () => page.evaluate(() => (window as unknown as { storageReads: string[] }).storageReads);
      // The same instrument sees the reads of a page that has a frame, so "none" below is a finding and not a blind spot.
      await open(page, tree);
      expect(await reads()).toEqual(expect.arrayContaining([ORDER_KEY, FOLDED_KEY, SIZES_KEY]));
      const scripts: number[] = [];
      page.on("response", (response) => {
        if (/\/assets\/pages\/panel-frame-[A-Z0-9]{8}\.js$/.test(response.url())) scripts.push(response.status());
      });
      await open(page, tree, NO_FRAME_PATH);
      await page.waitForLoadState("load");
      expect(scripts, "the module was loaded on this page").toEqual([200]);
      expect(await reads()).toEqual([]);
      const mainContent = page.locator("main");
      await expect(mainContent.locator("button, summary, [role=separator]")).toHaveCount(2); // the page's own two
      await expect(mainContent.locator("[data-panel-mode], [data-panel-open], [data-folded], [aria-expanded], [style]")).toHaveCount(0);
      await press(page, button(page, "A button that is not in a frame"));
      await tabTo(page, button(page, "A header that is not in a frame"));
      await page.keyboard.press("Alt+ArrowDown");
      expect(await storedKeys(page)).toEqual([]);
      await expect(mainContent.locator("[data-panel-mode]")).toHaveCount(0);
    });

    // The owner's ruling of 24 November 2026 ("frame-scroll.spec.ts is in scope"), as the workspace's own
    // `keyboard/frame-scroll.spec.ts` holds it: a wheel that starts in a box of the frame that scrolls stops at that box's end and
    // never moves the page; a box inside another still hands the wheel on; a sideways box never swallows a vertical wheel; and
    // a wheel over a part that does not scroll still scrolls the page.
    test("frame scroll: wheeling past a panel's end leaves the page where it was, and nothing else changes", async ({ page }) => {
      await open(page, tree);
      expect(await page.evaluate(() => document.scrollingElement!.scrollHeight > document.scrollingElement!.clientHeight), "the page can scroll").toBe(true);
      const scrolled = () => page.evaluate(() => window.scrollY);
      const top = () => page.evaluate(() => window.scrollTo(0, 0));
      const wheelOver = async (target: Locator, times: number) => {
        const at = await box(target);
        await page.mouse.move(at.x + Math.min(at.width / 2, 100), at.y + Math.min(at.height / 2, 12));
        for (let i = 0; i < times; i += 1) await page.mouse.wheel(0, 400);
        await page.waitForTimeout(250);
      };
      const state = (target: Locator) => target.evaluate((el) => ({ top: el.scrollTop, atEnd: el.scrollTop + el.clientHeight >= el.scrollHeight - 1 }));

      // A short list inside a panel hands the wheel to the panel around it.
      const shortList = page.locator('[data-box="short-list"]');
      await shortList.scrollIntoViewIfNeeded();
      await top();
      await wheelOver(shortList, 12);
      expect((await state(shortList)).atEnd, "the list scrolled to its end").toBe(true);
      expect((await state(body(page, "inspector"))).top, "then the panel scrolled").toBeGreaterThan(0);

      // A box that scrolls only sideways never swallows a vertical wheel.
      await body(page, "inspector").evaluate((el) => (el.scrollTop = 0));
      await top();
      await wheelOver(page.locator('[data-box="sideways"]'), 2);
      expect((await state(body(page, "inspector"))).top, "the panel scrolled").toBeGreaterThan(0);

      // The panel's own end holds the wheel.
      await wheelOver(body(page, "inspector"), 40);
      expect((await state(body(page, "inspector"))).atEnd, "the panel scrolled to its end").toBe(true);
      expect(await scrolled(), "the page did not move").toBe(0);

      // So does the timeline's. It is brought into the window first: under the frame's bars (G4's frame) it begins below an
      // 800px window's fold, where a wheel reaches nothing of the frame and scrolls the page. Where the page then stands, the
      // wheel leaves it.
      await press(page, button(page, "Show the timeline"));
      await top();
      await timelineBody(page).scrollIntoViewIfNeeded();
      const standing = await scrolled();
      await wheelOver(timelineBody(page), 40);
      expect((await state(timelineBody(page))).atEnd, "the timeline scrolled to its end").toBe(true);
      expect(await scrolled(), "the page did not move").toBe(standing);

      // A part that does not scroll still scrolls the page: a panel with little in it, and the canvas.
      await press(page, button(page, "Metrics"));
      await press(page, button(page, "Hide the timeline"));
      await top();
      await wheelOver(page.locator('[data-box="short-body"]'), 3);
      expect(await scrolled(), "over a panel with nothing to scroll, the page scrolled").toBeGreaterThan(0);
      await top();
      await wheelOver(page.locator("#canvas-stand-in"), 3);
      expect(await scrolled(), "over the canvas, the page scrolled").toBeGreaterThan(0);
    });

    test(`every panel-frame action has a case above, in the ${tree} tree with scripts`, () => {
      assertAllCovered(`PANEL_FRAME_ACTIONS (${tree} tree, scripts on)`, PANEL_FRAME_ACTIONS);
    });
  });

  // ---------------------------------------------------------------------------------------------------- scripts switched off
  // spec/02's *Scripts off* column, row by row: every panel open, at its default size and in its default order, whatever this
  // browser holds, and no control for any of the ten actions.
  test.describe(`${tree} tree, scripts switched off`, () => {
    test.use({ viewport: { width: 1200, height: 800 }, javaScriptEnabled: false });

    /** What this browser holds is set against every default, so that a page that read it would show it. */
    const HELD = {
      [ORDER_KEY]: ["connections", "query-builder", "metrics", "inspector"],
      [FOLDED_KEY]: ["inspector", "metrics", "query-builder", "connections"],
      [SIZES_KEY]: { sideWidth: 450, timelineHeight: 300, panelHeights: { inspector: 60 } },
    };

    async function openWithoutScripts(page: Page): Promise<void> {
      await open(page, tree);
      await reloadHolding(page, HELD);
    }

    /** No control of the frame's: nothing carries an action, there is no sash and no menu, and no button has a frame's name. */
    async function expectNoControl(page: Page, names: readonly (string | RegExp)[]): Promise<void> {
      await expect(page.locator("[data-panel-frames]")).toHaveCount(1);
      await expect(page.locator("[data-panel-frames] :is([data-action], [data-sash], [role=separator], summary)")).toHaveCount(0);
      for (const name of names) await expect(page.getByRole("button", { name, exact: typeof name === "string" })).toHaveCount(0);
    }

    test("hide and show the side panel, scripts off: it is open, and no control hides it, at a narrow window too", async ({ page }) => {
      for (const width of [1200, 1100]) {
        await page.setViewportSize({ width, height: 800 });
        await openWithoutScripts(page);
        await expect(side(page)).toBeVisible();
        expect(await cssOf(side(page), "position"), "docked, as at a wide window").not.toBe("absolute");
        await expect(body(page, "inspector")).toBeVisible();
        await expectNoControl(page, ["Hide the side panel", "Show the side panel"]);
      }
      covered(tree, "off", "hide-and-show-the-side-panel-by-keyboard");
    });

    test("open the side panel to the full width, scripts off: it is open at its normal width, with no control", async ({ page }) => {
      await openWithoutScripts(page);
      expect(await widthOf(side(page))).toBe(340);
      expect(await widthOf(main(page))).toBeGreaterThan(320);
      await expectNoControl(page, ["Open the side panel to the full width", "Return the side panel to its normal width"]);
      covered(tree, "off", "open-the-side-panel-to-the-full-width-and-return-by-keyboard");
    });

    test("hide and show the timeline, scripts off: its plot is shown at 130px, with no control", async ({ page }) => {
      await openWithoutScripts(page);
      await expect(page.getByRole("region", { name: "Timeline" })).toBeVisible();
      await expect(button(page, "Play playback")).toBeVisible();
      expect(await heightOf(timelineBody(page))).toBe(130);
      await expectNoControl(page, ["Hide the timeline", "Show the timeline"]);
      covered(tree, "off", "hide-and-show-the-timeline-by-keyboard");
    });

    test("move a side panel up and down, scripts off: the panels are in the default order, with no menu", async ({ page }) => {
      await openWithoutScripts(page);
      expect(await slotOrder(page)).toEqual(DEFAULT_ORDER);
      await expectNoControl(page, [/^Move (up|down) /]);
      covered(tree, "off", "move-a-side-panel-up-and-down-by-keyboard");
    });

    test("move a side panel with Alt and the arrows, scripts off: the default order, and a header holds no tab stop", async ({ page }) => {
      await openWithoutScripts(page);
      await expect(page.locator("[data-panel-header][tabindex], [data-panel-header] :is(a, button, summary, input, [tabindex])")).toHaveCount(0);
      for (const key of ["Alt+ArrowUp", "Alt+ArrowDown"]) await page.keyboard.press(key);
      expect(await slotOrder(page)).toEqual(DEFAULT_ORDER);
      covered(tree, "off", "move-a-side-panel-with-alt-arrows-by-keyboard");
    });

    test("fold a side panel, scripts off: every panel is open under its heading, with nothing to fold it", async ({ page }) => {
      await openWithoutScripts(page);
      for (const { id, title } of FOUR_PANELS) {
        await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
        await expect(body(page, id)).toBeVisible();
        expect(await heightOf(body(page, id)), `${id} has room`).toBeGreaterThan(40);
      }
      await expect(page.locator("[data-panel-frames] [aria-expanded]")).toHaveCount(0);
      await expectNoControl(page, FOUR_PANELS.map((panel) => panel.title));
      covered(tree, "off", "fold-a-side-panel-by-keyboard");
    });

    test("resize the side panel, scripts off: it is 340px whatever width is kept, with no sash", async ({ page }) => {
      await openWithoutScripts(page);
      expect(await widthOf(side(page))).toBe(340);
      await expectNoControl(page, []);
      // The server writes no style and no control: what is served is what a reader without scripts has.
      const html = await (await page.request.get(page.url(), { headers: { "x-forwarded-proto": "https" } })).text();
      expect(html).toContain("data-panel-frames");
      expect(html).not.toMatch(/\sstyle\s*=|data-action|data-sash|role="separator"|<summary/);
      covered(tree, "off", "resize-the-side-panel-by-keyboard");
    });

    test("resize a stacked panel, scripts off: the open panels share the column, whatever height is kept", async ({ page }) => {
      await openWithoutScripts(page);
      const heights = await Promise.all(DEFAULT_ORDER.map((id) => heightOf(slot(page, id))));
      expect(Math.max(...heights) - Math.min(...heights), `shared: ${heights.join(", ")}`).toBeLessThanOrEqual(1);
      const total = heights.reduce((sum, height) => sum + height, 0);
      expect(Math.abs(total - (await heightOf(side(page)))), "they fill the column").toBeLessThanOrEqual(2);
      await expectNoControl(page, []);
      covered(tree, "off", "resize-a-stacked-panel-by-keyboard");
    });

    test("resize the timeline, scripts off: it is open at 130px whatever height is kept, with no sash", async ({ page }) => {
      await openWithoutScripts(page);
      expect(await heightOf(timelineBody(page))).toBe(130);
      await expectNoControl(page, []);
      covered(tree, "off", "resize-the-timeline-by-keyboard");
    });

    test("Details, scripts off: the side panel is open, docked at a narrow window too, and there is no Details button", async ({ page }) => {
      await page.setViewportSize({ width: 1100, height: 900 });
      await openWithoutScripts(page);
      await expect(side(page)).toBeVisible();
      expect(await widthOf(side(page))).toBe(340);
      expect(await cssOf(side(page), "box-shadow")).toBe("none");
      await expectNoControl(page, ["Details"]);
      covered(tree, "off", "close-and-open-the-details-panel-by-keyboard");
    });

    test(`every panel-frame action has a case above, in the ${tree} tree with scripts switched off`, () => {
      assertAllCovered(`PANEL_FRAME_ACTIONS (${tree} tree, scripts off)`, PANEL_FRAME_ACTIONS);
    });
  });
}

// ------------------------------------------------------------------------------------------------------------- the whole file

for (const tree of TREES) {
  test(`a page that passes a panel with no id of the four is refused, not drawn without it (${tree} tree)`, async ({ page }) => {
    // The same template with the four ids is served, so the refusal below is of the fifth and of nothing else.
    await open(page, tree);
    const response = await page.goto(`${baseOf(tree)}${UNKNOWN_PANEL_PATH}`);
    expect(response?.status()).toBe(500);
    await expect(page.locator("[data-panel-frames]")).toHaveCount(0);
  });
}

test("the fixture pages are this runner's alone: no page of the service and no GOV.UK route is under /keyboard", () => {
  expect(PAGES.filter((page) => page.path.startsWith("/keyboard"))).toEqual([]);
  const routes = readFileSync(fileURLToPath(new URL("../tree-govuk/routes.yaml", import.meta.url)), "utf8");
  expect(routes).toContain("routes:");
  expect(routes).not.toContain("/keyboard");
});

test("every registered panel-frame action has its own proving test case above", () => {
  assertAllCovered("PANEL_FRAME_ACTIONS", PANEL_FRAME_ACTIONS);
});
