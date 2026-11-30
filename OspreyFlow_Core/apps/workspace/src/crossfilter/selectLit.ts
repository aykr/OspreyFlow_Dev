// Select what is lit, the read half (ADR-128 decision 2, B3): which links have an event in the
// window, asked of the server for the window alone, read against the links the canvas holds. The
// lit set, the read and the words are the shared package's (slice GG3h, I11); this file builds the
// cross-filter's own filter for it, and re-exports the rest.
import type { EventFilter, FirstSeenResult } from "../../../../packages/schemas/generated";
import { readLitWith } from "@ospreyflow/glass-shared";
import type { LitLink, LitSet } from "./lit";
import { buildEventFilter, type TimeWindow, type WeekdayHourCell } from "./store";

export { LIT_ANSWER_LATE, selectionChangedSince } from "@ospreyflow/glass-shared";

export type LitRead =
  | { ok: true; lit: LitSet; window: TimeWindow }
  | { ok: false; message: string };

/**
 * `ask` is the first-seen read. The filter holds the window and the chosen weekly cells, as the
 * dimming's own read does (ADR-130 Amendment 1), and nothing else: a selection already on the
 * canvas, or a node restriction the cross-filter holds, must not narrow what is lit. A read
 * that fails is reported and selects nothing; one that finds nothing lit is a result with an empty
 * set, which the caller says in words.
 */
export async function readLit(
  ask: (filter: EventFilter) => Promise<FirstSeenResult>,
  investigationScope: string,
  window: TimeWindow,
  links: readonly LitLink[],
  cells: readonly WeekdayHourCell[] | null = null,
): Promise<LitRead> {
  const read = await readLitWith(ask as never, buildEventFilter(investigationScope, window, null, cells), window, links);
  return read.ok ? { ok: true, lit: read.lit, window } : read;
}
