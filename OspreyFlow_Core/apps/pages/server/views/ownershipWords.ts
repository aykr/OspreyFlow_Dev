/**
 * The Ownership page's words and the views it is drawn from (slice GG4h; ADR-109 phases C and F; ADR-152 decisions 5, 6 and 12;
 * FUNCTIONS row `ownership`; scenario OW). Nothing here is a call or a right: a word, or a function from what the Conduit answered (or
 * what the person typed) to what the template draws.
 *
 * **The words are the React place's** (`apps/workspace/src/ownership/OwnershipPlace.tsx`, and its client's for a structure too large,
 * `packages/glass-shared/src/ownership/api.ts`). A chain in words, an owner's notes and a share are the shared package's
 * (`describeChain`, `ownerNotes`, `percent`, moved there from the React place by this slice) and a party's name is the package's
 * `nodeName`: imported, never written again. The sentences the place writes inline (the beneficial owners' line, a circle's warning,
 * the chain's ending, the due diligence) are written here in its words, and `tests/glass_trees/test_govuk_ownership_scenario.py`
 * holds each to the place's own text. `apps/pages/scripts/build.mjs` bundles this file with the package, as it does `casesWords.ts`.
 *
 * **The strict reader.** A body is read field by field against the routes' models: `OwnershipView`, `OwnershipTrace`, `OwnerTrace`
 * and `OwnershipPath` (`packages/schemas/compute.py`), `Node`, `Edge`, `KycStatus`, `KycDocument` and `RiskFactor`
 * (`packages/schemas/domain.py`) and `SuggestResponse` (`services/api/search.py`). Every field the route sends (`REQUIRED`) must be
 * there, of its type and within its model's values; a body missing one, or with one of another shape, is not a view (`undefined`),
 * said as "could not be read", never as an empty table or a trace of nobody (rule 2). So is a body that is not the one asked for (a
 * trace of another entity or at another threshold, a status of another entity, a suggestion of a type the page did not ask for), one
 * that names a party or a link twice, and one in which an owner, a circle's member, or a chain's link or either of its ends is not
 * among the parties and links the route sent: the page never looks a party up elsewhere, and never draws a placeholder for one.
 * **The field census.** `CENSUS` names, for each model, the fields the page draws, the fields it reads only to know the body is the
 * one it asked for (`checked`), and the fields it leaves out; Scenario OW's "Left out, by field name" and "Checked, not drawn"
 * sentences name the same, and the scenario test holds them to the models' own fields.
 *
 * The views keep every owner, chain, circle, factor, document and match the Conduit sent, in the order it sent them: nothing here
 * removes, cuts, sorts or counts, and no share is worked out here (decision 5; rule 3 stays with the Conduit and its adapters, which
 * send only what the reader may see). No id of a party, a link or a document is in any view: the entity's own id is in its address
 * alone (rule 7). Plain words, British English.
 */
import { describeChain, formatDay, nodeName, ownerNotes, percent } from "@ospreyflow/glass-shared";

