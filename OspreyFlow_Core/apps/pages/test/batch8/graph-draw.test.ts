/**
 * Batch 8 (0.7.5; the owner's R50 (C), sketch 0.3 key C): "Draw your graph", the main button at the start of the graph's toolbar,
 * with a hint sentence (not a tooltip) saying what it does, opening the case's whiteboards. Opened with the kit against recorded
 * Conduit answers (`test/recorded/graph.json`).
 *
 * Which test fails if it is broken (rule 12):
 *  - no "Draw your graph" on the graph page, or one that is not the green (main) button                      -> B8C1
 *  - the button not first in the graph's toolbar, or the toolbar below the canvas                              -> B8C2
 *  - the button or its toolbar hidden with scripts off (it is a link: it needs none)                           -> B8C3
 *  - the hint said only as a tooltip (a title), or not tied to the button                                      -> B8C4
 *  - the button going anywhere but this case's whiteboards                                                     -> B8C5
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";

afterEach(closeAll);

const GRAPH = "/cases/graph?case=c-harbour";
const HINT = '"Draw your graph" opens a whiteboard: sketch people, places and links freely, then turn any of them into case data.';

const mainOf = (html: string): Element => new JSDOM(html).window.document.querySelector("main") as Element;
const drawOf = (main: Element): HTMLAnchorElement | undefined =>
  Array.from(main.querySelectorAll("a")).find((a) => (a.textContent ?? "").trim() === "Draw your graph") as HTMLAnchorElement | undefined;

describe("Draw your graph (R50 C)", () => {
  it("B8C1: the graph page has a 'Draw your graph' link drawn as the main (green) button", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const draw = drawOf(mainOf(page.html));
    expect(draw).toBeDefined();
    expect(draw?.classList.contains("govuk-button")).toBe(true);
    expect(draw?.classList.contains("govuk-button--secondary")).toBe(false);
    expect(draw?.getAttribute("role")).toBe("button");
  });

  it("B8C2: it is the first control of the graph's toolbar, and the toolbar comes before the canvas", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const main = mainOf(page.html);
    const toolbar = main.querySelector("[role='toolbar']");
    expect(toolbar?.getAttribute("aria-label")).toBe("Graph tools");
    const first = toolbar?.querySelector("a, button");
    expect((first?.textContent ?? "").trim()).toBe("Draw your graph");
    const html = main.innerHTML;
    expect(html.indexOf('role="toolbar"')).toBeGreaterThan(-1);
    expect(html.indexOf('role="toolbar"')).toBeLessThan(html.indexOf('id="graph"'));
  });

  it("B8C3: the button, its toolbar and its hint are there with scripts off (nothing around them is hidden)", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const main = mainOf(page.html);
    const draw = drawOf(main);
    expect(draw?.closest("[hidden]")).toBeNull();
    expect(main.querySelector("#graph-draw-hint")?.closest("[hidden]")).toBeNull();
    await checkPage(page);
  });

  it("B8C4: the hint is a visible sentence tied to the button, never a tooltip", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const main = mainOf(page.html);
    const draw = drawOf(main);
    const hint = main.querySelector("#graph-draw-hint");
    expect((hint?.textContent ?? "").trim()).toBe(HINT);
    expect(draw?.getAttribute("aria-describedby")).toBe("graph-draw-hint");
    expect(draw?.hasAttribute("title")).toBe(false);
  });

  it("B8C5: it opens this case's whiteboards", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    expect(drawOf(mainOf(page.html))?.getAttribute("href")).toBe("/cases/boards?case=c-harbour");
  });
});
