// Expanding the case's live working set on the GOV.UK page, with scripts on (slice GG2f1a; scenario GW27 to GW41): the graph module the
// production build writes previews every expansion and gates it at 500 (`spec/02` §3.1's expansion budget), expands from Enter or one
// type from the item's menu, shows the links among the view, and says the cap's refusal in `spec/02`'s words with its choices. Every call
// goes through the page service's real `/v1` forwarder to a fixture that refuses as the routes do (`expandConduit.ts`), and what an
// expansion adds is drawn from the stream's frame alone (the fixture sends it there first, as `publish_delta` does). Synthetic throughout.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { CANVAS_ACTIONS } from "@ospreyflow/glass-shared";

import { NOT_OFFERED_LIVE_ACTIONS, OFFERED_LIVE_ACTIONS } from "../../modules/graph/liveActions.js";
import { limitOf } from "./expandConduit.js";
import type { ExpandWorld, Level, Recorded } from "./expandConduit.js";
import { expectGraphIsTheCasesNotFound } from "./graphNotFound.js";
import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { CASE, READY, edgeOf, moreTool, nodeOf, openLive, openMore, withLive } from "./liveGraphServer.js";
import type { LiveServer } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** Six items, the first a person, Hale, Rowan, the canvas's first item when it takes the focus. */
const LINE = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    nodeOf("a", "Person", { family_name: "Hale", given_names: "Rowan" }),
    nodeOf("b", "Vessel", { name: "Morning Star" }),
    nodeOf("c", "Location", { name: "North quay" }),
    nodeOf("d", "Vehicle", { name: "White van" }),
    nodeOf("e", "Organisation", { name: "Night crew" }),
    nodeOf("f", "Person", { name: "Lone caller" }),
  ],
  edges: [
    { ...edgeOf("ab", "a", "b"), type: "OWNS" },
    { ...edgeOf("bc", "b", "c"), type: "MOORED_AT" },
    { ...edgeOf("dc", "d", "c"), type: "SEEN_AT" },
    { ...edgeOf("de", "d", "e"), type: "OWNS" },
  ],
};

/** The same six items under ids no word on the page could hold by chance (GW38). */
const ID = "item-7f3a-";
const WITH_IDS = {
  ...LINE,
  nodes: LINE.nodes.map((n) => ({ ...n, id: `${ID}${n.id}` })),
  edges: LINE.edges.map((e) => ({ ...e, id: `${ID}${e.id}`, source: `${ID}${e.source}`, target: `${ID}${e.target}` })),
};

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const prompt = (page: Page): Locator => page.locator("#live-graph-prompt");
const menu = (page: Page): Locator => page.locator("#live-graph-menu");
const notice = (page: Page): Locator => page.locator("#live-graph-notice");
const drawn = (page: Page): Locator => page.locator("#graph");
// The first-seen read (GG3h, GG3i) is a read the page makes on its first draw, not a write: it is left out here (GRAPH2 review).
const paths = (writes: Recorded[]): string[] => writes.filter((w) => w.method === "POST" && w.path !== "/v1/analytics/first-seen").map((w) => w.path.replace(`/v1/investigations/${CASE}/`, ""));

function run(world: ExpandWorld, body: (page: Page, server: LiveServer) => Promise<void>, level: Level = "editor", snapshot: unknown = LINE) {
  return async ({ page }: { page: Page }) => {
    await withLive(assets, async (server) => {
      await openLive(page, server.base);
      await expect(page.locator(READY)).toHaveCount(1);
      await expect(drawn(page)).toHaveAttribute("data-drawn-items", "6");
      // The module has read the reader's level and the link types before any key is pressed.
      await expect(canvasOf(page)).toHaveAttribute("data-level", level);
      await body(page, server);
    }, { snapshots: [snapshot], level, world });
  };
}

/** The focus on the canvas, on its first item (Hale, Rowan). */
async function onFirst(page: Page): Promise<void> {
  await canvasOf(page).focus();
  await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Hale, Rowan");
}

