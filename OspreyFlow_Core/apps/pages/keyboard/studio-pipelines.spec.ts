// Studio › Pipelines on the page, by keyboard alone, with scripts and without, Default tree (slice IS4a; `CLAUDE.md` rule 13; ADR-152
// decision 12; scenario PPK1 and PPO1). The page is read-only: its actions are links. PPK1 and PPO1 walk the whole of it: Tab goes through
// the list in the page's own order, Enter on a pipeline's name opens it, Tab reaches every step in the order drawn (each is a native link,
// never wholly out of sight in a row wider than the window), Enter on a step names it in the address and shows the whole of it, and Enter on "All pipelines of this
// dataset" goes back. Both also read where the browser put things: every line of the drawing starts over the step it comes from and ends
// over the step it feeds.
//
// The page is the real pages server, started here on a free port with the in-memory store, the real assets built to a scratch folder and a
// fake Conduit that records every request and refuses what the real one refuses (`test/support/fakeConduit.ts`). No `page.mouse`, no
// `.click()`.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";

import { buildAssets } from "../scripts/assets.mjs";
import { MemorySessionStore } from "../server/sessionStore.js";
import { main } from "../server/start.js";
import type { Running } from "../server/start.js";
import { fakeConduit } from "../test/support/fakeConduit.js";
import type { Person } from "../test/support/fakeConduit.js";
import { generateSecret } from "../test/support/secret.js";

const CASE = "case-harbour";
const DATASET = "harbour-extract";
const NAME = "Harbour prison extract (synthetic)";
const RIGHTS = ["edit_target_model", "publish_pipelines", "edit_pipelines", "accept_types", "run_pipelines", "add_ingest_files"];
const PATH = `/studio/pipelines?case=${CASE}`;

let assets: { dir: string; manifest: Record<string, string> };

test.beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ospreyflow-pages-assets-"));
  const built = await buildAssets({ outDir: dir });
  assets = { dir, manifest: built.manifest };
});

const node = (id: string, kind: string, label: string) => ({ id, kind, label, config: {} });
const edge = (source: string, target: string) => ({ source, target });
/** Two sources into a join, then on to the load: six steps, wider than the window these cases open. */
const GRAPH = {
  nodes: [node("a", "source", "Gate log"), node("b", "source", "Officer list"), node("j", "join", "Visits with officers"), node("f", "filter", "This year"), node("m", "map", "Map the visits"), node("l", "load", "Load")],
  edges: [edge("a", "j"), edge("b", "j"), edge("j", "f"), edge("f", "m"), edge("m", "l")],
};

/** The pages server, with a fake Conduit that knows one person who has two pipelines in the dataset, on a free port. */
async function studio(): Promise<{ base: string; stop(): Promise<void> }> {
  const token = `eyJ${generateSecret(24)}.${generateSecret(40)}.${generateSecret(43)}`;
  const me: Person = {
    token,
    rights: RIGHTS,
    roles: ["data_engineer"],
    cases: [
      { id: CASE, name: "Wing review", level: "author", created_at: "2026-11-01T09:00:00Z", created_by: "analyst-1", domains: [], datasets: [NAME], dataset_ids: [DATASET] },
    ],
    pipelines: [
      { recipe_id: "r2", version: 1, status: "draft", label: "Calls", dataset_id: DATASET, pipeline: null },
      { recipe_id: "r1", version: 3, status: "published", label: "Visits", dataset_id: DATASET, pipeline: GRAPH },
    ],
  };
  const conduit = await fakeConduit([me]);
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: `r-${token}`, idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  return {
    base: `http://127.0.0.1:${running.port}`,
    stop: async () => {
      await running.stop();
      await conduit.stop();
    },
  };
}

/** The front proxy says the request came over TLS, as it does in a deployment; the session cookie is `Secure`. */
async function viaProxy(context: BrowserContext): Promise<void> {
  await context.route("**/*", (route) => route.continue({ headers: { ...route.request().headers(), "x-forwarded-proto": "https" } }));
}

/** What the focused element is called, for the tab order: its accessible name or its text. */
async function focusedName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return "(page)";
    const label = el.getAttribute("aria-label") ?? (el as HTMLInputElement).labels?.[0]?.textContent ?? el.textContent ?? "";
    return `${el.tagName.toLowerCase()}: ${label.replace(/\s+/g, " ").trim()}`;
  });
}

/** Tab through the whole page once, and say what each stop was, until focus leaves the page's last stop. */
async function tabOrder(page: Page): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    const name = await focusedName(page);
    if (name === "(page)" || seen.includes(name)) break;
    seen.push(name);
  }
  return seen;
}

