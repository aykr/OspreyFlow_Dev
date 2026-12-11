// The Preview's graph gaps (the adviser's note of 6 December 2026, 16:00, from the owner's prints at 15:43, against the final
// prototype's `graph` screen): the live graph page measured as a deployment draws it (the GOV.UK pack's stylesheet joined in), at 1280
// and 1440 wide.
//
// Which test fails if it is broken (rule 12):
//  - the side column drawn over the canvas or the toolbar, with an item chosen                                     -> GP2 (item 2)
//  - Draw your graph not green; the bar's controls loose over more than two rows; help text, the three jumps or the
//    keyboard help shown on the page rather than behind "How to use the graph"                                     -> GP3 (item 3)
//  - the legend cut off by the canvas's edge, Move the legend cut, a type or a link kind with no count beside it     -> GP4 (item 4)
//  - the Inspector not "Type: name" with its marking, without its name and source, its links counted not named, or
//    without the row of Show on the map, Relationships and Neighbourhood risk under its heading                    -> GP5 (item 5)
//  - the canvas a strip, not filling the window beside the column on a first view                                  -> GP6 (item 6)
//  - a pinned row printed in place over the content; the side column printed beside the graph, not after it      -> GP7 (item 7)
//  - the item chosen named twice in the column, by a "Selected item" block above the Inspector; Drawn or Group shown
//    empty; the canvas not carrying the chosen item's name, or naming one before anything is chosen                  -> GP8 (17:08 item 1)
//  - an Editor's toolbar on more than one row at 1280; Grid, Show links or Clear the graph on the row, not under More;
//    More left open once a tool in it is chosen                                                                    -> GP9 (17:08 item 4)
//  - the announcer's line drawn under the canvas, or its words lost to a screen reader                             -> GP11 (review S3)
//  - More drawn with no tool in it to offer, or not drawn again once one is offered                                -> GP12 (review S4)
//  - a type drawn in another colour or shape than its ontology's, its legend mark not the same, every item one size,
//    or the item chosen with no halo (or one drawn before anything is chosen)                                      -> GP13 (17:08 item 2)
//  - the selection bar drawn across the legend                                                                     -> GP14 (review S2)
//  - an item sized by links past 200 items, or at NODE_SIZE at 200                                               -> GP15 (item 2 review S2)
//  - a hexagon, page or pin drawn as a circle, square or diamond (hue the only difference: C-2039, revised)       -> GP16 (item 2 review S3)
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { GAPS_ENTITY_TYPES, GAPS_LINK_KINDS, GAPS_SNAPSHOT } from "./graphGapsWorld.js";
import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";

/** `modules/graph/index.ts`'s NODE_SIZE (the frame budget's size), written here: that module needs a browser to load. */
const NODE_SIZE = 2;

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const WORLD = { snapshots: [GAPS_SNAPSHOT] };
const READY = "#live-graph:not([hidden])";
type Box = { x: number; y: number; width: number; height: number };
const box = async (page: Page, selector: string): Promise<Box> => {
  const found = await page.locator(selector).first().boundingBox();
  if (found === null) throw new Error(`${selector} is not drawn`);
  return found;
};
const right = (b: Box): number => b.x + b.width;
const bottom = (b: Box): number => b.y + b.height;

