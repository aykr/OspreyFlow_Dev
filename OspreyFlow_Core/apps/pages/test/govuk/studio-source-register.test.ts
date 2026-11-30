/**
 * Registering a source on the GOV.UK tree, step by step by form, and *Add files* linked from Sources (slice IS5b4; FUNCTIONS row
 * `studio-sources`, page `/studio/sources`; scenario SN, rows SN33 to SN46, written from
 * `apps/workspace/src/ingest/sources/RegisterSourceWizard.tsx` and `apps/workspace/src/ingest/studio/SourcesTab.tsx`).
 * `tests/glass_trees/test_govuk_studio_sources_scenario.py` holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the POST's body not exactly the steps' `RegisterSourceInput`, or a field the steps did not ask sent                     -> SN33
 *  - an empty radio list where React says every file is registered, or a Next offered with nothing to choose                -> SN34
 *  - a SQL read's columns sent as one string; the page's `readOf` and `fileNameOf` drifting from React's                    -> SN35
 *  - Back losing an answer                                                                                                    -> SN36
 *  - a refusal shown on the wrong step, the answers lost, or something written                                                -> SN37
 *  - the administrator's words for a refused read shown to everyone                                                           -> SN38
 *  - a connection, a file or a count drawn before the gate; a dataset not theirs and none answering differently              -> SN39
 *  - a composite told as "not available", or a step offered after its refusal                                                 -> SN40
 *  - the page trusting a hidden dataset id, or saying more than the Conduit's refusal of another dataset's connection        -> SN41
 *  - Add files not linked to GG3e's form                                                                                      -> SN42
 *  - a registration sent without its anti-forgery token                                                                       -> SN43
 */
import { readFileSync } from "node:fs";

