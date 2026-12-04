/**
 * A fixture Conduit for Admin › Datasets (slice AD3h): a real HTTP server on a free port that RECORDS every call and REFUSES what the
 * real routes refuse (rule 15). Synthetic throughout (rule 9): suppliers, orders and deliveries.
 *
 * What it serves and refuses, as `services/api/app.py` does, in its order:
 *  - the router first: a path it has not is 404 `{"detail": "Not Found"}`, a method a path does not serve 405, for anyone;
 *  - every route: no bearer, or one it does not know, 401 `{"detail": "Not authenticated"}`;
 *  - `GET /v1/me/rights` takes the principal alone (`my_rights_route`); every `/v1/admin/datasets…` route asks for `administer_system`
 *    first (`require_right`): 403 `{"detail": {"error": "right_required", "right": "administer_system"}}`;
 *  - `GET /v1/admin/datasets` (`admin_datasets_route`): EVERY dataset of the deployment, whatever the reader's unit, as `AdminDataset`
 *    (the route takes no principal);
 *  - then the body (FastAPI validates it before the route runs): `DatasetEgressInput` (`egress` one of none, contracted, any; extra keys
 *    ignored) and `DatasetPromotionPolicyInput` (`extra="forbid"`: any other key 422; `promotion_policy` one of the two);
 *  - `_admin_dataset_of_own_unit` (SE4c) before anything is read or changed: a dataset the store does not hold, or one of another unit
 *    than the reader's, or any for a reader with no unit, is 404 `{"error": "dataset_not_found", "detail": "There is no such dataset."}`,
 *    the very same answer for each;
 *  - `GET …/{id}/authors`: `AdminDatasetAuthors`, the home case's Authors by account and name, each with `approves`;
 *  - `PUT …/{id}/egress`: the changed `AdminDataset`;
 *  - `PUT …/{id}/promotion-policy`: a composite is 409 `{"error": "composite_read_only", "detail": …}` (after the unit, so its existence
 *    is not told), then the changed `AdminDataset`.
 *
 * Slice AD3i taught it *Change owner…* (`change_dataset_owners_route`, ADR-145 Amendment 4 decision 6), in that route's order:
 *  - the body as `DatasetOwners` (`extra="forbid"`: any key but `people` and `team` 422; `people` a list of strings; naming nobody 422,
 *    `_names_someone`);
 *  - the unit (404, as above), then no home case 409 `owner_needed` ("this dataset is not live yet: …");
 *  - `_owners_allowed`: a team under `people_only`; under `teams_only` any person named; no directory to ask; then each account the
 *    directory does not know as a person ("only a person may answer for a dataset, never a service account: {ids} is not one");
 *  - then the home case's Authors are exactly the people named (sorted, each once), and the answer is `AdminDatasetAuthors` again.
 *
 * Slice AD3j taught it the linked cases (ADR-143 Amendment 2 decisions 1 and 2, Amendment 5), each behind the right and then the unit:
 *  - `GET …/{id}/cases` (`admin_dataset_cases_route`): `AdminDatasetCases`, each case's name, state, home case, `through` and counts;
 *  - `POST …/{id}/cases/{case}/{action}/dry-run` (`layer_action_dry_run_route`): an action but merge or delete 404 `no_such_action`
 *    (after the right, before the unit); then the unit; a case not read directly 404 `case_not_linked`; an open one 409 `case_open`;
 *    to merge, a composite 409 `composite_read_only` and a reader not among the Authors 403 `not_an_author` (with `right`); then
 *    `LayerDryRun` with the route's own `would`;
 *  - `POST …/{id}/cases/{case}/delete` (`admin_delete_removed_case_layer`): the unit; then `_removed_case`: a case not read directly, or
 *    not removed, 404 `case_not_linked`; no layer 404 `no_layer`; then `LayerDeleted` with the store's words, and the layer is gone.
 *
 * The security batch's S8 (AD3j) taught it the delete's dry run, as the Conduit refuses without it (rule 15): a delete dry run's
 * `LayerDryRun` carries `confirm` (made here from the dataset, case, layer's counts and reader; the Conduit's is a digest of the same, and
 * of the layer's id), and the delete takes `LayerDeleteInput` (`extra="forbid"`: any other key 422), refusing after `no_layer` and
 * before anything is deleted a `confirm` that is missing, empty, or not that dry run's: 409 `dry_run_first` with its words.
 */
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import type { Call } from "./adminPeopleConduit.js";

