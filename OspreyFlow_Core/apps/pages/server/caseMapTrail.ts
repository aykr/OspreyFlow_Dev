/**
 * The case map's trail on the server (0.7.5 batch 7, piece 5; R31, R32, R33, R37, R41, R47; the brief's section 4). Called once a render
 * by `caseMap.ts` (`caseMapParts.ts` has what a part is given and gives back), drawn by `views/case-map-trail.njk` and, with scripts on,
 * by `modules/map/caseMapTrail.ts`.
 *
 * WHOM TO PLAY (R32). The view's items of type `Vehicle` or `Person`, in the view's order, named as the page names items; the person
 * chooses up to two in a GET form (`trail`, repeated), each by its index in that list, never an item id (MP32). `play=<item id>` (the
 * graph's "Play on the map", `playOnMapHref`) chooses that one when the form chose nobody and it is in the list, translated to its index
 * here: the id never reaches the page.
 *
 * THE READS WAIT FOR A1 (R41, R47). Until security fix A1 lands (`readsOn("trail")`, `views/analyticsGates.ts`), the page asks nothing of
 * the sightings route or the "seen together" route and says that the trail is not available yet. Once on:
 *  - `POST /v1/analytics/sightings`, one subject a call: `{filter: {investigation_scope, node_ids: [id], window}}`, answered as
 *    `[{occurred_at, lat, lon}]`, earliest first; behind `investigate` (a 403 names the right) and the case's level (a 404 is the
 *    not-found page). The window is the slice the person typed (`trail_from`, `trail_to`, UTC, to the minute, the last minute whole);
 *  - with no slice typed, the slice is the day (UTC) of the first sighting of any chosen subject: one read with no window per subject
 *    finds it (the answer is earliest first), then the slice's own read. The page says so, and fills the fields with it.
 * An answer as long as the adapters' cap (`SIGHTINGS_CAP`) is said to be perhaps cut short (rule 2): the adapters cut it silently.
 * A sighting is named by the case place at that exact position (this render's places, already read and access-checked), otherwise "a
 * camera" (R37). The sightings are listed in time order, both subjects together; `trail_at=<n>` marks the n-th, and the map centres on it.
 *
 * The page filters nothing the Conduit sends and decides nothing about access (rules 3 and 4).
 */
import { ConduitDeadline, v1 } from "./conduit.js";
import type { Reply } from "./conduit.js";
import type { MapPartInput, MapPartOutput } from "./caseMapParts.js";
import { readsOn } from "./views/analyticsGates.js";
import {
  COUNT_DEADLINE_MS,
  COUNT_READS_AT_ONCE,
  MOST_SUBJECTS,
  MOST_TO_COUNT,
  PATTERNS,
  SIGHTINGS_CAP,
  SPEEDS,
  TAILS,
  TOLERANCE,
  TRAIL_MODULE_WORDS,
  TRAIL_TYPES,
  TRAIL_WORDS,
  fieldWords,
  isoMinute,
  momentWords,
  readMoment,
  sinceWords,
} from "./views/batch7TrailWords.js";
import { rightName } from "./views/helpWords.js";

/** The address fields this part reads; each but `trail` is one string or absent. */
const SINGLE_FIELDS = ["trail_from", "trail_to", "trail_at", "trail_tolerance", "play"] as const;
type Single = (typeof SINGLE_FIELDS)[number];

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

interface Subject {
  index: number;
  id: string;
  name: string;
}

interface Problem {
  text: string;
  href: string;
}

/** One sighting as the page holds it: its time (ms, UTC) and position. */
interface Seen {
  t: number;
  lat: number;
  lng: number;
}

type Read = { rows: Seen[] } | { problem: string } | { notFound: true };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isIndex = (value: unknown, length: number): value is string => typeof value === "string" && /^(0|[1-9][0-9]{0,4})$/.test(value) && Number(value) < length;
const isCoordinate = (value: unknown, limit: number): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit;

