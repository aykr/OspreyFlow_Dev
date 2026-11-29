/**
 * A fake Conduit for the Studio pages' tests (slice IS5a): a real HTTP server on a free port that RECORDS every call and
 * REFUSES what the real Conduit refuses (rule 15: a fake that only grants proves the page agrees with our hopes).
 *
 * What it refuses, as `services/api/app.py` does:
 *  - every `/v1` route: no `Authorization: Bearer`, or a bearer it does not know, is 401 `{"detail": ...}`; a token in the
 *    query is ignored, so refused as missing;
 *  - a dataset or a case the person's own cases do not read is 404 `{"detail": "Not Found"}`, whatever the person's rights
 *    (the Conduit answers a thing a person may not see exactly as one that does not exist);
 *  - the recipe registry (`GET /v1/investigations/{id}/ingest/recipe-registry`) answers only what the case's datasets reach, as the
 *    real route's `reach_clause` does (`services/api/dataset_scope.py`): a recipe whose `dataset_id` is one of the case's datasets,
 *    or none (made before the datasets were stamped); never another dataset's. `registryScope: "none"` models a Conduit that did
 *    not, to show the page keeps its own filter (slice IS3);
 *  - the readiness strip's three reads need a right each, checked before the case or the dataset (a route's dependency runs
 *    before its handler): the pipelines `edit_pipelines`, a pipeline's runs `run_pipelines`, a dataset's sources
 *    `add_ingest_files`; 403 `{"detail": "Missing right: ..."}`, which the page must never show;
 *  - the release routes need rights: export `edit_target_model` and `publish_pipelines`, import `edit_target_model` and
 *    `edit_pipelines`: 403 `{"detail": ...}` with the right named, which the page must never show;
 *  - the release routes' parameters: `name` and `version` are required (FastAPI's own 422, `detail` a list); the name is a
 *    Kubernetes name; `dry_run` is `true` or `false`; `replace_own_draft` is a whole number; the body is JSON with `files`
 *    an object of text (422, `detail` a list);
 *  - an import into a composite or a drawn dataset is 409 with a string `detail` (`composite_read_only`, `drawn_not_loaded`),
 *    after the rights; the export has no such refusal;
 *  - the export's `name` is 1 to 253 characters and `version` 1 to 64: more or fewer is FastAPI's 422, `detail` a list;
 *  - an import with no `release.yaml` is 422 with the plan's `refused` words, as a refused plan comes back;
 *  - the domain model's routes (`/v1/datasets/{id}/model`, slice IS2a), in the order the real ones run: the right
 *    `edit_target_model` first (403 `{"detail": "Missing right: ..."}`), then the dataset (404 `{"detail": "Not Found"}`, the same
 *    for one the person's cases do not read and one that does not exist), then the body. `PUT` and `DELETE` on the draft need
 *    `expected_version` (a whole number of 1 or more; FastAPI's own 422, `detail` a list), and a body with a field the schema does
 *    not have is refused (`extra=forbid`); then the store's own refusals, 409 `{"error": "model_refused", "detail": words}`: no
 *    draft to save, a draft someone else opened (the words name who holds it and none of its content) and a version the draft is
 *    no longer (the store's words, "read it again"). The creator check runs before the version check, as the store's does;
 *  - a dataset's run order (`/v1/datasets/{id}/run-order`, slice IS6a), in the order the real routes run: the right
 *    `edit_pipelines` first (403 `{"detail": "Missing right: ..."}`), then the dataset (404, the same for one the person's cases do not
 *    read and one that does not exist), then the body: `expected_version` is a whole number of 0 or more (FastAPI's 422, `detail` a
 *    list; a string, a decimal or a flag is not one), `entries` a list, a field the schema does not have refused, a pipeline given
 *    twice refused; then the store's own refusals: a pipeline that is not one of the person's own pipelines of this dataset (or is a
 *    previous version) is 422 `run_order_refused` in one set of words whatever the reason, a cycle among the links is 422
 *    `run_order_cycle` naming the pipelines in it by label, and a number that is not the stored one is 409 `run_order_refused`
 *    (the store's words, "read it again"). A read shows only the links among the pipelines the person may see, and no entry left
 *    with none (the real `view_of`);
 *  - a whole-dataset load (slices IS6b1 and IS6b2), in the order the real routes run. The start
 *    (`POST /v1/investigations/{case}/datasets/{dataset}/loads`): `run_pipelines` first (403 `{"detail": {"error": "right_required"}}`),
 *    then the case (404, as for one that does not exist; 403 at viewer level), then the dataset must be one the case reads (404
 *    `{"detail": "not_found"}`, the same for one that does not exist), then the body (`expected_order_version`, a whole number of 0
 *    or more and nothing else: FastAPI's 422, `detail` a list), then the stored order's number (409 `run_order_refused`, "read it
 *    again before loading the dataset"), then any refusal a test plants (`nextLoadRefusal`: the one hidden-pipeline sentence, a
 *    cycle, a load already running, as the real start answers them); then 202 `{load_id, status: "running"}`. The reads
 *    (`GET /v1/datasets/{dataset}/loads` and `…/loads/{id}`): `edit_pipelines` first (403), then the dataset (404 `not_found`), then
 *    `limit` (1 to 50, else 422) and `before` (a cursor the list gave, else 422); a load hidden from the reader (`hiddenFrom`) is not
 *    in the list, moves no cursor, and by its id is the same 404 as one that does not exist.
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface CaseRow {
  id: string;
  name: string;
  level: "viewer" | "editor" | "author";
  created_at: string;
  created_by: string;
  domains?: string[];
  datasets?: string[];
  dataset_ids?: string[];
}

export interface Person {
  /** The bearer this person's sessions carry. */
  token: string;
  /** The principal id the Conduit resolves for them (`GET /v1/me`); a draft's creator is this. */
  id?: string;
  rights: string[];
  /** The role ids the Conduit resolved for this person (`GET /v1/me`). */
  roles?: string[];
  cases: CaseRow[];
  /** The proposals the Conduit counts for this person, as it counted them (never above their clearance). */
  proposals?: { dataset_id: string; dataset_name: string; to_decide: number }[];
  pipelines?: Record<string, unknown>[];
  runs?: Record<string, unknown[]>;
  sources?: Record<string, unknown>[];
  /** The version of this person's own in-progress model draft: an import refuses to replace it until confirmed. */
  ownDraft?: number;
  /**
   * Datasets the person's cases list but the Conduit will no longer open for them (their access changed since the list was
   * read): its dataset routes answer 404 for these, exactly as for a dataset that does not exist.
   */
  datasetsDenied?: string[];
  /**
   * Cases the person's list names but the Conduit will no longer open for them: the registry answers 404 for these, as
   * for a case that does not exist (slice IS3).
   */
  casesDenied?: string[];
  /** `"none"`: the registry answers every recipe the person holds, whatever the case's datasets (a fault the page must survive). */
  registryScope?: "case" | "none";
  /**
   * `"none"`: the run-order read answers every link it holds, whoever may see its pipelines (a fault the page must survive: it
   * keeps its own filter and names nothing the table does not hold; slice IS6a). The real route answers the reader's own.
   */
  orderScope?: "reader" | "none";
  /** Published pipelines the export left out as marked above what the person may view. */
  leftOut?: number;
  /**
   * What kind of dataset the person's case loads into, when it is not an ordinary one: the real import route refuses a
   * composite (`composite_read_only`) and a drawn dataset (`drawn_not_loaded`) with a 409 whose `detail` is words, after the
   * dataset's own gate and the rights (`refuse_loading_a_composite`, `services/api/app.py`).
   */
  datasetKind?: "composite" | "drawn";
}

