/**
 * The Studio's Pipelines page, read-only, as a server-rendered page of both trees (slice IS4a; ADR-140 Amendment 22 item 1; ADR-152
 * decisions 6, 7, 12 and 13; FUNCTIONS row `studio-pipelines-place`; scenario PP of `spec/08_ACCEPTANCE_SCENARIOS.md`):
 *
 *   GET  /studio/pipelines?case=<case>                      the pipelines that load the case's dataset
 *   GET  /studio/pipelines?case=<case>&pipeline=<pipeline>  one pipeline's steps, in order, left to right
 *
 * Each case's id is a scenario, and `tests/glass_trees/test_pipelines_page_scenarios.py` holds the two in step. A case that is not
 * about one tree runs on both: the Default tree's page stands in the Studio's frame; the GOV.UK tree's stands on its own, because that
 * tree has no Studio frame yet.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a pipeline of the reader's missing from the list, another dataset's or a previous version in it, a count          -> PP1, PP9
 *  - steps out of the canvas's order, or a step without its kind or its name                                          -> PP2
 *  - a join the pipeline has not drawn, one it has not got drawn, or the words of what feeds a step wrong             -> PP3
 *  - a step's settings or the pipeline's governance on the page, or a pipeline kept without a graph left undrawn      -> PP4
 *  - a step a keyboard cannot reach, a script needed, an inline style, the drawing and its stylesheet out of step     -> PP5
 *  - a control that edits, tests or deploys                                                                           -> PP6
 *  - the Conduit asked as anyone but the person, or anything but a read, or more than the page needs                  -> PP7
 *  - "no such pipeline" told apart from "not allowed", or a hidden pipeline's name or step shown, or asked about      -> PP8
 *  - a pipeline drawn that left the dataset, or became a previous version, between the list's read and its own         -> PP8
 *  - the list drawn, counted or hinted at for a person or a case that may not have it                                 -> PP9
 *  - a read that failed drawn as an empty list or an empty drawing                                                    -> PP10
 *  - an empty dataset or a pipeline with no steps not said in words                                                   -> PP11
 *  - an identifier that is not a plain name sent on to the Conduit                                                    -> PP12
 *  - a tree that does not serve the page, a signed-out reader served, a method but GET answered                       -> PP13
 * The fake Conduit refuses what the real one refuses (`test/support/fakeConduit.ts`, rule 15): the right first, then the case, then
 * the pipeline, which another unit's person and a case that reads another dataset are told does not exist. Every planted fault is the
 * real page with one thing changed, run through the same function that finds nothing in the real one (PP14).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { CASE_ID, DATASET, DATASET_NAME, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { FRAME_READS } from "../support/frameRead.js";
import { request } from "../support/http.js";

const TREES = ["default", "govuk"] as const;
type Tree = (typeof TREES)[number];

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CSS = readFileSync(join(PAGES_DIR, "..", "..", "packages", "design", "primitives.css"), "utf8");
const ROUTES = readFileSync(join(PAGES_DIR, "tree-govuk", "routes.yaml"), "utf8");

const open: World[] = [];
async function make(tree: Tree, me: ReturnType<typeof person> = person()): Promise<World> {
  const w = await world(me, [], { tree });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PATH = "/studio/pipelines";
const LIST = `${PATH}?case=${CASE_ID}`;
const one = (id: string): string => `${LIST}&pipeline=${encodeURIComponent(id)}`;

const LIST_REFUSED = "The list of pipelines is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
const ONE_REFUSED = "This pipeline is not available to you: it needs rights you do not hold, or it is not one of this dataset's pipelines.";
const NOT_FOUND = "That page could not be found.";
const LIST_UNREADABLE = "The pipelines of this dataset could not be read just now. Try again in a few minutes.";
const ONE_UNREADABLE = "This pipeline could not be read just now. Try again in a few minutes.";
const EMPTY = "No pipeline loads this dataset yet.";
const NO_STEPS = "This pipeline has no steps yet.";
const NOTHING_FEEDS = "Nothing feeds this step.";

// ------------------------------------------------------------------------------------------------ what a recipe looks like

type Node = { id: string; kind: string; label: string; config: Record<string, unknown> };
const node = (id: string, kind: string, label: string, config: Record<string, unknown> = {}): Node => ({ id, kind, label, config });
const edge = (source: string, target: string) => ({ source, target });

const CHAIN = {
  nodes: [node("s", "source", "Gate log"), node("m", "map", "Map the visits"), node("l", "load", "Load")],
  edges: [edge("s", "m"), edge("m", "l")],
};

/** One row of the registry, as `StudioRecipeDraft` serialises it (the fields the page reads, and the ones it must not). */
function recipe(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    recipe_id: "r-visits",
    version: 3,
    status: "published",
    label: "Visits",
    dataset_id: DATASET,
    owning_unit: "unit-1",
    created_by: "analyst-1",
    created_at: "2026-11-02T10:00:00Z",
    source_location: "visits.csv",
    handling: {},
    legal_basis: "Synthetic basis",
    pipeline: CHAIN,
    ...over,
  };
}

const VISITS = recipe();
const CALLS = recipe({ recipe_id: "r-calls", version: 1, status: "draft", label: "Calls" });

