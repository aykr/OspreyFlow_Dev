/**
 * A fixture Conduit for the cases page (slices GR1a, GR1e, GR1b, GR1d, GR1f1 and GR1f3): a real HTTP server on a free port that RECORDS every call and REFUSES what the real
 * routes refuse (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic throughout (rule 9).
 *
 * What it refuses, in the real routes' order (`services/api/app.py`):
 *  - the router first, for anyone, on the DECODED path, as the real server's router sees it (an encoded slash is a slash): a path it has not is 404 `{"detail": "Not Found"}`, a method the path does not serve is 405
 *    `{"detail": "Method Not Allowed"}`. The methods are the real routes': `/v1/investigations` GET and POST (a new case);
 *    `/v1/investigations/{id}` GET, PATCH (a rename) and DELETE (a removal); `/v1/investigations/{id}/brief` GET;
 *    `/v1/investigations/{id}/history` GET and `/v1/investigations/{id}/history/{step_id}` POST (a restore). Every other path under
 *    a case but the saved views' and the settings page's two reads (below) (`/tab`, `/access/history` and the rest the real Conduit serves) is NOT modelled: 500,
 *    recorded, never a 404 the real router would not give;
 *  - then who the bearer is: none is 401 `{"detail": "Not authenticated"}` (FastAPI's `HTTPBearer`; a token in the query is ignored, so
 *    refused as none); one it does not know is 401 with the resolver's own reason as the detail (`get_principal`: `detail=str(exc)`,
 *    whose words vary with the reason; the page draws none of them);
 *  - then a route-level right (`dependencies=[Depends(require_right(...))]`, run before the case's gate): the brief, the history and a
 *    restore need `investigate`,
 *    a rename `work_cases`, a removal `remove_case` and a new case `create_case`; without it, 403
 *    `{"detail": {"error": "right_required", "right": <right>}}`;
 *  - then the case's gate (`_authorized_at`): a case that does not exist, one of another unit and one the reader holds no level on are
 *    the same 404 `{"error": "investigation_not_found"}`; a level too low for the route is 403 (a rename and a removal need Author, a
 *    restore Editor; every read Viewer);
 *  - a rename or a removal that passes all of these is NOT modelled (no page makes one yet): 500, recorded, so a later write
 *    slice has to teach it the real answers and cannot lean on a made-up one;
 *  - a restore that passes them (slice GR1e2; `restore_history_step`): the step looked up in the case's own history
 *    (`history.get_step(investigation.id, step_id)`), so another case's step or one gone is 404 `{"error": "history_step_not_found"}`;
 *    a step whose label the route shows as one of `NOT_RESTORABLE` is 409 `{"detail": {"error": "step_not_restorable"}}`; otherwise
 *    200 with a `DeltaSnapshot` (`seq`, `op` "snapshot", the nodes and links, `withheld` null), whose bodies the fixture leaves empty
 *    (the page reads none of them). The route takes no body, so one sent is ignored, as FastAPI ignores it: the page's test checks the
 *    body it sent, not the fixture. `restore_answer`/`restore_no_answer` replace the answer once every gate has passed.
 *
 * The saved views (slice GR1d; `services/api/app.py`'s views routes, `services/api/case_views.py`'s store, `packages/schemas/case_views.py`):
 *  - the router: `/v1/investigations/{id}/views` GET and POST, `.../views/{view_id}` GET (opening: NOT modelled, 500) and DELETE,
 *    `.../views/{view_id}/share` POST, and `/v1/me` GET; any other method is 405;
 *  - the bearer, as above; then the right: saving, sharing and deleting need `investigate`, listing (and opening) only the level;
 *  - the case's gate, as above (every views route stands behind the Viewer level);
 *  - then the body (a save): `CaseViewInput`'s own refusals, a 422 in FastAPI's shape (an unknown field, a name not 1 to 200
 *    characters, not exactly one of `node_ids` and `filter`; `ViewFilter`'s: an unknown field, no choice made, "the window ends
 *    before it starts", a time that does not parse);
 *  - then the view: one the reader may not see (another's private view, another case's, none at all) is 404
 *    `{"error": "view_not_found"}`; a shared view the reader did not make is 403 `not_the_views_creator` for a share or a delete. A
 *    board is not left out of this lookup (the store's has no drawing filter): only the list leaves boards out.
 * What it sends: the case's views this reader may see (their own and those shared), never a board, in the store's order (`created_at`,
 * then `id`), each as `CaseView` with `chosen` counted through the reader (only the chosen items they may see) and `first_item` the first
 * of the first 50 they may see (`FIRST_ITEM_READ`), never a hidden one's; `GET /v1/me` as `MeResponse`. A save, a share and a delete
 * change the fixture's store, so the next read shows them.
 * What it sends, as the route's models do: `InvestigationListing` rows for the list, in the store's order (the fixture's own order of
 * cases), and only the reader's unit's cases they hold a level on (`list_for`); `Investigation` for a case (no `domains_chosen`: it is
 * `exclude=True`); `CaseBrief` for the brief, with **every attachment this reader may not read left out** (`case_brief.py`, rule 3), as
 * the store's title resolver does; `HistoryStepSummary` rows for the history, in the case's own order (`list_steps`: `ORDER BY seq ASC`), each
 * stored label that is not one the route shows sent as `Changed` (`history.py`), and `restorable` false for a brief edit and true
 * otherwise (`NOT_RESTORABLE`, read from the label sent), with no size, count or body. A test can make each route fail (`list_answer`,
 * `case_answer`, `brief_answer`, `history_answer`, `*_no_answer`).
 *
 * **A new case** (slice GR1b, and R86's ADR-099 Amendment 17; `create_investigation`, `POST /v1/investigations`), refused in the real
 * route's order:
 *  1. who the bearer is (401), then the right to make a case (403 `right_required`, `create_case`);
 *  2. the body against `CreateInvestigationInput`, as FastAPI refuses it (422 with a `detail` list): `name` a string or null,
 *     `dataset_ids` a list of strings or null, `new_dataset_name` a string of at most 200 characters or null, `domains` a list of the
 *     three packs or null. A field the model does not have is ignored, as pydantic ignores it;
 *  3. then the handler's dataset rules, each the very same `422 {"error": "dataset_refused"}` with no detail: `new_dataset_name`
 *     given at all (R86: a case never makes a dataset); not exactly one id in `dataset_ids`; a named dataset that is not one the
 *     creator's unit offers. **Nothing is made on a refusal**, neither a case nor a dataset.
 * A case it makes is kept: `name` as sent, or `Untitled case`; the creator is its Author; it reads the one dataset; its packs are those
 * sent, unless its dataset has a live model (`live_packs`), whose packs it then shows. `201` with the `Investigation`.
 *
 * **The settings page's reads and writes** (slice GR1f1, GR1f3 and the owner's ruling R90; `services/api/app.py`'s
 * `case_datasets_route`, `get_investigation_access`, `get_investigation_access_history`, `rename_investigation`,
 * `hand_over_case_route`):
 *  - `/v1/investigations/{id}/datasets`: GET and PUT; then the bearer; a PUT then needs **`work_cases`, before the case's gate**; then
 *    the case's gate (Viewer for a GET, Author for a PUT: no level is the same 404, a lower one a 403); a GET sends the case's datasets
 *    as `Dataset` rows, in the case's own order, and **none to a reader holding no right** (ADR-099 Amendment 11);
 *  - **a change of what a case reads** (slice GR1f3), after those gates: the body against `CaseDatasetsRequest`; then **the home case**
 *    (409 `home_case_kept`); then exactly one id of a dataset of the Author's unit that is a source or a composite, else the one 422
 *    `{"error": "dataset_refused"}`; then the case reads it, and the answer is the datasets it now reads;
 *  - `/v1/investigations/{id}/access` GET (R90: **no right, the case's level alone**, Viewer): `AccessView`, `{your_level, unit,
 *    authors, names, dashboards}`, the Authors by account id in the store's order, a name for each that has one, and the dashboards
 *    granted the case to an Author holding `work_cases` alone (`null` to anyone else); any other method 405;
 *  - `/v1/investigations/{id}/access/history` GET (R90: the case's level alone): the entries, `AccessHistoryEntry`, in the store's order;
 *  - `PATCH /v1/investigations/{id}` (a rename): `work_cases`, then the case's gate (Author), then `CaseChangeInput` (a name blank once
 *    trimmed is FastAPI's 422); 200 with the case renamed, kept;
 *  - `PUT /v1/investigations/{id}/author/{account}` (Hand over): `work_cases`, then the gate (Author), then the home case (409
 *    `home_case_kept`), then who may be the Author (an enabled person of the case's unit holding `work_cases`, the fixture's `people`,
 *    else 409 `cannot_be_the_author`); 200 `{author, before}`, the case's one Author now the account, and a `hand_over` entry kept.
 * **The new case's reads:** `GET /v1/me/rights` (`RightsResponse`, the reader's rights sorted) and `GET /v1/datasets` (the `Dataset`
 * rows the reader's unit offers, by name: never an analyst layer or a drawn dataset, and none to a reader holding no right).
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type Level = "viewer" | "editor" | "author";
export type Kind = "trend" | "pattern" | "assessment" | "view";

export interface Reader {
  token: string;
  unit: string;
  rights: string[];
  /**
   * R90 (ADR-052 Amendment 13): a level is never given one reader at a time; `levelOf` derives it as `InvestigationStore` does. An
   * `author` entry is the case's Author grant to this reader's account; an `editor` or `viewer` entry is only a statement of what the
   * reader's role gives, and a world whose statement is not what R90 derives is refused (`refuseUnproducibleWorld`).
   */
  levels: Record<string, Level>;
  /** The cases whose tab this reader closed (ADR-084, a flag per account). */
  hidden?: string[];
  /** The reader's principal id (`GET /v1/me`'s `id`, a view's `created_by`); `acct-reader` when not named. */
  account?: string;
}

