/**
 * Batch 2 (0.7.5): every page of the graph family keeps the every-page rules (the kit's `checkPage`: REQ-010, REQ-006, REQ-009,
 * REQ-008, REQ-062, REQ-050 and the accessibility check), opened with the kit against the graph's recording and each page's own answers.
 *
 * Which test fails if it is broken (rule 12): a page of the family breaking an every-page rule -> its own B2E case, by its path. The
 * pages with a richer world of their own are checked in their own files, against it: B2E2 `patterns`, B2E3 `explore`, B2E7
 * `connection-strength`, B2E8 `case-history`, B2E9 `saved-view`, B2E10 `batch-expansion` (each `test/govuk/<name>.test.ts`).
 */
import { afterEach, describe, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Answer, Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { FAMILY_ANSWERS } from "./familyAnswers.js";

afterEach(closeAll);

const graphWith = (...answers: Answer[]): Recording => {
  const base = recording("graph");
  return { ...base, answers: [...answers, ...base.answers] };
};

const PAGES: [string, string][] = [
  ["B2E1", "/cases/graph?case=c-harbour"],
  ["B2E4", "/cases/connections?case=c-harbour"],
  ["B2E5", "/cases/paths?case=c-harbour"],
  ["B2E6", "/cases/graph/add?case=c-harbour"],
];

describe("every page of the graph family keeps the every-page rules", () => {
  for (const [id, path] of PAGES) {
    it(`${id}: ${path}`, async () => {
      await checkPage(await openPage(path, { recording: graphWith(...FAMILY_ANSWERS) }));
      // The accessibility check of the graph page, the family's largest, takes several seconds under a full run.
    }, 20_000);
  }
});
