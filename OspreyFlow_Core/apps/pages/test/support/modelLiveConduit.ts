/**
 * The fake Conduit's *Make live* (slice IS2b): `GET /v1/datasets/{id}/model/impact` and `POST …/model/make-live`, as
 * `services/api/app.py` (`dataset_model_impact`, `make_dataset_model_live`, `_model_impact`, `_owners_answered`) and
 * `services/api/model_impact.py` answer them. It refuses what the real routes refuse, in the order they refuse it (rule 15):
 *
 *  1. the right (`_EDITS_THE_MODEL`, `require_right(EDIT_TARGET_MODEL)`): 403 `{"detail": {"error": "right_required", ...}}`;
 *  2. the dataset's gate (`require_studio_dataset`): 404 `{"detail": "not_found"}`, alike for one the person is not for and one
 *     that does not exist;
 *  3. on *Make live*, the composite (`refuse_changing_a_composites_model`): 409 `composite_read_only` with its words;
 *  4. on *Make live*, the body (`MakeLiveInput`, `extra="forbid"`; `version` an integer of at least 1; `DatasetOwners` with
 *     someone in it): 422 with the validation's `detail` list;
 *  5. no draft (`_model_impact`): 409 `no_model_yet` with no live model either, else 409 `model_refused`;
 *  6. on *Make live*, the owners (`_owners_answered`, `_owners_allowed`): 409 `owner_needed` at a first *Make live* without
 *     them, given again after it, or naming a team there is not;
 *  7. on *Make live*, the version: 409 `model_refused`, "the draft is version N, not M: …".
 *
 * A *Make live* carried out makes the draft live and the live version previous, as the store does, and answers `MadeLive`:
 * `{live, previous, flagged}`, the flagged pipelines being the impact's. The impact is worked out from the dataset's two
 * versions (packs and extensions added, removed or changed), with what the store's other reads would add (the pipelines, the
 * cases, the composites the reader may read) seeded by a test. A composite the reader may not read is never answered: it is
 * seeded apart (`hiddenComposites`) so a test can show the page never has it. Synthetic throughout (rule 9).
 */
import type { ServerResponse } from "node:http";

import type { FakeModel, FakeModelState } from "./fakeConduit.js";

export interface FakeImpactedPipeline {
  recipe_id: string;
  label: string;
  writes: string[];
}

/** What the impact holds beyond the two versions' difference: a test's seed for a dataset. */
export interface FakeImpactSeed {
  pipelines?: FakeImpactedPipeline[];
  cases?: { investigation_id: string; name: string | null }[];
  /** The composites the reader may read, by name. */
  composites?: string[];
  /** Composites the reader may not read: the real route leaves them out, and so does this. */
  hiddenComposites?: string[];
}

export interface FakeMakeLive {
  impacts: Map<string, FakeImpactSeed>;
  /** The datasets that already have their owners (a home case): a later *Make live* asks none. */
  owned: Set<string>;
  /** The teams there are, by name. */
  teams: string[];
  /** Each *Make live* carried out: the dataset and the body as sent. */
  made: { dataset: string; body: unknown }[];
  /** Each dataset's previous versions (slice IS2c1), as the store keeps them: a Make live adds the version it replaced. */
  previous: Map<string, FakeModel[]>;
  /** Each revert carried out (slice IS2c1): the dataset and the body as sent. */
  reverted: { dataset: string; body: unknown }[];
}

export function freshMakeLive(): FakeMakeLive {
  return { impacts: new Map(), owned: new Set(), teams: [], made: [], previous: new Map(), reverted: [] };
}

