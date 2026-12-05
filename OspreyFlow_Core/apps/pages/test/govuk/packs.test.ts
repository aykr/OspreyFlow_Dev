/**
 * Packs as a GOV.UK page: the case's packs, making one, and a working pack's items read in order by kind (slice GR5a1; ADR-152
 * decisions 5, 6, 7, 10 and 12; FUNCTIONS row `reports-packs`; scenario PK of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first).
 * `tests/glass_trees/test_govuk_packs_scenario.py` holds the scenario and this file in step: each case's id is a row of the scenario.
 *
 * The Conduit is the golden Conduit over the pack routes' goldens (`pack-routes`, written by the real routes run in process:
 * `tests/glass_trees/page_goldens/pack_routes.py`): it answers only what the real route answered, a write only for the body it was
 * sent, and a miss fails the case (rule 15).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the case's packs out of the order sent, or a title that is not a link to its pack                               -> PK1
 *  - no packs drawn as an empty table                                                                                -> PK2
 *  - a make that sends more than the title, or lands anywhere but the new pack                                       -> PK3
 *  - a title out of bounds sent to the Conduit, or its refusal shown raw                                             -> PK4
 *  - a pack's items drawn out of the order sent, or grouped by kind                                                  -> PK5
 *  - an alert whose match no person confirmed drawn without saying so (rule 5)                                       -> PK6
 *  - a withheld item said with a count or a place, or not said (rule 4)                                              -> PK7
 *  - a refusal of the pack's read said in words, or other than the unknown path's page                               -> PK8
 *  - two readers given one list (rule 4)                                                                             -> PK9
 *  - a Viewer's refusal of the make drawn as the unknown path's page                                                  -> PK10
 *  - a make with no anti-forgery token reaching the Conduit                                                          -> PK11
 *  - a body missing a required field drawn in part                                                                   -> PK12
 *  - a field neither drawn nor named as left out, or an id drawn                                                     -> PK13
 *  - the trends shown together page changed by this part                                                             -> PK14
 *  - Create pack or a pack's link out of the keyboard's order                                                        -> PK15
 *  - a make or a read that needs a script                                                                            -> PK16
 *  - each check above passing for the real page with one thing changed                                               -> PK17
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { WITHHELD_ITEMS_SENTENCE } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { NOT_FOUND } from "../../server/views/notFoundWords.js";
import { PACKS_WORDS } from "../../server/views/packsWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { goldenConduit, goldenOf } from "../support/goldenConduit.js";
import type { GoldenConduit, GoldenReader, Seen } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { reportTabStops } from "../support/placeTree.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

// ------------------------------------------------------------------------------------------------ the world

const CASE = "case-estuary";
const QUIET = "case-quiet";
const OTHER = "case-moorland";
const ROUTE = "pack-routes";
const READERS: GoldenReader[] = ["official-editor", "secret-editor", "official-viewer", "reports-reader", "outsider", "no-right"];
const list = (caseId = CASE): string => `/packs?case=${caseId}`;
const packPage = (pack: string, caseId = CASE): string => `/packs?case=${caseId}&pack=${pack}`;
const listPath = (caseId = CASE): string => `/v1/investigations/${caseId}/packs`;
const readPath = (pack: string, caseId = CASE): string => `${listPath(caseId)}/${pack}`;

function appFor(conduit: { url: string }, token: string): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: () => undefined,
  });
}

interface Visit {
  conduit: GoldenConduit;
  csrf: string;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
  post(path: string, form: Record<string, string>): ReturnType<ReturnType<typeof request>["post"]>;
}

const goldens: GoldenConduit[] = [];
afterEach(async () => {
  const misses = goldens.flatMap((g) => g.misses.map((seen) => `${seen.method} ${seen.path} ${seen.body}`));
  while (goldens.length > 0) await goldens.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

async function visit(reader: GoldenReader = "official-editor"): Promise<Visit> {
  const conduit = await goldenConduit(ROUTE, Object.fromEntries(READERS.map((r) => [r, bearer()])));
  goldens.push(conduit);
  const app = appFor(conduit, conduit.tokens[reader] as string);
  const signed = await signIn(app);
  // The sign-in's own Home render (FRM1: HM1 and the frame) is not the page's: neither its calls nor its misses are a case's.
  conduit.calls.splice(0);
  conduit.misses.splice(0);
  return {
    conduit,
    csrf: signed.csrf,
    get: (path) => request(app).get(path).set("Cookie", signed.cookie),
    post: (path, form) => request(app).post(path).set("Cookie", signed.cookie).type("form").send(form),
  };
}

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const attr = (tag: string, name: string): string | undefined => {
  const found = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  return found === undefined ? undefined : unescaped(found);
};

/** The list's rows: each title, where it links, and the other cells. */
function rowsOf(html: string): { title: string; href: string | undefined; cells: string[] }[] {
  const table = /<table\b[\s\S]*?<\/table>/.exec(mainOf(html))?.[0] ?? "";
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? "";
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => {
    const row = r[1] as string;
    const link = /<a\b([^>]*)>([\s\S]*?)<\/a>/.exec(row);
    return {
      title: unescaped(textOf(link?.[2] ?? "")),
      href: attr(link?.[1] ?? "", "href"),
      cells: [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((c) => unescaped(textOf(c[1] as string)).trim()),
    };
  });
}

