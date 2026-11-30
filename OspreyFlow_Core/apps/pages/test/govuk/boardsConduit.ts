/**
 * A fixture Conduit for the boards page (slice GG4a): a real HTTP server on a free port that RECORDS every call and REFUSES what the real
 * routes refuse (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic throughout (rule 9).
 *
 * What it refuses, in the real routes' order (`services/api/app.py`, `services/api/boards.py`):
 *  - the router first, for anyone, on the path as the Conduit's server gives it to the router: decoded first, so a `%2F` in a segment is
 *    a slash and the path another route (uvicorn decodes the path before Starlette matches it). A path it has not is 404 `{"detail": "Not Found"}`, a method the path does not serve is 405
 *    `{"detail": "Method Not Allowed"}`. The methods are the real routes': `.../boards` GET and POST (a new board), `.../boards/{id}` GET
 *    and DELETE, `.../boards/{id}/share` POST, and `/v1/me/rights` GET (any signed-in person: the rights they hold, sorted). Every other
 *    path under a case or a board (`/views`, `/brief`, `/drawn-watches`, `/boards/{id}/items`, `/layout`, `/pictures`, `/matches` and the
 *    rest the real Conduit serves) is NOT modelled: 500, recorded, never a 404 the real router would not give;
 *  - then who the bearer is: none is 401 `{"detail": "Not authenticated"}`; one it does not know is 401 with the resolver's own reason;
 *  - then the route-level rights (`_READS_BOARDS`, `_DRAWS`, run before the case's gate): reading needs `investigate`; a new board and a
 *    removal need `draw_on_boards` and `investigate`; without one, 403 `{"detail": {"error": "right_required", "right": <right>}}`;
 *  - then the case's gate (`InvestigationViewerDep`): a case that does not exist, one of another unit and one the reader holds no level
 *    on are the same 404 `{"error": "investigation_not_found"}`; a write's gate is Editor (`InvestigationEditorDep`), and a Viewer
 *    (`viewerCases`) is 403 with the gate's own sentence;
 *  - then a new board's body, as FastAPI refuses it after the dependencies (`BoardInput`, `extra="forbid"`): a body that is not JSON, a
 *    field the model has not (`_csrf` among them), a name that is missing, not text, empty or over 200 characters (code points), a start
 *    that is none, or one that disagrees with its fields: 422, FastAPI's shape, `loc` naming the field (FastAPI refuses bytes that are not JSON before it asks any dependency; the
 *    page sends only JSON, so that order is not modelled);
 *  - then the board (`Boards.board`): someone else's private board, another case's, and none at all are the same 404
 *    `{"error": "board_not_found"}`; then, for a share and a removal, its creator (`Boards.own_board`): anyone else is 403
 *    `not_the_boards_creator`;
 *  - past the working-set cap (`cap` on the nodes, `capEdges` on the links, when given), the open is the typed 409 `limit_exceeded`
 *    (`LimitExceeded`), never a part of the board;
 *  - drawing (slice GG4d), each behind the same rights and the case's Editor gate, then FastAPI's body check (`DrawnItemInput`,
 *    `DrawnLinkInput`, `DrawnItemEdit`: `extra="forbid"`, the label 1 to 200, the note required and up to 2,000, a grade's parts, and a
 *    built-in scheme's grade held to that scheme's own, a `value_error` at `body.grading`): for
 *    `POST .../boards/{id}/items` and `.../links`, the board (404) before its creator (403), then the grade's scheme (422
 *    `grading_scheme`), then the route's own checks in its order (`Boards.declare`: the type, the properties, the marking; `Boards.link`:
 *    the type, the same item, the ends on the board, their kinds, the marking, a link already drawn); for `PATCH .../board-items/{item}`
 *    the grade, then the item (404 `item_not_found`, one the reader may not see alike) before its author (403 `not_your_item`), then a
 *    promoted item (409), a merged drawing (409 `drawing_merged`), the marking (422 `not_a_marking`, 409 `marking_never_lowered`, then
 *    the ceiling and the clearance), then the note (422 `no_source`); for `POST .../board-items/{item}/withdraw` the item, its author,
 *    the promotion and the merge alike (`_own_item`), then the item, every drawn link touching it and every picture of it withdrawn,
 *    those the reader may see named (a picture in `pictures`, apart from `links`) and none other. The marking's check is `check_marking`'s: a marking of
 *    the scheme (422), the deployment's highest (422 `above_the_deployments_highest_marking`), the case's ceiling (409), the reader's
 *    clearance (409). `GET /v1/ontology` answers any signed-in person the fixture's model;
 *  - a write that passes all of these is carried out in the fixture's own world and recorded as one audit row, as the route writes one
 *    (`_audit_board`): a blank board (201, `Board`), a share (200, `Board`), a removal (204, no body; the drawn items stay in `items`).
 *    A board made from a view or a selection is NOT modelled: 500, recorded.
 * What it sends, as the routes do: the list is the case's boards the reader may see (their own, and the shared), in the fixture's own
 * order (`boards` as given: the real store sends oldest first, and a page that sorted would show), each wired as `Boards.wire` wires it:
 * `drawn` the count of the live drawn nodes the reader may see, `start` "selection" when a reference the reader may see is on it and
 * "blank" otherwise. One board is `BoardOpened` with every field: its live drawn items and references **the reader may see by their
 * marking** (the adapter's filter, modelled by the reader's clearance), the links among them the reader may see, `drawn`, `items`, the
 * layout of what is shown, and `missing`, **told to the board's creator alone and counting only references since withdrawn, never what
 * the reader may not see** (`boards.py`, rule 3). A drawn element's `board_id` is given empty to anyone but its author
 * (`packages/ontology/handling.py`, `_board_as_known`). A test can make each route fail (`list_answer`, `board_answer`,
 * `rights_answer`, `write_answer`, `*_no_answer`).
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/** The markings of the fixture's scheme, lowest first: a reader sees what is at or below their clearance. */
export const MARKINGS = ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"] as const;
export type Marking = (typeof MARKINGS)[number];

