/**
 * The fake Conduit's answer to a dataset's registered sources (slice IS5b1; scenario SN), `GET /v1/datasets/{id}/sources` as
 * `list_dataset_sources` (`services/api/app.py`) answers it. It refuses as the real route does, in the real route's order
 * (rule 15), which FastAPI fixes: the route's own dependency first, then the handler's parameters in the order they are declared:
 *
 *  1. the right to add ingest files (`require_right(Right.ADD_INGEST_FILES)`, the route's `dependencies`): 403
 *     `{"detail": "Missing right: add_ingest_files"}`;
 *  2. the dataset's gate (`StudioDatasetDep`, `require_studio_dataset`): 404 `{"detail": "not_found"}`, the same for a dataset no
 *     case of the person's loads into and one that does not exist;
 *  3. the Source author role (`SourceAuthorDep`, `require_studio_role(StudioRole.SOURCE_AUTHOR)`, which is the right to edit
 *     pipelines): 403 with `studio_role_refusal`'s words, which name the built-in roles that hold it.
 *
 * The brief (IS5b1) gave the role before the dataset's gate; a probe of FastAPI's own order on the route's shape gave the order
 * above, which is the one modelled here (the report says so). The page says one sentence for all three, so the order changes no
 * page; the fake keeps it so that a later page that tells them apart is tested against the real order.
 *
 * Everything here is synthetic (rule 9).
 */
import type { ServerResponse } from "node:http";

import { DATASET } from "../support/studioWorld.js";

/** `studio_role_refusal(StudioRole.SOURCE_AUTHOR)` as `services/api/app.py` words it for the built-in roles. */
export const ROLE_WORDS =
  "You may not edit pipelines here. It is held by the Data Engineer role, or by a custom role an administrator gives it to; ask an administrator in Admin › Roles.";

/** One registered source as `SourceTable` (`packages/schemas/sources.py`) serialises it, every field present. */
export function source(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "src-calls",
    dataset_id: DATASET,
    connection_id: "conn-ingest-files",
    name: "Call records 2026",
    location: "ingest/calls_2026.csv",
    connector_profile: "generic-csv",
    handling: { classification: "OFFICIAL" },
    legal_basis: "Synthetic test basis",
    refresh: { trigger: "manual", pattern: null, mode: "snapshot", dropped_rows: "keep", watermark_column: null, owner: null },
    read: null,
    version: 2,
    created_by: "alice-1",
    created_at: "2026-11-20T09:00:00Z",
    updated_by: "alice-1",
    updated_at: "2026-11-21T09:00:00Z",
    default_marking: null,
    default_marking_set_by: null,
    default_marking_set_at: null,
    ...over,
  };
}

/** Two synthetic sources: one marked, with a legal basis, at its second version; one with neither. */
export function SOURCES(): Record<string, unknown>[] {
  return [
    source(),
    source({
      id: "src-subscribers",
      name: "Subscribers",
      location: "ingest/subscribers.csv",
      handling: {},
      legal_basis: null,
      version: 1,
      updated_by: null,
      updated_at: null,
    }),
  ];
}

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};

/** Answers the sources route, in its order; `has` and `visibleDataset` are the fake Conduit's own for the asking person. */
export function answerSources(
  res: ServerResponse,
  asked: { dataset: string; has: (...rights: string[]) => boolean; visibleDataset: (id: string) => boolean; sources: unknown },
): true {
  if (!asked.has("add_ingest_files")) return json(res, 403, { detail: "Missing right: add_ingest_files" });
  if (!asked.visibleDataset(asked.dataset)) return json(res, 404, { detail: "not_found" });
  if (!asked.has("edit_pipelines")) return json(res, 403, { detail: ROLE_WORDS });
  return json(res, 200, asked.sources ?? []);
}