/** Each item the pack page draws, in order: its kind (the section's class) and its words. */
function itemsOf(html: string): { kind: string; text: string }[] {
  return [...mainOf(html).matchAll(/<section\b[^>]*class="pack-item pack-item--([a-z]+)"[^>]*>([\s\S]*?)<\/section>/g)].map((m) => ({
    kind: m[1] as string,
    text: unescaped(textOf(m[2] as string)).replace(/\s+/g, " ").trim(),
  }));
}

const describeCall = (seen: Seen): string => `${seen.method} ${seen.path}${seen.body ? ` ${seen.body}` : ""}`;

// ------------------------------------------------------------------------------------------------ the generated types (PK12, PK13)

type Body = Record<string, unknown>;
const at = (body: Body, ...path: (string | number)[]): Body => path.reduce<unknown>((o, k) => (o as Record<string | number, unknown>)[k], body) as Body;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function fieldsOf(name: string): { field: string; required: boolean }[] {
  const text = read(CORE, "packages", "schemas", "generated", "PackDraft.ts");
  const found = new RegExp(`export interface ${name} \\{\\n([\\s\\S]*?)\\n\\}`).exec(text);
  if (!found) throw new Error(`PackDraft.ts has no interface ${name}`);
  return [...(found[1] as string).matchAll(/^  ([a-z_]+)(\??): /gm)].map((m) => ({ field: m[1] as string, required: m[2] !== "?" }));
}

/** The kinds pack as the real route sent it to the official editor: note, alert, trend, entity, assessment. */
const kindsBody = (): Body => clone(goldenOf(ROUTE, "kinds", "official-editor", "").body as Body);
const itemOfKind = (b: Body, kind: string): Body => (b["items"] as Body[]).find((i) => i["kind"] === kind) as Body;
const TYPES: { name: string; locate: (b: Body) => Body }[] = [
  { name: "PackDraft", locate: (b) => b },
  { name: "ReportPack", locate: (b) => at(b, "pack") },
  { name: "PackItem", locate: (b) => itemOfKind(b, "alert") },
  { name: "AssessmentSnapshot", locate: (b) => at(itemOfKind(b, "assessment"), "assessment") },
  { name: "EntitySnapshot", locate: (b) => at(itemOfKind(b, "entity"), "entity") },
  { name: "AlertSnapshot", locate: (b) => at(itemOfKind(b, "alert"), "alert") },
  { name: "AlertEntitySnapshot", locate: (b) => at(itemOfKind(b, "alert"), "alert", "entities", 0) },
  { name: "AlertLinkSnapshot", locate: (b) => at(itemOfKind(b, "alert"), "alert", "links", 0) },
  { name: "AlertTransactionSnapshot", locate: (b) => at(itemOfKind(b, "alert"), "alert", "transactions", 0) },
];

