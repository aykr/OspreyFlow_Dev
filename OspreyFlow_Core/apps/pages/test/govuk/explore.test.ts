/**
 * A case's Explore figures, read-only, on the GOV.UK tree (slice GG4g; ADR-100; ADR-152 decisions 1, 5, 6, 7, 8 and 12; FUNCTIONS row
 * `graph-extras`; scenario EX of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). `tests/glass_trees/test_govuk_explore_scenario.py`
 * holds the scenario and this file in step: each case's id is a row of the scenario. Find connections is `connections.test.ts`.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list, and a fixture Conduit that refuses what the real
 * routes refuse and ranks as they do, for the reader alone (`exploreConduit.ts`). Synthetic throughout (`exploreWorld.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the counts summed into a total, a type with none drawn, the time of counting not said                                  -> EX1
 *  - `total` read as the rows shown, no next link, the next page not the route's own offset                                  -> EX2
 *  - a next link past the total, "All N shown" said of a part                                                                -> EX3
 *  - an opened type's figure counted on the page, its ranking not the route's                                               -> EX4
 *  - a link's end looked up in another read, a link named by its type's key                                                 -> EX5
 *  - a day or a group not the route's, a count not said against its total                                                    -> EX6
 *  - a first part of the groups drawn past the cap, an option offered, the other blocks gone                                -> EX7
 *  - a person's id, a load's id or a Pipeline's id printed, a total not the route's                                         -> EX8
 *  - a node's, a link's, a group's or a load's id anywhere in the page                                                     -> EX9
 *  - a refusal told apart from an unknown path; a bad query asked                                                            -> EX15
 *  - a missing or wrong field read as empty                                                                                  -> EX16
 *  - a failed read drawn as an empty figure, an ended session not said                                                      -> EX17
 *  - a skipped heading, a table with no caption, an inline style, a script, a stop out of order                             -> EX18
 *  - the page in the Default tree, left out of the lists, the case page's link gone                                         -> EX19
 *  - a read as anyone but the person, the browser's headers sent on, markup drawn as markup                                 -> EX20
 *  - each check above shown red against the real page with one thing changed                                               -> EX21
 *  - a field neither drawn nor named as left out, a left-out field that changes the page                                    -> EX22
 */
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type * as Real from "@ospreyflow/glass-shared";
import { afterEach, describe, expect, it } from "vitest";
import { casePartLinks } from "../../server/views/casePartsWords.js";

import { PAGES } from "../../server/pageList.js";
import { caseView } from "../../server/views/casesWords.js";
import { CENSUS, REQUIRED } from "../../server/views/exploreWords.js";
import { NOT_FOUND } from "../../server/views/notFoundWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import type * as Stub from "../../server/types/glassShared.js";
import { sharedPackageEntries } from "../../scripts/sharedEntries.mjs";
import { request } from "../support/http.js";
import { wireNode } from "./exploreConduit.js";
import type { Canned, ExploreConduitOptions } from "./exploreConduit.js";
import { CASE, CLEARANCE, GROUPS_ANSWER, NOWHERE, UNIT, calls, depotCase, getAs, routeCase, stopAll, world } from "./exploreWorld.js";
import type { World, WorldOptions } from "./exploreWorld.js";
import { checkPage } from "../kit/pageRules.js";
import {
  closedAddress,
  focusable,
  itemsOf,
  linksOf,
  mainOf,
  mainText,
  paragraphsOf,
  refusalProblems,
  scriptsOffProblems,
  sectionOf,
  strip,
  structureProblems,
  tablesOf,
  withoutNonce,
} from "./pageChecks.js";

afterEach(stopAll);

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds each declaration the Explore pages added to the
// package's own type, both ways, so that a shape the package changes and the stub still has as it was fails `npm run typecheck`.
type Conforms<R, S> = R extends S ? true : never;
export const EXPLORE_STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.linkTypeName, typeof Stub.linkTypeName>,
  Conforms<typeof Stub.linkTypeName, typeof Real.linkTypeName>,
  Conforms<typeof Real.linkCaption, typeof Stub.linkCaption>,
  Conforms<typeof Stub.linkCaption, typeof Real.linkCaption>,
  Conforms<Real.EventsNoun, Stub.EventsNoun>,
  Conforms<Stub.EventsNoun, Real.EventsNoun>,
  Conforms<Parameters<typeof Stub.eventsNoun>[0], Parameters<typeof Real.eventsNoun>[0]>,
  Conforms<ReturnType<typeof Real.eventsNoun>, ReturnType<typeof Stub.eventsNoun>>,
] = [true, true, true, true, true, true, true, true];

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const PATH = "/cases/explore";
const pageOf = (caseId: string, extra = ""): string => `${PATH}?case=${encodeURIComponent(caseId)}${extra}`;
const ex = (caseId: string, what: string): string => `/v1/investigations/${caseId}/explore/${what}`;
/** The six reads of a render, in order, each `GET url` (an opened type's after the most connected). */
const READS = (caseId: string, o: { top?: number; type?: string; typeOffset?: number; links?: number; days?: number } = {}): string[] => [
  `GET ${ex(caseId, "counts")}`,
  `GET ${ex(caseId, "most-connected")}?limit=10&offset=${o.top ?? 0}`,
  ...(o.type === undefined ? [] : [`GET ${ex(caseId, "most-connected")}?entity_type=${encodeURIComponent(o.type)}&limit=5&offset=${o.typeOffset ?? 0}`]),
  `GET ${ex(caseId, "busiest-links")}?limit=10&offset=${o.links ?? 0}`,
  `GET ${ex(caseId, "busiest-days")}?limit=10&offset=${o.days ?? 0}`,
  `GET ${ex(caseId, "groups")}`,
  `GET ${ex(caseId, "whats-new")}`,
  // Batch 2 (REQ-035): the starter questions, Where to start's own block.
  `GET ${ex(caseId, "starter-questions")}`,
  ...CASE_FRAME_READS,
];

// ------------------------------------------------------------------------------------------------ what each block must be

/** The holds block: the tables of types, no total, the time of counting (EX1). */
function holdsProblems(html: string, expected: { entities: [string, string][]; links: [string, string][]; counted: string | null }): string[] {
  const found: string[] = [];
  const block = sectionOf(html, "holds");
  const tables = tablesOf(block);
  const entities = tables.find((t) => t.caption === "Entity types in this case");
  const links = tables.find((t) => t.caption === "Link types in this case");
  const rows = (t: typeof entities): [string, string][] => (t?.rows ?? []).map((r) => [r.head, r.cells[0] ?? ""]);
  if (JSON.stringify(rows(entities)) !== JSON.stringify(expected.entities)) found.push(`the entity types are ${JSON.stringify(rows(entities))}`);
  if (JSON.stringify(rows(links)) !== JSON.stringify(expected.links)) found.push(`the link types are ${JSON.stringify(rows(links))}`);
  if (entities && JSON.stringify(entities.columns) !== JSON.stringify(["Entity type", "Count"])) found.push("the entity types' columns are not Entity type and Count");
  const words = paragraphsOf(block);
  if (expected.counted !== null && !words.includes(expected.counted)) found.push(`the block does not say ${JSON.stringify(expected.counted)}`);
  if (expected.counted === null && words.some((w) => w.startsWith("Counted at"))) found.push("the block says when it was counted, with no time sent");
  if (/\b(?:in all|total|altogether)\b/i.test(textOf2(block))) found.push("the block says a total the route does not send");
  return found;
}
const textOf2 = (html: string): string => mainText(`<main>${html}</main>`);

