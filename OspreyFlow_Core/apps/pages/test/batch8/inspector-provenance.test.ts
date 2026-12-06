/**
 * 0.7.5 group 4, GRAPH (d; the design-gap table's row 8): the Inspector shows the item chosen on the graph with its provenance and
 * source, as the agreed design does (wave2f screen 2: "Show on the map · Relationships · Neighbourhood risk · Provenance", and the
 * item's Source). The view model is the one the module and the server both draw (`packages/glass-shared/src/inspector/inspectorView.ts`);
 * the module gives it the item's provenance as the stream sent it (`modules/graph/live-graph.page.ts`), which the browser case of
 * `test/govuk/graph-layout.spec.ts` proves on the page.
 *
 * Which test fails if it is broken (rule 12):
 *  - an item's provenance not shown, or shown in the stored words ("asserted") rather than the Matrix's plain ones (REQ-058)   -> IP1
 *  - a model's proposal shown as recorded (rule 5: inferred until a person confirms it)                                         -> IP2
 *  - a source document's id drawn (rule 7), or a withheld source said as "none" (ADR-130 Amendment 2)                          -> IP3
 *  - an item with no provenance given (the server's drawing) offered an empty part                                             -> IP4
 */
import { describe, expect, it } from "vitest";

import { inspectionText, nodeInspection } from "@ospreyflow/glass-shared";

import { provenanceWords } from "../../server/views/matrixWords.js";

const place = { caseId: "c-harbour" };
const item = (provenance?: { state: string; firstSeen: string; lastConfirmed?: string | null; sources: number; withheld?: boolean }) =>
  nodeInspection({ place, nodeId: "n-yard", details: { type: "Location", classification: "OFFICIAL", properties: { name: "Yard 04" }, links: { PART_OF: 1 }, ...(provenance ? { provenance } : {}) }, contactTypes: [], asks: [] });

describe("the Inspector's provenance and source (G4 GRAPH d, row 8)", () => {
  it("IP1: a recorded item: its Provenance part says where it came from in the Matrix's words, when it was first seen, and from how many records", () => {
    const view = item({ state: "asserted", firstSeen: "2026-03-12T06:52:00Z", sources: 2 });
    const ids = view.parts.map((p) => p.id);
    expect(ids.slice(0, 3)).toEqual(["details", "provenance", "links"]);
    const part = view.parts.find((p) => p.id === "provenance");
    expect(part?.title).toBe("Provenance");
    expect(part?.facts).toEqual([
      { term: "Source", value: "Recorded" },
      { term: "First seen", value: "12 March 2026" },
      { term: "Read from", value: "2 source records" },
    ]);
    // The Matrix's Source column and the Inspector say the same words for the same item.
    expect(part?.facts[0]?.value).toBe(provenanceWords("asserted"));
  });

  it("IP2: a model's proposal says so until a person confirms it, with when it was last confirmed when it was", () => {
    const inferred = item({ state: "inferred", firstSeen: "2026-03-01T00:00:00Z", sources: 1 });
    expect(inferred.parts.find((p) => p.id === "provenance")?.facts).toEqual([
      { term: "Source", value: "Inferred by a model, not yet confirmed" },
      { term: "First seen", value: "1 March 2026" },
      { term: "Read from", value: "1 source record" },
    ]);
    const confirmed = item({ state: "asserted", firstSeen: "2026-03-01T00:00:00Z", lastConfirmed: "2026-03-20T10:00:00Z", sources: 1 });
    expect(confirmed.parts.find((p) => p.id === "provenance")?.facts.map((f) => f.term)).toEqual(["Source", "First seen", "Last confirmed", "Read from"]);
  });

  it("IP3: sources withheld (a dataset the case does not read) are said as withheld, and no source id is ever drawn", () => {
    const view = item({ state: "asserted", firstSeen: "2026-03-01T00:00:00Z", sources: 0, withheld: true });
    const facts = view.parts.find((p) => p.id === "provenance")?.facts ?? [];
    expect(facts.find((f) => f.term === "Read from")?.value).toBe("Not shown: it comes from a dataset this case does not read");
    const none = item({ state: "asserted", firstSeen: "2026-03-01T00:00:00Z", sources: 0 });
    expect(none.parts.find((p) => p.id === "provenance")?.facts.find((f) => f.term === "Read from")?.value).toBe("No source record");
    expect(inspectionText(view).join("\n")).not.toMatch(/doc-|document_id|excerpt|load-/);
  });

  it("IP4: an item whose provenance was not given has no Provenance part", () => {
    expect(item().parts.map((p) => p.id)).not.toContain("provenance");
  });
});
