/**
 * The case map's trail on the server (0.7.5 batch 7, piece 5; R31, R32, R33, R37, R41, R47; the brief's section 4). Called once a render
 * by `caseMap.ts` (`caseMapParts.ts` has what a part is given and gives back), drawn by `views/case-map-trail.njk` and, with scripts on,
 * by `modules/map/caseMapTrail.ts`.
 *
 * WHOM TO PLAY (R32). The view's items of type `Vehicle` or `Person`, in the view's order, named as the page names items; the person
 * chooses up to two in a GET form (`trail`, repeated), each by its index in that list, never an item id (MP32).
 *
 * THE READS WAIT FOR A1 (R41, R47). Until security fix A1 lands (`readsOn("trail")`, `views/analyticsGates.ts`), the page asks nothing of
 * the sightings route or the "seen together" route and says that the trail is not available yet.
 *
 * The page filters nothing the Conduit sends and decides nothing about access (rules 3 and 4).
 */
import type { MapPartInput, MapPartOutput } from "./caseMapParts.js";
import { readsOn } from "./views/analyticsGates.js";
import { MOST_SUBJECTS, TRAIL_TYPES, TRAIL_WORDS } from "./views/batch7TrailWords.js";

/** The address fields this part reads; each but `trail` is one string or absent. */
const SINGLE_FIELDS = ["trail_from", "trail_to", "trail_at", "trail_tolerance", "play"] as const;
type Single = (typeof SINGLE_FIELDS)[number];

interface Subject {
  index: number;
  id: string;
  name: string;
}

interface Problem {
  text: string;
  href: string;
}

const isIndex = (value: unknown, length: number): value is string => typeof value === "string" && /^(0|[1-9][0-9]{0,4})$/.test(value) && Number(value) < length;

/** The trail's part of the page. */
export async function trailPart(input: MapPartInput): Promise<MapPartOutput> {
  const subjects: Subject[] = input.nodes.filter((n) => (TRAIL_TYPES as readonly string[]).includes(n.type)).map((n, index) => ({ index, id: n.id, name: n.label }));
  const base = { caseId: input.caseId, viewId: input.viewId, words: TRAIL_WORDS };
  if (subjects.length === 0) return { view: { ...base, nobody: TRAIL_WORDS.noSubjects } };

  const q = input.query;
  const twice = SINGLE_FIELDS.some((name) => q[name] !== undefined && typeof q[name] !== "string");
  const field = (name: Single): string | undefined => (twice || typeof q[name] !== "string" ? undefined : (q[name] as string));
  const problems: Problem[] = [];

  // Whom: `trail`, repeated; each must be an index into the list, and at most two.
  const raw = q["trail"];
  const values: unknown[] = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
  let chosen: number[] = [];
  let subjectsError: string | undefined;
  if (!values.every((v) => isIndex(v, subjects.length))) subjectsError = TRAIL_WORDS.notInList;
  else {
    chosen = [...new Set((values as string[]).map(Number))].sort((a, b) => a - b);
    if (chosen.length > MOST_SUBJECTS) subjectsError = TRAIL_WORDS.tooMany(chosen.length);
  }
  if (subjectsError !== undefined) problems.push({ text: subjectsError, href: "#trail" });

  const view: Record<string, unknown> = {
    ...base,
    items: subjects.map((s) => ({ value: String(s.index), text: s.name, checked: chosen.includes(s.index) })),
    subjectsError,
    from: field("trail_from") ?? "",
    to: field("trail_to") ?? "",
    tolerance: field("trail_tolerance") ?? "",
    twice: twice ? TRAIL_WORDS.twice : undefined,
    problems,
  };
  if (twice || problems.length > 0 || chosen.length === 0) return { view };

  if (!readsOn("trail")) {
    view["off"] = TRAIL_WORDS.notYet;
    if (chosen.length === MOST_SUBJECTS) view["togetherOff"] = TRAIL_WORDS.togetherNotYet;
    return { view };
  }
  return { view };
}
