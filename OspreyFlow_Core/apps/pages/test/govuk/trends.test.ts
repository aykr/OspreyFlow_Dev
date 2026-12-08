/**
 * Trends as a page of the GOV.UK tree (slice GR4d1; ADR-113 decision 1; ADR-126 decision 6; ADR-152 decisions 5, 6, 7, 10 and 12; FUNCTIONS
 * row `reports-trends`; scenario TB, written first). The case's saved trends, one trend's figures as a plain SVG chart and the table of the
 * same figures, Delete after a confirmation, and Cite in a dossier (FC7, R98), over the golden Conduit of the real trends routes
 * (`tests/glass_trees/page_goldens/trend_routes.py`). `tests/glass_trees/test_govuk_trends_scenario.py` holds the scenario and this file
 * in step.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the list not in the order sent, or an id not encoded in its link                                   -> TB1
 *  - no trend saved said other than React's sentence                                                    -> TB2
 *  - a bar not its table's figure, or the marking or the period not said                                -> TB3
 *  - a trend past its bound drawn, cut, or said raw (rule 2)                                            -> TB4
 *  - a trend outside the case's domain models not said                                                  -> TB5
 *  - a delete with no confirmation, more than one DELETE, or no 303 and banner                          -> TB6
 *  - an add sending other than exactly {"kind": "trend", "trend_id"}, or not landing on the pack        -> TB7
 *  - no pack said other than React's words and the link to the Packs place                              -> TB8
 *  - one reader's figures drawn for another (rule 3)                                                    -> TB9
 *  - a refusal of the list or the figures answered other than as the unknown path's page (rule 4)       -> TB10
 *  - the level's refusal of a delete said as the unknown path, or raw                                   -> TB11
 *  - a delete or an add without the anti-forgery token taken                                            -> TB12
 *  - a body missing a required field drawn                                                              -> TB13
 *  - a field of the definition drawn that the census leaves out (an id, who made it)                    -> TB14
 *  - an action not reached by keyboard (rule 13)                                                        -> TB15
 *  - a need for a script                                                                                -> TB16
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

const ROUTE = "trend-routes";
const CASE = "case-estuary";
const PAGE = `/reports/trends?case=${CASE}`;
const NOWHERE = "/nothing-is-served-here";
const trendPage = (trend: string, more = ""): string => `${PAGE}&trend=${encodeURIComponent(trend)}${more}`;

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
/** The saved trends' links, in the order drawn. */
const links = (html: string): { href: string; text: string }[] =>
  [...((/<ul class="[^"]*trends__saved">([\s\S]*?)<\/ul>/.exec(mainOf(html))?.[1] as string | undefined) ?? "").matchAll(/<a href="([^"]+)">([\s\S]*?)<\/a>/g)].map((m) => ({
    href: unescaped(m[1] as string),
    text: unescaped(m[2] as string),
  }));
/** The chart's bars' heights, and the table's figures, of the one trend drawn. */
function drawn(html: string): { heights: number[]; figures: number[] } {
  const main = mainOf(html);
  const heights = [...main.matchAll(/<rect class="pack-trend__bar"[^>]*height="([^"]+)"/g)].map((m) => Number(m[1]));
  // 0.7.5 batch 4: the pack's table component puts its classes on each part.
  const figures = [...((/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(main)?.[1] as string | undefined) ?? "").matchAll(/<td\b[^>]*>([^<]*)<\/td>/g)].map((m) => Number((m[1] as string).replace(/,/g, "")));
  return { heights, figures };
}

describe("Trends on the GOV.UK tree", () => {
  it("TB1: the saved trends in the order sent, each a link to its own page with its id encoded", async () => {
    const p = await as("trend-official");
    const res = await p.get(PAGE);
    expect(res.status).toBe(200);
    const sent = goldenOf(ROUTE, "trends", "trend-official", "", `/v1/investigations/${CASE}/trends`).body as { id: string; title: string }[];
    expect(links(res.text)).toEqual(sent.map((t) => ({ href: trendPage(t.id), text: t.title })));
    expect(words(res.text)).toContain("Saved trends");
  });

  it("TB2: no trend saved is React's sentence", async () => {
    const p = await as("trend-official");
    const res = await p.get(`/reports/trends?case=case-quiet`);
    expect(res.status).toBe(200);
    expect(words(res.text)).toContain("No trends are saved in this case yet.");
  });

  it("TB3: one trend: the chart and the table of the same figures, the marking and the period", async () => {
    const p = await as("trend-official");
    const res = await p.get(trendPage("trend-ferry"));
    expect(res.status).toBe(200);
    const { heights, figures } = drawn(res.text);
    expect(heights.length).toBe(figures.length);
    const most = Math.max(...figures);
    expect(heights).toEqual(figures.map((f) => (f <= 0 ? 0 : Math.round((f / most) * 100 * 100) / 100)));
    expect(figures.reduce((a, b) => a + b, 0)).toBe(4);
    expect(words(res.text)).toContain("Ferry crossings");
    expect(words(res.text)).toContain("Marking: OFFICIAL");
    expect(mainOf(res.text)).toContain('<svg class="pack-trend__chart"');
  });

  it("TB4: a trend past its bound is a page of words with the limit, and no chart and no table (rule 2)", async () => {
    const p = await as("trend-official");
    const res = await p.get(trendPage("trend-busy"));
    expect(res.status).toBe(409);
    expect(words(res.text)).toContain("Calls by caller would draw 13 series, more than the 12 a trend can show, so nothing is drawn.");
    expect(mainOf(res.text)).not.toContain("<svg");
    expect(mainOf(res.text)).not.toContain("<table");
    expect(res.text).not.toContain("limit_exceeded");
  });

  it("TB5: a trend outside the case's domain models says so", async () => {
    const p = await as("trend-official");
    const res = await p.get(trendPage("trend-tolls"));
    expect(words(res.text)).toContain("This trend uses a link type outside the case's domain models as they stand now. It still runs.");
    const ferry = await p.get(trendPage("trend-ferry"));
    expect(words(ferry.text)).not.toContain("outside the case's domain models");
  });

  it("TB6: Delete asks first, then sends one DELETE, and a 303 to the list says it", async () => {
    const p = await as("trend-deleter");
    const asked = await p.get(trendPage("trend-ferry", "&delete=1"));
    expect(asked.status).toBe(200);
    expect(words(asked.text)).toContain("Delete the trend Ferry crossings? Dossiers that cite it keep their copy.");
    expect(writesOf(p)).toEqual([]);
    const res = await p.post(PAGE, { action: "delete", trend: "trend-ferry" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`${PAGE}&done=deleted`);
    expect(writesOf(p)).toEqual([{ method: "DELETE", url: `/v1/investigations/${CASE}/trends/trend-ferry`, json: undefined }]);
    const after = await p.get(res.headers["location"] as string);
    expect(words(after.text)).toContain("The trend is deleted.");
    expect(links(after.text).map((l) => l.text)).not.toContain("Ferry crossings");
  });

  it("TB7: Cite in a dossier saves the trend as a result, cites it in the chosen dossier, and lands on the dossier (FC7, R98)", async () => {
    const p = await as("trend-citer");
    const page = await p.get(trendPage("trend-ferry"));
    expect(words(page.text)).toContain("Cite in a dossier");
    expect(words(page.text)).toContain("Ferries carry the parcels");
    expect(words(page.text)).not.toContain("Add to pack");
    expect(words(page.text)).not.toContain("Callum throws them himself"); // a closed dossier is not offered
    const res = await p.post(PAGE, { action: "cite", trend: "trend-ferry", dossier: "dossier-harbour", side: "against" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`/cases/dossiers?case=${CASE}&dossier=dossier-harbour`);
    expect(writesOf(p)).toEqual([
      { method: "POST", url: `/v1/investigations/${CASE}/results`, json: { kind: "trend", trend_id: "trend-ferry" } },
      { method: "POST", url: `/v1/investigations/${CASE}/dossiers/dossier-harbour/results`, json: { result_id: "result-cite-1", side: "against", comment: "" } },
    ]);
  });

  it("TB8: with no dossier, where to start one", async () => {
    const res = await (await as("trend-nodossier")).get(trendPage("trend-ferry"));
    expect(words(res.text)).toContain("Start a dossier in this case's Dossiers to cite this trend in it.");
    expect(mainOf(res.text)).toContain(`href="/cases/dossiers?case=${CASE}"`);
    expect(mainOf(res.text)).not.toContain('name="dossier"');
  });

  it("TB9: access control, the reads: each reader's figures are the route's own for them, and the marking each was sent", async () => {
    const official = await (await as("trend-official")).get(trendPage("trend-ferry"));
    const secret = await (await as("trend-secret")).get(trendPage("trend-ferry"));
    const sum = (html: string): number => drawn(html).figures.reduce((a, b) => a + b, 0);
    expect(sum(official.text)).toBe(4);
    expect(sum(secret.text)).toBe(5);
    expect(words(official.text)).toContain("Marking: OFFICIAL");
    expect(words(secret.text)).toContain("Marking: SECRET");
    expect(words(official.text)).not.toContain("SECRET");
  });

  it("TB10: access control: no level, another case's trend or a trend not there: one page, the unknown path's, byte for byte; no run_analysis, the right named", async () => {
    // 0.7.5 batch 4 (REQ-044): the trend routes ask run_analysis before the case, so the refusal is the right named, never not found.
    for (const path of [PAGE, trendPage("trend-ferry")]) {
      const refused = await (await as("trend-reports-reader")).get(path);
      expect(refused.status, path).toBe(403);
      expect(words(refused.text), path).toContain("You need the right “Run analysis” to see and build this case's trends. Ask an administrator to give you the right, then try again.");
    }
    const cases: [string, string][] = [
      ["trend-outsider", PAGE],
      ["trend-outsider", trendPage("trend-ferry")],
      ["trend-official", trendPage("trend-that-is-not-there")],
      ["trend-official", `/reports/trends?case=case-moorland`],
      ["trend-official", `/reports/trends?case=case-moorland&trend=trend-ferry`],
      ["trend-official", `${PAGE}&trend=a%2Fb`],
    ];
    for (const [reader, path] of cases) {
      const p = await as(reader);
      const nothing = await p.get(NOWHERE);
      const res = await p.get(path);
      expect(res.status, `${reader} ${path}`).toBe(404);
      expect(sameFor(res.text, p.csrf), `${reader} ${path}`).toBe(sameFor(nothing.text, p.csrf));
    }
  });

  it("TB11: a Viewer's Delete or Cite is refused by the route for the level, and said in the page's words", async () => {
    const p = await as("trend-viewer");
    const deleted = await p.post(PAGE, { action: "delete", trend: "trend-ferry" });
    expect(deleted.status).toBe(403);
    expect(words(deleted.text)).toContain("Only an editor of this case can delete a trend.");
    const cited = await p.post(PAGE, { action: "cite", trend: "trend-ferry", dossier: "dossier-harbour", side: "for" });
    expect(cited.status).toBe(403);
    expect(words(cited.text)).toContain("Only an editor of this case can cite a trend in a dossier.");
    expect(deleted.text).not.toMatch(/insufficient|editor access is needed/i);
  });

  it("TB11b: a Viewer of the case is offered neither Delete nor Cite in a dossier, though their rights would allow them (the F2/C4 review's S3)", async () => {
    // The offer follows the person's level on the case, as the routes do (Editor), not their rights alone: `trend-viewer` holds
    // `run_analysis` and `record_assessment` at Viewer level.
    const viewer = await as("trend-viewer");
    const shown = await viewer.get(`${PAGE}&trend=trend-ferry`);
    expect(shown.status).toBe(200);
    expect(shown.text).not.toContain('name="action" value="cite"');
    expect(shown.text).not.toContain("&amp;delete=1");
    // An Editor is offered both.
    const editor = await as("trend-citer");
    const offered = await editor.get(`${PAGE}&trend=trend-ferry`);
    expect(offered.text).toContain('name="action" value="cite"');
  });

  it("TB12: a delete or a cite without the anti-forgery token is refused, and nothing is sent", async () => {
    const p = await as("trend-official");
    expect((await p.post(PAGE, { action: "delete", trend: "trend-ferry" }, false)).status).toBe(403);
    expect((await p.post(PAGE, { action: "cite", trend: "trend-ferry", dossier: "dossier-harbour", side: "for" }, false)).status).toBe(403);
    expect(writesOf(p)).toEqual([]);
  });

  it("TB13: a body missing a field the route always sends is \"could not be read\" (502), each field in turn", async () => {
    const figures = goldenOf(ROUTE, "trends", "trend-official", "", `/v1/investigations/${CASE}/trends/trend-ferry/figures`).body as Record<string, unknown>;
    for (const field of ["definition", "result", "as_of", "window_start"]) {
      const p = await as("trend-official");
      const body = { ...figures };
      delete body[field];
      p.conduit.fault = { path: `/v1/investigations/${CASE}/trends/trend-ferry/figures`, status: 200, body };
      const res = await p.get(trendPage("trend-ferry"));
      expect(res.status, field).toBe(502);
      expect(words(res.text), field).toContain("could not be read");
    }
    const list = goldenOf(ROUTE, "trends", "trend-official", "", `/v1/investigations/${CASE}/trends`).body as Record<string, unknown>[];
    for (const field of ["id", "title"]) {
      const p = await as("trend-official");
      p.conduit.fault = { path: `/v1/investigations/${CASE}/trends`, status: 200, body: list.map((t) => Object.fromEntries(Object.entries(t).filter(([k]) => k !== field))) };
      expect((await p.get(PAGE)).status, field).toBe(502);
    }
  });

  it("TB14: the census: no id, who made it, or when, is drawn", async () => {
    const p = await as("trend-official");
    for (const path of [PAGE, trendPage("trend-ferry"), trendPage("trend-ferry", "&delete=1")]) {
      const main = words((await p.get(path)).text);
      for (const left of ["someone-synthetic", "case-estuary", "trend-ferry", "2026-11-01"]) expect(main, `${path}: ${left}`).not.toContain(left);
    }
  });

  it("TB15: each action is walked by keyboard in its own spec", () => {
    const spec = read("test", "govuk", "keyboard", "trends.spec.ts");
    for (const id of ["TK1", "TK2", "TK3"]) expect(spec).toContain(id);
    // The cite in a dossier (FC7) is walked with scripts off too (review S5; rule 13).
    expect(read("test", "govuk", "scripts-off", "trends.spec.ts")).toContain("TKO3");
  });

  it("TB16: with scripts off every action is a form or a link: no script, no handler, no inline style", async () => {
    const p = await as("trend-official");
    for (const path of [PAGE, trendPage("trend-ferry"), trendPage("trend-ferry", "&delete=1")]) {
      const html = strip((await p.get(path)).text);
      expect(html, path).not.toMatch(/<script\b(?![^>]*type="application\/json")/);
      expect(html, path).not.toMatch(/\son[a-z]+\s*=/i);
      expect(html, path).not.toMatch(/\sstyle\s*=/i);
    }
  });
});
