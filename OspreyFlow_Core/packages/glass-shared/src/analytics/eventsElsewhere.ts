// Where a case's events are, said in words (`06_DECISIONS.md` ADR-099 Amendment 9): events stay with
// the case they were loaded into, so a case that only reads a dataset has none of its own. The
// server names only cases the reader can open that hold events the reader may count; every one it
// names is said, never a sample. Pure: no DOM, no fetch.
//
// Moved here from the workspace whole (slice GG3c, I11), and given its parts beside it: the fixed
// words and each case named with the words that follow it, so a page can draw each name as a link to
// its case. The sentence is those parts joined; `eventsElsewhere.test.ts` holds its words unchanged.
import type { CaseEvents } from "../../../../packages/schemas/generated";

export interface EventsElsewhereParts {
  /** The words before the first case named. */
  lead: string;
  /** Every case the route named, in its order: its id, its name (or "an untitled case"), and the words after it. */
  cases: { investigation_id: string; name: string; after: string }[];
}

export function eventsElsewhereParts(found: CaseEvents | null): EventsElsewhereParts | null {
  const held = found?.held_by ?? [];
  if (!found || found.has_events || held.length === 0) return null;
  const last = held.length - 1;
  return {
    lead:
      "This case holds no events of its own: events stay with the case they were loaded into. " +
      "The events of the datasets it reads are in ",
    cases: held.map((c, i) => ({
      investigation_id: c.investigation_id,
      name: c.name ?? "an untitled case",
      after: i === last ? "." : i === last - 1 ? " and " : ", ",
    })),
  };
}

export function eventsElsewhereSentence(found: CaseEvents | null): string | null {
  const parts = eventsElsewhereParts(found);
  if (parts === null) return null;
  return `${parts.lead}${parts.cases.map((c) => `${c.name}${c.after}`).join("")}`;
}
