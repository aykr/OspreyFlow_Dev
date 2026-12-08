/**
 * Report packs removed; dossiers publish (the owner's ruling R124 of 6 December 2026, which supersedes R118; ADR-113 Amendment 6). No
 * page, menu, tab or case part offers a report pack; "Publish a closed version" stays a dossier feature, and Reports › Published lists
 * published dossiers (FC12). The Studio's domain packs and Admin's demo packs are other things of the same word, and stay.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a page served at `/packs` or `/packs/trends`, in the page list or by the app                                   -> RP1
 *  - a Packs tab in the Reports tab row, or a Packs part in the case's parts                                        -> RP2
 *  - any words a page draws that name a report pack                                                                 -> RP3
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { ALL_PAGES } from "../../server/allPages.js";
import { CASE_PART_GROUPS, ONE_THING_PAGES } from "../../server/views/casePartsWords.js";
import { REPORTS_LEAVES } from "../../server/views/rulesAndAlertsNav.js";

const SERVER = fileURLToPath(new URL("../../server/", import.meta.url));
const VIEWS = fileURLToPath(new URL("../../views/", import.meta.url));
const TREE = fileURLToPath(new URL("../../tree-govuk/", import.meta.url));
const SHARED = fileURLToPath(new URL("../../../../packages/glass-shared/src/", import.meta.url));
/** Every source a page draws words from, with the label a finding is named by. */
const MODULES = fileURLToPath(new URL("../../modules/", import.meta.url));
const THEME = fileURLToPath(new URL("../../../../packages/themes/govuk/", import.meta.url));
const SOURCES: [string, string][] = [
  [SERVER, "server/"], [VIEWS, "views/"], [TREE, "tree-govuk/"], [SHARED, "glass-shared/src/"], [MODULES, "modules/"], [THEME, "themes/govuk/"],
];
/** Words that name a report pack, as a page would draw them. */
const PACK_WORDS = /\b(report packs?|Packs?\b|packs\b|this pack\b|a pack\b|the pack\b|pack's|Add to pack|Create pack|Published packs)/;
/** A string with no space in it is a key, a path or a class name, not words a page draws: only the capitalised word is read there. */
const isWordsAboutPacks = (q: string): boolean => PACK_WORDS.test(q) && (/\s/.test(q.replace(/^["`']|["`']$/g, "")) || /Packs?\b/.test(q));
/** Other things of the same word: the case's domain packs (ADR-126), Admin's demo packs, and the design system's pack. */
const OTHER_PACKS = /domain packs?|demo[- ]packs?|starter packs?|tile packs?|design[- ]system|GOV\.UK pack|POLE core|packs: \{\}|\.packs\b|panelPacks|modelInWords|v1\/ingest\/packs|view\.kind/i;

/** The model pages' "Packs" are the dataset's domain packs (ADR-126), another thing of the same word. */
const OTHER_PACK_FILES = new Set(["views/modelLiveWords.ts", "views/modelPanels.ts"]);

/** Every `.ts` and `.njk` file under `root`, recursively. */
function walk(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    if (entry.isDirectory()) return walk(path);
    return /\.(ts|njk)$/.test(entry.name) && !entry.name.endsWith(".d.ts") ? [path] : [];
  });
}

describe("report packs removed (R124)", () => {
  it("RP1: no page is served under /packs", () => {
    const paths = ALL_PAGES.map((p) => p.path);
    expect(paths.filter((p) => p === "/packs" || p.startsWith("/packs/"))).toEqual([]);
    expect(paths).toContain("/reports/published");
  });

  it("RP2: no Packs tab in the Reports tab row, and no Packs part of a case", () => {
    expect(REPORTS_LEAVES.map((l) => l.text)).not.toContain("Packs");
    expect(REPORTS_LEAVES.map((l) => l.path)).not.toContain("/packs");
    const parts = CASE_PART_GROUPS.flatMap((g) => g.parts);
    expect(parts.filter((p) => /pack/i.test(`${p.path} ${p.text} ${p.hint}`))).toEqual([]);
    expect(ONE_THING_PAGES.filter((p) => p.path.startsWith("/packs"))).toEqual([]);
    expect(parts.find((p) => p.path === "/reports/published")?.text).toBe("Published");
  });

  it("RP3: no words a page draws name a report pack, from any source a page draws words from", () => {
    // Review M1 (16:02): the first RP3 read `views/*Words.ts` and `views/*.njk` alone, and went green with Home's card saying
    // "report packs" (`glass-shared`'s `HOME_CARD_WORDS`). Every source a page draws words from is read now: the server's own
    // TypeScript and templates, the tree's, and the shared package's. A template's words are its text, so every line of a template
    // is read; TypeScript's are its strings. Comments are history, not drawn. Domain packs (ADR-126), demo packs and the design
    // system's pack are other things of the same word, and are named where they are.
    const said: string[] = [];
    for (const [root, label] of SOURCES) {
      for (const file of walk(root)) {
        const template = file.endsWith(".njk");
        // A template's comment blocks span lines: each is blanked, its line breaks kept, so a line is numbered as in the file.
        const text = readFileSync(file, "utf8").replace(/\{#[\s\S]*?#\}/g, (c) => c.replace(/[^\n]/g, " "));
        if (OTHER_PACK_FILES.has(file.slice(root.length))) continue;
        text.split("\n").forEach((line, i) => {
          if (/^\s*(\*|\/\/|\/\*\*|\{#)/.test(line)) return;
          const drawn = template ? [line.replace(/\{#.*?#\}/g, "")] : (line.match(/"[^"]*"|`[^`]*`|'[^']*'/g) ?? []);
          if (drawn.some((q) => isWordsAboutPacks(q) && !OTHER_PACKS.test(q))) said.push(`${label}${file.slice(root.length)}:${i + 1}`);
        });
      }
    }
    expect(said).toEqual([]);
  });

  it("RP3b: the reading finds a pack word where a page draws one (rule 15: Home's sentence as it stood, in a Words file and a template)", () => {
    const home = "build trends and report packs.";
    expect(PACK_WORDS.test(`"${home}"`) && !OTHER_PACKS.test(`"${home}"`)).toBe(true);
    expect(PACK_WORDS.test("<p>Add to pack</p>")).toBe(true);
    // The sentences the first widening found, as the code holds them (a quoted string), and the other spellings.
    const drawn = (text: string): boolean => isWordsAboutPacks(`"${text}"`) && !OTHER_PACKS.test(text);
    expect(drawn("Some items of this pack are not included in this export.")).toBe(true);
    expect(drawn("Some items of this pack are not shown to you, so you cannot publish it.")).toBe(true);
    expect(drawn("Open the packs for this case.")).toBe(true);
    expect(drawn("Pack")).toBe(true);
    // Other things of the same word stay unflagged, in the shapes the code holds them.
    expect(drawn("Choose the domain packs for this case.")).toBe(false);
    expect(drawn("Load a demo pack into a case.")).toBe(false);
    expect(drawn("demo-packs")).toBe(false);
    expect(drawn("packs")).toBe(false);
    expect(SOURCES.map(([, label]) => label)).toEqual(expect.arrayContaining(["modules/", "themes/govuk/"]));
    expect(PACK_WORDS.test("`the case's domain packs`") && !OTHER_PACKS.test("`the case's domain packs`")).toBe(false);
  });
});
