/**
 * The Preview's graph gaps, item 5, and the owner's look of 6 December 2026, 17:08, item 3 (`NOTE_PREVIEW_GRAPH_MAP_TIMELINE_2026-12-06_1715.md`):
 * the Inspector as the final prototype's graph screen draws it. The view model is the one the module and the server both draw
 * (`packages/glass-shared/src/inspector/inspectorView.ts`); the walks are `graph-gaps.spec.ts`, `keyboard/graph-gaps.spec.ts` and
 * `scripts-off/graph-gaps.spec.ts`.
 *
 * Which test fails if it is broken (rule 12):
 *  - the heading not "Type: name", or the item's marking not beside it                                                     -> IG1
 *  - its facts without its name or its source, or its name said twice                                                      -> IG2
 *  - its links counted by type only, not "Links in this case (n)" each named "Link type: name" with a way to that item       -> IG3
 *  - a long list cut with nothing said (rule 2)                                                                            -> IG4
 *  - the row of Show on the map, Relationships and Neighbourhood risk missing, or the risk link offered to a reader without
 *    `trace_ownership`                                                                                                     -> IG5
 *  - the server's drawing (no item in hand) without the row, or the words of the row and the links left out of the parity text -> IG6
 */
import { describe, expect, it } from "vitest";

import { inspectionText, nodeInspection } from "@ospreyflow/glass-shared";

const place = { caseId: "c-fen" };
const yard = {
  type: "Location",
  classification: "OFFICIAL",
  properties: { name: "Yard 04", surface: "Tarmac" },
  links: { PART_OF: 1, BESIDE: 1, HAPPENED_AT: 1 },
  neighbours: [
    { id: "g-throw", linkType: "HAPPENED_AT", name: "Throw-over, Yard 04" },
    { id: "g-prison", linkType: "PART_OF", name: "Fenwick Moor Prison" },
    { id: "g-wing", linkType: "BESIDE", name: "Wing F" },
  ],
  provenance: { state: "asserted", firstSeen: "2026-03-12T06:52:00Z", sources: 1 },
};
const types = [
  { name: "PART_OF", label: "Part of" },
  { name: "BESIDE", label: "Beside" },
  { name: "HAPPENED_AT", label: "Happened at" },
];
const jumps = { map: "/cases/map?case=c-fen&graph=now", relationships: "/cases/connections?case=c-fen&from_name=Yard%2004" };
const view = (extra: Record<string, unknown> = {}) => nodeInspection({ place, nodeId: "g-yard4", details: yard, contactTypes: [], types, asks: [], jumps, risk: { may: true }, ...extra } as never);