/** The Conduit's own words (`services/api/app.py`, `services/api/target_models.py`), copied so a change there is a change here. */
export const LIVE_WORDS = {
  noModelYet: "this dataset has no domain model yet: open a draft to make its first",
  noDraft: "there is no draft: open one to see what it would change",
  ownersAsked: "who answers for this dataset? Name the people who will be its home case's Authors: it cannot go live without them",
  alreadyOwned: "this dataset already has its owners: change them in Admin › Datasets (Change owner…), not at Make live",
  noTeam: (team: string) => `there is no team ${team}: make a role a team in Admin › Roles`,
  stale: (draft: number, asked: number) =>
    `the draft is version ${draft}, not ${asked}: it changed since it was opened, so read it again before making it live`,
  /** `model_impact.flag_reason`. */
  /** `target_models._refuse_a_second_draft`. */
  second: (version: number) => `this dataset already has a draft, version ${version}: save or discard it first`,
  /** `TargetModelStore.revert`. */
  noEarlier: (version: number) => `there is no earlier version ${version} to revert to`,
  flagReason: (version: number, writes: string[]) =>
    `the dataset's domain model version ${version} changes ${writes.join(", ")}, which this pipeline writes: check its mapping and deploy it again`,
};

interface Ask {
  path: string;
  method: string;
  body: string;
  personId: string | undefined;
  has: (right: string) => boolean;
  visibleDataset: (id: string) => boolean;
  composite: boolean;
  compositeWords: string;
  models: Map<string, FakeModelState>;
  live: FakeMakeLive;
  json: (res: ServerResponse, status: number, body: unknown) => void;
}

const names = (model: FakeModel | null): Map<string, unknown> =>
  new Map((model?.extensions ?? []).map((e) => [String((e as { name?: unknown }).name), e]));

/** `model_impact.impact_of`, over what the fake holds: the two versions' difference, and the seeded reads. */
function impactOf(dataset: string, state: FakeModelState, seed: FakeImpactSeed): Record<string, unknown> {
  const draft = state.draft as FakeModel;
  const live = state.live;
  const was = live?.packs ?? {};
  const now = draft.packs;
  const before = names(live);
  const after = names(draft);
  const added = [...after.keys()].filter((n) => !before.has(n)).sort();
  const retired = [...before.keys()].filter((n) => !after.has(n)).sort();
  const changed = [...after.keys()].filter((n) => before.has(n) && JSON.stringify(before.get(n)) !== JSON.stringify(after.get(n)));
  return {
    dataset_id: dataset,
    live_version: live?.version ?? null,
    draft_version: draft.version,
    packs_added: Object.keys(now).filter((p) => !(p in was)).sort(),
    packs_removed: Object.keys(was).filter((p) => !(p in now)).sort(),
    packs_repinned: Object.keys(now).filter((p) => p in was && was[p] !== now[p]).sort(),
    extensions_added: added,
    extensions_retired: retired,
    extensions_restored: [],
    changed_types: [...new Set([...added, ...retired, ...changed])].sort(),
    pipelines: seed.pipelines ?? [],
    cases: seed.cases ?? [],
    composites: seed.composites ?? [],
  };
}

