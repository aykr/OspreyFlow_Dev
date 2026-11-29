/**
 * Merging a drawn dataset: the page's words and the plain logic they read from (slice IS5d4; scenario DW), re-expressed from the React
 * screen (`apps/workspace/src/ingest/runs/drawnMerge.tsx`, with the sheet's lists from `boards/PromoteSheet.tsx`) for the GOV.UK tree's
 * page. Nothing here is a page or a call. The checks are the Conduit's: the page says each one beside its item and decides none.
 */

export type Policy = "author_promotes" | "second_person_reviews";

export interface Target {
  dataset_id: string;
  name: string;
  policy: Policy;
}

export interface MappingRow {
  kind: "node" | "link";
  drawn_type: string;
  target_type: string | null;
  items: number;
  why_not: string | null;
  choices: string[];
  drawn_properties: string[];
}

export interface TargetType {
  kind: "node" | "link";
  name: string;
  properties: string[];
  required: string[];
}

export interface SheetItem {
  item_id: string;
  element_id: string;
  kind: "node" | "link" | "picture" | "match";
  type: string;
  label: string;
  marking: string;
  follows: boolean;
  problems: string[];
}

export interface Match {
  drawn: string;
  drawn_label: string;
  loaded: string;
  loaded_label: string;
  loaded_type: string;
  score: number;
  why: string;
}

export interface Sheet {
  drawn_name: string;
  target_dataset_id: string;
  target_name: string;
  policy: Policy;
  mapping: MappingRow[];
  target_types: TargetType[];
  matches: Match[];
  more_matches: boolean;
  items: SheetItem[];
  checks: { name: string; passed: boolean; words: string }[];
  recorded_as: string;
}

export interface DryRun {
  nodes: number;
  links: number;
  matches: number;
  retyped: number;
  not_carried: string[];
  left_out: { item_id: string; label: string; why: string }[];
  recorded_as: string;
}

/** The merger's choice for one drawn type, as the Conduit takes it (`TypeChoice`). */
export interface TypeChoice {
  kind: "node" | "link";
  drawn_type: string;
  target_type: string | null;
  properties: { drawn_property: string; target_property: string | null }[];
}

/** Exactly `DrawnMergeInput`. */
export interface MergeBody {
  target_dataset_id: string;
  item_ids: string[];
  matches: { drawn: string; loaded: string }[];
  mapping: TypeChoice[];
}

const isText = (v: unknown): v is string => typeof v === "string";
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const texts = (v: unknown): string[] | null => (Array.isArray(v) && v.every(isText) ? (v as string[]) : null);

export function readTargets(value: unknown): { drawnName: string; targets: Target[] } | undefined {
  const t = value as { drawn_name?: unknown; targets?: unknown } | undefined;
  if (!t || !isText(t.drawn_name) || !Array.isArray(t.targets)) return undefined;
  const targets: Target[] = [];
  for (const raw of t.targets as unknown[]) {
    const x = raw as Record<string, unknown> | null;
    if (!x || !isText(x["dataset_id"]) || !isText(x["name"]) || (x["policy"] !== "author_promotes" && x["policy"] !== "second_person_reviews")) return undefined;
    targets.push({ dataset_id: x["dataset_id"], name: x["name"], policy: x["policy"] });
  }
  return { drawnName: t.drawn_name, targets };
}

