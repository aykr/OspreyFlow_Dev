/**
 * The Studio's screening lists as a page of the GOV.UK tree (slice IS5c1; FUNCTIONS row `studio-screening-lists`, page
 * `/studio/screening-lists`; scenario SL, written first from `apps/workspace/src/ingest/sources/ScreeningLists.tsx`).
 * `tests/glass_trees/test_govuk_screening_lists_scenario.py` holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the table drawn from the deployment read instead of the subscriptions; the page's copies of React's words drifting        -> SL1
 *  - an empty list drawn as an empty table                                                                                     -> SL2
 *  - Manage, or a failure's own words, drawn from the person's rights rather than the deployment read's 200                  -> SL3
 *  - a list's name or a count in a refusal; a dataset not theirs and one that does not exist answering differently            -> SL4
 *  - the anti-forgery token, or any body, sent to the Conduit; the banner not React's sentence                                -> SL5, SL6
 *  - the Conduit's detail, or the id, said for an unknown list                                                                 -> SL7
 *  - a composite told as "not available", or a button offered after it                                                        -> SL8
 *  - a change sent without its anti-forgery token                                                                              -> SL9
 *  - a failed read drawn as "No screening list is imported"                                                                    -> SL10
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { TEMPLATES, lastImport } from "../../server/views/screeningListsWords.js";
import { ALL_RIGHTS, CASE_ID, DATASET, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { LISTS, NO_SUCH_LIST, listsWorldOf, seedLists } from "./screeningConduit.js";

/** React's own section, loaded when the test runs and named by a variable. */
interface ReactLists {
  TEMPLATES: { value: string; label: string }[];
}
const REACT_LISTS = new URL("../../../workspace/src/ingest/sources/ScreeningLists.tsx", import.meta.url).href;
let react: ReactLists;
beforeAll(async () => {
  react = (await import(/* @vite-ignore */ REACT_LISTS)) as ReactLists;
});