export interface Reader {
  token: string;
  /** The reader's principal id: a board's `created_by` and a drawn item's `asserted_by`. */
  id: string;
  unit: string;
  rights: string[];
  /** The cases the reader holds a level on, by id (Editor or above, unless named in `viewerCases`). */
  cases: string[];
  /** Of `cases`, those the reader holds only the Viewer level on: reading, never a write. */
  viewerCases?: string[];
  clearance: Marking;
}

export interface Case {
  id: string;
  owning_unit: string;
}

export interface Assertion {
  label: string;
  grading: { scheme: string; source: string; intelligence: string; handling: string };
  source_note: string | null;
  source_document: string | null;
  asserted_by: string;
  item_id: string;
  board_id: string;
}

export interface Item {
  id: string;
  type: string;
  properties: Record<string, unknown>;
  marking: Marking;
  /** Set on a drawn item; absent on a loaded one. */
  drawn?: Assertion;
  /** A drawn item withdrawn by its author: never sent again (kept in the audit). Only a drawn item is withdrawn: `boardsConduit` refuses
   * to start with a loaded item marked so, since the real route has no such state. */
  withdrawn?: boolean;
  /** A drawn item promoted into a dataset: changed only by reverting its promotion (409 `promoted`). */
  promoted?: boolean;
  /** A drawn item whose drawing has been merged into a dataset: kept read-only for its audit (409 `drawing_merged`). */
  merged?: boolean;
}

export interface Link {
  id: string;
  type: string;
  source: string;
  target: string;
  marking: Marking;
  drawn?: Assertion;
  withdrawn?: boolean;
  /** A drawn picture's `DEPICTS` link, from a document to a drawn node: withdrawn with the node, and named in `pictures`, never `links`. */
  picture?: boolean;
}

export interface Board {
  id: string;
  case_id: string;
  name: string;
  created_by: string;
  created_at: string;
  shared: boolean;
  /** Its references: loaded items, or drawn items of another board, placed on it when it was made. */
  references: string[];
  /** The drawn items drawn on it, by element id. */
  drawn: string[];
  /** Its own layout, by element id: where an item drawn by form was placed (slice GG4d). Others are placed in a row. */
  layout?: Record<string, { x: number; y: number }>;
  /** Set where the test says every place the board stores (slice GG4e1; a fraction of the board's width and height): an item shown with
   * no place in `layout` is then sent none, as the route sends none for a reference of a board made from a selection, which stores none. */
  storedOnly?: boolean;
}

export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** What was sent, as sent. */
  body: string;
}

/** One audit row of a write the fixture carried out, as the route records one. */
export interface Audit {
  action: "make_board" | "share_board" | "delete_board" | "draw_item" | "draw_link" | "edit_drawn_item" | "withdraw_drawn_item";
  board_id?: string;
  start?: string;
  item_id?: string;
  type?: string;
  classification?: string;
  changed?: string[];
  nodes?: string[];
  links?: string[];
}

export interface Canned {
  status: number;
  body: unknown;
}

export interface BoardsConduitOptions {
  /** GG4e2: the layout route's answer in place of its own (after the gates and the body), and each body it was sent, as text. */
  layout_answer?: Canned;
  layout_calls?: string[];
  readers: Reader[];
  cases: Case[];
  boards: Board[];
  items: Item[];
  links: Link[];
  /** The working-set cap on the nodes of an open, when the test wants it reached. */
  cap?: number;
  /** The working-set cap on the links of an open. */
  capEdges?: number;
  list_answer?: Canned;
  board_answer?: Canned;
  rights_answer?: Canned;
  /** What a write that would be carried out answers instead (nothing is carried out and nothing audited). */
  write_answer?: Canned;
  /** `GET /v1/ontology`'s answer in place of the fixture's model. */
  ontology_answer?: Canned;
  ontology_no_answer?: boolean;
  /** The deployment's grading scheme and its grades (`grading_scheme`, `grading_grades`): the built-in 5x5x5 when not given. */
  grading?: { scheme: string; source: string[]; intelligence: string[]; handling: string[] };
  /** The deployment's highest marking (ADR-148 decision 10): a drawing marked above it is refused before the case's ceiling. */
  deploymentTop?: Marking;
  /** The case's ceiling (the strictest highest marking of its datasets): SECRET when not given. */
  caseCeiling?: Marking;
  list_no_answer?: boolean;
  board_no_answer?: boolean;
  rights_no_answer?: boolean;
  write_no_answer?: boolean;
}

export interface BoardsConduit {
  url: string;
  calls: Call[];
  audits: Audit[];
  stop(): Promise<void>;
}

export const NOT_FOUND_CASE = { error: "investigation_not_found" };
export const NOT_FOUND_BOARD = { error: "board_not_found" };
/** The resolver's reason for a bearer it does not know: one of its own sentences (`packages/principal_auth`), standing for all. */
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";
export const rightRefusal = (right: string): unknown => ({ detail: { error: "right_required", right } });
/** The case's gate refusing a level too low (`InsufficientAccessError`'s own sentence, as the detail). */
export const LEVEL_REFUSAL = { detail: "editor access is needed on this case; this account has viewer" };
export const NOT_CREATOR = {
  error: "not_the_boards_creator",
  detail: "Only the person who made this board draws on it. Make a board of your own from this one's view to draw.",
};

/** What FastAPI sends for a new board's body `BoardInput` refuses, or `undefined` when it takes it. */
export function boardInputRefusal(contentType: string | undefined, sent: string): { status: 422; body: unknown } | undefined {
  const refuse = (type: string, loc: string[], msg: string) => ({ status: 422 as const, body: { detail: [{ type, loc: ["body", ...loc], msg }] } });
  let body: unknown;
  try {
    body = JSON.parse(sent);
  } catch {
    return refuse("json_invalid", [], "JSON decode error");
  }
  if (!/^application\/json\b/i.test(contentType ?? "") || typeof body !== "object" || body === null || Array.isArray(body)) {
    return refuse("model_attributes_type", [], "Input should be a valid dictionary or object to extract fields from");
  }
  const given = body as Record<string, unknown>;
  const extra = Object.keys(given).find((key) => !["name", "start", "view_id", "node_ids"].includes(key));
  if (extra !== undefined) return refuse("extra_forbidden", [extra], "Extra inputs are not permitted");
  const name = given["name"];
  if (name === undefined) return refuse("missing", ["name"], "Field required");
  if (typeof name !== "string") return refuse("string_type", ["name"], "Input should be a valid string");
  // Pydantic counts characters (code points), not UTF-16 units.
  if ([...name].length < 1) return refuse("string_too_short", ["name"], "String should have at least 1 character");
  if ([...name].length > 200) return refuse("string_too_long", ["name"], "String should have at most 200 characters");
  const start = given["start"] ?? "blank";
  if (start !== "blank" && start !== "view" && start !== "selection") return refuse("literal_error", ["start"], "Input should be 'blank', 'view' or 'selection'");
  const view = given["view_id"] ?? null;
  const nodes = given["node_ids"] ?? null;
  if (start === "blank" && (view !== null || nodes !== null)) return refuse("value_error", [], "Value error, a blank board starts from nothing");
  if (start === "view" && view === null) return refuse("value_error", [], "Value error, a board from a view names the view");
  if (start === "selection" && nodes === null) return refuse("value_error", [], "Value error, a board from a selection names what is selected");
  return undefined;
}

