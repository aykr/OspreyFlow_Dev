/**
 * The files loaded but not registered, offered for registration in one step (batch 1, slice 7b; the design of 16 November, §5.2:
 * "files that are loaded but not registered are offered for registration in one step, so a seeded or migrated dataset never shows
 * '0 sources'"; gaps row 14a). Each file still carries its own governance (the scout's conflict k; the specification's rule "Sources
 * carry governance"): its marking, handling code, originator, owning unit and legal basis are asked for each file in the one form,
 * and each file is one `POST /v1/datasets/{d}/sources` of exactly `RegisterSourceInput`, judged by the Conduit as one registration is.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the list not offering the folder's unregistered files, or offering a registered one                                -> SN47
 *  - a file's governance not asked for that file alone, or the form needing a script, or an every-page rule broken      -> SN48, SN54
 *  - a body that is not exactly the file's own answers, or a file not ticked sent                                        -> SN49
 *  - one file's missing answer sending any file, or said without the field's own message                                -> SN50
 *  - one file refused hiding another's registration, or the refused file's answers lost, or its words not the Conduit's  -> SN51
 *  - the files read when the person's rights say no, or a refusal drawing anything of the folder                       -> SN52
 *  - a read that failed drawn as "no files"                                                                              -> SN53
 *  - a registration without its anti-forgery token sent                                                                  -> SN55
 *  - a marking above the registrant's clearance said as anything but the Conduit's own problem                           -> SN56
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { ALL_RIGHTS, CASE_ID, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { worldPage } from "../support/worldPage.js";
import { announced, checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";
import { FILES_CONNECTION, seedRegister } from "./sourceRegisterConduit.js";
import type { RegisterWorld } from "./sourceRegisterConduit.js";
import { SOURCES } from "./studioSourcesConduit.js";

const FILES = [
  { name: "calls_2026.csv", source_location: "ingest/calls_2026.csv" },
  { name: "subscribers.csv", source_location: "ingest/subscribers.csv" },
  { name: "visits.csv", source_location: "ingest/visits.csv" },
];
const LIST = `/studio/sources?dataset=${DATASET}`;
const MANY = `/studio/sources?dataset=${DATASET}&register=files`;
const BUTTON = "Register the files";

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, reg: Partial<RegisterWorld> = {}): Promise<World> {
  // Only the subscribers' file is registered: calls_2026.csv and visits.csv are loaded but not registered.
  // ADR-140 Amendment 28 (the conductor's ruling Q2): the registrant may receive HC-1 and HC-2, the codes the answers register with.
  const w = await world(person({ rights: [...ALL_RIGHTS], sources: SOURCES().slice(1), clearance: "SECRET", receivableCodes: ["HC-1", "HC-2"], ...over }), [], { tree: "govuk" });
  seedRegister(w.me, { connections: [FILES_CONNECTION], files: { [DATASET]: FILES }, ...reg });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<\/main>/.exec(html)?.[1] ?? html;
const posts = (w: World) => w.conduit.calls.filter((c) => c.method === "POST" && c.path === `/v1/datasets/${DATASET}/sources`);
const fileReads = (w: World) => w.conduit.calls.filter((c) => c.path === `/v1/datasets/${DATASET}/source-files`);
const summaryOf = (html: string): string[] =>
  Array.from(new JSDOM(html).window.document.querySelectorAll(".govuk-error-summary__list a")).map((a) => `${a.getAttribute("href")} ${textOf(a.innerHTML)}`);

/** Both files' answers as the form posts them: file 1 is calls_2026.csv, file 2 visits.csv. */
function answers(over: Record<string, string> = {}): Record<string, string> {
  return {
    dataset: DATASET,
    action: "register-files",
    "location-1": "ingest/calls_2026.csv",
    "take-1": "yes",
    "name-1": "Call records 2026",
    "classification-1": "OFFICIAL",
    "handling_code-1": "HC-1",
    "originator-1": "Harbour team",
    "owning_unit-1": "unit-1",
    "legal_basis-1": "Synthetic test basis",
    "location-2": "ingest/visits.csv",
    "take-2": "yes",
    "name-2": "Visits",
    "classification-2": "OFFICIAL-SENSITIVE",
    "handling_code-2": "HC-2",
    "originator-2": "Gate team",
    "owning_unit-2": "unit-2",
    "legal_basis-2": "Another synthetic basis",
    ...over,
  };
}
const body = (name: string, location: string, classification: string, code: string, originator: string, unit: string, basis: string) => ({
  connection_id: "files",
  name,
  location,
  read: null,
  connector_profile: "generic-csv",
  handling: { classification, handling_code: code, originator, owning_unit: unit },
  legal_basis: basis,
  refresh: { trigger: "manual", pattern: null, mode: "snapshot", dropped_rows: "keep", watermark_column: null },
});
const CALLS_BODY = body("Call records 2026", "ingest/calls_2026.csv", "OFFICIAL", "HC-1", "Harbour team", "unit-1", "Synthetic test basis");
const VISITS_BODY = body("Visits", "ingest/visits.csv", "OFFICIAL-SENSITIVE", "HC-2", "Gate team", "unit-2", "Another synthetic basis");