/** A moment as the Conduit sends it: with its zone, or with none, which is UTC (Pydantic writes a plain `datetime` with no offset). */
function timeOf(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)?$/.test(value)) return undefined;
  const ms = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(value) ? value : `${value}Z`);
  return Number.isFinite(ms) ? ms : undefined;
}

/** `list[Sighting]`, read strictly; `undefined` when it is not one. */
export function readSightings(body: unknown): Seen[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: Seen[] = [];
  for (const row of body as unknown[]) {
    if (!isObject(row)) return undefined;
    const t = timeOf(row["occurred_at"]);
    if (t === undefined || !isCoordinate(row["lat"], 90) || !isCoordinate(row["lon"], 180)) return undefined;
    out.push({ t, lat: row["lat"], lng: row["lon"] });
  }
  return out;
}

/** The right a `403` refuses for, when its detail is `right_required` naming one. */
export function rightOf(reply: Reply): string | undefined {
  if (reply.status !== 403 || !isObject(reply.json)) return undefined;
  const detail = reply.json["detail"];
  return isObject(detail) && detail["error"] === "right_required" && typeof detail["right"] === "string" && /^[a-z][a-z_]*$/.test(detail["right"]) ? detail["right"] : undefined;
}

/** One subject's sightings, in the window or in all. `deadline`: the read is the list's count (R231), bounded by its own deadline, and a
 * Conduit that cannot be reached or does not answer in time is a problem said in words, not the page's failure. */
async function sightingsOf(input: MapPartInput, id: string, window: { valid_from: string; valid_to: string } | undefined, deadline?: number): Promise<Read> {
  const filter = { investigation_scope: input.caseId, node_ids: [id], ...(window ? { window } : {}) };
  let reply: Reply;
  try {
    reply = await input.call({ method: "POST", path: v1("analytics", "sightings"), json: { filter }, ...(deadline === undefined ? {} : { deadline: AbortSignal.timeout(deadline) }) });
  } catch (error) {
    if (deadline !== undefined && error instanceof ConduitDeadline) return { problem: TRAIL_WORDS.countsFailed };
    throw error;
  }
  if (reply.status === 401) input.ended();
  if (reply.status === 404) return { notFound: true };
  const rows = reply.status === 200 ? readSightings(reply.json) : undefined;
  if (rows !== undefined) return { rows };
  const right = rightOf(reply);
  if (right !== undefined) return { problem: TRAIL_WORDS.rightNeeded(rightName(right)) };
  return { problem: deadline === undefined ? TRAIL_WORDS.failed : TRAIL_WORDS.countsFailed };
}

/** `work` over `items`, at most `most` at a time, each answer in its item's place. */
async function atMost<T, R>(items: readonly T[], most: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next;
      next += 1;
      out[i] = await work(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(most, items.length) }, worker));
  return out;
}

/**
 * The list's counts (R231): each subject's sightings over all time, one read a subject with no window, as the reader may see them (the
 * Conduit leaves out what they may not: a subject whose every sighting is withheld answers as one with none, so the page cannot tell them
 * apart and lists neither). Past `MOST_TO_COUNT` nothing is read; a read that fails or is not answered in time leaves the list uncounted.
 */
async function countsOf(input: MapPartInput, subjects: readonly Subject[]): Promise<{ rows: Map<string, Seen[]> } | { note: string } | { problem: string } | { notFound: true }> {
  if (subjects.length > MOST_TO_COUNT) return { note: TRAIL_WORDS.tooManyToCount(subjects.length) };
  const reads = await atMost(subjects, COUNT_READS_AT_ONCE, (s) => sightingsOf(input, s.id, undefined, COUNT_DEADLINE_MS));
  if (reads.some((r) => "notFound" in r)) return { notFound: true };
  const problem = reads.find((r): r is { problem: string } => "problem" in r);
  if (problem !== undefined) return { problem: problem.problem };
  return { rows: new Map(subjects.map((s, i) => [s.id, (reads[i] as { rows: Seen[] }).rows])) };
}

/** The page of pairs the page asks for at once (the route's default and the note's example). */
const TOGETHER_PAGE = 50;