/** Answers the routes, or says it did not (`false`), so the caller goes on to its other routes. */
export function answerMakeLive(res: ServerResponse, asked: Ask): boolean {
  const found = /^\/v1\/datasets\/([^/]+)\/model\/(impact|make-live|versions|revert)$/.exec(asked.path);
  if (!found) return false;
  const which = found[2] as "impact" | "make-live" | "versions" | "revert";
  const reads = which === "impact" || which === "versions";
  if ((reads && asked.method !== "GET") || (!reads && asked.method !== "POST")) return false;
  if (which === "versions" || which === "revert") return answerVersions(res, asked, which, decodeURIComponent(found[1] as string));
  const { json } = asked;
  if (!asked.has("edit_target_model")) {
    json(res, 403, { detail: { error: "right_required", right: "edit_target_model" } });
    return true;
  }
  const dataset = decodeURIComponent(found[1] as string);
  if (!asked.visibleDataset(dataset)) {
    json(res, 404, { detail: "not_found" });
    return true;
  }
  let body: Record<string, unknown> = {};
  if (which === "make-live") {
    if (asked.composite) {
      json(res, 409, { error: "composite_read_only", detail: asked.compositeWords });
      return true;
    }
    const problems = bodyProblems(asked.body);
    if ("problems" in problems) {
      json(res, 422, { detail: problems.problems });
      return true;
    }
    body = problems.body;
  }
  const state = asked.models.get(dataset) ?? { live: null, draft: null };
  if (state.draft === null) {
    json(res, 409, state.live === null ? { error: "no_model_yet", detail: LIVE_WORDS.noModelYet } : { error: "model_refused", detail: LIVE_WORDS.noDraft });
    return true;
  }
  const impact = impactOf(dataset, state, asked.live.impacts.get(dataset) ?? {});
  if (which === "impact") {
    json(res, 200, impact);
    return true;
  }
  // The owners, then the version, as `make_dataset_model_live` asks them.
  const first = !asked.live.owned.has(dataset);
  const owners = body["owners"] as { people?: string[]; team?: string | null } | undefined;
  if (!first && owners !== undefined) {
    json(res, 409, { error: "owner_needed", detail: LIVE_WORDS.alreadyOwned });
    return true;
  }
  if (first && owners === undefined) {
    json(res, 409, { error: "owner_needed", detail: LIVE_WORDS.ownersAsked });
    return true;
  }
  if (first && owners?.team != null && !asked.live.teams.includes(owners.team)) {
    json(res, 409, { error: "owner_needed", detail: LIVE_WORDS.noTeam(owners.team) });
    return true;
  }
  const version = body["version"] as number;
  if (state.draft.version !== version) {
    json(res, 409, { error: "model_refused", detail: LIVE_WORDS.stale(state.draft.version, version) });
    return true;
  }
  if (first) asked.live.owned.add(dataset);
  const previous = state.live === null ? null : { ...state.live, state: "previous" as const };
  if (previous !== null) asked.live.previous.set(dataset, [...(asked.live.previous.get(dataset) ?? []), previous]);
  const live: FakeModel = { ...state.draft, state: "live", made_live_at: new Date().toISOString(), made_live_by: asked.personId ?? "analyst-1" };
  state.live = live;
  state.draft = null;
  asked.models.set(dataset, state);
  asked.live.made.push({ dataset, body });
  json(res, 200, { live, previous, flagged: impact["pipelines"] });
  return true;
}

/** `MakeLiveInput`'s validation, as pydantic answers it: the problems, or the body. */
function bodyProblems(text: string): { problems: unknown[] } | { body: Record<string, unknown> } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { problems: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { problems: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary" }] };
  }
  const given = parsed as Record<string, unknown>;
  const problems: unknown[] = [];
  for (const key of Object.keys(given)) {
    if (!["version", "owners"].includes(key)) problems.push({ type: "extra_forbidden", loc: ["body", key], msg: "Extra inputs are not permitted" });
  }
  const version = given["version"];
  if (version === undefined) problems.push({ type: "missing", loc: ["body", "version"], msg: "Field required" });
  else if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    problems.push({ type: "greater_than_equal", loc: ["body", "version"], msg: "Input should be greater than or equal to 1" });
  }
  const owners = given["owners"];
  if (owners !== undefined && owners !== null) {
    if (typeof owners !== "object" || Array.isArray(owners)) {
      problems.push({ type: "model_type", loc: ["body", "owners"], msg: "Input should be a valid dictionary" });
    } else {
      const o = owners as Record<string, unknown>;
      for (const key of Object.keys(o)) {
        if (!["people", "team"].includes(key)) problems.push({ type: "extra_forbidden", loc: ["body", "owners", key], msg: "Extra inputs are not permitted" });
      }
      const people = o["people"] ?? [];
      if (!Array.isArray(people) || people.some((p) => typeof p !== "string")) {
        problems.push({ type: "list_type", loc: ["body", "owners", "people"], msg: "Input should be a valid list" });
      }
      const team = o["team"] ?? null;
      if (team !== null && typeof team !== "string") problems.push({ type: "string_type", loc: ["body", "owners", "team"], msg: "Input should be a valid string" });
      if (Array.isArray(people) && people.length === 0 && team === null) {
        problems.push({ type: "value_error", loc: ["body", "owners"], msg: "Value error, a dataset cannot go live without someone who answers for it" });
      }
    }
  }
  if (problems.length > 0) return { problems };
  const body: Record<string, unknown> = { version };
  if (owners !== undefined && owners !== null) body["owners"] = owners;
  return { body };
}

