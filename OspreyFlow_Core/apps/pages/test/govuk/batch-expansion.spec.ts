// The batch expansion in a browser (slice GG2f2; scenario GW60 to GW62): from the live page's cap refusal (GG2f1a) to the job's page by
// keys alone, the job followed in place every two seconds through the `/v1` forwarder with scripts on (ADR-151 decision 4), its reads
// stopping at a final state, and the page whole with Check again and no reload with scripts off. Against the real page service and
// forwarder, the fixture Conduit refusing as the routes do (`batchConduit.ts`, `expandConduit.ts`). Synthetic throughout.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../provedActions.js";
import { FAILED_WORDS, QUEUED_WORDS } from "./batchConduit.js";
import type { Job } from "./batchConduit.js";
import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { CASE, READY, nodeOf, openLive, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const ONE = { seq: 1, op: "snapshot", withheld: false, nodes: [nodeOf("a", "Person", { family_name: "Hale", given_names: "Rowan" })], edges: [] };
const reads = (calls: { method: string; path: string }[]): number => calls.filter((c) => c.method === "GET" && c.path.includes("/batch-expansions/")).length;

async function tabTo(page: Page, name: string, role: "button" | "link" = "button"): Promise<void> {
  const target = page.getByRole(role, { name });
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return;
  }
  throw new Error(`Tab never reached ${name}`);
}

test("GW60: Run as a batch job, by keys alone from the live page's refusal, starts the refused request and opens the job's page", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, batchCalls }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      await expect(page.locator("#graph")).toHaveAttribute("data-level", "editor");
      await page.locator("#graph").focus();
      await page.keyboard.press("Enter");
      const refusal = page.getByRole("alertdialog", { name: "This expansion is too large" });
      await expect(refusal).toBeVisible();
      // R146: no view is saved, so the form asks no name.
      await expect(page.getByLabel("Name for the view (optional)")).toHaveCount(0);
      await tabTo(page, "Run as a batch job");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/cases/graph/batch\\?case=${CASE}&job=bj-1$`));
      await expect(page.locator("#batch-status")).toHaveText(QUEUED_WORDS);
      expect(batchCalls.filter((c) => c.method === "POST").map((c) => c.body)).toEqual([{ request: { node_ids: ["a"], depth: 1, edge_types: null } }]);
      registerCovered("BATCH_PAGE", "run-as-a-batch-job-by-keyboard");
    },
    { snapshots: [ONE], level: "editor", world: { around: { a: { CALLED: 60_000 } } } },
  );
});

test("GW61: with scripts the job's words change in place every two seconds, and the reads stop at a final state", async ({ page }) => {
  const jobs: Job[] = [];
  await withLive(
    assets,
    async ({ base, batchCalls, batchWorld, tokens }) => {
      batchWorld.jobs.push({ id: "bj-9", owner: tokens[0] as string, caseId: CASE, state: "queued", words: QUEUED_WORDS });
      await openLive(page, base, `/cases/graph/batch?case=${CASE}&job=bj-9`);
      await expect(page.locator("#batch-status")).toHaveText(QUEUED_WORDS);
      const job = batchWorld.jobs[0] as Job;
      job.state = "running";
      job.words = "Expanding from 12 nodes.";
      await expect(page.locator("#batch-status")).toHaveText("Expanding from 12 nodes.", { timeout: 6_000 });
      await expect(page.locator("#batch-status")).toHaveAttribute("role", "status");
      job.state = "done";
      const found = "The batch expansion found 12 nodes and 30 links you may see. They are kept with this job for you alone for a day; nothing was added to the case's graph and no view was saved.";
      job.words = found;
      await expect(page.locator("#batch-status")).toHaveText(found, { timeout: 6_000 });
      // R146: no view is saved, so none is linked.
      await expect(page.getByRole("link", { name: "Open the view" })).toHaveCount(0);
      const after = reads(batchCalls);
      await page.waitForTimeout(4_500);
      expect(reads(batchCalls)).toBe(after);
      registerCovered("BATCH_PAGE", "job-followed-in-place");
    },
    { snapshots: [ONE], level: "editor" },
  );
  void jobs;
});

test("GW62: with scripts off the job's page is whole, with Check again and no reload; Check again by keys reads the job once more", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  await viaProxy(context);
  const page = await context.newPage();
  await withLive(
    assets,
    async ({ base, batchCalls, batchWorld, tokens }) => {
      batchWorld.jobs.push({ id: "bj-9", owner: tokens[0] as string, caseId: CASE, state: "running", words: "Expanding from 12 nodes." });
      await openLive(page, base, `/cases/graph/batch?case=${CASE}&job=bj-9`);
      await expect(page.locator("#batch-status")).toHaveText("Expanding from 12 nodes.");
      const before = reads(batchCalls);
      await page.waitForTimeout(4_500);
      expect(reads(batchCalls)).toBe(before);
      (batchWorld.jobs[0] as Job).state = "failed";
      (batchWorld.jobs[0] as Job).words = FAILED_WORDS;
      await tabTo(page, "Check again", "link");
      await page.keyboard.press("Enter");
      await expect(page.locator("#batch-status")).toHaveText(FAILED_WORDS);
      await expect(page.getByRole("link", { name: "Check again" })).toHaveCount(0);
      registerCovered("BATCH_PAGE", "check-again-by-keyboard");
    },
    { snapshots: [ONE], level: "editor" },
  );
  await context.close();
});

test("GW62: every action the batch page offers was proved by a case above", () => {
  assertAllCovered("BATCH_PAGE", ["run-as-a-batch-job-by-keyboard", "job-followed-in-place", "check-again-by-keyboard"]);
});
