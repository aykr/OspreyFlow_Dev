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

  it("RP3: no words a page draws name a report pack", () => {
    // The model page's "Packs" are the case's domain packs (ADR-126), another thing of the same word.
    const OTHER_PACKS = new Set(["modelLiveWords.ts"]);
    const wordFiles = readdirSync(join(SERVER, "views")).filter((f) => f.endsWith("Words.ts") && !OTHER_PACKS.has(f)).map((f) => join(SERVER, "views", f));
    const views = readdirSync(VIEWS).filter((f) => f.endsWith(".njk")).map((f) => join(VIEWS, f));
    const said: string[] = [];
    for (const file of [...wordFiles, ...views]) {
      readFileSync(file, "utf8").split("\n").forEach((line, i) => {
        // Words in quotes only, outside comments (a comment's history is not drawn); demo packs and domain packs are other things.
        if (/^\s*(\*|\/\/|\/\*\*|\{#)/.test(line)) return;
        const quoted = line.match(/"[^"]*"|`[^`]*`/g) ?? [];
        if (quoted.some((q) => /\b(report packs?|Packs\b|a pack\b|the pack\b|pack's|Add to pack|Create pack|Published packs)/.test(q) && !/demo pack|domain pack/i.test(q)))
          said.push(`${file.replace(SERVER, "server/").replace(VIEWS, "views/")}:${i + 1}`);
      });
    }
    expect(said).toEqual([]);
  });
});