/** A ranking block: its sentence, its rows in order, its links (EX2 to EX4). */
/** The block's own links: the paging and the types, never an item of a ranking (batch 2, REQ-065: each item is a link that opens it
 * in the Inspector). */
const blockLinks = (block: string): { text: string; href: string }[] => linksOf(`<main>${block}</main>`).filter((l) => !l.href.includes("item="));

function rankingProblems(block: string, expected: { said: string; rows: string[]; start: number; next: string | null; first: string | null }): string[] {
  const found: string[] = [];
  const words = paragraphsOf(block);
  if (!words.includes(expected.said)) found.push(`the block does not say ${JSON.stringify(expected.said)}: ${JSON.stringify(words)}`);
  const ol = /<ol\b([^>]*)>([\s\S]*?)<\/ol>/.exec(block);
  const rows = ol ? itemsOf(ol[2] as string) : [];
  if (JSON.stringify(rows) !== JSON.stringify(expected.rows)) found.push(`the rows are ${JSON.stringify(rows)}`);
  const start = ol ? Number(/\sstart="(\d+)"/.exec(ol[1] as string)?.[1] ?? 1) : 1;
  if (ol && start !== expected.start) found.push(`the list starts at ${start}, not ${expected.start}`);
  const links = linksOf(`<main>${block}</main>`);
  const next = links.find((l) => l.text.startsWith("Show the next"));
  if ((next?.href ?? null) !== expected.next) found.push(`the next link is ${JSON.stringify(next?.href ?? null)}, not ${JSON.stringify(expected.next)}`);
  const first = links.find((l) => l.text.startsWith("Show the first"));
  if ((first?.href ?? null) !== expected.first) found.push(`the first-page link is ${JSON.stringify(first?.href ?? null)}`);
  return found;
}

const TOP_FIRST = [
  "Ashby Packaging · Supplier · 3,201 links",
  "Northgate Depot · Site · 1,601 links",
  ...[2, 4, 6, 8, 10, 12, 14, 16].map((n) => `Order ${String(n).padStart(4, "0")} · Order · 2 links`),
];

