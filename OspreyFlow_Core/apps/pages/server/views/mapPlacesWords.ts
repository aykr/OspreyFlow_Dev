/**
 * The case map's place search and gazetteers: their words and the views they are drawn from (slice GG5d1; ADR-147 Amendments 1 and 2;
 * scenario MP35 to MP48). Nothing here is a call or a right: a word, or a function from what was typed or what the Conduit answered to
 * what the template draws.
 *
 * **The search.** `searchOf` reads the `find` field as `PlaceSearchRequest` does (stripped; 2 to 100 characters) before anything is sent,
 * so a query the route would refuse is said in the page's words and never posted. `readPlaces` reads `PlaceSearchResponse` strictly:
 * each `MapPlace` (`id`, `name`, `lon`, `lat` in range) and `more`. The page keeps no place id (rule 7): a place is drawn by its name and
 * its position, and chosen by a link carrying its position and name, never its id, so no place id is in the page.
 *
 * **The gazetteers.** `readGazetteers` reads `CaseGazetteers` (each `dataset_id`, `name`, `added`; `said`). The Conduit's list is empty for
 * four reasons it does not tell apart; the datasets the case reads tell them apart (`gazetteerState`), as the workspace's client does
 * (`apps/workspace/src/map/gazetteers.ts`), in the workspace's own words (`EMPTY_WORDS`, `MapControls.tsx`). A removal's `said` is shown
 * word for word; a refusal is said in the page's sentences, never the Conduit's detail.
 */
import { positionWords } from "./caseMapWords.js";

export const PLACES_WORDS = {
  heading: "Find a place",
  label: "Part of a place's name",
  hint: "From the gazetteers this case reads. No outside service is asked.",
  button: "Find",
  tooShort: "Type at least 2 letters of the place's name.",
  tooLong: "A place's name has at most 100 characters: type fewer.",
  found: (n: number, query: string): string =>
    n === 0 ? `No place in this case's gazetteers matches “${query}”.` : n === 1 ? `1 place matches “${query}”.` : `${n.toLocaleString("en-GB")} places match “${query}”.`,
  more: "More places match: say more of the name.",
  searchFailed: "The places could not be searched just now. Try again in a few minutes.",
  searchRefused: "You may not search this case's places.",
  caption: "Places found",
  headers: { name: "Name", where: "Where", show: "On the map" },
  show: "Show on the map",
  centredOn: (name: string): string => `The map is centred on ${name}.`,
  badAt: "That position is not on the map, so the map shows the view's places.",
  gazetteersHeading: "Gazetteers",
  gazetteersHint: "A gazetteer's places are offered by the place search once it is added to this case's dataset. No count of places is shown.",
  gazetteerHeaders: { name: "Gazetteer", state: "In this case's dataset", change: "Change" },
  added: "Added",
  notAdded: "Not added",
  add: "Add",
  remove: "Remove",
  addedSaid: (name: string): string => `${name} is added: the place search offers its places.`,
  // The workspace's sentences (`apps/workspace/src/map/gazetteers.ts`), for a refusal of a change.
  refused: {
    403: "You may not change this dataset's gazetteers: it needs the right to run pipelines.",
    404: "That gazetteer cannot be changed for this case's dataset now: read the list again, or ask the dataset's Author.",
    409: "This case's dataset takes no gazetteer: it is a composite or a drawing.",
  },
  changeFailed: "The gazetteer could not be changed just now. Nothing was changed. Try again in a few minutes.",
  listRefused: "You may not see this case's gazetteers.",
  listFailed: "This case's gazetteers could not be read just now. Try again in a few minutes.",
} as const;

/** Why the list is empty, in the workspace's words (`apps/workspace/src/map/MapControls.tsx`, `EMPTY_WORDS`). */
export const EMPTY_WORDS = {
  reads_nothing: "This case reads no dataset yet, so it has no gazetteer to add.",
  not_one_source: "A gazetteer is added to the one dataset a case reads, and this case reads a composite or more than one, so none can be added here.",
  drawn: "A gazetteer is added to a dataset loaded from sources, and this case reads a drawing, so none can be added here.",
  none_built: "No gazetteer is built for this case's dataset's unit yet: an administrator builds one in Admin › Maps.",
} as const;