/**
 * `GET …/model/versions` (IS2c1; `read_dataset_model_versions`) and `POST …/model/revert` (`revert_dataset_model`), refused in the
 * real routes' order: the right, the dataset's gate, (revert) the composite, the body, no live model, a second draft, a version
 * that is not a previous one.
 */
function answerVersions(res: ServerResponse, asked: Ask, which: "versions" | "revert", dataset: string): boolean {
  const { json } = asked;
  if (!asked.has("edit_target_model")) {
    json(res, 403, { detail: { error: "right_required", right: "edit_target_model" } });
    return true;
  }
  if (!asked.visibleDataset(dataset)) {
    json(res, 404, { detail: "not_found" });
    return true;
  }
  const state = asked.models.get(dataset) ?? { live: null, draft: null };
  const previous = asked.live.previous.get(dataset) ?? [];
  if (which === "versions") {
    const made = [...(state.live === null ? [] : [state.live]), ...previous].sort((a, b) => b.version - a.version);
    json(res, 200, {
      versions: made.map((m) => ({
        version: m.version,
        state: m.state,
        packs: m.packs,
        extensions: m.extensions.map((e) => String((e as { name?: unknown }).name)),
        made_live_by: m.made_live_by,
        made_live_at: m.made_live_at,
        reverted_from: m.reverted_from,
      })),
    });
    return true;
  }
  if (asked.composite) {
    json(res, 409, { error: "composite_read_only", detail: asked.compositeWords });
    return true;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(asked.body);
  } catch {
    json(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
    return true;
  }
  const given = (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? parsed : {}) as Record<string, unknown>;
  const extra = Object.keys(given).filter((k) => k !== "version");
  const asked_version = given["version"];
  if (extra.length > 0 || typeof asked_version !== "number" || !Number.isInteger(asked_version) || asked_version < 1) {
    json(res, 422, { detail: [{ type: "invalid", loc: ["body"], msg: "Input should be a revert's version alone" }] });
    return true;
  }
  if (state.live === null) {
    json(res, 409, { error: "no_model_yet", detail: LIVE_WORDS.noModelYet });
    return true;
  }
  if (state.draft !== null) {
    json(res, 409, { error: "model_refused", detail: LIVE_WORDS.second(state.draft.version) });
    return true;
  }
  const to = previous.find((m) => m.version === asked_version);
  if (to === undefined) {
    json(res, 409, { error: "model_refused", detail: LIVE_WORDS.noEarlier(asked_version) });
    return true;
  }
  const draft: FakeModel = {
    ...to,
    version: state.live.version + 1,
    state: "draft",
    created_at: new Date().toISOString(),
    created_by: asked.personId ?? "analyst-1",
    made_live_at: null,
    made_live_by: null,
    reverted_from: asked_version,
    revision: `rev-revert-${String(asked_version)}`,
  };
  state.draft = draft;
  asked.models.set(dataset, state);
  asked.live.reverted.push({ dataset, body: given });
  json(res, 201, draft);
  return true;
}

// ------------------------------------------------------------------------------------------------ a dataset's reference lists (IS2c2)

/** One of a dataset's own lists, as the fake keeps it: its record and the rows of its highest version. */
export interface FakeOwnList {
  id: string;
  name: string;
  key_column: string;
  /** The highest version of its rows kept; `null` before its first rows. */
  version: number | null;
  /** The file text its highest version was read from, so the same rows again change nothing. */
  rows?: string;
  /** When its highest version was kept (R125's Changed); set by an import. */
  changed_at?: string;
  /** The labels of the dataset's pipelines that look it up, as the recipe store lists them for the reader (R125's Used by). */
  used_by?: string[];
}

/** One of the dataset's own files in the ingest folder, as `GET …/source-files` lists it. */
export interface FakeSourceFile {
  name: string;
  source_location: string;
  text: string;
}

export interface FakeLists {
  own: Map<string, FakeOwnList[]>;
  /** The deployment-wide lists each dataset subscribes to, by name and version. */
  subscribed: Map<string, { id: string; name: string; version: number }[]>;
  files: Map<string, FakeSourceFile[]>;
}

export function freshLists(): FakeLists {
  return { own: new Map(), subscribed: new Map(), files: new Map() };
}

/** The Conduit's own words for the lists (`services/api/app.py`, `services/api/list_connector.py`). */
export const LIST_WORDS = {
  notOffered: "That file is not one of this dataset's files in the ingest folder. Choose it from the dataset's files, or upload it.",
  alreadyNamed: (name: string) => `this dataset already has a list named “${name}”: choose another name`,
  notNamed: "the dataset's live domain model names no list of that id; add it to the model first",
  firstNeeds: "a list's first import needs its name and its key column",
  updated: (name: string, version: number) => `${name} is now version ${version}`,
  unchanged: (name: string, version: number) => `${name} is unchanged at version ${version}`,
};

let listIds = 0;

/**
 * `GET` and `POST /v1/datasets/{id}/reference-lists`, `GET …/reference-lists/offered`, `POST …/reference-lists/{list_id}/import`
 * and `GET /v1/datasets/{id}/source-files`, refused in the real routes' order (rule 15): the right (edit_target_model for the
 * lists and their creation, edit_pipelines for the offered lists, add_ingest_files for the files and the import), the dataset's
 * gate, the composite (on a write), the body, then the route's own refusals.
 */
export function answerLists(res: ServerResponse, asked: Ask & { lists: FakeLists }): boolean {
  const { json, path, method } = asked;
  const own = /^\/v1\/datasets\/([^/]+)\/reference-lists$/.exec(path);
  const offered = /^\/v1\/datasets\/([^/]+)\/reference-lists\/offered$/.exec(path);
  const imported = /^\/v1\/datasets\/([^/]+)\/reference-lists\/([^/]+)\/import$/.exec(path);
  const files = /^\/v1\/datasets\/([^/]+)\/source-files$/.exec(path);
  const found = own ?? offered ?? imported ?? files;
  if (!found) return false;
  if ((offered || files) && method !== "GET") return false;
  if (imported && method !== "POST") return false;
  if (own && method !== "GET" && method !== "POST") return false;
  const right = own ? "edit_target_model" : offered ? "edit_pipelines" : "add_ingest_files";
  if (!asked.has(right)) {
    json(res, 403, { detail: { error: "right_required", right } });
    return true;
  }
  const dataset = decodeURIComponent(found[1] as string);
  if (!asked.visibleDataset(dataset)) {
    json(res, 404, { detail: "not_found" });
    return true;
  }
  const lists = asked.lists.own.get(dataset) ?? [];
  if (own && method === "GET") {
    // R125 (`DatasetOwnListView`): the version's rows (its file's lines, the header row aside) and when it was kept, none before
    // its first rows; Used by withheld (null) from a reader without edit_pipelines, as the route withholds it (rule 15).
    const counted = (l: FakeOwnList): number | null => (l.version === null || l.rows === undefined ? null : l.rows.split("\n").filter((line) => line !== "").length - 1);
    json(res, 200, [...lists].sort((a, b) => a.name.localeCompare(b.name)).map((l) => ({
      id: l.id, name: l.name, key_column: l.key_column, version: l.version,
      rows: counted(l), changed_at: l.version === null ? null : (l.changed_at ?? null),
      used_by: asked.has("edit_pipelines") ? [...(l.used_by ?? [])] : null,
    })));
    return true;
  }
  if (offered) {
    json(res, 200, [
      ...lists.filter((l) => l.version !== null).map((l) => ({ id: l.id, name: l.name, kind: "reference", version: l.version, deployment_wide: false })),
      ...(asked.lists.subscribed.get(dataset) ?? []).map((l) => ({ id: l.id, name: l.name, kind: "screening", version: l.version, deployment_wide: true })),
    ]);
    return true;
  }
  if (files) {
    json(res, 200, { root: "/ingest", files: (asked.lists.files.get(dataset) ?? []).map((f) => ({ name: f.name, source_location: f.source_location, size_bytes: f.text.length, modified_at: 0, uploaded: true, dataset_id: dataset })) });
    return true;
  }
  if (asked.composite) {
    json(res, 409, { error: "composite_read_only", detail: asked.compositeWords });
    return true;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(asked.body);
  } catch {
    json(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
    return true;
  }
  const given = (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? parsed : {}) as Record<string, unknown>;
  const text = (key: string, max: number): string | undefined => {
    const v = given[key];
    return typeof v === "string" && v.length >= 1 && v.length <= max ? v : undefined;
  };
  if (own) {
    // `DatasetOwnListInput`: a name and a key column, nothing else.
    const name = text("name", 120);
    const key = text("key_column", 120);
    if (name === undefined || key === undefined || Object.keys(given).some((k) => k !== "name" && k !== "key_column")) {
      json(res, 422, { detail: [{ type: "invalid", loc: ["body"], msg: "Input should be a name and a key column" }] });
      return true;
    }
    if (lists.some((l) => l.name.toLowerCase() === name.trim().toLowerCase())) {
      json(res, 422, { detail: { error: "list_refused", detail: LIST_WORDS.alreadyNamed(name.trim()) } });
      return true;
    }
    const made: FakeOwnList = { id: `rl-${++listIds}`, name: name.trim(), key_column: key.trim(), version: null };
    asked.lists.own.set(dataset, [...lists, made]);
    json(res, 201, { id: made.id, dataset_id: dataset, name: made.name, key_column: made.key_column, created_by: asked.personId ?? "analyst-1", created_at: new Date().toISOString() });
    return true;
  }
  // The import: `DatasetOwnListImportInput`, then the file offered, then the list one of the dataset's own.
  const location = text("location", 400);
  if (location === undefined || Object.keys(given).some((k) => !["location", "name", "key_column"].includes(k))) {
    json(res, 422, { detail: [{ type: "invalid", loc: ["body"], msg: "Input should be a location, and a name and key column" }] });
    return true;
  }
  const file = (asked.lists.files.get(dataset) ?? []).find((f) => f.source_location === location);
  if (file === undefined) {
    json(res, 422, { detail: { error: "source_not_offered", detail: LIST_WORDS.notOffered } });
    return true;
  }
  const list = lists.find((l) => l.id === decodeURIComponent(imported?.[2] as string));
  if (list === undefined) {
    json(res, 422, { detail: { error: "list_refused", detail: LIST_WORDS.notNamed } });
    return true;
  }
  if (list.version !== null && list.rows === file.text) {
    json(res, 200, { list_id: list.id, outcome: "unchanged", version: list.version, words: LIST_WORDS.unchanged(list.name, list.version) });
    return true;
  }
  list.version = (list.version ?? 0) + 1;
  list.rows = file.text;
  list.changed_at = new Date().toISOString();
  json(res, 200, { list_id: list.id, outcome: "updated", version: list.version, words: LIST_WORDS.updated(list.name, list.version) });
  return true;
}
