/**
 * "Who was near": the words, the address and the readers of the page `/cases/map/near` (0.7.5 batch 7, piece 4 builds piece 6's page;
 * R30, R33, R37, R47; the sketch's Throw-overs step 2). A file of the piece's own, so no other piece edits it. The route is
 * `../batch7Near.ts`; the Conduit's route and its shapes are the "near" lane's (`POST /v1/analytics/near-incidents`, the shape note of
 * 3 December, Revision 2).
 *
 * "Seen near an incident" is shown as inferred, in words, wherever it appears (the brief's section 4; the answer's `state: "inferred"`).
 */
import { dateWords } from "./timelineWords.js";

/** R33: the person sets the tolerance, 15 minutes unless changed; whole minutes, 1 to 1440, as the route takes it. */
export const NEAR_TOLERANCE = { standard: 15, least: 1, most: 1440 } as const;
/** One page of subjects, as the route's own default. */
export const NEAR_LIMIT = 50;
/** "More than once": asked of the Conduit (`min_incidents: 2`), so the page never filters (the owner's ruling of 27 November). */
export const MORE_THAN_ONCE = 2;

const counted = (n: number): string => n.toLocaleString("en-GB");
const plural = (n: number, one: string, many: string): string => `${counted(n)} ${n === 1 ? one : many}`;
const minutes = (n: number): string => plural(n, "minute", "minutes");

export const NEAR_WORDS = {
  title: "Who was read near an incident",
  // C-0154, Q3 (a): the case's own map only, so the subjects are the items on the case's graph.
  onGraph: "Of the items on the case's graph now.",
  lede: "The people and vehicles read inside a boundary close in time to one of this case's incidents, most incidents first.",
  boundary: (corners: number): string => `Inside the boundary of ${plural(corners, "corner", "corners")} drawn on the map.`,
  changeBoundary: "Change the boundary on the map",
  incidentsAre: "The incidents are this case's events that happened at a time. Give dates to look at only the incidents between them.",
  formHeading: "What to look for",
  minutesLabel: "Time either side of an incident, in minutes",
  minutesHint: `A whole number from ${NEAR_TOLERANCE.least} to ${NEAR_TOLERANCE.most}. ${NEAR_TOLERANCE.standard} minutes unless you change it.`,
  moreLegend: "How often",
  moreText: "Only those near more than one incident",
  windowFrom: "Incidents from (optional)",
  windowTo: "Incidents to (optional)",
  windowHint: "A date as year-month-day, for example 2026-03-01. Give both dates, or neither for every incident.",
  find: "Find who was near",
  problemTitle: "There is a problem",
  minutesProblem: `Enter the time either side as a whole number of minutes from ${NEAR_TOLERANCE.least} to ${NEAR_TOLERANCE.most}, for example ${NEAR_TOLERANCE.standard}.`,
  resultsHeading: "Seen near an incident (inferred)",
  inferred: "Inferred: near in time and place. It is a reason to look, not evidence of taking part.",
  tolerance: (n: number): string => `Within ${minutes(n)} of an incident, before or after.`,
  moreThanOnce: "Only those near more than one incident.",
  window: (from: string, to: string): string => `Incidents from ${dateWords(from)} to ${dateWords(to)}.`,
  incidents: (n: number): string => `${plural(n, "incident was", "incidents were")} looked at.`,
  caption: (n: number): string => `Seen near an incident (inferred), within ${minutes(n)}, most incidents first`,
  headers: { who: "Who", near: "Near an incident (inferred)", where: "Where they were read" },
  near: (incidents: number, days: number): string => `Near ${plural(incidents, "incident", "incidents")} on ${plural(days, "day", "days")}`,
  notOnGraph: "An item not on the case's graph",
  aCamera: "a camera",
  times: (name: string, n: number): string => (n === 1 ? name : `${name} (${counted(n)} times)`),
  others: (n: number, least: number): string =>
    `${plural(n, "other was", "others were")} also read near ${least === 1 ? "an incident" : `more than one incident`}, and ${n === 1 ? "is" : "are"} not listed here.`,
  nobody: (n: number): string => `No one was read inside this boundary within ${minutes(n)} of an incident.`,
  noIncidents: "There were no incidents to look at.",
  notYet: "Finding who was read near an incident is not available yet. It will be turned on once a security fix is in place.",
  limitTitle: "Too much to look through at once",
  limit: (kind: string, wouldBe: number, cap: number): string => `There are ${counted(wouldBe)} ${kind} to look through, more than the ${counted(cap)} one search works through. Nothing is shown, not even part of the answer.`,
  capKinds: { incidents: "incidents", sightings: "reads", pairs: "pairs of reads" } as Record<string, string>,
  whatYouCanDo: "What you can do",
  options: {
    narrow_the_window: "Give dates closer together, to look at fewer incidents.",
    draw_a_smaller_boundary: "Draw a smaller boundary on the map.",
    choose_fewer_incidents: "Look at fewer incidents: give dates closer together.",
    choose_a_smaller_tolerance: "Give a shorter time either side of an incident.",
  } as Record<string, string>,
  otherOption: "Ask for less at once.",
  refused: "This search could not be made. Check the boundary has at least 3 different corners and does not cross the 180th meridian, then try again.",
  noBoundary: "There is no boundary to look inside. Draw one on the map first.",
  drawBoundary: "Draw a boundary on the map",
  rightDoing: "find who was read near an incident",
  toMap: "Back to the map",
  unreadableTitle: "Sorry, there is a problem",
  unreadable: "Who was near could not be read just now. Try again later.",
} as const;