/** The words the real Conduit sends with those 409s, as `dataset_scope.py` and `app.py` word them (the composite named: past the gate). */
export const COMPOSITE_WORDS = "This is the composite “Harbour prison extract (synthetic)”, which is read-only for now: do this in a case that reads that dataset.";
export const DRAWN_WORDS =
  "a drawn dataset is drawn on its board, not loaded: nothing is loaded or run into it, and it reaches another dataset by being merged into it";

/** One version of a dataset's domain model, as the Conduit serialises it (`TargetModel`). */
export interface FakeModel {
  dataset_id: string;
  version: number;
  state: "draft" | "live" | "previous";
  packs: Record<string, number>;
  extensions: Record<string, unknown>[];
  reference_lists: string[];
  created_at: string;
  created_by: string;
  made_live_at: string | null;
  made_live_by: string | null;
  reverted_from: number | null;
  /** The draft's revision: changes on every save and is never one a draft had before (`TargetModel.revision`). */
  revision: string;
}

/** A dataset's stored run order: the saved version, who and when, and every link, whoever may see it (`StoredRunOrder`). */
export interface FakeOrder {
  version: number;
  saved_by: string;
  saved_at: string;
  runs_after: Record<string, string[]>;
}

/** The words the real store gives (`services/api/dataset_run_order.py`), copied so a change there is a change here. */
export const ORDER_WORDS = {
  stale: (meant: number, now: number, by: string, saved: string) =>
    now === 0
      ? `you meant version ${meant} of the run order, but none has been saved (it is now version 0): read it again before changing it`
      : `you meant version ${meant} of the run order, but it is now version ${now}, saved by ${by} on ${saved}: read it again before changing it`,
  notThisDatasets:
    "This order names a pipeline that is not one of this dataset's pipelines. Reload the page and set the order again.",
  cycle: (labels: string[]) =>
    `This order cannot be saved: each of these pipelines would run after itself, directly or through the others: ${labels.map((l) => `“${l}”`).join(", ")}. Remove one of the links between them.`,
};

/** Every pipeline that is in a cycle of the links (a component of two or more, or one that links to itself). */
export function inACycle(links: Record<string, string[]>): Set<string> {
  const nodes = new Set<string>(Object.keys(links));
  for (const after of Object.values(links)) for (const q of after) nodes.add(q);
  const reach = (from: string): Set<string> => {
    const seen = new Set<string>();
    const todo = [...(links[from] ?? [])];
    while (todo.length > 0) {
      const next = todo.pop() as string;
      if (seen.has(next)) continue;
      seen.add(next);
      todo.push(...(links[next] ?? []));
    }
    return seen;
  };
  return new Set([...nodes].filter((n) => reach(n).has(n)));
}

