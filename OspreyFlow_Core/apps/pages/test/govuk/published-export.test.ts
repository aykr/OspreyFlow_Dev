/**
 * Export PDF on the GOV.UK Published page (slice GR6a2; ADR-113 decision 6; ADR-045 and ADR-047; SE4b, the owner's R-O4 (a); ADR-152
 * decisions 5, 6, 7 and 12; FUNCTIONS row `reports-published`; scenario PB's rows from PB13, written first). The export is the answer to
 * the form's POST, drawn at once (Q1 (a): a ledgered event is never re-sent by a GET); the page builds no PDF: it draws a print page
 * (a cover and one page per item, each marking top and foot), and the browser's Print saves it.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an export sending other than `{}`, or a print page whose cover marking is not the export's own                 -> PB13
 *  - an item that asks its originator said raw, or the override's fields drawn for nobody                          -> PB14
 *  - an override sending other than exactly the justification and the originator reference                          -> PB15
 *  - a justification empty or too long sent                                                                         -> PB16
 *  - one exporter's print page holding what the route sent another (rule 3)                                         -> PB17
 *  - nothing within the exporter's handling said other than in the page's words                                     -> PB18
 *  - no `export` answered other than as the unknown path's page, or the level's refusal not said (rule 4)          -> PB19
 *  - **an override by a reader without `export_override` exported, or its fields drawn for them (SE4b, rule 4)**   -> PB20
 *  - an export without the anti-forgery token taken                                                                 -> PB21
 *  - the export answered by a 303 to a GET that would export again                                                  -> PB22
 *  - a script or an inline style on the print page                                                                  -> PB23
 *  - the row without its route                                                                                      -> PB24
 *  - Export PDF or Export with override not reached by keyboard (rule 13)                                            -> PB25
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { PAGES } from "../../server/pageList.js";
import { build } from "../support/build.js";
import { goldenConduit, goldenOf, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(PAGES_DIR, ...parts), "utf8");

const ROUTE = "export-routes";
const CASE = "case-estuary";
const NOWHERE = "/nothing-is-served-here";
const page = (pack: string): string => `/reports/published?case=${CASE}&pack=${pack}`;
const exportPath = (pack: string): string => `/v1/investigations/${CASE}/packs/${pack}/export`;
const OVERRIDE = { justification: "The originator agreed by telephone on 19 November.", originator_reference: "ORIG-2026-114" };

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.();
});

interface Person {
  conduit: GoldenConduit;
  csrf: string;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
  post(path: string, form: Record<string, string>, csrf?: boolean): ReturnType<ReturnType<typeof request>["post"]>;
}

async function as(reader: string): Promise<Person> {
  const tokens = Object.fromEntries(goldenReaders([ROUTE]).map((r) => [r, `tok-${r}-${randomBytes(12).toString("hex")}`]));
  const conduit = await goldenConduit([ROUTE], tokens);
  stops.push(() => conduit.stop());
  const built = build({
    pages: PAGES,
    tree: "govuk",
    identityProvider: providerFor(conduit.tokens[reader] as string, `sub-${reader}`),
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 64 * 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 5 },
    log: () => undefined,
  });
  const signed = await signIn(built.app);
  const api = request(built.app);
  return {
    conduit,
    csrf: signed.csrf,
    get: (path) => api.get(path).set("Cookie", signed.cookie),
    post: (path, form, csrf = true) => api.post(path).set("Cookie", signed.cookie).type("form").send(csrf ? { _csrf: signed.csrf, ...form } : form),
  };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const sameFor = (html: string, csrf: string): string => withoutNonce(html.split(csrf).join("CSRF"));
const writesOf = (p: Person): { method: string; url: string; json: unknown }[] =>
  p.conduit.calls.filter((c) => c.method !== "GET").map((c) => ({ method: c.method, url: c.url, json: c.json }));
/** Each printed page's marking at its top and its foot, in the order drawn. */
const pagesOf = (html: string): { top: string; foot: string; text: string }[] =>
  [...mainOf(html).matchAll(/<section class="print__page"[^>]*>([\s\S]*?)<\/section>/g)].map((m) => {
    const body = m[1] as string;
    const marks = [...body.matchAll(/<p class="print__marking">([^<]*)<\/p>/g)].map((x) => unescaped(x[1] as string));
    return { top: marks[0] ?? "", foot: marks[marks.length - 1] ?? "", text: unescaped(textOf(body)).replace(/\s+/g, " ") };
  });
const exported = (world: string, reader: string): Record<string, unknown> =>
  goldenOf(ROUTE, world, reader, "", exportPath(world === "export" ? "pack-export" : world === "consult" ? "pack-consult" : "pack-secret-only")).body as Record<string, unknown>;

