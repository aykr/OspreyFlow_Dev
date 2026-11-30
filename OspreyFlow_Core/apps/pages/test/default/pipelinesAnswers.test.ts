/**
 * The Pipelines page, round 3 of slice IS4a: what it does with an answer it must not draw, and with a graph that is untidy
 * (scenario PP, rows PP3, PP8 and PP10 of `spec/08_ACCEPTANCE_SCENARIOS.md`; `pipelines.test.ts` holds each row's first cases).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an answer for another pipeline, or one that names none, drawn under the address asked for                      -> AN1
 *  - an answer that is not a pipeline at all drawn, or answered as a fault of the page's own                        -> AN2
 *  - a graph with one item that is not a step or a join drawn in part, the item left out                            -> AN3
 *  - a list that is not a list of pipelines drawn as an empty list or in part, or a pipeline asked for from it      -> AN4
 *  - a read with no answer, or the Conduit saying the session has ended, said as a refusal or as nothing there      -> AN5
 *  - a pipeline asked for with a dataset that is not the person's, or in a case with none, drawn or answered 200    -> AN6
 *  - the GOV.UK page's own read of the cases: unreadable said as "no case", a refusal or an ended session lost      -> AN7
 *  - the GOV.UK page with no Conduit to ask, or no access to ask it with, failing without its own words            -> AN8
 *  - a join drawn twice or from a step to itself, a step with a blank name, a kind that is a word of the language   -> AN9
 *
 * The real Conduit should send none of the answers AN1 to AN5 plant, so the fake sends each only where a case asks
 * (`planted`, `test/support/fakeConduit.ts`). Each case that plants an answer first shows the page drawing the sound one.
 */
import { afterEach, describe, expect, it } from "vitest";

import { PAGES } from "../../server/pageList.js";
import { build } from "../support/build.js";
import { request, signIn } from "../support/http.js";
import { CASE_ID, DATASET, bearer, caseRow, person, providerFor, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";

const TREES = ["default", "govuk"] as const;
type Tree = (typeof TREES)[number];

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
const ONE = `${LIST}&pipeline=r-visits`;
const REGISTRY = `/v1/investigations/${CASE_ID}/ingest/recipe-registry`;
const OWN = `/v1/investigations/${CASE_ID}/ingest/recipes/r-visits`;
const CASES = "/v1/investigations";

const LIST_UNREADABLE = "The pipelines of this dataset could not be read just now. Try again in a few minutes.";
const ONE_UNREADABLE = "This pipeline could not be read just now. Try again in a few minutes.";
const ONE_REFUSED = "This pipeline is not available to you: it needs rights you do not hold, or it is not one of this dataset's pipelines.";
const ENDED = "Your session has ended, or your access could not be checked. Sign in again.";
const NOT_FOUND = "That page could not be found.";
const EMPTY = "No pipeline loads this dataset yet.";
const NO_STEPS = "This pipeline has no steps yet.";
const CASES_UNREADABLE = "The list of your cases could not be read. Try again in a few minutes.";
const NO_CASES = "You do not hold any case yet.";
const NOT_AVAILABLE = "The pipelines cannot reach the service just now. Nothing has changed. Try again in a few minutes.";

const node = (id: string, kind: string, label: string) => ({ id, kind, label, config: {} });
const edge = (source: string, target: string) => ({ source, target });
const STEPS = [node("s", "source", "Gate log"), node("m", "map", "Map the visits")];
const JOINS = [edge("s", "m")];

function recipe(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    recipe_id: "r-visits",
    version: 3,
    status: "published",
    label: "Visits",
    dataset_id: DATASET,
    owning_unit: "unit-1",
    pipeline: { nodes: STEPS, edges: JOINS },
    ...over,
  };
}

const VISITS = recipe();

