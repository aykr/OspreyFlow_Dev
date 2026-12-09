/**
 * The withheld sentence on the GOV.UK tree (slice SB1; ADR-124 decision 5, invariant I21; scenario SB, SB10 to SB15): a built page
 * whose route sends a withheld yes or no for what the page draws says the shared sentence once, with no number, and nothing at all
 * otherwise; a page whose route sends no such flag never guesses one.
 *
 * **The built pages and the flags their routes send** (SB1's list, read from each page's own reader and the route's model):
 *  - `/packs/trends` was the first, and went with the report packs (the owner's ruling R124, ADR-113 Amendment 6), with its page cases
 *    SB10 to SB13 and SB15. The macro's one caller now is Admin › Operations (`views/admin/operations.njk`), whose withheld counts
 *    `admin-operations.test.ts` holds.
 *  - `/cases/boards` (a board): each node's and link's `Provenance.sources_withheld` (`packages/schemas/domain.py`), about its
 *    sources. The page draws no sources (`boardsWords.ts`: `sources` and `sources_withheld` are left), so it says nothing of them.
 *  - every other built page (Help, the statements, Admin's People, the alert monitoring figures (`ReportFigures`), the cases list and
 *    a case's page, the alert queue (entries withheld whole, no flag) and the document reader (`DocumentReaderView`)): no withheld
 *    flag is sent, so none of them says the sentence. The list is SB1's report's; this file names no route list of its own.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a sentence on a page whose route sends no flag                -> SB14
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import { WITHHELD_ITEMS_SENTENCE, WITHHELD_SENTENCE } from "@ospreyflow/glass-shared";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");
const SENTENCES = [WITHHELD_SENTENCE, WITHHELD_ITEMS_SENTENCE, "Some sources are withheld."];

describe("the withheld sentence", () => {
  it("SB14: a page whose route sends no flag never says a sentence: only the pages that read one call the macro", () => {
    // Which templates call the macro, against which page modules' readers read a `withheld` flag the page draws.
    // 0.7.5 batch 4: the pack-neutral pages (`views/`) are read as well as the tree's own. Admin › Operations, in `views/admin/`, is
    // the macro's one caller since R124; it reads a withheld flag its route sends.
    const tree = join(PAGES_DIR, "tree-govuk");
    const views = join(PAGES_DIR, "views");
    const callers = [tree, views].flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith(".njk") && /\{\{\s*withheld\(/.test(read(dir, f))));
    expect(callers).toEqual([]);
    expect(read(views, "admin", "operations.njk")).toMatch(/\{\{\s*withheld\(/);
    // No template writes a withheld sentence of its own, outside the macro (the words are the shared package's alone).
    for (const dir of [tree, views]) {
      for (const f of readdirSync(dir).filter((n) => n.endsWith(".njk"))) {
        for (const sentence of SENTENCES) expect(read(dir, f), f).not.toContain(sentence);
      }
    }
    // The board page reads the provenance's `sources_withheld` and draws no sources, so it calls no sentence.
    expect(read(PAGES_DIR, "server", "views", "boardsWords.ts")).toMatch(/left: \[[^\]]*"sources_withheld"/);
    // Planted: a template saying the sentence without the route's flag is found by the same reading.
    // The boards page moved to views/ in 0.7.5 (batch 3, M6): the plant is made in its template there.
    const planted = read(PAGES_DIR, "views", "boards.njk").replace("{% block content %}", `{% block content %}<p>${WITHHELD_SENTENCE}</p>`);
    expect(planted).toContain(WITHHELD_SENTENCE);
  });
});