/** The page's address for a boundary (its typed corners, as the map's address holds them), on the case's own map (`graph=now`). */
export function nearHref(caseId: string, boundary: string): string {
  return `/cases/map/near?case=${encodeURIComponent(caseId)}&graph=now&boundary=${encodeURIComponent(boundary)}`;
}

/** The tolerance field: absent is the standard 15; otherwise whole minutes, 1 to 1440; `undefined` for anything else. */
export function toleranceOf(field: string | undefined): number | undefined {
  if (field === undefined) return NEAR_TOLERANCE.standard;
  const typed = field.trim();
  if (!/^[0-9]{1,4}$/.test(typed)) return undefined;
  const n = Number(typed);
  return n >= NEAR_TOLERANCE.least && n <= NEAR_TOLERANCE.most ? n : undefined;
}

export interface NearMatch {
  lat: number;
  lon: number;
}

export interface NearSubject {
  nodeId: string;
  incidents: number;
  days: number;
  matches: NearMatch[];
}

export interface NearAnswer {
  tolerance: number;
  incidents: number;
  total: number;
  subjects: NearSubject[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isCoordinate = (value: unknown, limit: number): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit;

/**
 * The route's 200 answer, read strictly; `undefined` when it is not one. Its `state` must be `"inferred"`: an answer that says anything
 * else is not shown, so "seen near" is never shown as anything but inferred.
 */
export function readNear(body: unknown): NearAnswer | undefined {
  if (!isObject(body) || body["state"] !== "inferred" || !isCount(body["tolerance_minutes"]) || !isCount(body["incidents"]) || !isCount(body["total"]) || !Array.isArray(body["subjects"])) return undefined;
  const subjects: NearSubject[] = [];
  for (const row of body["subjects"] as unknown[]) {
    if (!isObject(row) || typeof row["node_id"] !== "string" || !isCount(row["incidents"]) || !isCount(row["days"]) || !Array.isArray(row["matches"])) return undefined;
    const matches: NearMatch[] = [];
    for (const m of row["matches"] as unknown[]) {
      if (!isObject(m) || !isCoordinate(m["lat"], 90) || !isCoordinate(m["lon"], 180)) return undefined;
      matches.push({ lat: m["lat"], lon: m["lon"] });
    }
    subjects.push({ nodeId: row["node_id"], incidents: row["incidents"], days: row["days"], matches });
  }
  if (subjects.length > body["total"]) return undefined;
  return { tolerance: body["tolerance_minutes"], incidents: body["incidents"], total: body["total"], subjects };
}

/** The route's 409, read strictly: what was bounded, the bound, how many it would be, and the options; `undefined` when it is not one. */
export function readNearLimit(body: unknown): { capKind: string; cap: number; wouldBe: number; options: string[] } | undefined {
  if (!isObject(body) || body["error"] !== "limit_exceeded" || typeof body["cap_kind"] !== "string" || !isCount(body["cap"]) || !isCount(body["would_be"]) || !Array.isArray(body["options"])) return undefined;
  const options = body["options"] as unknown[];
  if (!options.every((o): o is string => typeof o === "string")) return undefined;
  return { capKind: body["cap_kind"], cap: body["cap"], wouldBe: body["would_be"], options };
}

/** Whether a reply is R47's refusal: the route is off until security fix A1 lands (`501 {"error": "not_available_yet"}`). */
export function notAvailableYet(status: number, body: unknown): boolean {
  return status === 501 && isObject(body) && body["error"] === "not_available_yet";
}

/**
 * The page's actions by keyboard (rule 13), each proved end to end by a case of `test/govuk/keyboard/case-map-near.spec.ts` registered
 * under `CASE_MAP_NEAR_ACTIONS`, and a last case that checks every id was proved. Plain links and a GET form: with scripts off too.
 */
export const OFFERED_MAP_NEAR_ACTIONS = ["open-who-was-near-by-keyboard", "ask-who-was-near-by-keyboard"] as const;
