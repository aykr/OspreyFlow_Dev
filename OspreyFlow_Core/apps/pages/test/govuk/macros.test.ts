/**
 * The GOV.UK tree's two shared macros (slice F2; the owner's rulings D295 and D297 of 28 November 2026): the withheld sentence
 * (`tree-govuk/macros/withheld.njk`) and the protective marking strip (`tree-govuk/macros/marking.njk`), with the marking order's pure
 * functions kept once in `packages/glass-shared` (ADR-152 decision 6) and read back by the React strip.
 *
 * Each macro is rendered through the tree's own nunjucks environment, configured as the service configures it (`server/app.ts`: the
 * tree's folder, autoescape on). The withheld macro's first caller, `/packs/trends`, is rendered through the real app with the fixture
 * Conduit of `pack-trends.test.ts`, and held byte for byte to the page main's template drew (rule 15: the macro proved at a real call
 * site, not only by its own unit).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the sentence retyped in the macro, or printed more than once                                                   -> M1
 *  - anything printed when `shown` is not exactly `true` (a truthy string or number prints)                         -> M2
 *  - an argument a count could arrive in (ADR-124 decision 5: "It shows no number")                                 -> M3
 *  - `/packs/trends` drawn other than as main's template drew it, with and without the sentence                     -> M4
 *  - the strip without its note role or label, styled, or coloured by marking (ADR-097, ADR-115)                    -> M5
 *  - the strip left out when the marking is empty (ADR-115 decision 2: "always shown: no 'none'")                   -> M6
 *  - the order reversed, an unknown marking dropped, the floor ignored                                              -> M7, M8, M9
 *  - a sentence or marking printed unescaped                                                                        -> M10
 *  - the handling scheme served to a request with no bearer, as the real route's `PrincipalDep` refuses it          -> M11
 * Each planted fault is the real macro or template with one thing changed, rendered by the same function that finds nothing in the real
 * one (rule 15).
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import nunjucks from "nunjucks";
import { afterEach, describe, expect, it } from "vitest";
import { WITHHELD_ITEMS_SENTENCE, WITHHELD_SENTENCE, highestMarking, screenMarking } from "@ospreyflow/glass-shared";
import type * as Real from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { DEFAULT_PACK, packTemplateFolders } from "../../server/pack.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { PACK_TRENDS_WORDS, readDraft, seenOf } from "../../server/views/packTrendsWords.js";
import { placesFor } from "../../server/views/reportsNav.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { SYNTHETIC_ORDER, handlingSchemeConduit } from "./handlingSchemeConduit.js";
import { RECORD_ASSESSMENT, draftBody, figures, packItem, packsConduit } from "./packsConduit.js";
import type { PacksConduit, StoredItem, StoredPack } from "./packsConduit.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds the two declarations to the package's own types.
type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.highestMarking, typeof Stub.highestMarking>,
  Conforms<typeof Stub.highestMarking, typeof Real.highestMarking>,
  Conforms<typeof Real.screenMarking, typeof Stub.screenMarking>,
  Conforms<typeof Stub.screenMarking, typeof Real.screenMarking>,
] = [true, true, true, true];

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TREE = join(PAGES_DIR, "tree-govuk");

/** The pack-neutral pages, searched first on the GOV.UK tree (0.7.5, F4): `views/layout.njk` is the pack's frame. */
const VIEWS = join(PAGES_DIR, "views");
/**
 * The tree's environment as `server/app.ts` configures it: the pack-neutral pages, the design-system pack's templates (its frame and
 * its components), then the tree's folder; autoescape on.
 */
const envOver = (folder: string): nunjucks.Environment =>
  new nunjucks.Environment(new nunjucks.FileSystemLoader([VIEWS, ...packTemplateFolders(DEFAULT_PACK), folder], { noCache: true }), { autoescape: true });
const treeEnv = (): nunjucks.Environment => envOver(TREE);

const temps: string[] = [];
afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop() as string, { recursive: true, force: true });
});
/** A copy of the tree with one file replaced: a plant, never written into the real folder (tests run on several workers). */
function treeWith(file: string, text: string): string {
  const dir = mkdtempSync(join(tmpdir(), "f2-tree-"));
  temps.push(dir);
  cpSync(TREE, dir, { recursive: true });
  writeFileSync(join(dir, file), text);
  return dir;
}

const withheldCall = (args: string, env = treeEnv()): string =>
  env.renderString(`{% from "macros/withheld.njk" import withheld %}{{ withheld(${args}) }}`, { S: WITHHELD_SENTENCE });
