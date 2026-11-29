// The parts of the "events elsewhere" sentence (slice GG3c): the fixed words and each case named, in the route's order, with the words
// that follow it, so a page can draw each name as a link to its case. Joined, the parts are the sentence itself, word for word, which
// `eventsElsewhere.test.ts` (unchanged by the move) holds; this file holds that the parts are that sentence and lose no case.
import { describe, expect, it } from "vitest";

import { eventsElsewhereParts, eventsElsewhereSentence } from "./eventsElsewhere";

const held = (n: number) => Array.from({ length: n }, (_, i) => ({ investigation_id: `c-${i}`, name: i === 1 ? null : `Case ${i}` }));

describe("eventsElsewhereParts", () => {
  it("is nothing whenever the sentence is nothing", () => {
    expect(eventsElsewhereParts({ has_events: true, held_by: held(2) })).toBeNull();
    expect(eventsElsewhereParts({ has_events: false, held_by: [] })).toBeNull();
    expect(eventsElsewhereParts(null)).toBeNull();
  });

  it("names every holder in the route's order, with its id, an untitled one as such, and the words after each", () => {
    expect(eventsElsewhereParts({ has_events: false, held_by: held(3) })).toEqual({
      lead: "This case holds no events of its own: events stay with the case they were loaded into. The events of the datasets it reads are in ",
      cases: [
        { investigation_id: "c-0", name: "Case 0", after: ", " },
        { investigation_id: "c-1", name: "an untitled case", after: " and " },
        { investigation_id: "c-2", name: "Case 2", after: "." },
      ],
    });
  });

  it("joined, is the sentence, for one holder and for many", () => {
    for (const n of [1, 2, 3, 7]) {
      const found = { has_events: false, held_by: held(n) };
      const parts = eventsElsewhereParts(found);
      expect(parts?.cases).toHaveLength(n);
      expect(`${parts?.lead ?? ""}${(parts?.cases ?? []).map((c) => `${c.name}${c.after}`).join("")}`).toBe(eventsElsewhereSentence(found));
    }
  });
});
