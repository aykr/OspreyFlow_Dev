/**
 * The fake Conduit's answer to the screening lists (slice IS5c1; scenario SL), as `services/api/app.py` answers them:
 *
 *   GET    /v1/studio/screening-lists                                  `list_deployment_lists`
 *   GET    /v1/datasets/{d}/screening-subscriptions                    `dataset_list_subscriptions`
 *   PUT    /v1/datasets/{d}/screening-subscriptions/{list_id}          `subscribe_dataset_to_list`
 *   DELETE /v1/datasets/{d}/screening-subscriptions/{list_id}          `unsubscribe_dataset_from_list`
 *
 * It refuses as the real routes do, in their order (rule 15), which FastAPI fixes: the route's own `dependencies` first, in the order
 * listed, then the handler's dependency parameters in the order they are declared, then the handler:
 *
 *  1. the right: `load_screening_lists` for the deployment read, `add_ingest_files` for the rest: 403
 *     `{"detail": {"error": "right_required", "right": …}}`, as `require_right` words it;
 *  2. for the two writes, `NoLoadingAComposite`: the dataset's gate (404 `not_found`, alike for a dataset not theirs and one that does
 *     not exist), then a composite (409 `composite_read_only`) or a drawn dataset (409 `drawn_not_loaded`), with their words;
 *  3. the dataset's gate (`StudioDatasetDep`), then the Source author role (`SourceAuthorDep`): 403 with `studio_role_refusal`'s words;
 *  4. the handler: a subscription to a list of no such id is 404 `{"error": "not_found", "detail": "There is no deployment-wide list of
 *     that id."}` (`_list_not_found`); stopping one is not checked. Each answers the dataset's subscriptions now.
 *
 * The subscriptions read never carries a list's file, who added it or its failure's words (`_subscribable`). Everything is synthetic.
 */
import type { ServerResponse } from "node:http";

import type { Person } from "../support/fakeConduit.js";

export const ROLE_WORDS =
  "You may not edit pipelines here. It is held by the Data Engineer role, or by a custom role an administrator gives it to; ask an administrator in Admin › Roles.";
export const NO_SUCH_LIST = "There is no deployment-wide list of that id.";

/** A deployment-wide list as `DeploymentList` serialises it. */
export function deploymentList(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "list-sanctions-a",
    name: "Sanctions sample A",
    template: "ofac_sdn",
    location: "lists/sample_sanctions_a.csv",
    mapping: null,
    dataset: null,
    synthetic: true,
    licence: "synthetic",
    licence_confirmed: true,
    licence_note: null,
    version: 3,
    entries: 120,
    updated_at: "2026-11-20T09:30:00Z",
    attempted_at: "2026-11-20T09:30:00Z",
    failure: null,
    schedule: null,
    schedule_words: null,
    next_refresh: null,
    created_by: "admin-1",
    created_at: "2026-11-01T09:00:00Z",
    ...over,
  };
}

/** Two synthetic lists: one imported and current, one whose last import failed. */
export function LISTS(): Record<string, unknown>[] {
  return [
    deploymentList(),
    deploymentList({
      id: "list-watch-b",
      name: "Watch list B",
      template: "blank",
      location: "lists/watch_b.csv",
      version: 1,
      entries: 14,
      failure: "row 3 of lists/watch_b.csv has no reference: nothing was imported",
      schedule_words: "every Monday at 06:00",
    }),
  ];
}

/** The deployment's lists and each dataset's subscriptions; for managing them (IS5c2), the folder's files and the lists offered. */
export interface ListsWorld {
  lists: Record<string, unknown>[];
  subscribed: Record<string, string[]>;
  files?: Record<string, { name: string; source_location: string }[]>;
  offered?: Record<string, unknown>[];
  /** The entries a refresh reads (12 when not given). */
  entriesOnImport?: number;
  /** An import the route answers 200 but `refused` or `failed` (`list_connector.py`'s `import_list`), in its words. */
  importOutcome?: { outcome: "refused" | "failed"; words: string };
}
const WORLDS = new WeakMap<Person, ListsWorld>();
export function seedLists(person: Person, world: ListsWorld): void {
  WORLDS.set(person, world);
}
export function listsWorldOf(person: Person): ListsWorld {
  let world = WORLDS.get(person);
  if (world === undefined) {
    world = { lists: [], subscribed: {} };
    WORLDS.set(person, world);
  }
  return world;
}

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};
const rightRequired = (right: string): unknown => ({ detail: { error: "right_required", right } });

/** `_subscribable`: what a source author is told of each list, never its file, its maker, its real dataset or its failure's words. */
const subscribable = (lists: Record<string, unknown>[]): Record<string, unknown>[] =>
  lists.map((x) => ({
    id: x["id"],
    name: x["name"],
    template: x["template"],
    version: x["version"],
    entries: x["entries"],
    updated_at: x["updated_at"],
    failing: x["failure"] !== null && x["failure"] !== undefined,
    schedule_words: x["schedule_words"],
  }));

export interface ListsAsked {
  method: string;
  path: string;
  person: Person;
  has: (...rights: string[]) => boolean;
  visibleDataset: (id: string) => boolean;
  compositeWords: string;
  drawnWords: string;
}

/** Answers the four routes in their order; false for any other path or method. */
export function answerLists(res: ServerResponse, asked: ListsAsked): boolean {
  const { method, path, person } = asked;
  const world = listsWorldOf(person);
  if (path === "/v1/studio/screening-lists" && method === "GET") {
    if (!asked.has("load_screening_lists")) return json(res, 403, rightRequired("load_screening_lists"));
    return json(res, 200, world.lists);
  }
  const found = /^\/v1\/datasets\/([^/]+)\/screening-subscriptions(?:\/([^/]+))?$/.exec(path);
  if (!found) return false;
  const dataset = decodeURIComponent(found[1] as string);
  const listId = found[2] === undefined ? null : decodeURIComponent(found[2]);
  const route = listId === null ? (method === "GET" ? "read" : null) : method === "PUT" ? "subscribe" : method === "DELETE" ? "unsubscribe" : null;
  if (route === null) return false;
  if (!asked.has("add_ingest_files")) return json(res, 403, rightRequired("add_ingest_files"));
  if (!asked.visibleDataset(dataset)) return json(res, 404, { detail: "not_found" });
  if (route !== "read") {
    if (person.datasetKind === "composite") return json(res, 409, { error: "composite_read_only", detail: asked.compositeWords });
    if (person.datasetKind === "drawn") return json(res, 409, { error: "drawn_not_loaded", detail: asked.drawnWords });
  }
  if (!asked.has("edit_pipelines")) return json(res, 403, { detail: ROLE_WORDS });
  const mine = (world.subscribed[dataset] ??= []);
  if (route === "subscribe") {
    if (!world.lists.some((l) => l["id"] === listId)) return json(res, 404, { detail: { error: "not_found", detail: NO_SUCH_LIST } });
    if (!mine.includes(listId as string)) mine.push(listId as string);
  }
  if (route === "unsubscribe") world.subscribed[dataset] = mine.filter((id) => id !== listId);
  return json(res, 200, { lists: subscribable(world.lists), subscribed: [...(world.subscribed[dataset] ?? [])].sort() });
}
