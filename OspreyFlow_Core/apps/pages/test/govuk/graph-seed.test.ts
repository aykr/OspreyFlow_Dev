/**
 * *Add to the case's graph* on a GOV.UK search hit (slice GG2f1b; ADR-152 decisions 1, 5 and 6; `spec/03` §3.2's add-by-ids; scenario
 * GW's rows GW126 to GW136 and SP18, written first). `tests/glass_trees/test_govuk_live_graph_scenario.py` and
 * `test_govuk_search_scenario.py` hold the scenario and this file in step.
 *
 * The proof is the real service started for the GOV.UK tree against GG3a's search fixture, which now also answers the case list (for the
 * reader's level) and the add-by-ids route as the real route refuses and answers it (rule 15).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - `_csrf`, the search's words or another node in the add's body; no 303 to the live page                                   -> GW126
 *  - `not_shown` said as "hidden" or "not found", or with an id                                                               -> GW128
 *  - the form offered to a Viewer; the 403 unsaid                                                                              -> GW129
 *  - a refused case told apart from an unknown path; a call after the refusal                                                 -> GW130
 *  - a second search to "check" a hand-made id                                                                                -> GW131
 *  - an expansion's choices offered past the cap; a part added                                                               -> GW132
 *  - another 409 read as the cap                                                                                              -> GW133
 *  - a node id in visible text, or anywhere but an add form's hidden field and a Choose box's value (FE5)                          -> GW134
 *  - a fixture that accepts a Viewer's add, or refuses an unknown key the model drops                                         -> GW135
 *  - each check shown red against the real page                                                                               -> GW136
 */
import { FRAME_READS } from "../support/frameRead.js";
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { searchConduit } from "./searchConduit.js";
import type { Hit, Reader, SearchCase, SearchConduit, SearchConduitOptions } from "./searchConduit.js";

const UNIT = "seed-unit";
const CASE = "c-pier";
const NOWHERE = "/nothing-is-served-here";

const hit = (id: string, name: string, clearance = 1): Hit => ({
  records: [{ id, type: "Site", properties: { name } }],
  type: "Site",
  band: "name_words",
  why: "Matched the name",
  field: "name",
  date: null,
  datasets: ["ds-pier"],
  clearance,
  terms: ["pier"],
});
const HITS = [hit("n-pier-office", "Pier office"), hit("n-pier-store", "Pier store"), hit("n-pier-hidden", "Pier yard", 2)];
const caseOf = (id: string, owning_unit = UNIT): SearchCase => ({ id, owning_unit, datasets: [{ id: "ds-pier", name: "Pier ledger" }], hits: HITS });
const CASES = [caseOf(CASE), caseOf("c-viewer"), caseOf("c-away", "other-unit"), caseOf("c-unshared")];
const LEVELS: Reader["levels"] = { [CASE]: "editor", "c-viewer": "viewer", "c-away": "author" };

