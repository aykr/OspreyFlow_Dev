/**
 * The GOV.UK tree's two shared macros (slice F2; the owner's rulings D295 and D297 of 28 November 2026): the withheld sentence
 * (`tree-govuk/macros/withheld.njk`) and the protective marking strip (`tree-govuk/macros/marking.njk`), with the marking order's pure
 * functions kept once in `packages/glass-shared` (ADR-152 decision 6) and read back by the React strip.
 *
 * Each macro is rendered through the tree's own nunjucks environment, configured as the service configures it (`server/app.ts`: the
 * tree's folder, autoescape on). The withheld macro's first caller, `/packs/trends`, went with the report packs (the owner's ruling R124,
 * ADR-113 Amendment 6), and its byte-for-byte case (M4) with it; the macro's real call site is now Admin › Operations, whose withheld
 * counts `admin-operations.test.ts` holds.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the sentence retyped in the macro, or printed more than once                                                   -> M1
 *  - anything printed when `shown` is not exactly `true` (a truthy string or number prints)                         -> M2
 *  - an argument a count could arrive in (ADR-124 decision 5: "It shows no number")                                 -> M3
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
import { placesFor } from "../../server/views/reportsNav.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { SYNTHETIC_ORDER, handlingSchemeConduit } from "./handlingSchemeConduit.js";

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
    const skipped = MARKING_MACRO().replace(/(\{%-?\s*macro markingStrip\([^)]*\)\s*-?%\})/, "$1{% if marking %}").replace(/(\{%-?\s*endmacro)/, "{% endif %}$1");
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