import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { fileNameOf, readOf } from "../../server/views/sourceRegisterWords.js";
import { ALL_RIGHTS, CASE_ID, DATASET, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { FILES_CONNECTION, NO_SUCH_CONNECTION, NOT_OFFERED_WORDS, READ_REFUSED_FOR_AUTHORS, keyWords, seedRegister } from "./sourceRegisterConduit.js";
import type { RegisterWorld } from "./sourceRegisterConduit.js";
import { SOURCES } from "./studioSourcesConduit.js";

/** React's own wizard, loaded when the test runs and named by a variable. */
interface ReactWizard {
  fileNameOf(name: string): string;
  readOf(kind: string, f: Record<string, string>): unknown;
  EMPTY_READ: Record<string, string>;
}
const REACT_WIZARD = new URL("../../../workspace/src/ingest/sources/RegisterSourceWizard.tsx", import.meta.url).href;
let react: ReactWizard;
beforeAll(async () => {
  react = (await import(/* @vite-ignore */ REACT_WIZARD)) as ReactWizard;
});

const OTHER_DATASET = "ds-other-team";
const SQL = { id: "conn-exchange", kind: "sql" as const, name: "Exchange database", datasets: [DATASET] };
const OTHERS_API = { id: "conn-other-api", kind: "api" as const, name: "Other team's records API", datasets: [OTHER_DATASET] };
const FILES = [
  { name: "calls_2026.csv", source_location: "ingest/calls_2026.csv" },
  { name: "subscribers.csv", source_location: "ingest/subscribers.csv" },
];

function registerWorld(over: Partial<RegisterWorld> = {}): RegisterWorld {
  return { connections: [FILES_CONNECTION, SQL, OTHERS_API], files: { [DATASET]: FILES }, ...over };
}

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, reg: Partial<RegisterWorld> = {}): Promise<World> {
  const w = await world(
    person({
      rights: [...ALL_RIGHTS],
      // Only the subscribers' file is registered; calls_2026.csv is offered.
      sources: SOURCES().slice(1),
      clearance: "SECRET",
      cases: [caseRow(), caseRow({ id: "case-other", name: "Other team's review", datasets: ["Other team's extract (synthetic)"], dataset_ids: [OTHER_DATASET] })],
      ...over,
    }),
    [],
    { tree: "govuk" },
  );
  seedRegister(w.me, registerWorld(reg));
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const GOVERNANCE = {
  classification: "OFFICIAL",
  handling_code: "HC-1",
  originator: "Harbour team",
  owning_unit: "unit-1",
  units: "",
  legal_basis: "Synthetic test basis",
  refresh_trigger: "manual",
  refresh_pattern: "",
  refresh_mode: "snapshot",
  refresh_dropped: "keep",
  refresh_watermark: "",
};
const FILE_ANSWERS = { connection: "files", location: "ingest/calls_2026.csv", name: "Call records 2026", ...GOVERNANCE };
const SQL_ANSWERS = { connection: "conn-exchange", table: "exchange.calls", columns: "caller, called_at ,  duration", name: "Exchange calls", ...GOVERNANCE };

const step = (name: string, answers: Record<string, string> = {}): string =>
  `/studio/sources?${new URLSearchParams({ case: CASE_ID, register: "1", step: name, ...answers }).toString()}`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<\/main>/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const currentStep = (html: string): string => textOf(/<li aria-current="step">([\s\S]*?)<\/li>/.exec(html)?.[1] ?? "");
const radiosOf = (html: string, name: string): string[] => [...html.matchAll(new RegExp(`name="${name}" type="radio" value="([^"]*)"`, "g"))].map((m) => m[1] as string);
const hiddenOf = (html: string): Record<string, string> =>
  Object.fromEntries([...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map((m) => [m[1] as string, (m[2] as string).replace(/&#39;/g, "'").replace(/&amp;/g, "&")]));
const posts = (w: World) => w.conduit.calls.filter((c) => c.method === "POST" && c.path === `/v1/datasets/${DATASET}/sources`);
const register = (w: World, answers: Record<string, string>, csrf?: string | false) => w.post("/studio/sources", { case: CASE_ID, action: "register", ...answers }, csrf);
const FILE_BODY = {
  connection_id: "files",
  name: "Call records 2026",
  location: "ingest/calls_2026.csv",
  read: null,
  connector_profile: "generic-csv",
  handling: { classification: "OFFICIAL", handling_code: "HC-1", originator: "Harbour team", owning_unit: "unit-1" },
  legal_basis: "Synthetic test basis",
  refresh: { trigger: "manual", pattern: null, mode: "snapshot", dropped_rows: "keep", watermark_column: null },
};

describe("Registering a source by form, step by step (Scenario SN)", () => {
  it("SN33: a file source through every step is one POST of exactly the answers, then a 303 to the new source's page with a banner", async () => {
    const w = await make();
    const list = placeOf((await w.get(`/studio/sources?case=${CASE_ID}`)).text);
    expect(list).toContain(`href="/studio/sources?case=${CASE_ID}&amp;register=1&amp;step=connection"`);
    const first = await w.get(step("connection"));
    expect(first.status).toBe(200);
    expect(currentStep(first.text)).toBe("Connection");
    expect(radiosOf(first.text, "connection")).toEqual(["files", "conn-exchange", "conn-other-api"]);
    expect(textOf(placeOf(first.text))).toContain("A file in this dataset's folder");
    const second = await w.get(step("file", { connection: "files" }));
    expect(currentStep(second.text)).toBe("File");
    // The folder's files not yet registered: subscribers.csv is a source already.
    expect(radiosOf(second.text, "location")).toEqual(["ingest/calls_2026.csv"]);
    expect(hiddenOf(second.text)).toMatchObject({ connection: "files", step: "governance" });
    const third = await w.get(step("governance", { connection: "files", location: "ingest/calls_2026.csv" }));
    expect(currentStep(third.text)).toBe("Governance and refresh");
    // The name is the file's own until one is given, as React fills it.
    expect(third.text).toMatch(/id="register-name" name="name" type="text" spellcheck="false" value="calls_2026.csv"/);
    expect(radiosOf(third.text, "classification")).toEqual(["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"]);
    const check = await w.get(step("check", FILE_ANSWERS));
    expect(check.status).toBe(200);
    const rows = [...placeOf(check.text).matchAll(/<dt class="govuk-summary-list__key">([^<]*)<\/dt><dd class="govuk-summary-list__value">([^<]*)<\/dd>/g)].map((m) => [m[1], textOf(m[2] as string)]);
    expect(rows).toEqual([
      ["Connection", "A file in this dataset's folder"],
      ["File", "calls_2026.csv"],
      ["Source name", "Call records 2026"],
      ["Marking", "OFFICIAL, HC-1, Harbour team, unit-1"],
      ["Legal basis", "Synthetic test basis"],
      ["Refresh", "By hand"],
    ]);
    // Every answer travels to Register as a hidden field, and nothing is sent until it is pressed.
    expect(hiddenOf(check.text)).toMatchObject(Object.fromEntries(Object.entries(FILE_ANSWERS).filter(([, v]) => v !== "")));
    expect(placeOf(check.text)).toMatch(/<button type="submit" class="govuk-button" name="action" value="register">Register<\/button>/);
    expect(posts(w)).toHaveLength(0);
    const done = await register(w, FILE_ANSWERS);
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(`/studio/sources?case=${CASE_ID}&source=src-2`);
    expect(posts(w).map((c) => JSON.parse(c.body))).toEqual([FILE_BODY]);
    expect(bannerOf((await w.get(`/studio/sources?case=${CASE_ID}&source=src-2`)).text)).toBe("Registered Call records 2026. Its profile is below.");
  });

  it("SN34: every file already registered is React's sentence on the File step, with no Next", async () => {
    const w = await make({}, { files: { [DATASET]: [FILES[1] as { name: string; source_location: string }] } });
    const res = await w.get(step("file", { connection: "files" }));
    expect(res.status).toBe(200);
    const place = placeOf(res.text);
    expect(textOf(place)).toContain("Every file of this dataset is registered already, or there are none in its folder yet.");
    expect(radiosOf(place, "location")).toEqual([]);
    expect(place).not.toContain('name="location"');
    expect(place).not.toContain(">Next</button>");
    expect(place).toContain(">Back</a>");
  });

  it("SN35: a SQL connection's table and columns are sent as readOf shapes them, columns a list; the page's copies are React's", async () => {
    // The page's `readOf` and `fileNameOf` on the same inputs as React's own.
    const cases: [string, Record<string, string>][] = [
      ["sql", { table: " exchange.calls ", columns: "a, b ,, c" }],
      ["sql", { table: "", columns: "a" }],
      ["api", { path: "/v1/records", recordsAt: "data.items" }],
      ["json", { pattern: "bookings-*.json", recordsAt: "" }],
      ["s3", { folder: "visits/2026", format: "parquet" }],
      ["athena", { athena: "table", table: "visits.bookings" }],
      ["athena", { athena: "named_query", namedQuery: " Weekly_Visits " }],
      ["athena", { athena: "named_query", namedQuery: "" }],
    ];
    for (const [kind, fields] of cases) {
      const theirs = react.readOf(kind, { ...react.EMPTY_READ, ...fields });
      const mine = readOf(kind, { table: fields["table"] ?? "", columns: fields["columns"] ?? "", path: fields["path"] ?? "", records_at: fields["recordsAt"] ?? "", pattern: fields["pattern"] ?? "", folder: fields["folder"] ?? "", format: fields["format"] ?? "csv", athena: fields["athena"] ?? "table", named_query: fields["namedQuery"] ?? "" });
      expect(mine).toEqual(theirs);
    }
    for (const name of ["Exchange calls", "  --Odd Name!!  ", "", "a".repeat(80)]) expect(fileNameOf(name)).toBe(react.fileNameOf(name));

    const w = await make();
    const read = await w.get(step("file", { connection: "conn-exchange" }));
    expect(currentStep(read.text)).toBe("What to read");
    expect(placeOf(read.text)).toMatch(/<label class="govuk-label" for="register-table">Table or view \(schema.name\)<\/label>/);
    expect(placeOf(read.text)).toMatch(/<label class="govuk-label" for="register-columns">Columns, separated by commas \(all of them when empty\)<\/label>/);
    const named = await w.get(step("governance", { connection: "conn-exchange", table: "exchange.calls", name: "Exchange calls" }));
    expect(textOf(placeOf(named.text))).toContain("Each read lands as exchange_calls.csv in the dataset's folder.");
    const done = await register(w, SQL_ANSWERS);
    expect(done.status).toBe(303);
    const body = JSON.parse(posts(w)[0]?.body ?? "{}") as Record<string, unknown>;
    expect(body["read"]).toEqual({ kind: "sql", table: "exchange.calls", columns: ["caller", "called_at", "duration"] });
    expect(body["location"]).toBe("exchange_calls");
    expect(body["connection_id"]).toBe("conn-exchange");
  });

  it("SN36: Back from step 3 is step 2 with its answer kept, and every Change link carries the answers", async () => {
    const w = await make();
    const third = placeOf((await w.get(step("governance", { connection: "files", location: "ingest/calls_2026.csv" }))).text);
    const back = /<a class="govuk-link" href="([^"]+)">Back<\/a>/.exec(third)?.[1]?.replace(/&amp;/g, "&") ?? "";
    expect(new URLSearchParams(back.split("?")[1]).get("step")).toBe("file");
    const second = await w.get(back);
    expect(currentStep(second.text)).toBe("File");
    expect(second.text).toMatch(/name="location" type="radio" value="ingest\/calls_2026.csv" checked/);
    const check = placeOf((await w.get(step("check", FILE_ANSWERS))).text);
    const changes = [...check.matchAll(/<a class="govuk-link" href="([^"]+)">Change/g)].map((m) => new URLSearchParams((m[1] as string).replace(/&amp;/g, "&").split("?")[1]));
    expect(changes.map((q) => q.get("step"))).toEqual(["connection", "file", "governance", "governance", "governance", "governance"]);
    for (const q of changes) for (const [key, value] of Object.entries(FILE_ANSWERS)) if (value !== "") expect(q.get(key)).toBe(value);
    // A step skipped by hand is drawn as the first one not complete, with what it still needs.
    const skipped = await w.get(step("check", { connection: "files", location: "ingest/calls_2026.csv" }));
    expect(skipped.status).toBe(400);
    expect(currentStep(skipped.text)).toBe("Governance and refresh");
    expect(summaryOf(skipped.text)).toBe("Still to give: a source name, a classification, a handling code, an originator, an owning unit, a legal basis.");
  });

  it("SN37: each refusal is in an error summary on its own step, the answers kept and nothing written", async () => {
    // source_not_offered: the File step.
    const w = await make();
    const notOffered = await register(w, { ...FILE_ANSWERS, location: "ingest/../elsewhere.csv" });
    expect(notOffered.status).toBe(422);
    expect(currentStep(notOffered.text)).toBe("File");
    expect(summaryOf(notOffered.text)).toBe(NOT_OFFERED_WORDS);
    expect(hiddenOf(notOffered.text)).toMatchObject({ name: "Call records 2026", legal_basis: "Synthetic test basis" });
    // source_already_registered: the File step, for a file.
    const already = await register(w, { ...FILE_ANSWERS, location: "ingest/subscribers.csv" });
    expect(already.status).toBe(409);
    expect(currentStep(already.text)).toBe("File");
    expect(summaryOf(already.text)).toBe("This dataset already has a source reading that file.");
    // refresh_needs_a_key: the Governance step, with its fields as posted.
    const keyed = await make({}, { keyless: { "ingest/calls_2026.csv": ["Calls into events"] } });
    const watch = { ...FILE_ANSWERS, refresh_trigger: "watch", refresh_pattern: "calls_*.csv" };
    const key = await register(keyed, watch);
    expect(key.status).toBe(422);
    expect(currentStep(key.text)).toBe("Governance and refresh");
    expect(summaryOf(key.text)).toBe(keyWords(["Calls into events"]));
    expect(key.text).toMatch(/name="refresh_trigger" type="radio" value="watch" checked/);
    expect(key.text).toMatch(/name="refresh_pattern" type="text" spellcheck="false" value="calls_\*.csv"/);
    expect(textOf(key.text)).not.toContain("Try again");
    // Nothing was written by any of them.
    for (const x of [w, keyed]) expect((x.me.sources ?? []).map((s) => s["id"])).toEqual(["src-subscribers"]);
  });

  it("SN38: a refused read through a connection is the route's fixed words to a non-administrator, never the read's own", async () => {
    const words = "connection to db.internal.example:5432 refused: schema exchange not granted";
    const w = await make({}, { readRefused: { words } });
    const res = await register(w, SQL_ANSWERS);
    expect(res.status).toBe(422);
    expect(currentStep(res.text)).toBe("What to read");
    expect(summaryOf(res.text)).toBe(READ_REFUSED_FOR_AUTHORS);
    expect(res.text).not.toContain("db.internal.example");
    // An administrator is given the read's own words by the route, and the page says them as given.
    const admin = await make({ rights: [...ALL_RIGHTS, "administer_system"] }, { readRefused: { words } });
    expect(summaryOf((await register(admin, SQL_ANSWERS)).text)).toBe(words);
  });

  it("SN39: every read and the write refuse alike, one sentence with no connection, file or count; a forged registration is refused by the Conduit", async () => {
    const sentence = "Registering a source is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
    const noRight = await make({ rights: ALL_RIGHTS.filter((r) => r !== "add_ingest_files") });
    const denied = await make({ datasetsDenied: [DATASET] });
    const noRole = await make({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") });
    const pages: string[] = [];
    for (const w of [noRight, denied, noRole]) {
      for (const at of [step("connection"), step("file", { connection: "files" }), step("governance", { connection: "files", location: "ingest/calls_2026.csv" }), step("check", FILE_ANSWERS)]) {
        const res = await w.get(at);
        expect([403, 404]).toContain(res.status);
        const place = placeOf(res.text);
        expect(textOf(place)).toBe(sentence);
        for (const leak of ["Exchange database", "calls_2026", "subscribers", "Files: the ingest root", "OFFICIAL"]) expect(place).not.toContain(leak);
        pages.push(place);
      }
    }
    // A dataset not theirs and one that does not exist answer alike: the gate's 404 for both.
    const gone = await make({ cases: [caseRow({ dataset_ids: ["ds-gone"], datasets: ["Gone"] })] }, {});
    gone.me.datasetsDenied = ["ds-gone"];
    const goneRes = await gone.get(step("file", { connection: "files" }));
    const deniedRes = await denied.get(step("file", { connection: "files" }));
    expect([goneRes.status, placeOf(goneRes.text)]).toEqual([deniedRes.status, placeOf(deniedRes.text)]);
    // The forged registration: sent, refused by the Conduit, and said in the one sentence; nothing written.
    for (const w of [noRight, noRole]) {
      const forged = await register(w, FILE_ANSWERS);
      expect(forged.status).toBe(403);
      expect(textOf(placeOf(forged.text))).toBe(sentence);
      expect(posts(w)).toHaveLength(1);
      expect((w.me.sources ?? []).map((s) => s["id"])).toEqual(["src-subscribers"]);
    }
  });

  it("SN40: a composite dataset's refusal is said in its words, and no step is offered after it", async () => {
    const w = await make({ datasetKind: "composite" });
    const res = await register(w, FILE_ANSWERS);
    expect(res.status).toBe(409);
    expect(summaryOf(res.text)).toContain("which is read-only for now");
    expect(textOf(res.text)).not.toContain("is not available to you");
    const place = placeOf(res.text);
    expect(place).not.toContain("<form");
    expect(place).not.toContain(">Next</button>");
  });

  it("SN41: another dataset's connection, put in a hidden field, is the Conduit's refusal said on the Connection step; a hidden dataset id is never read", async () => {
    const w = await make();
    const res = await register(w, { ...SQL_ANSWERS, connection: "conn-other-api", path: "/v1/records", dataset: OTHER_DATASET });
    expect(res.status).toBe(404);
    expect(currentStep(res.text)).toBe("Connection");
    expect(summaryOf(res.text)).toBe(NO_SUCH_CONNECTION);
    // The registration went to the case's own dataset, and nothing else was asked of another's.
    expect(w.conduit.calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual([`/v1/datasets/${DATASET}/sources`]);
    expect(w.conduit.calls.some((c) => c.path.includes(OTHER_DATASET))).toBe(false);
    expect(JSON.parse(posts(w)[0]?.body ?? "{}")).not.toHaveProperty("dataset");
  });

  it("SN42: Add files links to GG3e's form for the case, under React's heading", async () => {
    const w = await make();
    const list = placeOf((await w.get(`/studio/sources?case=${CASE_ID}`)).text);
    expect(list).toContain('<h2 class="govuk-heading-m">Files added to the dataset</h2>');
    expect(list).toContain("Images, video and text added straight to the dataset, each a Document with its own marking.");
    expect(list).toContain(`<a class="govuk-link" href="/cases/document?case=${CASE_ID}&amp;add=1">Add files</a>`);
  });

  it("SN43: a registration without its anti-forgery token is refused and nothing is sent", async () => {
    const w = await make();
    const res = await register(w, FILE_ANSWERS, false);
    expect(res.status).toBe(403);
    expect(posts(w)).toHaveLength(0);
  });

  it("SN46: the row's route is the page's own path, listed once on the GOV.UK tree, and the page answers there", async () => {
    const functions = readFileSync(new URL("../../FUNCTIONS.yaml", import.meta.url), "utf8");
    const row = /- id: studio-sources\n([\s\S]*?)\n  - id: /.exec(functions)?.[1] ?? "";
    expect(/\n    route: "([^"]*)"/.exec(row)?.[1]).toBe("/studio/sources");
    const routes = readFileSync(new URL("../../tree-govuk/routes.yaml", import.meta.url), "utf8");
    expect(routes.split("\n").filter((line) => line.trim() === "- /studio/sources")).toHaveLength(1);
    const w = await make();
    expect((await w.get(`/studio/sources?case=${CASE_ID}`)).status).toBe(200);
  });
});