describe("the files loaded but not registered, registered in one step (batch 1, slice 7b; gaps row 14a)", () => {
  it("SN47: the list names each file in the dataset's folder that no source reads, and offers to register them in one step", async () => {
    const w = await make();
    const place = placeOf((await w.get(LIST)).text);
    const doc = new JSDOM(place).window.document;
    const heading = Array.from(doc.querySelectorAll("h2")).find((h) => textOf(h.innerHTML) === "Files loaded but not registered");
    expect(heading).toBeDefined();
    const section = heading?.closest("section");
    expect(section).not.toBeNull();
    expect(Array.from(section?.querySelectorAll("li") ?? []).map((li) => textOf(li.innerHTML))).toEqual(["calls_2026.csv", "visits.csv"]);
    const link = Array.from(section?.querySelectorAll("a") ?? []).find((a) => textOf(a.innerHTML) === "Register these files");
    expect(link?.getAttribute("href")).toBe(MANY);
    // Every file registered: nothing is offered, and no empty heading is drawn.
    const all = await make({ sources: [...SOURCES().slice(1), { ...SOURCES()[1], id: "src-c", location: "ingest/calls_2026.csv" }, { ...SOURCES()[1], id: "src-v", location: "ingest/visits.csv" }] });
    expect(placeOf((await all.get(LIST)).text)).not.toContain("Files loaded but not registered");
  });

  it("SN48: the one form asks each file's own name, marking, handling code, originator, owning unit and legal basis, every file ticked", async () => {
    const w = await make();
    const res = await w.get(MANY);
    expect(res.status).toBe(200);
    const doc = new JSDOM(placeOf(res.text)).window.document;
    const form = Array.from(doc.querySelectorAll("form")).find((f) => f.querySelector("input[name='action'][value='register-files']"));
    expect(form).toBeDefined();
    const names = (n: number) => Array.from(form?.querySelectorAll(`[name$='-${n}']`) ?? []).map((e) => e.getAttribute("name"));
    for (const n of [1, 2]) {
      expect(new Set(names(n))).toEqual(new Set([`take-${n}`, `location-${n}`, `name-${n}`, `classification-${n}`, `handling_code-${n}`, `originator-${n}`, `owning_unit-${n}`, `legal_basis-${n}`]));
      expect(form?.querySelector<HTMLInputElement>(`input[name='take-${n}']`)?.checked).toBe(true);
    }
    expect(names(3)).toEqual([]);
    expect(form?.querySelector<HTMLInputElement>("input[name='location-1']")?.value).toBe("ingest/calls_2026.csv");
    // A file's name is the file's own until one is given; the markings offered stop at the reader's clearance.
    expect(form?.querySelector<HTMLInputElement>("input[name='name-2']")?.value).toBe("visits.csv");
    expect(Array.from(form?.querySelectorAll<HTMLInputElement>("input[name='classification-1']") ?? []).map((i) => i.value)).toEqual(["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"]);
    expect(textOf(form?.innerHTML ?? "")).toContain("Each is read again by hand until you change its refresh on its own page.");
    expect(posts(w)).toHaveLength(0);
  });

  it("SN49: each ticked file is one POST of exactly its own answers; a file not ticked is not sent; then the list says what was registered", async () => {
    const w = await make();
    const done = await w.post("/studio/sources", answers());
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(LIST);
    expect(posts(w).map((c) => JSON.parse(c.body))).toEqual([CALLS_BODY, VISITS_BODY]);
    expect(announced((await w.get(LIST)).text)).toContain("Registered 2 sources: Call records 2026, Visits.");
    // Said once.
    expect(announced((await w.get(LIST)).text)).not.toContain("Registered 2 sources");
    const one = await make();
    const { ["take-2"]: _dropped, ...onlyFirst } = answers();
    expect((await one.post("/studio/sources", onlyFirst)).status).toBe(303);
    expect(posts(one).map((c) => JSON.parse(c.body))).toEqual([CALLS_BODY]);
  });

  it("SN50: a ticked file missing an answer sends nothing, and each missing answer is its field's own message, linked from the summary", async () => {
    const w = await make();
    const res = await w.post("/studio/sources", answers({ "legal_basis-2": "  ", "handling_code-1": "" }));
    expect(res.status).toBe(400);
    expect(posts(w)).toHaveLength(0);
    expect(summaryOf(res.text)).toEqual(["#handling_code-1 Choose a handling code for calls_2026.csv", "#legal_basis-2 Give a legal basis for visits.csv"]);
    const doc = new JSDOM(res.text).window.document;
    expect(textOf(doc.querySelector("#legal_basis-2-error")?.innerHTML ?? "")).toContain("Give a legal basis for visits.csv");
    // What was typed is kept.
    expect(doc.querySelector<HTMLInputElement>("input[name='originator-2']")?.value).toBe("Gate team");
    const none = await w.post("/studio/sources", answers({ "take-1": "", "take-2": "" }));
    expect(none.status).toBe(400);
    expect(summaryOf(none.text)).toEqual(["#take-1 Choose at least one file to register"]);
    expect(posts(w)).toHaveLength(0);
  });

  it("SN51: a file the Conduit refuses is said in its words on the form again, its answers kept, and the file it took is said registered", async () => {
    // The second file is no longer in the folder (moved meanwhile): the Conduit refuses it, and takes the first.
    const w = await make();
    const res = await w.post("/studio/sources", answers({ "location-2": "ingest/elsewhere.csv", "name-2": "Elsewhere" }));
    expect(posts(w)).toHaveLength(2);
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toEqual([
      "#name-2 Elsewhere: That file is not one of this dataset's files in the ingest folder. Choose it from the dataset's files, or upload it.",
    ]);
    expect(announced(res.text)).toContain("Registered 1 source: Call records 2026.");
    const doc = new JSDOM(placeOf(res.text)).window.document;
    // The registered file is no longer offered; the refused one is, under its own number, with its answers.
    expect(Array.from(doc.querySelectorAll<HTMLInputElement>("input[name^='location-']")).map((i) => i.value)).toEqual(["ingest/elsewhere.csv"]);
    expect(doc.querySelector<HTMLInputElement>("input[name='name-2']")?.value).toBe("Elsewhere");
    expect(doc.querySelector<HTMLInputElement>("input[name='originator-2']")?.value).toBe("Gate team");
  });

  it("SN52: with the rights known and lacking, the files are not read and nothing of them drawn; a forged form is refused by the Conduit", async () => {
    const sentence = "Registering a source is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
    for (const missing of ["add_ingest_files", "edit_pipelines"]) {
      const w = await make({ rights: ALL_RIGHTS.filter((r) => r !== missing) });
      const place = placeOf((await w.get(LIST)).text);
      expect(fileReads(w)).toHaveLength(0);
      for (const leak of ["calls_2026", "visits.csv"]) expect(place).not.toContain(leak);
      // The list itself takes both rights (`list_dataset_sources`), so its own refusal is what is said.
      expect(textOf(place)).toContain("Reading the sources is not available to you");
      const page = await w.get(MANY);
      expect([403, 404]).toContain(page.status);
      const forged = await w.post("/studio/sources", answers());
      expect(forged.status).toBe(403);
      expect(textOf(placeOf(forged.text))).toBe(sentence);
      expect(posts(w)).toHaveLength(1);
      expect((w.me.sources ?? []).map((s) => s["id"])).toEqual(["src-subscribers"]);
    }
    // A dataset not theirs: the page's read refused alike, nothing of the folder drawn.
    const denied = await make({ datasetsDenied: [DATASET] });
    const page = await denied.get(MANY);
    expect(page.status).toBe(404);
    expect(textOf(placeOf(page.text))).toBe(sentence);
  });

  it("SN53: a files read that failed is said, never drawn as no files to register", async () => {
    const w = await make();
    w.conduit.planted.set(`/v1/datasets/${DATASET}/source-files`, { status: 500, body: { detail: "boom" } });
    const place = placeOf((await w.get(LIST)).text);
    expect(textOf(place)).toContain("The dataset's loaded files could not be read, so those not registered cannot be offered. Try again in a few minutes.");
    expect(place).not.toContain("Register these files");
    const page = await w.get(MANY);
    expect(page.status).toBe(502);
  });

  it("SN54: with scripts off the form is filled and sent as served, and both pages keep every every-page rule", async () => {
    const w = await make();
    await checkPage(await worldPage(w, LIST));
    const page = await worldPage(w, MANY);
    await checkPage(page);
    const after = await submit(page, { button: BUTTON }, {
      "classification-1": "OFFICIAL", "handling_code-1": "HC-1", "originator-1": "Harbour team", "owning_unit-1": "unit-1", "legal_basis-1": "Synthetic test basis",
      "take-2": [],
    });
    expect(after.status).toBe(200);
    expect(posts(w).map((c) => JSON.parse(c.body))).toEqual([{ ...CALLS_BODY, name: "calls_2026.csv" }]);
    expect(announced(after.html)).toContain("Registered 1 source: calls_2026.csv.");
  });

  it("SN55: the form without its anti-forgery token is refused and nothing is sent", async () => {
    const w = await make();
    const res = await w.post("/studio/sources", answers(), false);
    expect(res.status).toBe(403);
    expect(posts(w)).toHaveLength(0);
  });

  it("SN56: a marking above the registrant's clearance is the Conduit's own problem, said for that file, on one registration and on many", async () => {
    const w = await make({ clearance: "OFFICIAL" });
    const res = await w.post("/studio/sources", answers({ "take-2": "", "classification-1": "SECRET" }));
    expect(res.status).toBe(422);
    expect(posts(w)).toHaveLength(1);
    expect(summaryOf(res.text)).toEqual([
      "#classification-1 Call records 2026: the marking is above your clearance: a source's rows are never marked higher than the person declaring it may read",
    ]);
    expect((w.me.sources ?? []).map((s) => s["id"])).toEqual(["src-subscribers"]);
    // One registration, step by step, says the same problem rather than a general failure.
    const one = await w.post("/studio/sources", { dataset: DATASET, action: "register", connection: "files", location: "ingest/calls_2026.csv", name: "Calls", classification: "SECRET", handling_code: "HC-1", originator: "o", owning_unit: "u", units: "", legal_basis: "b", refresh_trigger: "manual", refresh_pattern: "", refresh_mode: "snapshot", refresh_dropped: "keep", refresh_watermark: "" });
    expect(one.status).toBe(422);
    expect(textOf(one.text)).toContain("the marking is above your clearance");
  });
});
