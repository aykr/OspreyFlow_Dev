/**
 * Connect on the GOV.UK tree (slice IS5f1; FUNCTIONS row `studio-connect`, page `/studio/connect`; scenario CN, written first from
 * `apps/workspace/src/ingest/ConnectScreen.tsx`). `tests/glass_trees/test_govuk_studio_connect_scenario.py` holds each row to a test of
 * its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the POST's body not exactly React's `formToInput` (`deduplicate` sent; a field the form did not ask); the page's copies drifting -> CN1
 *  - an edit made as a second draft, not a PATCH                                                                                        -> CN2
 *  - a classification chosen for the person, or the blank not said                                                                       -> CN3
 *  - Add unit saving, or losing a unit                                                                                                    -> CN4
 *  - a draft not ready said nothing of it                                                                                                 -> CN5
 *  - `source_not_offered` not said, or the form lost                                                                                      -> CN6
 *  - a control gated by an `aria-disabled` link, or a forged post skipped on the page's guess                                             -> CN7
 *  - another unit's draft, an unknown one or a case not theirs answering differently, or naming anything                                 -> CN8
 *  - a composite told as "not available"                                                                                                  -> CN9
 *  - a save sent without its anti-forgery token                                                                                           -> CN10
 *  - an upload read by a reader of the page's own, or not chosen as the source                                                            -> CN11
 *  - an upload's refusal not its route's own sentence, or something kept                                                                  -> CN12
 */
import { readFileSync } from "node:fs";

import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { EMPTY_FORM, describeFileSize, draftToForm, formToInput, sourceDeclarationProblem } from "../../server/views/connectWords.js";
import type { ConnectForm } from "../../server/views/connectWords.js";
import { ALL_RIGHTS, CASE_ID, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { NOT_OFFERED_WORDS, UPLOAD_REFUSALS, connectWorldOf, draft, seedConnect } from "./connectConduit.js";

/** React's own Connect screen's plain functions, loaded when the test runs and named by a variable. */
interface ReactConnect {
  formToInput(form: Record<string, unknown>, previous?: Record<string, unknown> | null): Record<string, unknown>;
  draftToForm(draft: Record<string, unknown>): Record<string, unknown>;
  sourceDeclarationProblem(form: Record<string, unknown>): string | null;
}
interface ReactSize {
  describeFileSize(n: number): string;
}
const REACT_CONNECT = new URL("../../../workspace/src/ingest/ConnectScreen.tsx", import.meta.url).href;
const REACT_SIZE = new URL("../../../workspace/src/ingest/fileSize.ts", import.meta.url).href;
let react: ReactConnect;
let reactSize: ReactSize;
beforeAll(async () => {
  react = (await import(/* @vite-ignore */ REACT_CONNECT)) as ReactConnect;
  reactSize = (await import(/* @vite-ignore */ REACT_SIZE)) as ReactSize;
});

const PAGE = `/studio/connect?case=${CASE_ID}`;
const FILES = [
  { name: "calls_2026.csv", source_location: "ingest/calls_2026.csv", size_bytes: 2048 },
  { name: "texts_2026.csv", source_location: "ingest/uploaded/texts_2026.csv", size_bytes: 0, uploaded: true },
];
const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, drafts: Record<string, Record<string, unknown>> = {}): Promise<World> {
  const w = await world(person({ rights: [...ALL_RIGHTS], clearance: "SECRET", ...over }), [], { tree: "govuk" });
  seedConnect(w.me, { files: FILES, drafts });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<\/main>/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const radiosOf = (html: string, name: string): string[] => [...html.matchAll(new RegExp(`name="${name}" type="radio" value="([^"]*)"`, "g"))].map((m) => m[1] as string);
const writes = (w: World) => w.conduit.calls.filter((c) => c.path.includes("/ingest/recipes") && (c.method === "POST" || c.method === "PATCH"));
const FORM = {
  op: "save",
  label: "Carrier A calls",
  connector_profile: "comms-cdr-ipdr",
  source_kind: "file",
  source_file: "ingest/calls_2026.csv",
  source_typed: "",
  classification: "OFFICIAL",
  handling_code: "HC-1",
  originator: "unit-42",
  owning_unit: "unit-1",
  legal_basis: "Synthetic test basis",
};
const post = (w: World, fields: Record<string, string>, csrf?: string | false) => w.post("/studio/connect", { case: CASE_ID, ...fields }, csrf);
const postPairs = (w: World, pairs: [string, string][]) => w.postPairs("/studio/connect", [["case", CASE_ID], ...pairs]);
const BOUNDARY = "----synthetic-boundary-cn11";
type Part = { name: string; value: string } | { name: string; filename: string; data: Buffer };
/** A `multipart/form-data` body, its parts in the order given (a browser sends them in the form's order). */
function formBody(parts: readonly Part[]): Buffer {
  const chunks: Buffer[] = [];
  for (const part of parts) {
    chunks.push(Buffer.from(`--${BOUNDARY}\r\n`));
    if ("filename" in part) {
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\nContent-Type: text/csv\r\n\r\n`), part.data, Buffer.from("\r\n"));
    } else chunks.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"\r\n\r\n${part.value}\r\n`));
  }
  chunks.push(Buffer.from(`--${BOUNDARY}--\r\n`));
  return Buffer.concat(chunks);
}
const upload = (w: World, parts: readonly Part[]) =>
  request(w.app).post(PAGE).set("Cookie", w.signed.cookie).set("Content-Type", `multipart/form-data; boundary=${BOUNDARY}`).send(formBody(parts));