/** Each drawn step's kind, name and the words of what feeds it, in the page's own order. */
function stepsOf(html: string): { kind: string; name: string; fed: string }[] {
  return [...html.matchAll(/<li class="pipeline-step-item"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => {
    const inner = m[1] as string;
    const part = (pattern: RegExp): string => textOf(pattern.exec(inner)?.[1] ?? "");
    return {
      kind: part(/<span class="label pipeline-step__kind">([\s\S]*?)<\/span>/),
      name: part(/<span class="pipeline-step__name">([\s\S]*?)<\/span>/),
      fed: part(/<p class="caption pipeline-step__fed">([\s\S]*?)<\/p>/),
    };
  });
}

const linesOf = (html: string): number => [...html.matchAll(/<path class="pipeline-join" /g)].length;
const paths = (w: World): string[] => w.conduit.calls.map((c) => c.path);

/** The page says it could not read the pipeline, and draws nothing of one. */
async function expectUnreadable(w: World, label: string): Promise<void> {
  const res = await w.get(ONE);
  expect([label, res.status]).toEqual([label, 502]);
  expect([label, textOf(res.text).includes(ONE_UNREADABLE)]).toEqual([label, true]);
  expect([label, stepsOf(res.text), linesOf(res.text)]).toEqual([label, [], 0]);
  expect([label, res.text.includes(NO_STEPS)]).toEqual([label, false]);
  expect([label, res.text.includes("Gate log")]).toEqual([label, false]);
}

describe("an answer the page must not draw", () => {
  for (const tree of TREES) {
    it(`AN1: ${tree}: an answer for another pipeline, or for none, is said as unreadable and never drawn under the address asked for`, async () => {
      const w = await make(tree, person({ pipelines: [VISITS] }));
      // The control: the same planted answer with the right identifier is drawn, so each refusal below is for the identifier alone.
      w.conduit.planted.set(OWN, { status: 200, body: VISITS });
      const sound = await w.get(ONE);
      expect(sound.status).toBe(200);
      expect(stepsOf(sound.text).map((s) => s.name)).toEqual(["Gate log", "Map the visits"]);
      const { recipe_id: _named, ...nameless } = VISITS;
      for (const body of [recipe({ recipe_id: "r-calls", label: "ANOTHER-PIPELINE" }), nameless]) {
        w.conduit.planted.set(OWN, { status: 200, body });
        w.conduit.calls.length = 0;
        await expectUnreadable(w, String(body["recipe_id"]));
        expect(paths(w)).toContain(OWN);
        expect((await w.get(ONE)).text).not.toContain("ANOTHER-PIPELINE");
      }
    });

    it(`AN2: ${tree}: an answer that is not a pipeline at all is said as unreadable`, async () => {
      const w = await make(tree, person({ pipelines: [VISITS] }));
      expect((await w.get(ONE)).status).toBe(200);
      for (const body of [null, [], [VISITS], "a pipeline", 7]) {
        w.conduit.planted.set(OWN, { status: 200, body });
        await expectUnreadable(w, JSON.stringify(body));
      }
    });

    it(`AN3: ${tree}: a graph with one item that is not a step or a join is never drawn in part`, async () => {
      const sound = { nodes: STEPS, edges: JOINS };
      const w = await make(tree, person({ pipelines: [VISITS] }));
      w.conduit.planted.set(OWN, { status: 200, body: recipe({ pipeline: sound }) });
      expect(stepsOf((await w.get(ONE)).text)).toHaveLength(2);
      const bad: Record<string, unknown> = {
        "a step that is nothing": { ...sound, nodes: [...STEPS, null] },
        "a step with a number for its id": { ...sound, nodes: [...STEPS, { id: 7, kind: "load", label: "Load" }] },
        "a step with a number for its kind": { ...sound, nodes: [...STEPS, { id: "l", kind: 7, label: "Load" }] },
        "a step with an empty kind": { ...sound, nodes: [...STEPS, node("l", "", "Load")] },
        "a join that is nothing": { ...sound, edges: [...JOINS, null] },
        "a join with no source": { ...sound, edges: [...JOINS, { target: "m" }] },
      };
      for (const [label, pipeline] of Object.entries(bad)) {
        w.conduit.planted.set(OWN, { status: 200, body: recipe({ pipeline }) });
        await expectUnreadable(w, label);
      }
    });

    it(`AN4: ${tree}: a list that is not a list of pipelines is said as unreadable, never as empty or in part, and no pipeline is asked for from it`, async () => {
      const w = await make(tree, person({ pipelines: [VISITS] }));
      expect(textOf((await w.get(LIST)).text)).toContain("Visits");
      for (const body of [null, {}, { items: [VISITS] }, "pipelines", [VISITS, "not a pipeline"]]) {
        w.conduit.planted.set(REGISTRY, { status: 200, body });
        w.conduit.calls.length = 0;
        for (const url of [LIST, ONE]) {
          const label = `${JSON.stringify(body)} ${url}`;
          const res = await w.get(url);
          expect([label, res.status]).toEqual([label, 502]);
          expect([label, textOf(res.text).includes(url === LIST ? LIST_UNREADABLE : ONE_UNREADABLE)]).toEqual([label, true]);
          expect([label, res.text.includes("<table"), res.text.includes(EMPTY), res.text.includes("Visits")]).toEqual([label, false, false, false]);
        }
        expect(paths(w)).not.toContain(OWN);
      }
    });

    it(`AN5: ${tree}: a read with no answer is said as unreadable, and an answer that the session has ended says so, on the list and on one pipeline`, async () => {
      const w = await make(tree, person({ pipelines: [VISITS] }));
      expect((await w.get(ONE)).status).toBe(200);
      const reads: [string, string, string][] = [
        [REGISTRY, LIST, LIST_UNREADABLE],
        [REGISTRY, ONE, ONE_UNREADABLE],
        [OWN, ONE, ONE_UNREADABLE],
      ];
      for (const [path, url, unreadable] of reads) {
        for (const [answer, status, words] of [
          ["dropped", 502, unreadable],
          [{ status: 401, body: { detail: "Not authenticated" } }, 401, ENDED],
        ] as const) {
          w.conduit.planted.clear();
          w.conduit.planted.set(path, answer);
          const label = `${path} ${url} ${status}`;
          const res = await w.get(url);
          expect([label, res.status]).toEqual([label, status]);
          expect([label, textOf(res.text).includes(words)]).toEqual([label, true]);
          expect([label, stepsOf(res.text), res.text.includes("<table"), res.text.includes(EMPTY)]).toEqual([label, [], false, false]);
        }
      }
    });
  }

  it("AN6: default: a pipeline asked for with a dataset that is not the person's, or in a case that loads into none, has the one refusal and is never asked for", async () => {
    const w = await make("default", person({ pipelines: [VISITS] }));
    expect((await w.get(ONE)).status).toBe(200);
    const loadsNothing = await make("default", person({ cases: [caseRow({ datasets: [], dataset_ids: [] })], pipelines: [VISITS] }));
    const asked: [World, string][] = [
      [w, `${ONE}&dataset=a-dataset-of-someone-else`],
      [loadsNothing, ONE],
    ];
    for (const [where, url] of asked) {
      where.conduit.calls.length = 0;
      const res = await where.get(url);
      expect([url, res.status]).toEqual([url, 404]);
      expect(textOf(res.text)).toContain(ONE_REFUSED);
      expect(stepsOf(res.text)).toEqual([]);
      expect(paths(where)).not.toContain(OWN);
    }
  });

  it("AN6: govuk: a pipeline asked for in a case that loads into no dataset is a path nothing serves", async () => {
    const w = await make("govuk", person({ cases: [caseRow({ datasets: [], dataset_ids: [] })], pipelines: [VISITS] }));
    // Signing in loads `/`, which on this tree is Home and makes its own reads: only the request's are counted.
    w.conduit.calls.length = 0;
    const res = await w.get(ONE);
    expect(res.status).toBe(404);
    expect(textOf(res.text)).toContain(NOT_FOUND);
    expect(paths(w)).toEqual([CASES]);
  });

  it("AN7: govuk: a list of cases that cannot be read is never said as no case, a refusal is a path nothing serves, and an ended session says so", async () => {
    const w = await make("govuk", person({ pipelines: [VISITS] }));
    expect((await w.get(PATH)).status).toBe(200);
    const answers: [string, { status: number; body: unknown } | "dropped", number, string][] = [
      ["not a list", { status: 200, body: {} }, 502, CASES_UNREADABLE],
      ["a row that is no case", { status: 200, body: [{ id: 7, name: "Wing review" }] }, 502, CASES_UNREADABLE],
      ["datasets that are not words", { status: 200, body: [{ ...caseRow(), dataset_ids: [7] }] }, 502, CASES_UNREADABLE],
      ["failing", { status: 500, body: {} }, 502, CASES_UNREADABLE],
      ["no answer", "dropped", 502, CASES_UNREADABLE],
      ["ended", { status: 401, body: {} }, 401, ENDED],
      ["refused", { status: 403, body: { detail: "Missing right: SENTINEL-RIGHT" } }, 404, NOT_FOUND],
    ];
    for (const [label, answer, status, words] of answers) {
      w.conduit.planted.set(CASES, answer);
      for (const url of [PATH, LIST, ONE]) {
        w.conduit.calls.length = 0;
        const res = await w.get(url);
        expect([label, url, res.status]).toEqual([label, url, status]);
        expect([label, url, textOf(res.text).includes(words)]).toEqual([label, url, true]);
        expect([label, url, res.text.includes(NO_CASES), res.text.includes("Visits"), res.text.includes("SENTINEL")]).toEqual([label, url, false, false, false]);
        // Without the cases nothing of a pipeline is asked.
        expect([label, url, paths(w)]).toEqual([label, url, [CASES]]);
      }
    }
  });

  it("AN8: govuk: with no Conduit to ask, or no access to ask it with, the page says in its own words that it cannot reach the service", async () => {
    // The app will not start with an address that is none, so the second case spoils it after: the page reads its settings on each
    // request, and preparing the person's calls is what then fails.
    const spoilt = { conduitUrl: "http://conduit.test", bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 5 };
    for (const [forward, status] of [[undefined, 503], [spoilt, 502]] as const) {
      const built = build({
        pages: PAGES,
        tree: "govuk",
        identityProvider: providerFor(bearer()),
        ...(forward === undefined ? {} : { forward }),
        log: () => undefined,
      });
      const signed = await signIn(built.app);
      if (forward !== undefined) forward.conduitUrl = "not an address";
      const res = await request(built.app).get(LIST).set("Cookie", signed.cookie);
      expect(res.status).toBe(status);
      expect(textOf(res.text)).toContain(NOT_AVAILABLE);
    }
  });
});

describe("a graph that is untidy", () => {
  for (const tree of TREES) {
    it(`AN9: ${tree}: a join the graph names twice is one line said once, a join from a step to itself is not drawn, a blank name is said as unnamed and any kind is written as it came`, async () => {
      const graph = {
        nodes: [node("s", "source", "Gate log"), node("m", "map", "   "), node("l", "constructor", "Odd kind")],
        edges: [edge("s", "m"), edge("s", "m"), edge("m", "l"), edge("l", "l")],
      };
      const w = await make(tree, person({ pipelines: [recipe({ pipeline: graph })] }));
      const res = await w.get(ONE);
      expect(res.status).toBe(200);
      expect(stepsOf(res.text)).toEqual([
        { kind: "Source", name: "Gate log", fed: "Nothing feeds this step." },
        { kind: "Map", name: "Unnamed step", fed: "Fed by: step 1, Gate log." },
        { kind: "constructor", name: "Odd kind", fed: "Fed by: step 2, Unnamed step." },
      ]);
      expect(linesOf(res.text)).toBe(2);
    });
  }
});