describe("the Explore page on the GOV.UK tree (scenario EX)", () => {
  it("B2E3: the page keeps every every-page rule (batch 2, the kit's checkPage)", async () => {
    const w = await world();
    const res = await getAs(w, pageOf(CASE));
    await checkPage({ html: res.text, url: pageOf(CASE) });
  });

  // ---------------------------------------------------------------------------------------------- REQ-065 (batch 2; the owner's R24)
  // ---------------------------------------------------------------------------------------------- REQ-035 (batch 2; the owner's R24)
  it("B2W1: the starter questions are listed against how many suit the case; an Editor puts one's answer on the graph by a form", async () => {
    const starters = [{ id: "q-supply", question: "Supplier → Order, by “Placed with”" }, { id: "q-mail", question: "Endpoint → Endpoint, by “Communicated with”" }];
    const editor = await world({ cases: [depotCase({ starters })], levels: { [CASE]: "editor" } });
    const res = await getAs(editor, pageOf(CASE));
    expect(res.status).toBe(200);
    await checkPage({ html: res.text, url: pageOf(CASE) });
    const block = sectionOf(res.text, "starters");
    expect(paragraphsOf(block)).toContain("2 starter questions suit this case.");
    const forms = [...block.matchAll(/<form method="post" action="([^"]*)"[^>]*>([\s\S]*?)<\/form>/g)];
    expect(forms.map((f) => f[1])).toEqual([`/cases/graph?case=${CASE}`, `/cases/graph?case=${CASE}`]);
    expect(forms.map((f) => /name="starter" value="([^"]*)"/.exec(f[2] as string)?.[1])).toEqual(["q-supply", "q-mail"]);
    expect(forms[0]?.[2]).toContain("Put its answer on the graph");
    expect(block).toContain("Supplier → Order, by “Placed with”");
    // A Viewer is shown the questions, and told who may run them, with no form.
    const viewer = await world({ cases: [depotCase({ starters })] });
    const seen = sectionOf((await getAs(viewer, pageOf(CASE))).text, "starters");
    expect(seen).not.toContain("<form");
    expect(paragraphsOf(seen)).toContain("An Editor of the case can put a question's answer on the graph.");
  });

  it("B2W2: with no starter question for the case's types, it says so and offers the query builder", async () => {
    const w = await world();
    const block = sectionOf((await getAs(w, pageOf(CASE))).text, "starters");
    expect(paragraphsOf(block).join(" ")).toContain("No starter question suits this case's types.");
    expect(block).toContain(`href="/cases/patterns?case=${CASE}"`);
  });

  it("B2X1: each item of a ranking is a link that opens it in the Inspector, by the product's own id in the address alone", async () => {
    const w = await world();
    const res = await getAs(w, pageOf(CASE));
    const top = mainOf(res.text).slice(mainOf(res.text).indexOf('id="top"'));
    const first = /<li><a href="([^"]*)">([^<]*)<\/a><\/li>/.exec(top);
    expect(first?.[1]).toBe(`/cases/explore?case=${CASE}&amp;item=n-supplier#inspector`);
    expect(first?.[2]).toContain("Ashby Packaging");
    // The id is the address's alone: never in the words a person reads.
    expect(strip(res.text).replace(/href="[^"]*"/g, "")).not.toContain("n-supplier");
  });

  it("B2X2: an item chosen is shown in the Inspector: its name, type, marking and its links to items the reader can see", async () => {
    const w = await world();
    const res = await getAs(w, pageOf(CASE, "&item=n-supplier"));
    expect(res.status).toBe(200);
    await checkPage({ html: res.text, url: pageOf(CASE, "&item=n-supplier") });
    const inspector = /<section[^>]*id="inspector"[\s\S]*?<\/section>/.exec(mainOf(res.text))?.[0] ?? "";
    expect(inspector).toContain("<h2 id=\"inspector-heading\">Inspector</h2>");
    expect(inspector).toContain("Ashby Packaging");
    expect(inspector).toContain("Supplier");
    // The same figure the ranking's row says: the route's own degree, of items the reader can see.
    const row = /Ashby Packaging · Supplier · ([\d,]+) links/.exec(strip(res.text))?.[1];
    expect(row).toBeDefined();
    expect(inspector).toMatch(new RegExp(`Links to items you can see</dt>\\s*<dd[^>]*>${row}<`));
    expect(inspector).toContain(`href="/cases/explore?case=${CASE}#top"`);
  });

  it("B2X3: an item the reader may not see is never named or counted: the same words as an id that is no item at all", async () => {
    const w = await world();
    const hidden = await getAs(w, pageOf(CASE, "&item=n-hidden"));
    const none = await getAs(w, pageOf(CASE, "&item=n-no-such-item"));
    expect(hidden.status).toBe(200);
    expect(none.status).toBe(200);
    const said = (html: string): string => /<section[^>]*id="inspector"[\s\S]*?<\/section>/.exec(mainOf(html))?.[0] ?? "";
    expect(said(hidden.text)).toContain("That item is not among those Explore shows you here.");
    expect(said(hidden.text).replace(/n-hidden/g, "X")).toBe(said(none.text).replace(/n-no-such-item/g, "X"));
    expect(strip(hidden.text)).not.toContain("Marlow Holdings");
  });

  it("B2X4: neighbourhood risk is offered from the Inspector to a holder of trace_ownership alone", async () => {
    const tracer = await world({ rights: ["investigate", "trace_ownership"] });
    const may = await getAs(tracer, pageOf(CASE, "&item=n-supplier"));
    expect(may.text).toContain(`href="/cases/risk?case=${CASE}&amp;node=n-supplier&amp;name=Ashby%20Packaging"`);
    const reader = await world();
    const mayNot = await getAs(reader, pageOf(CASE, "&item=n-supplier"));
    expect(mayNot.text).not.toContain("/cases/risk?");
  });

  it("B2X5: an item asked twice, empty or with a slash is the page of a path nothing serves, and nothing is asked", async () => {
    const w = await world();
    for (const extra of ["&item=n-supplier&item=n-northgate", "&item=", "&item=a%2Fb"]) {
      const res = await getAs(w, pageOf(CASE, extra));
      expect(res.status, extra).toBe(404);
    }
  });

  it("EX1: what the case holds: each entity and link type with its count, none left in, no total, and when it was counted", async () => {
    const w = await world();
    const res = await getAs(w, pageOf(CASE));
    expect(res.status).toBe(200);
    expect(calls(w.conduit)).toEqual(READS(CASE));
    expect(
      holdsProblems(res.text, {
        entities: [["Order", "3,200"], ["Endpoint", "2"], ["Site", "1"], ["Supplier", "1"]],
        links: [["Placed with", "3,200"], ["Delivered to", "1,600"], ["Communicated with", "1"], ["Supplies", "1"]],
        counted: "Counted at 09:05 UTC, and again after any change.",
      }),
    ).toEqual([]);
    // A type the route counts as none is left out; no time sent, none said; nothing counted at all is said in words.
    const zero = await world({ answers: { counts: { status: 200, body: { nodes: { Order: 4, Vehicle: 0 }, edges: { SUPPLIES: 0 }, computed_at: null } } } });
    const z = await getAs(zero, pageOf(CASE));
    expect(holdsProblems(z.text, { entities: [["Order", "4"]], links: [], counted: null })).toEqual([]);
    expect(tablesOf(sectionOf(z.text, "holds")).map((t) => t.caption)).toEqual(["Entity types in this case"]);
    const empty = await world({ answers: { counts: { status: 200, body: { nodes: {}, edges: {}, computed_at: null } } } });
    expect(paragraphsOf(sectionOf((await getAs(empty, pageOf(CASE))).text, "holds"))).toEqual(["This case's data holds nothing you can see yet."]);
  });

  it("EX2: most connected says its first 10 of the route's total, and the next 10 are the route's own offset", async () => {
    const w = await world();
    const first = await getAs(w, pageOf(CASE));
    expect(rankingProblems(sectionOf(first.text, "top"), { said: "The 10 most connected of 3,204.", rows: TOP_FIRST, start: 1, next: `${pageOf(CASE)}&more=top&offset=10#top`, first: null })).toEqual([]);
    w.conduit.calls.splice(0);
    const second = await getAs(w, pageOf(CASE, "&more=top&offset=10"));
    expect(second.status).toBe(200);
    // Only the paged block moves; every other read keeps its first page.
    expect(calls(w.conduit)).toEqual(READS(CASE, { top: 10 }));
    expect(
      rankingProblems(sectionOf(second.text, "top"), {
        said: "Most connected 11 to 20 of 3,204.",
        rows: [18, 20, 22, 24, 26, 28, 30, 32, 34, 36].map((n) => `Order ${String(n).padStart(4, "0")} · Order · 2 links`),
        start: 11,
        next: `${pageOf(CASE)}&more=top&offset=20#top`,
        first: `${pageOf(CASE)}#top`,
      }),
    ).toEqual([]);
    expect(rankingProblems(sectionOf(second.text, "links"), { said: "The 10 busiest of 4,802.", rows: itemsOf(/<ol\b[^>]*>([\s\S]*?)<\/ol>/.exec(sectionOf(first.text, "links"))?.[1] ?? ""), start: 1, next: `${pageOf(CASE)}&more=links&offset=10#links`, first: null })).toEqual([]);
  });

  it("EX3: the last page says its ranks and that they are the last, with no next link; All N shown only when every one is shown", async () => {
    const w = await world();
    const last = await getAs(w, pageOf(CASE, "&more=top&offset=3200"));
    expect(
      rankingProblems(sectionOf(last.text, "top"), {
        said: "Most connected 3,201 to 3,204 of 3,204: the last of them.",
        rows: ["Order 3193 · Order · 1 link", "Order 3195 · Order · 1 link", "Order 3197 · Order · 1 link", "Order 3199 · Order · 1 link"],
        start: 3201,
        next: null,
        first: `${pageOf(CASE)}#top`,
      }),
    ).toEqual([]);
    // A ranking whose every row is on its first page is all shown, with no link.
    const days = sectionOf(last.text, "days");
    expect(rankingProblems(days, { said: "The 10 busiest of 12.", rows: itemsOf(/<ol\b[^>]*>([\s\S]*?)<\/ol>/.exec(days)?.[1] ?? ""), start: 1, next: `${pageOf(CASE)}&more=days&offset=10#days`, first: null })).toEqual([]);
    const small = await world({ cases: [routeCase({ id: CASE })] });
    const all = await getAs(small, pageOf(CASE));
    expect(paragraphsOf(sectionOf(all.text, "top"))).toContain("All 7 shown.");
    expect(blockLinks(sectionOf(all.text, "top"))).toEqual([]);
    // Past the total: the route is asked and what it sends is said, with no next link.
    const past = await getAs(w, pageOf(CASE, "&more=top&offset=5000"));
    expect(past.status).toBe(200);
    expect(paragraphsOf(sectionOf(past.text, "top"))).toContain("None past the first 3,204.");
    expect(blockLinks(sectionOf(past.text, "top")).map((l) => l.text)).toEqual(["Show the first 10 most connected"]);
  });

  it("EX4: by entity type each type is a link; one opened asks its type with limit 5, draws its five most connected, and pages the same way", async () => {
    const w = await world();
    const page = await getAs(w, pageOf(CASE));
    const types = sectionOf(page.text, "types");
    expect(linksOf(`<main>${types}</main>`)).toEqual([
      { text: "Order · 3,200", href: `${pageOf(CASE)}&type=Order#types` },
      { text: "Endpoint · 2", href: `${pageOf(CASE)}&type=Endpoint#types` },
      { text: "Site · 1", href: `${pageOf(CASE)}&type=Site#types` },
      { text: "Supplier · 1", href: `${pageOf(CASE)}&type=Supplier#types` },
    ]);
    w.conduit.calls.splice(0);
    const opened = await getAs(w, pageOf(CASE, "&type=Order"));
    expect(calls(w.conduit)).toEqual(READS(CASE, { type: "Order" }));
    const block = sectionOf(opened.text, "types");
    expect(
      rankingProblems(block, {
        said: "The 5 most connected of 3,200.",
        rows: [2, 4, 6, 8, 10].map((n) => `Order ${String(n).padStart(4, "0")} · Order · 2 links`),
        start: 1,
        next: `${pageOf(CASE)}&type=Order&more=type&offset=5#types`,
        first: null,
      }),
    ).toEqual([]);
    // The opened type is said, not linked; another type's link still opens it.
    expect(blockLinks(block).map((l) => l.text)).toEqual(["Endpoint · 2", "Site · 1", "Supplier · 1", "Show the next 5 most connected of Order"]);
    w.conduit.calls.splice(0);
    const paged = await getAs(w, pageOf(CASE, "&type=Order&more=type&offset=5"));
    expect(calls(w.conduit)).toEqual(READS(CASE, { type: "Order", typeOffset: 5 }));
    expect(paragraphsOf(sectionOf(paged.text, "types"))).toContain("Most connected 6 to 10 of 3,200.");
    // Paging another block keeps the opened type, at its first page.
    const top = await getAs(w, pageOf(CASE, "&type=Order"));
    expect(blockLinks(sectionOf(top.text, "top"))[0]?.href).toBe(`${pageOf(CASE)}&type=Order&more=top&offset=10#top`);
  });

  it("EX5: busiest links name both ends from the ranking's own source and target, the type in words and the count by what it counts", async () => {
    const w = await world();
    const page = await getAs(w, pageOf(CASE));
    const rows = itemsOf(/<ol\b[^>]*>([\s\S]*?)<\/ol>/.exec(sectionOf(page.text, "links"))?.[1] ?? "");
    expect(rows.slice(0, 3)).toEqual([
      "R. Halloran → Clearwater Freight · Communicated with · 50 emails",
      "Ashby Packaging → Northgate Depot · Supplies · 7 records",
      "Order 0010 → Northgate Depot · Delivered to · 1 record",
    ]);
    // One read for the links, and nothing read of a node besides.
    expect(readsProblems(calls(w.conduit), READS(CASE))).toEqual([]);
  });

  it("EX6: the busiest days, and the groups and bridges, each counted against how many there are", async () => {
    const depot = depotCase();
    const central = wireNode(depot.nodes.find((n) => n.id === "n-supplier")!);
    const bridge = wireNode(depot.nodes.find((n) => n.id === "n-northgate")!);
    const w = await world({ answers: { groups: GROUPS_ANSWER(central, bridge) } });
    const page = await getAs(w, pageOf(CASE));
    const days = sectionOf(page.text, "days");
    expect(itemsOf(/<ol\b[^>]*>([\s\S]*?)<\/ol>/.exec(days)?.[1] ?? "").slice(0, 3)).toEqual(["Monday 2 March 2026 · 40 events", "Tuesday 3 March 2026 · 37 events", "Wednesday 4 March 2026 · 34 events"]);
    const groups = sectionOf(page.text, "groups");
    expect(paragraphsOf(groups)).toEqual(["Counted at 09:05 UTC, and again after any change.", "The largest 2 of 14 groups; 12 not shown.", "The strongest 1 of 6 bridges."]);
    expect(itemsOf(groups)).toEqual(["Group of 3,669 · mostly Order · around Ashby Packaging", "Group of 2 · mostly Endpoint · around Northgate Depot", "Northgate Depot · reaches 3 other groups · 40 links"]);
    const none = await world();
    expect(paragraphsOf(sectionOf((await getAs(none, pageOf(CASE))).text, "groups"))).toContain("No groups you can see.");
  });

  it("EX7: groups past the cap say both figures and offer nothing; every other block is still drawn", async () => {
    const w = await world({ answers: { groups: { status: 409, body: { error: "limit_exceeded", cap_kind: "edges", cap: 250000, would_be: 300000, options: ["filter", "promote_to_batch"] } } } });
    const res = await getAs(w, pageOf(CASE));
    expect(res.status).toBe(200);
    const groups = sectionOf(res.text, "groups");
    expect(cappedProblems(groups, "Too large to group here: 300,000 links, more than 250,000.")).toEqual([]);
    expect(mainText(res.text)).not.toMatch(/save as a view|promote|batch|filter/i);
    for (const id of ["holds", "top", "types", "links", "days", "news"]) expect(sectionOf(res.text, id), id).not.toBe("");
    const nodes = await world({ answers: { groups: { status: 409, body: { error: "limit_exceeded", cap_kind: "nodes", cap: 50000, would_be: 61234, options: ["filter", "promote_to_batch"] } } } });
    expect(paragraphsOf(sectionOf((await getAs(nodes, pageOf(CASE))).text, "groups"))).toEqual(["Too large to group here: 61,234 entities, more than 50,000."]);
  });

  it("EX8: what's new: each list the latest first and counted, a load by what it wrote, a mark with its reason, and nobody's id", async () => {
    const w = await world();
    const res = await getAs(w, pageOf(CASE));
    // The last block runs to the page's ways back, which are not the block's.
    const news = sectionOf(res.text, "news").split('<p><a href="/cases')[0] as string;
    expect(paragraphsOf(news)).toEqual(["Counted at 09:05 UTC, and again after any change.", "The latest 10 of 14 loads.", "All 2 confirmed shown.", "All 1 marked shown."]);
    const items = itemsOf(news);
    expect(items[0]).toBe("Written outside a load: 3 entities and 1 link, the latest on 4 March 2026 at 08:00 UTC");
    expect(items[1]).toBe("A load of 300 entities and 450 links, the latest on 3 March 2026 at 00:30 UTC");
    expect(items.slice(10)).toEqual([
      "Northgate Depot · Site · confirmed on 4 March 2026 at 07:15 UTC",
      "Ashby Packaging · Supplier · confirmed on 3 March 2026 at 16:00 UTC",
      "Clearwater Freight · Endpoint · marked for suppression on 4 March 2026 at 06:00 UTC · “A test mailbox” · hides nothing yet",
    ]);
    for (const word of ["load-1", "recipe-orders", "acct-person-7", "acct-person-8", "acct-person-9", "Marlow"]) expect(strip(res.text), word).not.toContain(word);
    const quiet = await world({ cases: [depotCase({ news: { loads: [], loads_total: 0, confirmed: [], marked: [] } })] });
    expect(paragraphsOf(sectionOf((await getAs(quiet, pageOf(CASE))).text, "news")).slice(0, -3)).toEqual(["Counted at 09:05 UTC, and again after any change.", "No loads you can see.", "Nothing confirmed you can see.", "Nothing marked you can see."]);
  });

  it("EX9: no node, link, group or load id is anywhere in the page", async () => {
    const depot = depotCase();
    const w = await world({ answers: { groups: GROUPS_ANSWER(wireNode(depot.nodes[3]!), wireNode(depot.nodes[2]!)) } });
    for (const extra of ["", "&type=Order", "&more=links&offset=10", "&type=Endpoint&more=type&offset=0"]) {
      const res = await getAs(w, pageOf(CASE, extra));
      expect(idProblems(res.text), extra).toEqual([]);
    }
  });

  it("EX15: no level, another unit, no such case, no right: the very page of a path nothing serves, after one call; a bad query asks nothing", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    for (const caseId of ["c-unshared", "c-away", "c-no-such-case"]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, pageOf(caseId));
      expect(refusalProblems(res, unknown), caseId).toEqual([]);
      expect(calls(w.conduit), caseId).toEqual([`GET ${ex(caseId, "counts")}`]);
    }
    const unrighted = await world({ rights: [] });
    expect(refusalProblems(await getAs(unrighted, pageOf(CASE)), await getAs(unrighted, NOWHERE))).toEqual([]);
    // A refusal at a later read (the case shared while the page was being drawn, then taken away) is the same page.
    const later = await world({ answers: { "whats-new": { status: 404, body: { error: "investigation_not_found" } } } });
    expect(refusalProblems(await getAs(later, pageOf(CASE)), await getAs(later, NOWHERE))).toEqual([]);
    const queries = [
      "",
      "?case=",
      `?case=${CASE}&case=c-route`,
      "?case=.",
      "?case=..",
      `?case=${CASE}&more=top`,
      `?case=${CASE}&offset=10`,
      `?case=${CASE}&more=top&offset=-10`,
      `?case=${CASE}&more=top&offset=1e3`,
      `?case=${CASE}&more=top&offset=10&offset=20`,
      `?case=${CASE}&more=sideways&offset=10`,
      `?case=${CASE}&more=type&offset=5`,
      `?case=${CASE}&type=`,
      `?case=${CASE}&type=Order&type=Site`,
      `?case=${CASE}&view=all`,
      `?case=${CASE}&limit=50`,
      `?case=${CASE}&type=${"T".repeat(101)}`,
    ];
    for (const query of queries) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(w, `${PATH}${query}`), unknown), query).toEqual([]);
      expect(calls(w.conduit), query).toEqual([]);
    }
  });

  it("EX16: a body missing any field the models send, or of the wrong shape, could not be read", async () => {
    const answers = await realAnswers();
    const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
    const broken: [string, Partial<Record<string, Canned>>][] = [];
    // Each model's fields, one at a time, from the page's own list: at the top of a body, or inside its first item.
    const where: Record<string, [keyof typeof answers, (b: Record<string, unknown>) => Record<string, unknown>]> = {
      TypeCounts: ["counts", (b) => b],
      RankedNodes: ["most-connected", (b) => b],
      RankedNode: ["most-connected", (b) => (b["nodes"] as Record<string, unknown>[])[0]!],
      RankedLinks: ["busiest-links", (b) => b],
      RankedLink: ["busiest-links", (b) => (b["links"] as Record<string, unknown>[])[0]!],
      BusiestDays: ["busiest-days", (b) => b],
      BusyDay: ["busiest-days", (b) => (b["days"] as Record<string, unknown>[])[0]!],
      Groups: ["groups", (b) => b],
      Group: ["groups", (b) => (b["groups"] as Record<string, unknown>[])[0]!],
      Bridge: ["groups", (b) => (b["bridges"] as Record<string, unknown>[])[0]!],
      WhatsNew: ["whats-new", (b) => b],
      LoadSummary: ["whats-new", (b) => (b["loads"] as Record<string, unknown>[])[0]!],
      ConfirmedNode: ["whats-new", (b) => (b["confirmed"] as Record<string, unknown>[])[0]!],
      MarkedNode: ["whats-new", (b) => (b["marked"] as Record<string, unknown>[])[0]!],
    };
    for (const [model, [route, inside]] of Object.entries(where)) {
      for (const field of REQUIRED[model as keyof typeof REQUIRED]) {
        const body = copy(answers[route]) as Record<string, unknown>;
        delete inside(body)[field];
        broken.push([`${model}.${field}`, { [route]: { status: 200, body } }]);
      }
    }
    const shaped = (route: keyof typeof answers, change: (b: Record<string, unknown>) => void): Partial<Record<string, Canned>> => {
      const body = copy(answers[route]) as Record<string, unknown>;
      change(body);
      return { [route]: { status: 200, body } };
    };
    broken.push(["a count that is text", shaped("counts", (b) => ((b["nodes"] as Record<string, unknown>)["Order"] = "3200"))]);
    broken.push(["a total under the rows", shaped("most-connected", (b) => (b["total"] = 3))]);
    broken.push(["another offset than asked", shaped("most-connected", (b) => (b["offset"] = 10))]);
    broken.push(["a node with no type", shaped("busiest-links", (b) => delete ((b["links"] as Record<string, Record<string, unknown>>[])[0]!["source"]!["type"]))]);
    broken.push(["a day that is no date", shaped("busiest-days", (b) => ((b["days"] as Record<string, unknown>[])[0]!["start"] = "Tuesday"))]);
    broken.push(["a list that is not one", shaped("whats-new", (b) => (b["marked"] = {}))]);
    broken.push(["a 409 that is not the cap", { groups: { status: 409, body: { error: "conflict" } } }]);
    broken.push(["a body that is not JSON", { counts: { status: 200, body: "not json" } }]);
    // One world, its canned answers changed between reads.
    const w = await world();
    for (const [label, replace] of broken) {
      w.fixture.answers = replace as ExploreConduitOptions["answers"];
      const res = await getAs(w, pageOf(CASE));
      expect(res.status, label).toBe(502);
      expect(failedProblems(res.text), label).toEqual([]);
    }
  }, 30_000);

  it("EX17: a failed read draws nothing (502); an ended session says to sign in again (401)", async () => {
    const failures: WorldOptions[] = [
      { answers: { counts: { status: 500, body: {} } } },
      { answers: { "busiest-days": { status: 429, body: { detail: "slow down" } } } },
      { answers: { groups: { status: 422, body: { detail: [] } } } },
      { answers: { "whats-new": { status: 500, body: {} } } },
      { no_answer: "most-connected" },
    ];
    for (const options of failures) {
      const w = await world(options);
      const res = await getAs(w, pageOf(CASE));
      expect(res.status, JSON.stringify(options)).toBe(502);
      expect(failedProblems(res.text)).toEqual([]);
    }
    const closed = await world({ conduitUrl: await closedAddress() });
    const shut = await getAs(closed, pageOf(CASE));
    expect(shut.status).toBe(502);
    expect(failedProblems(shut.text)).toEqual([]);
    const ended = await world({ answers: { "busiest-links": { status: 401, body: { detail: "Not authenticated" } } } });
    const res = await getAs(ended, pageOf(CASE));
    expect(res.status).toBe(401);
    expect(mainText(res.text)).toContain(refusalWords(401, undefined, ""));
    expect(mainOf(res.text)).not.toMatch(/<(table|ol)\b/);
  });

  it("EX18: the page is whole in structure, needs no script, and its stops come in order", async () => {
    const w = await world();
    for (const extra of ["", "&type=Order", "&more=top&offset=10"]) {
      const res = await getAs(w, pageOf(CASE, extra));
      expect(structureProblems(res.text), extra).toEqual([]);
      expect(scriptsOffProblems(res.text), extra).toEqual([]);
    }
    const res = await getAs(w, pageOf(CASE));
    // Batch 2 (REQ-065): the ten most connected, each a link that opens it in the Inspector, come first in the page's order.
    const items = linksOf(`<main>${sectionOf(res.text, "top")}</main>`).filter((l) => l.href.includes("item=")).map((l) => `a: ${l.text}`);
    expect(items).toHaveLength(10);
    expect(focusable(res.text).map((s) => `${s.tag}: ${s.text}`)).toEqual([
      "a: Skip to main content",
      "a: Home",
      ...GLASS_PLACE_STOPS,
      "a: Your account",
      "button: Sign out",
      // Batch 2 (REQ-035): with no starter question, the way to the query builder.
      "a: Build a query of your own in the query builder",
      ...items,
      "a: Show the next 10 most connected",
      "a: Order · 3,200",
      "a: Endpoint · 2",
      "a: Site · 1",
      "a: Supplier · 1",
      "a: Show the next 10 busiest links",
      "a: Show the next 2 busiest days",
      "a: Find paths",
      "a: Back to the case",
      "a: Back to Home",
      ...FOOTER_TAB_STOPS,
    ]);
    expect(mainOf(res.text).match(/<h2 id="[a-z]+">[^<]+<\/h2>/g)).toEqual([
      '<h2 id="starters">Starter questions</h2>',
      '<h2 id="holds">What this case holds</h2>',
      '<h2 id="top">Most connected</h2>',
      '<h2 id="types">By entity type</h2>',
      '<h2 id="links">Busiest links</h2>',
      '<h2 id="days">Busiest days</h2>',
      '<h2 id="groups">Groups and bridges</h2>',
      '<h2 id="news">What&#39;s new</h2>',
    ]);
  });

  it("EX19: the GOV.UK tree serves the page; the lists and the case page name it", async () => {
    const page = PAGES.find((p) => p.path === PATH);
    expect(page?.id).toBe("graph-extras");
    expect(page?.trees).toEqual(["govuk"]);
    expect(page?.methods).toEqual(["GET"]);
    expect(read(PAGES_DIR, "tree-govuk", "routes.yaml")).toMatch(/^ {2}- \/cases\/explore$/m);
    // The page's words import the shared package's label functions, so the build bundles them with the package's own source.
    expect(sharedPackageEntries(join(PAGES_DIR, "server"))).toContain(join(PAGES_DIR, "server", "views", "exploreWords.ts"));
    const view = caseView(
      CASE,
      { id: CASE, name: "Depot deliveries", created_at: "2026-10-02T09:05:00Z", created_by: "acct", owning_unit: UNIT, domains: [], datasets: [] },
      { priority: "", requirements: [] },
      [],
      [{ id: CASE, name: "Depot deliveries", created_at: "2026-10-02T09:05:00Z", created_by: "acct", domains: [], tab_hidden: false, datasets: [], dataset_ids: [], level: "viewer" }],
    );
    expect(view?.explore).toBe(pageOf(CASE));
    // Slice C1: the case page's link comes from casePartsWords.ts and the pages served (case-parts.test.ts).
    expect(casePartLinks("c", new Set(["/cases/explore"])).flatMap((g) => g.links.map((l) => l.href))).toEqual(["/cases/explore?case=c"]);
    const g = await world();
    for (const method of ["post", "put", "patch", "delete"] as const) {
      const r = await request(g.app)[method](pageOf(CASE)).set("Cookie", g.cookie).set("X-CSRF-Token", g.csrf).type("form").send({ _csrf: g.csrf });
      expect(r.status, method).toBe(404);
    }
    expect(calls(g.conduit)).toEqual([]);
    const words = read(PAGES_DIR, "server", "views", "exploreWords.ts") + read(PAGES_DIR, "tree-govuk", "explore.njk");
    expect([...words.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "").matchAll(/\b(?:color|center|organization|analyze|behavior|favorite|gray)\b/gi)].map((m) => m[0])).toEqual([]);
  });

  it("EX20: each read as the person with nothing of the browser's; markup drawn as text", async () => {
    const depot = depotCase();
    depot.nodes[3]!.properties["name"] = "<b>Ashby</b> & <script>x()</script>";
    const w = await world({ cases: [depot] });
    const res = await getAs(w, pageOf(CASE)).set("Origin", "http://example.invalid").set("Referer", "http://example.invalid/x").set("X-Forwarded-For", "203.0.113.9");
    // Batch 2 (REQ-035): the starter questions are the seventh read.
    expect(w.conduit.calls).toHaveLength(7 + CASE_FRAME_READS.length);
    for (const call of w.conduit.calls) {
      expect(call.headers["authorization"]).toBe(`Bearer ${w.reader.token}`);
      for (const header of ["cookie", "origin", "referer", "x-csrf-token", "x-forwarded-for"]) expect(call.headers[header], header).toBeUndefined();
    }
    expect(mainOf(res.text)).toContain("&lt;b&gt;Ashby&lt;/b&gt; &amp; &lt;script&gt;x()&lt;/script&gt;");
    expect(scriptsOffProblems(res.text)).toEqual([]);
    // Rule 4: a reader cleared higher is ranked their own figures, by the route, not by the page.
    const cleared = await world({ clearance: 5 });
    const theirs = await getAs(cleared, pageOf(CASE));
    expect(itemsOf(sectionOf(theirs.text, "links"))[0]).toBe("Marlow Holdings → R. Halloran · Communicated with · 999 records");
    expect(paragraphsOf(sectionOf(theirs.text, "top"))).toContain("The 10 most connected of 3,205.");
    expect(strip(res.text)).not.toContain("Marlow");
    w.conduit.calls.splice(0);
    const unsigned = await request(w.app).get(pageOf(CASE));
    expect(unsigned.status).toBe(302);
    expect(calls(w.conduit)).toEqual([]);
  });

  describe("EX21: each check is red against the real page with one thing changed", () => {
    it("EX21: the holds check fails for a total, a type with none, the time left out; the rankings' for total read as rows shown and a next link past it", async () => {
      const w = await world();
      const real = (await getAs(w, pageOf(CASE))).text;
      const expected = { entities: [["Order", "3,200"], ["Endpoint", "2"], ["Site", "1"], ["Supplier", "1"]] as [string, string][], links: [["Placed with", "3,200"], ["Delivered to", "1,600"], ["Communicated with", "1"], ["Supplies", "1"]] as [string, string][], counted: "Counted at 09:05 UTC, and again after any change." };
      expect(holdsProblems(real, expected)).toEqual([]);
      expect(holdsProblems(real.replace('<h2 id="holds">What this case holds</h2>', '<h2 id="holds">What this case holds</h2><p>3,204 entities in all</p>'), expected)).not.toEqual([]);
      expect(holdsProblems(real.replace("<tbody>", '<tbody><tr><th scope="row">Vehicle</th><td>0</td></tr>'), expected)).not.toEqual([]);
      expect(holdsProblems(real.replace("<p>Counted at 09:05 UTC, and again after any change.</p>", ""), expected)).not.toEqual([]);
      const top = sectionOf(real, "top");
      const want = { said: "The 10 most connected of 3,204.", rows: TOP_FIRST, start: 1, next: `${pageOf(CASE)}&more=top&offset=10#top`, first: null };
      expect(rankingProblems(top, want)).toEqual([]);
      expect(rankingProblems(top.replace("The 10 most connected of 3,204.", "All 10 shown."), want)).not.toEqual([]);
      expect(rankingProblems(top.replace(/<p><a href="[^"]*">Show the next 10 most connected<\/a><\/p>/, ""), want)).not.toEqual([]);
      const last = sectionOf((await getAs(w, pageOf(CASE, "&more=top&offset=3200"))).text, "top");
      const lastWant = { said: "Most connected 3,201 to 3,204 of 3,204: the last of them.", rows: ["Order 3193 · Order · 1 link", "Order 3195 · Order · 1 link", "Order 3197 · Order · 1 link", "Order 3199 · Order · 1 link"], start: 3201, next: null, first: `${pageOf(CASE)}#top` };
      expect(rankingProblems(last, lastWant)).toEqual([]);
      expect(rankingProblems(last.replace("</ol>", `</ol><p><a href="${pageOf(CASE)}&amp;more=top&amp;offset=3210#top">Show the next 10 most connected</a></p>`), lastWant)).not.toEqual([]);
    });

    it("EX21: the type's count counted on the page, an end looked up again, a first part of the groups, an id printed, each found", async () => {
      const w = await world();
      const opened = sectionOf((await getAs(w, pageOf(CASE, "&type=Order"))).text, "types");
      const want = { said: "The 5 most connected of 3,200.", rows: [2, 4, 6, 8, 10].map((n) => `Order ${String(n).padStart(4, "0")} · Order · 2 links`), start: 1, next: `${pageOf(CASE)}&type=Order&more=type&offset=5#types`, first: null };
      expect(rankingProblems(opened, want)).toEqual([]);
      // The type's figure counted on the page: the rows drawn, not the route's total.
      expect(rankingProblems(opened.replace("The 5 most connected of 3,200.", "The 5 most connected of 5."), want)).not.toEqual([]);
      // An end looked up in another read: the reads' check is the exact list (EX1, EX5), so one more read is found.
      w.conduit.calls.splice(0);
      await getAs(w, pageOf(CASE));
      expect(readsProblems(calls(w.conduit), READS(CASE))).toEqual([]);
      const looked = [...calls(w.conduit)];
      looked.splice(3, 0, `GET /v1/investigations/${CASE}/nodes/n-halloran`);
      expect(readsProblems(looked, READS(CASE))).not.toEqual([]);
      // A first part of the groups drawn past the cap.
      const capped = await world({ answers: { groups: { status: 409, body: { error: "limit_exceeded", cap_kind: "edges", cap: 250000, would_be: 300000 } } } });
      const groups = sectionOf((await getAs(capped, pageOf(CASE))).text, "groups");
      const said = "Too large to group here: 300,000 links, more than 250,000.";
      expect(cappedProblems(groups, said)).toEqual([]);
      expect(cappedProblems(groups.replace("</p>", "</p><ol><li>Group of 3,669 · mostly Order · around Ashby Packaging</li></ol>"), said)).not.toEqual([]);
      expect(cappedProblems(groups.replace("</p>", '</p><p><a href="/cases/graph/batch">Save a smaller view</a></p>'), said)).not.toEqual([]);
      // An id in a data- attribute, `confirmed_by` or `recipe_id` printed.
      const page = (await getAs(w, pageOf(CASE))).text;
      expect(idProblems(page)).toEqual([]);
      expect(idProblems(page.replace("<ol", '<ol data-node="n-supplier"'))).not.toEqual([]);
      expect(idProblems(page.replace("hides nothing yet", "hides nothing yet · acct-person-9"))).not.toEqual([]);
      expect(idProblems(page.replace("A load of 300", "recipe-orders: a load of 300"))).not.toEqual([]);
    });

    it("EX21: the refusal's check fails for the 403 passed through; the failure's for an empty figure", async () => {
      const w = await world({ rights: [] });
      const unknown = await getAs(w, NOWHERE);
      const refused = await getAs(w, pageOf(CASE));
      expect(refusalProblems(refused, unknown)).toEqual([]);
      expect(refusalProblems({ status: 403, text: refused.text }, unknown)).not.toEqual([]);
      // The planted words are the service's own 404 words, taken from the one place they are written, so a change to them cannot leave this plant
      // changing nothing (rule 15): the plant must change the page, or the check below has been shown red by nothing.
      expect(refused.text).toContain(NOT_FOUND.message);
      const planted = refused.text.replace(NOT_FOUND.message, "This is not yours.");
      expect(planted).not.toBe(refused.text);
      expect(refusalProblems({ status: 404, text: planted }, unknown)).not.toEqual([]);
      const failed = await world({ answers: { counts: { status: 500, body: {} } } });
      const res = await getAs(failed, pageOf(CASE));
      expect(failedProblems(res.text)).toEqual([]);
      expect(failedProblems(res.text.replace('<p role="alert">', '<p role="alert"><table><caption>Entity types in this case</caption></table>'))).not.toEqual([]);
      expect(failedProblems(res.text.replace('role="alert"', ""))).not.toEqual([]);
    });

    it("EX21: the structure check fails for a skipped heading, a table with no caption, an inline style, a stop out of the tab order", async () => {
      const w = await world();
      const real = (await getAs(w, pageOf(CASE))).text;
      expect(structureProblems(real)).toEqual([]);
      // The page's first second-level heading (batch 2: the starter questions) made a third: a level skipped after the h1.
      expect(structureProblems(real.replace('<h2 id="starters">', '<h3 id="starters">').replace("Starter questions</h2>", "Starter questions</h3>"))).not.toEqual([]);
      expect(structureProblems(real.replace(/<caption\b[^>]*>[^<]*<\/caption>/, ""))).not.toEqual([]);
      expect(scriptsOffProblems(real.replace("<ol", '<ol style="color: red"'))).not.toEqual([]);
      expect(scriptsOffProblems(real.replace("<a href=", '<a tabindex="2" href='))).not.toEqual([]);
    });
  });

  it("EX22: every field of each model is drawn or named as left out; a drawn field changes the page and a left-out one does not", async () => {
    const answers = await realAnswers();
    const w = await world();
    const render = async (route: keyof typeof answers, body: unknown): Promise<string> => {
      w.fixture.answers = { [route]: { status: 200, body } } as ExploreConduitOptions["answers"];
      // A value the strict reader refuses changes the page too (it could not be read): only the base must be drawn.
      const res = await getAs(w, pageOf(CASE));
      return `${res.status} ${mainOf(res.text).replace(/nonce="[^"]*"/g, "")}`;
    };
    const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
    // For each field: the route it is in, where in the body, and a value it could have that is not this one.
    const changes: Record<string, [keyof typeof answers, (b: Record<string, unknown>) => Record<string, unknown>, Record<string, unknown>]> = {
      TypeCounts: ["counts", (b) => b, { nodes: { Ship: 9 }, edges: { MOORED_AT: 3 }, computed_at: "2026-03-04T10:15:00Z" }],
      RankedNodes: ["most-connected", (b) => b, { nodes: [], total: 3300, offset: 10, computed_at: "2026-03-04T10:15:00Z" }],
      RankedNode: ["most-connected", (b) => (b["nodes"] as Record<string, unknown>[])[0]!, { node: wireNode({ id: "n-x", type: "Ship", properties: { name: "Kestrel" } }), degree: 4000 }],
      RankedLinks: ["busiest-links", (b) => b, { links: [], total: 9999, offset: 10, computed_at: "2026-03-04T10:15:00Z" }],
      RankedLink: ["busiest-links", (b) => (b["links"] as Record<string, unknown>[])[0]!, { edge: { ...((answers["busiest-links"] as { links: { edge: Record<string, unknown> }[] }).links[0]!.edge), type: "MOORED_AT" }, source: wireNode({ id: "n-x", type: "Ship", properties: { name: "Kestrel" } }), target: wireNode({ id: "n-y", type: "Ship", properties: { name: "Osprey" } }) }],
      BusiestDays: ["busiest-days", (b) => b, { days: [], total: 99, offset: 10, computed_at: "2026-03-04T10:15:00Z" }],
      BusyDay: ["busiest-days", (b) => (b["days"] as Record<string, unknown>[])[0]!, { start: "2026-04-01T00:00:00Z", end: "2026-04-09T00:00:00Z", count: 777 }],
      Groups: ["groups", (b) => b, { groups: [], total_groups: 99, not_shown_groups: 97, bridges: [], total_bridges: 42, computed_at: "2026-03-04T10:15:00Z" }],
      Group: ["groups", (b) => (b["groups"] as Record<string, unknown>[])[0]!, { id: "g-other", size: 12, dominant_type: "Ship", central: wireNode({ id: "n-x", type: "Ship", properties: { name: "Kestrel" } }), central_links: 1 }],
      Bridge: ["groups", (b) => (b["bridges"] as Record<string, unknown>[])[0]!, { node: wireNode({ id: "n-x", type: "Ship", properties: { name: "Kestrel" } }), groups_reached: 9, links: 99 }],
      WhatsNew: ["whats-new", (b) => b, { loads: [], loads_total: 99, confirmed: [], confirmed_total: 99, marked: [], marked_total: 99, computed_at: "2026-03-04T10:15:00Z" }],
      LoadSummary: ["whats-new", (b) => (b["loads"] as Record<string, unknown>[])[1]!, { load_id: null, recipe_id: "recipe-other", recipe_version: 9, nodes: 1, links: 2, latest: "2026-04-01T11:11:00Z" }],
      ConfirmedNode: ["whats-new", (b) => (b["confirmed"] as Record<string, unknown>[])[0]!, { node: wireNode({ id: "n-x", type: "Ship", properties: { name: "Kestrel" } }), confirmed_at: "2026-04-01T11:11:00Z", confirmed_by: "acct-someone-else" }],
      MarkedNode: ["whats-new", (b) => (b["marked"] as Record<string, unknown>[])[0]!, { node: wireNode({ id: "n-x", type: "Ship", properties: { name: "Kestrel" } }), marked_at: "2026-04-01T11:11:00Z", marked_by: "acct-someone-else", reason: "Another reason" }],
    };
    const found: string[] = [];
    for (const [model, [route, inside, other]] of Object.entries(changes)) {
      const census = CENSUS[model as keyof typeof CENSUS];
      const base = await render(route, answers[route]);
      expect(base.startsWith("200 "), model).toBe(true);
      for (const field of [...census.drawn, ...census.left]) {
        const body = copy(answers[route]) as Record<string, unknown>;
        if (!(field in other)) {
          found.push(`no other value for ${model}.${field}`);
          continue;
        }
        inside(body)[field] = other[field];
        const changed = (await render(route, body)) !== base;
        const drawn = (census.drawn as readonly string[]).includes(field);
        if (drawn && !changed) found.push(`${model}.${field} is said to be drawn, but a new value changes nothing`);
        if (!drawn && changed) found.push(`${model}.${field} is said to be left out, but a new value changes the page`);
      }
    }
    expect(found).toEqual([]);
  }, 60_000);
});