/** A view of the fixture's store (`StoredCaseView`), from which each reader's `CaseView` is made. */
export interface View {
  id: string;
  case_id: string;
  name: string;
  created_by: string;
  created_at: string;
  shared: boolean;
  /** A view of chosen nodes: each chosen item, in the order chosen, with its label and the bearers who may see it (absent: anyone). */
  items?: { label: string; readers?: string[] }[];
  /** A filtered view: what it keeps, as `ViewFilter` sends it. */
  filter?: { entity_types: string[] | null; valid_from: string | null; valid_to: string | null };
  window?: { valid_from: string; valid_to: string | null } | null;
  threshold?: number | null;
  drawing?: boolean;
  converted_from_case?: string | null;
  merged_load?: string | null;
}

/** A view of the fixture's store (`StoredCaseView`), from which each reader's `CaseView` is made. */
export interface View {
  id: string;
  case_id: string;
  name: string;
  created_by: string;
  created_at: string;
  shared: boolean;
  /** A view of chosen nodes: each chosen item, in the order chosen, with its label and the bearers who may see it (absent: anyone). */
  items?: { label: string; readers?: string[] }[];
  /** A filtered view: what it keeps, as `ViewFilter` sends it. */
  filter?: { entity_types: string[] | null; valid_from: string | null; valid_to: string | null };
  window?: { valid_from: string; valid_to: string | null } | null;
  threshold?: number | null;
  drawing?: boolean;
  converted_from_case?: string | null;
  merged_load?: string | null;
}

export interface Attachment {
  kind: Kind;
  id: string;
  title: string;
  /** The bearers of the readers who may read what it points to; absent, every reader of the case may. */
  readers?: string[];
}

export interface Requirement {
  id: string;
  text: string;
  status: "open" | "answered";
  answered_at: string | null;
  attachments: Attachment[];
}

/** One stored step of a case's history: its label as the store holds it (which may be an old numbered one the route rewrites). */
export interface Step {
  id: string;
  label: string;
  created_at: string;
}

export interface Case {
  id: string;
  name: string;
  created_at: string;
  created_by: string;
  owning_unit: string;
  domains: ("fibo" | "niem" | "stix")[];
  /** What the case reads: a dataset's kind and members are the settings page's (slice GR1f1); left out, a source with none. */
  datasets: { id: string; name: string; kind?: "source" | "composite" | "drawn" | "analyst_layer"; members?: string[] }[];
  brief: { priority: string; requirements: Requirement[] };
  /** The dataset this case is the home case of (ADR-145 Amendment 4 decision 2; slice GR1f3): it keeps reading it. */
  home_of?: string;
  /** The case's Authors by account id, the display names the Conduit has for some accounts, the dashboards granted it and its
   * history (R90; `investigations.py`'s `authors`, `list_grants`, `access_history`). Left out: no Author, no name, no history. */
  access?: { authors: string[]; names?: Record<string, string>; dashboards?: string[]; history?: HistoryEntry[] };
  /** The case's steps, in the store's order (`seq`); absent, none. */
  history?: Step[];
}

/** A dataset of the fixture's store. `live_packs` set: it has a live domain model, whose packs a case reading it shows. */
/** One entry of a case's access history (`AccessHistoryEntry`). */
export interface HistoryEntry {
  changed_at: string;
  changed_by: string;
  action: string;
  subject: string;
  level: Level | null;
}

/** A person the directory holds, for who may be a case's Author (`_author_candidates`): an account id and, apart from it, a name. */
export interface Person {
  id: string;
  name?: string;
  unit: string;
  works_cases: boolean;
  enabled: boolean;
}

export interface UnitDataset {
  id: string;
  name: string;
  owning_unit: string;
  kind?: "source" | "composite" | "drawn" | "analyst_layer";
  members?: string[];
  live_packs?: ("fibo" | "niem" | "stix")[];
}

export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** The body as it arrived, as text: empty for a read. */
  body: string;
}

export interface Canned {
  status: number;
  body: unknown;
}

