// Playback of the graph's emergence on the live page (slice GG3i; `spec/02_GLASS_FRONTEND.md` §3.4; scenario GW119 to GW125), with no
// DOM in it: the range the clock runs across, each item's first-seen time from one read, and the clock itself, on the shared package's
// arithmetic (`playback/clock.ts`, the workspace's moved: I11). The page module draws what these give; the pages' Vitest suite runs them
// as they are (`test/govuk/live-playback.test.ts`).
//
// - **One read, held for the page's life**: `POST /v1/analytics/first-seen` for the case (and the timeline's window, when the page has
//   one), as the person, through the forwarder; never a read per tick.
// - **What is drawn** is the store's own items alone: each is drawn quiet until the clock passes the time it was first seen (its own
//   time, or its earliest link's); an item the answer names that the store does not hold is never drawn.
// - **Reduced motion**: nothing runs on its own; each press of Play steps a day.
// - The clock's day is said at most once a second (`saidEvery`). Back to the start puts the clock at the range's first day.
// - **Nothing to play** is said of what is known (`nothingToPlay`): the case only by the count its timeline's summary reads.
import { PLAYBACK_SPEEDS, instantAtFraction, playbackFraction } from "@ospreyflow/glass-shared";
import type { ClockWindow } from "@ospreyflow/glass-shared";

export const PLAY_WORDS = {
  play: "Play",
  pause: "Pause",
  speed: "Speed",
  speedOf: (speed: number): string => `${speed} times`,
  start: "Back to the start",
  noDated: "This case has no dated events, so there is nothing to play.",
  emptyGraph: "Nothing is on the graph yet, so there is nothing to play.",
  noDatedOnGraph: "Nothing on the graph has a dated event, so there is nothing to play.",
  noDatedOnGraphInWindow: "Nothing on the graph has a dated event in these dates, so there is nothing to play.",
  at: (day: string): string => `The clock is at ${day}.`,
  failed: "When this case's items were first seen could not be read just now, so there is nothing to play.",
} as const;

/**
 * Why there is nothing to play, said of what is known (the visual sweep's F02, 9 December 2026). "This case has no dated events" only
 * when the case's own count, the one the timeline's summary says, is none (`caseDated`, from the histogram the server read); otherwise
 * it is the graph's items that are undated, or there are none drawn. `caseDated` is `undefined` when that count was not read (a right
 * not held, a failed read), and the case is then not spoken of.
 */
export function nothingToPlay(caseDated: number | undefined, drawn: number, inWindow: boolean): string {
  if (caseDated === 0) return PLAY_WORDS.noDated;
  if (drawn === 0) return PLAY_WORDS.emptyGraph;
  return inWindow ? PLAY_WORDS.noDatedOnGraphInWindow : PLAY_WORDS.noDatedOnGraph;
}

export { PLAYBACK_SPEEDS };

/** The `TIMELINE_PLAYBACK_ACTIONS` ids the live page offers, each with its case in `keyboard/live-graph.spec.ts` (LP1 and LP2). The
 * speed is a native select, which the registry's own comment exempts; the registry's other ids are listed in I7a's table. */
export const OFFERED_TIMELINE_PLAYBACK = ["toggle-playback-advances-the-clock", "no-dated-events-says-so-and-offers-no-brush-or-playback"] as const;
const DAY_MS = 86_400_000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A moment's day in words, in UTC: "10 March 2026". */
export function dayOf(at: Date): string {
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
}

export interface FirstSeenAnswer {
  nodes: Readonly<Record<string, string>>;
  edges: Readonly<Record<string, string>>;
}

/** Each store item's first-seen instant (ms): its own, or else its earliest link's; an item with neither has none. Only `nodes` and
 * `links` (the store's) are read: an id the answer alone names is never an item here. */