export const OWNERSHIP_WORDS = {
  title: "Ownership",
  // `spec/02_GLASS_FRONTEND.md`'s words for the place: who ultimately owns or controls an entity, and due diligence; nothing written.
  findLede:
    "Who ultimately owns or controls an organisation or an account in this case, and the due diligence on a person or an organisation. Nothing shown here is written to the graph.",
  // The React place's field, button and words for no match.
  findLabel: "Organisation, account or person",
  findHint: "Type at least 2 characters of its name.",
  findButton: "Find",
  matches: "Matching entities",
  noMatch: "Nothing by that name in this case.",
  // REQ-040: the next step for a find that matches nothing: the case's own search, which looks at every kind of thing.
  noMatchNext: "Search the whole case",
  // REQ-044: what a person without the right to trace ownership was doing.
  rightDoing: "trace who owns or controls an entity",
  // The route says when more matched than it sent (`SuggestResponse.more`): the page never shows the list as complete (rule 2).
  more: "More entities match than are shown here. Type more of the name to find fewer.",
  queryShort: "Type at least 2 characters of a name",
  queryRefused: "That could not be looked for as it is. Try a shorter part of the name.",
  errorTitle: "There is a problem",
  errorPrefix: "Error:",
  // The React place's threshold field, its button and its sentence for a value out of bounds.
  thresholdLabel: "Beneficial owner at (%)",
  thresholdButton: "Trace again",
  thresholdProblem: "The threshold is a percentage above 0 and at most 100.",
  // The React place's trace, in its words.
  behind: (name: string): string => `Who stands behind ${name}`,
  beneficialAt: (threshold: string, owners: string): string => `Beneficial owners at ${threshold}: ${owners}`,
  controlsMark: ", controls",
  possiblyMore: ", possibly more",
  nobody: (threshold: string): string => `No natural person reaches the ${threshold} threshold or holds control, in what you can see.`,
  cycle: (names: string): string => `A circle of cross-holdings: ${names} — traced once, not round and round.`,
  caption: "Every owner and controller",
  columns: ["Party", "Type", "Cumulative share", "Notes", "Chains"],
  atLeast: "at least ",
  notesJoin: " · ",
  product: (share: string): string => ` = ${share}`,
  controlEnd: " — control",
  unknownEnd: " — share unknown",
  // Said where the React place draws an empty table: a table with no row is not one (the page's structure check).
  noOwners: "No one is shown owning or controlling it, in what you can see.",
  // The React client's words for a structure too large or too deep (`packages/glass-shared/src/ownership/api.ts`), the route's own after.
  tooComplex: (detail: string): string => `This structure is not traced: ${detail}.`,
  // The React place's due diligence, as a summary list (the brief's question 7 (a)).
  dueDiligence: (name: string): string => `Due diligence: ${name}`,
  status: "Status",
  verified: "Verified",
  unverified: "Unverified",
  risk: "Risk",
  riskSaid: (band: string, score: number): string => `${band} risk (${score})`,
  bands: { low: "Low", medium: "Medium", high: "High" },
  assessed: "Assessed on",
  factors: "Risk factors",
  noFactors: "None",
  factorSaid: (words: string, weight: number): string => `${words} (+${weight})`,
  documentsCaption: "Verifying documents",
  documentColumns: ["Document", "Kind", "Expires", "State"],
  noDocuments: "Verifying documents: none you can see",
  untitled: "No title",
  // The React place's word for a document with no kind, and its way of writing a kind (its underscores as spaces).
  noKind: "document",
  noExpiry: "Not stated",
  // A party with nothing to call it by: its type, never the shared `nodeName`'s fallback, which ends in part of its id (rule 7).
  unnamed: (type: string): string => `An unnamed ${type}`,
  findAnother: "Find another entity",
  toCase: "Back to the case",
  back: "Back to Home",
  unreadable: "This could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  // The case's page (`cases.njk`): the link to the place, offered to whoever holds `trace_ownership`, or why it is not.
  caseLink: "Ownership and due diligence in this case",
  caseRightsUnread: "Whether you can trace ownership in this case could not be read just now, so the link to it is not shown.",
} as const;

/** Each model the page reads: the fields it draws, the fields it only checks, and the fields it leaves out (Scenario OW names the same). */
export const CENSUS = {
  OwnershipView: { drawn: ["trace", "nodes", "edges"], checked: [], left: [] },
  OwnershipTrace: { drawn: ["owners", "cycles"], checked: ["target", "threshold"], left: [] },
  OwnerTrace: { drawn: ["node_id", "node_type", "cumulative_percent", "share_unknown", "controls", "paths", "beneficial_owner", "possible_beneficial_owner"], checked: [], left: [] },
  OwnershipPath: { drawn: ["link_ids", "kind", "share"], checked: [], left: [] },
  Node: { drawn: ["type", "properties"], checked: ["id"], left: ["provenance", "handling", "resolution", "audit", "datasets"] },
  Edge: { drawn: ["type", "source", "target", "properties"], checked: ["id"], left: ["interval", "occurrences", "weight", "basis", "provenance", "handling", "audit", "datasets"] },
  KycStatus: { drawn: ["name", "status", "documents", "risk_score", "risk_band", "factors", "assessed_on"], checked: ["node_id"], left: [] },
  KycDocument: { drawn: ["title", "document_kind", "expires_on", "state"], checked: [], left: ["node_id"] },
  RiskFactor: { drawn: ["weight", "words"], checked: [], left: ["factor"] },
  SuggestResponse: { drawn: ["nodes", "more"], checked: [], left: ["source", "limited", "limited_why"] },
} as const;

