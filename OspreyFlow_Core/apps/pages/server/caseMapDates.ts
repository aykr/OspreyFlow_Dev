/**
 * The case map's dates (0.7.5 group 4, point e, D): which of this render's places have events in the dates chosen, shared with the
 * graph. A skeleton, so its tests show what is missing: no dates are read, and nothing is dimmed.
 */
import type { Call, Reply } from "./conduit.js";
import type { DrawnLink, Place } from "./views/caseMapWords.js";
import type { DateWindow } from "./views/timelineWords.js";

export interface DatesPart {
  from: string;
  to: string;
  /** The indices of this render's places with events in the dates, in order. */
  lit: number[];
  says: string;
  withEvents: string;
  problem?: string;
}

export async function datesPart(
  _call: (what: Call) => Promise<Reply>,
  _caseId: string,
  _nodeIds: readonly string[],
  _places: readonly Place[],
  _indexOf: ReadonlyMap<string, number>,
  _window: DateWindow | null,
  _ended: () => never,
): Promise<DatesPart | undefined> {
  return undefined;
}

export function dimmedLinks(drawn: readonly DrawnLink[], _lit: readonly number[] | undefined): boolean[] {
  return drawn.map(() => false);
}