// ------------------------------------------------------------------------------------------------ shared helpers

/** The six answers the real fixture gives the Explore case, as the routes send them (groups with a central node and a bridge). */
async function realAnswers(): Promise<Record<"counts" | "most-connected" | "busiest-links" | "busiest-days" | "groups" | "whats-new", unknown>> {
  const depot = depotCase();
  const w = await world({ answers: { groups: GROUPS_ANSWER(wireNode(depot.nodes[3]!), wireNode(depot.nodes[2]!)) } });
  const out: Record<string, unknown> = {};
  for (const what of ["counts", "most-connected", "busiest-links", "busiest-days", "groups", "whats-new"]) {
    const res = await fetch(`${w.conduit.url}${ex(CASE, what)}`, { headers: { Authorization: `Bearer ${w.reader.token}` } });
    out[what] = await res.json();
  }
  return out as Record<"counts" | "most-connected" | "busiest-links" | "busiest-days" | "groups" | "whats-new", unknown>;
}

/** The reads of a render: exactly these, in this order, nothing more (EX1, EX5). */
const readsProblems = (sent: string[], expected: string[]): string[] =>
  JSON.stringify(sent) === JSON.stringify(expected) ? [] : [`the reads were ${JSON.stringify(sent)}, not ${JSON.stringify(expected)}`];

