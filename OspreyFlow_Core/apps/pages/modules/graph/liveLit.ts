// What is lit on the live graph (slice GG3h; ADR-128 decision 2; scenario GW112 to GW118), with no DOM in it: the first-seen read for
// the case and the timeline's window (`POST /v1/analytics/first-seen` through the `/v1` forwarder, as the person), read against the links
// the store holds by the shared package's `litSet`, so nothing the store does not hold is ever lit or selected; and *Select what is lit*
// with *Undo* as a small state the page module draws. The page module wires these to the canvas and the selection; the pages' Vitest suite
// runs them as they are (`test/govuk/live-lit.test.ts`).
import { LIT_ANSWER_LATE, NOTHING_LIT, readLitWith, selectionChangedSince } from "@ospreyflow/glass-shared";
import type { LitLink, LitRead, LitWindow } from "@ospreyflow/glass-shared";

export const LIT_WORDS = {
  lit: (from: string, to: string): string => `Lit: first seen from ${from} to ${to}.`,
  select: "Select what is lit",
  undo: "Undo select what is lit",
  late: LIT_ANSWER_LATE,
  nothing: NOTHING_LIT,
  failed: "What is lit could not be read just now. Nothing is lit, and the selection is unchanged.",
} as const;

/** The window as the page's address gives it: plain dates, both included. */
export interface PageWindow {
  from: string;
  to: string;
}

/** The window as the read takes it: the first day's start to the start of the day after the last, so the last day is whole. */
export function litWindowOf(window: PageWindow): LitWindow {
  const next = new Date(Date.parse(`${window.to}T00:00:00Z`) + 86_400_000);
  const day = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
  return { validFrom: `${window.from}T00:00:00Z`, validTo: `${day}T00:00:00Z` };
}

/** The filter the page sends: the case and the window alone, never a selection or a type (as the workspace's dimming read). */
export function litFilterOf(
  caseId: string,
  window: LitWindow,
  cells?: readonly LitCell[],
): { investigation_scope: string; window: { valid_from: string; valid_to: string | null }; weekday_hours?: LitCell[] } {
  // Batch 8 (R50 D): the cells chosen on the weekly grid, as 0.7.0's cross-filter sent them (`EventFilter.weekday_hours`); no key at all
  // when none is chosen, which the route reads as no restriction.
  return { investigation_scope: caseId, window: { valid_from: window.validFrom, valid_to: window.validTo }, ...(cells && cells.length > 0 ? { weekday_hours: cells.map((c) => ({ weekday: c.weekday, hour: c.hour })) } : {}) };
}

/** Batch 8 (R50 D): one cell of the weekly grid, Monday 0, hour 0 to 23 (UTC), as `EventFilter.weekday_hours` takes it. */
export interface LitCell {
  weekday: number;
  hour: number;
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** One first-seen read for the case and the window, as the person, read against `links` (the store's own). */
export async function readLitLive(caseId: string, csrf: string, window: LitWindow, links: readonly LitLink[], fetcher: Fetcher = (u, i) => fetch(u, i), cells?: readonly LitCell[]): Promise<LitRead> {
  return readLitWith(
    async (filter) => {
      const answer = await fetcher("/v1/analytics/first-seen", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ filter }),
      });
      if (!answer.ok) throw new Error(`the read answered ${answer.status}`);
      return (await answer.json()) as { nodes?: Record<string, string>; edges?: Record<string, string> };
    },
    litFilterOf(caseId, window, cells),
    window,
    links,
  );
}

export interface LitSelection {
  /** The selection *Undo* gives back, while the selection is exactly what the lit select chose. */
  undoTo(now: readonly string[]): string[] | null;
  /** The outcome of a press, given the selection when it was made and the read: the new selection, or what is said. */
  applied(atPress: readonly string[], now: readonly string[], read: LitRead, holds: (id: string) => boolean): { select: string[] } | { says: string };
  forget(): void;
}

/** *Select what is lit* and *Undo*: Undo once, and only while the selection is what the lit select made (as the workspace's `litStands`). */
export function litSelection(): LitSelection {
  let chose: string[] | null = null;
  let before: string[] = [];
  return {
    undoTo(now) {
      if (chose === null || selectionChangedSince(chose, new Set(now))) return null;
      return [...before];
    },
    applied(atPress, now, read, holds) {
      if (selectionChangedSince(atPress, new Set(now))) return { says: LIT_WORDS.late };
      if (!read.ok) return { says: LIT_WORDS.failed };
      const present = read.lit.nodeIds.filter(holds);
      if (present.length === 0) return { says: LIT_WORDS.nothing };
      chose = present;
      before = [...atPress];
      return { select: present };
    },
    forget() {
      chose = null;
      before = [];
    },
  };
}
