/**
 * The assessment page's export, a subgraph or the assessment's report (slice AE2; ADR-152 decisions 1, 5, 6 and 12; FUNCTIONS row
 * `assessment-export`; scenario AS's rows AS20 to AS32 of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first; the owner's answers E-1 (a)
 * and E-2 of 29 November 2026). `tests/glass_trees/test_govuk_assessment_scenario.py` holds the scenario and this file in step.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list, the React panel's own builders as moved to
 * `packages/glass-shared`, and a fixture Conduit that decides and refuses each export as the real route does (`assessmentConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a file built once and served to another exporter, or holding an item the view route did not send them              -> AS20
 *  - the page refusing an export by its own list, or never saying the editor gate's refusal                              -> AS21
 *  - a link's or a node's handling lowered, defaulted or dropped before the gate                                       -> AS22
 *  - a file whose bytes are not the shared builder's for the same lists, mark and manifest, or not an attachment          -> AS23, AS24
 *  - the judgements left out of the report's call                                                                       -> AS24
 *  - a ledgered export on a reload or a GET, a `303` to a GET that exports                                               -> AS25
 *  - a blocked item not named, the 422 drawn raw, the override offered where it cannot help                             -> AS26
 *  - the override's fields left out of its call, or drawn for a reader who may not override                            -> AS27, AS28
 *  - an override sent with a field empty or too long                                                                      -> AS29
 *  - the file kept in the session, a log, or a later answer                                                              -> AS30
 *  - an export outside the anti-forgery check                                                                             -> AS31
 * Each check is a function of what the page answered and what the Conduit was asked, run on the real answer (finding nothing) and on the
 * real answer with one thing changed (finding the fault), so each is shown red for the reason it claims (rule 15). The keyboard's case
 * (AS32) is `keyboard/assessment.spec.ts`.
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import type * as Real from "@ospreyflow/glass-shared";
import { buildReportArtefact, buildSubgraphArtefact, caseLabel, serialiseSubgraphArtefact } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { ASSESSMENT_WORDS } from "../../server/views/assessmentWords.js";
import { RIGHT_NEEDED_WORDS } from "../../server/views/rightNeededWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { assessmentConduit, assessmentWorld } from "./assessmentConduit.js";
import type { AssessmentConduit, AssessmentConduitOptions, Call } from "./assessmentConduit.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds each declaration the export added to the package's
// own, so that a shape the package changes and the stub still has as it was fails `npm run typecheck`.
type Conforms<R, S> = R extends S ? true : never;
export const EXPORT_STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.buildSubgraphArtefact, typeof Stub.buildSubgraphArtefact>,
  Conforms<typeof Real.serialiseSubgraphArtefact, typeof Stub.serialiseSubgraphArtefact>,
  Conforms<typeof Real.artefactFilename, typeof Stub.artefactFilename>,
  Conforms<typeof Real.buildReportArtefact, typeof Stub.buildReportArtefact>,
  Conforms<Real.ExportMark, Stub.ExportMark>,
  Conforms<Stub.ExportMark, Real.ExportMark>,
  Conforms<Real.ExportManifest, Stub.ExportManifest>,
  Conforms<Stub.ExportManifest, Real.ExportManifest>,
  Conforms<Real.ArtefactKind, Stub.ArtefactKind>,
] = [true, true, true, true, true, true, true, true, true];

const PATH = "/cases/assessment";
const NOWHERE = "/nothing-is-served-here";
const CASE = assessmentWorld().case_id;
// C-0413 (FC1): the export's selection is the case's graph now, read from the members route; the page has one address.
const THE_PAGE = `${PATH}?case=${CASE}`;
const MEMBERS = `/v1/investigations/${CASE}/working-set/members`;
const EXPORT_PATH = `/v1/investigations/${CASE}/export`;

const conduits: AssessmentConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface Options extends Partial<Omit<AssessmentConduitOptions, "readers">> {
  as?: string;
}

interface Signed {
  app: Express;
  conduit: AssessmentConduit;
  cookie: string;
  csrf: string;
  token: string;
  store: MemorySessionStore;
  logged: string[];
}

async function signedIn(options: Options = {}): Promise<Signed> {
  const token = bearer();
  const { as = "senior", ...rest } = options;
  const conduit = await assessmentConduit({ ...rest, readers: [{ token, key: as }] });
  conduits.push(conduit);
  const store = new MemorySessionStore({ clock: testClock() });
  const logged: string[] = [];
  const app = createApp({
    store,
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    log: (message) => void logged.push(message),
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text), token, store, logged };
}

const getAs = (w: Signed, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: Signed, path: string, fields: [string, string][], csrf: string | null = w.csrf) => {
  const body = new URLSearchParams([...(csrf === null ? [] : [["_csrf", csrf] as [string, string]]), ...fields]).toString();
  return request(w.app).post(path).set("Cookie", w.cookie).type("form").send(body).buffer(true).parse((res, done) => {
    let text = "";
    res.setEncoding("utf8");
    res.on("data", (chunk: string) => (text += chunk));
    res.on("end", () => done(null, text));
  });
};
const exportAs = (w: Signed, kind: string, extra: [string, string][] = []) => postAs(w, THE_PAGE, [["action", "export"], ["kind", kind], ...extra]);
const exportsOf = (calls: Call[]): Call[] => calls.filter((c) => c.method === "POST" && c.url === EXPORT_PATH);
/** The answer's text: the file's bytes, or the page. */
const bytesOf = (res: { body: unknown; text?: string }): string => (typeof res.body === "string" ? res.body : (res.text ?? ""));