const markingCall = (marking: string, env = treeEnv()): string =>
  env.renderString(`{% from "macros/marking.njk" import markingStrip %}{{ markingStrip(m) }}`, { m: marking });

const WITHHELD_MACRO = (): string => readFileSync(join(TREE, "macros", "withheld.njk"), "utf8");
const MARKING_MACRO = (): string => readFileSync(join(TREE, "macros", "marking.njk"), "utf8");

describe("the withheld macro", () => {
  it("M1: prints exactly one paragraph holding the sentence it is given, byte for byte", () => {
    expect(withheldCall("true, S")).toBe(`<p>${WITHHELD_SENTENCE}</p>\n`);
    expect(withheldCall('true, S, "pack-trends__withheld"')).toBe(`<p class="pack-trends__withheld">${WITHHELD_SENTENCE}</p>\n`);
    // Planted: the sentence retyped in the macro (so a change to the shared words would not reach the page).
    const retyped = WITHHELD_MACRO().replace("{{ sentence }}", "This case holds material you are not cleared to see");
    expect(retyped).not.toBe(WITHHELD_MACRO());
    expect(withheldCall("true, S", envOver(treeWith("macros/withheld.njk", retyped)))).not.toBe(`<p>${WITHHELD_SENTENCE}</p>\n`);
  });

  it("M2: prints nothing at all, not an empty element, unless `shown` is exactly true", () => {
    for (const shown of ["false", "undefined", "null", '"true"', "1", '"yes"', "[]"]) expect(withheldCall(`${shown}, S`), shown).toBe("");
    // Planted: the test written `{% if shown %}`, so a truthy string prints.
    const truthy = WITHHELD_MACRO().replace(/\{%-?\s*if shown === true\s*-?%\}/, (m) => m.replace("shown === true", "shown"));
    expect(truthy).not.toBe(WITHHELD_MACRO());
    expect(withheldCall('"true", S', envOver(treeWith("macros/withheld.njk", truthy)))).not.toBe("");
  });

  it("M3: takes no number: its only arguments are shown, sentence and classes, and a fourth value is printed nowhere", () => {
    const signature = /\{%-?\s*macro\s+withheld\(([^)]*)\)/.exec(WITHHELD_MACRO());
    expect(signature?.[1]?.split(",").map((a) => a.trim())).toEqual(["shown", "sentence", "classes"]);
    expect(withheldCall('true, S, "c", 4242')).not.toContain("4242");
    // Planted: a count argument added and printed.
    const counted = WITHHELD_MACRO()
      .replace("withheld(shown, sentence, classes)", "withheld(shown, sentence, classes, count)")
      .replace("{{ sentence }}", "{{ sentence }} {{ count }}");
    expect(counted).not.toBe(WITHHELD_MACRO());
    expect(withheldCall('true, S, "c", 4242', envOver(treeWith("macros/withheld.njk", counted)))).toContain("4242");
  });

  it("M10: prints a sentence holding markup escaped", () => {
    const out = treeEnv().renderString(`{% from "macros/withheld.njk" import withheld %}{{ withheld(true, s) }}`, { s: "<script>x</script>" });
    expect(out).toBe("<p>&lt;script&gt;x&lt;/script&gt;</p>\n");
    const unsafe = WITHHELD_MACRO().replace("{{ sentence }}", "{{ sentence | safe }}");
    expect(unsafe).not.toBe(WITHHELD_MACRO());
    const planted = envOver(treeWith("macros/withheld.njk", unsafe)).renderString(`{% from "macros/withheld.njk" import withheld %}{{ withheld(true, s) }}`, {
      s: "<script>x</script>",
    });
    expect(planted).toContain("<script>");
  });
});

// ------------------------------------------------------------------------------------------------ the first caller, /packs/trends

/** Main's template line, as it was before F2 (`tree-govuk/pack-trends.njk` at `fa7861f67`; `views/pack-trends.njk` since 0.7.5 batch 4). */
const MAIN_WITHHELD_LINES = `{% if view.withheld %}<p class="pack-trends__withheld">{{ words.withheld }}</p>\n{% endif %}`;
const IMPORT_LINE = `{% from "macros/withheld.njk" import withheld %}\n`;
const CALL_LINE = `{{ withheld(view.withheld, words.withheld, "pack-trends__withheld") }}`;

const PACK_TRENDS = (): string => readFileSync(join(VIEWS, "pack-trends.njk"), "utf8");