/** A dataset's live version and open draft, either of which may be none. */
export interface FakeModelState {
  live: FakeModel | null;
  draft: FakeModel | null;
}

/** The words the store gives (`services/api/target_models.py`), copied so a change there is a change here. */
export const MODEL_WORDS = {
  second: (version: number) => `this dataset already has a draft, version ${version}: save or discard it first`,
  noDraftToSave: "there is no draft to save: open one first",
  noDraftToDiscard: "there is no draft to discard",
  notCreator: (version: number, by: string, opened: string) =>
    `the domain model has an in-progress draft (version ${version}) by ${by}, opened ${opened}: only ${by} can save into, replace or discard it. Ask ${by} to make it live or discard it in Studio › Model, then open your own`,
  stale: (meant: number, now: number, opened: string) =>
    `you meant your draft's version ${meant}, but your draft is now version ${now}, opened ${opened}: read it again before changing it`,
  /** The same version, but the draft was saved again or discarded and opened again since the copy was read. */
  outOfDate: (version: number, opened: string) =>
    `your copy of the draft (version ${version}, opened ${opened}) is out of date: the draft was saved again, or discarded and opened again, since you read it: read it again before changing it`,
};

let revisions = 0;
/** A revision the draft has not had before, as the store makes one (a random token there, a counter here). */
export const freshRevision = (): string => `rev-${++revisions}`;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** `%d %B %Y at %H:%M UTC`, as the store words a draft's opening. */
export function openedWords(iso: string): string {
  const at = new Date(iso);
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${two(at.getUTCDate())} ${MONTHS[at.getUTCMonth()] as string} ${at.getUTCFullYear()} at ${two(at.getUTCHours())}:${two(at.getUTCMinutes())} UTC`;
}

/** A load the fake holds: its dataset, the report the real read would answer, and the people it is hidden from (by token). */
export interface FakeLoad {
  dataset: string;
  report: Record<string, unknown>;
  hiddenFrom: Set<string>;
}

/** IS6b1's refusals of a start, as the real start answers them. */
export const LOAD_REFUSALS = {
  hidden: {
    status: 409,
    error: "dataset_load_refused",
    detail: "This dataset cannot be loaded as a whole by you. Its run order depends on work you cannot start. Ask the people who manage the dataset.",
  },
  cycle: {
    status: 422,
    error: "run_order_cycle",
    detail: "This order cannot be saved: each of these pipelines would run after itself, directly or through the others: “Deliveries”, “Orders”. Remove one of the links between them.",
  },
  running: {
    status: 409,
    error: "dataset_load_running",
    detail: "This dataset is already being loaded: ash started a load of your unit's pipelines on 29 November 2026 at 09:00 UTC. Wait for it to finish, then load it again.",
  },
} as const;

export interface Seen {
  method: string;
  /** The request target as it reached the fake. */
  url: string;
  path: string;
  query: URLSearchParams;
  headers: IncomingHttpHeaders;
  rawHeaders: string[];
  body: string;
}

export interface FakeConduit {
  url: string;
  calls: Seen[];
  /** SE8c's sign-in and sign-out reports (`POST /v1/session-events`): the page service's own, never a page's ask, so kept apart from `calls`. */
  sessionEvents: Seen[];
  /** What the fake wrote as imported (dry_run=false), by dataset. */
  written: { dataset: string; files: Record<string, string>; replace: string | null }[];
  /** A route's path fragment that answers 500, to model a failing read. */
  failing: Set<string>;
  /** A next real import answers 422 with these words (a draft someone opened since the check). */
  refuseNextWrite: string[] | undefined;
  /** Each dataset's domain model (slice IS2a), which the model routes read and change: a test seeds it and reads it back. */
  models: Map<string, FakeModelState>;
  /** A model route's next answer is this 409 `model_refused` detail instead of the real rule's (to plant words the page must not trust). */
  nextModelRefusal: string | undefined;
  /** A model route's next answer is a 409 that is not the store's (`error` is another code): words the page must not show. */
  nextOtherConflict: string | undefined;
  /** Each dataset's stored run order (slice IS6a), which the run-order routes read and change: a test seeds it and reads it back. */
  orders: Map<string, FakeOrder>;
  /** The next save of a run order answers 500, once (a failing store). */
  failNextOrderSave: boolean;
  /** Each whole-dataset load the fake holds, by id, in the order they were made (IS6b1, IS6b2). */
  loads: Map<string, FakeLoad>;
  /** The next start is refused so (IS6b1's refusals), once. */
  nextLoadRefusal: { status: number; error: string; detail: string } | undefined;
  people: Map<string, Person>;
  stop(): Promise<void>;
}

export const EXPORT_FILES = {
  "release.yaml": "apiVersion: ospreyflow.io/v1\n",
  "model.yaml": "packs: {}\n",
  "pipelines/visits.yaml": "name: visits\n",
};
const K8S_NAME = /^[a-z0-9][a-z0-9.-]*$/;

function read(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

const missing = (where: string[]): unknown => ({
  detail: where.map((field) => ({ type: "missing", loc: ["query", field], msg: "Field required" })),
});

export async function fakeConduit(people: Person[]): Promise<FakeConduit> {
  const fake: FakeConduit = {
    url: "",
    calls: [],
    sessionEvents: [],
    written: [],
    failing: new Set(),
    refuseNextWrite: undefined,
    models: new Map(),
    nextModelRefusal: undefined,
    nextOtherConflict: undefined,
    orders: new Map(),
    failNextOrderSave: false,
    loads: new Map(),
    nextLoadRefusal: undefined,
    people: new Map(people.map((p) => [p.token, p])),
    stop: () => new Promise((resolve) => server.close(() => resolve())),
  };

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const target = new URL(req.url ?? "/", "http://conduit.test");
    const body = await read(req);
    const seen: Seen = {
      method: req.method ?? "GET",
      url: req.url ?? "",
      path: target.pathname,
      query: target.searchParams,
      headers: req.headers,
      rawHeaders: req.rawHeaders,
      body,
    };
    const reported = req.method === "POST" && target.pathname === "/v1/session-events";
    (reported ? fake.sessionEvents : fake.calls).push(seen);
    const header = req.headers["authorization"];
    const bearer = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const person = bearer === undefined ? undefined : fake.people.get(bearer);
    if (!person) {
      json(res, 401, { detail: "Not authenticated" });
      return;
    }
    if (reported) {
      res.writeHead(204);
      res.end();
      return;
    }
    for (const fragment of fake.failing) {
      if (target.pathname.includes(fragment)) {
        json(res, 500, { detail: "Internal Server Error" });
        return;
      }
    }
    const path = target.pathname;
    const method = req.method ?? "GET";
    const visibleCase = (id: string): CaseRow | undefined => person.cases.find((c) => c.id === id);
    const visibleDataset = (id: string): boolean =>
      !(person.datasetsDenied ?? []).includes(id) && person.cases.some((c) => c.dataset_ids?.includes(id));
    const has = (...rights: string[]): boolean => rights.every((r) => person.rights.includes(r));

    if (path === "/v1/me" && method === "GET") {
      return json(res, 200, { id: person.id ?? "analyst-1", clearance: "OFFICIAL", org_unit: "unit-1", roles: person.roles ?? [], receivable_handling_codes: [] });
    }
    if (path === "/v1/me/rights" && method === "GET") return json(res, 200, { rights: [...person.rights].sort() });
    if (path === "/v1/investigations" && method === "GET") return json(res, 200, person.cases);
    if (path === "/v1/me/needs-you" && method === "GET") {
      return json(res, 200, {
        promotions_overdue: [],
        proposals: person.proposals ?? [],
        schedule_notices: [],
        schedule_notices_total: 0,
      });
    }
    let found = /^\/v1\/investigations\/([^/]+)\/ingest\/recipe-registry$/.exec(path);
    if (found && method === "GET") {
      // The right first: the real route's dependency runs before its handler, so a person without it learns nothing of the case.
      if (!has("edit_pipelines")) return json(res, 403, { detail: "Missing right: edit_pipelines" });
      const opened = visibleCase(decodeURIComponent(found[1] as string));
      if (!opened || (person.casesDenied ?? []).includes(opened.id)) return json(res, 404, { detail: "Not Found" });
      const reach = new Set(opened.dataset_ids ?? []);
      const recipes = person.pipelines ?? [];
      return json(
        res,
        200,
        (person.registryScope ?? "case") === "none"
          ? recipes
          : recipes.filter((r) => r["dataset_id"] === undefined || r["dataset_id"] === null || reach.has(String(r["dataset_id"]))),
      );
    }
    found = /^\/v1\/investigations\/([^/]+)\/ingest\/recipes\/([^/]+)\/runs$/.exec(path);
    if (found && method === "GET") {
      if (!has("run_pipelines")) return json(res, 403, { detail: "Missing right: run_pipelines" });
      if (!visibleCase(decodeURIComponent(found[1] as string))) return json(res, 404, { detail: "Not Found" });
      return json(res, 200, person.runs?.[decodeURIComponent(found[2] as string)] ?? []);
    }
    found = /^\/v1\/datasets\/([^/]+)\/sources$/.exec(path);
    if (found && method === "GET") {
      if (!has("add_ingest_files")) return json(res, 403, { detail: "Missing right: add_ingest_files" });
      if (!visibleDataset(decodeURIComponent(found[1] as string))) return json(res, 404, { detail: "Not Found" });
      return json(res, 200, person.sources ?? []);
    }
    found = /^\/v1\/datasets\/([^/]+)\/release$/.exec(path);
    if (found && method === "GET") {
      const dataset = decodeURIComponent(found[1] as string);
      if (!visibleDataset(dataset)) return json(res, 404, { detail: "Not Found" });
      if (!has("edit_target_model", "publish_pipelines")) {
        return json(res, 403, { detail: "Missing right: edit_target_model, publish_pipelines" });
      }
      const name = target.searchParams.get("name");
      const version = target.searchParams.get("version");
      const absent = [name === null ? "name" : "", version === null ? "version" : ""].filter(Boolean);
      if (absent.length > 0) return json(res, 422, missing(absent));
      if ((name as string).length < 1 || (name as string).length > 253 || (version as string).length < 1 || (version as string).length > 64) {
        return json(res, 422, {
          detail: [{ type: "string_too_long", loc: ["query", (name as string).length > 253 ? "name" : "version"], msg: "String should have at most 253 characters" }],
        });
      }
      if (!K8S_NAME.test(name as string)) {
        return json(res, 422, { error: "release_refused", problems: [`the release name "${name}" is not a name Kubernetes takes`] });
      }
      return json(res, 200, { files: EXPORT_FILES, left_out: person.leftOut ?? 0 });
    }
    found = /^\/v1\/datasets\/([^/]+)\/release\/import$/.exec(path);
    if (found && method === "POST") {
      const dataset = decodeURIComponent(found[1] as string);
      if (!visibleDataset(dataset)) return json(res, 404, { detail: "Not Found" });
      if (!has("edit_target_model", "edit_pipelines")) {
        return json(res, 403, { detail: "Missing right: edit_target_model, edit_pipelines" });
      }
      if (person.datasetKind === "composite") {
        return json(res, 409, { error: "composite_read_only", detail: COMPOSITE_WORDS });
      }
      if (person.datasetKind === "drawn") return json(res, 409, { error: "drawn_not_loaded", detail: DRAWN_WORDS });
      const dry = target.searchParams.get("dry_run");
      if (dry !== "true" && dry !== "false") return json(res, 422, missing(["dry_run"]));
      const replace = target.searchParams.get("replace_own_draft");
      if (replace !== null && !/^\d+$/.test(replace)) {
        return json(res, 422, { detail: [{ type: "int_parsing", loc: ["query", "replace_own_draft"], msg: "not an integer" }] });
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        parsed = undefined;
      }
      const files = (parsed as { files?: unknown } | undefined)?.files;
      if (
        typeof files !== "object" ||
        files === null ||
        Object.values(files).some((text) => typeof text !== "string")
      ) {
        return json(res, 422, { detail: [{ type: "missing", loc: ["body", "files"], msg: "Field required" }] });
      }
      const bundle = files as Record<string, string>;
      const dryRun = dry === "true";
      if (!("release.yaml" in bundle)) {
        return json(res, 422, { dry_run: dryRun, items: [], refused: ["release.yaml is missing from the folder"], missing_connections: [], notes: [] });
      }
      if (person.ownDraft !== undefined && replace !== String(person.ownDraft)) {
        return json(res, 422, {
          dry_run: dryRun,
          items: [],
          refused: [`the domain model has your own in-progress draft (version ${person.ownDraft}): importing replaces it`],
          missing_connections: [],
          notes: [],
          replaces_own_draft: true,
          own_draft_version: person.ownDraft,
        });
      }
      if (!dryRun && fake.refuseNextWrite) {
        const words = fake.refuseNextWrite;
        fake.refuseNextWrite = undefined;
        return json(res, 422, { dry_run: false, items: [], refused: words, missing_connections: [], notes: [], replaces_own_draft: false });
      }
      if (!dryRun) fake.written.push({ dataset, files: bundle, replace });
      const items: { role: string; name: string; action: string }[] = [
        { role: "pipeline", name: "Wing phone calls", action: person.ownDraft === undefined ? "new_draft" : "replaces_draft" },
      ];
      return json(res, 200, {
        dry_run: dryRun,
        items,
        refused: [],
        missing_connections: dryRun ? ["warehouse-read"] : [],
        notes: dryRun ? ["the release was made for version 1"] : [],
        replaces_own_draft: person.ownDraft !== undefined,
        ...(person.ownDraft === undefined ? {} : { own_draft_version: person.ownDraft }),
      });
    }
    found = /^\/v1\/datasets\/([^/]+)\/model(\/draft)?$/.exec(path);
    if (found && (path.endsWith("/model") ? method === "GET" : ["POST", "PUT", "DELETE"].includes(method))) {
      // The route's own dependencies, in the order the real app runs them: the right, then the dataset.
      if (!has("edit_target_model")) return json(res, 403, { detail: "Missing right: edit_target_model" });
      const dataset = decodeURIComponent(found[1] as string);
      if (!visibleDataset(dataset)) return json(res, 404, { detail: "Not Found" });
      const state = fake.models.get(dataset) ?? { live: null, draft: null };
      fake.models.set(dataset, state);
      const me = person.id ?? "analyst-1";
      if (method === "GET") return json(res, 200, { live: state.live, draft: state.draft });
      const refuse = (detail: string): void => json(res, 409, { error: "model_refused", detail });
      if (method === "POST") {
        if (state.draft) return refuse(MODEL_WORDS.second(state.draft.version));
        state.draft = {
          dataset_id: dataset,
          version: (state.live?.version ?? 0) + 1,
          state: "draft",
          packs: { ...(state.live?.packs ?? {}) },
          extensions: [...(state.live?.extensions ?? [])],
          reference_lists: [...(state.live?.reference_lists ?? [])],
          created_at: new Date().toISOString(),
          created_by: me,
          made_live_at: null,
          made_live_by: null,
          reverted_from: null,
          revision: freshRevision(),
        };
        return json(res, 201, state.draft);
      }
      let expected: number | undefined;
      let expectedRevision: string | undefined;
      let content: { packs?: unknown; extensions?: unknown; reference_lists?: unknown } = {};
      if (method === "PUT") {
        let parsed: unknown;
        try {
          parsed = JSON.parse(body);
        } catch {
          return json(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
        }
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          return json(res, 422, { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary" }] });
        }
        const given = parsed as Record<string, unknown>;
        const problems: unknown[] = [];
        for (const key of Object.keys(given)) {
          if (!["packs", "extensions", "reference_lists", "expected_version", "expected_revision"].includes(key)) {
            problems.push({ type: "extra_forbidden", loc: ["body", key], msg: "Extra inputs are not permitted" });
          }
        }
        const version = given["expected_version"];
        if (version === undefined) problems.push({ type: "missing", loc: ["body", "expected_version"], msg: "Field required" });
        else if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
          problems.push({ type: "greater_than_equal", loc: ["body", "expected_version"], msg: "Input should be a valid integer, greater than or equal to 1" });
        }
        const packs = given["packs"] ?? {};
        if (typeof packs !== "object" || packs === null || Array.isArray(packs)) {
          problems.push({ type: "dict_type", loc: ["body", "packs"], msg: "Input should be a valid dictionary" });
        } else {
          for (const [pack, pinned] of Object.entries(packs)) {
            if (!["fibo", "niem", "stix"].includes(pack)) problems.push({ type: "literal_error", loc: ["body", "packs", pack], msg: "Input should be 'fibo', 'niem' or 'stix'" });
            else if (typeof pinned !== "number" || !Number.isInteger(pinned)) problems.push({ type: "int_type", loc: ["body", "packs", pack], msg: "Input should be a valid integer" });
          }
        }
        if (given["extensions"] !== undefined && !Array.isArray(given["extensions"])) {
          problems.push({ type: "list_type", loc: ["body", "extensions"], msg: "Input should be a valid list" });
        }
        const lists = given["reference_lists"];
        if (lists !== undefined && (!Array.isArray(lists) || lists.some((id) => typeof id !== "string"))) {
          problems.push({ type: "list_type", loc: ["body", "reference_lists"], msg: "Input should be a valid list of strings" });
        }
        const revision = given["expected_revision"];
        if (revision !== undefined && revision !== null && (typeof revision !== "string" || revision === "" || revision.length > 64)) {
          problems.push({ type: "string_too_short", loc: ["body", "expected_revision"], msg: "Input should be a string of 1 to 64 characters" });
        }
        if (problems.length > 0) return json(res, 422, { detail: problems });
        expected = version as number;
        if (typeof revision === "string") expectedRevision = revision;
        content = { packs: given["packs"] ?? {}, extensions: given["extensions"] ?? [], reference_lists: given["reference_lists"] ?? [] };
      } else {
        const asked = target.searchParams.get("expected_version");
        if (asked === null) return json(res, 422, missing(["expected_version"]));
        if (!/^\d+$/.test(asked) || Number(asked) < 1) {
          return json(res, 422, { detail: [{ type: "int_parsing", loc: ["query", "expected_version"], msg: "Input should be a valid integer, greater than or equal to 1" }] });
        }
        expected = Number(asked);
        const revision = target.searchParams.get("expected_revision");
        if (revision !== null) {
          if (revision === "" || revision.length > 64) return json(res, 422, { detail: [{ type: "string_too_short", loc: ["query", "expected_revision"], msg: "Input should be a string of 1 to 64 characters" }] });
          expectedRevision = revision;
        }
      }
      const draft = state.draft;
      if (fake.nextOtherConflict !== undefined) {
        const words = fake.nextOtherConflict;
        fake.nextOtherConflict = undefined;
        return json(res, 409, { error: "owner_needed", detail: words });
      }
      if (fake.nextModelRefusal !== undefined) {
        const words = fake.nextModelRefusal;
        fake.nextModelRefusal = undefined;
        return refuse(words);
      }
      if (draft === null) return refuse(method === "PUT" ? MODEL_WORDS.noDraftToSave : MODEL_WORDS.noDraftToDiscard);
      const opened = openedWords(draft.created_at);
      // The creator first, then the version: the store's own order. The words name who holds it and none of what is in it.
      if (draft.created_by !== me) return refuse(MODEL_WORDS.notCreator(draft.version, draft.created_by, opened));
      if (expected !== draft.version) return refuse(MODEL_WORDS.stale(expected, draft.version, opened));
      // The version alone cannot tell two copies of one draft apart (a save keeps it; a discard and a new draft reuse it).
      if (expectedRevision !== undefined && expectedRevision !== draft.revision) return refuse(MODEL_WORDS.outOfDate(draft.version, opened));
      if (method === "DELETE") {
        state.draft = null;
        res.writeHead(204);
        res.end();
        return;
      }
      state.draft = { ...draft, revision: freshRevision(), packs: content.packs as Record<string, number>, extensions: content.extensions as Record<string, unknown>[], reference_lists: content.reference_lists as string[] };
      return json(res, 200, state.draft);
    }
    found = /^\/v1\/datasets\/([^/]+)\/run-order$/.exec(path);
    if (found && (method === "GET" || method === "PUT")) {
      // The route's own dependencies, in the order the real app runs them: the right, then the dataset, then the body.
      if (!has("edit_pipelines")) return json(res, 403, { detail: "Missing right: edit_pipelines" });
      const dataset = decodeURIComponent(found[1] as string);
      if (!visibleDataset(dataset)) return json(res, 404, { detail: "Not Found" });
      // The pipelines the person may see in this dataset, as `StudioRecipeStore.list_all` and `pipelines_of` give them.
      const mine = new Map<string, { label: string; deployed: boolean }>();
      for (const r of person.pipelines ?? []) {
        if (r["dataset_id"] !== dataset || r["status"] === "superseded") continue;
        mine.set(String(r["recipe_id"]), { label: String(r["label"] ?? ""), deployed: r["status"] === "published" });
      }
      const stored = fake.orders.get(dataset);
      const view = (order: FakeOrder | undefined): unknown => {
        const entries: { pipeline_id: string; runs_after: string[] }[] = [];
        for (const [pipeline, after] of Object.entries(order?.runs_after ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))) {
          const everything = person.orderScope === "none";
          if (!everything && !mine.has(pipeline)) continue;
          const kept = [...new Set(everything ? after : after.filter((q) => mine.has(q)))];
          if (kept.length > 0) entries.push({ pipeline_id: pipeline, runs_after: kept });
        }
        return order === undefined
          ? { dataset_id: dataset, version: 0, saved_by: null, saved_at: null, entries: [] }
          : { dataset_id: dataset, version: order.version, saved_by: order.saved_by, saved_at: order.saved_at, entries };
      };
      if (method === "GET") return json(res, 200, view(stored));
      if (fake.failNextOrderSave) {
        fake.failNextOrderSave = false;
        return json(res, 500, { detail: "Internal Server Error" });
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        return json(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
      }
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return json(res, 422, { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary" }] });
      }
      const given = parsed as Record<string, unknown>;
      const problems: unknown[] = [];
      for (const key of Object.keys(given)) {
        if (key !== "expected_version" && key !== "entries") problems.push({ type: "extra_forbidden", loc: ["body", key], msg: "Extra inputs are not permitted" });
      }
      const number = given["expected_version"];
      if (number === undefined) problems.push({ type: "missing", loc: ["body", "expected_version"], msg: "Field required" });
      else if (typeof number !== "number" || !Number.isInteger(number) || number < 0) {
        problems.push({ type: "greater_than_equal", loc: ["body", "expected_version"], msg: "Input should be a valid integer, greater than or equal to 0" });
      }
      const entries = given["entries"];
      const links: Record<string, string[]> = {};
      if (!Array.isArray(entries)) problems.push({ type: "list_type", loc: ["body", "entries"], msg: "Input should be a valid list" });
      else {
        for (const [i, entry] of entries.entries()) {
          const e = entry as { pipeline_id?: unknown; runs_after?: unknown } | null;
          const after = e?.runs_after ?? [];
          if (typeof e !== "object" || e === null || typeof e.pipeline_id !== "string" || e.pipeline_id === "" || !Array.isArray(after) || after.some((q) => typeof q !== "string")) {
            problems.push({ type: "value_error", loc: ["body", "entries", i], msg: "Not an entry" });
            continue;
          }
          if (e.pipeline_id in links) problems.push({ type: "value_error", loc: ["body", "entries"], msg: "Value error, entries: each pipeline is given once" });
          links[e.pipeline_id] = [...new Set(after as string[])];
        }
      }
      if (problems.length > 0) return json(res, 422, { detail: problems });
      // The store's own refusals: a name the person may not use (one set of words for every reason), then a cycle among what they see.
      const named = Object.entries(links).flatMap(([p, after]) => [p, ...after]);
      if (named.some((p) => !mine.has(p))) return json(res, 422, { error: "run_order_refused", detail: ORDER_WORDS.notThisDatasets });
      const nonEmpty = Object.fromEntries(Object.entries(links).filter(([, after]) => after.length > 0));
      const cycle = inACycle(nonEmpty);
      if (cycle.size > 0) {
        const labels = [...new Set([...cycle].map((p) => mine.get(p)?.label ?? ""))].sort((a, b) => a.localeCompare(b));
        return json(res, 422, { error: "run_order_cycle", detail: ORDER_WORDS.cycle(labels) });
      }
      const now = stored?.version ?? 0;
      if (number !== now) {
        return json(res, 409, { error: "run_order_refused", detail: ORDER_WORDS.stale(number as number, now, stored?.saved_by ?? "", stored === undefined ? "" : openedWords(stored.saved_at)) });
      }
      // What the person cannot see stays: a stored link naming a pipeline they may not see is kept as it was.
      const kept: Record<string, string[]> = {};
      for (const [p, after] of Object.entries(stored?.runs_after ?? {})) {
        const unseen = after.filter((q) => !mine.has(p) || !mine.has(q));
        if (unseen.length > 0) kept[p] = unseen;
      }
      for (const [p, after] of Object.entries(nonEmpty)) kept[p] = [...new Set([...after, ...(kept[p] ?? [])])];
      const saved: FakeOrder = { version: now + 1, saved_by: person.id ?? "analyst-1", saved_at: new Date().toISOString(), runs_after: kept };
      fake.orders.set(dataset, saved);
      return json(res, 200, view(saved));
    }
    found = /^\/v1\/investigations\/([^/]+)\/datasets\/([^/]+)\/loads$/.exec(path);
    if (found && method === "POST") {
      if (!has("run_pipelines")) return json(res, 403, { detail: { error: "right_required", right: "run_pipelines" } });
      // The real route's `NoLoadingInACompositeCase`, its next dependency (catch-up, 29 November 2026; rule 15).
      if (person.datasetKind === "composite") return json(res, 409, { error: "composite_read_only", detail: COMPOSITE_WORDS });
      if (person.datasetKind === "drawn") return json(res, 409, { error: "drawn_not_loaded", detail: DRAWN_WORDS });
      const opened = visibleCase(decodeURIComponent(found[1] as string));
      if (!opened || (person.casesDenied ?? []).includes(opened.id)) return json(res, 404, { detail: "Not Found" });
      if (opened.level === "viewer") return json(res, 403, { detail: "this action needs the editor level on the case" });
      const dataset = decodeURIComponent(found[2] as string);
      if (!(opened.dataset_ids ?? []).includes(dataset) || (person.datasetsDenied ?? []).includes(dataset)) {
        return json(res, 404, { detail: "not_found" });
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        return json(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
      }
      const given = (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? parsed : {}) as Record<string, unknown>;
      const number = given["expected_order_version"];
      if (Object.keys(given).some((k) => k !== "expected_order_version") || typeof number !== "number" || !Number.isInteger(number) || number < 0) {
        return json(res, 422, { detail: [{ type: "int_type", loc: ["body", "expected_order_version"], msg: "Input should be a valid integer" }] });
      }
      const now = fake.orders.get(dataset)?.version ?? 0;
      if (number !== now) {
        return json(res, 409, {
          error: "run_order_refused",
          detail: `you meant version ${number} of the run order, but it is now version ${now}: read it again before loading the dataset`,
        });
      }
      if (fake.nextLoadRefusal !== undefined) {
        const refusal = fake.nextLoadRefusal;
        fake.nextLoadRefusal = undefined;
        return json(res, refusal.status, { error: refusal.error, detail: refusal.detail });
      }
      const loadId = `load-${fake.loads.size + 1}`;
      fake.loads.set(loadId, {
        dataset,
        hiddenFrom: new Set(),
        report: {
          load_id: loadId,
          dataset_id: dataset,
          started_by: person.id ?? "analyst-1",
          started_at: new Date().toISOString(),
          finished_at: null,
          order_version: now,
          order_stored: now > 0,
          order_words: now > 0 ? `The pipelines ran in version ${now} of the run order.` : "No run order was stored, so the pipelines ran one at a time by name.",
          status: "running",
          status_words: "Running",
          ran: 0,
          failed: 0,
          not_run: 0,
          summary_words: "0 ran, 0 failed, 0 not run",
          where_it_stopped: [],
          steps: [],
        },
      });
      return json(res, 202, { load_id: loadId, status: "running" });
    }
    found = /^\/v1\/datasets\/([^/]+)\/loads(?:\/([^/]+))?$/.exec(path);
    if (found && method === "GET") {
      if (!has("edit_pipelines")) return json(res, 403, { detail: { error: "right_required", right: "edit_pipelines" } });
      const dataset = decodeURIComponent(found[1] as string);
      if (!visibleDataset(dataset)) return json(res, 404, { detail: "not_found" });
      const mine = [...fake.loads.entries()].filter(([, l]) => l.dataset === dataset && !l.hiddenFrom.has(person.token));
      const asked = found[2];
      if (asked !== undefined) {
        const held = mine.find(([id]) => id === decodeURIComponent(asked));
        return held ? json(res, 200, held[1].report) : json(res, 404, { detail: "not_found" });
      }
      const limitRaw = target.searchParams.get("limit");
      const limit = limitRaw === null ? 50 : Number(limitRaw);
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
        return json(res, 422, { detail: [{ type: "less_than_equal", loc: ["query", "limit"], msg: "Input should be less than or equal to 50" }] });
      }
      const newest = mine.reverse();
      const before = target.searchParams.get("before");
      let from = 0;
      if (before !== null) {
        const at = /^c(\d+)$/.exec(before);
        if (!at) return json(res, 422, { detail: "before is not a cursor this list gave: read the list again from its start" });
        from = Number(at[1]);
      }
      const page = newest.slice(from, from + limit);
      const line = ([, l]: [string, FakeLoad]): unknown => {
        const r = l.report;
        return {
          load_id: r["load_id"],
          started_by: r["started_by"],
          started_at: r["started_at"],
          finished_at: r["finished_at"],
          status: r["status"],
          status_words: r["status_words"],
          ran: r["ran"],
          failed: r["failed"],
          not_run: r["not_run"],
        };
      };
      return json(res, 200, { loads: page.map(line), next_before: newest.length > from + limit ? `c${from + limit}` : null });
    }
    return json(res, 404, { detail: "Not Found" });
  };

  const server: Server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) json(res, 500, { detail: "fake failed" });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return fake;
}