/** A field of a model that is never on the wire (`exclude=True`): the reader does not ask for it. Named as `Model.field`. */
export const NOT_SENT: readonly string[] = ["Edge.weight_components"];

type Model = keyof typeof CENSUS;

/** Every field each model sends: the strict reader asks for each one. */
export const REQUIRED = Object.fromEntries(
  Object.entries(CENSUS).map(([model, { drawn, checked, left }]) => [model, [...drawn, ...checked, ...left].filter((field) => !NOT_SENT.includes(`${model}.${field}`))]),
) as Record<Model, string[]>;

// The values each closed field may take: the models' own `Literal`s, which `tests/glass_trees/test_govuk_ownership_scenario.py` holds
// these lists to, so a value added to a model fails that test, not a reader's page.
export const PATH_KINDS = ["ownership", "unknown", "control"] as const;
export const KYC_STATUSES = ["verified", "unverified"] as const;
export const BANDS = ["low", "medium", "high"] as const;
export const DOCUMENT_STATES = ["valid", "expired", "fraudulent"] as const;
export const SOURCES = ["index", "graph"] as const;
export const LIMITED_WHY = ["no_index", "unreachable", "catching_up"] as const;
export const BASES = ["direct", "probabilistic"] as const;

/** The types the find asks for, and so the only types an entity's address may name: the React place's (`findEntities`). */
export const ENTITY_TYPES = ["Organisation", "Account", "Person"] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];
/** The right the place is offered for: the routes' own (`Right.TRACE_OWNERSHIP`). */
export const TRACE_OWNERSHIP = "trace_ownership";
/** The fewest characters a find takes: the route's (`SUGGEST_MIN_CHARS`), and the React place's, whose *Find* waits for two. */
export const MIN_QUERY = 2;
/** The threshold when none is given: the route's default, and the React place's. */
export const DEFAULT_THRESHOLD = 25;

