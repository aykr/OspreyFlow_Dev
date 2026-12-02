/**
 * Home's Load data tile with its live count (batch 1; the owner's ruling R18 of 2 December 2026: "n of m types in the domain model
 * are mapped", once the dataset map has it), run with the kit against recorded answers. The count is the dataset map's own (slice
 * 2): the types of the domain model a pipeline writes, for the dataset of the person's most recent case, read as the person with
 * the right the map asks (Edit pipelines).
 *
 * Which test fails if it is broken (rule 12):
 *  - the count missing for a holder of Edit pipelines, or counted from a superseded pipeline          -> HL1
 *  - the count, or its reads, offered to a person without the right                                 -> HL2
 *  - a model that could not be read counted as nothing mapped                                       -> HL3
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "./page.js";
import type { Recording } from "./page.js";
import { checkPage } from "./pageRules.js";

afterEach(closeAll);

const loadData = (html: string): string =>
  (Array.from(new JSDOM(html).window.document.querySelectorAll("main section[aria-labelledby^='tile-']")).find((s) => (s.querySelector("h2")?.textContent ?? "").trim() === "Load data")?.textContent ?? "").replace(/\s+/g, " ").trim();

const changed = (request: string, answer: Partial<Recording["answers"][number]>): Recording => {
  const rec = recording("home-load-data");
  return { ...rec, answers: rec.answers.map((a) => (a.request === request ? { ...a, ...answer } : a)) };
};

describe("Home's Load data tile counts the types mapped (ruling R18)", () => {
  it("HL1: a holder of Edit pipelines sees 1 of 3 types mapped, for the dataset of their most recent case, and the page keeps every rule", async () => {
    const page = await openPage("/", { recording: "home-load-data" });
    await checkPage(page);
    expect(loadData(page.html)).toContain("1 of 3 types in the domain model are mapped");
  });

  it("HL2: without Edit pipelines there is no count, and neither the pipelines nor the model is read", async () => {
    const page = await openPage("/", { recording: changed("GET /v1/me/rights", { body: { rights: ["investigate", "add_ingest_files"] } }) });
    expect(loadData(page.html)).not.toMatch(/types in the domain model are mapped/);
    expect(page.calls).not.toContain("GET /v1/datasets/d-harbour/ontology");
    expect(page.calls).not.toContain("GET /v1/investigations/case-harbour/ingest/recipe-registry");
  });

  it("HL3: a model that could not be read is said, never counted as none mapped", async () => {
    const page = await openPage("/", { recording: changed("GET /v1/datasets/d-harbour/ontology", { status: 500, body: {} }) });
    expect(loadData(page.html)).toContain("The types mapped could not be counted just now.");
    expect(loadData(page.html)).not.toMatch(/\d+ of \d+ types/);
  });
});