/** The sheet read whole, or `undefined`. */
export function readSheet(value: unknown): Sheet | undefined {
  const s = value as Record<string, unknown> | undefined;
  if (!s || !isText(s["drawn_name"]) || !isText(s["target_dataset_id"]) || !isText(s["target_name"]) || !isText(s["recorded_as"])) return undefined;
  if (s["policy"] !== "author_promotes" && s["policy"] !== "second_person_reviews") return undefined;
  if (!Array.isArray(s["mapping"]) || !Array.isArray(s["matches"]) || !Array.isArray(s["items"]) || !Array.isArray(s["checks"])) return undefined;
  const mapping: MappingRow[] = [];
  for (const raw of s["mapping"] as unknown[]) {
    const m = raw as Record<string, unknown> | null;
    if (!m || (m["kind"] !== "node" && m["kind"] !== "link") || !isText(m["drawn_type"]) || !isCount(m["items"])) return undefined;
    mapping.push({
      kind: m["kind"],
      drawn_type: m["drawn_type"],
      target_type: isText(m["target_type"]) ? m["target_type"] : null,
      items: m["items"],
      why_not: isText(m["why_not"]) ? m["why_not"] : null,
      choices: texts(m["choices"] ?? []) ?? [],
      drawn_properties: texts(m["drawn_properties"] ?? []) ?? [],
    });
  }
  const types: TargetType[] = [];
  for (const raw of (Array.isArray(s["target_types"]) ? s["target_types"] : []) as unknown[]) {
    const t = raw as Record<string, unknown> | null;
    if (!t || (t["kind"] !== "node" && t["kind"] !== "link") || !isText(t["name"])) return undefined;
    types.push({ kind: t["kind"], name: t["name"], properties: texts(t["properties"] ?? []) ?? [], required: texts(t["required"] ?? []) ?? [] });
  }
  const matches: Match[] = [];
  for (const raw of s["matches"] as unknown[]) {
    const m = raw as Record<string, unknown> | null;
    if (!m || !isText(m["drawn"]) || !isText(m["loaded"]) || !isText(m["drawn_label"]) || !isText(m["loaded_label"]) || typeof m["score"] !== "number") return undefined;
    matches.push({ drawn: m["drawn"], drawn_label: m["drawn_label"], loaded: m["loaded"], loaded_label: m["loaded_label"], loaded_type: isText(m["loaded_type"]) ? m["loaded_type"] : "", score: m["score"], why: isText(m["why"]) ? m["why"] : "" });
  }
  const items: SheetItem[] = [];
  for (const raw of s["items"] as unknown[]) {
    const i = raw as Record<string, unknown> | null;
    const kind = i?.["kind"];
    if (!i || !isText(i["item_id"]) || !isText(i["label"]) || !(kind === "node" || kind === "link" || kind === "picture" || kind === "match")) return undefined;
    const problems = texts(i["problems"] ?? []);
    if (problems === null) return undefined;
    items.push({
      item_id: i["item_id"],
      element_id: isText(i["element_id"]) ? i["element_id"] : "",
      kind,
      type: isText(i["type"]) ? i["type"] : "",
      label: i["label"],
      marking: isText(i["marking"]) ? i["marking"] : "",
      follows: i["follows"] === true,
      problems,
    });
  }
  const checks = (s["checks"] as unknown[]).flatMap((raw) => {
    const c = raw as Record<string, unknown> | null;
    return c && isText(c["name"]) && isText(c["words"]) ? [{ name: c["name"], passed: c["passed"] === true, words: c["words"] }] : [];
  });
  return {
    drawn_name: s["drawn_name"],
    target_dataset_id: s["target_dataset_id"],
    target_name: s["target_name"],
    policy: s["policy"],
    mapping,
    target_types: types,
    matches,
    more_matches: s["more_matches"] === true,
    items,
    checks,
    recorded_as: s["recorded_as"],
  };
}

export function readDryRun(value: unknown): DryRun | undefined {
  const d = value as Record<string, unknown> | undefined;
  if (!d || !isCount(d["nodes"]) || !isCount(d["links"]) || !isCount(d["matches"]) || !isText(d["recorded_as"])) return undefined;
  const leftOut = (Array.isArray(d["left_out"]) ? (d["left_out"] as unknown[]) : []).flatMap((raw) => {
    const l = raw as Record<string, unknown> | null;
    return l && isText(l["label"]) && isText(l["why"]) ? [{ item_id: String(l["item_id"] ?? ""), label: l["label"], why: l["why"] }] : [];
  });
  return {
    nodes: d["nodes"],
    links: d["links"],
    matches: d["matches"],
    retyped: isCount(d["retyped"]) ? d["retyped"] : 0,
    not_carried: texts(d["not_carried"] ?? []) ?? [],
    left_out: leftOut,
    recorded_as: d["recorded_as"],
  };
}

/** The dry run's outcome in words (React's `dryRunWords`). */
export function dryRunWords(dry: DryRun, target: string): string {
  const n = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;
  const retyped = dry.retyped > 0 ? `, ${dry.retyped} of them as new items of another type` : "";
  return (
    `It would add ${n(dry.nodes, "item", "items")} and ${n(dry.links, "link", "links")} to ${target}${retyped}, ` +
    `and propose ${n(dry.matches, "match", "matches")}. Nothing has been written.`
  );
}

/** A drawn type's form name, as the Conduit keys the type (its kind and its name). */
export const typeField = (m: Pick<MappingRow, "kind" | "drawn_type">): string => `type:${m.kind}:${m.drawn_type}`;
export const placeField = (m: Pick<MappingRow, "kind" | "drawn_type">, prop: string): string => `place:${m.kind}:${m.drawn_type}:${prop}`;
export const matchValue = (m: Pick<Match, "drawn" | "loaded">): string => JSON.stringify([m.drawn, m.loaded]);

/** A drawn property's place in `to` until one is chosen: the same name if `to` has it, else none (React's `startingPlaces`). */
export function startingPlace(prop: string, into: TargetType | undefined): string | null {
  return into?.properties.includes(prop) ? prop : null;
}

