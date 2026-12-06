/**
 * The Studio pages' plain helpers are held to the shared package's (slice IS5a).
 *
 * `server/views/studioWords.ts` writes a few functions once more than `packages/glass-shared` has them, because the server's
 * `NodeNext` build cannot import the shared package's extension-less source (the file's header says so). This test is what
 * keeps the copies honest: each is run on the same inputs as the shared one, and a copy that drifts is red.
 *
 * Which test fails if a copy drifts (rule 12): `modelInWords` and `releaseName` and the Needs-you words (`reminder`, `reminderTip`, `unreadProposals`), each by name below; the planted case at the end shows the comparison itself can fail (rule 15).
 */
import { beforeAll, describe, expect, it } from "vitest";

import { NEEDS_YOU_WORDS, modelInWords, releaseName } from "../../server/views/studioWords.js";

/**
 * The shared package, loaded when the test runs and named by a variable, so that the compiler does not read it: it cannot
 * (its files have no extensions on their relative imports, which `NodeNext` needs), and that is the reason this test exists.
 * The test runner resolves it as any package.
 */
interface Shared {
  modelInWords(packs: readonly string[] | undefined): string;
  releaseName(datasetName: string): string;
  NEEDS_YOU_WORDS: { reminder(n: number): string; reminderTip: string; unreadProposals: string };
}
const SHARED = "@ospreyflow/glass-shared";
let shared: Shared;
beforeAll(async () => {
  shared = (await import(/* @vite-ignore */ SHARED)) as Shared;
});

// Load data is keyed by the dataset, never a case (R102, FC14): the case-to-dataset helpers (`studioDatasets`, `currentDataset`,
// `caseForDataset`) are no longer the pages', so they are not held to the shared package's here.
describe("the pages' helpers answer as the shared package's do", () => {
  it("modelInWords: the core, then each pack in the catalogue's order", () => {
    for (const packs of [undefined, [], ["niem"], ["stix", "fibo"], ["niem", "fibo", "stix"], ["unknown"]]) {
      expect(modelInWords(packs)).toBe(shared.modelInWords(packs));
    }
  });

  it("releaseName: a name as Kubernetes takes one", () => {
    for (const name of ["Prison Intelligence — 2026", "  ", "Harbour prison extract (synthetic)", "x".repeat(90), "A.b-C"]) {
      expect(releaseName(name)).toBe(shared.releaseName(name));
    }
  });

  it("NEEDS_YOU_WORDS: the reminder for any count, its tip, and the line for a count that could not be read", () => {
    for (const n of [0, 1, 2, 7, 120]) expect(NEEDS_YOU_WORDS.reminder(n)).toBe(shared.NEEDS_YOU_WORDS.reminder(n));
    expect(NEEDS_YOU_WORDS.reminderTip).toBe(shared.NEEDS_YOU_WORDS.reminderTip);
    expect(NEEDS_YOU_WORDS.unreadProposals).toBe(shared.NEEDS_YOU_WORDS.unreadProposals);
  });

  it("a Needs-you word that drifted would be caught: the comparison can fail", () => {
    const drifted = { ...NEEDS_YOU_WORDS, reminderTip: `${NEEDS_YOU_WORDS.reminderTip} Changed.` };
    expect(drifted.reminderTip).not.toBe(shared.NEEDS_YOU_WORDS.reminderTip);
    expect(drifted.reminder(2)).toBe(shared.NEEDS_YOU_WORDS.reminder(2));
  });

  it("a copy that drifted would be caught: the comparison can fail", () => {
    const drifted = (packs: readonly string[] | undefined) => modelInWords(packs).replace(" + ", " and ");
    expect(drifted(["niem"])).not.toBe(shared.modelInWords(["niem"]));
  });
});