interface World {
  app: Express;
  conduit: SearchConduit;
  options: SearchConduitOptions;
  cookie: string;
  csrf: string;
}
const conduits: SearchConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});
async function world(given: Partial<SearchConduitOptions> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...more } = given;
  const options: SearchConduitOptions = { readers: [{ token, unit: UNIT, rights: rights ?? ["investigate"], levels: LEVELS, clearance: 1 }], cases: CASES, added: [], ...more };
  const conduit = await searchConduit(options);
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, options, cookie, csrf: csrfFromPage(home.text) };
}
const searchPath = (caseId: string): string => `/cases/search?case=${caseId}&q=pier`;
const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
/** A post from a hit's form: to the search's own address, with the token and the hit's node. */
const postAdd = (w: World, caseId: string, fields: Record<string, string>) => request(w.app).post(searchPath(caseId)).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, ...fields });
const calls = (c: SearchConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}${call.body === "" ? "" : ` ${call.body}`}`);
const ADD = (caseId: string): string => `POST /v1/investigations/${caseId}/working-set/add-by-ids`;

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const textOf = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
/** Each add form on the page: its action, and the node it names. */
const addFormsOf = (html: string): { action: string; node: string; button: string }[] =>
  [...mainOf(html).matchAll(/<form method="post" action="([^"]*)" class="search-add">([\s\S]*?)<\/form>/g)].map((m) => ({
    action: (m[1] as string).replace(/&amp;/g, "&"),
    node: /name="node" value="([^"]*)"/.exec(m[2] as string)?.[1] ?? "",
    button: /aria-label="([^"]*)"/.exec(m[2] as string)?.[1]?.replace(/&#39;/g, "'") ?? "",
  }));

/** The add's call: exactly the one body (GW126). */
function addProblems(sent: string[], caseId: string, node: string): string[] {
  const adds = sent.filter((c) => c.startsWith(ADD(caseId)));
  const want = `${ADD(caseId)} ${JSON.stringify({ node_ids: [node], link_ids: [] })}`;
  return adds.length === 1 && adds[0] === want ? [] : [`the add calls are ${JSON.stringify(adds)}, not [${want}]`];
}

describe("Add to the case's graph on a search hit (scenario GW and SP)", () => {
  it("GW126: an Editor adds the hit with scripts off: one add-by-ids of exactly that node, then 303 back to the same search, which says so and links to the live page", async () => {
    const w = await world();
    const page = await getAs(w, searchPath(CASE));
    expect(page.status).toBe(200);
    // The case list is read once, after the search, for the reader's level.
    expect(calls(w.conduit).map((c) => c.split(" ").slice(0, 2).join(" "))).toEqual([`POST /v1/investigations/${CASE}/search`, "GET /v1/investigations", ...FRAME_READS]);
    const forms = addFormsOf(page.text);
    expect(forms.map((f) => [f.node, f.button])).toEqual([
      ["n-pier-office", "Add Pier office to the case's graph"],
      ["n-pier-store", "Add Pier store to the case's graph"],
    ]);
    expect(forms[0]?.action).toBe(`/cases/search?case=${CASE}&q=pier`);
    w.conduit.calls.splice(0);
    const res = await request(w.app).post(forms[0]?.action as string).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, node: "n-pier-office" });
    expect(res.status).toBe(303);
    // REQ-069 (0.7.5): back to the same search, its words kept, never the live page, which has no way back to the results.
    expect(res.headers["location"]).toBe(`/cases/search?case=${CASE}&q=pier`);
    expect(addProblems(calls(w.conduit), CASE, "n-pier-office")).toEqual([]);
    expect(calls(w.conduit)).toHaveLength(1);
    expect(w.options.added).toEqual(["n-pier-office"]);
    // REQ-028: the search says what was added, by its name, and links to the live page.
    const back = await getAs(w, res.headers["location"] as string);
    expect(textOf(mainOf(back.text))).toContain("Pier office has been added to the case's graph.");
    expect([...mainOf(back.text).matchAll(/<a href="([^"]*)">Open the case(?:'|&#39;)s graph<\/a>/g)].map((m) => m[1])).toEqual([`/cases/graph?case=${CASE}`]);
  });

  it("GW127: the add's answer is not applied by the page: the server answers 303 and draws nothing of the delta", async () => {
    const w = await world();
    const res = await postAdd(w, CASE, { node: "n-pier-store" });
    expect(res.status).toBe(303);
    expect(res.text).not.toMatch(/n-pier-store|delta/);
  });

  it("GW128: not_shown above 0 is said once on the search page, with no id, reason or other count", async () => {
    const w = await world();
    const res = await postAdd(w, CASE, { node: "n-pier-hidden" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`/cases/search?case=${CASE}&q=pier`);
    const back = await getAs(w, res.headers["location"] as string);
    const said = textOf(mainOf(back.text));
    // The hit is above the reader's clearance, so this search's answer does not name it: "This result", never its id.
    expect(said).toContain("This result could not be added to the case's graph. Nothing has changed, and there is nothing you need to do.");
    expect(said).not.toMatch(/hidden|not found|n-pier-hidden|1 item|not shown/i);
    // Once: the next view of the page does not say it again.
    expect(textOf(mainOf((await getAs(w, searchPath(CASE))).text))).not.toContain("could not be added");
  });

  it("GW129: a Viewer has no form on any hit; a hand-made post gets the route's 403, said in words", async () => {
    const w = await world();
    const page = await getAs(w, searchPath("c-viewer"));
    expect(page.status).toBe(200);
    expect(addFormsOf(page.text)).toEqual([]);
    expect(mainOf(page.text)).not.toMatch(/method="post"/);
    const res = await postAdd(w, "c-viewer", { node: "n-pier-office" });
    expect(res.status).toBe(403);
    expect(textOf(mainOf(res.text))).toContain("You need the Editor level on this case to change its graph.");
    expect(w.options.added).toEqual([]);
    // No right to investigate: the same words, and nothing added.
    const unrighted = await world({ rights: [] });
    const r2 = await postAdd(unrighted, CASE, { node: "n-pier-office" });
    expect(r2.status).toBe(403);
    expect(unrighted.options.added).toEqual([]);
  });

  it("GW130: another unit's case, no level, no such case: the 404 page of a path nothing serves, and no call after the refusal", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    for (const caseId of ["c-away", "c-unshared", "c-no-such-case"]) {
      w.conduit.calls.splice(0);
      const res = await postAdd(w, caseId, { node: "n-pier-office" });
      expect(res.status, caseId).toBe(404);
      expect(withoutNonce(res.text)).toBe(withoutNonce(unknown.text));
      expect(calls(w.conduit), caseId).toHaveLength(1);
    }
    // A post the page does not take: nothing is asked.
    for (const fields of [{}, { node: "" }, { node: ".." }, { node: "a", other: "b" }]) {
      w.conduit.calls.splice(0);
      const res = await postAdd(w, CASE, fields as Record<string, string>);
      expect(res.status, JSON.stringify(fields)).toBe(404);
      expect(calls(w.conduit)).toEqual([]);
    }
    w.conduit.calls.splice(0);
    const noToken = await request(w.app).post(searchPath(CASE)).set("Cookie", w.cookie).type("form").send({ node: "n-pier-office" });
    expect(noToken.status).toBe(403);
    expect(calls(w.conduit)).toEqual([]);
  });

  it("GW131: a hand-made id is sent as given and its not_shown said; no second search", async () => {
    const w = await world();
    const res = await postAdd(w, CASE, { node: "n-made-up" });
    expect(res.status).toBe(303);
    expect(calls(w.conduit).filter((c) => c.includes("/search"))).toEqual([]);
    expect(addProblems(calls(w.conduit), CASE, "n-made-up")).toEqual([]);
  });

  it("GW132: the cap is a page in spec/02's words, with Save a smaller view and Cancel, and nothing added", async () => {
    const w = await world({ add_answer: { status: 409, body: { error: "limit_exceeded", cap_kind: "nodes", cap: 50000, would_be: 50001, options: ["save_as_view", "filter", "promote_to_batch"] } } });
    const res = await postAdd(w, CASE, { node: "n-pier-office" });
    expect(res.status).toBe(409);
    const main = mainOf(res.text);
    expect(textOf(main)).toContain("Too many for the canvas: 50,001 nodes against a limit of 50,000.");
    expect(textOf(main)).toContain("Nothing has been added.");
    const links = [...main.matchAll(/<a href="([^"]*)">([^<]*)<\/a>/g)].map((m) => [m[2], (m[1] as string).replace(/&amp;/g, "&")]);
    expect(links).toEqual([
      ["Save a smaller view…", `/cases?case=${CASE}#saved-views`],
      ["Cancel", `/cases/search?case=${CASE}&q=pier`],
    ]);
    expect(textOf(main)).not.toMatch(/Expand by one relationship|Run as a batch job/);
  });

  it("GW133: a 409 that is not the cap's is said as a failure to try again", async () => {
    const w = await world({ add_answer: { status: 409, body: { error: "conflict", detail: "busy" } } });
    const res = await postAdd(w, CASE, { node: "n-pier-office" });
    expect(textOf(mainOf(res.text))).toContain("It could not be added just now. Try again.");
    expect(textOf(mainOf(res.text))).not.toContain("Too many for the canvas");
  });

  it("GW134: no node id is in the page's text but the add forms' hidden fields and the Choose boxes' values", async () => {
    const w = await world();
    const page = await getAs(w, searchPath(CASE));
    // FE5 (R97): a result's Choose box holds its item's id as its value, which leaves the page only as the graph's address.
    const visible = mainOf(page.text)
      .replace(/<input type="hidden"[^>]*>/g, "")
      .replace(/<input\b[^>]*\sname="choose"[^>]*>/g, (tag) => (/\stype="checkbox"/.test(tag) ? tag.replace(/\svalue="[^"]*"/, "") : tag));
    for (const id of ["n-pier-office", "n-pier-store", "n-pier-hidden"]) expect(visible, id).not.toContain(id);
  });

  it("GW135: the fixture refuses as the route does, and drops an unknown key as the model does", async () => {
    const w = await world();
    const token = w.options.readers[0]?.token as string;
    const ask = async (caseId: string, body: unknown, as = token): Promise<number> =>
      (await fetch(`${w.conduit.url}/v1/investigations/${caseId}/working-set/add-by-ids`, { method: "POST", headers: { Authorization: `Bearer ${as}`, "Content-Type": "application/json" }, body: JSON.stringify(body) })).status;
    expect(await ask(CASE, { node_ids: ["n-pier-office"], link_ids: [], extra: 1 })).toBe(200);
    expect(await ask(CASE, { node_ids: "n-pier-office" })).toBe(422);
    expect(await ask("c-viewer", { node_ids: ["n-pier-office"] })).toBe(403);
    expect(await ask("c-away", { node_ids: ["n-pier-office"] })).toBe(404);
    expect((await fetch(`${w.conduit.url}/v1/investigations/${CASE}/working-set/add-by-ids`, { method: "POST" })).status).toBe(401);
    const unrighted = await world({ rights: [] });
    expect((await fetch(`${unrighted.conduit.url}/v1/investigations/${CASE}/working-set/add-by-ids`, { method: "POST", headers: { Authorization: `Bearer ${unrighted.options.readers[0]?.token as string}`, "Content-Type": "application/json" }, body: "{}" })).status).toBe(403);
  });

  it("GW136: each check is red against the real page or call with one thing changed", async () => {
    const w = await world();
    const real = [`${ADD(CASE)} ${JSON.stringify({ node_ids: ["n-pier-office"], link_ids: [] })}`];
    expect(addProblems(real, CASE, "n-pier-office")).toEqual([]);
    expect(addProblems([`${ADD(CASE)} ${JSON.stringify({ node_ids: ["n-pier-office"], link_ids: [], _csrf: "t" })}`], CASE, "n-pier-office")).not.toEqual([]);
    expect(addProblems([...real, ...real], CASE, "n-pier-office")).not.toEqual([]);
    const page = (await getAs(w, searchPath(CASE))).text;
    expect(addFormsOf(page)).toHaveLength(2);
    expect(addFormsOf(page.replace(/<form method="post"[^>]*class="search-add">[\s\S]*?<\/form>/, ""))).toHaveLength(1);
    const viewer = (await getAs(w, searchPath("c-viewer"))).text;
    expect(addFormsOf(viewer)).toEqual([]);
    expect(addFormsOf(viewer.replace("</tbody>", '<form method="post" action="/cases/search?case=c-viewer" class="search-add"><input type="hidden" name="node" value="n-pier-office"><button aria-label="Add Pier office to the case\'s graph">Add</button></form></tbody>'))).not.toEqual([]);
  });
});