/** The Studio frame's stops, in order: every page of the frame starts with them. */
const FRAME: string[] = [
  "a: Skip to main content",
  "button: Sign out",
  `select: Dataset ${NAME}`,
  "button: Switch dataset",
  "summary: Roles, teams and Authors",
  "a: 1 Model",
  "a: 2 Sources",
  "a: 3 Pipelines",
  "a: 4 Runs",
  "a: 5 Releases",
];
const OPEN = "a: To change one, open the Studio in the workspace";
const STEPS = [
  "a: Step 1 Source Gate log",
  "a: Step 2 Source Officer list",
  "a: Step 3 Join Visits with officers",
  "a: Step 4 Filter This year",
  "a: Step 5 Map Map the visits",
  "a: Step 6 Load Load",
];

test.use({ viewport: { width: 640, height: 720 } });

test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/**
 * Each line of the drawing against where the browser put the steps: it must start over the step it comes from and end over the step it
 * feeds. Playwright reads the page's own geometry, which a page with scripts switched off still has.
 */
async function linesMeetTheirSteps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const svg = document.querySelector("svg.pipeline-joins") as SVGSVGElement;
    const box = svg.getBoundingClientRect();
    const scale = box.width / svg.viewBox.baseVal.width;
    const columns = [...document.querySelectorAll("li.pipeline-step-item")].map((li) => li.getBoundingClientRect());
    const over = (x: number): number => columns.findIndex((c) => x > c.left && x < c.right) + 1;
    return [...svg.querySelectorAll<SVGPathElement>("path.pipeline-join")].map((path) => {
      const start = path.getPointAtLength(0);
      const end = path.getPointAtLength(path.getTotalLength());
      return `${over(box.left + start.x * scale)}-${over(box.left + end.x * scale)}`;
    });
  });
}

/** The whole walk, from the keyboard alone. */
async function walk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${PATH}`);
  await expect(page.getByRole("table", { name: `Pipelines loading ${NAME}` })).toBeVisible();
  expect(await tabOrder(page)).toEqual([...FRAME, OPEN, "a: Calls", "a: Visits"]);
  await page.getByRole("link", { name: "Visits", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/studio/pipelines\\?case=${CASE}&pipeline=r1$`));
  await expect(page.getByRole("heading", { level: 2, name: "Visits" })).toBeVisible();
  const steps = page.getByRole("list", { name: "Steps of Visits" });
  await expect(steps.getByRole("listitem")).toHaveCount(STEPS.length);
  expect(await tabOrder(page)).toEqual([...FRAME, OPEN, ...STEPS, "a: All pipelines of this dataset"]);
  // Each step in turn, by Tab from the one before: in the order drawn, and never wholly out of sight in a row wider than the window
  // (the browser scrolls the row to it; it may leave a step partly cut, as WCAG 2.2's 2.4.11 allows).
  await page.getByRole("link", { name: "To change one, open the Studio in the workspace" }).focus();
  for (const name of STEPS) {
    await page.keyboard.press("Tab");
    expect(await focusedName(page)).toBe(name);
    await expect(steps.locator("a:focus")).toBeInViewport();
  }
  expect(await linesMeetTheirSteps(page)).toEqual(["1-3", "2-3", "3-4", "4-5", "5-6"]);
  // Enter on a step names it in the address, and the browser brings the whole of it into view.
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#step-6$/);
  await expect(steps.getByRole("link", { name: "Step 6 Load Load" })).toBeInViewport({ ratio: 0.9 });
  // The next Tab starts from the step the address names (the browser's own rule for a fragment), so that step's link comes first.
  await page.keyboard.press("Tab");
  expect(await focusedName(page)).toBe("a: Step 6 Load Load");
  await page.keyboard.press("Tab");
  expect(await focusedName(page)).toBe("a: All pipelines of this dataset");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/studio/pipelines\\?case=${CASE}$`));
  await expect(page.getByRole("table", { name: `Pipelines loading ${NAME}` })).toBeVisible();
}

test.describe("with scripts", () => {
  test("PPK1: the list, a pipeline, every one of its steps and the way back are reached by Tab and worked by Enter", async ({ page }) => {
    const s = await studio();
    try {
      await walk(page, s.base);
    } finally {
      await s.stop();
    }
  });
});

test.describe("with scripts switched off", () => {
  test.use({ javaScriptEnabled: false });

  test("PPO1: the same walk with scripts switched off: the page is complete and its stops come in the same order", async ({ page }) => {
    const s = await studio();
    try {
      await walk(page, s.base);
    } finally {
      await s.stop();
    }
  });
});