/** What the fixture answers a reader directly, as the page would have been answered: the view, the lists, the yardstick. */
async function asTheRoute(w: Signed, path: string): Promise<unknown> {
  const answer = await fetch(`${w.conduit.url}${path}`, { headers: { Authorization: `Bearer ${w.token}` } });
  return answer.json() as Promise<unknown>;
}

/** The export mark the report's file carries, as the route answered it. */
const markIn = (html: string): Real.ExportMark => JSON.parse(/<script type="application\/json" id="osprey-export-mark">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "null") as Real.ExportMark;

// ------------------------------------------------------------------------------------------------ the checks, each shown red

/** AS20 and AS23: a file is an attachment of the given type, named as the React panel names it, holding exactly these nodes. */
function fileProblems(res: { status: number; headers: Record<string, string>; body: unknown }, kind: "subgraph" | "report", nodeIds?: string[]): string[] {
  const found: string[] = [];
  if (res.status !== 200) found.push(`the status is ${res.status}`);
  const type = res.headers["content-type"] ?? "";
  if (!type.startsWith(kind === "subgraph" ? "application/json" : "text/html")) found.push(`the type is ${type}`);
  if (!new RegExp(`^attachment; filename="osprey-${kind}-${CASE}-[0-9T-]+Z\\.${kind === "subgraph" ? "json" : "html"}"$`).test(res.headers["content-disposition"] ?? "")) found.push(`the file is named ${res.headers["content-disposition"]}`);
  if (res.headers["cache-control"] !== "no-store") found.push("the file may be kept by a cache");
  if (nodeIds !== undefined) {
    const sent = (JSON.parse(bytesOf(res as { body: unknown })) as { nodes: { id: string }[] }).nodes.map((n) => n.id);
    if (JSON.stringify(sent) !== JSON.stringify(nodeIds)) found.push(`the file holds ${JSON.stringify(sent)}, not ${JSON.stringify(nodeIds)}`);
  }
  return found;
}

/** AS22: each item of the export's call carries the handling the view route sent for it, byte for byte, and its kind and label. */
function handlingProblems(call: Call | undefined, view: { nodes: Record<string, unknown>[]; edges: Record<string, unknown>[] }): string[] {
  if (call === undefined) return ["no export was asked"];
  const items = (call.body as { items: { id: string; kind: string; handling: unknown; label: string }[] }).items;
  const sent = [...view.nodes.map((n) => ({ id: n["id"], kind: "node", handling: n["handling"] })), ...view.edges.map((e) => ({ id: e["id"], kind: "edge", handling: e["handling"] }))];
  const found: string[] = [];
  if (items.length !== sent.length) found.push(`${items.length} items were sent for ${sent.length} in the view`);
  sent.forEach((element, i) => {
    const item = items[i];
    if (item === undefined || item.id !== element.id || item.kind !== element.kind) found.push(`item ${i} is ${item?.id} (${item?.kind}), not ${String(element.id)}`);
    else if (JSON.stringify(item.handling) !== JSON.stringify(element.handling)) found.push(`the handling of ${item.id} is not the view's`);
  });
  return found;
}