describe("the Inspector as the prototype's graph screen draws it (PV-GRAPH item 5; the owner's 17:08 look, item 3)", () => {
  it("IG1: the heading is the item's type and name, and its marking is beside it", () => {
    const v = view();
    expect(v.heading).toBe("Location: Yard 04");
    expect(v.marking).toBe("OFFICIAL");
  });

  it("IG2: its facts are its type, name and marking, its own facts with the name said once, and its source", () => {
    const facts = view().parts.find((p) => p.id === "details")?.facts ?? [];
    expect(facts).toEqual([
      { term: "Type", value: "Location" },
      { term: "Name", value: "Yard 04" },
      { term: "Marking", value: "OFFICIAL" },
      { term: "Surface", value: "Tarmac" },
      { term: "Source", value: "Recorded" },
    ]);
    // A person's name made of its parts is said as a name, and its parts stay.
    const ryan = nodeInspection({ place, nodeId: "g-ryan", details: { type: "Person", properties: { family_name: "Vance", given_names: "Ryan" }, links: {} }, contactTypes: [], asks: [] });
    expect(ryan.heading).toBe("Person: Vance, Ryan");
    expect(ryan.parts[0]?.facts.slice(0, 2)).toEqual([
      { term: "Type", value: "Person" },
      { term: "Name", value: "Vance, Ryan" },
    ]);
  });

  it("IG3: Links in this case (n), each named by its link and the item at its other end, which is a way to that item", () => {
    const links = view().parts.find((p) => p.id === "links");
    expect(links?.title).toBe("Links in this case (3)");
    expect(links?.items.map((i) => [i.text, i.link?.words])).toEqual([
      ["Beside:", "Wing F"],
      ["Happened at:", "Throw-over, Yard 04"],
      ["Part of:", "Fenwick Moor Prison"],
    ]);
    expect(links?.items[0]?.link).toEqual({ href: "/cases/graph?case=c-fen&node=g-wing", words: "Wing F", name: "Show Wing F in the Inspector", go: "g-wing" });
    // An item the canvas cannot name is said by its type, never a link with no words (the review's S1).
    const unnamed = nodeInspection({ place, nodeId: "g-yard4", details: { ...yard, neighbours: [{ id: "g-x", linkType: "BESIDE", name: "", type: "Person" }] }, contactTypes: [], types, asks: [] });
    expect(unnamed.parts.find((p) => p.id === "links")?.items[0]?.link).toMatchObject({ words: "A Person with no name", name: "Show A Person with no name in the Inspector" });
    // A caller that knows only how many of each (an older store) still says the count in the title.
    const counted = nodeInspection({ place, nodeId: "g-yard4", details: { ...yard, neighbours: undefined }, contactTypes: [], types, asks: [] });
    expect(counted.parts.find((p) => p.id === "links")?.title).toBe("Links in this case (3)");
  });

  it("IG4: more links than the panel lists: the first are listed and the total is said, never cut silently (rule 2)", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, linkType: "HELD_AT", name: `Prisoner ${String(i).padStart(2, "0")}` }));
    const v = nodeInspection({ place, nodeId: "g-wing", details: { type: "Location", properties: { name: "Wing F" }, links: { HELD_AT: 60 }, neighbours: many }, contactTypes: [], asks: [] });
    const links = v.parts.find((p) => p.id === "links");
    expect(links?.title).toBe("Links in this case (60)");
    expect(links?.items).toHaveLength(50);
    expect(links?.says).toEqual(["The first 50 of 60 are listed; every one is on the graph."]);
  });

  it("IG5: a row of Show on the map, Relationships and Neighbourhood risk; the risk link only for a holder of trace_ownership, and no risk part beside it", () => {
    const v = view();
    expect(v.jumps?.map((j) => [j.kind, j.words, j.href])).toEqual([
      ["map", "Show on the map", jumps.map],
      ["relationships", "Relationships", jumps.relationships],
      ["risk", "Neighbourhood risk", "/cases/risk?case=c-fen&node=g-yard4&name=Yard%2004"],
    ]);
    expect(v.jumps?.find((j) => j.kind === "risk")?.name).toBe("Neighbourhood risk of Yard 04");
    expect(v.parts.find((p) => p.id === "risk")).toBeUndefined();
    expect(view({ risk: { may: false } }).jumps?.map((j) => j.kind)).toEqual(["map", "relationships"]);
    // Whether the reader may see it could not be read: said, as before, and not offered.
    const unread = view({ risk: { unread: true } });
    expect(unread.jumps?.map((j) => j.kind)).toEqual(["map", "relationships"]);
    expect(unread.parts.find((p) => p.id === "risk")?.says).toEqual(["Whether you may see its neighbourhood risk could not be read."]);
  });

  it("IG6: the server's drawing, with no item in hand, still has the row; the parity text holds the row's words and the links' names", () => {
    const server = nodeInspection({ place, nodeId: "g-yard4", contactTypes: undefined, asks: [], jumps: { map: jumps.map, relationships: "/cases/connections?case=c-fen" }, risk: { may: true } });
    expect(server.heading).toBe("The selected item");
    expect(server.jumps?.map((j) => j.words)).toEqual(["Show on the map", "Relationships", "Neighbourhood risk"]);
    const words = inspectionText(view());
    for (const said of ["OFFICIAL", "Show on the map", "Relationships", "Neighbourhood risk", "Beside:", "Wing F"]) expect(words).toContain(said);
  });
});
