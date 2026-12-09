/**
 * F10 (the owner's R208): every way into Analyse lands on it. The case row's *Analyse*, Ask's *Try* and the search page's *How are
 * these connected?* each link the graph's Analyse address ending at `#analyse`, and the graph drawn at that address marks the side
 * column's Analyse panel as asked (`data-open-asked`, which `modules/panel-frame.ts` unfolds and lands on), inside its own slot, with the
 * anchor in it. The landing itself, by keyboard with and without scripts, is `analyseLandingWalk.ts`'s.
 */
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

import { askTries } from "../../server/askTry.js";
import { connectOf } from "../../server/searchConnect.js";
import { openPage } from "../kit/page.js";

const CASE = "c-harbour";
const lands = (href: string): boolean => href.startsWith(`/cases/graph?case=${CASE}&analyse=`) && href.endsWith("#analyse");

describe("every way into Analyse lands on it (F10; R208)", () => {
  it("AW1: Ask's Try and the search page's connect each link the Analyse address at #analyse", () => {
    const tries = askTries(CASE, { graph_citations: [{ node_ids: ["n-a", "n-b"] }] }, new Map([["n-a", "A"], ["n-b", "B"]]));
    expect(tries.length).toBeGreaterThan(0);
    for (const t of tries) expect(lands(t.href), t.href).toBe(true);
    const connect = connectOf({ connect: "1", choose: ["n-a", "n-b"] }, CASE);
    expect(connect.kind).toBe("go");
    expect(connect.kind === "go" && lands(connect.href)).toBe(true);
  });

  it("AW2: the case row's Analyse links it at #analyse, and the graph there marks the Analyse panel asked, the anchor inside it", async () => {
    const plain = await openPage(`/cases/graph?case=${CASE}`, { recording: "graph" });
    const d = new JSDOM(plain.html).window.document;
    const row = Array.from(d.querySelectorAll("main a")).find((a) => (a.textContent ?? "").trim() === "Analyse");
    expect(row && lands(row.getAttribute("href") ?? ""), row?.getAttribute("href") ?? "no Analyse link").toBe(true);
    const asked = await openPage(row?.getAttribute("href")?.replace("#analyse", "") ?? "", { recording: "graph" });
    const page = new JSDOM(asked.html).window.document;
    const anchor = page.getElementById("analyse");
    expect(anchor?.hasAttribute("data-open-asked")).toBe(true);
    expect(anchor?.closest("[data-panel-slot]")?.getAttribute("data-panel-slot")).toBe("connections");
  });
});
