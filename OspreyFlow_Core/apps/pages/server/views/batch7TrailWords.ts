/**
 * The case map's trail: its words, and the plain functions from what the Conduit answered to what the page and the map module draw
 * (0.7.5 batch 7, piece 5; R31, R32, R33, R37, R41, R47; the brief's section 4). Nothing here is a call or a right.
 *
 * A subject is one of the view's items of type `Vehicle` or `Person`, named as the page names items (the strict reader's label), and
 * known to the page and its address by its index in that list alone: never by an item id (rule 7, `case-map.test.ts` MP32).
 * Times are the Conduit's, in UTC, written by hand so they read the same on every engine ("8 March 2026 at 07:44 UTC").
 *
 * Plain words, British English.
 */

/** The item types the trail can play (R32: "the case's vehicles and people"). */
export const TRAIL_TYPES = ["Vehicle", "Person"] as const;

/** At most this many subjects at once (R32: "up to two, as in the sketch"). */
export const MOST_SUBJECTS = 2;

/** The adapters' own cap on one sightings answer (`_MAX_SIGHTINGS`, both analytics adapters): an answer this long may be cut short. */
export const SIGHTINGS_CAP = 5000;

/** The most vehicles and people whose sightings are read to count them for the list (R231); past this, none is read. */
export const MOST_TO_COUNT = 50;

/** The most of those reads in flight at once. */
export const COUNT_READS_AT_ONCE = 6;

/** How long one of those reads may take before the list is said to be uncounted: a person is waiting for the page (the Conduit's own
 * limit for a person's read, R222: 5 s). */
export const COUNT_DEADLINE_MS = 5_000;

/** "Seen together"'s tolerance (R33): whole minutes, 15 by default, 1 to 1440. */
export const TOLERANCE = { default: 15, least: 1, most: 1440 } as const;

/** Each subject's own line pattern (colour is never the only signal, brief section 4): its words, its dashes, its colour token. */
export const PATTERNS = [
  { words: "long dashes", dashes: [4, 2], colour: "ch-rose" },
  { words: "dots", dashes: [0.5, 1.5], colour: "ch-azure" },
] as const;

/** The speeds the person can play at, in minutes of the slice a second. */
export const SPEEDS = [
  { minutes: 5, words: "5 minutes a second" },
  { minutes: 15, words: "15 minutes a second" },
  { minutes: 60, words: "1 hour a second" },
] as const;

/** How long the trail stays behind the current time, in minutes; 0 is the whole slice. */
export const TAILS = [
  { minutes: 30, words: "30 minutes" },
  { minutes: 120, words: "2 hours" },
  { minutes: 0, words: "The whole slice" },
] as const;

/**
 * The trail's actions this page offers by keyboard (rule 13), each proved end to end by a case of
 * `test/govuk/keyboard/case-map-trail.spec.ts` registered under `CASE_MAP_TRAIL_ACTIONS`, and a last case that checks every id was proved.
 */
export const OFFERED_TRAIL_ACTIONS = [
  "play-and-pause-the-trail-by-keyboard",
  "step-between-sightings-by-keyboard",
  "move-the-time-slider-by-keyboard",
  "choose-the-trail-speed-by-keyboard",
  "choose-how-long-the-trail-stays-by-keyboard",
  // Batch 7 review M4: the chooser (up to two, ticked by Space, sent by Enter; R32) and "seen at the same camera"'s tolerance (R33).
  "choose-whom-to-play-by-keyboard",
  "ask-seen-at-the-same-camera-by-keyboard",
  // P8 (R231): the player moved over the map's bottom once the map is drawn, each of its controls still reached and working there.
  "use-the-player-over-the-map-by-keyboard",
] as const;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const two = (n: number): string => String(n).padStart(2, "0");

/** A moment as the reader says it: "8 March 2026 at 07:44 UTC". */
export function momentWords(ms: number): string {
  const at = new Date(ms);
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()] ?? ""} ${at.getUTCFullYear()} at ${two(at.getUTCHours())}:${two(at.getUTCMinutes())} UTC`;
}

/** A moment as the slice's fields hold it: "8 March 2026 07:44" (UTC). */
export function fieldWords(ms: number): string {
  const at = new Date(ms);
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()] ?? ""} ${at.getUTCFullYear()} ${two(at.getUTCHours())}:${two(at.getUTCMinutes())}`;
}

/** An ISO moment to the minute, in UTC, for the read's window: "2026-03-08T07:44:00Z". */
export function isoMinute(ms: number): string {
  const at = new Date(ms);
  return `${at.getUTCFullYear()}-${two(at.getUTCMonth() + 1)}-${two(at.getUTCDate())}T${two(at.getUTCHours())}:${two(at.getUTCMinutes())}:00Z`;
}