const AT = "2026-11-02T08:00:00Z";
export const GRADES_5X5X5 = { scheme: "5x5x5", source: ["A", "B", "C", "D", "E"], intelligence: ["1", "2", "3", "4", "5"], handling: ["1", "2", "3", "4", "5"] };
/** The built-in schemes' parts (`schemas.domain.GRADING_PARTS`): `Grading` itself holds a grade of one of these to them. */
const BUILT_IN_GRADES = new Map(
  [GRADES_5X5X5, { scheme: "3x5x2", source: ["A", "B", "C"], intelligence: ["1", "2", "3", "4", "5"], handling: ["P", "C"] }].map((g) => [g.scheme, g]),
);

/** The fixture's model (`GET /v1/ontology`, `OntologySchema`): its node types' properties, and which kinds each link type joins. */
export const ONTOLOGY = {
  version: 1,
  entity_types: [
    { name: "Person", pole_class: "person", channel: "person", shape: "circle", identifiers: [], properties: [{ name: "family_name", type: "string", required: true }, { name: "given_names", type: "string", required: false }] },
    { name: "Vessel", pole_class: "object", channel: "object", shape: "square", identifiers: [], properties: [{ name: "name", type: "string", required: true }, { name: "flag", type: "enum", required: false, values: ["GB", "IE"] }] },
    { name: "Organisation", pole_class: "person", channel: "organisation", shape: "hexagon", identifiers: [], properties: [] },
  ],
  edge_types: [
    { name: "KNOWS", from: ["Person"], to: ["Person"], directed: false },
    { name: "OWNS", from: ["Person", "Organisation"], to: ["Vessel", "Organisation"], directed: true },
  ],
};

export interface Refusal {
  status: number;
  body: unknown;
}
const fastApi = (type: string, loc: string[], msg: string): Refusal => ({ status: 422, body: { detail: [{ type, loc: ["body", ...loc], msg }] } });
export const drawingRefused = (code: string, detail: string, status = 409): Refusal => ({ status, body: { error: code, detail } });

/** A text field as Pydantic checks it: missing, not text, too short, too long (counted in code points). */
function textRefusal(given: Record<string, unknown>, field: string, min: number, max: number | undefined, optional: boolean): Refusal | undefined {
  const value = given[field];
  if (value === undefined || value === null) return optional ? undefined : fastApi("missing", [field], "Field required");
  if (typeof value !== "string") return fastApi("string_type", [field], "Input should be a valid string");
  if ([...value].length < min) return fastApi("string_too_short", [field], "String should have at least " + String(min) + " character");
  if (max !== undefined && [...value].length > max) return fastApi("string_too_long", [field], "String should have at most " + String(max) + " characters");
  return undefined;
}

/** A grade as `Grading` checks it (`extra="forbid"`, each part 1 to 16 characters, the scheme 5x5x5 when not given; then, for a built-in
 * scheme, each part one of its own: `Grading._in_its_scheme`, a model validator). A scheme file's grade is checked only by the route. */
function gradingRefusal(value: unknown, optional: boolean): Refusal | undefined {
  if (value === undefined || value === null) return optional ? undefined : fastApi("missing", ["grading"], "Field required");
  if (typeof value !== "object" || Array.isArray(value)) return fastApi("model_attributes_type", ["grading"], "Input should be a valid dictionary or object to extract fields from");
  const grade = value as Record<string, unknown>;
  const extra = Object.keys(grade).find((key) => !["scheme", "source", "intelligence", "handling"].includes(key));
  if (extra !== undefined) return fastApi("extra_forbidden", ["grading", extra], "Extra inputs are not permitted");
  for (const part of ["source", "intelligence", "handling"]) {
    const value = grade[part];
    if (typeof value !== "string" || [...value].length < 1 || [...value].length > 16) return fastApi("string_type", ["grading", part], "Input should be a valid string of 1 to 16 characters");
  }
  if (grade["scheme"] !== undefined && (typeof grade["scheme"] !== "string" || !/^[0-9a-z][0-9a-z-]{0,39}$/.test(grade["scheme"]))) return fastApi("string_pattern_mismatch", ["grading", "scheme"], "String should match pattern");
  const scheme = (grade["scheme"] as string | undefined) ?? "5x5x5";
  const builtIn = BUILT_IN_GRADES.get(scheme);
  if (builtIn === undefined) return undefined;
  for (const part of ["source", "intelligence", "handling"] as const) {
    const given = grade[part] as string;
    if (!builtIn[part].includes(given)) return fastApi("value_error", ["grading"], `Value error, ${part} '${given}' is not a grade of ${scheme}`);
  }
  return undefined;
}

/** A drawing's body as FastAPI refuses it, after the dependencies: `DrawnItemInput` (`item`), `DrawnLinkInput` (`link`) or `DrawnItemEdit`
 * (`edit`); `undefined` when the model takes it. */