/** The digest of a body: the same choices, in any order, digest the same. */
export function bodyKey(body: MergeBody): string {
  return JSON.stringify({
    target: body.target_dataset_id,
    items: [...body.item_ids].sort(),
    matches: body.matches.map((m) => `${m.drawn}\u0000${m.loaded}`).sort(),
    mapping: body.mapping.map((c) => ({ ...c, properties: [...c.properties].sort((a, b) => a.drawn_property.localeCompare(b.drawn_property)) })),
  });
}

const KIND_WORDS: Record<SheetItem["kind"], string> = { node: "Item", link: "Link", picture: "Picture", match: "Match decision" };
export const itemLabel = (i: SheetItem): string => `${KIND_WORDS[i.kind]}: ${i.label} (${i.type}, ${i.marking})${i.follows ? " — goes when its ends go" : ""}`;
export const matchLabel = (m: Match): string => `${m.drawn_label} looks like ${m.loaded_label} (${m.loaded_type}): ${m.why}, ${Math.round(m.score * 100)}%`;

const STATUS_WORDS: Record<string, string> = { awaiting_review: "Waiting for review", committed: "Committed", rejected: "Rejected", reverted: "Reverted" };
export const statusWords = (status: string): string => STATUS_WORDS[status] ?? status;
export const addsInWords = (p: { nodes: number; links: number }): string => {
  const items = `${p.nodes} item${p.nodes === 1 ? "" : "s"}`;
  return p.links ? `${items} and ${p.links} link${p.links === 1 ? "" : "s"}` : items;
};

export const DRAWN_MERGE_WORDS = {
  title: "Ingest Studio · Merge into a dataset",
  heading: "Merge into a dataset…",
  intro: (drawn: string) =>
    `${drawn} is a drawing that is its own dataset. As an Author of another dataset who may merge datasets, you may merge it into that one as one load. Afterwards its case reads that dataset, and the drawing becomes a view with its notes.`,
  noTarget: "There is no dataset you may merge it into: you must be one of a dataset's Authors, in this drawing's unit.",
  mergeInto: "Merge into",
  mapAndMatch: "Map and match",
  sheetHeading: (drawn: string, target: string) => `Merge ${drawn} into ${target}`,
  mapHeading: "1. Map the models",
  mapCaption: "How each drawn type goes in",
  drawnType: "Drawn type",
  goesInAs: "Goes in as",
  itemsColumn: "Items",
  typeLabel: (type: string) => `${type} goes in as`,
  leaveOut: "Leave out",
  leftOutCaption: (word: string) => `Left out: its ${word}s stay on the drawing, read-only.`,
  retypedNode: (to: string) => `Each goes in as a new ${to}, a new item beside its drawn one, which stays on the drawing.`,
  retypedLink: (to: string) => `Each goes in as a new ${to} link, beside its drawn one, which stays on the drawing.`,
  placeLabel: (prop: string) => `${prop} goes into`,
  notCarried: "Not carried (it stays on the drawing)",
  required: " (required)",
  readAgain: "Read the matches again",
  matchHeading: "2. Match",
  noMatch: (target: string) => `Nothing drawn looks like an item already loaded in ${target} that you may see.`,
  matchLegend: "Each one you tick is proposed as the same, for a person to confirm later; neither item is changed.",
  suggested: "Suggested: a person confirms it later",
  moreMatches: "More looked alike than are listed here; only these may be chosen in this merge.",
  whatGoes: "What goes",
  nothingToGo: "Nothing here is waiting to be promoted.",
  cannotGo: (problems: string[]) => `Cannot go: ${problems.join(" ")}`,
  passed: "Passed",
  notPassed: "Not passed",
  dryRunHeading: "3. Dry run",
  dryRun: "Dry run",
  noDryRun: "Run the dry run to see what the merge would do before you merge.",
  merge: (policy: Policy) => (policy === "author_promotes" ? "4. Merge" : "4. Send for review"),
  waits: "Merge waits for the dry run.",
  cancel: "Cancel",
  runAgain: "Run the dry run again: the choices have changed since it ran.",
  nothingTicked: "Tick at least one item to go.",
  sent: (status: string, adds: string, load: string) => `${status}: ${adds}, load ${load}.`,
  matchesKept: "Each match you chose is kept as a suggestion, for a person to confirm later; neither item is changed.",
  readWhat: "Merging this drawing",
  failed: "Merging",
  unreadable: "The drawing's merge could not be read. Try again in a few minutes.",
  itemGone: "One of the items is no longer there to merge: Map and match again.",
  // A merge the Conduit did not answer may have been written, so it is never said to have changed nothing.
  mergeUnanswered: "The merge could not be confirmed: it may have been sent. Analyst promotions show whether it was; do not merge again until they do.",
  bannerTitle: "Success",
  runsLink: "Merge this drawing into a dataset",
} as const;