for (const width of [1280, 1440]) {
  test.describe(`at ${width} wide`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
    });

    test(`GP2: the side column is beside the canvas and the toolbar, never over them, with an item chosen (${width})`, async ({ page }) => {
      await withLive(
        assets,
        async (server) => {
          await openLive(page, server.base);
          await expect(page.locator(READY)).toHaveCount(1);
          await page.getByRole("application", { name: "The case's live graph" }).focus();
          await expect(page.getByRole("application", { name: "The case's live graph" })).toHaveAttribute("data-selected", "1");
          const side = await box(page, '[data-panel-frame="side"]');
          for (const selector of ["#live-graph-stage", ".live-graph__toolbar"]) {
            expect(right(await box(page, selector)), selector).toBeLessThanOrEqual(side.x + 1);
          }
          // Its own controls inside it: Narrow and Hide never pushed out over the canvas.
          for (const name of ["Narrow the side column", "Hide the side column"]) {
            const control = await page.locator('[data-panel-frame="side"]').getByRole("button", { name, exact: true }).boundingBox();
            expect(control?.x ?? 0, name).toBeGreaterThanOrEqual(side.x);
          }
        },
        WORLD,
      );
    });

    test(`GP3: Draw your graph green, one compact bar, no help text on the page until "How to use the graph" is opened (${width})`, async ({ page }) => {
      await withLive(
        assets,
        async (server) => {
          await openLive(page, server.base);
          await expect(page.locator(READY)).toHaveCount(1);
          const draw = page.locator(".live-graph__toolbar").getByRole("button", { name: "Draw your graph" });
          // Green: the pack's main button (its own green, a token), never a secondary's grey.
          expect(await draw.getAttribute("class")).not.toContain("secondary");
          const colour = await draw.evaluate((el) => getComputedStyle(el).backgroundColor);
          const [r, g, b] = (colour.match(/\d+/g) ?? []).map(Number) as [number, number, number];
          expect(g - Math.max(r, b), colour).toBeGreaterThan(30);
          // One bar: every control on at most two rows, each row a single line of buttons.
          const bar = await box(page, ".live-graph__toolbar");
          expect(bar.height).toBeLessThanOrEqual(110);
          const tops = new Set<number>();
          for (const control of await page.locator(".live-graph__toolbar :is(button, a[role='button'], select)").all()) {
            if (!(await control.isVisible())) continue;
            const b = await control.boundingBox();
            if (b) tops.add(Math.round(b.y / 10));
          }
          expect(tops.size).toBeLessThanOrEqual(2);
          // The help: none shown, all behind one disclosure.
          const how = page.locator("details.live-graph__how");
          await expect(how.locator("summary")).toHaveText("How to use the graph");
          for (const selector of ["#graph-draw-hint", "#live-graph-jumps", "#live-graph-help"]) {
            await expect(page.locator(selector), selector).toBeHidden();
            expect(await page.locator(selector).evaluate((el) => el.closest("details.live-graph__how") !== null), selector).toBe(true);
          }
          await how.locator("summary").click();
          for (const selector of ["#graph-draw-hint", "#live-graph-jumps", "#live-graph-help"]) await expect(page.locator(selector), selector).toBeVisible();
        },
        WORLD,
      );
    });

    test(`GP4: the legend is one box inside the canvas, never cut, each type and link kind with its count (${width})`, async ({ page }) => {
      await withLive(
        assets,
        async (server) => {
          await openLive(page, server.base);
          await expect(page.locator(READY)).toHaveCount(1);
          const legend = page.locator("#live-graph-legend");
          await expect(legend.locator("#live-graph-legend-types li")).toHaveCount(GAPS_LINK_KINDS);
          const stage = await box(page, "#live-graph-stage");
          const own = await box(page, "#live-graph-legend");
          expect(bottom(own)).toBeLessThanOrEqual(bottom(stage) + 1);
          expect(right(own)).toBeLessThanOrEqual(right(stage) + 1);
          // Move the legend is whole and inside the box as it is drawn, with nothing scrolled (the owner's print: "M th l d", the
          // button cut by the box's scrolling edge, which a printed page cannot scroll).
          const move = legend.getByRole("button", { name: "Move the legend" });
          const moved = await move.boundingBox();
          expect(moved).not.toBeNull();
          expect((moved?.y ?? 0) + (moved?.height ?? 0)).toBeLessThanOrEqual(bottom(own) + 1);
          expect(moved?.y ?? 0).toBeGreaterThanOrEqual(own.y - 1);
          // Every row a name and its count on one line: never a bare number, never a name alone.
          const rows = async (): Promise<void> => {
            for (const row of await legend.locator("#live-graph-legend-items li, #live-graph-legend-types li").all()) {
              const text = ((await row.innerText()) ?? "").replace(/\s+/g, " ").trim();
              expect(text, text).toMatch(/^\D.*\s\d+$/);
              const b = await row.boundingBox();
              expect(b?.height ?? 0, text).toBeLessThan(34);
            }
          };
          await rows();
          // Printed: the whole legend on the page, nothing held behind a scroll, every row still a name and its count.
          await page.emulateMedia({ media: "print" });
          const clipped = await legend.evaluate((el) => [...el.querySelectorAll("*"), el].some((x) => x.scrollHeight > x.clientHeight + 1 && getComputedStyle(x).overflowY !== "visible"));
          expect(clipped).toBe(false);
          await rows();
        },
        WORLD,
      );
    });

    test(`GP5: the Inspector as the prototype draws it: "Type: name" and its marking, its facts, Links in this case, the row of links (${width})`, async ({ page }) => {
      await withLive(
        assets,
        async (server) => {
          await openLive(page, server.base);
          await expect(page.locator(READY)).toHaveCount(1);
          const canvas = page.getByRole("application", { name: "The case's live graph" });
          await canvas.focus();
          await expect(canvas).toHaveAttribute("data-selected", "1");
          const inspector = page.locator("#inspector");
          await expect(page.locator("#inspector-heading")).toHaveText("Establishment: Fenwick Moor Prison");
          await expect(inspector.locator(".inspector__marking")).toHaveText("OFFICIAL");
          const facts = inspector.locator('[data-part="details"] dt');
          await expect(facts).toHaveText(["Type", "Name", "Marking", "Source"]);
          await expect(inspector.locator('[data-part="links"] h3')).toHaveText("Links in this case (3)");
          await expect(inspector.locator('[data-part="links"] li')).toHaveText(["Part of: Wing F", "Part of: Yard 03", "Part of: Yard 04"]);
          await expect(inspector.locator('[data-part="links"] li a')).toHaveText(["Wing F", "Yard 03", "Yard 04"]);
          const jumps = inspector.locator(".inspector__jumps a");
          await expect(jumps).toHaveText(["Show on the map", "Relationships", "Neighbourhood risk"]);
          // N3 (0.7.5): the row of links comes after the facts, the links and the lead row (the prototype's order), and inside the side column.
          const side = await box(page, '[data-panel-frame="side"]');
          const row = await box(page, ".inspector__jumps");
          expect(row.y).toBeGreaterThan((await box(page, "#inspector-heading")).y);
          expect(row.y).toBeGreaterThanOrEqual(bottom(await box(page, '#inspector [data-part="links"]')) - 1);
          expect(right(row)).toBeLessThanOrEqual(right(side) + 1);
          // The prototype's one line of links: all three on one row in the column.
          const tops = new Set<number>();
          for (const jump of await jumps.all()) tops.add(Math.round(((await jump.boundingBox())?.y ?? 0) / 8));
          expect(tops.size).toBeLessThanOrEqual(2);
        },
        { ...WORLD, rights: ["investigate", "trace_ownership"] },
      );
    });

    test(`GP8: the item chosen is named once, by the Inspector; no "Selected item" block above it, Drawn and Group only when they hold something (${width})`, async ({ page }) => {
      await withLive(
        assets,
        async (server) => {
          await openLive(page, server.base);
          await expect(page.locator(READY)).toHaveCount(1);
          const canvas = page.getByRole("application", { name: "The case's live graph" });
          // Before anything is chosen the canvas names nothing, and the Inspector says nothing is selected.
          await expect(canvas).toHaveAttribute("data-selected-name", "");
          await canvas.focus();
          await expect(canvas).toHaveAttribute("data-selected", "1");
          await expect(canvas).toHaveAttribute("data-selected-name", "Fenwick Moor Prison");
          await expect(page.locator("#inspector-heading")).toHaveText("Establishment: Fenwick Moor Prison");
          const side = page.locator('[data-panel-frame="side"]');
          await expect(side.getByText("Selected item", { exact: true })).toHaveCount(0);
          // The name is said once in the column's visible text before Details: in the Inspector's heading alone.
          await expect(side.locator("dt:visible", { hasText: /^Item$/ })).toHaveCount(0);
          // Fenwick Moor Prison is drawn on no board and in no group: neither row is shown.
          for (const id of ["#live-graph-panel-drawn", "#live-graph-panel-group"]) await expect(page.locator(id), id).toBeHidden();
          // What is left of the panel (the picture, Drawn, Group) comes after the Inspector's parts, never above its heading.
          const after = await page.evaluate(() => {
            const panel = document.getElementById("live-graph-panel");
            const inspector = document.getElementById("inspector");
            return panel !== null && inspector !== null && (inspector.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
          });
          expect(after).toBe(true);
        },
        WORLD,
      );
    });

    test(`GP9: an Editor's toolbar is one row, the less-used tools under More, each chosen there closing it (${width})`, async ({ page }) => {
      await withLive(
        assets,
        async (server) => {
          await openLive(page, server.base);
          await expect(page.locator(READY)).toHaveCount(1);
          const canvas = page.getByRole("application", { name: "The case's live graph" });
          await canvas.focus();
          await expect(canvas).toHaveAttribute("data-selected", "1");
          const bar = page.locator(".live-graph__toolbar");
          // The row: Draw your graph, Layout, Communities, Ranking, Labels, Icons and Tools (P3, once More), every one on one line. A line
          // is the controls whose middles lie within 12px of one another (P3: the 12px bins split one line when a middle fell either side
          // of a bin's edge, Draw your graph's 32px against the others' 34px).
          const mids: number[] = [];
          const shown: string[] = [];
          for (const control of await bar.locator(":is(button, a[role='button'], select, summary)").all()) {
            if (!(await control.isVisible())) continue;
            const b = await control.boundingBox();
            if (b) mids.push(b.y + b.height / 2);
            shown.push(((await control.getAttribute("aria-label")) ?? (await control.textContent()) ?? "").trim());
          }
          expect(Math.max(...mids) - Math.min(...mids), shown.join(", ")).toBeLessThan(12);
          expect(right(await box(page, ".live-graph__toolbar summary"))).toBeLessThanOrEqual((await box(page, '[data-panel-frame="side"]')).x);
          // Under Tools (P3, R225: the toolbar's one menu, once More), folded: Grid, Show links among the view and Clear the graph (an
          // Editor's), never on the row.
          const more = bar.locator("details.live-graph__more");
          await expect(more.locator("summary")).toHaveText("Tools");
          for (const name of ["Grid", "Show links among the view", "Clear the graph"]) {
            await expect(more.getByRole("button", { name, exact: true }), name).toBeHidden();
          }
          const canvasTop = (await box(page, "#graph")).y;
          await more.locator("summary").click();
          for (const name of ["Grid", "Show links among the view", "Clear the graph"]) {
            await expect(more.getByRole("button", { name, exact: true }), name).toBeVisible();
          }
          // Opened, More lies over the canvas and moves nothing: the canvas's top is where it was.
          expect((await box(page, "#graph")).y).toBe(canvasTop);
          const grid = more.locator('button[data-action="grid"]');
          await expect(grid).toHaveAttribute("aria-pressed", "true");
          await grid.click();
          await expect(grid).toHaveAttribute("aria-pressed", "false");
          await expect(more).not.toHaveAttribute("open", "");
        },
        { ...WORLD, level: "editor" },
      );
    });

    test(`GP11: the item chosen is said to a screen reader alone: the announcer holds its words and takes no room under the canvas (${width})`, async ({ page }) => {
      await withLive(
        assets,
        async (server) => {
          await openLive(page, server.base);
          await expect(page.locator(READY)).toHaveCount(1);
          const canvas = page.getByRole("application", { name: "The case's live graph" });
          await canvas.focus();
          const announce = page.locator("#live-graph-announce");
          await expect(announce).toHaveText("Fenwick Moor Prison, Establishment, 3 links");
          await expect(announce).toHaveAttribute("role", "status");
          const said = await box(page, "#live-graph-announce");
          expect(said.height, "the announcer drawn as a line of text").toBeLessThanOrEqual(1);
          expect(said.width, "the announcer drawn as a line of text").toBeLessThanOrEqual(1);
        },
        WORLD,
      );
    });

    test(`GP12: Tools is drawn only while it holds a control or a page the reader is offered (${width})`, async ({ page }) => {
      await withLive(
        assets,
        async (server) => {
          await openLive(page, server.base);
          await expect(page.locator(READY)).toHaveCount(1);
          const more = page.locator(".live-graph__toolbar details.live-graph__more");
          // A Viewer is offered Grid alone of the canvas's controls (Clear the graph, Show links and Export are an Editor's or need a right).
          await expect(more).toBeVisible();
          await more.locator("summary").click();
          const offered = await more.locator(".live-graph__more-items > button").evaluateAll((tools) => tools.filter((t) => !(t as HTMLElement).hidden).map((t) => t.textContent));
          expect(offered).toEqual(["Grid"]);
          // P3 (R225): Tools also holds the graph's pages, so with this reader's investigate it stays while Grid is taken away.
          const grid = more.locator('button[data-action="grid"]');
          await grid.evaluate((el) => ((el as HTMLElement).hidden = true));
          await expect(more).toBeVisible();
          await grid.evaluate((el) => ((el as HTMLElement).hidden = false));
          await expect(more).toBeVisible();
        },
        WORLD,
      );
    });

    test(`GP13: items stand out: each type in its channel's colour and its shape, the legend's mark beside it, sized by links, the item chosen haloed (${width})`, async ({ page }) => {
      await withLive(
        assets,
        async (server) => {
          await openLive(page, server.base);
          await expect(page.locator(READY)).toHaveCount(1);
          const canvas = page.getByRole("application", { name: "The case's live graph" });
          // The ontology's channel and shape for each type; a type it does not name (Visit) quiet, a circle; a pin its own shape (C-2039).
          await expect(canvas).toHaveAttribute("data-item-looks", /Establishment:azure:circle/);
          for (const look of ["Location:ochre:pin", "Person:indigo:square", "Incident:rose:diamond", "Vehicle:jade:triangle", "Visit:none:circle"]) {
            await expect(canvas, look).toHaveAttribute("data-item-looks", new RegExp(look));
          }
          // The legend's mark for each type, in the same channel and shape.
          const key = (type: string) => page.locator("#live-graph-legend-items li", { hasText: type }).locator(".live-graph__key");
          await expect(key("Location")).toHaveAttribute("data-shape", "pin");
          await expect(key("Location")).toHaveAttribute("data-channel", "ochre");
          const tokens = await page.evaluate(() => {
            const style = getComputedStyle(document.getElementById("graph") as HTMLElement);
            return { ochre: style.getPropertyValue("--ch-ochre").trim(), azure: style.getPropertyValue("--ch-azure").trim(), focus: style.getPropertyValue("--focus").trim() };
          });
          const rgb = (hex: string): string => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
          expect(await key("Location").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(rgb(tokens.ochre));
          // Sized by links on a small graph: Wing F (seven links) the largest, an item with one link the least.
          await expect(canvas).toHaveAttribute("data-item-size-range", /^1\d(\.\d+)?-22$/);
          // The drawing itself, read from its pixels inside the canvas (clear of its focus ring): the channels' colours are drawn, and the
          // focus colour only once an item is chosen.
          const counted = async (hexes: string[]): Promise<number[]> => {
            const stage = await box(page, "#graph");
            // The legend's own marks lie over the canvas in the same colours: set aside while the drawing is read.
            await page.locator("#live-graph-legend").evaluate((el) => ((el as HTMLElement).style.visibility = "hidden"));
            const shot = await page.screenshot({ clip: { x: stage.x + 8, y: stage.y + 8, width: stage.width - 16, height: stage.height - 16 } });
            await page.locator("#live-graph-legend").evaluate((el) => ((el as HTMLElement).style.visibility = ""));
            return page.evaluate(
              async ({ png, wanted }) => {
                const image = new Image();
                image.src = `data:image/png;base64,${png}`;
                await image.decode();
                const c = document.createElement("canvas");
                c.width = image.width;
                c.height = image.height;
                const ctx = c.getContext("2d") as CanvasRenderingContext2D;
                ctx.drawImage(image, 0, 0);
                const px = ctx.getImageData(0, 0, c.width, c.height).data;
                const near = wanted.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
                const counts = near.map(() => 0);
                for (let i = 0; i < px.length; i += 4) {
                  near.forEach((w, k) => {
                    if (Math.abs((px[i] ?? 0) - (w[0] ?? 0)) <= 6 && Math.abs((px[i + 1] ?? 0) - (w[1] ?? 0)) <= 6 && Math.abs((px[i + 2] ?? 0) - (w[2] ?? 0)) <= 6) counts[k] = (counts[k] ?? 0) + 1;
                  });
                }
                return counts;
              },
              { png: shot.toString("base64"), wanted: hexes },
            );
          };
          const [ochreAt, azureAt, focusBefore] = await counted([tokens.ochre, tokens.azure, tokens.focus]);
          expect(ochreAt, "the Locations drawn in ochre").toBeGreaterThan(30);
          expect(azureAt, "the Establishment drawn in azure").toBeGreaterThan(30);
          expect(focusBefore, "no halo before anything is chosen").toBeLessThan(5);
          await canvas.focus();
          await expect(canvas).toHaveAttribute("data-halo", "1");
          await page.waitForTimeout(200);
          const [, , focusAfter] = await counted([tokens.ochre, tokens.azure, tokens.focus]);
          expect(focusAfter, "the item chosen haloed in the focus colour").toBeGreaterThan(30);
        },
        { ...WORLD, world: { around: {}, entityTypes: GAPS_ENTITY_TYPES } },
      );
    });

    test(`GP14: with an item chosen the selection bar runs below the legend, never across it (${width})`, async ({ page }) => {
      await withLive(
        assets,
        async (server) => {
          await openLive(page, server.base);
          await expect(page.locator(READY)).toHaveCount(1);
          await page.getByRole("application", { name: "The case's live graph" }).focus();
          await expect(page.locator("#live-graph-selection")).toBeVisible();
          await page.waitForTimeout(100);
          const legend = await box(page, "#live-graph-legend");
          const bar = await box(page, "#live-graph-selection");
          expect(bottom(legend), "the legend ends above the bar").toBeLessThanOrEqual(bar.y);
          // Move the legend stays whole inside it.
          const move = await box(page, '#live-graph-legend button[data-action="legend-move"]');
          expect(bottom(move)).toBeLessThanOrEqual(bottom(legend) + 1);
        },
        WORLD,
      );
    });

    test(`GP15: sized by links up to 200 items; at 201 every item is the frame budget's NODE_SIZE (${width})`, async ({ page }) => {
      const chain = (count: number) => ({
        seq: 1,
        op: "snapshot",
        withheld: false,
        nodes: Array.from({ length: count }, (_, i) => nodeOf(`c${i}`, "Person", { name: `Person ${i}` })),
        edges: Array.from({ length: count - 1 }, (_, i) => edgeOf(`l${i}`, `c${i}`, `c${i + 1}`)),
      });
      for (const [count, range] of [
        [200, /^1\d(\.\d+)?-22$/],
        [201, new RegExp(`^${NODE_SIZE}-${NODE_SIZE}$`)],
      ] as const) {
        await withLive(
          assets,
          async (server) => {
            await openLive(page, server.base);
            await expect(page.locator(READY)).toHaveCount(1);
            const canvas = page.getByRole("application", { name: "The case's live graph" });
            await expect(canvas).toHaveAttribute("data-drawn-items", String(count));
            await expect(canvas, String(count)).toHaveAttribute("data-item-size-range", range);
          },
          { snapshots: [chain(count)] },
        );
      }
    });

    test(`GP16: a hexagon, a page and a pin draw as shapes of their own, unlike a circle, a square and a diamond (${width})`, async ({ page }) => {
      const kinds = [
        ["Circled", "azure", "circle"],
        ["Hexed", "cyan", "hexagon"],
        ["Squared", "indigo", "square"],
        ["Paged", "violet", "page"],
        ["Diamonded", "ochre", "diamond"],
        ["Pinned", "rose", "pin"],
      ] as const;
      await withLive(
        assets,
        async (server) => {
          await openLive(page, server.base);
          await expect(page.locator(READY)).toHaveCount(1);
          const canvas = page.getByRole("application", { name: "The case's live graph" });
          await expect(canvas).toHaveAttribute("data-item-looks", kinds.map(([t, c, sh]) => `${t}:${c}:${sh}`).sort().join(";"));
          const colours = await page.evaluate((names) => {
            const style = getComputedStyle(document.getElementById("graph") as HTMLElement);
            return names.map((n) => style.getPropertyValue(`--ch-${n}`).trim());
          }, kinds.map(([, c]) => c));
          await page.locator("#live-graph-legend").evaluate((el) => ((el as HTMLElement).style.visibility = "hidden"));
          await page.waitForTimeout(200);
          const stage = await box(page, "#graph");
          const shot = await page.screenshot({ clip: { x: stage.x + 8, y: stage.y + 8, width: stage.width - 16, height: stage.height - 16 } });
          // For each colour, the box its pixels fill: its width against its height.
          const drawn = await page.evaluate(
            async ({ png, wanted }) => {
              const image = new Image();
              image.src = `data:image/png;base64,${png}`;
              await image.decode();
              const c = document.createElement("canvas");
              c.width = image.width;
              c.height = image.height;
              const ctx = c.getContext("2d") as CanvasRenderingContext2D;
              ctx.drawImage(image, 0, 0);
              const px = ctx.getImageData(0, 0, c.width, c.height).data;
              return wanted.map((hex) => {
                const w = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
                let [l, t, r, b, n] = [c.width, c.height, -1, -1, 0];
                for (let y = 0; y < c.height; y += 1) {
                  for (let x = 0; x < c.width; x += 1) {
                    const at = (y * c.width + x) * 4;
                    if (![0, 1, 2].every((k) => Math.abs((px[at + k] ?? 0) - (w[k] ?? 0)) <= 6)) continue;
                    n += 1;
                    [l, t, r, b] = [Math.min(l, x), Math.min(t, y), Math.max(r, x), Math.max(b, y)];
                  }
                }
                return { pixels: n, aspect: (r - l + 1) / (b - t + 1), fill: n / ((r - l + 1) * (b - t + 1)) };
              });
            },
            { png: shot.toString("base64"), wanted: colours },
          );
          const [circle, hexagon, square, sheet, diamond, pin] = drawn;
          const said = JSON.stringify(drawn);
          for (const one of drawn) expect(one.pixels, said).toBeGreaterThan(40);
          // A hexagon with a corner at the top is narrower than it is tall; a circle is as wide as it is tall.
          expect(circle?.aspect, said).toBeGreaterThan(0.93);
          expect(hexagon?.aspect, said).toBeLessThan(0.92);
          // A page is 0.72 of its height wide; a square is as wide as it is tall.
          expect(square?.aspect, said).toBeGreaterThan(0.93);
          expect(sheet?.aspect, said).toBeLessThan(0.85);
          // A pin is a head on a point, far taller than wide; a diamond is as wide as it is tall.
          expect(diamond?.aspect, said).toBeGreaterThan(0.93);
          expect(pin?.aspect, said).toBeLessThan(0.8);
        },
        {
          snapshots: [
            {
              seq: 1,
              op: "snapshot",
              withheld: false,
              nodes: kinds.map(([type], i) => nodeOf(`k${i}`, type, { name: `${type} one` })),
              edges: kinds.slice(1).map((_, i) => edgeOf(`kl${i}`, `k${i}`, `k${i + 1}`)),
            },
          ],
          world: { around: {}, entityTypes: kinds.map(([name, channel, shape]) => ({ name, pole_class: "object", channel, shape })) },
        },
      );
    });

    test(`GP6: the canvas fills the window beside the column on a first view (${width})`, async ({ page }) => {
      for (const height of [900, 1100]) {
        await page.setViewportSize({ width, height });
        await withLive(
          assets,
          async (server) => {
            await openLive(page, server.base);
            await expect(page.locator(READY)).toHaveCount(1);
            const canvas = await box(page, "#graph");
            expect(canvas.height, String(height)).toBeGreaterThanOrEqual(380);
            // The canvas reaches the window's foot, as the side column beside it does.
            expect(bottom(canvas), String(height)).toBeGreaterThanOrEqual(height - 40);
            expect(bottom(canvas), String(height)).toBeLessThanOrEqual(height + 1);
          },
          WORLD,
        );
      }
    });

    test(`GP7: printed, no row is pinned, and the side column comes after the graph (${width})`, async ({ page }) => {
      await withLive(
        assets,
        async (server) => {
          await openLive(page, server.base);
          await expect(page.locator(READY)).toHaveCount(1);
          await page.emulateMedia({ media: "print" });
          for (const selector of [".app-marking-pin", ".app-frame-header"]) {
            const position = await page.locator(selector).first().evaluate((el) => getComputedStyle(el).position);
            expect(["static", "relative"], selector).toContain(position);
          }
          const side = await box(page, '[data-panel-frame="side"]');
          const stage = await box(page, "#live-graph-stage");
          expect(side.y).toBeGreaterThanOrEqual(bottom(stage) - 1);
        },
        WORLD,
      );
    });
  });
}