/** The groups' block past the cap: both figures in one sentence, no group and no option (EX7). */
function cappedProblems(block: string, said: string): string[] {
  const found: string[] = [];
  if (JSON.stringify(paragraphsOf(block)) !== JSON.stringify([said])) found.push(`the block says ${JSON.stringify(paragraphsOf(block))}`);
  if (/<(ol|ul|li|a|form|button)\b/.test(block)) found.push("the block draws a group or offers an option past the cap");
  return found;
}

/** No id of the world's nodes, links, groups, loads or people anywhere in the page (EX9). */
function idProblems(html: string): string[] {
  // R24 (2 December 2026): an item's own id may be in an address, as `item=` or `node=`, and nowhere else.
  const page = strip(html).replace(/(item|node)=[A-Za-z0-9._-]+/g, "$1=…");
  const found: string[] = [];
  for (const id of ["n-supplier", "n-northgate", "n-halloran", "n-clearwater", "n-order-0002", "e-mail", "e-supplies", "g-orders", "g-mail", "load-1", "recipe-orders", "acct-person-7", "acct-person-9", "acct-fixture"]) {
    if (page.includes(id)) found.push(`the page shows the id ${JSON.stringify(id)}`);
  }
  for (const word of ["investigation_not_found", "right_required", "limit_exceeded", "entity_type", UNIT]) if (page.includes(word)) found.push(`the page shows ${JSON.stringify(word)}`);
  return found;
}

/** A failed read: the alert, no table, no list of figures (EX17). */
function failedProblems(html: string): string[] {
  const found: string[] = [];
  const main = mainOf(html);
  if (!/<p role="alert">The case&#39;s figures could not be read just now\. Nothing is shown, and nothing has changed\. Try again in a few minutes\.<\/p>/.test(main)) found.push("the page does not say, as an alert, that the figures could not be read");
  if (/<(table|ol)\b/.test(main)) found.push("a failed read draws a figure");
  return found;
}

export { CLEARANCE };