/** The scenario's "Left out, by field name" sentence, held here too (Core stands alone): `test_govuk_packs_scenario.py` holds them equal. */
const LEFT_OUT = [
  "ReportPack.id",
  "ReportPack.investigation_id",
  "ReportPack.created_by",
  "ReportPack.created_at",
  "ReportPack.updated_at",
  "PackItem.id",
  "PackItem.added_by",
  "PackItem.added_at",
  "PackItem.trend_id",
  "PackItem.replaced_at",
  "PackItem.replaced_by",
  "AssessmentSnapshot.judgement_id",
  "AssessmentSnapshot.author",
  "EntitySnapshot.node_id",
  "AlertSnapshot.alert_id",
  "AlertSnapshot.node_ids",
  "AlertEntitySnapshot.node_id",
  "AlertLinkSnapshot.edge_id",
];

/** For each drawn field, a change a reader would see (a list emptied, a word changed, a yes made no). */
const DRAWN: Record<string, (b: Body) => void> = {
  "PackDraft.pack": (b) => void (at(b, "pack")["title"] = "Another pack"),
  "PackDraft.items": (b) => void (b["items"] as unknown[]).reverse(),
  "PackDraft.withheld": (b) => void (b["withheld"] = false),
  "PackDraft.marking": (b) => void (b["marking"] = "SECRET"),
  "ReportPack.title": (b) => void (at(b, "pack")["title"] = "Another pack"),
  // GR5b: the versions are drawn, each with its number, day and who.
  "ReportPack.versions": (b) => void (at(b, "pack")["versions"] = [{ version: 1, published_at: "2026-11-03T15:00:00Z", published_by: "someone-synthetic", published_by_name: "Sam Synthetic" }]),
  "PackItem.kind": (b) => void (itemOfKind(b, "note")["kind"] = "entity"),
  "PackItem.marking": (b) => void (itemOfKind(b, "alert")["marking"] = "OFFICIAL-SENSITIVE"),
  "PackItem.trend": (b) => void (at(itemOfKind(b, "trend"), "trend", "definition")["title"] = "Another trend"),
  "PackItem.assessment": (b) => void (at(itemOfKind(b, "assessment"), "assessment")["statement"] = "Another statement."),
  "PackItem.entity": (b) => void (at(itemOfKind(b, "entity"), "entity")["name"] = "Another name"),
  "PackItem.note": (b) => void (itemOfKind(b, "note")["note"] = "Other words."),
  "PackItem.alert": (b) => void (at(itemOfKind(b, "alert"), "alert")["explanation"] = "Another explanation."),
  "AssessmentSnapshot.statement": (b) => void (at(itemOfKind(b, "assessment"), "assessment")["statement"] = "Another statement."),
  "AssessmentSnapshot.probability_band": (b) => void (at(itemOfKind(b, "assessment"), "assessment")["probability_band"] = "unlikely"),
  "AssessmentSnapshot.supporting": (b) => void (at(itemOfKind(b, "assessment"), "assessment")["supporting"] = []),
  "AssessmentSnapshot.contradicting": (b) => void (at(itemOfKind(b, "assessment"), "assessment")["contradicting"] = []),
  "AssessmentSnapshot.created_at": (b) => void (at(itemOfKind(b, "assessment"), "assessment")["created_at"] = "2026-09-01T10:00:00Z"),
  "EntitySnapshot.entity_type": (b) => void (at(itemOfKind(b, "entity"), "entity")["entity_type"] = "Vessel"),
  "EntitySnapshot.name": (b) => void (at(itemOfKind(b, "entity"), "entity")["name"] = "Another name"),
  "EntitySnapshot.caption": (b) => void (at(itemOfKind(b, "entity"), "entity")["caption"] = "Another caption."),
  "AlertSnapshot.kind": (b) => void (at(itemOfKind(b, "alert"), "alert")["kind"] = "hotlist"),
  "AlertSnapshot.typology": (b) => void (at(itemOfKind(b, "alert"), "alert")["typology"] = "rapid_movement"),
  "AlertSnapshot.severity": (b) => void (at(itemOfKind(b, "alert"), "alert")["severity"] = "low"),
  "AlertSnapshot.explanation": (b) => void (at(itemOfKind(b, "alert"), "alert")["explanation"] = "Another explanation."),
  "AlertSnapshot.hotlist_entry": (b) => void (at(itemOfKind(b, "alert"), "alert")["hotlist_entry"] = "07700 900123"),
  "AlertSnapshot.window": (b) => void (at(itemOfKind(b, "alert"), "alert")["window"] = { valid_from: "2026-09-01T00:00:00Z", valid_to: null }),
  "AlertSnapshot.raised_at": (b) => void (at(itemOfKind(b, "alert"), "alert")["raised_at"] = "2026-09-02T09:00:00Z"),
  "AlertSnapshot.entities": (b) => void (at(itemOfKind(b, "alert"), "alert")["entities"] = []),
  "AlertSnapshot.links": (b) => void (at(itemOfKind(b, "alert"), "alert")["links"] = []),
  "AlertSnapshot.transactions": (b) => void (at(itemOfKind(b, "alert"), "alert")["transactions"] = []),
  "AlertSnapshot.status": (b) => void (at(itemOfKind(b, "alert"), "alert")["status"] = "claimed"),
  "AlertSnapshot.outcome": (b) => void (at(itemOfKind(b, "alert"), "alert")["outcome"] = "true_positive"),
  "AlertSnapshot.reason": (b) => void (at(itemOfKind(b, "alert"), "alert")["reason"] = "Confirmed by the bank."),
  "AlertSnapshot.match": (b) => void (at(itemOfKind(b, "alert"), "alert")["match"] = "confirmed"),
  "AlertEntitySnapshot.entity_type": (b) => void (at(itemOfKind(b, "alert"), "alert", "entities", 0)["entity_type"] = "Vessel"),
  "AlertEntitySnapshot.name": (b) => void (at(itemOfKind(b, "alert"), "alert", "entities", 0)["name"] = "Another name"),
  "AlertEntitySnapshot.list_entry_on": (b) => void (at(itemOfKind(b, "alert"), "alert", "entities", 0)["list_entry_on"] = "A synthetic list"),
  "AlertLinkSnapshot.type": (b) => void (at(itemOfKind(b, "alert"), "alert", "links", 0)["type"] = "MET"),
  "AlertLinkSnapshot.source_name": (b) => void (at(itemOfKind(b, "alert"), "alert", "links", 0)["source_name"] = "Someone else"),
  "AlertLinkSnapshot.target_name": (b) => void (at(itemOfKind(b, "alert"), "alert", "links", 0)["target_name"] = "Someone else"),
  "AlertTransactionSnapshot.occurred_at": (b) => void (at(itemOfKind(b, "alert"), "alert", "transactions", 0)["occurred_at"] = "2026-09-03T10:00:00Z"),
  "AlertTransactionSnapshot.amount": (b) => void (at(itemOfKind(b, "alert"), "alert", "transactions", 0)["amount"] = 12),
  "AlertTransactionSnapshot.source_name": (b) => void (at(itemOfKind(b, "alert"), "alert", "transactions", 0)["source_name"] = "Someone else"),
  "AlertTransactionSnapshot.target_name": (b) => void (at(itemOfKind(b, "alert"), "alert", "transactions", 0)["target_name"] = "Someone else"),
};

