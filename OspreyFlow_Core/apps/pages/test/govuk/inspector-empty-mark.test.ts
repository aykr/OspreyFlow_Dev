/**
 * F07 (the visual sweep, R205): the Inspector carries `data-inspector-empty` exactly while nothing is selected, so the side column gives
 * it only the height of what it says (the pack's rule; measured in `inspector-collapse.spec.ts`). The server draws the mark with no
 * selection; the module's `drawInspection` sets it when a selection is cleared and takes it away when an item is shown.
 */
import { JSDOM } from "jsdom";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { InspectorView } from "@ospreyflow/glass-shared";

import { drawInspection } from "../../modules/graph/liveInspector.js";
import { openPage } from "../kit/page.js";

const dom = new JSDOM("<!doctype html><div id='inspector' data-inspector></div>");
const saved = globalThis.document;
beforeAll(() => {
  (globalThis as { document: Document }).document = dom.window.document;
});
afterAll(() => {
  (globalThis as { document: Document }).document = saved;
});

describe("the Inspector's empty mark (F07)", () => {
  it("IE1: drawInspection marks the Inspector empty with nothing selected, and takes the mark away when an item is shown", () => {
    const box = dom.window.document.getElementById("inspector") as HTMLElement;
    drawInspection(box, null, () => undefined);
    expect(box.hasAttribute("data-inspector-empty")).toBe(true);
    drawInspection(box, { heading: "Vance, Ryan", parts: [] } as InspectorView, () => undefined);
    expect(box.hasAttribute("data-inspector-empty")).toBe(false);
    drawInspection(box, null, () => undefined);
    expect(box.hasAttribute("data-inspector-empty")).toBe(true);
  });

  it("IE2: the server draws the mark when nothing is selected", async () => {
    const none = await openPage("/cases/graph?case=c-harbour", { recording: "graph" });
    expect(new JSDOM(none.html).window.document.getElementById("inspector")?.hasAttribute("data-inspector-empty")).toBe(true);
  });
});