export function drawingBodyRefusal(kind: "item" | "link" | "edit", contentType: string | undefined, sent: string): Refusal | undefined {
  let body: unknown;
  try {
    body = JSON.parse(sent);
  } catch {
    return fastApi("json_invalid", [], "JSON decode error");
  }
  if (!/^application\/json\b/i.test(contentType ?? "") || typeof body !== "object" || body === null || Array.isArray(body)) {
    return fastApi("model_attributes_type", [], "Input should be a valid dictionary or object to extract fields from");
  }
  const given = body as Record<string, unknown>;
  const asserted = ["label", "marking", "grading", "source_note", "source_document"];
  const fields = kind === "item" ? [...asserted, "type", "properties", "icon", "x", "y"] : kind === "link" ? [...asserted, "type", "source", "target"] : [...asserted, "properties", "icon"];
  const extra = Object.keys(given).find((key) => !fields.includes(key));
  if (extra !== undefined) return fastApi("extra_forbidden", [extra], "Extra inputs are not permitted");
  const edit = kind === "edit";
  const refused =
    textRefusal(given, "label", 1, 200, edit) ??
    textRefusal(given, "marking", edit ? 0 : 1, undefined, edit) ??
    gradingRefusal(given["grading"], edit) ??
    textRefusal(given, "source_note", 0, 2000, true) ??
    textRefusal(given, "source_document", 0, undefined, true) ??
    (kind !== "edit" ? textRefusal(given, "type", 1, undefined, false) : undefined) ??
    (kind === "link" ? (textRefusal(given, "source", 0, undefined, false) ?? textRefusal(given, "target", 0, undefined, false)) : undefined);
  if (refused) return refused;
  if (given["properties"] !== undefined && given["properties"] !== null && (typeof given["properties"] !== "object" || Array.isArray(given["properties"]))) {
    return fastApi("dict_type", ["properties"], "Input should be a valid dictionary");
  }
  for (const axis of kind === "item" ? ["x", "y"] : []) if (given[axis] !== undefined && typeof given[axis] !== "number") return fastApi("float_type", [axis], "Input should be a valid number");
  // `_Asserted._has_a_source_note` (ADR-143 Amendment 8 item 7): a model validator, after the fields.
  if (!edit) {
    const note = given["source_note"];
    if (typeof note !== "string" || note.trim() === "") return fastApi("value_error", [], "Value error, give a source note; a document of the case may be added to it");
  }
  return undefined;
}

const clears = (reader: Reader, marking: Marking): boolean => MARKINGS.indexOf(marking) <= MARKINGS.indexOf(reader.clearance);

const handlingOf = (marking: Marking, unit: string): Record<string, unknown> => ({
  classification: marking,
  handling_code: "H1",
  action_code: null,
  sanitisation_code: null,
  originator: unit,
  owning_unit: unit,
  review_date: null,
  legal_basis: null,
});

/** A provenance as the store sends it: a drawn one with its assertion (`Boards._provenance`), a loaded one with its source. */
function provenanceOf(drawn: Assertion | undefined, caseId: string, reader: string): Record<string, unknown> {
  const base = {
    state: "asserted",
    sources: [{ document_id: drawn ? (drawn.source_document ?? `drawn:${drawn.item_id}`) : "doc-ledger", locator: drawn ? "a drawing board of the case" : "row 4", excerpt_hash: "" }],
    sources_withheld: false,
    extracted_by: null,
    extraction_confidence: null,
    first_seen: AT,
    last_confirmed: null,
    confirmed_by: null,
  };
  if (!drawn) return base;
  return {
    ...base,
    drawn: {
      provenance_class: "analyst_drawn",
      item_id: drawn.item_id,
      asserted_by: drawn.asserted_by,
      board_id: drawn.asserted_by === reader ? drawn.board_id : "",
      case_id: caseId,
      label: drawn.label,
      grading: drawn.grading,
      original_grading: null,
      source_note: drawn.source_note,
      source_document: drawn.source_document,
      icon: null,
    },
  };
}

/** What the Conduit sends for a node (`Node`). */
export const nodeOf = (item: Item, caseId: string, unit: string, reader: string): Record<string, unknown> => ({
  id: item.id,
  type: item.type,
  properties: item.properties,
  provenance: provenanceOf(item.drawn, caseId, reader),
  handling: handlingOf(item.marking, unit),
  resolution: { cluster_id: null, cluster_score: null, resolution_run: null, manually_linked: [], manually_split: [] },
  audit: { created_at: AT, created_by: item.drawn?.asserted_by ?? "loader", revision: 1, superseded_by: null, load_id: null, recipe_id: null, recipe_version: null, reverted: false, withdrawn_by_load: null },
  datasets: [item.drawn ? "layer-of-the-case" : "ds-ledger"],
});

/** What the Conduit sends for an edge (`Edge`, without its excluded field). */
export const edgeOf = (link: Link, caseId: string, unit: string, reader: string): Record<string, unknown> => ({
  id: link.id,
  type: link.type,
  source: link.source,
  target: link.target,
  properties: {},
  interval: null,
  occurrences: 1,
  weight: 0,
  basis: null,
  provenance: provenanceOf(link.drawn, caseId, reader),
  handling: handlingOf(link.marking, unit),
  audit: { created_at: AT, created_by: link.drawn?.asserted_by ?? "loader", revision: 1, superseded_by: null, load_id: null, recipe_id: null, recipe_version: null, reverted: false, withdrawn_by_load: null },
  datasets: [link.drawn ? "layer-of-the-case" : "ds-ledger"],
});

/** The board as listed (`Board`), as `Boards.wire` wires it for this reader. */
export function boardOf(board: Board, reader: Reader, options: BoardsConduitOptions): Record<string, unknown> {
  const seen = (id: string): boolean => {
    const item = options.items.find((i) => i.id === id);
    return item !== undefined && item.withdrawn !== true && clears(reader, item.marking);
  };
  const liveDrawn = board.drawn.filter((id) => options.items.find((i) => i.id === id)?.withdrawn !== true);
  return {
    id: board.id,
    case_id: board.case_id,
    name: board.name,
    created_by: board.created_by,
    created_at: board.created_at,
    shared: board.shared,
    drawn: liveDrawn.filter(seen).length,
    start: board.references.some(seen) ? "selection" : "blank",
  };
}

