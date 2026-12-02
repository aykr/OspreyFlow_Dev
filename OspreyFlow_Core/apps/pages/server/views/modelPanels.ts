/**
 * The Model step's three panels (batch 1, slice 15; the design of 16 November, §5.1 and M1): the starting point, the entity and
 * link types under the class each sits in, and the reference lists. Plain logic from what the Conduit answered to what the page
 * draws; nothing here is a page or a call.
 *
 * The types are the deployment's ontology (`GET /v1/ontology`) narrowed to the core and the model's own packs (`type_packs` names
 * the pack of each type a pack adds; a type it does not name is the core's), with the model's own entity and link types added. A
 * type the draft adds that the live version does not hold is "new in draft", said in words (the design's §7: never by colour alone).
 */
import { PACKS } from "./studioWords.js";
import type { Extension } from "./modelWords.js";

export const PANEL_WORDS = {
  startHeading: "Starting point",
  core: "The core model, always on",
  packsLegend: "Packs",
  packsHint: "Packs add types. They never remove or rename a core type.",
  pinned: (version: number) => `Pinned at version ${version}`,
  carried: (version: number) => `Version ${version}, as this deployment carries it`,
  notCarried: "This deployment does not carry it",
  packLine: (label: string, version: number) => `${label}, version ${version}`,
  saveStart: "Save the starting point",
  notCarriedProblem: (label: string) => `This deployment does not carry the ${label} pack, so it cannot be added to the starting point.`,
  ontologyUnread: "The deployment's packs could not be read, so the starting point was not saved. Nothing was changed. Try again in a few minutes.",
  typesHeading: "Entity and link types",
  typesUnread: "The types could not be read. Try again in a few minutes.",
  linksHeading: "Link types",
  noLinks: "No link types.",
  newInDraft: "new in draft",
  listsHeading: "Reference lists",
  noLists: "This model has no reference lists yet.",
  listsLink: "Reference lists, and adding one from a file",
  actionsLabel: "What to do with the model",
  impact: "See the impact and make it live",
  versions: "Versions, newest first",
} as const;

/** The five classes, in the design's order, with their words. */
export const CLASSES: readonly { value: string; label: string }[] = [
  { value: "person", label: "Person" },
  { value: "object", label: "Object" },
  { value: "location", label: "Location" },
  { value: "event", label: "Event" },
  { value: "organisation", label: "Organisation" },
];

/** What the panels read of `GET /v1/ontology`. */
export interface OntologyRead {
  entities: { name: string; pole: string }[];
  links: string[];
  packs: Record<string, number>;
  typePacks: Record<string, string>;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** The ontology's answer as the panels read it, or null when it is not one. */
export function ontologyRead(json: unknown): OntologyRead | null {
  if (!isObject(json) || !Array.isArray(json["entity_types"]) || !Array.isArray(json["edge_types"])) return null;
  const entities = (json["entity_types"] as unknown[]).filter(isObject).map((t) => ({ name: text(t["name"]), pole: text(t["pole_class"]) })).filter((t) => t.name !== "");
  const links = (json["edge_types"] as unknown[])
    .filter(isObject)
    .filter((t) => t["system"] !== true && t["hidden"] !== true && t["basis"] !== "probabilistic")
    .map((t) => text(t["name"]))
    .filter((n) => n !== "");
  const packs = isObject(json["packs"]) ? Object.fromEntries(Object.entries(json["packs"]).filter((e): e is [string, number] => typeof e[1] === "number")) : {};
  const typePacks = isObject(json["type_packs"]) ? Object.fromEntries(Object.entries(json["type_packs"]).filter((e): e is [string, string] => typeof e[1] === "string")) : {};
  return { entities, links, packs, typePacks };
}

/** The model the panels draw: its packs, its own extensions, its lists, and whether it is the draft. */
export interface PanelModel {
  packs: Record<string, number>;
  extensions: readonly Extension[];
  reference_lists: readonly string[];
}

export interface Panels {
  packs: { name: string; label: string; on: boolean; hint: string; line: string | null }[];
  classes: { label: string; types: string[] }[] | null;
  links: string[] | null;
  lists: string[];
}

const byName = (a: string, b: string): number => a.localeCompare(b, "en-GB");

/** The three panels for `model` (the draft, or the live version when there is none); `live` says what is not new. */
export function panelsOf(model: PanelModel, live: PanelModel | null, isDraft: boolean, ontology: OntologyRead | null): Panels {
  const held = new Set((live?.extensions ?? []).map((e) => e.name));
  const fresh = (name: string): string => (isDraft && !held.has(name) ? `${name} (${PANEL_WORDS.newInDraft})` : name);
  const inModel = (name: string): boolean => {
    const pack = ontology?.typePacks[name];
    return pack === undefined || model.packs[pack] !== undefined;
  };
  const own = model.extensions.filter((e) => e.retired_in === null || e.retired_in === undefined);
  const packs = PACKS.map((p) => {
    const pin = model.packs[p.name];
    const carried = ontology?.packs[p.name];
    const hint = pin !== undefined ? PANEL_WORDS.pinned(pin) : carried !== undefined ? PANEL_WORDS.carried(carried) : PANEL_WORDS.notCarried;
    return { name: p.name, label: p.label, on: pin !== undefined, hint, line: pin === undefined ? null : PANEL_WORDS.packLine(p.label, pin) };
  });
  const classes =
    ontology === null
      ? null
      : CLASSES.map((c) => {
          const names = new Set<string>();
          for (const t of ontology.entities) if (t.pole === c.value && inModel(t.name)) names.add(t.name);
          const ownNames = own.filter((e) => e.kind === "entity_type" && e.pole_class === c.value).map((e) => e.name);
          return { label: c.label, types: [...new Set([...names, ...ownNames])].sort(byName).map((n) => (ownNames.includes(n) ? fresh(n) : n)) };
        });
  const links =
    ontology === null
      ? null
      : (() => {
          const ownLinks = own.filter((e) => e.kind === "link_type").map((e) => e.name);
          const all = new Set([...ontology.links.filter(inModel), ...ownLinks]);
          return [...all].sort(byName).map((n) => (ownLinks.includes(n) ? fresh(n) : n));
        })();
  return { packs, classes, links, lists: [...model.reference_lists] };
}

/**
 * The packs a starting point's save sends: each ticked pack at the version the draft already pins it at, else at the version the
 * deployment carries; a ticked pack the deployment does not carry is a problem in words, and nothing is sent. Never a guess.
 */
export function packsTicked(ticked: readonly string[], pins: Record<string, number>, ontology: OntologyRead): { packs: Record<string, number> } | { problem: string } {
  const packs: Record<string, number> = {};
  for (const p of PACKS) {
    if (!ticked.includes(p.name)) continue;
    const version = pins[p.name] ?? ontology.packs[p.name];
    if (version === undefined) return { problem: PANEL_WORDS.notCarriedProblem(p.label) };
    packs[p.name] = version;
  }
  return { packs };
}