describe("Connect on the GOV.UK tree (Scenario CN)", () => {
  it("CN1: a new draft from a file on the server is one POST of exactly React's ConnectDraftInput, a 303 to its page and a banner", async () => {
    // The page's copies of React's plain functions, on the same inputs.
    const forms: ConnectForm[] = [
      { ...EMPTY_FORM, label: "a", connectorProfile: "c", sourceLocation: "x", classification: "OFFICIAL", legalBasis: "b" },
      { ...EMPTY_FORM, label: "a", connectorProfile: "c", units: ["u1", "u2"], handlingColumns: { originator: " col ", classification: "" } },
      { ...EMPTY_FORM, label: "a", connectorProfile: "c", handlingColumns: { owning_unit: "own" } },
    ];
    const previous = draft({ handling: { classification: "SECRET", units: ["old"], handling_columns: { originator: "o" } } });
    for (const f of forms) {
      const theirs = { ...f, dedupKey: [] };
      expect(formToInput(f)).toEqual(react.formToInput(theirs));
      expect(formToInput(f, previous)).toEqual(react.formToInput(theirs, previous));
      expect(sourceDeclarationProblem(f)).toEqual(react.sourceDeclarationProblem(theirs));
    }
    const { dedupKey: _ignored, ...reactForm } = react.draftToForm(previous) as Record<string, unknown> & { dedupKey: unknown };
    expect(draftToForm(previous)).toEqual(reactForm);
    for (const n of [0, 1, 900, 2048, 5 * 1024 * 1024]) expect(describeFileSize(n)).toBe(reactSize.describeFileSize(n));

    const w = await make();
    // The Sources page links here.
    expect(placeOf((await w.get(`/studio/sources?case=${CASE_ID}`)).text)).toContain(`<a class="govuk-link" href="/studio/connect?case=${CASE_ID}">Start a pipeline from a file</a>`);
    const form = placeOf((await w.get(PAGE)).text);
    expect(form).toContain('<h2 class="govuk-heading-l">Connect</h2>');
    expect(radiosOf(form, "connector_profile")).toEqual(["comms-cdr-ipdr", "generic-csv", "generic-xml"]);
    expect(radiosOf(form, "source_file")).toEqual(["ingest/calls_2026.csv", "ingest/uploaded/texts_2026.csv"]);
    expect(textOf(form)).toContain("calls_2026.csv (2 KB)");
    expect(textOf(form)).toContain("texts_2026.csv (empty, uploaded)");
    const done = await post(w, FORM);
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(`${PAGE}&pipeline=rcp-1`);
    expect(writes(w).map((c) => [c.method, c.path, JSON.parse(c.body)])).toEqual([
      [
        "POST",
        `/v1/investigations/${CASE_ID}/ingest/recipes`,
        {
          label: "Carrier A calls",
          connector_profile: "comms-cdr-ipdr",
          source_location: "ingest/calls_2026.csv",
          handling: { classification: "OFFICIAL", handling_code: "HC-1", originator: "unit-42", owning_unit: "unit-1" },
          legal_basis: "Synthetic test basis",
        },
      ],
    ]);
    const page = await w.get(`${PAGE}&pipeline=rcp-1`);
    expect(bannerOf(page.text)).toBe("Draft created: Carrier A calls.");
    expect(page.text).toMatch(/name="op" value="save">Save<\/button>/);
  });

  it("CN2: editing a draft's legal basis is one PATCH of the form, never a second draft", async () => {
    const w = await make({}, { "rcp-calls": draft() });
    const form = placeOf((await w.get(`${PAGE}&pipeline=rcp-calls`)).text);
    expect(form).toMatch(/id="connect-legal-basis" name="legal_basis" type="text" spellcheck="false" value="Synthetic test basis"/);
    expect(form).toMatch(/name="source_file" type="radio" value="ingest\/calls_2026.csv" checked/);
    const res = await post(w, { ...FORM, pipeline: "rcp-calls", legal_basis: "A second synthetic basis" });
    expect(res.status).toBe(303);
    expect(writes(w).map((c) => [c.method, c.path])).toEqual([["PATCH", `/v1/investigations/${CASE_ID}/ingest/recipes/rcp-calls`]]);
    expect((JSON.parse(writes(w)[0]?.body ?? "{}") as { legal_basis: string }).legal_basis).toBe("A second synthetic basis");
    expect(bannerOf((await w.get(`${PAGE}&pipeline=rcp-calls`)).text)).toBe("Saved: Carrier A calls, version 2.");
  });

  it("CN3: no marking chosen is React's Left blank words before saving, and the post sends no classification", async () => {
    const w = await make();
    const form = placeOf((await w.get(PAGE)).text);
    expect(textOf(form)).toContain("Left blank: recorded as OFFICIAL");
    expect(form).toMatch(/name="classification" type="radio" value="" checked/);
    expect(radiosOf(form, "classification")).toEqual(["", "OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"]);
    await post(w, { ...FORM, classification: "" });
    expect((JSON.parse(writes(w)[0]?.body ?? "{}") as { handling: Record<string, unknown> }).handling).not.toHaveProperty("classification");
  });

  it("CN4: Add unit draws one more unit field and keeps the first, and sends nothing", async () => {
    const w = await make();
    const res = await postPairs(w, [...Object.entries({ ...FORM, op: "add-unit" }), ["unit", "unit-42"]]);
    expect(res.status).toBe(200);
    const form = placeOf(res.text);
    expect(form).toMatch(/id="connect-unit-1" name="unit" type="text" spellcheck="false" value="unit-42"/);
    expect(form).toMatch(/id="connect-unit-2" name="unit" type="text" spellcheck="false" value=""/);
    expect(form).toMatch(/id="connect-legal-basis" name="legal_basis" type="text" spellcheck="false" value="Synthetic test basis"/);
    expect(writes(w)).toHaveLength(0);
    // Saved, the units are sent as the form holds them, blanks dropped.
    await postPairs(w, [...Object.entries(FORM), ["unit", "unit-42"], ["unit", ""], ["unit", "unit-43"]]);
    expect((JSON.parse(writes(w)[0]?.body ?? "{}") as { handling: { units: string[] } }).handling.units).toEqual(["unit-42", "unit-43"]);
  });

  it("CN5: a draft not ready for Profile says React's sentence, and no Continue link is drawn", async () => {
    const w = await make({}, { "rcp-calls": draft({ legal_basis: null }) });
    const form = placeOf((await w.get(`${PAGE}&pipeline=rcp-calls`)).text);
    expect(textOf(form)).toContain("Answer location, handling marking and legal basis to continue.");
    expect(form).not.toContain("Continue to Profile");
    const ready = await make({}, { "rcp-calls": draft() });
    expect(textOf(placeOf((await ready.get(`${PAGE}&pipeline=rcp-calls`)).text))).not.toContain("Answer location");
  });

  it("CN6: a file not offered is the route's words, the form kept and nothing saved", async () => {
    const w = await make();
    const res = await post(w, { ...FORM, source_kind: "typed", source_typed: "/etc/elsewhere.csv" });
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toBe(NOT_OFFERED_WORDS);
    expect(res.text).toMatch(/name="source_kind" type="radio" value="typed" checked/);
    expect(res.text).toMatch(/name="source_typed" type="text" spellcheck="false" value="\/etc\/elsewhere.csv"/);
    expect(textOf(res.text)).not.toContain("Draft created");
  });

  it("CN7: the rights tip is a real disabled button with its reason; a forged save is sent, refused by the Conduit and said", async () => {
    const noEdit = await make({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") });
    const form = placeOf((await noEdit.get(PAGE)).text);
    expect(form).toMatch(/<button type="submit" class="govuk-button" name="op" value="save" disabled aria-describedby="why-connect-save">Create draft<\/button>/);
    expect(form).toContain('<p id="why-connect-save" class="govuk-hint" data-why-not>You need');
    expect(form).not.toContain("aria-disabled");
    const forged = await post(noEdit, FORM);
    expect(forged.status).toBe(403);
    expect(textOf(placeOf(forged.text))).toBe("Saving the draft is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    expect(writes(noEdit)).toHaveLength(1);
    const noFiles = await make({ rights: ALL_RIGHTS.filter((r) => r !== "add_ingest_files") });
    const filesForm = placeOf((await noFiles.get(PAGE)).text);
    expect(filesForm).toContain("The files on the server could not be listed for you.");
    expect(filesForm).toMatch(/<p class="govuk-hint govuk-!-margin-left-6" data-why-not>You need/);
    expect(filesForm).not.toContain("calls_2026.csv");
  });

  it("CN8: another unit's draft, an unknown one and a case not theirs are one sentence, alike byte for byte, naming nothing", async () => {
    const sentence = "Connect is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
    const w = await make({}, { "rcp-other": draft({ recipe_id: "rcp-other", label: "Other unit's calls", owning_unit: "unit-9" }) });
    const other = await w.get(`${PAGE}&pipeline=rcp-other`);
    const unknown = await w.get(`${PAGE}&pipeline=rcp-none`);
    expect([other.status, placeOf(other.text)]).toEqual([unknown.status, placeOf(unknown.text)]);
    expect(other.status).toBe(404);
    expect(textOf(placeOf(other.text))).toBe(sentence);
    expect(other.text).not.toContain("Other unit");
    const odd = await w.get(`${PAGE}&pipeline=../x`);
    expect([odd.status, placeOf(odd.text)]).toEqual([404, placeOf(unknown.text)]);
    // Catch-up, 29 November 2026 (kind 2): an id of dots alone passed the id check, and `v1()` leaves dots as they are, so
    // `…/ingest/recipes/..` was asked, which a URL resolves to `…/ingest/`, a path outside the pipeline's own. It is an unknown id.
    for (const dots of ["..", "."]) {
      const before = w.conduit.calls.length;
      const res = await w.get(`${PAGE}&pipeline=${dots}`);
      expect([res.status, placeOf(res.text)], dots).toEqual([404, placeOf(unknown.text)]);
      expect(w.conduit.calls.slice(before).filter((c) => /\/recipes\/\.{1,2}(\/|$)/.test(c.path) || /\/ingest\/?$/.test(c.path)), dots).toEqual([]);
    }
    // A case not theirs: the listing's gate refuses, and no file of it is named.
    const notTheirs = await make({ cases: [caseRow({ id: "case-other" })] });
    const res = await notTheirs.get(PAGE);
    expect([403, 404]).toContain(res.status);
    expect(res.text).not.toContain("calls_2026.csv");
    // A forged save to another unit's draft: refused as none.
    const forged = await post(w, { ...FORM, pipeline: "rcp-other" });
    expect(forged.status).toBe(404);
    expect(textOf(placeOf(forged.text))).toBe("Saving the draft is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
  });

  it("CN9: a composite case's refusal is said in its words, with no form after it", async () => {
    const w = await make({ datasetKind: "composite" });
    const res = await post(w, FORM);
    expect(res.status).toBe(409);
    expect(summaryOf(res.text)).toContain("which is read-only for now");
    expect(placeOf(res.text)).not.toContain("<form");
  });

  it("CN11: a file from the person's computer is streamed through the shared translation to the route, then chosen as the source", async () => {
    // One translation: the page calls `translateFormUpload` and reads no multipart body of its own (GG3e's DR36, for this page).
    const source = readFileSync(new URL("../../server/connectUpload.ts", import.meta.url), "utf8");
    expect(source).toMatch(/translateFormUpload\(/);
    expect(source).not.toMatch(/readMultipart\(|readUploadForm\(|const UPLOAD_ROUTES\b/);
    const w = await make();
    const form = placeOf((await w.get(PAGE)).text);
    expect(form).toContain(`<form method="post" action="/studio/connect?case=${CASE_ID}" enctype="multipart/form-data" novalidate>\n<input type="hidden" name="_csrf"`);
    const data = Buffer.from("caller,called_at\n07700 900123,2026-01-04T10:00:00Z\n".repeat(20));
    const res = await upload(w, [{ name: "_csrf", value: w.signed.csrf }, { name: "file", filename: "calls_upload.csv", data }]);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(PAGE);
    // The route received the file's bytes, exactly: the form's envelope taken off, nothing held back or added.
    expect(connectWorldOf(w.me).received).toEqual([data.toString("utf8")]);
    const call = w.conduit.calls.find((c) => c.method === "POST" && c.path.endsWith("/ingest/source-files"));
    expect(call?.path).toBe(`/v1/investigations/${CASE_ID}/ingest/source-files`);
    const page = await w.get(PAGE);
    expect(bannerOf(page.text)).toBe("Uploaded calls_upload.csv: it is chosen below as where the data is. Save to keep it.");
    expect(page.text).toMatch(/name="source_file" type="radio" value="ingest\/uploaded\/calls_upload.csv" checked/);
    // The token not first: refused before a byte of the file is read, and nothing sent.
    const late = await upload(w, [{ name: "file", filename: "late.csv", data }, { name: "_csrf", value: w.signed.csrf }]);
    expect(late.status).toBe(403);
    expect(connectWorldOf(w.me).received).toHaveLength(1);
  });

  it("CN12: an upload the route refuses is its own sentence on the form, and nothing is kept", async () => {
    const w = await make();
    connectWorldOf(w.me).cap = 64;
    const big = await upload(w, [{ name: "_csrf", value: w.signed.csrf }, { name: "file", filename: "big.csv", data: Buffer.alloc(200, 0x61) }]);
    expect(big.status).toBe(413);
    expect(summaryOf(big.text)).toBe(UPLOAD_REFUSALS.tooLarge(64));
    const badName = await upload(w, [{ name: "_csrf", value: w.signed.csrf }, { name: "file", filename: ".hidden.csv", data: Buffer.from("a") }]);
    expect([badName.status, summaryOf(badName.text)]).toEqual([400, UPLOAD_REFUSALS.badName]);
    const kind = await upload(w, [{ name: "_csrf", value: w.signed.csrf }, { name: "file", filename: "calls.exe", data: Buffer.from("a") }]);
    expect([kind.status, summaryOf(kind.text)]).toEqual([415, UPLOAD_REFUSALS.type]);
    const again = await upload(w, [{ name: "_csrf", value: w.signed.csrf }, { name: "file", filename: "calls_2026.csv", data: Buffer.from("a") }]);
    expect([again.status, summaryOf(again.text)]).toEqual([409, UPLOAD_REFUSALS.exists]);
    expect(connectWorldOf(w.me).files.map((f) => f.source_location)).toEqual(FILES.map((f) => f.source_location));
    // Without the right to add files the upload is refused by the route and said; the control is a disabled button with its reason.
    const noRight = await make({ rights: ALL_RIGHTS.filter((r) => r !== "add_ingest_files") });
    expect(placeOf((await noRight.get(PAGE)).text)).toMatch(/<button type="submit" class="govuk-button" disabled aria-describedby="why-connect-upload">Upload the file<\/button>/);
    const forged = await upload(noRight, [{ name: "_csrf", value: noRight.signed.csrf }, { name: "file", filename: "f.csv", data: Buffer.from("a") }]);
    expect(forged.status).toBe(403);
    expect(textOf(placeOf(forged.text))).toBe("Uploading the file is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
  });

  it("CN10: a save without its anti-forgery token is refused, and nothing is sent", async () => {
    const w = await make();
    expect((await post(w, FORM, false)).status).toBe(403);
    expect(writes(w)).toHaveLength(0);
  });
});