export const ADMINISTER_SYSTEM = "administer_system";
export const REFUSAL = { detail: { error: "right_required", right: ADMINISTER_SYSTEM } };
export const NO_SUCH_DATASET = { error: "dataset_not_found", detail: "There is no such dataset." };
export const COMPOSITE_WORDS =
  "A composite holds none of its members' data, so nothing is promoted into it: set each member's promotion policy instead.";

export interface DatasetsReader {
  token: string;
  /** The reader's account (`principal.id`): whether they are among a dataset's Authors, to merge. */
  id?: string;
  rights: string[];
  /** The reader's own unit (`principal.org_unit`); none, and every dataset route but the list is "no such dataset". */
  unit?: string | null;
}

export interface DatasetWorld {
  id: string;
  name: string;
  owning_unit: string;
  egress?: "none" | "contracted" | "any";
  highest_marking?: string | null;
  kind?: "source" | "composite" | "drawn";
  promotion_policy?: "author_promotes" | "second_person_reviews";
  /** The home case's Authors; left out, and the dataset has no home case yet. */
  authors?: { id: string; name: string | null; approves?: boolean }[];
  team?: string | null;
  /** The cases that read it (slice AD3j), in the store's order. */
  cases?: CaseWorld[];
}

export interface CaseWorld {
  id: string;
  name: string;
  state: "open" | "removed";
  home_case?: boolean;
  through?: string | null;
  items: number;
  links: number;
  size_bytes: number;
  /** The case holds no layer (`layer_of_case` is `None`). */
  no_layer?: boolean;
}