export interface CasesConduitOptions {
  readers: Reader[];
  cases: Case[];
  /** FC2: each case's working set as `GET …/working-set/members` answers it (`Subgraph`: nodes and edges). None: empty. */
  members?: Record<string, { nodes: unknown[]; edges: unknown[] }>;
  /** R201: each case's most connected items as the reader's own `GET …/explore/most-connected` ranks them, in order: each a
   * `RankedNode` (`node`, `degree`). An item the reader may not read is left out by the test, as the real adapter leaves it out. */
  most_connected?: Record<string, { node: unknown; degree: number }[]>;
  /** R201: the items the reader may not read, left out of their ranking (and its total) as the real adapter leaves them out. */
  most_connected_hidden?: string[];
  /** R201: each `GET …/explore/most-connected` asked, as its path and query. */
  most_connected_calls?: string[];
  /** FC2: the routes `POST …/paths` finds, by `source>target`, each a `Path` (`nodes`, `edges`, `length`), shortest first. */
  paths?: Record<string, unknown[]>;
  /** FC3 (the review's S2): each case's conversation as `GET …/questions` answers it (a list of `QuestionAnswer`). None: empty. */
  questions?: Record<string, unknown[]>;
  /** FC4 (C-2135): each case's items' provenance, as `GET …/nodes/{node}/provenance` answers it (`ItemProvenance`). An item not
   * listed is the route's 404 for one the reader may not see or that is not there: the same answer. */
  provenance?: Record<string, Record<string, unknown>>;
  /** The FC3 review: an answer for the conversation route, once its gates have passed (a refusal or a failure to read). */
  questions_answer?: Canned;
  /** FC2: each body the paths route was sent, as text. */
  paths_calls?: string[];
  /** FC1 (R96): each body `POST …/working-set/add-by-ids` was sent and took, parsed. */
  add_calls?: unknown[];
  /** FC1: an answer for the add, once its gates have passed (the cap's 409, a failure). */
  add_answer?: Canned;
  /** FC1 (the review's S2): ids the add reads as not readable for the reader now (an item or link re-marked since it was shown). */
  add_unreadable?: string[];
  /** The review of FC2 (M3, S2): an answer for the members route, or for the paths route, once its gates have passed. */
  members_answer?: Canned;
  paths_answer?: Canned;
  list_answer?: Canned;
  case_answer?: Canned;
  brief_answer?: Canned;
  history_answer?: Canned;
  list_no_answer?: boolean;
  history_no_answer?: boolean;
  /** A restore that passes every gate and finds its step (slice GR1e2), in place of the route's snapshot. */
  restore_answer?: Canned;
  restore_no_answer?: boolean;
  case_no_answer?: boolean;
  brief_no_answer?: boolean;
  /** The store's datasets: those a new case may name, and the names a new dataset may not take. */
  /** The store's saved views (slice GR1d); copied, so a write changes the copy. */
  views?: View[];
  views_answer?: Canned;
  views_no_answer?: boolean;
  me_answer?: Canned;
  me_no_answer?: boolean;
  /** An answer for any write of a view that passes the gates (a save, a share, a delete), in place of the store's own. */
  write_answer?: Canned;
  datasets?: UnitDataset[];
  rights_answer?: Canned;
  datasets_answer?: Canned;
  create_answer?: Canned;
  rights_no_answer?: boolean;
  datasets_no_answer?: boolean;
  /** The settings page's two reads (slice GR1f1), in place of the store's own answer once every gate has passed. */
  case_datasets_answer?: Canned;
  case_datasets_no_answer?: boolean;
  access_answer?: Canned;
  access_no_answer?: boolean;
  /** A change of what a case reads (slice GR1f3), in place of the store's own once every gate and the body have passed. */
  change_answer?: Canned;
  change_no_answer?: boolean;
  /** The connection is cut after the create's call has arrived: no answer. */
  create_no_answer?: boolean;
  /** The directory's people, for who may be a case's Author (R90's Hand over). */
  people?: Person[];
  history_answer_access?: Canned;
  rename_answer?: Canned;
  hand_answer?: Canned;
}

export interface CasesConduit {
  url: string;
  calls: Call[];
  /** The store as it stands: what a write made is here, newest first among the cases. */
  cases: Case[];
  datasets: UnitDataset[];
  /** The store's views as they are now (after any write). */
  views: View[];
  stop(): Promise<void>;
}

export const NOT_FOUND_CASE = { error: "investigation_not_found" };
/** The resolver's reason for a bearer it does not know: one of its own sentences (`packages/principal_auth`), standing for all. */
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";
export const rightRefusal = (right: string): unknown => ({ detail: { error: "right_required", right } });

/** What the Conduit sends for a case read (`Investigation`, without its excluded field). */
export const investigationOf = (c: Case): Record<string, unknown> => ({
  id: c.id,
  name: c.name,
  created_at: c.created_at,
  created_by: c.created_by,
  owning_unit: c.owning_unit,
  domains: c.domains,
});


/**
 * The reader's level on a case, as `InvestigationStore` derives it (R90): none for a case of another unit (the missing case's 404);
 * Author for the case's Author grant (`access.authors`, or an `author` entry of the reader's `levels` naming this case); else Editor
 * for a holder of `work_cases`, Viewer for a holder of `read_cases`, and none otherwise.
 */
export function levelOf(reader: Reader, c: Case): Level | undefined {
  if (c.owning_unit !== reader.unit) return undefined;
  if ((c.access?.authors ?? []).includes(accountOf(reader)) || reader.levels[c.id] === "author") return "author";
  if (reader.rights.includes("work_cases")) return "editor";
  if (reader.rights.includes("read_cases")) return "viewer";
  return undefined;
}

/** What the Conduit sends for one row of the list (`InvestigationListing`). */
export const listingOf = (c: Case, reader: Reader): Record<string, unknown> => ({
  id: c.id,
  name: c.name,
  level: levelOf(reader, c),
  created_at: c.created_at,
  created_by: c.created_by,
  domains: c.domains,
  tab_hidden: (reader.hidden ?? []).includes(c.id),
  // `datasets.of_case` reads no dataset for a reader holding no right (`reads_dataset_names`, ADR-099 Amendment 11): the same empty
  // list whatever the case reads.
  datasets: reader.rights.length > 0 ? c.datasets.map((d) => d.name) : [],
  dataset_ids: reader.rights.length > 0 ? c.datasets.map((d) => d.id) : [],
});

/** What the Conduit sends for a brief (`CaseBrief`) to this reader: attachments they may not read are left out entirely. */
export const briefOf = (c: Case, reader: Reader): Record<string, unknown> => ({
  priority: c.brief.priority,
  requirements: c.brief.requirements.map((r) => ({
    id: r.id,
    text: r.text,
    status: r.status,
    answered_at: r.answered_at,
    attachments: r.attachments
      .filter((a) => a.readers === undefined || a.readers.includes(reader.token))
      .map((a) => ({ kind: a.kind, id: a.id, title: a.title })),
  })),
});

/** The labels the route sends as stored (`history_labels.py`'s `FIXED_LABELS` and `CHANGED`; `test_govuk_cases_scenario.py` holds this
 * list to that file): any other stored label is sent as `Changed`. Written out here, not imported from the page, so the page and the
 * fixture cannot agree by construction. */
export const SHOWN_LABELS = ["Seeded", "Expanded", "Showed links among the view", "Removed", "Ran a starter question", "Showed two who share contacts", "Opened from an alert", "Showed an ownership structure", "Opened an alert", "Edited the brief", "Edited the purpose or questions", "Changed"];
/** `NOT_RESTORABLE`: a step that holds no canvas snapshot. */
export const NOT_RESTORABLE = ["Edited the brief", "Edited the purpose or questions"];

/** What the Conduit sends for a case's history (`list[HistoryStepSummary]`): metadata only, a label it does not show as `Changed`. */
export const historyOf = (c: Case): Record<string, unknown>[] =>
  (c.history ?? []).map((s) => {
    const label = SHOWN_LABELS.includes(s.label) ? s.label : "Changed";
    return { id: s.id, label, created_at: s.created_at, restorable: !NOT_RESTORABLE.includes(label) };
  });