/**
 * A moment typed in a slice field, in UTC, to the minute: "8 March 2026 07:44", "8 Mar 2026 07:44" or "2026-03-08 07:44" (a "T" between
 * is taken too). `undefined` for anything else, or a day that does not exist.
 */
export function readMoment(typed: string): number | undefined {
  const text = typed.trim().replace(/\s+/g, " ");
  let y: number, m: number, d: number, h: number, min: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})$/.exec(text);
  const words = /^(\d{1,2}) ([A-Za-z]+) (\d{4}),? (\d{1,2}):(\d{2})$/.exec(text);
  if (iso) [y, m, d, h, min] = iso.slice(1).map(Number) as [number, number, number, number, number];
  else if (words) {
    const month = MONTHS.findIndex((name) => name.toLowerCase() === (words[2] ?? "").toLowerCase() || name.slice(0, 3).toLowerCase() === (words[2] ?? "").toLowerCase());
    if (month < 0) return undefined;
    [d, m, y, h, min] = [Number(words[1]), month + 1, Number(words[3]), Number(words[4]), Number(words[5])];
  } else return undefined;
  if (h > 23 || min > 59) return undefined;
  const ms = Date.UTC(y, m - 1, d, h, min);
  const back = new Date(ms);
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? ms : undefined;
}

/** The time since a subject's last sighting, in words: "first", "5 min", "1 h 5 min", "2 days 3 h". */
export function sinceWords(ms: number | undefined): string {
  if (ms === undefined) return TRAIL_WORDS.first;
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"}${hours % 24 === 0 ? "" : ` ${hours % 24} h`}`;
}

/** The map's address with a subject sent from the graph (R32, "Play on the map"): the product's own item id, never a source system's.
 * It is a 303 to the case's own map playing it (C-0154, Q3). */
export function playOnMapHref(caseId: string, itemId: string): string {
  return `/cases/map?case=${encodeURIComponent(caseId)}&play=${encodeURIComponent(itemId)}`;
}

const count = (n: number, one: string, many: string): string => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

