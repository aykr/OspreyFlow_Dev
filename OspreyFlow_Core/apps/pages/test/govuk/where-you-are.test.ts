/**
 * F03 of the visual sweep of 9 December 2026 (the owner's R205): "Where you are" carries no stray punctuation. The bar's line read
 * "Analyse networks › , HMP fixture" (the separator drawn, and a comma for a screen reader beside it), on every case page, since the bar is
 * the frame's own (`views/context-bar.njk`). It now reads as the frame sketch writes it, "Analyse networks › Harbour inquiry": one
 * separator between each crumb, and no comma.
 */
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

import { openPage } from "../kit/page.js";

const whereOf = (html: string): string =>
  (new JSDOM(html).window.document.querySelector("[data-context-bar] .app-context-bar__where")?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("Where you are (F03)", () => {
  it("WY1: on a case's page, the place then the case, one separator between, no comma", async () => {
    const page = await openPage("/cases/graph?case=c-harbour", { recording: "graph" });
    const line = whereOf(page.html);
    expect(line).not.toMatch(/›\s*,|,\s*›/);
    expect(line).toBe("Where you are: Analyse networks › Harbour inquiry");
  });
});