/** What `GET /v1/datasets` sends for one dataset (`Dataset`). */
export const datasetOf = (d: UnitDataset): Record<string, unknown> => ({
  id: d.id,
  name: d.name,
  owning_unit: d.owning_unit,
  created_at: "2026-09-01T08:00:00Z",
  created_by: "acct-dataset",
  egress: "none",
  kind: d.kind ?? "source",
  members: d.members ?? [],
  layer_of: null,
  highest_marking: null,
  promotion_policy: "author_promotes",
});

/** What `GET .../access` sends a reader at this level (`AccessView`, R90): their level, the case's unit and Authors with the names the
 * Conduit has for them, and the dashboards granted the case to its Author holding `work_cases` alone. */
export const accessOf = (c: Case, level: Level, reader: Reader): Record<string, unknown> => {
  const held = c.access ?? { authors: [] };
  // The recheck's S4 (rule 15): an Author holds an Author grant, which the real Conduit lists, so the asking Author is among them.
  const authors = level === "author" && !held.authors.includes(accountOf(reader)) ? [...held.authors, accountOf(reader)] : [...held.authors];
  const dashboards = level === "author" && reader.rights.includes("work_cases") ? [...(held.dashboards ?? [])] : null;
  const names: Record<string, string> = {};
  for (const id of [...authors, ...(dashboards ?? [])]) if (held.names?.[id] !== undefined) names[id] = held.names[id] as string;
  return { your_level: level, unit: c.owning_unit, authors, names, dashboards };
};

export const DATASET_REFUSED = { error: "dataset_refused" };
const KNOWN_PACKS: readonly unknown[] = ["fibo", "niem", "stix"];

interface NewCase {
  name: string | null;
  dataset_ids: string[] | null;
  new_dataset_name: string | null;
  domains: Case["domains"] | null;
}

/** The body against `CreateInvestigationInput`: the model's fields, or FastAPI's list of what is wrong with them. */
function bodyOf(sent: unknown): { body: NewCase } | { wrong: unknown[] } {
  if (typeof sent !== "object" || sent === null || Array.isArray(sent)) return { wrong: [{ type: "model_attributes_type", loc: ["body"] }] };
  const from = sent as Record<string, unknown>;
  const wrong: unknown[] = [];
  const text = (field: string): string | null => {
    const value = from[field] ?? null;
    if (value !== null && typeof value !== "string") wrong.push({ type: "string_type", loc: ["body", field] });
    return typeof value === "string" ? value : null;
  };
  const name = text("name");
  const newName = text("new_dataset_name");
  if (newName !== null && [...newName].length > 200) wrong.push({ type: "string_too_long", loc: ["body", "new_dataset_name"] });
  const ids = from["dataset_ids"] ?? null;
  if (ids !== null && !(Array.isArray(ids) && (ids as unknown[]).every((id) => typeof id === "string"))) wrong.push({ type: "list_type", loc: ["body", "dataset_ids"] });
  const domains = from["domains"] ?? null;
  if (domains !== null && !Array.isArray(domains)) wrong.push({ type: "list_type", loc: ["body", "domains"] });
  if (Array.isArray(domains)) {
    (domains as unknown[]).forEach((pack, i) => {
      if (!KNOWN_PACKS.includes(pack)) wrong.push({ type: "literal_error", loc: ["body", "domains", i] });
    });
  }
  if (wrong.length > 0) return { wrong };
  return { body: { name, dataset_ids: ids as string[] | null, new_dataset_name: newName, domains: domains as Case["domains"] | null } };
}

const RANK: Record<Level, number> = { viewer: 1, editor: 2, author: 3 };

export const VIEW_NOT_FOUND = { error: "view_not_found" };
export const NOT_THE_CREATOR = { error: "not_the_views_creator", detail: "Only the person who saved this view can share or delete it." };
/** `FIRST_ITEM_READ` (`services/api/case_views.py`): how many of the chosen items `first_item` looks at. */
const FIRST_ITEM_READ = 50;

export const accountOf = (reader: Reader): string => reader.account ?? "acct-reader";
const sees = (item: { readers?: string[] }, reader: Reader): boolean => item.readers === undefined || item.readers.includes(reader.token);
/** ADR-144 decision 3: its creator always; anyone else once it is shared. */
const visibleTo = (v: View, reader: Reader): boolean => v.shared || v.created_by === accountOf(reader);

/** What the Conduit sends for a view to this reader (`CaseView`): the chosen items counted and the first named through the reader alone. */
export const caseViewOf = (v: View, reader: Reader): Record<string, unknown> => ({
  id: v.id,
  case_id: v.case_id,
  name: v.name,
  created_by: v.created_by,
  created_at: v.created_at,
  shared: v.shared,
  chosen: v.items === undefined ? null : v.items.filter((item) => sees(item, reader)).length,
  first_item: v.items === undefined ? null : (v.items.slice(0, FIRST_ITEM_READ).find((item) => sees(item, reader))?.label ?? null),
  // Copies, as a body on the wire is: a test that changes what it was sent changes nothing in the store.
  filter: v.filter ? { ...v.filter, entity_types: v.filter.entity_types === null ? null : [...v.filter.entity_types] } : null,
  window: v.window ? { ...v.window } : null,
  threshold: v.threshold ?? null,
  drawing: v.drawing ?? false,
  converted_from_case: v.converted_from_case ?? null,
  merged_load: v.merged_load ?? null,
});

/** What the Conduit sends for `GET /v1/me` (`MeResponse`). */
export const meOf = (reader: Reader): Record<string, unknown> => ({
  id: accountOf(reader),
  clearance: "OFFICIAL",
  org_unit: reader.unit,
  roles: ["analyst"],
  receivable_handling_codes: [],
});

/** FastAPI's 422 for a body its model refuses, with the model's own words. */
const invalid = (said: string): unknown => ({ detail: [{ type: "value_error", loc: ["body"], msg: "Value error, " + said, input: null }] });
const isTime = (value: unknown): boolean => typeof value === "string" && !Number.isNaN(new Date(value).getTime());

/** `CaseViewInput` and `ViewFilter` as pydantic reads them (`extra="forbid"`): the refusal's words, or `undefined` for a body it takes. */
export function refusalOfInput(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return "Input should be a valid dictionary";
  const b = body as Record<string, unknown>;
  for (const key of Object.keys(b)) if (!["name", "node_ids", "filter", "layout", "window", "threshold"].includes(key)) return "Extra inputs are not permitted: " + key;
  // pydantic counts a string's length in code points.
  if (typeof b["name"] !== "string" || [...b["name"]].length < 1 || [...b["name"]].length > 200) return "name should have 1 to 200 characters";
  if ((b["node_ids"] === undefined || b["node_ids"] === null) === (b["filter"] === undefined || b["filter"] === null)) return "a view shows a chosen set of nodes or a filter, exactly one";
  const filter = b["filter"];
  if (filter === undefined || filter === null) return undefined;
  if (typeof filter !== "object" || Array.isArray(filter)) return "Input should be a valid dictionary";
  const f = filter as Record<string, unknown>;
  for (const key of Object.keys(f)) if (!["entity_types", "valid_from", "valid_to"].includes(key)) return "Extra inputs are not permitted: " + key;
  const given = (key: string): boolean => f[key] !== undefined && f[key] !== null;
  if (!given("entity_types") && !given("valid_from") && !given("valid_to")) return "choose entity types, a date window, or both";
  for (const key of ["valid_from", "valid_to"]) if (given(key) && !isTime(f[key])) return "Input should be a valid datetime";
  if (given("valid_from") && given("valid_to") && new Date(f["valid_from"] as string) > new Date(f["valid_to"] as string)) return "the window ends before it starts";
  return undefined;
}