export const TRAIL_WORDS = {
  heading: "Trail",
  lede: "Play where a person or vehicle was seen, in time order, from camera and number-plate reads. Choose up to two from the vehicles and people on the case's graph, or send one here from the graph with “Play on the map”.",
  subjectsLegend: "Whom to play",
  subjectsHint: "Choose up to two.",
  // R231: only those with sightings, each counted, up to MOST_TO_COUNT of them.
  subjectsHintCounted: "Choose up to two. Only the vehicles and people with sightings are listed, each with how many.",
  tooManyToCount: (n: number): string =>
    `The case's graph has ${count(n, "vehicle or person", "vehicles and people")}. Sightings are counted only when there are ${MOST_TO_COUNT} or fewer, so all of them are listed, without counts, including any with no sightings.`,
  noneWithSightings: "No vehicle or person on this case's graph has any sightings, so there is nobody to play.",
  countsFailed: "The sightings could not be read just now, so every vehicle and person on the case's graph is listed, without counts. Try again in a few minutes.",
  // C-0154, Q3 (a): the case's own map, so its subjects are on the case's graph.
  noSubjects: "The case's graph has no vehicles or people, so there is nobody to play. Put a vehicle or a person on the graph to play their sightings.",
  fromLabel: "From (UTC)",
  toLabel: "To (UTC)",
  sliceHint: "For example, 8 March 2026 07:20. Leave both empty to see the day of the first sighting.",
  toleranceLabel: "Seen at the same camera within, in minutes",
  toleranceHint: "A whole number from 1 to 1440. 15 unless you change it.",
  show: "Show the trail",
  problemTitle: "There is a problem",
  tooMany: (n: number): string => `Choose up to two people or vehicles. You chose ${n}.`,
  notInList: "Choose people or vehicles from the list.",
  badFrom: "Type when the slice starts as a day and a time, for example 8 March 2026 07:20.",
  badTo: "Type when the slice ends as a day and a time, for example 8 March 2026 09:00.",
  oneEnd: "Type both when the slice starts and when it ends, or leave both empty.",
  backwards: "The slice must end after it starts.",
  badTolerance: "Type the tolerance as a whole number of minutes from 1 to 1440.",
  twice: "The address gave one of the trail's fields more than once, so the trail uses none of them. Choose again below.",
  // With the trail's read off (`analyticsGates.ts`; on since A1) or the route's old 501 (R47): said in words, and nothing is asked.
  notYet: "The trail is not available yet. It will be once a security fix to how sightings are read is in place.",
  togetherNotYet: "“Seen at the same camera” is not available yet. It will be once a security fix to how sightings are read is in place.",
  // The trail itself.
  between: "Between two cameras the position is not known.",
  betweenMore: "The broken line joins sightings in time order. It is not a route. The hollow marker with a question mark shows only that time is passing.",
  slice: (from: number, to: number): string => `The time slice is ${momentWords(from)} to ${momentWords(to)}.`,
  defaultSlice: "No slice was typed, so the trail shows the day of the first sighting.",
  counted: (name: string, n: number): string => `${name}: ${count(n, "sighting", "sightings")} in this slice`,
  countedInAll: (name: string, n: number): string => `${name}: ${count(n, "sighting", "sightings")} in all`,
  countedInAllAtLeast: (name: string, n: number): string => `${name}: at least ${count(n, "sighting", "sightings")} in all`,
  mayBeMore: (name: string): string => `The service sends at most ${SIGHTINGS_CAP.toLocaleString("en-GB")} sightings at once, and sent that many for ${name}, so there may be more. Narrow the time slice to see them all.`,
  noneAtAll: "None of the people or vehicles you chose has a sighting.",
  noneInSlice: "There is no sighting in this slice. Change the slice to see more.",
  legendHeading: "Line patterns",
  legendItem: (name: string, pattern: string): string => `${name}: ${pattern}`,
  sightingsCaption: "Sightings, in time order",
  headers: { time: "Time", subject: "Subject", seenAt: "Seen at", since: "Since last" },
  subjectCell: (name: string, pattern: string): string => `${name} (${pattern})`,
  aCamera: "a camera",
  first: "first",
  current: "(this sighting)",
  previous: "◀ Previous sighting",
  next: "Next sighting ▶",
  stepping: (n: number, of: number, name: string, at: string, when: string): string => `Sighting ${n} of ${of}: ${name} at ${at}, ${when}.`,
  badStep: "That sighting is not one of this slice's, so none is marked.",
  // The player (scripts on).
  playerHeading: "Play the trail",
  play: "Play",
  pause: "Pause",
  speedLegend: "Speed",
  tailLegend: "How long the trail stays",
  sliderLabel: "Time in the slice",
  now: (when: string): string => `Now: ${when}`,
  // Refusals and failures of the sightings read (REQ-044: what happened, and what the person can do).
  rightNeeded: (right: string): string => `You need the right “${right}” to see a trail. Ask an administrator to give it to you.`,
  failed: "The sightings could not be read just now, so no trail is shown. Try again in a few minutes.",
  // Seen together (R33): two subjects at the same camera within the tolerance.
  togetherHeading: "Seen at the same camera",
  togetherUsed: (minutes: number, first: string, second: string): string => `Times when ${first} and ${second} were read at the same camera within ${count(minutes, "minute", "minutes")} of each other.`,
  inferred: "Inferred: “seen together” is worked out from the reads' times and places. Nobody has confirmed it.",
  togetherCaption: "Seen at the same camera",
  togetherHeaders: { place: "Seen at", first: (name: string): string => name, second: (name: string): string => name },
  togetherNone: (minutes: number): string => `They were never read at the same camera within ${count(minutes, "minute", "minutes")} of each other in this slice.`,
  togetherMore: (shown: number, total: number): string => `${count(total, "time was", "times were")} found; the first ${shown.toLocaleString("en-GB")} are shown. Narrow the time slice to see the rest.`,
  togetherRight: (right: string): string => `You need the right “${right}” to see when two subjects were seen together. Ask an administrator to give it to you.`,
  togetherTooMany: (wouldBe: number, cap: number): string => `There are too many reads to compare at once (${wouldBe.toLocaleString("en-GB")}; the most is ${cap.toLocaleString("en-GB")}), so nothing is shown.`,
  togetherOptionsHeading: "What you can do",
  togetherOptions: { narrow_the_window: "Narrow the time slice.", choose_a_smaller_tolerance: "Choose a smaller tolerance." } as Record<string, string>,
  togetherAsked: "The service could not read how the page asked, so nothing is shown. Check the tolerance and the time slice, and try again.",
  togetherFailed: "When they were seen together could not be read just now. Try again in a few minutes.",
  // "Play on the map" from the graph (R32).
  playChosen: (name: string): string => `${name} is chosen, sent from the graph.`,
  playNotHere: "The person or vehicle sent from the graph is not one of this view's vehicles or people, so nobody is chosen. Choose from the list, or open another view.",
  playNoSightings: (name: string): string => `${name}, sent from the graph, has no sightings, so there is nothing to play. Choose from the list.`,
} as const;

/** The words the trail's module reads from its part of the data block. */
export const TRAIL_MODULE_WORDS = {
  play: TRAIL_WORDS.play,
  pause: TRAIL_WORDS.pause,
  between: TRAIL_WORDS.between,
  sliderLabel: TRAIL_WORDS.sliderLabel,
  now: TRAIL_WORDS.now("{when}"),
  stepping: "Sighting {n} of {of}: {name} at {at}, {when}.",
  playing: "Playing the trail.",
  paused: "The trail is paused.",
} as const;