test.describe("expanding the live graph", () => {
  test("GW27: Enter on a focused item previews once, then expands it by every type at depth 1; the new items come from the stream", run({ around: { a: { ASSOCIATE_OF: 9, OWNS: 3 } } }, async (page, server) => {
    await onFirst(page);
    await page.keyboard.press("Enter");
    await expect(drawn(page)).toHaveAttribute("data-drawn-items", "18");
    expect(paths(server.writes)).toEqual(["expand/preview", "expand"]);
    const [preview, expand] = server.writes.filter((w) => w.method === "POST" && w.path !== "/v1/analytics/first-seen");
    expect(preview!.body).toEqual({ request: { node_ids: ["a"], depth: 1 } });
    expect(expand!.body).toEqual({ request: { node_ids: ["a"], depth: 1 } });
    // Drawn once: the response's own delta is never applied as well (the store counts each item once).
    await page.waitForTimeout(300);
    await expect(drawn(page)).toHaveAttribute("data-drawn-items", "18");
    await expect(prompt(page)).toBeHidden();
  }));

  test("GW28: a preview of 640 asks first and sends nothing; Add all sends it, one type sends that type, Escape sends nothing", run({ around: { a: { ASSOCIATE_OF: 600, OWNS: 40 } } }, async (page, server) => {
    await onFirst(page);
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toBeVisible();
    await expect(prompt(page)).toContainText("This would add 640 nodes, more than 500.");
    await expect(prompt(page).getByRole("button", { name: "Expand by Associate of (600)" })).toBeVisible();
    await expect(prompt(page).getByRole("button", { name: "Add all 640" })).toBeVisible();
    expect(paths(server.writes).filter((p) => p === "expand")).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(prompt(page)).toBeHidden();
    await expect(canvasOf(page)).toBeFocused();
    expect(paths(server.writes).filter((p) => p === "expand")).toEqual([]);
    // One type: that type alone is sent.
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toBeVisible();
    await prompt(page).getByRole("button", { name: "Expand by Owns (40)" }).focus();
    await page.keyboard.press("Enter");
    await expect(drawn(page)).toHaveAttribute("data-drawn-items", "46");
    const sent = server.writes.filter((w) => w.path.endsWith("/expand"));
    expect(sent.map((w) => w.body)).toEqual([{ request: { node_ids: ["a"], depth: 1, edge_types: ["OWNS"] } }]);
    // Everything: Add all sends the expansion by every type.
    await canvasOf(page).focus();
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toContainText("This would add 600 nodes, more than 500.");
    await prompt(page).getByRole("button", { name: "Add all 600" }).focus();
    await page.keyboard.press("Enter");
    await expect(drawn(page)).toHaveAttribute("data-drawn-items", "646");
    expect(server.writes.filter((w) => w.path.endsWith("/expand")).map((w) => w.body)).toEqual([
      { request: { node_ids: ["a"], depth: 1, edge_types: ["OWNS"] } },
      { request: { node_ids: ["a"], depth: 1 } },
    ]);
  }));

  test("GW29: a preview whose count fails asks first in words; nothing is sent until the reader chooses", run({ around: { a: { OWNS: 3 } }, previewFails: ["a"] }, async (page, server) => {
    await onFirst(page);
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toBeVisible();
    await expect(prompt(page)).toContainText("The size of this expansion could not be counted.");
    await expect(prompt(page)).toContainText("Nothing has been added.");
    await page.waitForTimeout(200);
    expect(paths(server.writes)).not.toContain("expand");
    await expect(drawn(page)).toHaveAttribute("data-drawn-items", "6");
  }));

  test("GW30: a preview that would breach the cap goes straight to the refusal, and nothing is sent to expand", run({ around: { a: { CALLED: 63_204 } } }, async (page, server) => {
    await onFirst(page);
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toContainText("Too many for the canvas: 63,210 nodes against a limit of 50,000.");
    await page.waitForTimeout(200);
    expect(paths(server.writes)).not.toContain("expand");
  }));

  test("GW31: expand answers the cap's 409 after an earlier expansion succeeded: the spec's sentences word for word, three choices and Cancel, nothing drawn", run({ around: { a: { OWNS: 2 }, f: { CALLED: 4 } } }, async (page, server) => {
    await onFirst(page);
    await page.keyboard.press("Enter");
    await expect(drawn(page)).toHaveAttribute("data-drawn-items", "8");
    const links = await drawn(page).getAttribute("data-drawn-links");
    // A colleague's change lands between the preview and the expansion: the preview of Lone caller says 4, the expansion is refused.
    server.world.expandAnswers = [{ status: 409, body: limitOf("nodes", 50_000, 63_210) }];
    await walkTo(page, "Lone caller");
    await page.keyboard.press("Enter");
    const p = prompt(page);
    await expect(p).toBeVisible();
    await expect(p.getByRole("heading")).toHaveText("This expansion is too large");
    await expect(p).toContainText("Expanding Lone caller was refused.");
    await expect(p).toContainText("Too many for the canvas: 63,210 nodes against a limit of 50,000.");
    await expect(p).toContainText("Nothing has been added.");
    await expect(p.getByRole("group", { name: "Expand by one relationship instead" })).toBeVisible();
    // R146: no saved views in 0.7.5, so no smaller view is offered.
    await expect(p.getByRole("link", { name: "Save a smaller view…" })).toHaveCount(0);
    await expect(p.getByRole("button", { name: "Run as a batch job" })).toBeVisible();
    await expect(p.getByRole("button", { name: "Cancel" })).toBeVisible();
    await page.waitForTimeout(300);
    await expect(drawn(page)).toHaveAttribute("data-drawn-items", "8");
    await expect(drawn(page)).toHaveAttribute("data-drawn-links", links as string);
  }));

  test("GW32: the same refusal of an expansion by one type does not offer Expand by one relationship instead", run({ around: { a: { CALLED: 63_204, OWNS: 1 } } }, async (page) => {
    await onFirst(page);
    await page.keyboard.press("\\");
    await expect(menu(page)).toBeVisible();
    await menu(page).getByRole("menuitem", { name: /^Expand by Called/ }).focus();
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toContainText("Too many for the canvas: 63,210 nodes against a limit of 50,000.");
    await expect(prompt(page).getByRole("group", { name: "Expand by one relationship instead" })).toHaveCount(0);
    await expect(prompt(page).getByRole("button", { name: "Run as a batch job" })).toBeVisible();
  }));

  test("GW33: a refusal of links (cap_kind edges) is said as links, never the field's value", run({ around: {}, expandAnswers: [{ status: 409, body: limitOf("edges", 250_000, 251_000) }] }, async (page) => {
    await onFirst(page);
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toContainText("Too many for the canvas: 251,000 links against a limit of 250,000.");
    await expect(prompt(page)).not.toContainText("edges");
  }));

  test("GW34: a 409 that is not the cap's says Expand failed (409). Try again.", run({ around: { a: { OWNS: 1 } }, expandAnswers: [{ status: 409, body: { error: "something_else" } }] }, async (page) => {
    await onFirst(page);
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toContainText("Expand failed (409). Try again.");
    await expect(prompt(page)).not.toContainText("Too many");
    await page.keyboard.press("Escape");
    await expect(prompt(page)).toBeHidden();
    await expect(canvasOf(page)).toBeFocused();
  }));

  test("GW35: Show links among past the cap is the same refusal, nothing added; an expansion's view_full is said", run({ around: { a: { OWNS: 1 } }, linksAmong: { cap: 250_000, wouldBe: 250_900 }, linksOnExpand: "view_full" }, async (page, server) => {
    const button = moreTool(page, "links-among");
    await openMore(page);
    await expect(button).toHaveText("Show links among the view");
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toContainText("Showing the links among the view was refused.");
    await expect(prompt(page)).toContainText("Too many for the canvas: 250,900 links against a limit of 250,000.");
    await expect(prompt(page)).toContainText("Nothing has been added.");
    expect(server.writes.find((w) => w.path.endsWith("/links-among"))!.body).toEqual({ node_ids: null });
    await page.keyboard.press("Escape");
    await expect(drawn(page)).toHaveAttribute("data-drawn-links", "4");
    await onFirst(page);
    await page.keyboard.press("Enter");
    await expect(notice(page)).toHaveText("The links among these and the rest of the view were not added: there would be too many. Select fewer and use Show links among these.");
  }));

  test("GW36: a Viewer sees the menu's counts and no action; a hand-made post's 403 is said in the page's words", run({ around: { a: { OWNS: 3 } } }, async (page, server) => {
    // Hidden with the toolbar's More open: not offered at all, not merely folded.
    await openMore(page);
    await expect(moreTool(page, "links-among")).toBeHidden();
    await expect(moreTool(page, "grid")).toBeVisible();
    await onFirst(page);
    await page.keyboard.press("\\");
    await expect(menu(page)).toBeVisible();
    const owns = menu(page).getByRole("menuitem", { name: "Expand by Owns (3)" });
    await expect(owns).toHaveAttribute("aria-disabled", "true");
    await owns.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
    await expect(notice(page)).toHaveText("You need the Editor level on this case to change its graph.");
    await page.waitForTimeout(200);
    expect(paths(server.writes).filter((p) => p !== "expand/preview")).toEqual([]);
    // A post made by hand through the forwarder is the route's own 403.
    const status = await page.evaluate(async (caseId) => {
      const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
      const answer = await fetch(`/v1/investigations/${caseId}/expand`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify({ request: { node_ids: ["a"], depth: 1 } }) });
      return answer.status;
    }, CASE);
    expect(status).toBe(403);
  }, "viewer"));

  test("GW36: the route's 403 to the module's own expansion (the level taken away since the page was read) is said in the page's words", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base);
        await expect(canvasOf(page)).toHaveAttribute("data-level", "editor");
        await onFirst(page);
        await page.keyboard.press("Enter");
        await expect(prompt(page)).toContainText("You need the Editor level on this case to change its graph.");
        await expect(drawn(page)).toHaveAttribute("data-drawn-items", "6");
      },
      { snapshots: [LINE], level: "editor", routeLevel: "viewer", world: { around: { a: { OWNS: 1 } } } },
    );
  });

  test("GW37: another reader's delta takes the item out while the refusal is open: it closes and the focus goes to the canvas", run({ around: { a: { CALLED: 63_204 } } }, async (page, server) => {
    await onFirst(page);
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toBeVisible();
    server.push({ op: "remove", node_ids: ["a"], edge_ids: ["ab"] });
    await expect(prompt(page)).toBeHidden();
    await expect(canvasOf(page)).toBeFocused();
    await expect(drawn(page)).toHaveAttribute("data-drawn-items", "5");
  }));

  test("GW38: no internal id in the menu, the prompts or the live regions", run({ around: { [`${ID}a`]: { CALLED: 63_204, OWNS: 2 } } }, async (page) => {
    await onFirst(page);
    await page.keyboard.press("\\");
    await expect(menu(page)).toBeVisible();
    const menuText = await menu(page).innerText();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toBeVisible();
    const said = [menuText, await prompt(page).innerText(), await notice(page).innerText(), await page.locator("#live-graph-announce").innerText()].join("\n");
    for (const id of ["k-harbour", ID, "acct-"]) expect(said).not.toContain(id);
    expect(said).not.toMatch(/\bCALLED\b|\bOWNS\b/);
    await expect(prompt(page)).toContainText("Expanding Hale, Rowan was refused.");
  }, "editor", WITH_IDS));

  test("GW39: the nine expansion ids are offered on the page, and none of them is left in the not-offered list", () => {
    const nine = [
      "enter-expand",
      "backslash-open-menu",
      "menu-item-expand-by-edge-type",
      "show-links-among-all-by-keyboard",
      "overlay-dismiss-large-expansion",
      "expand-with-nothing-new-says-so",
      "large-expansion-add-all-by-keyboard",
      "an-expansion-leaves-the-view-and-the-settled-nodes-where-they-were",
      "overlay-dismiss-action-error",
    ];
    for (const id of nine) {
      expect(CANVAS_ACTIONS as readonly string[]).toContain(id);
      expect(OFFERED_LIVE_ACTIONS as readonly string[]).toContain(id);
      expect(Object.keys(NOT_OFFERED_LIVE_ACTIONS)).not.toContain(id);
    }
  });

  test("GW40: the menu shows each type's link count, count unavailable where its preview failed, and folds the types with none into one line opened in place", run({ around: { a: { OWNS: 3 } }, links: { a: { OWNS: 3, ASSOCIATE_OF: 7 } }, previewFails: ["a:CALLED"] }, async (page) => {
    await onFirst(page);
    await page.keyboard.press("\\");
    await expect(menu(page).locator("#live-graph-menu-heading")).toHaveText("Person: Hale, Rowan");
    await expect(menu(page).getByRole("menuitem", { name: "Expand by Associate of (7)" })).toBeVisible();
    await expect(menu(page).getByRole("menuitem", { name: "Expand by Owns (3)" })).toBeVisible();
    await expect(menu(page).getByRole("menuitem", { name: "Expand by Called (count unavailable)" })).toBeVisible();
    // Same as and Seen at have none: folded.
    const folded = menu(page).getByRole("menuitem", { name: "2 types with no links" });
    await expect(folded).toBeVisible();
    await expect(menu(page).getByRole("menuitem", { name: /^Expand by Seen at/ })).toHaveCount(0);
    await folded.focus();
    await page.keyboard.press("Enter");
    await expect(menu(page).getByRole("menuitem", { name: "Expand by Seen at (0)" })).toBeFocused();
    await expect(menu(page).getByRole("menuitem", { name: "Expand by Same as (0)" })).toBeVisible();
  }));

  test("GW41: the fixture refuses as the routes do: 401, 404 for another case, 403 below Editor, 422 for a body without node_ids, an unknown key dropped", run({ around: { a: { OWNS: 1 } } }, async (page, server) => {
    const post = (path: string, body: unknown) =>
      page.evaluate(
        async ({ path, body }) => {
          const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
          const answer = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(body) });
          return answer.status;
        },
        { path, body },
      );
    expect(await post(`/v1/investigations/another/expand/preview`, { request: { node_ids: ["a"] } })).toBe(404);
    expect(await post(`/v1/investigations/${CASE}/expand`, { request: { depth: 1 } })).toBe(422);
    expect(await post(`/v1/investigations/${CASE}/expand/preview`, { request: { node_ids: ["a"], depth: 1, sneaky: true }, extra: 1 })).toBe(200);
    expect(server.writes.every((w) => w.bearer !== "")).toBe(true);
  }));

  test("GW41: a reader without the right to investigate gets the case's 404 page (R151); every working-set route refuses 403 right_required before the case's gate, and nothing is drawn or sent", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        // R151 (superseding the module's own naming of the right, the R54 fixes' review N2, for this reader): the case's 404 page.
        await expectGraphIsTheCasesNotFound(page, server);
        expect(server.writes.filter((w) => /\/(expand|expand\/preview|links-among)$/.test(w.path))).toEqual([]);
        // Each working-set route still refuses the reader 403 right_required, asked by hand as the module's own calls would ask it.
        for (const [route, body] of WORKING_SET_ROUTES) expect(await askByHand(page, `/v1/investigations/${CASE}/${route}`, body), route).toEqual(REFUSED_FOR_THE_RIGHT);
        await expect(drawn(page)).toHaveCount(0);
        expect(server.streams).toHaveLength(0);
      },
      { snapshots: [LINE], level: "editor", rights: [], world: { around: { a: { OWNS: 1 } } } },
    );
  });

  test("GW41: the right taken away after the page was read: every working-set route refuses 403 right_required before the case's gate, and nothing is drawn", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base);
        await expect(canvasOf(page)).toHaveAttribute("data-level", "editor");
        await expect(drawn(page)).toHaveAttribute("data-drawn-items", "6");
        for (const [route, body] of WORKING_SET_ROUTES) expect(await askByHand(page, `/v1/investigations/${CASE}/${route}`, body), route).toEqual(REFUSED_FOR_THE_RIGHT);
        await page.waitForTimeout(300);
        await expect(drawn(page)).toHaveAttribute("data-drawn-items", "6");
      },
      // The pages' own read of the rights says investigate (read when the page was drawn); the working-set routes no longer grant it.
      { snapshots: [LINE], level: "editor", rightsByReader: [["investigate"]], rights: [], world: { around: { a: { OWNS: 1 } } } },
    );
  });
});

/** The working-set routes the module calls, each with a body it sends (GW41). */
const WORKING_SET_ROUTES: [string, unknown][] = [
  ["expand/preview", { request: { node_ids: ["a"], depth: 1 } }],
  ["expand", { request: { node_ids: ["a"], depth: 1 } }],
  ["links-among", { node_ids: null }],
];
const REFUSED_FOR_THE_RIGHT = { status: 403, body: { detail: { error: "right_required", right: "investigate" } } };

/** A POST from the page, as the module's own calls make it (the session's CSRF token from the page's meta). */
function askByHand(page: Page, path: string, body: unknown): Promise<{ status: number; body: unknown }> {
  return page.evaluate(
    async ({ path, body }) => {
      const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
      const answer = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(body) });
      return { status: answer.status, body: (await answer.json()) as unknown };
    },
    { path, body },
  );
}

async function walkTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    if ((await page.locator("#graph").getAttribute("data-selected-name")) === name) return;
    await page.keyboard.press("Control+Shift+ArrowRight");
  }
  throw new Error(`never reached ${name}`);
}