/** The `MAP_VIEW_ACTIONS` ids this page offers, each proved by `test/govuk/keyboard/case-map.spec.ts`. */
export const OFFERED_MAP_ACTIONS = ["find-a-place-by-keyboard", "add-a-gazetteer-by-keyboard", "remove-a-gazetteer-by-keyboard"] as const;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const inRange = (value: unknown, bound: number): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= bound;

/** What was typed, read as `PlaceSearchRequest` reads it: the query to send, or the page's words for why nothing is sent. */
export function searchOf(find: string): { query: string } | { problem: string } {
  const query = find.trim();
  if (query.length < 2) return { problem: PLACES_WORDS.tooShort };
  if (query.length > 100) return { problem: PLACES_WORDS.tooLong };
  return { query };
}

export interface FoundPlace {
  name: string;
  where: string;
  href: string;
}

/** `PlaceSearchResponse`, read strictly, each place drawn by its name and position (no id); `undefined` when it is not one. */
export function readPlaces(body: unknown, hrefOf: (lat: number, lng: number, name: string) => string): { places: FoundPlace[]; more: boolean } | undefined {
  if (!isObject(body) || !Array.isArray(body["places"]) || typeof body["more"] !== "boolean") return undefined;
  const places: FoundPlace[] = [];
  for (const place of body["places"] as unknown[]) {
    if (!isObject(place) || typeof place["id"] !== "string" || typeof place["name"] !== "string" || !inRange(place["lat"], 90) || !inRange(place["lon"], 180)) return undefined;
    places.push({ name: place["name"], where: positionWords(place["lat"], place["lon"]), href: hrefOf(place["lat"], place["lon"], place["name"]) });
  }
  return { places, more: body["more"] };
}

/** An `at` and `name` from the address (a found place's link): a position in range, or `undefined`. */
export function atOf(at: unknown, name: unknown): { lat: number; lng: number; name: string } | undefined {
  if (typeof at !== "string" || typeof name !== "string" || name === "" || name.length > 200) return undefined;
  const parts = at.split(",");
  if (parts.length !== 2 || !parts.every((p) => /^-?\d{1,3}(\.\d{1,7})?$/.test(p))) return undefined;
  const [lat, lng] = parts.map(Number) as [number, number];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng, name } : undefined;
}

export interface GazetteerRow {
  datasetId: string;
  name: string;
  added: boolean;
}

/** `CaseGazetteers`, read strictly; `undefined` when it is not one. */
export function readGazetteers(body: unknown): { gazetteers: GazetteerRow[]; said: string | null } | undefined {
  if (!isObject(body) || !Array.isArray(body["gazetteers"])) return undefined;
  const said = body["said"] ?? null;
  if (said !== null && typeof said !== "string") return undefined;
  const gazetteers: GazetteerRow[] = [];
  for (const row of body["gazetteers"] as unknown[]) {
    if (!isObject(row) || typeof row["dataset_id"] !== "string" || typeof row["name"] !== "string" || typeof row["added"] !== "boolean") return undefined;
    gazetteers.push({ datasetId: row["dataset_id"], name: row["name"], added: row["added"] });
  }
  return { gazetteers, said };
}

export type GazetteerState = { state: "ready"; datasetId: string } | { state: keyof typeof EMPTY_WORDS };

/** The list's state from the datasets the case reads (`GET .../datasets`), as the workspace's client tells them apart. */
export function gazetteerState(datasets: unknown, listed: readonly GazetteerRow[]): GazetteerState | undefined {
  if (!Array.isArray(datasets) || !(datasets as unknown[]).every((d) => isObject(d) && typeof d["id"] === "string")) return undefined;
  const read = datasets as Json[];
  if (read.length === 0) return { state: "reads_nothing" };
  const kind = typeof read[0]?.["kind"] === "string" ? (read[0]["kind"] as string) : "source";
  if (read.length === 1 && kind === "drawn") return { state: "drawn" };
  if (read.length > 1 || kind !== "source") return { state: "not_one_source" };
  if (listed.length === 0) return { state: "none_built" };
  return { state: "ready", datasetId: read[0]?.["id"] as string };
}
