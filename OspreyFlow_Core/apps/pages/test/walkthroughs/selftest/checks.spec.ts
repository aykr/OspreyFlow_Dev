// The walkthroughs' checks, shown red (owner ruling R200; `CLAUDE.md` rule 15): each planted fault takes the shape a deployment's page
// would give the helper at its real call site (`runStep` on a page the browser loads), not a hand-made string. A plain server on a free
// port, no stack: a clean page passes, and a page whose own script's request answers 500, a document that answers 500, a page that
// writes a console error, one whose script throws, and one missing its key element each fail, for that reason by name.

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { expect, type Page, test } from "@playwright/test";

import { runStep, Watch, withinBudget } from "../checks.js";

const PAGE = (body: string, script = ""): string =>
  `<!doctype html><html lang="en"><head><title>t</title></head><body><main><h1>Planted</h1>` +
  `<label for="q">Search</label><input id="q">${body}</main>${script ? `<script>${script}</script>` : ""}</body></html>`;

const ROUTES: Record<string, [number, string]> = {
  "/clean": [200, PAGE("", "fetch('/api/ok')")],
  "/api/ok": [200, "{}"],
  "/fetch-500": [200, PAGE("", "fetch('/api/boom')")],
  "/api/boom": [500, "{}"],
  "/document-500": [500, PAGE("")],
  "/console-error": [200, PAGE("", "console.error('planted console error')")],
  "/throws": [200, PAGE("", "throw new Error('planted throw')")],
  "/no-heading": [200, "<!doctype html><html lang=\"en\"><head><title>t</title></head><body><main><p>Nothing</p></main></body></html>"],
  // R208's timed step: a page of links, as Graph's links to Map, and the pages they reach.
  "/links": [200, PAGE('<a href="/target">Fast</a> <a href="/slow-target">Slow</a> <a href="/never-loads">Never loads</a>')],
  "/target": [200, PAGE('<div data-ready="yes"></div>')],
  "/slow-target": [200, PAGE('<div data-ready="yes"></div>')],
  // The sweep's B4 in its shape: the page's own element drawn, its load event never fired (a picture whose answer never comes).
  "/never-loads": [200, PAGE('<div data-ready="yes"></div><img alt="" src="/never">')],
};
// How long the slow page takes to answer: over the small budget its case gives it, well under the large one.
const SLOW_MS = 1500;

let server: Server;
let origin = "";

test.beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url === "/never") return; // never answered: the page's load event never fires
    const [status, body] = ROUTES[request.url ?? ""] ?? [404, ""];
    const answer = (): void => {
      response.writeHead(status, { "content-type": request.url?.startsWith("/api/") ? "application/json" : "text/html" });
      response.end(body);
    };
    if (request.url === "/slow-target") setTimeout(answer, SLOW_MS);
    else answer();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(() => {
  server.closeAllConnections(); // the never-answered picture's request too
  return new Promise<void>((resolve) => server.close(() => resolve()));
});

const STEP = (path: string) => ({
  name: path,
  go: `${origin}${path}`,
  find: [{ role: "heading" as const, name: "Planted" }, { label: "Search" }],
});

test("a clean page passes all four checks", async ({ page }) => {
  await runStep(page, new Watch(page), STEP("/clean"));
});

test("a request the page's own script makes that answers 500 fails the step as a 5xx", async ({ page }) => {
  await expect(runStep(page, new Watch(page), STEP("/fetch-500"))).rejects.toThrow(/5xx: 500 GET http:\/\/127\.0\.0\.1:\d+\/api\/boom/);
});

test("a document that answers 500 fails the step as a 5xx", async ({ page }) => {
  await expect(runStep(page, new Watch(page), STEP("/document-500"))).rejects.toThrow(/5xx: 500 GET http:\/\/127\.0\.0\.1:\d+\/document-500/);
});

test("a console error fails the step", async ({ page }) => {
  await expect(runStep(page, new Watch(page), STEP("/console-error"))).rejects.toThrow(/console error: planted console error/);
});

test("a script that throws fails the step", async ({ page }) => {
  await expect(runStep(page, new Watch(page), STEP("/throws"))).rejects.toThrow(/uncaught: planted throw/);
});

test("a key element that is not there fails the step", async ({ page }) => {
  test.setTimeout(30_000);
  await expect(runStep(page, new Watch(page), STEP("/no-heading"))).rejects.toThrow(/not found/);
});

// R208's timed step (`withinBudget`), red on its planted faults: a page that answers after its budget, and a page whose element is
// drawn but whose load never ends (the sweep's B4). A fast page passes, and the slow one under a budget it fits.
async function via(page: Page, name: string, budgetMs: number): Promise<number> {
  await page.goto(`${origin}/links`);
  const link = page.getByRole("link", { name, exact: true });
  return withinBudget(`to ${name}`, budgetMs, () => link.click(), page.locator("[data-ready]"));
}

test("a page reached by its link within its budget passes the timed step", async ({ page }) => {
  expect(await via(page, "Fast", 5000)).toBeLessThan(5000);
});

test("a page that answers after its budget fails the timed step", async ({ page }) => {
  await expect(via(page, "Slow", 500)).rejects.toThrow(/to Slow: (not ready within|took \d+ ms, over) its budget of 500 ms/);
});

test("a page whose load never ends fails the timed step (the sweep's B4)", async ({ page }) => {
  await expect(via(page, "Never loads", 3000)).rejects.toThrow(/to Never loads: its page did not finish loading within its budget/);
});

test("the slow page within a budget it fits passes, timed", async ({ page }) => {
  expect(await via(page, "Slow", 5000)).toBeGreaterThanOrEqual(SLOW_MS - 100);
});