/**
 * A world written by level, given as R90 gives it (rule 15): each reader whose world states an Editor level on a case of their unit is
 * given `work_cases`, and one stating a Viewer level `read_cases`, the role that derives it; an Author statement stays the case's Author
 * grant. The fake still derives every level (`levelOf`) and refuses what R90 cannot produce (`refuseUnproducibleWorld`): a reader stated
 * Viewer who holds `work_cases`, or Editor on one case and Viewer on another of the same unit, is refused, not mended.
 */
export function byRole<T extends { readers: Reader[] }>(options: T): T {
  return {
    ...options,
    readers: options.readers.map((r) => {
      const stated = Object.values(r.levels);
      const role = [...(stated.includes("editor") ? ["work_cases"] : []), ...(stated.includes("viewer") && !stated.includes("editor") ? ["read_cases"] : [])];
      return Object.assign(r, { rights: [...r.rights, ...role.filter((x) => !r.rights.includes(x))] });
    }),
  };
}

/**
 * Rule 15: a world the real Conduit could not produce is refused before any test runs on it. A reader's `levels` entry other than
 * `author` must be the level `levelOf` derives from their unit and role; one that is not (an Editor with no `work_cases`, a level on
 * another unit's case) names the reader, the case and both levels. A case a reader's `levels` does not name gets the derived level, so a
 * same-unit holder of `work_cases` is an Editor there whatever the world meant: an outsider is another unit's.
 */
export function refuseUnproducibleWorld(readers: readonly Reader[], cases: readonly Case[]): void {
  for (const reader of readers) {
    for (const c of cases) {
      const stated = reader.levels[c.id];
      if (stated === "author") {
        if (c.owning_unit !== reader.unit) throw new Error(`R90 cannot produce ${reader.token}'s Author grant on ${c.id}, a case of another unit`);
        continue;
      }
      const derived = levelOf(reader, c);
      if (stated !== undefined && stated !== derived) throw new Error(`R90 cannot produce ${reader.token}'s level on ${c.id}: stated ${stated ?? "none"}, derived ${derived ?? "none"}`);
    }
  }
}