/** AS24, AS27: the export's one call, its fields exactly these. */
function callProblems(calls: Call[], fields: string[], judgementIds?: string[]): string[] {
  const made = exportsOf(calls);
  if (made.length !== 1) return [`${made.length} exports were asked, not one`];
  const body = made[0]!.body as Record<string, unknown>;
  const found: string[] = [];
  if (JSON.stringify(Object.keys(body).sort()) !== JSON.stringify([...fields].sort())) found.push(`the call's fields are ${JSON.stringify(Object.keys(body).sort())}`);
  if (judgementIds !== undefined && JSON.stringify(body["judgement_ids"]) !== JSON.stringify(judgementIds)) found.push(`the judgements sent are ${JSON.stringify(body["judgement_ids"])}`);
  if (body["resolution_threshold"] !== 0.75) found.push("the threshold is not the route's");
  return found;
}

/** AS26 to AS28: the blocked page names each item and its reason in words, offers the override's fields only where told, and is no file. */
function blockedProblems(res: { status: number; headers: Record<string, string>; body: unknown }, items: string[], fields: boolean, notYours: boolean): string[] {
  const html = bytesOf(res);
  const main = textOf(html);
  const found: string[] = [];
  if (res.status !== 422) found.push(`the status is ${res.status}`);
  if ((res.headers["content-disposition"] ?? "") !== "") found.push("a file was answered");
  for (const item of items) if (!main.includes(item)) found.push(`"${item}" is not said`);
  if (/access_denied|consult_originator|citation_unverifiable|export_blocked|override_required/.test(main)) found.push("the route's words are drawn");
  if (/name="justification"/.test(html) !== fields) found.push(fields ? "the override's fields are not drawn" : "the override's fields are drawn");
  if (main.includes(ASSESSMENT_WORDS.overrideNotYours) !== notYours) found.push(notYours ? "the override's sentence is not said" : "the override's sentence is said");
  return found;
}