/** A copy of the pack-neutral pages with one file replaced, searched before the real ones: a plant, never written into the real folder. */
function viewsWith(file: string, text: string): string {
  const dir = mkdtempSync(join(tmpdir(), "f2-views-"));
  temps.push(dir);
  cpSync(VIEWS, dir, { recursive: true });
  writeFileSync(join(dir, file), text);
  return dir;
}
/** The environment over a copy of the pack-neutral pages (`viewsWith`), then the pack's templates and the tree. */
const viewsEnv = (dir: string): nunjucks.Environment =>
  new nunjucks.Environment(new nunjucks.FileSystemLoader([dir, ...packTemplateFolders(DEFAULT_PACK), TREE], { noCache: true }), { autoescape: true });
/** The template as main held it: the import taken out and the call put back as the two lines it replaced. */
function mainTemplate(): string {
  const now = PACK_TRENDS();
  if (!now.includes(IMPORT_LINE) || !now.includes(CALL_LINE)) throw new Error("pack-trends.njk does not import and call the macro");
  return now.replace(IMPORT_LINE, "").replace(CALL_LINE, MAIN_WITHHELD_LINES);
}

const conduits: PacksConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const CASE = "case-estuary";
const ITEMS: StoredItem[] = [
  { item: packItem({ id: "item-harbour", kind: "trend", trend_id: "trend-harbour", trend: figures({ title: "Harbour meetings", points: [{ period_start: "2026-10-05T00:00:00Z", value: 3 }] }) }) },
  { item: packItem({ id: "item-ferry", kind: "trend", trend_id: "trend-ferry", trend: figures({ title: "Ferry crossings", points: [{ period_start: "2026-10-12T00:00:00Z", value: 2 }] }) }) },
];
const PACK: StoredPack = {
  id: "pack-estuary",
  case_id: CASE,
  title: "Estuary movements",
  created_by: "someone-synthetic",
  created_at: "2026-11-01T09:00:00Z",
  updated_at: "2026-11-02T12:00:00Z",
  items: ITEMS,
};

async function trendsPage(hide: string[]): Promise<{ html: string; body: Record<string, unknown> }> {
  const token = bearer();
  const pack = { ...PACK, items: ITEMS.map((s) => (hide.includes(String(s.item["id"])) ? { ...s, hiddenFrom: [token] } : s)) };
  const conduit = await packsConduit({ readers: [{ token, rights: [RECORD_ASSESSMENT], cases: { [CASE]: "viewer" } }], cases: [CASE], packs: [pack] });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const signIn = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(signIn);
  const res = await request(app).get(`/packs/trends?case=${CASE}&pack=pack-estuary`).set("Cookie", cookie);
  expect(res.status).toBe(200);
  return { html: res.text, body: draftBody(pack, token) };
}

const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html.replace(/<!--[\s\S]*?-->/g, ""))?.[1] ?? "";
/** The page's main as a template draws it from the same view the real page was drawn from, with the move form the real page offers
 * a working pack of two trends or more (GR4b), its token the real page's own. */
const drawnBy = (folder: string, body: Record<string, unknown>, html: string): string => {
  const view = readDraft(body);
  const order = view !== undefined && view.working && view.trends.length > 1 ? { action: `/packs/trends?case=${CASE}&pack=pack-estuary`, seen: seenOf(view) } : undefined;
  const csrfToken = /name="_csrf" value="([^"]*)"/.exec(html)?.[1];
  // 0.7.5 batch 4: the Reports places (the packs Conduit answers no rights read, so Figures alone) and the way back to the pack.
  const places = placesFor(new Set(PAGES.map((p) => p.path)), undefined, CASE, "packs");
  const backToPack = `/packs?case=${CASE}&pack=pack-estuary`;
  return mainOf(viewsEnv(folder).render("pack-trends.njk", { title: PACK_TRENDS_WORDS.title, page: "pack-trends", words: PACK_TRENDS_WORDS, view: { ...view, places }, order, csrfToken, backToPack }));
};

describe("/packs/trends, the macro's first caller", () => {
  it("M4: draws the page byte for byte as main's template did, with the sentence and without it", async () => {
    const mainTree = viewsWith("pack-trends.njk", mainTemplate());
    for (const hide of [["item-ferry"], []]) {
      const { html, body } = await trendsPage(hide);
      const real = mainOf(html);
      expect(real.length).toBeGreaterThan(0);
      expect(real).toBe(drawnBy(mainTree, body, html));
      expect(real.includes(`<p class="pack-trends__withheld">${WITHHELD_ITEMS_SENTENCE}</p>\n`)).toBe(hide.length > 0);
      if (hide.length === 0) expect(real).not.toContain(WITHHELD_ITEMS_SENTENCE);
    }
    // Planted: the class dropped from the call. The same comparison finds it.
    const { body } = await trendsPage(["item-ferry"]);
    const dropped = viewsWith("pack-trends.njk", PACK_TRENDS().replace(CALL_LINE, "{{ withheld(view.withheld, words.withheld) }}"));
    expect(drawnBy(dropped, body, "")).not.toBe(drawnBy(mainTree, body, ""));
  });
});