export const LAYER_DELETED_WORDS = "The layer was deleted: its items are withdrawn and kept in the audit. Promoted items were not touched.";
const sizeOf = (size: number): string => (size < 1024 ? `${size} bytes` : size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} kB` : `${(size / (1024 * 1024)).toFixed(1)} MB`);

export interface DatasetsConduitOptions {
  readers: DatasetsReader[];
  datasets: DatasetWorld[];
  /** Admin › System's setting (`DatasetOwnersMayBe`); `people_and_teams` when left out. */
  owner_setting?: "people_and_teams" | "people_only" | "teams_only";
  /** The accounts the directory says are people, with their names; any other account is "not one". */
  directory?: { id: string; name: string | null; approves?: boolean }[];
  /** No identity provider directory to ask (`people()` answers `None`). */
  no_directory?: boolean;
  /** `GET /v1/admin/datasets/{id}/cases` answers 500 to a known reader. */
  cases_fail?: boolean;
  /** `GET /v1/admin/datasets/{id}/authors` answers 500 to a known reader. */
  authors_fail?: boolean;
}

export interface DatasetsConduit {
  url: string;
  calls: Call[];
  /** The world as it stands now: what a write changed. */
  datasets: DatasetWorld[];
  stop(): Promise<void>;
}

const EGRESS = ["none", "contracted", "any"];
const POLICY = ["author_promotes", "second_person_reviews"];

export function adminDataset(d: DatasetWorld): Record<string, unknown> {
  return {
    id: d.id,
    name: d.name,
    owning_unit: d.owning_unit,
    egress: d.egress ?? "none",
    highest_marking: d.highest_marking ?? null,
    kind: d.kind ?? "source",
    promotion_policy: d.promotion_policy ?? "author_promotes",
  };
}

/** A delete dry run's `confirm`, as the Conduit's: its dataset, case, layer's counts and reader. */
function confirmOf(dataset: string, row: { id: string; items: number; links: number; size_bytes: number }, reader: string | undefined): string {
  return createHash("sha256").update(JSON.stringify([dataset, row.id, row.items, row.links, row.size_bytes, reader ?? ""])).digest("hex").slice(0, 24);
}

export async function datasetsConduit(options: DatasetsConduitOptions): Promise<DatasetsConduit> {
  const calls: Call[] = [];
  const world = options.datasets.map((d) => structuredClone(d));
  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    const call: Call = { method: req.method ?? "", url, headers: req.headers };
    calls.push(call);
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      call.body = Buffer.concat(chunks).toString("utf8");
      answer(req, res, url, call.body);
    });
  });
  const answer = (req: IncomingMessage, res: ServerResponse, url: string, text: string): void => {
    const send = (status: number, body: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    const path = url.split("?")[0] ?? url;
    const part = /^\/v1\/admin\/datasets\/([^/]+)\/(authors|egress|promotion-policy|owners|cases)$/.exec(path);
    const layer = /^\/v1\/admin\/datasets\/([^/]+)\/cases\/([^/]+)\/(?:([^/]+)\/dry-run|(delete))$/.exec(path);
    const served =
      path === "/v1/me/rights" || path === "/v1/admin/datasets"
        ? ["GET"]
        : part
          ? part[2] === "authors" || part[2] === "cases" ? ["GET"] : ["PUT"]
          : layer
            ? ["POST"]
            : undefined;
    if (!served) return send(404, { detail: "Not Found" });
    if (!served.includes(req.method ?? "")) return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" });
    if (path === "/v1/me/rights") return send(200, { rights: [...reader.rights].sort() });
    if (!reader.rights.includes(ADMINISTER_SYSTEM)) return send(403, REFUSAL);
    if (path === "/v1/admin/datasets") return send(200, world.map(adminDataset));
    if (layer) {
      const [, rawSet, rawCase, action, del] = layer;
      if (!del && action !== "merge" && action !== "delete") return send(404, { detail: { error: "no_such_action" } });
      const dataset = world.find((d) => d.id === decodeURIComponent(rawSet as string));
      if (!dataset || !reader.unit || dataset.owning_unit !== reader.unit) return send(404, NO_SUCH_DATASET);
      const caseId = decodeURIComponent(rawCase as string);
      const row = (dataset.cases ?? []).find((c) => c.id === caseId && (c.through ?? null) === null);
      const refuse = (status: number, error: string, detail: string, more: Record<string, unknown> = {}): void => send(status, { error, detail, ...more });
      if (del) {
        let sent: unknown = undefined;
        if (text.trim() !== "") {
          try {
            sent = JSON.parse(text);
          } catch {
            return send(422, { detail: [{ type: "json_invalid", loc: ["body"] }] });
          }
          if (typeof sent !== "object" || sent === null || Array.isArray(sent) || Object.keys(sent).some((k) => k !== "confirm")) {
            return send(422, { detail: [{ type: "extra_forbidden", loc: ["body"] }] });
          }
        }
        if (!row || row.state !== "removed") return refuse(404, "case_not_linked", "No removed case of that id reads this dataset.");
        if (row.no_layer === true) return refuse(404, "no_layer", "That case holds no layer.");
        const confirm = (sent as { confirm?: unknown } | undefined)?.confirm;
        if (confirm !== confirmOf(dataset.id, row, reader.id)) {
          return refuse(409, "dry_run_first", "Run the delete's dry run first, then delete from its page: nothing was deleted.");
        }
        row.items = 0;
        row.links = 0;
        row.size_bytes = 0;
        row.no_layer = true;
        return send(200, { investigation_id: row.id, words: LAYER_DELETED_WORDS });
      }
      if (!row) return refuse(404, "case_not_linked", "That case does not read this dataset.");
      if (row.state !== "removed") return refuse(409, "case_open", "Only a removed case's layer can be merged or deleted: this case is still open.");
      if (action === "merge") {
        if (dataset.kind === "composite") return refuse(409, "composite_read_only", "Nothing can be merged into a composite: it holds none of its members' data.");
        const authors = (dataset.authors ?? []).map((a) => a.id);
        if (!reader.id || !authors.includes(reader.id)) {
          return refuse(403, "not_an_author", `Only one of the dataset's Authors may merge a removed case's layer into it, in the Ingest Studio's 4 Runs: an Author of its home case.${authors.length ? "" : " It has no Authors yet: they are named at its first Make live."}`, { right: "investigate" });
        }
      }
      const counts = `${row.items} items and ${row.links} links (${sizeOf(row.size_bytes)})`;
      const policy = (dataset.promotion_policy ?? "author_promotes") === "author_promotes" ? "the Author promotes" : "a second person reviews";
      const would =
        action === "merge"
          ? `Would merge ${counts} from ${row.name}'s layer into ${dataset.name}, as one load under its promotion policy (${policy}). Nothing has been written.`
          : `${row.name}'s layer holds ${counts}. Deleting it withdraws those not promoted; promoted items are never touched. Nothing has been written.`;
      const confirm = action === "delete" && row.no_layer !== true ? { confirm: confirmOf(dataset.id, row, reader.id) } : {};
      return send(200, { investigation_id: row.id, action, items: row.items, links: row.links, size_bytes: row.size_bytes, would, ...confirm });
    }
    const [, rawId, what] = part as RegExpExecArray;
    // The body, as FastAPI validates it before the route runs.
    let sent: Record<string, unknown> = {};
    if (req.method === "PUT") {
      try {
        const parsed: unknown = JSON.parse(text);
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return send(422, { detail: [{ type: "model_attributes_type", loc: ["body"] }] });
        sent = parsed as Record<string, unknown>;
      } catch {
        return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0] }] });
      }
      if (what === "egress" && !EGRESS.includes(sent["egress"] as string)) return send(422, { detail: [{ type: "enum", loc: ["body", "egress"] }] });
      if (what === "promotion-policy") {
        const extra = Object.keys(sent).filter((k) => k !== "promotion_policy");
        if (extra.length > 0) return send(422, { detail: extra.map((k) => ({ type: "extra_forbidden", loc: ["body", k] })) });
        if (!POLICY.includes(sent["promotion_policy"] as string)) return send(422, { detail: [{ type: "enum", loc: ["body", "promotion_policy"] }] });
      }
      if (what === "owners") {
        const extra = Object.keys(sent).filter((k) => k !== "people" && k !== "team");
        if (extra.length > 0) return send(422, { detail: extra.map((k) => ({ type: "extra_forbidden", loc: ["body", k] })) });
        const people = sent["people"] ?? [];
        const team = sent["team"] ?? null;
        if (!Array.isArray(people) || !people.every((p) => typeof p === "string")) return send(422, { detail: [{ type: "list_type", loc: ["body", "people"] }] });
        if (team !== null && typeof team !== "string") return send(422, { detail: [{ type: "string_type", loc: ["body", "team"] }] });
        if (people.length === 0 && team === null) return send(422, { detail: [{ type: "value_error", loc: ["body"], msg: "Value error, a dataset cannot go live without someone who answers for it" }] });
      }
    }
    // `_admin_dataset_of_own_unit` (SE4c): before anything is read or changed, the same answer for no dataset and another unit's.
    const dataset = world.find((d) => d.id === decodeURIComponent(rawId as string));
    if (!dataset || !reader.unit || dataset.owning_unit !== reader.unit) return send(404, NO_SUCH_DATASET);
    if (what === "cases") {
      if (options.cases_fail === true) return send(500, { detail: "Internal Server Error" });
      return send(200, {
        dataset_id: dataset.id,
        cases: (dataset.cases ?? []).map((c) => ({ investigation_id: c.id, name: c.name, state: c.state, home_case: c.home_case ?? false, through: c.through ?? null, items: c.items, links: c.links, size_bytes: c.size_bytes })),
      });
    }
    if (what === "authors") {
      if (options.authors_fail === true) return send(500, { detail: "Internal Server Error" });
      if (dataset.authors === undefined) return send(200, { dataset_id: dataset.id, has_home_case: false, people: [], team: null });
      return send(200, {
        dataset_id: dataset.id,
        has_home_case: true,
        people: dataset.authors.map((a) => ({ id: a.id, name: a.name, approves: a.approves ?? false })),
        team: dataset.team ?? null,
      });
    }
    if (what === "owners") {
      const owner = (detail: string): void => send(409, { error: "owner_needed", detail });
      if (dataset.authors === undefined) return owner("this dataset is not live yet: who answers for it is asked at its first Make live");
      const setting = options.owner_setting ?? "people_and_teams";
      const people = (sent["people"] ?? []) as string[];
      const team = (sent["team"] ?? null) as string | null;
      if (team !== null && setting === "people_only") return owner("Admin › System allows people only as a dataset's owners");
      if (team !== null) return owner(`there is no team ${team}: make a role a team in Admin › Roles`);
      if (setting === "teams_only") return owner("Admin › System allows teams only as a dataset's owners: name a team and no people");
      const named = [...new Set(people)].sort();
      if (options.no_directory === true) return owner("who answers for a dataset cannot be checked: this deployment has no identity provider directory to say who is a person");
      const directory = options.directory ?? [];
      const notPeople = named.filter((p) => !directory.some((d) => d.id === p));
      if (notPeople.length > 0) return owner(`only a person may answer for a dataset, never a service account: ${notPeople.join(", ")}${notPeople.length === 1 ? " is not one" : " are not"}`);
      dataset.authors = named.map((id) => {
        const d = directory.find((x) => x.id === id) as { id: string; name: string | null; approves?: boolean };
        return { id, name: d.name, approves: d.approves ?? false };
      });
      return send(200, { dataset_id: dataset.id, has_home_case: true, people: dataset.authors.map((a) => ({ id: a.id, name: a.name, approves: a.approves ?? false })), team: null });
    }
    if (what === "egress") {
      dataset.egress = sent["egress"] as DatasetWorld["egress"];
      return send(200, adminDataset(dataset));
    }
    if (dataset.kind === "composite") return send(409, { error: "composite_read_only", detail: COMPOSITE_WORDS });
    dataset.promotion_policy = sent["promotion_policy"] as DatasetWorld["promotion_policy"];
    return send(200, adminDataset(dataset));
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    datasets: world,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