/** `SeenTogether`'s answer (the "near" lane's note, section 2), read strictly against what was sent; `undefined` when it is not one. */
export function readTogether(body: unknown, ids: readonly string[]): { tolerance: number; total: number; together: { first: number; second: number; lat: number; lng: number }[] } | undefined {
  if (!isObject(body) || body["state"] !== "inferred") return undefined;
  const { tolerance_minutes: tolerance, subjects, total, together } = body;
  if (typeof tolerance !== "number" || !Number.isInteger(tolerance) || tolerance < TOLERANCE.least || tolerance > TOLERANCE.most) return undefined;
  if (!Array.isArray(subjects) || subjects.length !== ids.length || !subjects.every((s, i) => s === ids[i])) return undefined;
  if (typeof total !== "number" || !Number.isInteger(total) || !Array.isArray(together) || total < together.length) return undefined;
  const out: { first: number; second: number; lat: number; lng: number }[] = [];
  for (const row of together as unknown[]) {
    if (!isObject(row)) return undefined;
    const first = timeOf(row["first_at"]);
    const second = timeOf(row["second_at"]);
    if (first === undefined || second === undefined || !isCoordinate(row["lat"], 90) || !isCoordinate(row["lon"], 180)) return undefined;
    out.push({ first, second, lat: row["lat"], lng: row["lon"] });
  }
  return { tolerance, total, together: out };
}

/** A 409's `limit_exceeded`, read strictly: its numbers and the options it offers, each in words; `undefined` when it is not one. */
function readLimit(body: unknown): { wouldBe: number; cap: number; options: string[] } | undefined {
  if (!isObject(body) || body["error"] !== "limit_exceeded") return undefined;
  const { cap, would_be: wouldBe, options } = body;
  if (typeof cap !== "number" || typeof wouldBe !== "number" || !Array.isArray(options) || options.length === 0) return undefined;
  const words = (options as unknown[]).map((o) => (typeof o === "string" ? TRAIL_WORDS.togetherOptions[o] : undefined));
  return words.every((w): w is string => w !== undefined) ? { wouldBe, cap, options: words } : undefined;
}

/** Seen at the same camera: one read, and what the page says of its answer. */
async function togetherOf(
  input: MapPartInput,
  playing: readonly Subject[],
  window: { valid_from: string; valid_to: string },
  tolerance: number,
  placeAt: (lat: number, lng: number) => string,
): Promise<Record<string, unknown> | { notFound: true }> {
  const ids = playing.map((s) => s.id);
  const [first, second] = playing.map((s) => s.name) as [string, string];
  const json = { sightings: { investigation_scope: input.caseId, window }, subjects: ids, tolerance_minutes: tolerance, offset: 0, limit: TOGETHER_PAGE };
  const reply = await input.call({ method: "POST", path: v1("analytics", "seen-together"), json });
  if (reply.status === 401) input.ended();
  if (reply.status === 404) return { notFound: true };
  // R47's refusal, which the route sent until A1: said as not yet, never as an error or as nothing found. To go with
  // `ProximityNotAvailableBody` once batch 7 has landed (A1's report, section 4).
  if (reply.status === 501 && isObject(reply.json) && reply.json["error"] === "not_available_yet") return { notYet: TRAIL_WORDS.togetherNotYet };
  const right = rightOf(reply);
  if (right !== undefined) return { problem: TRAIL_WORDS.togetherRight(rightName(right)) };
  if (reply.status === 409) {
    const limit = readLimit(reply.json);
    return limit === undefined ? { problem: TRAIL_WORDS.togetherFailed } : { problem: TRAIL_WORDS.togetherTooMany(limit.wouldBe, limit.cap), options: limit.options };
  }
  if (reply.status === 422) return { problem: TRAIL_WORDS.togetherAsked };
  const read = reply.status === 200 ? readTogether(reply.json, ids) : undefined;
  if (read === undefined) return { problem: TRAIL_WORDS.togetherFailed };
  return {
    used: TRAIL_WORDS.togetherUsed(read.tolerance, first, second),
    firstName: first,
    secondName: second,
    rows: read.together.map((r) => ({ place: placeAt(r.lat, r.lng), first: momentWords(r.first), second: momentWords(r.second) })),
    nothing: TRAIL_WORDS.togetherNone(read.tolerance),
    more: read.total > read.together.length ? TRAIL_WORDS.togetherMore(read.together.length, read.total) : undefined,
  };
}

