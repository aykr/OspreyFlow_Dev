// The suggested mapping's rule (slice IS4m1b; ADR-140 Amendment 23 point 7; INDEX.md O10 (a); Scenario MF, rows MF10 to MF12):
// golden cases. A suggestion is only ever a suggestion: this function binds nothing, and the page draws each with its own
// "Use this suggestion"; nothing here is stored.
import { describe, expect, it } from "vitest";

import { SUGGESTION_THRESHOLD, suggestMapping } from "./suggestMapping";
import type { SuggestColumn } from "./suggestMapping";

const CATALOGUE = [
  { name: "msisdn", arity: 1, parts: [] },
  { name: "datetime", arity: 1, parts: [] },
  { name: "email", arity: 1, parts: [] },
  { name: "person_name", arity: 1, parts: ["family", "given"] },
  { name: "coordinate_lon", arity: 2, parts: [] },
];
const col = (name: string, ...matches: [string, number][]): SuggestColumn => ({ name, matches: matches.map(([adapter, rate]) => ({ adapter, rate })) });
const none = new Set<string>();

describe("suggestMapping", () => {
  it("MF11: the threshold is the profiler's, 0.6: 0.59 is not suggested, 0.6 is", () => {
    expect(SUGGESTION_THRESHOLD).toBe(0.6);
    expect(suggestMapping(["msisdn"], [col("contact_number", ["msisdn", 0.59])], none, CATALOGUE)).toEqual([]);
    expect(suggestMapping(["msisdn"], [col("contact_number", ["msisdn", 0.6])], none, CATALOGUE)).toEqual([{ field: "msisdn", column: "contact_number", adapter: "msisdn", rate: 0.6 }]);
  });

  it("suggests a column whose recognised adapter names the field", () => {
    expect(suggestMapping(["msisdn"], [col("delivered_at", ["datetime", 1]), col("contact_number", ["msisdn", 0.98])], none, CATALOGUE)).toEqual([
      { field: "msisdn", column: "contact_number", adapter: "msisdn", rate: 0.98 },
    ]);
  });

  it("suggests a column of the field's own name, through what the profile recognised it as", () => {
    expect(suggestMapping(["delivered_at"], [col("delivered_at", ["datetime", 1], ["msisdn", 0])], none, CATALOGUE)).toEqual([{ field: "delivered_at", column: "delivered_at", adapter: "datetime", rate: 1 }]);
    // A column of the field's name that the profile recognised as nothing is no suggestion: a suggestion is the profile's.
    expect(suggestMapping(["notes"], [col("notes")], none, CATALOGUE)).toEqual([]);
  });

  it("ranks by rate, the column's order breaking a tie", () => {
    const columns = [col("mobile", ["msisdn", 0.7]), col("contact_number", ["msisdn", 0.98]), col("phone", ["msisdn", 0.98])];
    expect(suggestMapping(["msisdn"], columns, none, CATALOGUE)).toEqual([{ field: "msisdn", column: "contact_number", adapter: "msisdn", rate: 0.98 }]);
  });

  it("suggests no column already read or ignored, and no column twice", () => {
    expect(suggestMapping(["msisdn"], [col("contact_number", ["msisdn", 0.98])], new Set(["contact_number"]), CATALOGUE)).toEqual([]);
    // Two fields wanting one column: the first field in the list has it, the other none.
    expect(suggestMapping(["msisdn", "contact_number"], [col("contact_number", ["msisdn", 0.98])], none, CATALOGUE)).toEqual([{ field: "msisdn", column: "contact_number", adapter: "msisdn", rate: 0.98 }]);
  });

  it("suggests only an adapter of the catalogue that takes one column and no part", () => {
    expect(suggestMapping(["imei"], [col("handset", ["imei", 1])], none, CATALOGUE)).toEqual([]);
    expect(suggestMapping(["coordinate_lon"], [col("coordinate_lon", ["coordinate_lon", 1])], none, CATALOGUE)).toEqual([]);
    expect(suggestMapping(["person_name"], [col("driver", ["person_name", 1])], none, CATALOGUE)).toEqual([]);
  });

  it("gives its suggestions in the fields' order, and the same answer every time", () => {
    const columns = [col("sent_at", ["datetime", 0.9]), col("contact_number", ["msisdn", 0.98]), col("email", ["email", 0.8])];
    const once = suggestMapping(["email", "msisdn", "datetime"], columns, none, CATALOGUE);
    expect(once.map((s) => s.field)).toEqual(["email", "msisdn", "datetime"]);
    expect(suggestMapping(["email", "msisdn", "datetime"], columns, none, CATALOGUE)).toEqual(once);
  });
});