/** What a drawn field needs around it to show at all: an alert's outcome and reason are said only once it is closed. */
const SETUP: Record<string, (b: Body) => void> = {
  "AlertSnapshot.outcome": (b) => void (at(itemOfKind(b, "alert"), "alert")["status"] = "closed"),
  "AlertSnapshot.reason": (b) => void (at(itemOfKind(b, "alert"), "alert")["status"] = "closed"),
};

/** Left out of what is drawn, and sent (slice GR5a3): an item's id goes in its actions' hidden fields and its remove link's address,
 * never in a word of the page. For it alone the census compares the page without those values, so a change shows only if it reaches
 * what is drawn. */
const SENT_NOT_DRAWN = new Set(["PackItem.id"]);
const unsent = (html: string): string =>
  html.replace(/(name="(?:item|seen)" value=")[^"]*"/g, '$1SENT"').replace(/(&amp;remove=)[^"]*"/g, '$1SENT"');

function otherValue(value: unknown): unknown {
  if (typeof value === "string") return `${value}-changed`;
  if (typeof value === "number") return value + 1;
  if (typeof value === "boolean") return !value;
  if (Array.isArray(value)) return value.length > 0 ? [] : ["changed"];
  return "changed";
}

type Render = (body: Body) => Promise<{ status: number; text: string }>;

/** The pack page drawn from `body` in place of the route's answer: the golden Conduit's one plant, the next read answered so. */
const throughThePage: Render = async (body) => {
  const v = await visit();
  v.conduit.next = { status: 200, body: JSON.stringify(body), method: "GET" };
  const res = await v.get(packPage("pack-kinds"));
  return { status: res.status, text: mainOf(res.text).split(v.csrf).join("CSRF") };
};

async function censusProblems(render: Render, named: Set<string> = new Set(LEFT_OUT)): Promise<string[]> {
  const found: string[] = [];
  for (const type of TYPES) {
    for (const { field } of fieldsOf(type.name)) {
      const key = `${type.name}.${field}`;
      const drawn = DRAWN[key];
      if (named.has(key) && drawn) found.push(`${key} is both drawn and named as left out`);
      else if (!named.has(key) && !drawn) found.push(`${key} is neither drawn nor named as left out`);
      if (named.has(key) === Boolean(drawn)) continue;
      const before = kindsBody();
      SETUP[key]?.(before);
      const after = clone(before);
      if (drawn) drawn(after);
      else type.locate(after)[field] = otherValue(type.locate(after)[field]);
      const [a, b] = [await render(before), await render(after)].map((r) => (SENT_NOT_DRAWN.has(key) ? { ...r, text: unsent(r.text) } : r)) as [Awaited<ReturnType<Render>>, Awaited<ReturnType<Render>>];
      if (a.status !== 200) found.push(`${key}: the body before the change was not drawn (${a.status})`);
      if (drawn && a.text === b.text) found.push(`${key} is not drawn: changing it does not change the page`);
      if (!drawn && b.status === 200 && a.text !== b.text) found.push(`${key} is named as left out, but changing it changes the page`);
    }
  }
  return found;
}

/** Every required field of the types the page reads, removed in turn: each must be "could not be read" (502), never a part. */
async function strictProblems(render: Render): Promise<string[]> {
  const found: string[] = [];
  for (const type of TYPES) {
    for (const { field, required } of fieldsOf(type.name)) {
      if (!required) continue;
      const body = kindsBody();
      delete type.locate(body)[field];
      const res = await render(body);
      if (res.status !== 502) found.push(`${type.name}.${field} left out was drawn (${res.status})`);
    }
  }
  return found;
}

// ------------------------------------------------------------------------------------------------ the cases

describe("packs (the govuk tree)", () => {
  it("PK1: the case's packs in the order sent, each title a link to its pack with the case and pack in its address", async () => {
    const v = await visit();
    const res = await v.get(list());
    expect(res.status).toBe(200);
    expect(rowsOf(res.text).map((r) => [r.title, r.href])).toEqual([
      ["Estuary movements", packPage("pack-order")],
      ["Quayside review", packPage("pack-kinds")],
    ]);
    expect(rowsOf(res.text)[1]?.cells).toEqual(["4 November 2026", "0"]);
    expect(v.conduit.calls.map(describeCall)).toEqual([`GET ${listPath()}`, "GET /v1/me/rights", ...FRAME_READS]);
  });

  it("PK2: a case with no pack says React's sentence and draws no table", async () => {
    const v = await visit();
    const res = await v.get(list(QUIET));
    expect(words(res.text)).toContain("No packs have been made in this case yet.");
    expect(mainOf(res.text)).not.toContain("<table");
  });

  it("PK3: Create pack sends exactly the title, then lands on the new pack", async () => {
    const v = await visit();
    const before = v.conduit.calls.length;
    const res = await v.post(list(), { _csrf: v.csrf, title: "Harbour review" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(packPage("pack-made-1"));
    const sent = v.conduit.calls.slice(before).filter((c) => c.method === "POST");
    expect(sent.map(describeCall)).toEqual([`POST ${listPath()} {"title":"Harbour review"}`]);
    const made = await v.get(packPage("pack-made-1"));
    expect(made.status).toBe(200);
    expect(words(made.text)).toContain("Harbour review");
    expect(words(made.text)).toContain(PACKS_WORDS.noItems);
  });

  it("PK4: a title of no characters or more than 120 is refused by the page with an error summary, and nothing is sent", async () => {
    const v = await visit();
    for (const title of ["", "x".repeat(121), "   "]) {
      const before = v.conduit.calls.length;
      const res = await v.post(list(), { _csrf: v.csrf, title });
      expect(res.status).toBe(422);
      expect(mainOf(res.text)).toContain("govuk-error-summary");
      expect(words(res.text)).toContain(PACKS_WORDS.titleError);
      expect(v.conduit.calls.slice(before).filter((c) => c.method === "POST")).toEqual([]);
    }
  });

  it("PK5: a pack's items are drawn in the order sent, each by its kind, with its own marking", async () => {
    const v = await visit();
    const res = await v.get(packPage("pack-kinds"));
    expect(res.status).toBe(200);
    const items = itemsOf(res.text);
    expect(items.map((i) => i.kind)).toEqual(["note", "alert", "trend", "entity", "assessment"]);
    expect(items[0]?.text).toContain("Seen from the quay on the Tuesday.");
    expect(items[1]?.text).toContain("Robin Quay received five payments just under the reporting threshold in one week.");
    expect(items[2]?.text).toContain("Harbour meetings");
    expect(items[3]?.text).toContain("Estuary Ferries Ltd");
    expect(items[3]?.text).toContain("The ferry company the payments came from.");
    expect(items[4]?.text).toContain("The harbour master meets the ferry company weekly.");
    for (const item of items) expect(item.text).toContain("Marking: OFFICIAL");
    expect(words(res.text)).toContain("Marking of this pack: OFFICIAL");
    expect(mainOf(res.text)).toContain(`href="/packs/trends?case=${CASE}&amp;pack=pack-kinds"`);
  });

  it("PK6: an alert whose match no person has confirmed is tagged Suggested beside the shared sentence that no one has confirmed it (rule 5)", async () => {
    const v = await visit();
    const alert = itemsOf((await v.get(packPage("pack-kinds"))).text).find((i) => i.kind === "alert");
    expect(alert?.text).toContain(PACKS_WORDS.inferred);
  });

  it("PK7: access control (rule 4): the item withheld from this reader is absent and said once, with no count and no place", async () => {
    const official = await visit();
    const low = await official.get(packPage("pack-kinds"));
    expect(words(low.text).split(WITHHELD_ITEMS_SENTENCE).length - 1).toBe(1);
    expect(low.text).not.toContain("A note only a SECRET reader may see.");
    expect(itemsOf(low.text)).toHaveLength(5);
    const secret = await visit("secret-editor");
    const high = await secret.get(packPage("pack-kinds"));
    expect(itemsOf(high.text).map((i) => i.kind)).toEqual(["note", "alert", "note", "trend", "entity", "assessment"]);
    expect(words(high.text)).not.toContain(WITHHELD_ITEMS_SENTENCE);
  });

  it("PK8: access control: a pack of another case, a missing pack and a reader with no level each get one 404 page; a reader without the right is told it", async () => {
    // 0.7.5 batch 4 (REQ-044): the pack routes ask record_assessment before the case, so its refusal is the right named, never not found.
    for (const path of [packPage("pack-kinds"), list()]) {
      const refused = await (await visit("reports-reader")).get(path);
      expect(refused.status, path).toBe(403);
      expect(words(refused.text), path).toContain("You need the right “Record assessment” to work on this case's packs. Ask an administrator to give you the right, then try again.");
      for (const leak of ["right_required", "record_assessment", "investigation_not_found", NOT_FOUND.message]) expect(refused.text).not.toContain(leak);
    }
    const pages: string[] = [];
    for (const [reader, path] of [
      ["official-editor", packPage("pack-kinds", OTHER)],
      ["official-editor", packPage("pack-that-is-not-there")],
      ["outsider", list()],
    ] as [GoldenReader, string][]) {
      const v = await visit(reader);
      const res = await v.get(path);
      expect(res.status, `${reader} ${path}`).toBe(404);
      expect(words(res.text)).toContain(NOT_FOUND.message);
      for (const leak of ["right_required", "record_assessment", "investigation_not_found", "no such pack"]) expect(res.text).not.toContain(leak);
      pages.push(words(res.text));
      // Catch-up, 29 November 2026: the unknown path's page byte for byte (but for the session's token and the nonce), not only the
      // main landmark's words.
      const sameFor = (html: string): string => html.split(v.csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
      const nowhere = await v.get("/nothing-is-served-here");
      expect(sameFor(res.text), `${reader} ${path}`).toBe(sameFor(nowhere.text));
    }
    expect(new Set(pages).size).toBe(1);
  });

  it("PK9: access control, the list: two readers of different clearance each see the list the route sent them", async () => {
    for (const reader of ["official-editor", "secret-editor"] as GoldenReader[]) {
      const v = await visit(reader);
      const sent = goldenOf(ROUTE, "list", reader, "").body as { title: string }[];
      expect(rowsOf((await v.get(list())).text).map((r) => r.title)).toEqual(sent.map((p) => p.title));
      expect(v.conduit.calls.every((c) => c.authorization === `Bearer ${v.conduit.tokens[reader] as string}`)).toBe(true);
    }
  });

  it("PK10: a Viewer who holds the right is offered Create pack, and the route's 403 is said in words, not as the unknown path's page", async () => {
    const v = await visit("official-viewer");
    expect(words((await v.get(list())).text)).toContain(PACKS_WORDS.create);
    const res = await v.post(list(), { _csrf: v.csrf, title: "Harbour review" });
    expect(res.status).toBe(403);
    expect(words(res.text)).toContain(PACKS_WORDS.editorOnlyMake);
    expect(words(res.text)).not.toContain(NOT_FOUND.message);
  });

  it("PK11: a make with no anti-forgery token, or the wrong one, is refused and nothing is sent", async () => {
    const v = await visit();
    for (const form of [{ title: "Harbour review" }, { _csrf: "not-this-sessions", title: "Harbour review" }] as Record<string, string>[]) {
      const before = v.conduit.calls.length;
      expect((await v.post(list(), form)).status).toBe(403);
      expect(v.conduit.calls.slice(before)).toEqual([]);
    }
  });

  it("PK12: a body missing any field the generated types require is could not be read (502), never part of a page", async () => {
    expect(await strictProblems(throughThePage)).toEqual([]);
    const wrongShape = kindsBody();
    itemOfKind(wrongShape, "alert")["alert"] = { explanation: 3 };
    const res = await throughThePage(wrongShape);
    expect(res.status).toBe(502);
    expect(res.text).toContain(PACKS_WORDS.unreadable);
  }, 120_000);

  it("PK13: every field of the pack, an item and the four snapshots is drawn or named in the scenario as left out: the field census", async () => {
    expect(await censusProblems(throughThePage)).toEqual([]);
  }, 180_000);

  it("PK14: trends shown together is unchanged by this part: its page reads its own words module, and its test files stay as they were", () => {
    const trends = read(PAGES_DIR, "server", "packTrends.ts");
    expect(trends).not.toMatch(/from "\.\/packs\.js"|packsWords/);
    expect(read(PAGES_DIR, "server", "views", "packItemWords.ts")).toContain('from "./packTrendsWords.js"');
  });

  it("PK15: the stops come in the page's order: the tree, each pack's link, the title field and Create pack", async () => {
    const v = await visit();
    const main = mainOf((await v.get(list())).text);
    const stops = [...main.matchAll(/<(a|button|input)\b([^>]*)>([\s\S]*?)(?:<\/\1>|(?=<))/g)]
      .filter((m) => attr(m[2] as string, "type") !== "hidden")
      .map((m) => (m[1] === "a" ? `a: ${unescaped(textOf(m[3] as string)).trim()}` : m[1] === "input" ? `input: ${attr(m[2] as string, "name") ?? ""}` : `button: ${unescaped(textOf(m[3] as string)).trim()}`));
    // Batch 9: Rules and alerts' tree, Packs current, its Reports leaves the reader's rights hold and this service serves (`b9-tree.test.ts`).
    expect(stops).toEqual([...reportTabStops(CASE, "packs", ["figures", "trends", "published", "feeds"]), "a: Estuary movements", "a: Quayside review", "input: title", "button: Create pack", "a: Back to Home"]);
    expect(main).not.toMatch(/tabindex="(-|[1-9])/);
    expect(read(PAGES_DIR, "test", "govuk", "keyboard", "packs.spec.ts")).toContain("Create pack");
  });

  it("PK16: making and reading are plain forms and links, with no script, style or handler", async () => {
    const v = await visit();
    for (const path of [list(), packPage("pack-kinds")]) {
      const html = mainOf((await v.get(path)).text);
      expect(html).not.toMatch(/<script\b|\sstyle=|\son[a-z]+=/);
    }
    const form = /<form\b([^>]*)>/.exec(mainOf((await v.get(list())).text))?.[1] ?? "";
    expect([attr(form, "method"), attr(form, "action")]).toEqual(["post", list()]);
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "packs.spec.ts")).toContain("Create pack");
  });

  it("PK17: each check is red against the real page with one thing changed", async () => {
    // PK13: a field the census names as left out, drawn: the node id beside the entity.
    const v = await visit();
    const real = (await v.get(packPage("pack-kinds"))).text;
    expect(real).not.toContain("n-ferry-company");
    const leaky: Render = async (body) => {
      const r = await throughThePage(body);
      const entity = itemOfKind(body, "entity")?.["entity"] as Body | null | undefined;
      const nodeId = entity ? String(entity["node_id"]) : "";
      return { ...r, text: r.text.replace("Estuary Ferries Ltd", `Estuary Ferries Ltd ${nodeId}`) };
    };
    const only = new Set(LEFT_OUT);
    expect((await censusProblems(leaky, only)).some((p) => p.startsWith("EntitySnapshot.node_id is named as left out"))).toBe(true);
    // PK13: a field neither drawn nor named.
    const fewer = new Set(LEFT_OUT);
    fewer.delete("AlertSnapshot.alert_id");
    expect(await censusProblems(throughThePage, fewer)).toContain("AlertSnapshot.alert_id is neither drawn nor named as left out");
    // PK12: a reader that lets a missing explanation through.
    const lenient: Render = async (body) => {
      const alert = Array.isArray(body["items"]) ? (itemOfKind(body, "alert")?.["alert"] as Body | null | undefined) : undefined;
      if (alert && !("explanation" in alert)) return { status: 200, text: "drawn" };
      return throughThePage(body);
    };
    expect(await strictProblems(lenient)).toContain("AlertSnapshot.explanation left out was drawn (200)");
    // PK1: a list sorted by title, not in the order sent.
    const sorted = rowsOf(real.replace("Estuary movements", "Zebra movements"));
    expect(sorted.map((r) => r.title)).not.toEqual(["Estuary movements", "Quayside review"]);
  }, 180_000);
});
