/**
 * Batch 2 (0.7.5, REQ-028): the live graph's short messages say in plain words what happened and whether anything needs doing. The
 * close that clears them is the browser case B2N3 (`test/govuk/live-graph-expand.spec.ts`).
 *
 * Which test fails if it is broken (rule 12):
 *  - "No more links among these" said again, or with no word of whether anything needs doing                -> B2N1
 *  - "Nothing new: everything … is already in view" said again, or with no word of whether anything needs doing -> B2N2
 */
import { describe, expect, it } from "vitest";

import { describeEmptyExpansion, linksAmongNotice } from "@ospreyflow/glass-shared";

describe("the live graph's short messages (REQ-028)", () => {
  it("B2N1: no link added among the items says so, that every link is already drawn, and that nothing needs doing", () => {
    expect(linksAmongNotice(0)).toBe("No links were added: every link among these items is already on the graph. Nothing needs doing.");
  });

  it("B2N2: an expansion that adds nothing says so, why, and that nothing needs doing", () => {
    const said = describeEmptyExpansion({ rootId: "a", nodeIds: ["a", "b"], edgeIds: ["e"], hasNode: () => true, hasEdge: () => true, edgeType: null });
    expect(said).toBe("Nothing was added: everything linked to this item is already on the graph. Nothing needs doing.");
  });
});