/** The suggestion's body: exactly the React place's (`findEntities`), the query trimmed as it trims it. */
export const suggestBody = (query: string): Record<string, unknown> => ({
  query,
  limit: 10,
  mode: "contains",
  types: [...ENTITY_TYPES],
  ignore_case: true,
});

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isFilled = (value: unknown): value is string => isText(value) && value.length > 0;
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && (value as unknown[]).every(isText);
const isTextOrNull = (value: unknown): value is string | null => value === null || isText(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isInteger = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isNumberOrNull = (value: unknown): value is number | null => value === null || isNumber(value);
const isDay = (value: unknown): value is string => isText(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(value).getTime());
const isDayOrNull = (value: unknown): value is string | null => value === null || isDay(value);
const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T => values.some((v) => v === value);
const distinct = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;

// Each field is checked for its type, and `undefined` is no required field's type, so a missing field is refused by the same check as a
// wrong one. `test/govuk/ownership.test.ts` OW15 removes each field of `REQUIRED` in turn, and gives each a wrong shape.

/** Each element of a list read by `read`, in the order sent; `undefined` when the body is not such a list. */
function each<T>(body: unknown, read: (row: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: T[] = [];
  for (const row of body as unknown[]) {
    const one = read(row);
    if (one === undefined) return undefined;
    out.push(one);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ addresses

/** The find form of a case's Ownership page: one page with the case in its query (GR1a's form: a page's path is a plain path). */
export const ownershipHref = (caseId: string): string => `/cases/ownership?case=${encodeURIComponent(caseId)}`;
/** One entity's page: its id and its type in the address, so a reload knows which of the two reads it takes. */
export const entityHref = (caseId: string, nodeId: string, type: EntityType): string =>
  `${ownershipHref(caseId)}&node=${encodeURIComponent(nodeId)}&type=${encodeURIComponent(type)}`;

// ------------------------------------------------------------------------------------------------ what the person typed

/** Whether `GET /v1/me/rights` holds the place's right; `undefined` when the body is not the route's. */
export function mayTrace(body: unknown): boolean | undefined {
  if (!isObject(body)) return undefined;
  const rights = body["rights"];
  return isTexts(rights) ? rights.includes(TRACE_OWNERSHIP) : undefined;
}

/** The query as the find sends it (trimmed, as the React place trims it), or why it is not sent. Counted by code point, as Python counts. */
export function queryOf(raw: string): { query: string } | { problem: string } {
  const query = raw.trim();
  return Array.from(query).length < MIN_QUERY ? { problem: OWNERSHIP_WORDS.queryShort } : { query };
}

/** The threshold as a number above 0 and at most 100 (the React place's test, `Number(share)`), or why it is refused. */
export function thresholdOf(raw: string | undefined): { value: number } | { problem: string } {
  if (raw === undefined) return { value: DEFAULT_THRESHOLD };
  const value = Number(raw);
  return raw.trim() !== "" && value > 0 && value <= 100 ? { value } : { problem: OWNERSHIP_WORDS.thresholdProblem };
}

/** The case's own read, for its gate alone: the body is the case asked for. */
export const isTheCase = (caseId: string, body: unknown): boolean => isObject(body) && body["id"] === caseId;

// ------------------------------------------------------------------------------------------------ the models, read strictly

interface NodeRead {
  id: string;
  type: string;
  body: Json;
}

function nodeOf(body: unknown): NodeRead | undefined {
  if (!isObject(body)) return undefined;
  const { id, type, properties, provenance, handling, resolution, audit, datasets } = body;
  if (!isFilled(id) || !isFilled(type) || !isObject(properties) || !isObject(provenance) || !isObject(handling)) return undefined;
  if (!isObject(resolution) || !isObject(audit) || !isTexts(datasets)) return undefined;
  return { id, type, body };
}

interface EdgeRead {
  id: string;
  source: string;
  target: string;
  body: Json;
}

function edgeOf(body: unknown): EdgeRead | undefined {
  if (!isObject(body)) return undefined;
  const { id, type, source, target, properties, interval, occurrences, weight, basis, provenance, handling, audit, datasets } = body;
  if (!isFilled(id) || !isFilled(type) || !isFilled(source) || !isFilled(target) || !isObject(properties)) return undefined;
  if (!(interval === null || isObject(interval)) || !isCount(occurrences) || !isNumber(weight) || !(basis === null || isOneOf(BASES, basis))) return undefined;
  if (!isObject(provenance) || !isObject(handling) || !isObject(audit) || !isTexts(datasets)) return undefined;
  return { id, source, target, body };
}

interface PathRead {
  link_ids: string[];
  kind: (typeof PATH_KINDS)[number];
  share: number | null;
}

function pathOf(body: unknown): PathRead | undefined {
  if (!isObject(body)) return undefined;
  const { link_ids, kind, share } = body;
  if (!isTexts(link_ids) || link_ids.length === 0 || !isOneOf(PATH_KINDS, kind) || !isNumberOrNull(share)) return undefined;
  return { link_ids, kind, share };
}

interface OwnerRead {
  node_id: string;
  node_type: string;
  cumulative_percent: number;
  share_unknown: boolean;
  controls: boolean;
  paths: PathRead[];
  beneficial_owner: boolean;
  possible_beneficial_owner: boolean;
}

function ownerOf(body: unknown): OwnerRead | undefined {
  if (!isObject(body)) return undefined;
  const { node_id, node_type, cumulative_percent, share_unknown, controls, paths, beneficial_owner, possible_beneficial_owner } = body;
  if (!isFilled(node_id) || !isFilled(node_type) || !isNumber(cumulative_percent)) return undefined;
  if (typeof share_unknown !== "boolean" || typeof controls !== "boolean") return undefined;
  if (typeof beneficial_owner !== "boolean" || typeof possible_beneficial_owner !== "boolean") return undefined;
  const read = each(paths, pathOf);
  if (read === undefined) return undefined;
  return { node_id, node_type, cumulative_percent, share_unknown, controls, paths: read, beneficial_owner, possible_beneficial_owner };
}

// ------------------------------------------------------------------------------------------------ the views

/** What the page calls a party: the shared package's name for it, or its type when it has nothing to be called by (`nodeName`'s own
 * fallback is its type and the end of its id, which is never on the page). */
function partyName(node: NodeRead): string {
  const named = nodeName(node.body as unknown as Parameters<typeof nodeName>[0]);
  return named === `${node.type} ${node.id.slice(-6)}` ? OWNERSHIP_WORDS.unnamed(node.type) : named;
}

export interface Match {
  name: string;
  type: EntityType;
  href: string;
}

export interface FindView {
  matches: Match[];
  more: boolean;
}

/** `POST .../suggest`'s answer as the matches the page lists, every one in the order sent; `undefined` when it is not the route's, or
 * holds a node of a type the find did not ask for. */
export function findView(caseId: string, body: unknown): FindView | undefined {
  if (!isObject(body)) return undefined;
  const { nodes, more, source, limited, limited_why } = body;
  if (typeof more !== "boolean" || !isOneOf(SOURCES, source) || typeof limited !== "boolean") return undefined;
  if (!(limited_why === null || isOneOf(LIMITED_WHY, limited_why))) return undefined;
  const read = each(nodes, nodeOf);
  if (read === undefined || !distinct(read.map((n) => n.id))) return undefined;
  const matches: Match[] = [];
  for (const node of read) {
    if (!isOneOf(ENTITY_TYPES, node.type)) return undefined;
    matches.push({ name: partyName(node), type: node.type, href: entityHref(caseId, node.id, node.type) });
  }
  return { matches, more };
}

export interface OwnerRow {
  name: string;
  type: string;
  share: string;
  notes: string;
  chains: string[];
}

export interface TraceView {
  name: string;
  threshold: string;
  /** The beneficial owners' line, or the sentence for none. */
  line: string;
  cycles: string[];
  rows: OwnerRow[];
}

/** `GET .../ownership/{node_id}`'s answer as the trace the page draws; `undefined` when it is not the route's, is not the trace of
 * `nodeId` at `threshold`, or names a party or a link it did not send. */
export function traceView(nodeId: string, threshold: number, body: unknown): TraceView | undefined {
  if (!isObject(body)) return undefined;
  const { trace, nodes, edges } = body;
  if (!isObject(trace)) return undefined;
  const { target, threshold: sent, owners, cycles } = trace;
  if (target !== nodeId || sent !== threshold) return undefined;
  const parties = each(nodes, nodeOf);
  const links = each(edges, edgeOf);
  const read = each(owners, ownerOf);
  if (parties === undefined || links === undefined || read === undefined) return undefined;
  if (!Array.isArray(cycles) || !(cycles as unknown[]).every((c) => isTexts(c) && c.length > 0)) return undefined;
  if (!distinct(parties.map((n) => n.id)) || !distinct(links.map((e) => e.id))) return undefined;
  const byId = new Map(parties.map((n) => [n.id, n]));
  const edgesById = new Map(links.map((e) => [e.id, e]));
  const self = byId.get(nodeId);
  if (self === undefined) return undefined;
  // Every party the trace names, and every link a chain names with both its ends, is one the route sent: anything else is a body the
  // page cannot draw from, never a gap or a placeholder (rule 3: what the reader may not see is not in the structure at all).
  for (const owner of read) {
    if (!byId.has(owner.node_id)) return undefined;
    for (const path of owner.paths) {
      for (const id of path.link_ids) {
        const link = edgesById.get(id);
        if (link === undefined || !byId.has(link.source) || !byId.has(link.target)) return undefined;
      }
    }
  }
  if (!(cycles as string[][]).every((cycle) => cycle.every((id) => byId.has(id)))) return undefined;

  const names = new Map(parties.map((n) => [n.id, partyName(n)]));
  const chainEdges = new Map(links.map((e) => [e.id, e.body])) as unknown as Parameters<typeof describeChain>[1];
  const said = percent(threshold);
  const beneficial = read.filter((o) => o.beneficial_owner || o.possible_beneficial_owner);
  const line =
    beneficial.length === 0
      ? OWNERSHIP_WORDS.nobody(said)
      : OWNERSHIP_WORDS.beneficialAt(
          said,
          beneficial
            .map((o) => `${names.get(o.node_id) as string} (${percent(o.cumulative_percent)}${o.controls ? OWNERSHIP_WORDS.controlsMark : ""}${o.possible_beneficial_owner ? OWNERSHIP_WORDS.possiblyMore : ""})`)
            .join("; "),
        );
  return {
    name: names.get(nodeId) as string,
    threshold: said,
    line,
    cycles: (cycles as string[][]).map((cycle) => OWNERSHIP_WORDS.cycle(cycle.map((id) => names.get(id) as string).join(", "))),
    rows: read.map((owner) => ({
      name: names.get(owner.node_id) as string,
      type: owner.node_type,
      share: `${owner.share_unknown ? OWNERSHIP_WORDS.atLeast : ""}${percent(owner.cumulative_percent)}`,
      notes: ownerNotes(owner as Parameters<typeof ownerNotes>[0]).join(OWNERSHIP_WORDS.notesJoin),
      chains: owner.paths.map(
        (path) =>
          describeChain(path.link_ids, chainEdges, names) +
          (path.kind === "ownership" && path.share !== null ? OWNERSHIP_WORDS.product(percent(path.share)) : path.kind === "control" ? OWNERSHIP_WORDS.controlEnd : OWNERSHIP_WORDS.unknownEnd),
      ),
    })),
  };
}

export interface DocumentRow {
  title: string;
  kind: string;
  expires: string;
  state: string;
}

export interface KycView {
  name: string;
  status: string;
  risk: string;
  assessed: string;
  factors: string[];
  documents: DocumentRow[];
}

function documentOf(body: unknown): DocumentRow | undefined {
  if (!isObject(body)) return undefined;
  const { node_id, title, document_kind, expires_on, state } = body;
  if (!isFilled(node_id) || !isTextOrNull(title) || !isTextOrNull(document_kind) || !isDayOrNull(expires_on) || !isOneOf(DOCUMENT_STATES, state)) return undefined;
  return {
    title: title === null || title.trim() === "" ? OWNERSHIP_WORDS.untitled : title,
    kind: (document_kind ?? OWNERSHIP_WORDS.noKind).replace(/_/g, " "),
    expires: expires_on === null ? OWNERSHIP_WORDS.noExpiry : formatDay(expires_on),
    state,
  };
}

function factorOf(body: unknown): string | undefined {
  if (!isObject(body)) return undefined;
  const { factor, weight, words } = body;
  if (!isFilled(factor) || !isInteger(weight) || !isFilled(words)) return undefined;
  return OWNERSHIP_WORDS.factorSaid(words, weight);
}

/** `GET .../kyc/{node_id}`'s answer as the due diligence the page draws; `undefined` when it is not the route's or not `nodeId`'s. */
export function kycView(nodeId: string, type: EntityType, body: unknown): KycView | undefined {
  if (!isObject(body)) return undefined;
  const { node_id, name, status, documents, risk_score, risk_band, factors, assessed_on } = body;
  if (node_id !== nodeId || !isFilled(name) || !isOneOf(KYC_STATUSES, status) || !isInteger(risk_score) || !isOneOf(BANDS, risk_band) || !isDay(assessed_on)) return undefined;
  const docs = each(documents, documentOf);
  const said = each(factors, factorOf);
  if (docs === undefined || said === undefined) return undefined;
  return {
    // The route names a party with nothing to call it by by its id (`party_name`): the page says its type instead (rule 7).
    name: name === nodeId ? OWNERSHIP_WORDS.unnamed(type) : name,
    status: status === "verified" ? OWNERSHIP_WORDS.verified : OWNERSHIP_WORDS.unverified,
    risk: OWNERSHIP_WORDS.riskSaid(OWNERSHIP_WORDS.bands[risk_band], risk_score),
    assessed: formatDay(assessed_on),
    factors: said,
    documents: docs,
  };
}

/** The route's 409 for a structure too large or too deep, in its own words; `undefined` for any other body. */
export function tooComplexOf(body: unknown): string | undefined {
  if (!isObject(body) || body["error"] !== "ownership_too_complex" || !isFilled(body["detail"])) return undefined;
  return OWNERSHIP_WORDS.tooComplex(body["detail"]);
}
