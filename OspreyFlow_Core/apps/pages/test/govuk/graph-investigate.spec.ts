/**
 * Batch 8, the R54 fixes' review (0.7.5), N2: the graph is the way into a case (R54), and a reader may open it on the case's level
 * alone. Expanding an item and showing the links among the view need the right to investigate (`services/api/app.py`'s expand,
 * expand/preview and links-among routes, each `require_right(Right.INVESTIGATE)`), so a reader without it never reaches the cap's
 * refusal and its "Save a smaller view…" (the About page's form, which also needs the right). What such a reader met instead was a
 * preview refused and said as a count that "could not be counted", then the expansion's 403 said as "You need the Editor level", to an
 * Editor: the wrong reason (REQ-044). The graph page reads the rights already; the module is told, and names the right before it sends
 * anything. The routes' own refusal is unchanged and is checked here too.
 *
 * Which test fails if it is broken (rule 12):
 *  - a reader the page knows lacks the right sent a preview, an expansion or the links among, or told anything but the right   -> B8E1
 *  - the route's refusal for want of the right no longer 403 right_required (the fake models the Conduit's refusal, rule 15)    -> B8E1
 *  - the routes' own 403 right_required (the right taken away after the page was read) said as a count that could not be
 *    counted, or as the Editor level, not as the right                                                                       -> B8E2
 * "Save a smaller view…" is drawn only in the cap's refusal, which only an answered preview, expansion or links among reaches: each
 * needs the right at the Conduit, and B8E1 shows a reader the page knows lacks it sends none of them.
 */
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { CASE, READY, edgeOf, nodeOf, openLive, openMore, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const LINE = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf("a", "Person", { family_name: "Hale", given_names: "Rowan" }), nodeOf("b", "Vessel", { name: "Morning Star" })],
  edges: [{ ...edgeOf("ab", "a", "b"), type: "OWNS" }],
};
const EXPAND_RIGHT =
  "Expanding an item, or showing the links among the view, needs the right to investigate, which your account does not hold. Ask an administrator to give it to you.";

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const prompt = (page: Page): Locator => page.locator("#live-graph-prompt");

test.describe("the graph for a reader without the right to investigate (R54 fixes, N2)", () => {
  test("B8E1: an Editor without the right is told which right expanding needs, and nothing is sent; the routes still refuse 403 right_required", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base);
        await expect(page.locator(READY)).toHaveCount(1);
        await expect(canvasOf(page)).toHaveAttribute("data-level", "editor");
        await canvasOf(page).focus();
        await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Hale, Rowan");
        // Enter on an item: the right named, no count asked, nothing expanded.
        await page.keyboard.press("Enter");
        await expect(prompt(page)).toContainText(EXPAND_RIGHT);
        await expect(prompt(page)).not.toContainText("Editor level");
        await expect(prompt(page)).not.toContainText("could not be counted");
        await prompt(page).getByRole("button", { name: "Close" }).focus();
        await page.keyboard.press("Enter");
        // The item's menu: no expansion offered, the right named in its place, and no preview sent (the N1 to N3 review's F3).
        await canvasOf(page).focus();
        await page.keyboard.press("\\");
        const menu = page.locator("#live-graph-menu");
        await expect(menu).toBeVisible();
        await expect(menu.getByRole("menuitem", { name: EXPAND_RIGHT })).toHaveAttribute("aria-disabled", "true");
        await expect(menu.getByRole("menuitem", { name: /^Expand by/ })).toHaveCount(0);
        await page.keyboard.press("Escape");
        // Show links among the view: drawn, and the same (asserted, not branched on: the N1 to N3 review's F4).
        const links = page.locator('button[data-action="links-among"]');
        await openMore(page);
        await expect(links).toBeVisible();
        await links.focus();
        await page.keyboard.press("Enter");
        await expect(prompt(page)).toContainText(EXPAND_RIGHT);
        await page.waitForTimeout(300);
        expect(server.writes.filter((w) => /\/(expand|expand\/preview|links-among)$/.test(w.path))).toEqual([]);
        // The routes' own gate is unchanged: a hand-made preview is refused for want of the right (the access-control half of GW41).
        const status = await page.evaluate(async (path) => {
          const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
          const answer = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify({ request: { node_ids: ["a"], depth: 1 } }) });
          return { status: answer.status, body: (await answer.json()) as unknown };
        }, `/v1/investigations/${CASE}/expand/preview`);
        expect(status).toEqual({ status: 403, body: { detail: { error: "right_required", right: "investigate" } } });
      },
      { snapshots: [LINE], level: "editor", rights: ["administer_system"], world: { around: { a: { OWNS: 1 } } } },
    );
  });

  test("B8E2: the right taken away after the page was read: the routes' 403 right_required is said as the right, never as the Editor level", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base);
        await expect(page.locator(READY)).toHaveCount(1);
        await expect(canvasOf(page)).toHaveAttribute("data-level", "editor");
        await canvasOf(page).focus();
        await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Hale, Rowan");
        // The page read the right as held, so the preview is asked; the route refuses it for want of the right: said so, nothing expanded.
        await page.keyboard.press("Enter");
        await expect(prompt(page)).toContainText(EXPAND_RIGHT);
        await expect(prompt(page)).not.toContainText("could not be counted");
        expect(server.writes.filter((w) => w.path.endsWith("/expand/preview")).length).toBeGreaterThan(0);
        expect(server.writes.filter((w) => w.path.endsWith("/expand"))).toEqual([]);
        await prompt(page).getByRole("button", { name: "Close" }).focus();
        await page.keyboard.press("Enter");
        // Show links among the view: sent, refused for want of the right, and said as the right.
        const links = page.locator('button[data-action="links-among"]');
        await openMore(page);
        await expect(links).toBeVisible();
        await links.focus();
        await page.keyboard.press("Enter");
        await expect(prompt(page)).toContainText(EXPAND_RIGHT);
        await expect(prompt(page)).not.toContainText("Editor level");
        expect(server.writes.filter((w) => w.path.endsWith("/links-among")).length).toBe(1);
      },
      // The pages' own read of the rights says investigate (read when the page was drawn); the working-set routes no longer grant it.
      { snapshots: [LINE], level: "editor", rightsByReader: [["investigate"]], rights: ["administer_system"], world: { around: { a: { OWNS: 1 } } } },
    );
  });
});