/** One board opened (`BoardOpened`), as `Boards.open` and the route answer it to this reader. */
export function openedOf(board: Board, reader: Reader, options: BoardsConduitOptions, unit: string): Record<string, unknown> {
  const wanted = [...new Set([...board.references, ...board.drawn])];
  const nodes = wanted
    .map((id) => options.items.find((i) => i.id === id))
    .filter((i): i is Item => i !== undefined && i.withdrawn !== true && clears(reader, i.marking));
  const shown = new Set(nodes.map((n) => n.id));
  const edges = shown.size > 1 ? options.links.filter((l) => l.withdrawn !== true && clears(reader, l.marking) && shown.has(l.source) && shown.has(l.target)) : [];
  // Only what was lost, never what the reader was never allowed to see: the board's own references whose drawn item has since been
  // withdrawn, told to the board's creator, who placed each of them seeing it.
  const missing = board.created_by === reader.id ? board.references.filter((id) => { const item = options.items.find((i) => i.id === id); return item?.drawn !== undefined && item.withdrawn === true; }).length : 0;
  const drawn = [...nodes.filter((n) => n.drawn).map((n) => n.id), ...edges.filter((e) => e.drawn).map((e) => e.id)];
  const items = Object.fromEntries([...nodes, ...edges].filter((e) => e.drawn).map((e) => [e.id, (e.drawn as Assertion).item_id]));
  // `markings_up_to`: within the case's ceiling and the reader's clearance both. `ceiling_told`: the highest of those, so no reader is
  // told a ceiling above their own clearance (GG4j); a write is still checked against the case's real one.
  const within = MARKINGS.filter((m) => clears(reader, m) && MARKINGS.indexOf(m) <= MARKINGS.indexOf(options.caseCeiling ?? "SECRET"));
  return {
    board: boardOf(board, reader, options),
    nodes: nodes.map((n) => nodeOf(n, board.case_id, unit, reader.id)),
    edges: edges.map((e) => edgeOf(e, board.case_id, unit, reader.id)),
    drawn,
    items,
    // The route's own filter (`boards.py`, `if k in set(shown)`): a stored place of an item the reader is not shown is never sent.
    layout: Object.fromEntries(
      nodes.flatMap((n, i) => {
        const at = board.layout?.[n.id] ?? (board.storedOnly === true ? undefined : { x: 0.1 * (i + 1), y: 0.5 });
        return at === undefined ? [] : [[n.id, at] as const];
      }),
    ),
    missing,
    node_types: ["Person", "Vessel", "Organisation"],
    link_types: ["KNOWS", "OWNS"],
    markings: within,
    ceiling: within.at(-1) ?? null,
    grading_scheme: (options.grading ?? GRADES_5X5X5).scheme,
    grading_grades: options.grading ?? GRADES_5X5X5,
    may_draw: board.created_by === reader.id && reader.rights.includes("draw_on_boards"),
    may_promote: false,
  };
}