describe("Export PDF on the GOV.UK Published page", () => {
  it("PB13: Export PDF sends one POST with {}, and draws the print page: a cover, then one page per item, each marking top and foot", async () => {
    const p = await as("export-official");
    const version = await p.get(page("pack-export"));
    expect(mainOf(version.text)).toMatch(/<button[^>]*>\s*Export PDF\s*<\/button>/);
    const res = await p.post(page("pack-export"), { action: "export" });
    expect(res.status).toBe(200);
    expect(writesOf(p)).toEqual([{ method: "POST", url: exportPath("pack-export"), json: {} }]);
    const sent = exported("export", "export-official");
    const mark = sent["mark"] as { handling_level: string };
    const items = sent["items"] as { marking: string }[];
    const pages = pagesOf(res.text);
    expect(pages.length).toBe(1 + items.length);
    expect(pages[0]).toMatchObject({ top: mark.handling_level, foot: mark.handling_level });
    expect(pages[0]?.text).toContain(`OspreyFlow export ${sent["ledger_entry_id"] as string}`);
    expect(pages[0]?.text).toContain("Estuary movements");
    items.forEach((item, n) => expect(pages[n + 1], `item ${n}`).toMatchObject({ top: item.marking, foot: item.marking }));
    expect(words(res.text)).toContain("The export is ready. Use your browser's Print to save it as a PDF.");
  });

  it("PB14: an item that asks its originator: React's sentence, the items named, and the two fields for a holder of export_override", async () => {
    const p = await as("export-consult");
    const res = await p.post(page("pack-consult"), { action: "export" });
    expect(res.status).toBe(422);
    expect(words(res.text)).toContain("These items need a justification before they can be exported. Say why, and give the originator reference.");
    expect(mainOf(res.text)).toContain('name="justification"');
    expect(mainOf(res.text)).toContain('name="originator_reference"');
    expect(mainOf(res.text)).toMatch(/<button[^>]*>\s*Export with override\s*<\/button>/);
    expect(res.text).not.toContain("override_required");
    expect(res.text).not.toContain("consult_originator");
  });

  it("PB15: Export with override sends exactly the justification and the originator reference", async () => {
    const p = await as("export-overrider");
    const res = await p.post(page("pack-consult"), { action: "export", override: "1", ...OVERRIDE });
    expect(res.status).toBe(200);
    expect(writesOf(p)).toEqual([{ method: "POST", url: exportPath("pack-consult"), json: OVERRIDE }]);
    expect(pagesOf(res.text).length).toBe(2);
  });

  it("PB16: a justification empty or too long, or no originator reference, is the error summary, and nothing is sent", async () => {
    const p = await as("export-overrider");
    for (const [form, said] of [
      [{ ...OVERRIDE, justification: "" }, "Say why it may be exported"],
      [{ ...OVERRIDE, justification: "x".repeat(2001) }, "The justification is at most 2,000 characters"],
      [{ ...OVERRIDE, originator_reference: "" }, "Give the originator reference"],
      [{ ...OVERRIDE, originator_reference: "x".repeat(201) }, "The originator reference is at most 200 characters"],
    ] as [Record<string, string>, string][]) {
      const res = await p.post(page("pack-consult"), { action: "export", override: "1", ...form });
      expect(res.status, said).toBe(400);
      expect(words(res.text), said).toContain(said);
    }
    expect(writesOf(p)).toEqual([]);
  });

  it("PB17: access control, the export read: each exporter's print page holds only what the route sent them, and the withheld sentence", async () => {
    const official = await (await as("export-official")).post(page("pack-export"), { action: "export" });
    const secret = await (await as("export-secret")).post(page("pack-export"), { action: "export" });
    expect(pagesOf(official.text).length).toBe(1 + (exported("export", "export-official")["items"] as unknown[]).length);
    expect(pagesOf(secret.text).length).toBe(1 + (exported("export", "export-secret")["items"] as unknown[]).length);
    expect(words(official.text)).not.toContain("A note only a SECRET reader may see.");
    expect(words(secret.text)).toContain("A note only a SECRET reader may see.");
    expect(exported("export", "export-official")["withheld"]).toBe(true);
    expect(words(official.text)).toContain("Some items of this pack are not shown to you");
    expect(words(secret.text)).not.toContain("Some items of this pack are not shown to you");
  });

  it("PB18: access control: nothing within the exporter's handling is said in the page's words, and nothing is drawn", async () => {
    const p = await as("export-refused");
    const res = await p.post(page("pack-secret-only"), { action: "export" });
    expect(res.status).toBe(403);
    expect(words(res.text)).toContain("Nothing in this pack can be exported by you.");
    expect(pagesOf(res.text)).toEqual([]);
    expect(res.text).not.toContain("export_refused");
  });

  it("PB19: access control: no export right is the right named (0.7.5 batch 4, REQ-044); a Viewer's level is the page's sentence", async () => {
    const none = await as("export-no-right");
    expect(mainOf((await none.get(page("pack-export"))).text)).not.toContain("Export PDF");
    const refused = await none.post(page("pack-export"), { action: "export" });
    expect(refused.status).toBe(403);
    expect(words(refused.text)).toContain("You need the right “Export” to export a pack. Ask an administrator to give you the right, then try again.");
    expect(refused.text).not.toContain("right_required");
    const viewer = await as("export-viewer");
    const level = await viewer.post(page("pack-export"), { action: "export" });
    expect(level.status).toBe(403);
    expect(words(level.text)).toContain("Only an editor of this case can export a pack.");
  });

  it("PB20: access control (SE4b): a reader without export_override meets the 422 with no fields, and an override posted by hand is refused by the route; nothing is exported", async () => {
    const p = await as("export-no-override");
    const met = await p.post(page("pack-consult"), { action: "export" });
    expect(met.status).toBe(422);
    expect(words(met.text)).toContain("Someone who may override must export this pack.");
    expect(mainOf(met.text)).not.toContain('name="justification"');
    expect(mainOf(met.text)).not.toContain("Export with override");
    const byHand = await as("export-no-override-2");
    const nothing = await byHand.get(NOWHERE);
    const res = await byHand.post(page("pack-consult"), { action: "export", override: "1", ...OVERRIDE });
    // The route's own refusal, at its real call site: 403 naming export_override, before the gate and the ledger.
    const answer = goldenOf(ROUTE, "consult", "export-no-override-2", "", exportPath("pack-consult"));
    expect(answer.status).toBe(403);
    expect(JSON.stringify(answer.body)).toContain('"right":"export_override"');
    // 0.7.5 batch 4 (REQ-044): the route's refusal for the right is said with the right named, never as not found.
    expect(res.status).toBe(403);
    expect(words(res.text)).toContain("You need the right “Export override” to export an item that asks its originator first.");
    expect(sameFor(res.text, byHand.csrf)).not.toBe(sameFor(nothing.text, byHand.csrf));
    expect(pagesOf(res.text)).toEqual([]);
    // Catch-up, 29 November 2026: an override posted by hand with a field left empty is not the error summary with the override's
    // fields (brief case 8's fault, on the 400 redraw): for a reader without export_override it is the same unknown path's page.
    const empty = await as("export-no-override");
    const nowhere = await empty.get(NOWHERE);
    const redrawn = await empty.post(page("pack-consult"), { action: "export", override: "1", ...OVERRIDE, justification: "" });
    expect(mainOf(redrawn.text)).not.toContain('name="justification"');
    expect(redrawn.status).toBe(403);
    expect(words(redrawn.text)).toContain("You need the right “Export override”");
    expect(sameFor(redrawn.text, empty.csrf)).not.toBe(sameFor(nowhere.text, empty.csrf));
    expect(writesOf(empty)).toEqual([]);
  });

  it("PB21: an export without the anti-forgery token is refused, and nothing is sent", async () => {
    const p = await as("export-official");
    expect((await p.post(page("pack-export"), { action: "export" }, false)).status).toBe(403);
    expect(writesOf(p)).toEqual([]);
  });

  it("PB22: the export is the POST's own answer, never a 303 to a GET that would export again, and it is not kept", async () => {
    const p = await as("export-official");
    const res = await p.post(page("pack-export"), { action: "export" });
    expect(res.status).toBe(200);
    expect(res.headers["location"]).toBeUndefined();
    expect(res.headers["cache-control"]).toMatch(/no-store/);
    expect(words(res.text)).toContain("Do not reload this page: that would export the pack again.");
  });

  it("PB23: the print page has no script and no inline style; its page breaks are the stylesheet's", async () => {
    const res = await (await as("export-official")).post(page("pack-export"), { action: "export" });
    const html = strip(res.text);
    expect(html).not.toMatch(/<script\b(?![^>]*type="application\/json")/);
    expect(html).not.toMatch(/\sstyle\s*=/i);
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    expect(read("..", "..", "packages", "design", "primitives.css")).toMatch(/@media print[\s\S]*\.print__page[\s\S]*break-after:\s*page/);
  });

  it("PB24: the row: reports-published is routed at /reports/published", () => {
    const row = /\n {2}- id: reports-published\n((?: {4}.*\n)+)/.exec(read("FUNCTIONS.yaml"))?.[1] ?? "";
    expect(row).toContain('    route: "/reports/published"\n');
  });

  it("PB25: Export PDF and Export with override are walked by keyboard, one case each", () => {
    const spec = read("test", "govuk", "keyboard", "published.spec.ts");
    expect(spec).toContain("PBK3");
    expect(spec).toContain("PBK4");
  });
});
