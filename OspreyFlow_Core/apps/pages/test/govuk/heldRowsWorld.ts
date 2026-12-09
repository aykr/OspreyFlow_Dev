/**
 * The held rows' page's world (WP-DS item 3 and Q1: held rows are the dataset's, worked in Load data > the dataset > Runs). The held
 * routes answer from their goldens (`tests/glass_trees/page_goldens/held_routes.py`: the real routes run in process, every refusal the
 * route's own, rule 15); Load data's frame, around the page, reads what this world's Conduit answers its readers beside them:
 *
 *  - `GET /v1/datasets`: the unit's datasets, as `DatasetStore.list_for` lists them for a person of the golden world's unit (the held rows'
 *    dataset and another of the unit); for the reader of another unit, theirs alone, so the frame answers the held rows' dataset as one that
 *    does not exist, before the page reads anything of it (rule 3);
 *  - the dataset's pipelines and sources (the readiness strip's reads): none; its model and types: not found;
 *  - the dataset's loads (R208: the demo seed's record): none.
 *
 * Anything else is a miss, which every test fails on.
 */
import type { Beside } from "../support/goldenConduit.js";

export const HELD_DATASET = "harbour-extract";
export const HELD_DATASET_NAME = "Harbour prison extract (synthetic)";
export const OTHER_UNIT_READER = "held-other-unit";

export const heldBeside: Beside = (method, path, reader) => {
  if (method !== "GET") return undefined;
  if (path === "/v1/datasets") {
    return reader === OTHER_UNIT_READER
      ? { status: 200, body: [{ id: "eastern-extract", name: "Eastern extract (synthetic)" }] }
      : { status: 200, body: [{ id: HELD_DATASET, name: HELD_DATASET_NAME }, { id: "moorland-extract", name: "Moorland extract (synthetic)" }] };
  }
  const at = `/v1/datasets/${HELD_DATASET}/`;
  if (path === `${at}ingest/recipe-registry` || path === `${at}sources`) return { status: 200, body: [] };
  if (path === `${at}ontology` || path === `${at}model`) return { status: 404, body: { detail: "Not Found" } };
  // R208 (B5 (a)): the dataset's loads, for the demo seed's record: none, as the real list answers a dataset nothing has loaded.
  if (path === `${at}loads`) return { status: 200, body: { loads: [], next_before: null } };
  return undefined;
};