export async function boardsConduit(options: BoardsConduitOptions): Promise<BoardsConduit> {
  const loadedWithdrawn = options.items.find((i) => i.withdrawn === true && i.drawn === undefined);
  if (loadedWithdrawn) throw new Error(`the fixture's ${loadedWithdrawn.id} is a loaded item marked withdrawn, which the real route cannot hold`);
  // The fixture's own copy, which a write changes: the test's constants stay as they were.
  options.boards = options.boards.map((b) => ({ ...b }));
  // Its own items and links too, which drawing changes (slice GG4d).
  options.items = options.items.map((i) => ({ ...i }));
  options.links = options.links.map((l) => ({ ...l }));
  const calls: Call[] = [];
  const audits: Audit[] = [];
  let made = 0;
  let drawnCount = 0;
  /** A drawing route's answer, in the real route's order (slice GG4d): a refusal, or what carrying it out writes and answers. */
  const drawingAnswer = (reader: Reader, match: RegExpExecArray, contentType: string | undefined, sent: string): Refusal | { carry: () => Refusal } => {
    const caseId = match[1] ?? "";
    const boardId = match[2];
    const onBoard = match[3] as "items" | "links" | undefined;
    const itemId = match[4];
    const withdrawing = match[5] !== undefined;
    // `_DRAWS`: `draw_on_boards`, then `investigate`.
    for (const right of ["draw_on_boards", "investigate"]) if (!reader.rights.includes(right)) return { status: 403, body: rightRefusal(right) };
    const found = options.cases.find((c) => c.id === caseId);
    if (!found || found.owning_unit !== reader.unit || !reader.cases.includes(found.id)) return { status: 404, body: NOT_FOUND_CASE };
    if (reader.viewerCases?.includes(found.id) === true) return { status: 403, body: LEVEL_REFUSAL };
    // The body, after the dependencies (a withdrawal has none).
    const kind = onBoard === "items" ? "item" : onBoard === "links" ? "link" : withdrawing ? undefined : "edit";
    if (kind !== undefined) {
      const refused = drawingBodyRefusal(kind, contentType, sent);
      if (refused) return refused;
    }
    const given = (kind === undefined ? {} : JSON.parse(sent)) as Record<string, unknown>;
    const grades = options.grading ?? GRADES_5X5X5;
    // `_graded_in_the_deployments_scheme`: before any check of the route's own.
    const gradeChecked = (): Refusal | undefined => {
      const grade = given["grading"] as Record<string, string> | undefined | null;
      if (grade === undefined || grade === null) return undefined;
      const scheme = grade["scheme"] ?? "5x5x5";
      const fits = scheme === grades.scheme && grades.source.includes(grade["source"] ?? "") && grades.intelligence.includes(grade["intelligence"] ?? "") && grades.handling.includes(grade["handling"] ?? "");
      return fits ? undefined : drawingRefused("grading_scheme", `this deployment grades in ${grades.scheme}: that grade is not one of it`, 422);
    };
    // `check_marking`: of the scheme, the deployment's highest, the case's ceiling, the reader's clearance.
    const markingChecked = (marking: string): Refusal | undefined => {
      if (!(MARKINGS as readonly string[]).includes(marking)) return drawingRefused("not_a_marking", `${marking} is not a marking of this deployment`, 422);
      const rank = MARKINGS.indexOf(marking as Marking);
      if (options.deploymentTop !== undefined && rank > MARKINGS.indexOf(options.deploymentTop)) {
        return { status: 422, body: { error: "above_the_deployments_highest_marking", detail: `above this deployment's highest marking, ${options.deploymentTop}.`, problems: [`above this deployment's highest marking, ${options.deploymentTop}.`] } };
      }
      if (rank > MARKINGS.indexOf(options.caseCeiling ?? "SECRET")) return drawingRefused("above_the_ceiling", `${marking} is above this case's ceiling`);
      if (!clears(reader, marking as Marking)) return drawingRefused("above_your_clearance", `${marking} is above your own clearance, ${reader.clearance}`);
      return undefined;
    };
    const assertion = (id: string, board: string): Assertion => ({
      label: given["label"] as string,
      grading: { scheme: grades.scheme, ...(given["grading"] as Record<string, string>) } as Assertion["grading"],
      source_note: given["source_note"] as string,
      source_document: (given["source_document"] as string | null | undefined) ?? null,
      asserted_by: reader.id,
      item_id: id,
      board_id: board,
    });

    if (onBoard !== undefined) {
      // `own_board`: the board (someone else's private one, another case's, none alike), then its creator.
      const board = options.boards.find((b) => b.id === boardId);
      if (!board || board.case_id !== found.id || !(board.shared || board.created_by === reader.id)) return { status: 404, body: NOT_FOUND_BOARD };
      if (board.created_by !== reader.id) return { status: 403, body: NOT_CREATOR };
      const graded = gradeChecked();
      if (graded) return graded;
      const opened = openedOf(board, reader, options, found.owning_unit) as { node_types: string[]; link_types: string[] };
      const type = given["type"] as string;
      if (onBoard === "items") {
        if (!opened.node_types.includes(type)) return drawingRefused("not_in_the_model", `${type} is not a type of this case's model: ask a data engineer to add it`, 422);
        const entity = ONTOLOGY.entity_types.find((t) => t.name === type);
        const properties = (given["properties"] ?? {}) as Record<string, unknown>;
        const known = new Set(entity?.properties.map((p) => p.name));
        const unknown = Object.keys(properties).find((name) => !known.has(name));
        const missing = entity?.properties.find((p) => p.required && (typeof properties[p.name] !== "string" || properties[p.name] === ""));
        if (unknown !== undefined || missing !== undefined) return drawingRefused("not_a_property", unknown !== undefined ? `${unknown} is not a property of ${type}` : `${type} needs ${missing?.name ?? ""}`, 422);
        const marked = markingChecked(given["marking"] as string);
        if (marked) return marked;
        if (given["source_document"]) return drawingRefused("no_such_document", "that document is not one this case holds", 422);
        return {
          carry: () => {
            drawnCount += 1;
            const id = `d-drawn-${drawnCount}`;
            const item = `i-drawn-${drawnCount}`;
            options.items.push({ id, type, properties, marking: given["marking"] as Marking, drawn: assertion(item, board.id) });
            board.drawn = [...board.drawn, id];
            board.layout = { ...(board.layout ?? {}), [id]: { x: (given["x"] as number | undefined) ?? 0, y: (given["y"] as number | undefined) ?? 0 } };
            audits.push({ action: "draw_item", board_id: board.id, item_id: item, type, classification: given["marking"] as string });
            return { status: 201, body: { element_id: id, item_id: item, watch_id: `w-${item}` } };
          },
        };
      }
      if (!opened.link_types.includes(type)) return drawingRefused("not_in_the_model", `${type} is not a link type of this case's model`, 422);
      const source = given["source"] as string;
      const target = given["target"] as string;
      if (source === target) return drawingRefused("same_item", "a link joins two different items", 422);
      const shown = new Set((openedOf(board, reader, options, found.owning_unit) as { nodes: { id: string }[] }).nodes.map((n) => n.id));
      if (!shown.has(source) || !shown.has(target)) return drawingRefused("ends_not_on_the_board", "both ends of a link must be items on this board", 422);
      const ends = ONTOLOGY.edge_types.find((e) => e.name === type);
      const typeOf = (id: string): string => options.items.find((i) => i.id === id)?.type ?? "";
      if (ends !== undefined && (!ends.from.includes(typeOf(source)) || !ends.to.includes(typeOf(target)))) {
        return drawingRefused("wrong_ends", `a ${type} link runs from ${ends.from.join(", ")} to ${ends.to.join(", ")}, not from ${typeOf(source)} to ${typeOf(target)}`, 422);
      }
      const marked = markingChecked(given["marking"] as string);
      if (marked) return marked;
      if (given["source_document"]) return drawingRefused("no_such_document", "that document is not one this case holds", 422);
      const pair = (l: Link): boolean => (l.source === source && l.target === target) || (l.source === target && l.target === source);
      if (options.links.some((l) => l.drawn !== undefined && l.withdrawn !== true && l.type === type && pair(l))) return drawingRefused("already_drawn", `a ${type} link is already drawn between these two items`);
      return {
        carry: () => {
          drawnCount += 1;
          const id = `l-drawn-${drawnCount}`;
          const item = `i-link-${drawnCount}`;
          options.links.push({ id, type, source, target, marking: given["marking"] as Marking, drawn: assertion(item, board.id) });
          audits.push({ action: "draw_link", board_id: board.id, item_id: item, type, classification: given["marking"] as string });
          return { status: 201, body: { element_id: id, item_id: item, watch_id: `w-${item}` } };
        },
      };
    }

    // The item routes never ask for the board: the grade first (an edit's), then `_own_item`.
    if (!withdrawing) {
      const graded = gradeChecked();
      if (graded) return graded;
    }
    const inCase = (assertionOf: Assertion | undefined): boolean => assertionOf !== undefined && options.boards.some((b) => b.id === assertionOf.board_id && b.case_id === found.id);
    const element: Item | Link | undefined = [...options.items, ...options.links].find((e) => e.drawn?.item_id === itemId && inCase(e.drawn) && e.withdrawn !== true && clears(reader, e.marking));
    if (element === undefined) return { status: 404, body: { error: "item_not_found" } };
    const drawn = element.drawn as Assertion;
    if (drawn.asserted_by !== reader.id) return drawingRefused("not_your_item", "only the person who drew an item edits or withdraws it", 403);
    if ((element as Item).promoted === true) return drawingRefused("promoted", "this item has been promoted into a dataset: it is changed only by reverting its promotion");
    if ((element as Item).merged === true) return drawingRefused("drawing_merged", "this drawing has been merged into a dataset: it is kept read-only for its audit");
    const isLink = "source" in element;
    if (withdrawing) {
      return {
        carry: () => {
          element.withdrawn = true;
          const going = isLink ? [] : options.links.filter((l) => l.drawn !== undefined && l.withdrawn !== true && (l.source === element.id || l.target === element.id));
          for (const link of going) link.withdrawn = true;
          const links = isLink ? [element.id] : going.map((l) => l.id);
          audits.push({ action: "withdraw_drawn_item", item_id: itemId, nodes: isLink ? [] : [element.id], links });
          // Rule 3: the links and pictures the reader may not see go too, and are named to them in nothing. A picture is named apart from
          // the drawn links, and has no watch of its own.
          const told = going.filter((l) => clears(reader, l.marking));
          const idsOf = (picture: boolean): string[] => told.filter((l) => (l.picture === true) === picture).map((l) => l.id);
          const named = isLink ? [element.id] : idsOf(false);
          return { status: 200, body: { nodes: isLink ? [] : [element.id], links: named, pictures: idsOf(true), watches_ended: isLink ? 1 : 1 + named.length } };
        },
      };
    }
    const marking = (given["marking"] as string | null | undefined) ?? element.marking;
    if (!(MARKINGS as readonly string[]).includes(marking)) return drawingRefused("not_a_marking", `${marking} is not a marking of this deployment`, 422);
    if (isLink && marking !== element.marking) return drawingRefused("link_marking_kept", "a drawn link's marking is not changed: withdraw it and draw it again at the marking it needs");
    if (MARKINGS.indexOf(marking as Marking) < MARKINGS.indexOf(element.marking)) {
      return drawingRefused("marking_never_lowered", `a drawn item's marking is never lowered, from ${element.marking}: withdraw it and draw it again`);
    }
    const marked = markingChecked(marking);
    if (marked) return marked;
    if (given["source_document"]) return drawingRefused("no_such_document", "that document is not one this case holds", 422);
    const note = (given["source_note"] as string | null | undefined) ?? drawn.source_note;
    if (!(typeof note === "string" && note.trim())) return drawingRefused("no_source", "a drawn item needs a source note; a document of the case may be added to it", 422);
    return {
      carry: () => {
        element.marking = marking as Marking;
        element.drawn = {
          ...drawn,
          label: (given["label"] as string | null | undefined) ?? drawn.label,
          grading: given["grading"] ? ({ scheme: grades.scheme, ...(given["grading"] as Record<string, string>) } as Assertion["grading"]) : drawn.grading,
          source_note: note,
        };
        audits.push({ action: "edit_drawn_item", item_id: itemId, changed: Object.keys(given).filter((k) => given[k] !== null && given[k] !== undefined).sort() });
        return { status: 200, body: { element_id: element.id, item_id: itemId, watch_id: null } };
      },
    };
  };
  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    const call: Call = { method: req.method ?? "", url, headers: req.headers, body: "" };
    calls.push(call);
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      call.body = Buffer.concat(chunks).toString("utf8");
      answer(req, res, url, call.body);
    });
  });
  const answer = (req: IncomingMessage, res: ServerResponse, url: string, sent: string): void => {
    const send = (status: number, body: unknown): void => {
      res.statusCode = status;
      if (typeof body === "string") {
        res.setHeader("Content-Type", "text/plain");
        res.end(body);
        return;
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    const canned = (c: Canned | undefined, cut: boolean | undefined, otherwise: () => void): void => {
      if (cut === true) return void req.socket.destroy();
      if (c) return send(c.status, c.body);
      otherwise();
    };
    // The path as the router sees it: decoded first (a `%2F` is a slash), as uvicorn gives it to Starlette.
    const path = decodeURIComponent(url.split("?")[0] ?? "");
    const method = req.method ?? "";
    // Moving items (slice GG4e2): `PUT …/boards/{board}/layout`, `_DRAWS`, the case at Editor, then the body (`BoardMove`,
    // `extra="forbid"`, at most 10,000 places, each a pair of numbers), then `own_board` (a board the reader cannot see is the board's
    // 404, someone else's is `NOT_CREATOR`), then `boards.move`: only the places of items the board holds that the reader may see, kept
    // over the board's layout key by key (`{**board.layout, **layout}`); 204 with no body. Nothing is audited (the route's own choice).
    const layoutMatch = /^\/v1\/investigations\/([^/]+)\/boards\/([^/]+)\/layout$/.exec(path);
    if (layoutMatch) {
      if (method !== "PUT") return send(405, { detail: "Method Not Allowed" });
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      if (token === undefined) return send(401, { detail: "Not authenticated" });
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) return send(401, { detail: UNKNOWN_BEARER });
      for (const right of ["draw_on_boards", "investigate"]) if (!reader.rights.includes(right)) return send(403, rightRefusal(right));
      const found = options.cases.find((c) => c.id === layoutMatch[1]);
      if (!found || found.owning_unit !== reader.unit || !reader.cases.includes(found.id)) return send(404, NOT_FOUND_CASE);
      if (reader.viewerCases?.includes(found.id) === true) return send(403, LEVEL_REFUSAL);
      let body: unknown;
      try {
        body = JSON.parse(sent);
      } catch {
        return send(422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
      }
      const positions = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>)["positions"] : undefined;
      const extra = typeof body === "object" && body !== null ? Object.keys(body).filter((k) => k !== "positions") : [];
      const pairs = typeof positions === "object" && positions !== null && !Array.isArray(positions) ? Object.entries(positions as Record<string, unknown>) : null;
      if (extra.length > 0) return send(422, { detail: [{ type: "extra_forbidden", loc: ["body", extra[0]], msg: "Extra inputs are not permitted" }] });
      if (pairs === null || pairs.length > 10_000 || pairs.some(([, v]) => typeof v !== "object" || v === null || Object.values(v as Record<string, unknown>).some((n) => typeof n !== "number"))) {
        return send(422, { detail: [{ type: "dict_type", loc: ["body", "positions"], msg: "Input should be a valid dictionary" }] });
      }
      const board = options.boards.find((b) => b.id === layoutMatch[2]);
      if (!board || board.case_id !== found.id || !(board.shared || board.created_by === reader.id)) return send(404, NOT_FOUND_BOARD);
      if (board.created_by !== reader.id) return send(403, NOT_CREATOR);
      options.layout_calls?.push(sent);
      if (options.layout_answer) return send(options.layout_answer.status, options.layout_answer.body);
      const shown = new Set((openedOf(board, reader, options, found.owning_unit) as { nodes: { id: string }[] }).nodes.map((n) => n.id));
      const kept = Object.fromEntries(pairs.filter(([id]) => shown.has(id)).map(([id, v]) => [id, { x: Number((v as Record<string, unknown>)["x"] ?? 0), y: Number((v as Record<string, unknown>)["y"] ?? 0) }]));
      board.layout = { ...(board.layout ?? {}), ...kept };
      res.statusCode = 204;
      return void res.end();
    }
    // Drawing (slice GG4d) and the model: the router first, then who the bearer is, then the rights, the case's gate and the body.
    const drawMatch = /^\/v1\/investigations\/([^/]+)\/(?:boards\/([^/]+)\/(items|links)|board-items\/([^/]+)(\/withdraw)?)$/.exec(path);
    if (path === "/v1/ontology" || drawMatch) {
      const allowed = path === "/v1/ontology" ? ["GET"] : drawMatch?.[4] !== undefined && drawMatch[5] === undefined ? ["PATCH"] : ["POST"];
      if (!allowed.includes(method)) return send(405, { detail: "Method Not Allowed" });
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      if (token === undefined) return send(401, { detail: "Not authenticated" });
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) return send(401, { detail: UNKNOWN_BEARER });
      if (drawMatch === null) return canned(options.ontology_answer, options.ontology_no_answer, () => send(200, ONTOLOGY));
      const outcome = drawingAnswer(reader, drawMatch, req.headers["content-type"], sent);
      if ("carry" in outcome) {
        const carry = outcome.carry;
        return canned(options.write_answer, options.write_no_answer, () => {
          const done = carry();
          send(done.status, done.body);
        });
      }
      return send(outcome.status, outcome.body);
    }
    // The router answers first, as FastAPI's does.
    const rightsPath = path === "/v1/me/rights";
    const match = /^\/v1\/investigations\/([^/]+)\/boards(?:\/([^/]+)(\/share)?)?$/.exec(path);
    if (!match && !rightsPath) {
      if (/^\/v1\/investigations(?:\/[^/]+(?:\/.*)?)?$/.test(path)) return send(500, { detail: "the fixture Conduit does not model this route" });
      return send(404, { detail: "Not Found" });
    }
    const caseId = match?.[1] ?? "";
    const boardId = match?.[2];
    const route = rightsPath ? "rights" : match?.[3] !== undefined ? "share" : boardId === undefined ? "list" : "board";
    const methods: Record<string, string[]> = { rights: ["GET"], list: ["GET", "POST"], board: ["GET", "DELETE"], share: ["POST"] };
    if (!(methods[route] as string[]).includes(method)) return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: UNKNOWN_BEARER });
    if (route === "rights") return canned(options.rights_answer, options.rights_no_answer, () => send(200, { rights: [...reader.rights].sort() }));
    // The route-level rights, before the case's gate: a write needs `draw_on_boards` (listed first), and every route `investigate`.
    const rights = method === "GET" ? ["investigate"] : ["draw_on_boards", "investigate"];
    for (const right of rights) if (!reader.rights.includes(right)) return send(403, rightRefusal(right));
    // The case's gate: no such case, another unit, no level: one 404. Then, for a write, a level too low: 403.
    const found = options.cases.find((c) => c.id === caseId);
    if (!found || found.owning_unit !== reader.unit || !reader.cases.includes(found.id)) return send(404, NOT_FOUND_CASE);
    if (method !== "GET" && reader.viewerCases?.includes(found.id) === true) return send(403, LEVEL_REFUSAL);
    const visible = (b: Board): boolean => b.case_id === found.id && (b.shared || b.created_by === reader.id);
    if (route === "list" && method === "GET") {
      return canned(options.list_answer, options.list_no_answer, () => send(200, options.boards.filter(visible).map((b) => boardOf(b, reader, options))));
    }
    if (route === "list") {
      const refused = boardInputRefusal(req.headers["content-type"], sent);
      if (refused) return send(refused.status, refused.body);
      const given = JSON.parse(sent) as { name: string; start?: string };
      const start = given.start ?? "blank";
      if (start !== "blank") return send(500, { detail: "the fixture Conduit does not model a board from a view or a selection" });
      return canned(options.write_answer, options.write_no_answer, () => {
        made += 1;
        const board: Board = { id: `b-made-${made}`, case_id: found.id, name: given.name, created_by: reader.id, created_at: "2026-11-26T10:00:00Z", shared: false, references: [], drawn: [] };
        options.boards.push(board);
        audits.push({ action: "make_board", board_id: board.id, start });
        send(201, boardOf(board, reader, options));
      });
    }
    // The board: someone else's private board, another case's, and none at all alike.
    const board = options.boards.find((b) => b.id === boardId);
    if (!board || !visible(board)) return send(404, NOT_FOUND_BOARD);
    if (method !== "GET") {
      // `own_board`: the board first (above), then its creator.
      if (board.created_by !== reader.id) return send(403, NOT_CREATOR);
      return canned(options.write_answer, options.write_no_answer, () => {
        if (method === "DELETE") {
          options.boards.splice(options.boards.indexOf(board), 1);
          audits.push({ action: "delete_board", board_id: board.id });
          res.statusCode = 204;
          res.end();
          return;
        }
        board.shared = true;
        audits.push({ action: "share_board", board_id: board.id });
        send(200, boardOf(board, reader, options));
      });
    }
    return canned(options.board_answer, options.board_no_answer, () => {
      const opened = openedOf(board, reader, options, found.owning_unit) as { nodes: unknown[]; edges: unknown[] };
      const refusal = (kind: string, cap: number, wouldBe: number): void => send(409, { error: "limit_exceeded", cap_kind: kind, cap, would_be: wouldBe, options: ["save_as_view", "filter", "promote_to_batch"] });
      if (options.cap !== undefined && opened.nodes.length > options.cap) return refusal("nodes", options.cap, opened.nodes.length);
      if (options.capEdges !== undefined && opened.edges.length > options.capEdges) return refusal("edges", options.capEdges, opened.edges.length);
      send(200, opened);
    });
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    audits,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