/** What a person must never learn of: another unit's pipeline, another dataset's, and a previous version. */
const secretGraph = (mark: string) => ({ nodes: [node("s", "source", `${mark}-step`)], edges: [] });
const OTHER_UNIT = recipe({ recipe_id: "r-other-unit", label: "HIDDEN-UNIT-NAME", owning_unit: "unit-9", pipeline: secretGraph("HIDDEN-UNIT") });
const OTHER_DATASET = recipe({ recipe_id: "r-other-set", label: "HIDDEN-SET-NAME", dataset_id: "another-dataset", pipeline: secretGraph("HIDDEN-SET") });
const UNPLACED = recipe({ recipe_id: "r-unplaced", label: "HIDDEN-UNPLACED-NAME", dataset_id: null, pipeline: secretGraph("HIDDEN-UNPLACED") });
const PREVIOUS = recipe({ recipe_id: "r-previous", label: "HIDDEN-PREVIOUS-NAME", status: "superseded", pipeline: secretGraph("HIDDEN-PREVIOUS") });

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");

/** What this page draws: the Studio's place block on the Default tree, the main landmark on the GOV.UK tree. */
function placeOf(tree: Tree, html: string): string {
  const pattern = tree === "default" ? /<div class="studio-place">([\s\S]*?)<\/div>\s*<\/main>/ : /<main\b[^>]*>([\s\S]*?)<\/main>/;
  return pattern.exec(strip(html))?.[1] ?? "";
}

interface Row {
  name: string;
  href: string;
  cells: string[];
}
interface List {
  caption: string;
  head: string[];
  rows: Row[];
}

function listOf(html: string): List | null {
  const table = /<table\b[^>]*>([\s\S]*?)<\/table>/.exec(strip(html))?.[1];
  if (table === undefined) return null;
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? "";
  return {
    caption: textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(table)?.[1] ?? ""),
    head: [...table.matchAll(/<th scope="col">([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1] as string)),
    rows: [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => {
      const first = /<th scope="row">\s*<a href="([^"]+)">([\s\S]*?)<\/a>\s*<\/th>/.exec(m[1] as string);
      return {
        name: textOf(first?.[2] ?? ""),
        href: (first?.[1] ?? "").replace(/&amp;/g, "&"),
        cells: [...(m[1] as string).matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((c) => textOf(c[1] as string)),
      };
    }),
  };
}

interface Step {
  anchor: string;
  href: string;
  number: string;
  kind: string;
  name: string;
  fed: string;
}

/** The steps as the ordered list holds them, in the list's own order; empty when there is no such list. */
function stepsOf(html: string): Step[] {
  const list = /<ol class="pipeline-steps"[^>]*>([\s\S]*?)<\/ol>/.exec(strip(html))?.[1] ?? "";
  const part = (inner: string, cls: string): string => textOf(new RegExp(`<span class="${cls}">([\\s\\S]*?)</span>`).exec(inner)?.[1] ?? "");
  // The GOV.UK tree's step places are focusable fragment targets (tabindex -1, slice IS4b); PP5 holds that to nothing else.
  return [...list.matchAll(/<li class="pipeline-step-item" id="([^"]+)"(?: tabindex="-1")?>([\s\S]*?)<\/li>/g)].map((m) => {
    const inner = m[2] as string;
    const link = /<a class="pipeline-step" href="([^"]+)">([\s\S]*?)<\/a>/.exec(inner);
    const words = link?.[2] ?? "";
    return {
      anchor: m[1] as string,
      href: link?.[1] ?? "",
      number: part(words, "caption pipeline-step__number"),
      kind: part(words, "label pipeline-step__kind"),
      name: part(words, "pipeline-step__name"),
      fed: textOf(/<p class="caption pipeline-step__fed">([\s\S]*?)<\/p>/.exec(inner)?.[1] ?? ""),
    };
  });
}

/** The width, in the drawing's own units, of one step's column. */
const CELL = 192;
/** The same column in the stylesheet. */
const CELL_REM = 12;

interface Join {
  from: number;
  to: number;
}