export function itemTimes(answer: FirstSeenAnswer, nodes: readonly string[], links: readonly { id: string; source: string; target: string }[]): Map<string, number> {
  const times = new Map<string, number>();
  const held = new Set(nodes);
  const earliest = (id: string, at: number): void => {
    if (!held.has(id)) return;
    const was = times.get(id);
    if (was === undefined || at < was) times.set(id, at);
  };
  for (const link of links) {
    const at = answer.edges[link.id];
    if (at === undefined) continue;
    earliest(link.source, Date.parse(at));
    earliest(link.target, Date.parse(at));
  }
  for (const id of nodes) {
    const at = answer.nodes[id];
    if (at !== undefined) times.set(id, Date.parse(at));
  }
  return times;
}

/** The range the clock runs across: the timeline's window, or with none the case's own first and last first-seen times; `null` when
 * nothing is dated (no playback is offered). */
export function rangeOf(times: ReadonlyMap<string, number>, window: ClockWindow | null): ClockWindow | null {
  if (window !== null) return window;
  if (times.size === 0) return null;
  const all = [...times.values()];
  const from = Math.min(...all);
  const to = Math.max(...all);
  return { validFrom: new Date(from).toISOString(), validTo: new Date(Math.max(to, from + DAY_MS)).toISOString() };
}

export interface Clock {
  readonly playing: boolean;
  readonly fraction: number;
  speed: number;
  /** Play: with reduced motion, one day's step and no run (it `steps a day`); otherwise it runs until `pause` or the end. */
  play(): void;
  pause(): void;
  /** Back to the start: the range's first day, stopped. */
  start(): void;
  /** The real milliseconds since the last tick, at the speed chosen. */
  tick(ms: number): void;
  /** The clock's instant now. */
  instant(): Date;
}

export function clockOver(range: ClockWindow, reducedMotion: boolean): Clock {
  let playing = false;
  let elapsed = 0;
  let fraction = 0;
  const span = Math.max(1, Date.parse(range.validTo ?? range.validFrom) - Date.parse(range.validFrom));
  const clock: Clock = {
    get playing() {
      return playing;
    },
    get fraction() {
      return fraction;
    },
    speed: 1,
    play() {
      if (fraction >= 1) {
        fraction = 0;
        elapsed = 0;
      }
      if (reducedMotion) {
        fraction = Math.min(1, fraction + DAY_MS / span);
        return;
      }
      playing = true;
    },
    pause() {
      playing = false;
    },
    start() {
      playing = false;
      elapsed = 0;
      fraction = 0;
    },
    tick(ms) {
      if (!playing) return;
      // The elapsed time is kept at 1 time, so a change of speed carries on from where the clock is.
      elapsed += ms * clock.speed;
      fraction = playbackFraction(elapsed, 1);
      if (fraction >= 1) playing = false;
    },
    instant: () => instantAtFraction(range, fraction),
  };
  return clock;
}

/** Says at most once in `ms`: a sentence asked for sooner than that after the last one said is held back (the live region, once a second). */
export function saidEvery(ms: number, now: () => number): (say: () => void) => void {
  let last = Number.NEGATIVE_INFINITY;
  return (say) => {
    const at = now();
    if (at - last < ms) return;
    last = at;
    say();
  };
}

/** The one first-seen read: the case, and the window when the page has one. */
export async function readFirstSeen(
  caseId: string,
  csrf: string,
  window: ClockWindow | null,
  fetcher: (url: string, init: RequestInit) => Promise<Response> = (u, i) => fetch(u, i),
  cells?: readonly { weekday: number; hour: number }[],
): Promise<FirstSeenAnswer | undefined> {
  try {
    const base = window ? { investigation_scope: caseId, window: { valid_from: window.validFrom, valid_to: window.validTo } } : { investigation_scope: caseId };
    // Batch 8 (R50 D): the weekly grid's chosen cells narrow the read, so what lights and what plays are the cells' (none: no key).
    const filter = cells && cells.length > 0 ? { ...base, weekday_hours: cells.map((c) => ({ weekday: c.weekday, hour: c.hour })) } : base;
    const answer = await fetcher("/v1/analytics/first-seen", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({ filter }),
    });
    if (!answer.ok) return undefined;
    const body = (await answer.json()) as Partial<FirstSeenAnswer>;
    return { nodes: body.nodes ?? {}, edges: body.edges ?? {} };
  } catch {
    return undefined;
  }
}