const PAGE = `/studio/screening-lists?case=${CASE_ID}`;
const MANAGER = [...ALL_RIGHTS, "load_screening_lists"];
const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, lists = LISTS(), subscribed: string[] = ["list-sanctions-a"]): Promise<World> {
  const w = await world(person({ rights: MANAGER, ...over }), [], { tree: "govuk" });
  seedLists(w.me, { lists, subscribed: { [DATASET]: subscribed } });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<\/main>/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const headersOf = (html: string): string[] => [...html.matchAll(/<th scope="col" class="govuk-table__header">([^<]*)<\/th>/g)].map((m) => m[1] as string);
const rowsOf = (html: string): string[][] =>
  [...html.matchAll(/<tr class="govuk-table__row"><th scope="row" class="govuk-table__header">([^<]*)<\/th>([\s\S]*?)<\/tr>/g)].map((m) => [
    textOf(m[1] as string),
    ...[...(m[2] as string).matchAll(/<td class="govuk-table__cell">([\s\S]*?)<\/td>/g)].map((c) => textOf((c[1] as string).replace(/<form[\s\S]*<\/form>/, ""))),
  ]);
const writes = (w: World) => w.conduit.calls.filter((c) => c.path.includes("/screening-subscriptions/") && (c.method === "PUT" || c.method === "DELETE"));
const post = (w: World, action: string, list: string, csrf?: string | false) => w.post("/studio/screening-lists", { case: CASE_ID, action, list }, csrf);

describe("The Studio's screening lists on the GOV.UK tree (Scenario SL)", () => {
  it("SL1: the subscriptions are a table with React's seven columns, a row a list, the subscribed one said; the page's words are React's", async () => {
    expect(TEMPLATES).toEqual(react.TEMPLATES);
    const w = await make({ rights: ALL_RIGHTS });
    const res = await w.get(PAGE);
    expect(res.status).toBe(200);
    const place = placeOf(res.text);
    expect(place).toContain('<h2 class="govuk-heading-l">Screening lists</h2>');
    expect(textOf(place)).toContain("Each list is imported once for the deployment. This dataset's rules and lookups read only the lists it subscribes to.");
    expect(headersOf(place)).toEqual(["List", "Template", "Version", "Entries", "Last import", "Refreshed", "This dataset"]);
    expect(rowsOf(place)).toEqual([
      ["Sanctions sample A", "OFAC SDN", "3", "120", lastImport({ id: "", name: "", template: "", version: 3, entries: 120, updated_at: "2026-11-20T09:30:00Z", failing: false, schedule_words: null }, null), "by hand", "Subscribed"],
      ["Watch list B", "Blank: map a list's own columns", "1", "14", "Its last import failed", "every Monday at 06:00", "Not subscribed"],
    ]);
    expect(rowsOf(place)[0]?.[4]).toMatch(/^20 Nov 2026,? 09:30$/);
    // The table is the subscriptions read's; the deployment read decides only Manage.
    const reads = w.conduit.calls.filter((c) => c.method === "GET" && c.path.includes("screening"));
    expect(reads.map((c) => c.path).sort()).toEqual([`/v1/datasets/${DATASET}/screening-subscriptions`, "/v1/studio/screening-lists"]);
    expect(place).toMatch(/value="unsubscribe">Stop reading this list<span class="govuk-visually-hidden">: Sanctions sample A<\/span><\/button>/);
    expect(place).toMatch(/value="subscribe">Subscribe this dataset<span class="govuk-visually-hidden"> to Watch list B<\/span><\/button>/);
    // The Sources page links here.
    expect(placeOf((await w.get(`/studio/sources?case=${CASE_ID}`)).text)).toContain(`<a class="govuk-link" href="/studio/screening-lists?case=${CASE_ID}">Screening lists</a>`);
  });

  it("SL2: no list imported is React's sentence, and no table", async () => {
    const w = await make({}, [], []);
    const place = placeOf((await w.get(PAGE)).text);
    expect(textOf(place)).toContain("No screening list is imported for this deployment yet.");
    expect(place).not.toContain("<table");
  });

  it("SL3: Manage and a failure's own words are drawn only when the deployment read answered 200, never from the person's rights", async () => {
    const failure = "row 3 of lists/watch_b.csv has no reference: nothing was imported";
    const author = await make({ rights: ALL_RIGHTS });
    const plain = placeOf((await author.get(PAGE)).text);
    expect(headersOf(plain)).not.toContain("Manage");
    expect(plain).not.toContain(failure);
    expect(plain).not.toContain("lists/");
    expect(rowsOf(plain)[1]?.[4]).toBe("Its last import failed");
    const manager = await make();
    const managed = placeOf((await manager.get(PAGE)).text);
    expect(headersOf(managed)).toEqual(["List", "Template", "Version", "Entries", "Last import", "Refreshed", "This dataset", "Manage"]);
    expect(rowsOf(managed)[1]?.[4]).toBe(`Failed: ${failure}`);
    // A right held but a deployment read that failed: no Manage, no failure's words, and the failure said.
    const failing = await make();
    failing.conduit.failing.add("/v1/studio/screening-lists");
    const failed = placeOf((await failing.get(PAGE)).text);
    expect(headersOf(failed)).not.toContain("Manage");
    expect(failed).not.toContain(failure);
    expect(textOf(failed)).toContain("The lists' own import details could not be read just now");
  });

  it("SL4: the subscriptions refused is one sentence, no list name and no count; a dataset not theirs and one that does not exist alike", async () => {
    const sentence = "Reading the screening lists is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
    const noRight = await make({ rights: ["edit_pipelines", "load_screening_lists"] });
    const noRole = await make({ rights: ["add_ingest_files", "load_screening_lists"] });
    const denied = await make({ datasetsDenied: [DATASET] });
    const gone = await make({ cases: [caseRow({ dataset_ids: ["ds-gone"], datasets: ["Gone"] })], datasetsDenied: ["ds-gone"] });
    const pages: [number, string][] = [];
    for (const w of [noRight, noRole, denied, gone]) {
      const res = await w.get(PAGE);
      expect([403, 404]).toContain(res.status);
      const place = placeOf(res.text);
      expect(textOf(place)).toBe(sentence);
      for (const leak of ["Sanctions sample A", "Watch list B", "120", "Manage"]) expect(place).not.toContain(leak);
      pages.push([res.status, place]);
    }
    expect(pages[3]).toEqual(pages[2]);
  });

  it("SL4: a forged subscribe or stop reading, without the right, without the role or on a dataset not theirs, is sent, refused and said in one sentence; nothing changes", async () => {
    // Catch-up, 29 November 2026 (rule 4): the writes had no access case of their own.
    const sentence = "Changing what this dataset reads is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
    const noRight = await make({ rights: ["edit_pipelines", "load_screening_lists"] });
    const noRole = await make({ rights: ["add_ingest_files", "load_screening_lists"] });
    const denied = await make({ datasetsDenied: [DATASET] });
    for (const w of [noRight, noRole, denied]) {
      for (const [action, list] of [["subscribe", "list-watch-b"], ["unsubscribe", "list-sanctions-a"]] as const) {
        const res = await post(w, action, list);
        expect([403, 404]).toContain(res.status);
        expect(bannerOf(res.text)).toBe("");
        expect(textOf(placeOf(res.text))).toBe(sentence);
      }
      expect(writes(w)).toHaveLength(2);
      expect(listsWorldOf(w.me).subscribed[DATASET]).toEqual(["list-sanctions-a"]);
    }
  });

  it("SL5: Subscribe is one PUT with no body, a 303 and React's sentence in a banner", async () => {
    const w = await make();
    const res = await post(w, "subscribe", "list-watch-b");
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(PAGE);
    expect(writes(w).map((c) => [c.method, c.path, c.body])).toEqual([["PUT", `/v1/datasets/${DATASET}/screening-subscriptions/list-watch-b`, ""]]);
    const after = await w.get(PAGE);
    expect(bannerOf(after.text)).toBe("This dataset now reads Watch list B.");
    expect(rowsOf(placeOf(after.text))[1]?.[6]).toBe("Subscribed");
    // Said once.
    expect(bannerOf((await w.get(PAGE)).text)).toBe("");
  });

  it("SL6: Stop reading is one DELETE, a 303 and React's sentence in a banner", async () => {
    const w = await make();
    const res = await post(w, "unsubscribe", "list-sanctions-a");
    expect(res.status).toBe(303);
    expect(writes(w).map((c) => [c.method, c.path, c.body])).toEqual([["DELETE", `/v1/datasets/${DATASET}/screening-subscriptions/list-sanctions-a`, ""]]);
    const after = await w.get(PAGE);
    expect(bannerOf(after.text)).toBe("This dataset no longer reads Sanctions sample A.");
    expect(rowsOf(placeOf(after.text))[0]?.[6]).toBe("Not subscribed");
  });

  it("SL7: an unknown list posted by hand is the words for a list that does not exist, and nothing else", async () => {
    const w = await make();
    const unknown = await post(w, "subscribe", "list-made-up");
    expect(unknown.status).toBe(404);
    expect(summaryOf(unknown.text)).toBe(NO_SUCH_LIST);
    expect(unknown.text).not.toContain("list-made-up");
    // An id the page cannot use is said the same, and nothing is asked.
    const odd = await post(w, "subscribe", "../list");
    expect([odd.status, summaryOf(odd.text)]).toEqual([404, NO_SUCH_LIST]);
    expect(writes(w)).toHaveLength(1);
    // Stop reading an unknown list: the route answers 200 whatever the id (it checks no list), so the page judges it by the lists
    // the answer names, and says the words for a list that does not exist, never "no longer reads list-made-up" (catch-up).
    const stopped = await post(w, "unsubscribe", "list-made-up");
    expect([stopped.status, summaryOf(stopped.text), bannerOf(stopped.text)]).toEqual([404, NO_SUCH_LIST, ""]);
    expect(stopped.text).not.toContain("list-made-up");
    expect(bannerOf((await w.get(PAGE)).text)).toBe("");
  });

  it("SL8: a composite dataset's refusal is said in its words, with no button after it", async () => {
    const w = await make({ datasetKind: "composite" });
    const res = await post(w, "subscribe", "list-watch-b");
    expect(res.status).toBe(409);
    expect(summaryOf(res.text)).toContain("which is read-only for now");
    expect(textOf(res.text)).not.toContain("is not available to you");
    const place = placeOf(res.text);
    expect(place).not.toContain("<form");
    expect(place).not.toContain("<button");
  });

  it("SL9: a change without its anti-forgery token is refused and nothing is sent", async () => {
    const w = await make();
    const res = await post(w, "subscribe", "list-watch-b", false);
    expect(res.status).toBe(403);
    expect(writes(w)).toHaveLength(0);
  });

  it("SL10: a failure of the subscriptions read is an alert, never 'No screening list is imported'; a change that failed says nothing changed", async () => {
    const w = await make();
    w.conduit.failing.add("/screening-subscriptions");
    const res = await w.get(PAGE);
    expect(res.status).toBe(502);
    expect(res.text).toContain('role="alert"');
    expect(summaryOf(res.text)).toBe("The screening lists could not be read. Try again in a few minutes.");
    expect(textOf(res.text)).not.toContain("No screening list is imported");
    // A change whose write failed: said, nothing changed, and no banner.
    const changing = await make();
    changing.conduit.failing.add("/screening-subscriptions/list-watch-b");
    const failed = await post(changing, "subscribe", "list-watch-b");
    expect(failed.status).toBe(502);
    expect(summaryOf(failed.text)).toBe("Changing what this dataset reads could not be carried out just now. Nothing was changed. Try again in a few minutes.");
    expect(bannerOf(failed.text)).toBe("");
  });
});