// ------------------------------------------------------------------------------------------------ the marking strip

describe("the marking strip macro", () => {
  it("M5: is a neutral note labelled Protective marking, with the marking as its only text, no style and no colour by marking", () => {
    const out = markingCall("OFFICIAL");
    expect(out).toBe('<div role="note" aria-label="Protective marking" class="classification-strip">OFFICIAL</div>\n');
    for (const m of ["OFFICIAL-SENSITIVE", "SECRET"]) {
      const other = markingCall(m);
      expect(other.replace(m, "OFFICIAL")).toBe(out);
      expect(other).not.toMatch(/style=|--|colour|color|red|amber|green/i);
    }
    // Planted: a colour class chosen by marking.
    const coloured = MARKING_MACRO().replace('class="classification-strip"', 'class="classification-strip classification-strip--{{ marking | lower }}"');
    expect(coloured).not.toBe(MARKING_MACRO());
    const planted = markingCall("SECRET", envOver(treeWith("macros/marking.njk", coloured)));
    expect(planted.replace("SECRET", "OFFICIAL")).not.toBe(out);
  });

  it("M6: is drawn when the marking is empty: there is no 'none'", () => {
    expect(markingCall("")).toBe('<div role="note" aria-label="Protective marking" class="classification-strip"></div>\n');
    const skipped = MARKING_MACRO().replace(/(\{%-?\s*macro markingStrip\(marking\)\s*-?%\})/, "$1{% if marking %}").replace(/(\{%-?\s*endmacro)/, "{% endif %}$1");
    expect(skipped).not.toBe(MARKING_MACRO());
    expect(markingCall("", envOver(treeWith("macros/marking.njk", skipped)))).toBe("");
  });

  it("M10: prints a marking holding markup escaped", () => {
    expect(markingCall("<script>x</script>")).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(markingCall("<script>x</script>")).not.toContain("<script>");
  });
});

describe("the marking order, kept once in glass-shared", () => {
  const ORDER = [...SYNTHETIC_ORDER];
  it("M7: the highest of the markings, in the scheme's order", () => {
    expect(highestMarking(["OFFICIAL", "SECRET"], ORDER)).toBe("SECRET");
    expect(highestMarking(["SECRET", "OFFICIAL"], ORDER)).toBe("SECRET");
    expect(highestMarking([], ORDER)).toBe("OFFICIAL");
  });
  it("M8: an unknown marking is shown as itself, ranked above all", () => {
    expect(highestMarking(["SECRET", "UNKNOWN MARK"], ORDER)).toBe("UNKNOWN MARK");
  });
  it("M9: never below the floor", () => {
    expect(screenMarking([], ORDER, "OFFICIAL-SENSITIVE")).toBe("OFFICIAL-SENSITIVE");
    expect(screenMarking(["SECRET"], ORDER, "OFFICIAL-SENSITIVE")).toBe("SECRET");
    expect(screenMarking(["OFFICIAL"], ORDER, null)).toBe("OFFICIAL");
  });
});

// ------------------------------------------------------------------------------------------------ the read the strip will rest on

describe("GET /v1/handling-scheme's fixture", () => {
  it("M11: refuses a request with no bearer, or an unknown one, with 401, as the real route's PrincipalDep does", async () => {
    const token = bearer();
    const fixture = await handlingSchemeConduit({ tokens: [token] });
    try {
      const none = await fetch(`${fixture.url}/v1/handling-scheme`);
      expect(none.status).toBe(401);
      expect(await none.json()).toEqual({ detail: "Not authenticated" });
      const stranger = await fetch(`${fixture.url}/v1/handling-scheme`, { headers: { authorization: `Bearer ${bearer()}` } });
      expect(stranger.status).toBe(401);
      const known = await fetch(`${fixture.url}/v1/handling-scheme`, { headers: { authorization: `Bearer ${token}` } });
      expect(known.status).toBe(200);
      expect(((await known.json()) as { classification: string[] }).classification).toEqual([...SYNTHETIC_ORDER]);
    } finally {
      await fixture.stop();
    }
  });
});