/** The trail's part of the page. */
export async function trailPart(input: MapPartInput): Promise<MapPartOutput> {
  const subjects: Subject[] = input.nodes.filter((n) => (TRAIL_TYPES as readonly string[]).includes(n.type)).map((n, index) => ({ index, id: n.id, name: n.label }));
  const base = { caseId: input.caseId, keep: input.keep, words: TRAIL_WORDS };
  if (subjects.length === 0) return { view: { ...base, nobody: TRAIL_WORDS.noSubjects } };

  // R231: the list holds only those with sightings, each counted, when the reads are on and there are few enough to read. Each keeps its
  // index among all the candidates, so an address names the same subject whether the list was counted or not.
  let counted: Map<string, Seen[]> | undefined;
  let countNote: string | undefined;
  let countProblem: string | undefined;
  if (readsOn("trail")) {
    const counts = await countsOf(input, subjects);
    if ("notFound" in counts) return { notFound: true };
    if ("rows" in counts) counted = counts.rows;
    else if ("note" in counts) countNote = counts.note;
    else countProblem = counts.problem;
  }
  const seenIn = (s: Subject): Seen[] => counted?.get(s.id) ?? [];
  const listed = counted === undefined ? subjects : subjects.filter((s) => seenIn(s).length > 0);
  if (listed.length === 0) return { view: { ...base, nobody: TRAIL_WORDS.noneWithSightings } };
  const label = (s: Subject): string => {
    if (counted === undefined) return s.name;
    const n = seenIn(s).length;
    return n >= SIGHTINGS_CAP ? TRAIL_WORDS.countedInAllAtLeast(s.name, n) : TRAIL_WORDS.countedInAll(s.name, n);
  };
  const isListed = (index: number): boolean => listed.some((s) => s.index === index);

  const q = input.query;
  const twice = SINGLE_FIELDS.some((name) => q[name] !== undefined && typeof q[name] !== "string");
  const field = (name: Single): string | undefined => (twice || typeof q[name] !== "string" ? undefined : (q[name] as string));
  const problems: Problem[] = [];

  // Whom: `trail`, repeated; each must be an index into the list, and at most two.
  const raw = q["trail"];
  const values: unknown[] = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
  let chosen: number[] = [];
  let subjectsError: string | undefined;
  if (!values.every((v) => isIndex(v, subjects.length) && isListed(Number(v)))) subjectsError = TRAIL_WORDS.notInList;
  else {
    chosen = [...new Set((values as string[]).map(Number))].sort((a, b) => a - b);
    if (chosen.length > MOST_SUBJECTS) subjectsError = TRAIL_WORDS.tooMany(chosen.length);
  }
  if (subjectsError !== undefined) problems.push({ text: subjectsError, href: "#trail" });
  // "Play on the map" from the graph (R32): `play=<item id>` chooses that subject when the form chose nobody; the id stops here.
  const play = field("play");
  let played: string | undefined;
  if (raw === undefined && play !== undefined) {
    const found = subjects.find((s) => s.id === play);
    // R231: one with no sightings the reader may see is said so, and nobody is chosen.
    if (found && isListed(found.index)) chosen = [found.index];
    played = found === undefined ? TRAIL_WORDS.playNotHere : isListed(found.index) ? TRAIL_WORDS.playChosen(found.name) : TRAIL_WORDS.playNoSightings(found.name);
  }

  // The slice: both ends typed, or neither (the day of the first sighting).
  const fromTyped = (field("trail_from") ?? "").trim();
  const toTyped = (field("trail_to") ?? "").trim();
  let fromError: string | undefined;
  let toError: string | undefined;
  let typed: { from: number; to: number } | undefined;
  if (fromTyped !== "" || toTyped !== "") {
    const from = fromTyped === "" ? undefined : readMoment(fromTyped);
    const to = toTyped === "" ? undefined : readMoment(toTyped);
    if (fromTyped === "") fromError = TRAIL_WORDS.oneEnd;
    else if (from === undefined) fromError = TRAIL_WORDS.badFrom;
    if (toTyped === "") toError = TRAIL_WORDS.oneEnd;
    else if (to === undefined) toError = TRAIL_WORDS.badTo;
    if (from !== undefined && to !== undefined) {
      if (to <= from) toError = TRAIL_WORDS.backwards;
      else typed = { from, to };
    }
  }
  if (fromError !== undefined) problems.push({ text: fromError, href: "#trail-from" });
  if (toError !== undefined) problems.push({ text: toError, href: "#trail-to" });

  const toleranceTyped = (field("trail_tolerance") ?? "").trim();
  let toleranceError: string | undefined;
  if (toleranceTyped !== "" && !(/^[0-9]{1,4}$/.test(toleranceTyped) && Number(toleranceTyped) >= 1 && Number(toleranceTyped) <= 1440)) toleranceError = TRAIL_WORDS.badTolerance;
  if (toleranceError !== undefined) problems.push({ text: toleranceError, href: "#trail-tolerance" });

  const view: Record<string, unknown> = {
    ...base,
    items: listed.map((s) => ({ value: String(s.index), text: label(s), checked: chosen.includes(s.index) })),
    hint: counted === undefined ? TRAIL_WORDS.subjectsHint : TRAIL_WORDS.subjectsHintCounted,
    countNote,
    problem: countProblem,
    subjectsError,
    fromError,
    toError,
    toleranceError,
    from: fromTyped,
    to: toTyped,
    tolerance: toleranceTyped,
    twice: twice ? TRAIL_WORDS.twice : undefined,
    played,
    problems,
  };
  if (twice || problems.length > 0 || chosen.length === 0) return { view };

  if (!readsOn("trail")) {
    view["off"] = TRAIL_WORDS.notYet;
    if (chosen.length === MOST_SUBJECTS) view["togetherOff"] = TRAIL_WORDS.togetherNotYet;
    return { view };
  }

  const playing = chosen.map((i) => subjects[i] as Subject);
  // No slice typed: the day (UTC) of the first sighting of any of them.
  let slice = typed;
  if (slice === undefined) {
    let first: number | undefined;
    for (const s of playing) {
      // The counts' own read of this subject, where the list was counted: never read twice in one render.
      const known = counted?.get(s.id);
      const read: Read = known !== undefined ? { rows: known } : await sightingsOf(input, s.id, undefined);
      if ("notFound" in read) return { notFound: true };
      if ("problem" in read) return { view: { ...view, problem: read.problem } };
      const t = read.rows[0]?.t;
      if (t !== undefined && (first === undefined || t < first)) first = t;
    }
    if (first === undefined) return { view: { ...view, nothing: TRAIL_WORDS.noneAtAll } };
    const day = Math.floor(first / DAY) * DAY;
    slice = { from: day, to: day + DAY - MINUTE };
    view["from"] = fieldWords(slice.from);
    view["to"] = fieldWords(slice.to);
  }
  const window = { valid_from: isoMinute(slice.from), valid_to: isoMinute(slice.to).replace(/:00Z$/, ":59Z") };

  // The slice's own read, one subject a call.
  const seen: (Seen & { s: number })[] = [];
  const counts: string[] = [];
  const mayBeMore: string[] = [];
  for (const [k, s] of playing.entries()) {
    const read = await sightingsOf(input, s.id, window);
    if ("notFound" in read) return { notFound: true };
    if ("problem" in read) return { view: { ...view, problem: read.problem } };
    counts.push(TRAIL_WORDS.counted(s.name, read.rows.length));
    if (read.rows.length >= SIGHTINGS_CAP) mayBeMore.push(TRAIL_WORDS.mayBeMore(s.name));
    for (const row of read.rows) seen.push({ ...row, s: k });
  }
  seen.sort((a, b) => a.t - b.t || a.s - b.s);

  // Each sighting named by the case place at that exact position (R37), and the time since its own subject's last.
  const placeAt = (lat: number, lng: number): string => input.places.find((p) => p.lat === lat && p.lng === lng)?.name ?? TRAIL_WORDS.aCamera;
  const last = new Map<number, number>();
  const named = seen.map((row) => {
    const before = last.get(row.s);
    last.set(row.s, row.t);
    return { ...row, at: placeAt(row.lat, row.lng), since: sinceWords(before === undefined ? undefined : row.t - before) };
  });

  // The chosen step, and the links to the steps either side (scripts off), each carrying the slice and never an item id.
  const stepField = field("trail_at");
  const current = stepField !== undefined && isIndex(stepField, named.length) ? Number(stepField) : undefined;
  const stepBase = `${input.mapHref}${chosen.map((i) => `&trail=${i}`).join("")}&trail_from=${encodeURIComponent(fieldWords(slice.from))}&trail_to=${encodeURIComponent(fieldWords(slice.to))}${toleranceTyped !== "" ? `&trail_tolerance=${toleranceTyped}` : ""}`;
  const stepHref = (n: number): string => `${stepBase}&trail_at=${n}`;
  const pattern = (k: number): (typeof PATTERNS)[number] => PATTERNS[k] as (typeof PATTERNS)[number];
  const rows = named.map((row, i) => ({
    time: momentWords(row.t),
    subject: TRAIL_WORDS.subjectCell((playing[row.s] as Subject).name, pattern(row.s).words),
    seenAt: row.at,
    since: row.since,
    href: stepHref(i),
    current: i === current,
  }));
  const at = current === undefined ? undefined : named[current];
  view["trail"] = {
    slice: TRAIL_WORDS.slice(slice.from, slice.to),
    defaultSlice: typed === undefined ? TRAIL_WORDS.defaultSlice : undefined,
    counts,
    mayBeMore,
    rows,
    empty: TRAIL_WORDS.noneInSlice,
    legend: playing.map((s, k) => TRAIL_WORDS.legendItem(s.name, pattern(k).words)),
    badStep: stepField !== undefined && current === undefined ? TRAIL_WORDS.badStep : undefined,
    stepping: at === undefined || current === undefined ? undefined : TRAIL_WORDS.stepping(current + 1, named.length, (playing[at.s] as Subject).name, at.at, momentWords(at.t)),
    previousHref: current !== undefined && current > 0 ? stepHref(current - 1) : undefined,
    nextHref: named.length === 0 ? undefined : current === undefined ? stepHref(0) : current < named.length - 1 ? stepHref(current + 1) : undefined,
    speeds: SPEEDS.map((s, i) => ({ value: String(s.minutes), text: s.words, checked: i === 0 })),
    tails: TAILS.map((s, i) => ({ value: String(s.minutes), text: s.words, checked: i === TAILS.length - 1 })),
  };
  // Seen at the same camera (R33), with two subjects.
  if (playing.length === MOST_SUBJECTS) {
    const tolerance = toleranceTyped === "" ? TOLERANCE.default : Number(toleranceTyped);
    const together = await togetherOf(input, playing, window, tolerance, placeAt);
    if ("notFound" in together) return { notFound: true };
    view["together"] = together;
  }
  const data =
    named.length === 0
      ? undefined
      : {
          subjects: playing.map((s, k) => ({ name: s.name, pattern: pattern(k).words, dashes: [...pattern(k).dashes], colour: pattern(k).colour })),
          sightings: named.map((row) => ({ t: row.t, lat: row.lat, lng: row.lng, s: row.s, at: row.at })),
          from: Date.parse(window.valid_from),
          to: Date.parse(window.valid_to),
          current: current ?? null,
          speeds: SPEEDS.map((s) => s.minutes),
          tails: TAILS.map((s) => s.minutes),
          words: TRAIL_MODULE_WORDS,
        };
  return { view, ...(data ? { data } : {}) };
}