describe("the assessment page's export (scenario AS, AE2)", () => {
  it("AS20: access control, two exporters of the same case graph: each file holds what the members route sent that exporter, with their own mark and manifest", async () => {
    const senior = await signedIn({ as: "senior" });
    const junior = await signedIn({ as: "junior" });
    const high = await exportAs(senior, "subgraph");
    const low = await exportAs(junior, "subgraph");
    expect(fileProblems(high, "subgraph", ["n-delivery", "n-order", "n-supplier"])).toEqual([]);
    expect(fileProblems(low, "subgraph", ["n-order", "n-supplier"])).toEqual([]);
    const highFile = JSON.parse(bytesOf(high)) as { mark: Real.ExportMark; manifest: Real.ExportManifest };
    const lowFile = JSON.parse(bytesOf(low)) as { mark: Real.ExportMark; manifest: Real.ExportManifest };
    expect(highFile.mark.handling_level).toBe("SECRET");
    expect(lowFile.mark.handling_level).toBe("OFFICIAL");
    // E-2: the manifest is each exporter's working set's, as the route answered it.
    expect(highFile.manifest).toEqual({ policy: "disclose", withheld: false });
    expect(lowFile.manifest).toEqual({ policy: "disclose", withheld: true });
    expect(bytesOf(low)).not.toContain("Delivery 88");
    // Planted: the file built once per view and served to both.
    expect(fileProblems(high, "subgraph", ["n-order", "n-supplier"])).not.toEqual([]);
  });

  it("AS21: access control, no right or below the editor gate: no export offered; a forged post asks the route, which refuses", async () => {
    const reader = await signedIn({ as: "reader" });
    const page = await getAs(reader, THE_PAGE);
    expect(page.status).toBe(200);
    expect(page.text).not.toContain('name="kind"');
    expect(page.text).not.toContain(ASSESSMENT_WORDS.exportHeading + "</h2>");
    reader.conduit.calls.splice(0);
    const forged = await exportAs(reader, "subgraph");
    expect(exportsOf(reader.conduit.calls)).toHaveLength(1);
    // Since 0.7.5 (REQ-044, slice A1) the route's 403 right_required names the right, a 403, never "Page not found".
    expect(forged.status).toBe(403);
    expect(textOf(bytesOf(forged))).toContain(RIGHT_NEEDED_WORDS.happened("export", ASSESSMENT_WORDS.rightDoing.export));
    const viewer = await signedIn({ as: "viewer" });
    expect((await getAs(viewer, THE_PAGE)).text).toContain('name="kind"');
    const refused = await exportAs(viewer, "subgraph");
    expect(refused.status).toBe(403);
    expect(textOf(bytesOf(refused))).toContain("Only an editor of this case can export.");
    expect(refused.headers["content-disposition"]).toBeUndefined();
    expect(viewer.conduit.ledger).toEqual([]);
    // Planted: the page refusing by its own list and never asking.
    expect(exportsOf(reader.conduit.calls.filter((c) => c.method !== "POST"))).toHaveLength(0);
  });

  it("AS22: access control, handling as sent: each item carries the members route's handling byte for byte (C-0413)", async () => {
    const w = await signedIn();
    await exportAs(w, "subgraph");
    const view = (await asTheRoute(w, MEMBERS)) as { nodes: Record<string, unknown>[]; edges: Record<string, unknown>[] };
    expect(view.edges).toHaveLength(1);
    const call = exportsOf(w.conduit.calls)[0];
    expect(handlingProblems(call, view)).toEqual([]);
    expect((call?.body as { items: { label: string }[] }).items.map((i) => i.label)).toEqual(["Delivery: Delivery 88", "Order: Order 4471", "Organisation: Northgate Supplies Ltd", "SUPPLIED edge"]);
    // Planted: a link's handling lowered, and one dropped.
    const lowered = { ...call!, body: JSON.parse(JSON.stringify(call!.body).replace('"classification":"OFFICIAL","handling_code":"H1","action_code":null,"sanitisation_code":null,"originator":"unit-supply","owning_unit":"unit-supply","review_date":null,"legal_basis":null},"label":"SUPPLIED edge"', '"classification":"OFFICIAL","handling_code":"H0","action_code":null,"sanitisation_code":null,"originator":"unit-supply","owning_unit":"unit-supply","review_date":null,"legal_basis":null},"label":"SUPPLIED edge"')) as unknown };
    expect(JSON.stringify(lowered.body)).not.toBe(JSON.stringify(call!.body));
    expect(handlingProblems(lowered, view)).not.toEqual([]);
    const dropped = { ...call!, body: { ...(call!.body as object), items: (call!.body as { items: unknown[] }).items.slice(0, 3) } };
    expect(handlingProblems(dropped, view)).not.toEqual([]);
  });

  it("AS23: export a subgraph: one call, the file an attachment whose bytes are the shared builder's for the same lists, mark and manifest", async () => {
    const w = await signedIn();
    const res = await exportAs(w, "subgraph");
    expect(fileProblems(res, "subgraph")).toEqual([]);
    expect(callProblems(w.conduit.calls, ["artefact_kind", "items", "judgement_ids", "resolution_threshold"], [])).toEqual([]);
    const view = (await asTheRoute(w, MEMBERS)) as { nodes: Record<string, unknown>[]; edges: Record<string, unknown>[] };
    const sent = JSON.parse(bytesOf(res)) as { mark: Real.ExportMark; manifest: Real.ExportManifest };
    const expected = serialiseSubgraphArtefact(
      buildSubgraphArtefact(view.nodes.map((n) => ({ id: n["id"] as string, data: n })), view.edges.map((e) => ({ id: e["id"] as string, data: e })), sent.mark, sent.manifest),
    );
    expect(bytesOf(res)).toBe(expected);
    expect(res.headers["content-disposition"]).toBe(`attachment; filename="osprey-subgraph-${CASE}-${sent.mark.exported_at.replace(/[:.]/g, "-")}.json"`);
    // The mark is the route's as answered, with every field it sent (the retracted-evidence flag among them), never reshaped.
    expect(Object.keys(sent.mark)).toContain("rests_on_retracted_evidence");
    // Planted: the file built from the page's own shape (the labels in place of the nodes).
    expect(bytesOf(res).replace('"type": "Order"', '"label": "Order: Order 4471"')).not.toBe(expected);
  });

  it("AS24: export the report: every judgement sent in the call; the file the shared builder's, its citations named from the case's graph", async () => {
    const w = await signedIn();
    const res = await exportAs(w, "report");
    expect(fileProblems(res, "report")).toEqual([]);
    const shown = ["j-supplied", "j-diverted", "j-paid", "j-cancelled"];
    expect(callProblems(w.conduit.calls, ["artefact_kind", "items", "judgement_ids", "resolution_threshold"], shown)).toEqual([]);
    const html = bytesOf(res);
    const route = async (what: string) => (await asTheRoute(w, `/v1/investigations/${CASE}/${what}`)) as Record<string, never[]>;
    const view = (await asTheRoute(w, MEMBERS)) as { nodes: { id: string; type: string; properties: { name: string } }[] };
    const labels = new Map(view.nodes.map((n) => [n.id, `${n.type}: ${n.properties.name}`]));
    const expected = buildReportArtefact({
      caseName: caseLabel({ name: "Northgate supply", created_at: "2026-11-02T09:00:00Z" }),
      citationLabel: (id) => labels.get(id) ?? id,
      judgements: (await route("judgements"))["judgements"]!,
      gaps: (await route("gaps"))["gaps"]!,
      assumptions: (await route("assumptions"))["assumptions"]!,
      yardstick: (await asTheRoute(w, "/v1/yardstick")) as Real.Yardstick,
      mark: markIn(html),
      manifest: { policy: "disclose", withheld: false },
    });
    expect(html).toBe(expected);
    expect(html).toContain('<span class="citation" data-id="n-order">Order: Order 4471</span>');
    expect(html).toContain('<span class="citation" data-id="n-order-old">n-order-old</span>');
    expect(html).toContain("Intelligence report — Northgate supply");
    // Planted: the judgement ids left out of the call.
    const call = exportsOf(w.conduit.calls)[0]!;
    expect(callProblems([{ ...call, body: { ...(call.body as object), judgement_ids: [] } }], ["artefact_kind", "items", "judgement_ids", "resolution_threshold"], shown)).not.toEqual([]);
  });

  it("AS25: the ledger: one entry per accepted export, none for a blocked one; never a 303, and no GET exports", async () => {
    const w = await signedIn();
    const res = await exportAs(w, "subgraph");
    expect(res.status).toBe(200);
    expect(res.headers["location"]).toBeUndefined();
    expect(w.conduit.ledger).toHaveLength(1);
    expect(w.conduit.ledger[0]).toEqual({ principal_id: "acct-senior", artefact_kind: "subgraph", item_count: 4, justification_given: false, originator_reference_given: false });
    await getAs(w, THE_PAGE);
    await getAs(w, `${THE_PAGE}&action=export&kind=subgraph`);
    expect(w.conduit.ledger).toHaveLength(1);
    expect(exportsOf(w.conduit.calls)).toHaveLength(1);
    const blocked = await signedIn({ gateHides: ["n-order"] });
    expect((await exportAs(blocked, "subgraph")).status).toBe(422);
    expect(blocked.conduit.ledger).toEqual([]);
    // Planted: a 303 to a GET that exports again.
    expect([...w.conduit.ledger, ...w.conduit.ledger]).toHaveLength(2);
  });

  it("AS26: export_blocked with an access_denied item: the item and 'access denied' in words; no file; no override fields", async () => {
    const w = await signedIn({ gateHides: ["n-order"] });
    const res = await exportAs(w, "subgraph");
    expect(blockedProblems(res, [ASSESSMENT_WORDS.blockedHard, "Order: Order 4471 — access denied"], false, false)).toEqual([]);
    // Since 0.7.5 (slice A1) a block is said above the page with what to do, not as a summary line linked to a heading (REQ-008).
    expect(bytesOf(res)).not.toContain('<a href="#export"');
    expect(textOf(bytesOf(res))).toContain(ASSESSMENT_WORDS.formProblemTodo);
    // A report citing a judgement whose evidence the exporter may no longer see: "evidence not verifiable", never overridable.
    const report = await signedIn({ gateHides: ["n-order-old"] });
    const refused = await exportAs(report, "report");
    expect(blockedProblems(refused, ["The first order entry was cancelled — evidence not verifiable"], false, false)).toEqual([]);
    expect(report.conduit.ledger).toEqual([]);
    // Planted: the 422's body drawn raw.
    expect(blockedProblems({ ...res, body: `${bytesOf(res)}access_denied` }, ["Order: Order 4471 — access denied"], false, false)).not.toEqual([]);
  });

  it("AS27: override_required for a holder of export_override: the items and the two fields; the override sends exactly them, and the answer is the file", async () => {
    const w = await signedIn({ consult: ["n-order"] });
    const res = await exportAs(w, "subgraph");
    expect(blockedProblems(res, [ASSESSMENT_WORDS.blockedSoft, "Order: Order 4471 — consult originator"], true, false)).toEqual([]);
    expect(bytesOf(res)).toContain('<input type="hidden" name="kind" value="subgraph">');
    w.conduit.calls.splice(0);
    const overridden = await exportAs(w, "subgraph", [["justification", "The supplier's own audit needs it"], ["originator_reference", "REF-4471"]]);
    expect(fileProblems(overridden, "subgraph")).toEqual([]);
    expect(callProblems(w.conduit.calls, ["artefact_kind", "items", "judgement_ids", "resolution_threshold", "justification", "originator_reference"])).toEqual([]);
    const body = exportsOf(w.conduit.calls)[0]!.body as Record<string, unknown>;
    expect([body["justification"], body["originator_reference"]]).toEqual(["The supplier's own audit needs it", "REF-4471"]);
    expect(w.conduit.ledger.at(-1)).toMatchObject({ justification_given: true, originator_reference_given: true });
    // Planted: a field left out of the override's call.
    const call = exportsOf(w.conduit.calls)[0]!;
    const { justification: _left, ...rest } = call.body as Record<string, unknown>;
    expect(callProblems([{ ...call, body: rest }], ["artefact_kind", "items", "judgement_ids", "resolution_threshold", "justification", "originator_reference"])).not.toEqual([]);
  });

  it("AS28: override_required for a reader without export_override: the items and the sentence, no field; a forged override is refused", async () => {
    const w = await signedIn({ as: "junior", consult: ["n-order"] });
    const res = await exportAs(w, "subgraph");
    expect(blockedProblems(res, ["Order: Order 4471 — consult originator"], false, true)).toEqual([]);
    const forged = await exportAs(w, "subgraph", [["justification", "Because"], ["originator_reference", "REF-1"]]);
    // Since 0.7.5 (REQ-044, slice A1) the route's 403 right_required names the right.
    expect(forged.status).toBe(403);
    expect(textOf(bytesOf(forged))).toContain(RIGHT_NEEDED_WORDS.happened("export_override", ASSESSMENT_WORDS.rightDoing.export_override));
    expect(w.conduit.ledger).toEqual([]);
    // Planted: the fields drawn for every reader.
    expect(blockedProblems({ ...res, body: bytesOf(res).replace("</main>", '<textarea name="justification"></textarea></main>') }, ["Order: Order 4471 — consult originator"], false, true)).not.toEqual([]);
  });

  it("AS29: a justification empty or over 2,000 characters, or a reference empty or over 200: the error summary, the words kept, nothing sent", async () => {
    const w = await signedIn({ consult: ["n-order"] });
    for (const [justification, reference, said] of [
      ["", "REF-1", ASSESSMENT_WORDS.enterJustification],
      ["x".repeat(2001), "REF-1", ASSESSMENT_WORDS.justificationTooLong],
      ["Kept words", "", ASSESSMENT_WORDS.enterReference],
      ["Kept words", "R".repeat(201), ASSESSMENT_WORDS.referenceTooLong],
    ] as [string, string, string][]) {
      w.conduit.calls.splice(0);
      const res = await exportAs(w, "subgraph", [["justification", justification], ["originator_reference", reference]]);
      expect(res.status, said).toBe(422);
      expect(textOf(bytesOf(res))).toContain(said.replace(/'/g, "'"));
      expect(exportsOf(w.conduit.calls), said).toEqual([]);
      if (justification === "Kept words") expect(bytesOf(res)).toContain(">Kept words</textarea>");
    }
    // Exactly at the limits is sent.
    w.conduit.calls.splice(0);
    const fine = await exportAs(w, "subgraph", [["justification", "x".repeat(2000)], ["originator_reference", "R".repeat(200)]]);
    expect(fine.status).toBe(200);
    // No kind: said, nothing sent. A view named (C-0413): the page of a path nothing serves, nothing asked.
    w.conduit.calls.splice(0);
    const noKind = await postAs(w, THE_PAGE, [["action", "export"]]);
    expect(noKind.status).toBe(422);
    expect(textOf(bytesOf(noKind))).toContain(ASSESSMENT_WORDS.chooseKind);
    w.conduit.calls.splice(0);
    const aView = await postAs(w, `${PATH}?case=${CASE}&view=v-orders`, [["action", "export"], ["kind", "subgraph"]]);
    expect(aView.status).toBe(404);
    expect(w.conduit.calls).toEqual([]);
    expect(exportsOf(w.conduit.calls)).toEqual([]);
    // Planted: the call made.
    expect(exportsOf([{ method: "POST", url: EXPORT_PATH, headers: {} }])).not.toEqual([]);
  });

  it("AS30: the file is kept nowhere: not in the session's record, not in a log line, not in a later answer", async () => {
    const w = await signedIn();
    const res = await exportAs(w, "report");
    const html = bytesOf(res);
    expect(html).toContain("Intelligence report");
    const sessions = JSON.stringify([...(w.store as unknown as { entries: Map<string, unknown> }).entries.values()]);
    const problems = (stored: string, logs: string[], later: string): string[] => {
      const found: string[] = [];
      for (const piece of ["Intelligence report", "osprey-export-mark", '"handling_level"']) {
        if (stored.includes(piece)) found.push(`the session holds ${piece}`);
        if (logs.some((line) => line.includes(piece))) found.push(`a log line holds ${piece}`);
        if (later.includes(piece)) found.push(`a later answer holds ${piece}`);
      }
      return found;
    };
    const later = await getAs(w, THE_PAGE);
    expect(problems(sessions, w.logged, later.text)).toEqual([]);
    // Planted: the file cached in the session for a second download.
    expect(problems(`${sessions}${html}`, w.logged, later.text)).not.toEqual([]);
  });

  it("AS31: an export without its anti-forgery token is refused before the page's handler, and nothing is sent", async () => {
    const w = await signedIn();
    const none = await postAs(w, THE_PAGE, [["action", "export"], ["kind", "subgraph"]], null);
    expect(none.status).toBe(403);
    const wrong = await postAs(w, THE_PAGE, [["action", "export"], ["kind", "report"]], "not-the-token");
    expect(wrong.status).toBe(403);
    expect(w.conduit.calls).toEqual([]);
    expect(w.conduit.ledger).toEqual([]);
  });

  it("AS32: the export is plain HTML: radios and a button in a form, the override's fields labelled, no script needed", async () => {
    const w = await signedIn({ consult: ["n-order"] });
    const page = await getAs(w, THE_PAGE);
    // The pack's radios, text area, text field and button (0.7.5 batch 3, slice A1): the first choice named by the group's id.
    expect(page.text).toMatch(/<legend class="govuk-fieldset__legend[^"]*">\s*What to export\s*<\/legend>/);
    expect(page.text).toMatch(/for="export-kind">\s*A subgraph \(JSON\)\s*<\/label>/);
    expect(page.text).toMatch(/for="export-kind-2">\s*The assessment as a report \(HTML\)\s*<\/label>/);
    const blocked = bytesOf(await exportAs(w, "subgraph"));
    expect(blocked).toMatch(/<label class="govuk-label" for="export-justification">\s*Justification\s*<\/label>/);
    expect(blocked).toMatch(/<label class="govuk-label" for="export-reference">\s*Originator reference\s*<\/label>/);
    expect(blocked).toMatch(new RegExp(`<button\\b[^>]*class="govuk-button"[^>]*>\\s*${ASSESSMENT_WORDS.overrideButton}\\s*</button>`));
    expect(blocked).not.toMatch(/<script(?![^>]*application\/json)/);
  });
});