/** The joins the drawing makes, read from where each line starts and ends (never from a label on it), as step numbers from 1. */
function joinsOf(html: string): Join[] {
  const svg = /<svg class="pipeline-joins"[^>]*>([\s\S]*?)<\/svg>/.exec(strip(html))?.[1] ?? "";
  return [...svg.matchAll(/<path class="pipeline-join" d="M (\d+(?:\.\d+)?) \d+(?:\.\d+)? C [^"]*?(\d+(?:\.\d+)?) \d+(?:\.\d+)?"/g)]
    .map((m) => ({ from: Math.floor(Number(m[1]) / CELL) + 1, to: Math.floor(Number(m[2]) / CELL) + 1 }))
    .sort((a, b) => a.from - b.from || a.to - b.to);
}

/** Every fault in a drawn pipeline: the same function reads the real page and each planted one. */
/** On the GOV.UK tree a step is a link to the same pipeline with that step's drawer open (slice IS4b), not to its own place. */
const DRAWER_LINK = /^\/studio\/pipelines\?case=[^"#&]+&amp;pipeline=[^"#&]+&amp;step=[A-Za-z0-9._%-]+#drawer$/;

function drawingProblems(html: string, css: string = CSS, tree: Tree = "default"): string[] {
  const found: string[] = [];
  const steps = stepsOf(html);
  if (steps.length === 0) return ["there is no ordered list of steps"];
  steps.forEach((step, i) => {
    if (step.anchor !== `step-${i + 1}`) found.push(`step ${i + 1} has the id ${step.anchor}`);
    if (tree === "default" && step.href !== `#${step.anchor}`) found.push(`step ${i + 1} is not a link to itself, so a keyboard has no stop on it`);
    if (tree === "govuk" && !DRAWER_LINK.test(step.href)) found.push(`step ${i + 1} is not a link to its drawer, so a keyboard has no stop on it`);
    if (step.number !== `Step ${i + 1}`) found.push(`step ${i + 1} is numbered ${JSON.stringify(step.number)}`);
    if (step.kind === "") found.push(`step ${i + 1} says no kind`);
    if (step.name === "") found.push(`step ${i + 1} says no name`);
    if (step.fed === "") found.push(`step ${i + 1} does not say what feeds it`);
  });
  const joins = joinsOf(html);
  // What each step says feeds it is what the lines draw into it, and the other way about.
  steps.forEach((step, i) => {
    const said = [...step.fed.matchAll(/\bstep (\d+),/g)].map((m) => Number(m[1])).sort((a, b) => a - b);
    const drawn = joins.filter((j) => j.to === i + 1).map((j) => j.from).sort((a, b) => a - b);
    if (said.join() !== drawn.join()) found.push(`step ${i + 1} says it is fed by ${JSON.stringify(said)}, and the lines drawn into it come from ${JSON.stringify(drawn)}`);
    if (said.length === 0 && step.fed !== NOTHING_FEEDS) found.push(`step ${i + 1} says ${JSON.stringify(step.fed)} and nothing feeds it`);
  });
  const opening = /<svg class="pipeline-joins"[^>]*>/.exec(html)?.[0] ?? "";
  if (opening === "") found.push("there is no drawing of the joins");
  if (!opening.includes('aria-hidden="true"')) found.push("the drawing is read aloud: the words say what it draws");
  if (!opening.includes(`width="${steps.length * CELL_REM}rem"`)) found.push("the drawing is not as wide as the steps");
  if (!opening.includes(`viewBox="0 0 ${steps.length * CELL} 64"`)) found.push("the drawing's units are not one column for each step");
  if (!new RegExp(`\\.pipeline-step-item\\s*\\{[^}]*flex:\\s*0 0 ${CELL_REM}rem;`).test(css)) {
    found.push(`the stylesheet does not make each step's column ${CELL_REM}rem wide, so the lines miss the steps`);
  }
  return found;
}

/** Every fault in what a page lets a person reach and what it needs to run. */
function controlProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  for (const m of page.matchAll(/<[a-z][^>]*\s(on[a-z]+)\s*=/gi)) found.push(`an element has ${m[1] as string}`);
  for (const m of page.matchAll(/\btabindex="(-?\d+)"/g)) if (Number(m[1]) > 0) found.push(`tabindex="${m[1] as string}" puts a tab stop above 0`);
  for (const m of page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const attrs = m[1] as string;
    if (/\btype="application\/json"/.test(attrs)) continue;
    if (!/\bsrc="/.test(attrs) || (m[2] as string).trim() !== "") found.push("an inline script");
  }
  if (/\sstyle\s*=/.test(page)) found.push("an element has a style attribute");
  for (const m of page.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
    if (!/\bhref="[^"]+"/.test(m[1] as string)) found.push("a link with no href: it is not a tab stop");
    if (textOf(m[2] as string) === "") found.push("a link with no words");
  }
  return found;
}

/** Every control that would let a person change, test or deploy: the place of a read-only page has none. */
function writeProblems(place: string): string[] {
  const found: string[] = [];
  for (const m of place.matchAll(/<(form|button|input|select|textarea)\b/g)) found.push(`the page has a ${m[1] as string}`);
  for (const m of place.matchAll(/\b(draggable|contenteditable)\b/g)) found.push(`something is ${m[1] as string}`);
  return found;
}

/** A page with what differs between two requests of one person taken out: the nonce. */
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce=""');

const paths = (w: World): string[] => w.conduit.calls.map((c) => c.path);
const recipeReads = (w: World): string[] => paths(w).filter((p) => /\/ingest\/recipes\/[^/]+$/.test(p));

// ------------------------------------------------------------------------------------------------ the scenario

describe("the list of a dataset's pipelines", () => {
  for (const tree of TREES) {
    it(`PP1: ${tree}: a table of the reader's pipelines that load the dataset, by name, each name a link to its page, with no count`, async () => {
      const w = await make(tree, person({ pipelines: [VISITS, CALLS, PREVIOUS, UNPLACED, OTHER_UNIT, OTHER_DATASET] }));
      const res = await w.get(LIST);
      expect(res.status).toBe(200);
      const list = listOf(placeOf(tree, res.text));
      expect(list?.caption).toBe(`Pipelines loading ${DATASET_NAME}`);
      expect(list?.head).toEqual(["Pipeline", "Status", "Version"]);
      expect(list?.rows).toEqual([
        { name: "Calls", href: one("r-calls"), cells: ["draft", "v1"] },
        { name: "Visits", href: one("r-visits"), cells: ["deployed", "v3"] },
      ]);
      expect(textOf(placeOf(tree, res.text))).toContain("Sorted by pipeline name.");
      expect(res.text).not.toContain("HIDDEN-");
      expect(textOf(placeOf(tree, res.text))).not.toMatch(/\b\d+ pipelines?\b/);
      // The list reads no pipeline's steps: only the page of one does.
      expect(recipeReads(w)).toEqual([]);
    });
  }
});

describe("one pipeline's page", () => {
  const GRAPH = {
    // Listed out of order, so the order drawn is the layout's own and not the list's.
    nodes: [
      node("l", "load", "Load"),
      node("m", "map", "Map the visits"),
      node("j", "join", "Visits with officers"),
      node("a", "source", "Gate log"),
      node("b", "source", "Officer list"),
      node("d", "domain_model", "Domain model"),
      node("x", "a_kind_to_come", "A new step"),
    ],
    edges: [edge("a", "j"), edge("b", "j"), edge("j", "m"), edge("d", "m"), edge("m", "l"), edge("a", "x"), edge("ghost", "l")],
  };

  for (const tree of TREES) {
    it(`PP2: ${tree}: the steps stand in order from left to right, each with its kind in the Studio's words and its name`, async () => {
      const w = await make(tree, person({ pipelines: [recipe({ pipeline: GRAPH })] }));
      const res = await w.get(one("r-visits"));
      expect(res.status).toBe(200);
      const place = placeOf(tree, res.text);
      // By column (the longest path from a step nothing feeds), then by place in the graph's own list, as the canvas lays them out.
      expect(stepsOf(place).map((s) => [s.kind, s.name])).toEqual([
        ["Source", "Gate log"],
        ["Source", "Officer list"],
        ["Domain model", "Domain model"],
        ["Join", "Visits with officers"],
        ["a_kind_to_come", "A new step"],
        ["Map", "Map the visits"],
        ["Load", "Load"],
      ]);
      expect(textOf(place)).toContain("Visits");
      expect(textOf(place)).toContain("Status: deployed. Version: v3.");
      expect(textOf(place)).toContain("The steps are in order from left to right.");
    });

    it(`PP3: ${tree}: each join the pipeline has is one line from its step to the step it feeds, and each step says in words what feeds it`, async () => {
      const w = await make(tree, person({ pipelines: [recipe({ pipeline: GRAPH })] }));
      const place = placeOf(tree, (await w.get(one("r-visits"))).text);
      expect(drawingProblems(place, CSS, tree)).toEqual([]);
      // The six joins between steps that are there; the join from `ghost`, which is no step, is not drawn.
      expect(joinsOf(place)).toEqual([
        { from: 1, to: 4 },
        { from: 1, to: 5 },
        { from: 2, to: 4 },
        { from: 3, to: 6 },
        { from: 4, to: 6 },
        { from: 6, to: 7 },
      ]);
      expect(stepsOf(place).map((s) => s.fed)).toEqual([
        NOTHING_FEEDS,
        NOTHING_FEEDS,
        NOTHING_FEEDS,
        "Fed by: step 1, Gate log; step 2, Officer list.",
        "Fed by: step 1, Gate log.",
        "Fed by: step 3, Domain model; step 4, Visits with officers.",
        "Fed by: step 6, Map the visits.",
      ]);
    });

    it(`PP4: ${tree}: the steps are the ones the pipeline's own read answers, a pipeline kept without a graph included, and nothing of a step's settings or the pipeline's governance is drawn`, async () => {
      const kept = recipe({
        recipe_id: "r-kept",
        label: "Kept without a graph",
        pipeline: null,
        source_location: "SENTINEL-SOURCE.csv",
        legal_basis: "SENTINEL-BASIS",
        handling: { classification: "SENTINEL-MARKING" },
        created_by: "SENTINEL-AUTHOR",
        connector_profile: "SENTINEL-CONNECTOR",
      });
      const configured = recipe({
        pipeline: {
          nodes: [
            node("s", "source", "Gate log", { source_location: "SENTINEL-PATH.csv", connector_profile: "SENTINEL-PROFILE" }),
            node("q", "sql", "Tidy", { sql: "SELECT SENTINEL-SQL", summary: "SENTINEL-SUMMARY" }),
            node("l", "load", "Load", { dataset_id: "SENTINEL-DATASET" }),
          ],
          edges: [edge("s", "q"), edge("q", "l")],
        },
      });
      const w = await make(tree, person({ pipelines: [kept, configured] }));
      const chain = await w.get(one("r-kept"));
      expect(stepsOf(placeOf(tree, chain.text)).map((s) => [s.kind, s.name])).toEqual([
        ["Domain model", "Domain model"],
        ["Source", "Kept without a graph"],
        ["Profile", "Profile"],
        ["Map", "Map"],
        ["Load", "Load"],
      ]);
      expect(drawingProblems(placeOf(tree, chain.text), CSS, tree)).toEqual([]);
      const settings = await w.get(one("r-visits"));
      expect(stepsOf(placeOf(tree, settings.text)).map((s) => s.kind)).toEqual(["Source", "SQL transform", "Load"]);
      for (const res of [chain, settings]) expect(res.text).not.toContain("SENTINEL");
      expect(recipeReads(w)).toEqual([`/v1/investigations/${CASE_ID}/ingest/recipes/r-kept`, `/v1/investigations/${CASE_ID}/ingest/recipes/r-visits`]);
    });

    it(`PP5: ${tree}: every step is a native tab stop in its order, nothing needs a script, and the lines are held to the stylesheet's columns`, async () => {
      const w = await make(tree, person({ pipelines: [recipe({ pipeline: GRAPH })] }));
      const res = await w.get(one("r-visits"));
      const place = placeOf(tree, res.text);
      expect(controlProblems(res.text)).toEqual([]);
      expect(drawingProblems(place, CSS, tree)).toEqual([]);
      // On the GOV.UK tree each step's stop opens its drawer (slice IS4b); on the Default tree it is the step's own place.
      const stops = [...place.matchAll(/<a class="pipeline-step"[^>]*\bhref="([^"]+)"/g)].map((m) => m[1]);
      expect(stops).toEqual(stepsOf(place).map((s, i) => (tree === "govuk" ? s.href : `#step-${i + 1}`)));
      if (tree === "govuk") expect(stops.every((href) => DRAWER_LINK.test(href ?? ""))).toBe(true);
      // No tab stop of its own: on the GOV.UK tree a fragment's target (a step's place, the drawer) is focusable, tabindex -1,
      // so that the browser gives it focus when the address names it and Tab goes on from there (slice IS4b); nothing else is.
      const focusable = [...place.matchAll(/<[a-z]+\b([^>]*)\btabindex="([^"]*)"/g)];
      expect(focusable.every((m) => tree === "govuk" && m[2] === "-1" && /\bid="[^"]+"/.test(m[1] ?? ""))).toBe(true);
      if (tree === "default") expect(place).not.toContain("tabindex");
      expect(place).not.toMatch(/<(script|canvas|foreignObject)\b/i);
      const list = await w.get(LIST);
      expect(controlProblems(list.text)).toEqual([]);
    });

    it(`PP6: ${tree}: the page only shows: no control edits, tests or deploys, one link opens the Studio in the workspace and one goes back to the list`, async () => {
      const w = await make(tree, person({ pipelines: [VISITS] }));
      for (const url of [LIST, one("r-visits")]) {
        const res = await w.get(url);
        const place = placeOf(tree, res.text);
        expect(writeProblems(place)).toEqual([]);
        expect(textOf(place)).toContain("This page only shows pipelines.");
        expect(place).toContain(`href="/?investigation=${CASE_ID}&amp;from=case&amp;view=ingest"`);
      }
      const drawn = placeOf(tree, (await w.get(one("r-visits"))).text);
      expect(drawn).toMatch(new RegExp(`<a href="/studio/pipelines\\?case=${CASE_ID}">All pipelines of this dataset</a>`));
    });

    it(`PP7: ${tree}: every read is a GET made as the person with nothing of the browser's, and one drawing reads its pipeline once`, async () => {
      const w = await make(tree, person({ pipelines: [VISITS] }));
      w.conduit.calls.length = 0;
      const res = await w.get(`${one("r-visits")}&extra=SENTINEL-QUERY`).set("X-Sentinel", "SENTINEL-HEADER");
      expect(res.status).toBe(200);
      expect(w.conduit.calls.length).toBeGreaterThan(0);
      for (const call of w.conduit.calls) {
        expect(call.method).toBe("GET");
        expect(call.headers["authorization"]).toBe(`Bearer ${w.me.token}`);
        expect(call.headers["cookie"]).toBeUndefined();
        expect(`${call.url} ${call.rawHeaders.join(" ")} ${call.body}`).not.toContain("SENTINEL");
      }
      expect(recipeReads(w)).toEqual([`/v1/investigations/${CASE_ID}/ingest/recipes/r-visits`]);
      if (tree === "govuk") {
        // The GOV.UK page needs the cases, the pipelines it may list and the one pipeline, then the frame's two reads: nothing else.
        expect(paths(w)).toEqual([
          "/v1/investigations",
          `/v1/investigations/${CASE_ID}/ingest/recipe-registry`,
          `/v1/investigations/${CASE_ID}/ingest/recipes/r-visits`,
          ...FRAME_READS.map((line) => line.replace(/^GET /, "")),
        ]);
      }
    });
  }
});

describe("what a person may not see", () => {
  for (const tree of TREES) {
    const refusedWords = tree === "default" ? ONE_REFUSED : NOT_FOUND;

    it(`PP8: ${tree}: no such pipeline and not allowed are one status and one page, with no name, step or count of what is hidden, and a pipeline the list did not give is never asked for`, async () => {
      const w = await make(tree, person({ pipelines: [VISITS, OTHER_UNIT, OTHER_DATASET, UNPLACED, PREVIOUS], registryScope: "none" }));
      // `registryScope: "none"` is a Conduit whose list did not scope to the case's datasets: the page keeps its own filter.
      // The control: the pipeline the person may see is drawn, so a refusal below is not a page that draws nothing for anyone.
      const seen = await w.get(one("r-visits"));
      expect(seen.status).toBe(200);
      expect(stepsOf(seen.text).map((s) => s.name)).toEqual(["Gate log", "Map the visits", "Load"]);
      w.conduit.calls.length = 0;
      const absent = await w.get(one("r-nothing-here"));
      expect(absent.status).toBe(404);
      expect(textOf(absent.text)).toContain(refusedWords);
      expect(stepsOf(absent.text)).toEqual([]);
      for (const hidden of ["r-other-set", "r-unplaced", "r-previous"]) {
        const res = await w.get(one(hidden));
        expect([hidden, res.status]).toEqual([hidden, 404]);
        expect([hidden, withoutNonce(res.text)]).toEqual([hidden, withoutNonce(absent.text)]);
      }
      expect(recipeReads(w)).toEqual([]);

      // Another unit's: the real list leaves it out, so it is a pipeline that is not there.
      const theirs = await make(tree, person({ pipelines: [VISITS, OTHER_UNIT] }));
      const none = await theirs.get(one("r-nothing-here"));
      const other = await theirs.get(one("r-other-unit"));
      expect(other.status).toBe(404);
      expect(withoutNonce(other.text)).toBe(withoutNonce(none.text));
      expect(other.text).not.toContain("HIDDEN-");
      expect(recipeReads(theirs)).toEqual([]);

      // Listed, and refused on its own read (the person's access changed between the two): the same status and the same words.
      const moved = await make(tree, person({ pipelines: [VISITS], recipesDenied: ["r-visits"] }));
      const refused = await moved.get(one("r-visits"));
      const gone = await moved.get(one("r-nothing-here"));
      expect(refused.status).toBe(404);
      expect(textOf(placeOf(tree, refused.text))).toBe(textOf(placeOf(tree, gone.text)));
      expect(stepsOf(refused.text)).toEqual([]);
      expect(placeOf(tree, refused.text)).not.toContain("Gate log");

      // Listed, and changed before its own read, which the Conduit grants: the newest version now stands in another dataset the
      // case reads, or in none, or is a previous version. The page makes the list's rule again on that answer, before it reads the
      // steps: the same page as for a pipeline that is not there, whatever the hidden version's graph holds.
      const SECOND = "second-extract";
      const changes: Record<string, unknown>[] = [
        { dataset_id: SECOND },
        { dataset_id: null },
        { status: "superseded" },
        { dataset_id: SECOND, pipeline: { nodes: "not a list", edges: [] } },
      ];
      for (const change of changes) {
        const label = JSON.stringify(change);
        const since = recipe({ version: 4, label: "HIDDEN-SINCE-NAME", pipeline: secretGraph("HIDDEN-SINCE"), ...change });
        const both = caseRow({ datasets: [DATASET_NAME, "A second extract (synthetic)"], dataset_ids: [DATASET, SECOND] });
        const since4 = await make(tree, person({ cases: [both], pipelines: [VISITS], writtenSinceList: [since] }));
        // The two controls: the list still holds the pipeline, and its own read is granted and answers the newer version. So the
        // refusal below is the page's own, never the Conduit's.
        expect(listOf((await since4.get(LIST)).text)?.rows.map((r) => r.name)).toEqual(["Visits"]);
        const own = `/v1/investigations/${CASE_ID}/ingest/recipes/r-visits`;
        const granted = await fetch(`${since4.conduit.url}${own}`, { headers: { authorization: `Bearer ${since4.me.token}` } });
        expect([label, granted.status, ((await granted.json()) as { version: number }).version]).toEqual([label, 200, 4]);
        since4.conduit.calls.length = 0;
        const changed = await since4.get(one("r-visits"));
        expect(recipeReads(since4)).toEqual([own]);
        const missing = await since4.get(one("r-nothing-here"));
        expect([label, changed.status]).toEqual([label, 404]);
        expect([label, withoutNonce(changed.text)]).toEqual([label, withoutNonce(missing.text)]);
        expect(textOf(changed.text)).toContain(refusedWords);
        expect(stepsOf(changed.text)).toEqual([]);
        expect(changed.text).not.toContain("HIDDEN-");
      }

      // Without the right: a pipeline that is there and one that is not are the same page, and neither is named.
      const bare = await make(tree, person({ rights: ["run_pipelines"], pipelines: [VISITS] }));
      const there = await bare.get(one("r-visits"));
      const nowhere = await bare.get(one("r-nothing-here"));
      expect([there.status, nowhere.status]).toEqual([404, 404]);
      expect(withoutNonce(there.text)).toBe(withoutNonce(nowhere.text));
      expect(textOf(there.text)).toContain(refusedWords);
      for (const word of ["Visits", "Gate log", "Missing right", "edit_pipelines"]) expect(there.text).not.toContain(word);
      expect(recipeReads(bare)).toEqual([]);
    });

    it(`PP9: ${tree}: the list is refused in one sentence, with no table, name or count, without the right or for a case the Conduit no longer opens`, async () => {
      const cases: ReturnType<typeof person>[] = [
        person({ rights: ["run_pipelines"], pipelines: [VISITS, CALLS] }),
        person({ casesDenied: [CASE_ID], pipelines: [VISITS, CALLS] }),
      ];
      for (const me of cases) {
        const w = await make(tree, me);
        const res = await w.get(LIST);
        expect(res.status).toBe(tree === "default" ? 403 : 404);
        expect(textOf(res.text)).toContain(tree === "default" ? LIST_REFUSED : NOT_FOUND);
        expect(listOf(res.text)).toBeNull();
        for (const word of ["Visits", "Calls", "Missing right", "edit_pipelines"]) expect(placeOf(tree, res.text)).not.toContain(word);
      }
      // A case that is not the person's is never asked about, and says nothing of whether it exists.
      const w = await make(tree, person({ pipelines: [VISITS] }));
      const theirs = await w.get(`${PATH}?case=case-of-someone-else`);
      expect(listOf(theirs.text)).toBeNull();
      expect(theirs.text).not.toContain("Visits");
      expect(paths(w).filter((p) => p.includes("case-of-someone-else"))).toEqual([]);
      if (tree === "govuk") expect(theirs.status).toBe(404);
      // And a Conduit whose list did not scope to the dataset: the page draws this dataset's rows and no other.
      const wide = await make(tree, person({ pipelines: [VISITS, OTHER_DATASET, UNPLACED], registryScope: "none" }));
      const list = await wide.get(LIST);
      expect(listOf(list.text)?.rows.map((r) => r.name)).toEqual(["Visits"]);
      expect(list.text).not.toContain("HIDDEN-");
    });

    it(`PP10: ${tree}: a read that fails, or answers what is not a pipeline, is said and never drawn as an empty list or an empty pipeline`, async () => {
      const w = await make(tree, person({ pipelines: [VISITS] }));
      w.conduit.failing.add("/ingest/recipe-registry");
      for (const url of [LIST, one("r-visits")]) {
        const res = await w.get(url);
        expect(res.status).toBe(502);
        expect(textOf(res.text)).toContain(url === LIST ? LIST_UNREADABLE : ONE_UNREADABLE);
        expect(listOf(res.text)).toBeNull();
        expect(res.text).not.toContain(EMPTY);
      }
      w.conduit.failing.clear();
      w.conduit.failing.add("/ingest/recipes/r-visits");
      const failed = await w.get(one("r-visits"));
      expect(failed.status).toBe(502);
      expect(textOf(failed.text)).toContain(ONE_UNREADABLE);
      expect(stepsOf(failed.text)).toEqual([]);
      expect(failed.text).not.toContain(NO_STEPS);

      const broken: Record<string, unknown>[] = [
        { nodes: "not a list", edges: [] },
        { nodes: [{ id: "s", kind: "source" }], edges: [] },
        { nodes: [node("s", "source", "Gate log")], edges: [{ source: "s" }] },
        { nodes: [node("s", "source", "Gate log"), node("s", "map", "Twice")], edges: [] },
      ];
      for (const graph of broken) {
        const bad = await make(tree, person({ pipelines: [recipe({ pipeline: graph })] }));
        const res = await bad.get(one("r-visits"));
        expect([JSON.stringify(graph), res.status]).toEqual([JSON.stringify(graph), 502]);
        expect(textOf(res.text)).toContain(ONE_UNREADABLE);
        expect(stepsOf(res.text)).toEqual([]);
      }
    });

    it(`PP11: ${tree}: a dataset no pipeline loads and a pipeline with no steps are each said in words`, async () => {
      const w = await make(tree, person({ pipelines: [] }));
      const empty = await w.get(LIST);
      expect(empty.status).toBe(200);
      expect(textOf(placeOf(tree, empty.text))).toContain(EMPTY);
      expect(listOf(empty.text)).toBeNull();
      const bare = await make(tree, person({ pipelines: [recipe({ pipeline: { nodes: [], edges: [] } })] }));
      const res = await bare.get(one("r-visits"));
      expect(res.status).toBe(200);
      expect(textOf(placeOf(tree, res.text))).toContain(NO_STEPS);
      expect(placeOf(tree, res.text)).not.toContain("<svg");
    });

    it(`PP12: ${tree}: an identifier that is not a plain name is never sent on to the Conduit`, async () => {
      const w = await make(tree, person({ pipelines: [VISITS] }));
      // The control: a plain name is sent on, once.
      expect((await w.get(one("r-visits"))).status).toBe(200);
      expect(recipeReads(w)).toHaveLength(1);
      const absent = await w.get(one("r-nothing-here"));
      w.conduit.calls.length = 0;
      for (const asked of ["r-visits%2Fruns", "..", ".", "r-visits%3Fx%3D1", `${"a".repeat(201)}`, "r-visits&pipeline=r-visits"]) {
        const res = await w.get(`${LIST}&pipeline=${asked}`);
        expect([asked, res.status]).toEqual([asked, 404]);
        expect(textOf(placeOf(tree, res.text))).toBe(textOf(placeOf(tree, absent.text)));
      }
      expect(recipeReads(w)).toEqual([]);
      expect(w.conduit.calls.map((c) => c.url).filter((u) => /%2F|%3F|\.\./i.test(u))).toEqual([]);
      w.conduit.calls.length = 0;
      const slashed = await w.get(`${PATH}?case=${CASE_ID}%2Falert-queue`);
      expect(slashed.text).not.toContain("Visits");
      expect(paths(w).filter((p) => p.includes("alert-queue"))).toEqual([]);
    });

    it(`PP13: ${tree}: the tree serves the page behind sign-in, answers GET alone, and gives a way to it`, async () => {
      const w = await make(tree, person({ pipelines: [VISITS] }));
      const out = await request(w.app).get(LIST);
      expect([out.status, out.headers["location"]]).toEqual([302, "/session/sign-in"]);
      w.conduit.calls.length = 0;
      // On the GOV.UK tree a POST is the definition's save (slice IS4d, Scenario PD's PD28); one naming no pipeline is refused
      // as a path nothing serves, and sends nothing.
      const posted = await w.post(LIST, { case: CASE_ID });
      expect(posted.status).toBe(404);
      expect(w.conduit.calls.filter((c) => c.method !== "GET")).toEqual([]);
      if (tree === "default") {
        const res = await w.get(one("r-visits"));
        const nav = /<nav aria-label="Ingest Studio places">([\s\S]*?)<\/nav>/.exec(res.text)?.[1] ?? "";
        const tab = [...nav.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)].find((m) => m[2] === "3 Pipelines");
        expect(tab?.[1]).toContain(`href="${LIST}"`);
        expect(tab?.[1]).toContain('aria-current="page"');
        // With no case open the frame says to open one, and nothing is asked about a pipeline.
        const none = await w.get(`${PATH}?pipeline=r-visits`);
        expect(textOf(none.text)).toContain("Open a case to use the Ingest Studio");
        expect(none.text).not.toContain("Gate log");
      } else {
        // The GOV.UK tree has no Studio frame: with no case asked, its page lists the reader's cases, each a link.
        const res = await w.get(PATH);
        expect(res.status).toBe(200);
        expect(placeOf(tree, res.text)).toContain(`<a href="${LIST}">Wing review</a>`);
        expect(res.text).not.toContain('aria-label="Ingest Studio places"');
        expect(ROUTES.match(/^ {2}- \/studio\/pipelines$/gm)).toHaveLength(1);
        // A pipeline asked for with no case is a path nothing serves.
        expect((await w.get(`${PATH}?pipeline=r-visits`)).status).toBe(404);
        const loadsNothing = await make(tree, person({ cases: [caseRow({ datasets: [], dataset_ids: [] })], pipelines: [VISITS] }));
        const bare = await loadsNothing.get(LIST);
        expect(textOf(bare.text)).toContain("This case loads into no dataset");
        expect(bare.text).not.toContain("Visits");
        const nobody = await make(tree, person({ cases: [], pipelines: [] }));
        expect(textOf((await nobody.get(PATH)).text)).toContain("You do not hold any case yet.");
      }
    });
  }

  it("PP14: each check is red against the real page with one thing changed", async () => {
    const w = await make("default", person({ pipelines: [VISITS] }));
    const real = placeOf("default", (await w.get(one("r-visits"))).text);
    expect(drawingProblems(real)).toEqual([]);
    expect(controlProblems(real)).toEqual([]);
    expect(writeProblems(real)).toEqual([]);
    const plant = (change: (html: string) => string): string => {
      const changed = change(real);
      expect(changed).not.toBe(real);
      return changed;
    };
    // A step that is not a link has no tab stop.
    expect(drawingProblems(plant((h) => h.replace('<a class="pipeline-step" href="#step-2">', '<a class="pipeline-step">')))).toContain(
      "step 2 is not a link to itself, so a keyboard has no stop on it",
    );
    // On the GOV.UK tree, a step that links to its own place, not its drawer (slice IS4b), has no stop that opens the drawer.
    const govukWorld = await make("govuk", person({ pipelines: [VISITS] }));
    const govuk = placeOf("govuk", (await govukWorld.get(one("r-visits"))).text);
    expect(drawingProblems(govuk, CSS, "govuk")).toEqual([]);
    const ownPlace = govuk.replace(/(<a class="pipeline-step" href=")[^"]*(">)/, "$1#step-1$2");
    expect(ownPlace).not.toBe(govuk);
    expect(drawingProblems(ownPlace, CSS, "govuk")).toContain("step 1 is not a link to its drawer, so a keyboard has no stop on it");
    // A line moved to start at another step is seen from where it starts.
    expect(drawingProblems(plant((h) => h.replace(/(<path class="pipeline-join" d="M )(\d+)/, (_, a: string, x: string) => `${a}${Number(x) + CELL * 2}`))).join()).toContain(
      "the lines drawn into it come from",
    );
    // A line left out is seen by the words.
    expect(drawingProblems(plant((h) => h.replace(/<path class="pipeline-join"[^>]*>(<\/path>)?/, ""))).join()).toContain("the lines drawn into it come from []");
    // A stylesheet whose columns are another width misses the steps.
    expect(drawingProblems(real, CSS.replace(`flex: 0 0 ${CELL_REM}rem;`, "flex: 0 0 9rem;")).join()).toContain("so the lines miss the steps");
    expect(drawingProblems(plant((h) => h.replace('aria-hidden="true"', ""))).join()).toContain("the drawing is read aloud");
    expect(controlProblems(plant((h) => h.replace('class="pipeline-step"', 'class="pipeline-step" tabindex="2"')))).toContain('tabindex="2" puts a tab stop above 0');
    expect(controlProblems(plant((h) => h.replace('class="pipeline-step"', 'class="pipeline-step" style="width: 1px"')))).toContain("an element has a style attribute");
    expect(writeProblems(plant((h) => `${h}<button type="button">Deploy</button>`))).toEqual(["the page has a button"]);
    // The case's own dataset, listed once: the row's own helpers read the real list.
    expect(caseRow().dataset_ids).toEqual([DATASET]);
  });
});