export async function casesConduit(options: CasesConduitOptions): Promise<CasesConduit> {
  const calls: Call[] = [];
  const cases: Case[] = [...options.cases];
  refuseUnproducibleWorld(options.readers, cases);
  const datasets: UnitDataset[] = [...(options.datasets ?? [])];
  const views: View[] = (options.views ?? []).map((v) => ({ ...v }));
  let madeViews = 0;
  let made = 0;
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
  /** What the creator's unit offers a new case (`list_for`): no drawn dataset and no analyst layer, by name. */
  const offeredTo = (reader: Reader): UnitDataset[] =>
    reader.rights.length === 0
      ? []
      : datasets
          .filter((d) => d.owning_unit === reader.unit && d.kind !== "drawn" && d.kind !== "analyst_layer")
          .sort((a, b) => (a.name < b.name ? -1 : 1));
  /** `create_investigation`'s own handler, after the right and the body: its dataset rules (R86: a dataset is never made here). */
  const create = (reader: Reader, body: NewCase, send: (status: number, answered: unknown) => void): void => {
    const named = [...new Set(body.dataset_ids ?? [])];
    if (body.new_dataset_name !== null || named.length !== 1) return send(422, DATASET_REFUSED);
    const read = offeredTo(reader).find((d) => d.id === named[0]);
    if (!read) return send(422, DATASET_REFUSED);
    made += 1;
    const found: Case = {
      id: `c-made-${made}`,
      name: body.name || "Untitled case",
      created_at: "2026-11-27T10:00:00Z",
      created_by: "acct-made",
      owning_unit: reader.unit,
      domains: read.live_packs ?? body.domains ?? [],
      datasets: [{ id: read.id, name: read.name }],
      brief: { priority: "", requirements: [] },
    };
    cases.unshift(found);
    reader.levels = { ...reader.levels, [found.id]: "author" };
    send(201, investigationOf(found));
  };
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
    // The real server decodes the path before its router sees it (uvicorn's `scope["path"]`), so an encoded slash IS a slash there:
    // `/v1/investigations/<id>%2Fbrief` is the brief's route, not a case whose id holds a slash. The fixture routes on the same path.
    const path = decodeURIComponent(url.split("?")[0] ?? "");
    const method = req.method ?? "";
    /** Who the bearer is, or `undefined` once the 401 has been sent. */
    const bearerOf = (): Reader | undefined => {
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      if (token === undefined) {
        send(401, { detail: "Not authenticated" });
        return undefined;
      }
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) send(401, { detail: UNKNOWN_BEARER });
      return reader;
    };
    if (path === "/v1/me/rights") {
      if (method !== "GET") return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (!reader) return;
      return canned(options.rights_answer, options.rights_no_answer, () => send(200, { rights: [...reader.rights].sort() }));
    }
    if (path === "/v1/datasets") {
      // The real route serves GET and POST (a new dataset); no page posts it, so a POST is not modelled.
      if (method === "POST") return send(500, { detail: "the fixture Conduit does not model a successful write" });
      if (method !== "GET") return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (!reader) return;
      return canned(options.datasets_answer, options.datasets_no_answer, () => send(200, offeredTo(reader).map(datasetOf)));
    }
    // `GET /v1/me`: the reader's own principal.
    if (path === "/v1/me") {
      if (method !== "GET") return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (reader === undefined) return;
      return canned(options.me_answer, options.me_no_answer, () => send(200, meOf(reader)));
    }
    // FC2 (R96, R97): the case's working set as the reader may see it (`GET …/working-set/members`), and the paths route (`POST
    // …/paths`), each as `app.py` declares it: `investigate` first (the members route's `CASE_GRAPH_READS`, R103; the paths route's own
    // `require_right(Right.INVESTIGATE)`; the review of FC2, M2: `read_cases` is refused, as the real routes refuse it), then the case
    // at Viewer, then, for paths, `PathRequest`: `max_hops` 1 to 8, `k` 1 to 10; a body FastAPI cannot read is its 422. Each answers
    // what the options hold, nothing invented.
    // FC3 (the review's S2): the case's conversation (`GET …/questions`), as `app.py`'s `list_questions_route` declares it:
    // `investigate`, then the case at Viewer; its answers are the options', nothing invented.
    // FC4 (C-2135): one item's provenance, as `item_provenance_route` declares it: `investigate`, then the case at Viewer, then the
    // item through the graph's access step, where one the reader may not see and one not there are the one 404 `{"detail":"Not Found"}`.
    const provenanceRoute = /^\/v1\/investigations\/([^/]+)\/nodes\/([^/]+)\/provenance$/.exec(path);
    if (provenanceRoute) {
      if (method !== "GET") return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (reader === undefined) return;
      if (!reader.rights.includes("investigate")) return send(403, rightRefusal("investigate"));
      const caseId = provenanceRoute[1] as string;
      const found = cases.find((c) => c.id === caseId);
      if (!found || found.owning_unit !== reader.unit || levelOf(reader, found) === undefined) return send(404, NOT_FOUND_CASE);
      const item = options.provenance?.[caseId]?.[decodeURIComponent(provenanceRoute[2] as string)];
      return item === undefined ? send(404, { detail: "Not Found" }) : send(200, item);
    }
    // FC1 (R96): `POST …/working-set/add-by-ids`, as `app.py`'s `add_by_ids_route` declares it: `require_right(Right.INVESTIGATE)` first
    // (403 `right_required`), then the case's gate (one 404 for none, another unit's and no level), then the Editor level (a Viewer is the
    // gate's 403 `{"detail": "editor needed"}`), then `AddByIdsRequest` (two lists of strings; a plain `BaseModel`, so another key is
    // dropped, as the real one drops it); then the add: each id the case's world holds and the graph does not is added, every other
    // counted in `not_shown`, never named, as `WorkingSetService.add_by_ids` answers.
    const addRoute = /^\/v1\/investigations\/([^/]+)\/working-set\/add-by-ids$/.exec(path);
    if (addRoute) {
      if (method !== "POST") return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (reader === undefined) return;
      if (!reader.rights.includes("investigate")) return send(403, rightRefusal("investigate"));
      const caseId = addRoute[1] as string;
      const found = cases.find((c) => c.id === caseId);
      const level = found && found.owning_unit === reader.unit ? levelOf(reader, found) : undefined;
      if (!found || level === undefined) return send(404, NOT_FOUND_CASE);
      if (level === "viewer") return send(403, { detail: "editor needed" });
      let given: unknown;
      try {
        given = JSON.parse(sent);
      } catch {
        return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0], msg: "JSON decode error", input: {} }] });
      }
      const g = (typeof given === "object" && given !== null ? given : {}) as Record<string, unknown>;
      const listOk = (v: unknown): v is string[] => v === undefined || (Array.isArray(v) && v.every((x) => typeof x === "string"));
      if (!listOk(g["node_ids"]) || !listOk(g["link_ids"])) return send(422, { detail: [{ type: "list_type", loc: ["body", "node_ids"], msg: "Input should be a valid list" }] });
      const body = { node_ids: (g["node_ids"] as string[] | undefined) ?? [], link_ids: (g["link_ids"] as string[] | undefined) ?? [] };
      options.add_calls?.push(body);
      if (options.add_answer) return send(options.add_answer.status, options.add_answer.body);
      // As `WorkingSetService.add_by_ids` counts (the review of FC1 part 3, S2): `not_shown` is every distinct id asked, nodes and links,
      // less the nodes it seeded (each it can read) and the links it kept (each it can read, with both ends read and on the graph after).
      const held = options.members?.[caseId] ?? { nodes: [], edges: [] };
      const onGraph = new Set((held.nodes as { id: string }[]).map((n) => n.id));
      const unreadable = new Set(options.add_unreadable ?? []);
      const world = new Map<string, unknown>();
      const links = new Map<string, { source: string; target: string }>();
      // R201: the items the case's ranking holds are the case's too; one hidden from the reader is not added (as the adapter reads it).
      const rankHidden = new Set(options.most_connected_hidden ?? []);
      for (const ranked of options.most_connected?.[caseId] ?? []) {
        const n = ranked.node as { id: string };
        if (!unreadable.has(n.id) && !rankHidden.has(n.id)) world.set(n.id, n);
      }
      for (const route of Object.values(options.paths ?? {})) {
        for (const p of route as { nodes: { id: string }[]; edges: { id: string; source: string; target: string }[] }[]) {
          for (const n of p.nodes) if (!unreadable.has(n.id)) world.set(n.id, n);
          for (const e of p.edges) if (!unreadable.has(e.id)) links.set(e.id, e);
        }
      }
      const nodeIds = [...new Set(body.node_ids)];
      const seeded = nodeIds.filter((id) => world.has(id));
      const after = new Set([...onGraph, ...seeded]);
      const linkIds = [...new Set(body.link_ids)];
      const kept = linkIds.filter((id) => {
        const l = links.get(id);
        return l !== undefined && after.has(l.source) && after.has(l.target);
      });
      const added = seeded.filter((id) => !onGraph.has(id));
      const notShown = nodeIds.length + linkIds.length - seeded.length - kept.length;
      return send(200, { outcome: { delta: { seq: 2, op: "add", nodes: added.map((id) => world.get(id)), edges: [] }, links_among: "not_asked" }, not_shown: notShown });
    }
    const analyseRoute = /^\/v1\/investigations\/([^/]+)\/(working-set\/members|paths|questions|explore\/most-connected)$/.exec(path);
    if (analyseRoute) {
      const caseId = analyseRoute[1] as string;
      const route = analyseRoute[2] as string;
      if (route === "working-set/members" && method !== "GET") return send(405, { detail: "Method Not Allowed" });
      if (route === "paths" && method !== "POST") return send(405, { detail: "Method Not Allowed" });
      if (route === "questions" && method !== "GET") return send(405, { detail: "Method Not Allowed" });
      if (route === "explore/most-connected" && method !== "GET") return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (reader === undefined) return;
      if (!reader.rights.includes("investigate")) return send(403, rightRefusal("investigate"));
      const found = cases.find((c) => c.id === caseId);
      if (!found || found.owning_unit !== reader.unit || levelOf(reader, found) === undefined) return send(404, NOT_FOUND_CASE);
      if (route === "working-set/members") return canned(options.members_answer, false, () => send(200, options.members?.[caseId] ?? { nodes: [], edges: [] }));
      if (route === "questions") return canned(options.questions_answer, false, () => send(200, options.questions?.[caseId] ?? []));
      if (route === "explore/most-connected") {
        const query = new URL(url, "http://fake").searchParams;
        options.most_connected_calls?.push(`${path}?${query.toString()}`);
        const limit = Number(query.get("limit") ?? "10");
        const offset = Number(query.get("offset") ?? "0");
        const unreadable = new Set(options.most_connected_hidden ?? []);
        const ranked = (options.most_connected?.[caseId] ?? []).filter((r) => !unreadable.has((r.node as { id: string }).id));
        return send(200, { nodes: ranked.slice(offset, offset + limit), total: ranked.length, offset, computed_at: null });
      }
      if (options.paths_answer) return send(options.paths_answer.status, options.paths_answer.body);
      let given: unknown;
      try {
        given = JSON.parse(sent);
      } catch {
        return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0], msg: "JSON decode error", input: {} }] });
      }
      const g = (typeof given === "object" && given !== null ? given : {}) as Record<string, unknown>;
      const hops = g["max_hops"] ?? 6;
      const k = g["k"] ?? 1;
      if (typeof g["source"] !== "string" || typeof g["target"] !== "string") return send(422, { detail: [{ type: "missing", loc: ["body", typeof g["source"] !== "string" ? "source" : "target"], msg: "Field required" }] });
      if (typeof hops !== "number" || !Number.isInteger(hops) || hops < 1 || hops > 8) return send(422, { detail: [{ type: "less_than_equal", loc: ["body", "max_hops"], msg: "Input should be less than or equal to 8" }] });
      if (typeof k !== "number" || !Number.isInteger(k) || k < 1 || k > 10) return send(422, { detail: [{ type: "less_than_equal", loc: ["body", "k"], msg: "Input should be less than or equal to 10" }] });
      options.paths_calls?.push(sent);
      const routes = (options.paths?.[`${g["source"]}>${g["target"]}`] ?? []).filter((p) => (p as { length: number }).length <= hops).slice(0, k);
      return send(200, routes);
    }
    // The saved views' routes (slice GR1d), in the real routes' order: router, bearer, right, the case's gate, the body, the view.
    const viewsRoute = /^\/v1\/investigations\/([^/]+)\/views(?:\/([^/]+)(\/share)?)?$/.exec(path);
    if (viewsRoute) {
      const caseId = viewsRoute[1] as string;
      const viewId = viewsRoute[2];
      const route = viewId === undefined ? "views" : viewsRoute[3] === undefined ? "view" : "share";
      const allowed: Record<string, string[]> = { views: ["GET", "POST"], view: ["GET", "DELETE"], share: ["POST"] };
      if (!(allowed[route] as string[]).includes(method)) return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (reader === undefined) return;
      const writes = method !== "GET";
      if (writes && !reader.rights.includes("investigate")) return send(403, rightRefusal("investigate"));
      const found = cases.find((c) => c.id === caseId);
      if (!found || found.owning_unit !== reader.unit || levelOf(reader, found) === undefined) return send(404, NOT_FOUND_CASE);
      if (route === "views" && method === "GET") {
        return canned(options.views_answer, options.views_no_answer, () =>
          send(
            200,
            views
              .filter((v) => v.case_id === caseId && visibleTo(v, reader) && v.drawing !== true)
              .sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? -1 : 1) : a.created_at < b.created_at ? -1 : 1))
              .map((v) => caseViewOf(v, reader)),
          ),
        );
      }
      if (route === "views") {
        let given: unknown;
        try {
          given = JSON.parse(sent);
        } catch {
          return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0], msg: "JSON decode error", input: {} }] });
        }
        const refusal = refusalOfInput(given);
        if (refusal !== undefined) return send(422, invalid(refusal));
        if (options.write_answer) return send(options.write_answer.status, options.write_answer.body);
        const g = given as { name: string; filter?: { entity_types?: string[] | null; valid_from?: string | null; valid_to?: string | null } | null };
        madeViews += 1;
        const view: View = {
          id: "v-made-" + String(madeViews),
          case_id: caseId,
          name: g.name,
          created_by: accountOf(reader),
          created_at: new Date(Date.UTC(2026, 10, 26, 12, madeViews)).toISOString().replace(".000Z", "Z"),
          shared: false,
          ...(g.filter ? { filter: { entity_types: g.filter.entity_types ?? null, valid_from: g.filter.valid_from ?? null, valid_to: g.filter.valid_to ?? null } } : { items: [] }),
        };
        views.push(view);
        return send(201, caseViewOf(view, reader));
      }
      // One view: absent, someone else's private one and another case's alike (the store's `get`: `ViewNotFound`). The lookup has no
      // drawing filter (`case_views.py`'s `get` and `_fetch`), so a board of the reader's is shared or deleted here like any view.
      if (route === "view" && method === "GET") return send(500, { detail: "the fixture Conduit does not model opening a view" });
      const view = views.find((v) => v.id === viewId && v.case_id === caseId && visibleTo(v, reader));
      if (!view) return send(404, VIEW_NOT_FOUND);
      if (view.created_by !== accountOf(reader)) return send(403, NOT_THE_CREATOR);
      if (options.write_answer) return send(options.write_answer.status, options.write_answer.body);
      if (route === "share") {
        view.shared = true;
        return send(200, caseViewOf(view, reader));
      }
      views.splice(views.indexOf(view), 1);
      res.statusCode = 204;
      return void res.end();
    }
    // Who may be the Author (the access pages review M1), in the real route's order: router, bearer, `work_cases`, the case's gate
    // (Author), then each enabled person of the case's unit holding `work_cases`, by name, but its Author: an id apart from a name.
    const candidatesRoute = /^\/v1\/investigations\/([^/]+)\/author-candidates$/.exec(path);
    if (candidatesRoute) {
      if (method !== "GET") return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (reader === undefined) return;
      if (!reader.rights.includes("work_cases")) return send(403, rightRefusal("work_cases"));
      const found = cases.find((c) => c.id === candidatesRoute[1]);
      const level = found ? reader.levels[found.id] : undefined;
      if (!found || found.owning_unit !== reader.unit || level === undefined) return send(404, NOT_FOUND_CASE);
      if (level !== "author") return send(403, { detail: "author access is needed on this case" });
      const authors = new Set(found.access?.authors ?? []);
      const offered = (options.people ?? [])
        .filter((p) => p.enabled && p.unit === found.owning_unit && p.works_cases && !authors.has(p.id))
        .map((p) => ({ id: p.id, name: p.name ?? p.id }))
        .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      return send(200, offered);
    }
    // Hand over (R90), in the real route's order: router, bearer, `work_cases`, the case's gate (Author), the home case, who may be the
    // Author, then the change.
    const handRoute = /^\/v1\/investigations\/([^/]+)\/author\/([^/]+)$/.exec(path);
    if (handRoute) {
      if (method !== "PUT") return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (reader === undefined) return;
      if (!reader.rights.includes("work_cases")) return send(403, rightRefusal("work_cases"));
      const found = cases.find((c) => c.id === handRoute[1]);
      const level = found ? levelOf(reader, found) : undefined;
      if (!found || found.owning_unit !== reader.unit || level === undefined) return send(404, NOT_FOUND_CASE);
      if (level !== "author") return send(403, { detail: "author access is needed on this case" });
      if (found.home_of !== undefined) return send(409, { detail: { error: "home_case_kept", message: "this is its dataset's home case, whose Authors are the dataset's owners: they change in Admin › Datasets" } });
      const account = decodeURIComponent(handRoute[2] as string);
      const person = (options.people ?? []).find((p) => p.id === account);
      if (person === undefined || !person.enabled || person.unit !== found.owning_unit || !person.works_cases) {
        return send(409, { detail: { error: "cannot_be_the_author", message: `${account} can't be this case's Author: its Author is an Analyst in ${found.owning_unit} who can sign in` } });
      }
      return canned(options.hand_answer, undefined, () => {
        const before = [...(found.access?.authors ?? [])].sort();
        const history = found.access?.history ?? [];
        found.access = { ...(found.access ?? { authors: [] }), authors: [account], history: [...history, { changed_at: "2026-12-05T12:00:00Z", changed_by: accountOf(reader), action: "hand_over", subject: account, level: "author" }] };
        // The one handing over keeps working it through their role (`levelOf`): their `author` entry for this case ends with the grant.
        const { [found.id]: _ended, ...kept } = reader.levels;
        reader.levels = kept;
        send(200, { author: account, before });
      });
    }
    // The settings page's reads (slice GR1f1; R90), in the real routes' order: router, bearer, the right (a change of datasets alone,
    // before the case's gate), the case's gate, then the answer.
    const settingsRoute = /^\/v1\/investigations\/([^/]+)\/(datasets|access|access\/history)$/.exec(path);
    if (settingsRoute) {
      const caseId = settingsRoute[1] as string;
      const route = settingsRoute[2] as "datasets" | "access" | "access/history";
      if (method !== "GET" && !(method === "PUT" && route === "datasets")) return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (reader === undefined) return;
      if (method === "PUT" && !reader.rights.includes("work_cases")) return send(403, rightRefusal("work_cases"));
      const found = cases.find((c) => c.id === caseId);
      const level = found ? levelOf(reader, found) : undefined;
      if (!found || found.owning_unit !== reader.unit || level === undefined) return send(404, NOT_FOUND_CASE);
      if (method === "PUT" && level !== "author") return send(403, { detail: "this needs the author level on the case" });
      if (method === "PUT") {
        let given: unknown;
        try {
          given = JSON.parse(sent);
        } catch {
          return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0], msg: "JSON decode error", input: {} }] });
        }
        const ids = typeof given === "object" && given !== null && !Array.isArray(given) ? (given as Record<string, unknown>)["dataset_ids"] : undefined;
        if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 || !(ids as unknown[]).every((id) => typeof id === "string")) {
          return send(422, { detail: [{ type: "list_type", loc: ["body", "dataset_ids"], msg: "Input should be a list of 1 to 100 strings", input: ids ?? null }] });
        }
        // The home case first, before anything is written.
        if (found.home_of !== undefined && !(ids.length === 1 && ids[0] === found.home_of)) {
          return send(409, { detail: { error: "home_case_kept", message: "this is its dataset's home case, which holds the dataset's reports, alerts and promotion reviews, so it keeps reading its dataset while the dataset exists" } });
        }
        const one = [...new Set(ids as string[])];
        const chosen = one.length === 1 ? datasets.find((d) => d.id === one[0] && d.owning_unit === reader.unit && (d.kind ?? "source") !== "drawn" && d.kind !== "analyst_layer") : undefined;
        if (chosen === undefined) return send(422, DATASET_REFUSED);
        return canned(options.change_answer, options.change_no_answer, () => {
          const changed: Case = { ...found, datasets: [{ id: chosen.id, name: chosen.name, kind: chosen.kind ?? "source", members: chosen.members ?? [] }] };
          cases[cases.indexOf(found)] = changed;
          send(200, changed.datasets.map((d) => datasetOf({ ...d, owning_unit: changed.owning_unit })));
        });
      }
      if (route === "datasets") {
        return canned(options.case_datasets_answer, options.case_datasets_no_answer, () =>
          send(200, reader.rights.length === 0 ? [] : found.datasets.map((d) => datasetOf({ ...d, owning_unit: found.owning_unit }))),
        );
      }
      if (route === "access/history") return canned(options.history_answer_access, undefined, () => send(200, [...(found.access?.history ?? [])]));
      return canned(options.access_answer, options.access_no_answer, () => send(200, accessOf(found, level, reader)));
    }
    // The router answers first, as FastAPI's does.
    if (/^\/v1\/investigations\/[^/]+\/.+$/.test(path) && !/^\/v1\/investigations\/[^/]+\/(?:brief|history(?:\/[^/]+)?)$/.test(path)) {
      return send(500, { detail: "the fixture Conduit does not model this route of a case" });
    }
    const match = /^\/v1\/investigations(?:\/([^/]+)(\/brief|\/history(\/[^/]+)?)?)?$/.exec(path);
    if (!match) return send(404, { detail: "Not Found" });
    const id = match[1];
    const route = id === undefined ? "list" : match[2] === undefined ? "case" : match[2] === "/brief" ? "brief" : match[3] === undefined ? "history" : "restore";
    const methods: Record<string, string[]> = { list: ["GET", "POST"], case: ["GET", "PATCH", "DELETE"], brief: ["GET"], history: ["GET"], restore: ["POST"] };
    if (!(methods[route] as string[]).includes(method)) return send(405, { detail: "Method Not Allowed" });
    const reader = bearerOf();
    if (!reader) return;
    // A route-level right, before the case's gate.
    const right = route === "brief" || route === "history" || route === "restore" ? "investigate" : route === "list" && method === "POST" ? "create_case" : method === "PATCH" ? "work_cases" : method === "DELETE" ? "remove_case" : undefined;
    if (right !== undefined && !reader.rights.includes(right)) return send(403, rightRefusal(right));
    if (route === "list") {
      if (method === "POST") {
        return canned(options.create_answer, options.create_no_answer, () => {
          let json: unknown;
          try {
            json = JSON.parse(sent);
          } catch {
            return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0] }] });
          }
          if (!/^application\/json\b/.test(String(req.headers["content-type"]))) return send(422, { detail: [{ type: "model_attributes_type", loc: ["body"] }] });
          const read = bodyOf(json);
          if ("wrong" in read) return send(422, { detail: read.wrong });
          create(reader, read.body, send);
        });
      }
      // `q`, as the real route takes it (0.7.5 group 4; `services/api/app.py` `_case_search_words`): named once, 1 to 200 characters once
      // trimmed, else 422 `q_refused`; it narrows the reader's own list by name, letter case aside, and never widens it (rule 15: the
      // fixture filters and refuses as the route does, so a page that sent it wrongly, or narrowed on its own, is seen).
      const asked = new URLSearchParams(url.split("?")[1] ?? "").getAll("q");
      const words = asked.length === 1 ? (asked[0] as string).trim() : "";
      if (asked.length > 0 && (asked.length !== 1 || words === "" || (asked[0] as string).length > 200)) {
        return send(422, { detail: { error: "q_refused", detail: "q is named once, 1 to 200 characters." } });
      }
      const wanted = words.toLowerCase();
      return canned(options.list_answer, options.list_no_answer, () =>
        send(
          200,
          cases
            .filter((c) => levelOf(reader, c) !== undefined)
            .filter((c) => wanted === "" || c.name.toLowerCase().includes(wanted))
            .map((c) => listingOf(c, reader)),
        ),
      );
    }
    // The case's gate: no such case, another unit, no level: one 404.
    const found = cases.find((c) => c.id === id);
    const level = found ? levelOf(reader, found) : undefined;
    if (!found || found.owning_unit !== reader.unit || level === undefined) return send(404, NOT_FOUND_CASE);
    const needed: Level = method === "GET" ? "viewer" : route === "restore" ? "editor" : "author";
    if (RANK[level] < RANK[needed]) return send(403, { detail: `this needs the ${needed} level on the case` });
    if (route === "restore") {
      const step = historyOf(found).find((s) => s.id === match[3]?.slice(1));
      if (step === undefined) return send(404, { error: "history_step_not_found" });
      if (step["restorable"] !== true) return send(409, { detail: { error: "step_not_restorable" } });
      return canned(options.restore_answer, options.restore_no_answer, () => send(200, { seq: (found.history ?? []).length + 1, op: "snapshot", nodes: [], edges: [], withheld: null }));
    }
    if (method === "PATCH" && route === "case") {
      // `CaseChangeInput`: a name, stripped, not empty (FastAPI's 422 otherwise); then the rename is kept.
      let given: unknown;
      try {
        given = JSON.parse(sent);
      } catch {
        return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0] }] });
      }
      const name = typeof given === "object" && given !== null ? (given as Record<string, unknown>)["name"] : undefined;
      if (typeof name !== "string" || name.trim() === "") return send(422, { detail: [{ type: "value_error", loc: ["body", "name"], msg: "Value error, a case needs a name" }] });
      return canned(options.rename_answer, undefined, () => {
        const renamed: Case = { ...found, name: name.trim() };
        cases[cases.indexOf(found)] = renamed;
        const history = renamed.access?.history ?? [];
        renamed.access = { ...(renamed.access ?? { authors: [] }), history: [...history, { changed_at: "2026-12-05T12:00:00Z", changed_by: accountOf(reader), action: "rename", subject: name.trim(), level: null }] };
        send(200, investigationOf(renamed));
      });
    }
    if (method !== "GET") return send(500, { detail: "the fixture Conduit does not model a successful write" });
    if (route === "case") return canned(options.case_answer, options.case_no_answer, () => send(200, investigationOf(found)));
    if (route === "history") return canned(options.history_answer, options.history_no_answer, () => send(200, historyOf(found)));
    return canned(options.brief_answer, options.brief_no_answer, () => send(200, briefOf(found, reader)));
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    cases,
    datasets,
    views,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
