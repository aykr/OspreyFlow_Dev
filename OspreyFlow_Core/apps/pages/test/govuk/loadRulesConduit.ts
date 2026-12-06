/**
 * The fake Conduit's answer to a pipeline's load rules (slice CK1; scenario CH), `GET` and `PUT
 * /v1/investigations/{id}/ingest/recipes/{recipe_id}/checks` as `read_load_checks` and `set_load_checks` (`services/api/app.py`) and
 * `checks_view` and `check_choice` (`services/api/load_checks.py`) answer them. It refuses as the real routes do, in their order
 * (rule 15), which FastAPI fixes: the route's own `dependencies` in the order listed, then the handler's parameters as declared,
 * then the body, then the handler:
 *
 *  1. the right to edit pipelines (`require_right(Right.EDIT_PIPELINES)`): 403 `{"detail": "Missing right: edit_pipelines"}`;
 *  2. the case's gate at the editor's level (`InvestigationEditorDep`): 404 `{"error": "investigation_not_found"}` for a case the
 *     person may not open (none, another unit's, no level), 403 with words for a level too low (a viewer). For the `PUT` it runs
 *     inside `NoLoadingInACompositeCase`, which then refuses a case reading a composite (409 `composite_read_only`, the case's
 *     words) or a drawn dataset (409 `drawn_not_loaded`);
 *  3. the recipe's gate (`AuthorizedStudioRecipeDep`): 404 `{"error": "studio_recipe_not_found"}`, alike for none and another
 *     unit's;
 *  4. the body, `LoadChecksInput` (`extra="forbid"`, at most 100 checks, each `LoadCheck` with `extra="forbid"`, `rule_id` of one
 *     character or more and `on_hit` of `alert` or `hold`): FastAPI's own 422 with a list;
 *  5. `check_choice`: a rule not offered, a hold on a rule that does not run before commit, or a rule twice is 422
 *     `{"detail": {"error": "checks_refused", "message": words}}`.
 *
 * A pipeline is the person's when it is one of their `pipelines` (their unit's). Everything here is synthetic (rule 9).
 */
import type { ServerResponse } from "node:http";

import type { CaseRow, Person } from "../support/fakeConduit.js";

/** One rule as `LoadCheckRule` serialises it. */
export interface FakeRule {
  rule_id: string;
  name: string;
  words: string;
  scope: "this_case" | "deployment";
  trigger: "pre_commit" | "post_commit" | "schedule" | "list_refresh";
  severity: "low" | "medium" | "high";
  status: "pending" | "active";
  can_hold: boolean;
  always_applies: boolean;
  authors_on_hit: "alert" | "hold";
  /** What kind of rule it is (the S4 review's S1): a pattern rule's runs are said in R117's words. */
  kind?: "sentence" | "typology" | "pattern";
}

export interface FakeCheck {
  rule_id: string;
  on_hit: "alert" | "hold";
}

interface Held {
  available: FakeRule[];
  record: { checks: FakeCheck[]; set_by: string; set_at: string } | null;
  /** The rules the step offers by the time a save arrives, when they changed after the page read them (a rule retired meanwhile). */
  atSave?: FakeRule[];
}

const HELD = new WeakMap<Person, Map<string, Held>>();

/** Seeds a pipeline's offered rules (and, if given, what has been chosen) for the person the fake answers. */
export function seedLoadRules(person: Person, recipeId: string, available: FakeRule[], record: Held["record"] = null, atSave?: FakeRule[]): void {
  const all = HELD.get(person) ?? new Map<string, Held>();
  all.set(recipeId, { available, record, ...(atSave === undefined ? {} : { atSave }) });
  HELD.set(person, all);
}

/** Three synthetic rules: one of this case that can hold, one that runs after commit, one for the whole deployment. */
export function RULES(): FakeRule[] {
  return [
    { rule_id: "rule-dupe", name: "Repeated caller", words: "A caller seen more than 20 times in one load", scope: "this_case", trigger: "pre_commit", severity: "medium", status: "active", can_hold: true, always_applies: false, authors_on_hit: "alert" },
    { rule_id: "rule-late", name: "Late-night calls", words: "Calls between midnight and 4am", scope: "this_case", trigger: "post_commit", severity: "low", status: "active", can_hold: false, always_applies: false, authors_on_hit: "alert" },
    { rule_id: "rule-wide", name: "Blocked numbers", words: "A number on the deployment's blocked list", scope: "deployment", trigger: "pre_commit", severity: "high", status: "pending", can_hold: true, always_applies: true, authors_on_hit: "alert" },
  ];
}

/** `CompositeReadOnlyError(name, in_a_case=True)`'s words, as `services/api/dataset_scope.py` says them. */
export const COMPOSITE_CASE_WORDS =
  "This case reads the composite “Harbour prison extract (synthetic)”, which is read-only for now: do this in a case that reads that dataset.";
export const VIEWER_WORDS = "editor access is needed on this case; this account has viewer";

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};

const invalid = (loc: (string | number)[], type: string, msg: string): unknown => ({ detail: [{ type, loc, msg }] });

function viewOf(recipeId: string, held: Held): unknown {
  return {
    recipe_id: recipeId,
    chosen: held.record !== null,
    checks: held.record?.checks ?? [],
    available: held.available,
    set_by: held.record?.set_by ?? null,
    set_at: held.record?.set_at ?? null,
  };
}

export interface LoadRulesAsked {
  method: string;
  caseId: string;
  recipeId: string;
  body: string;
  person: Person;
  has: (...rights: string[]) => boolean;
  visibleCase: (id: string) => CaseRow | undefined;
}

/** Answers the two load-rules routes in their order; false for a method neither takes. */
export function answerLoadRules(res: ServerResponse, asked: LoadRulesAsked): boolean {
  const { method, person } = asked;
  if (method !== "GET" && method !== "PUT") return false;
  // 1. the right.
  if (!asked.has("edit_pipelines")) return json(res, 403, { detail: "Missing right: edit_pipelines" });
  // 2. the case's gate at the editor's level, and for the PUT the composite and drawn refusals after it.
  const opened = asked.visibleCase(asked.caseId);
  if (opened === undefined || (person.casesDenied ?? []).includes(opened.id)) return json(res, 404, { error: "investigation_not_found" });
  if (opened.level === "viewer") return json(res, 403, { detail: VIEWER_WORDS });
  if (method === "PUT") {
    if (person.datasetKind === "composite") return json(res, 409, { error: "composite_read_only", detail: COMPOSITE_CASE_WORDS });
    if (person.datasetKind === "drawn") {
      return json(res, 409, {
        error: "drawn_not_loaded",
        detail: "a drawn dataset is drawn on its board, not loaded: nothing is loaded or run into it, and it reaches another dataset by being merged into it",
      });
    }
  }
  // 3. the recipe's gate: one of the person's unit's pipelines, else not found, alike for none and another unit's.
  const mine = (person.pipelines ?? []).some((p) => String(p["recipe_id"]) === asked.recipeId);
  if (!mine) return json(res, 404, { error: "studio_recipe_not_found" });
  const held = HELD.get(person)?.get(asked.recipeId) ?? { available: [], record: null };
  if (method === "GET") return json(res, 200, viewOf(asked.recipeId, held));
  // 4. the body, as `LoadChecksInput` takes it.
  let parsed: unknown;
  try {
    parsed = JSON.parse(asked.body);
  } catch {
    return json(res, 422, invalid(["body"], "json_invalid", "JSON decode error"));
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return json(res, 422, invalid(["body"], "model_attributes_type", "Input should be a valid dictionary"));
  for (const key of Object.keys(parsed)) if (key !== "checks") return json(res, 422, invalid(["body", key], "extra_forbidden", "Extra inputs are not permitted"));
  const given = (parsed as { checks?: unknown }).checks ?? [];
  if (!Array.isArray(given)) return json(res, 422, invalid(["body", "checks"], "list_type", "Input should be a valid list"));
  if (given.length > 100) return json(res, 422, invalid(["body", "checks"], "too_long", "List should have at most 100 items"));
  const checks: FakeCheck[] = [];
  for (const [i, item] of (given as unknown[]).entries()) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return json(res, 422, invalid(["body", "checks", i], "model_attributes_type", "Input should be a valid dictionary"));
    for (const key of Object.keys(item)) if (key !== "rule_id" && key !== "on_hit") return json(res, 422, invalid(["body", "checks", i, key], "extra_forbidden", "Extra inputs are not permitted"));
    const c = item as { rule_id?: unknown; on_hit?: unknown };
    if (typeof c.rule_id !== "string" || c.rule_id.length < 1) return json(res, 422, invalid(["body", "checks", i, "rule_id"], "string_type", "Input should be a valid string"));
    const onHit = c.on_hit ?? "alert";
    if (onHit !== "alert" && onHit !== "hold") return json(res, 422, invalid(["body", "checks", i, "on_hit"], "literal_error", "Input should be 'alert' or 'hold'"));
    checks.push({ rule_id: c.rule_id, on_hit: onHit });
  }
  // 5. `check_choice`, against the rules the step offers.
  const byId = new Map((held.atSave ?? held.available).map((r) => [r.rule_id, r]));
  const seen = new Set<string>();
  for (const check of checks) {
    const rule = byId.get(check.rule_id);
    if (rule === undefined) return json(res, 422, { detail: { error: "checks_refused", message: `There is no rule “${check.rule_id}” in this case to attach.` } });
    if (check.on_hit === "hold" && rule.trigger !== "pre_commit") {
      return json(res, 422, { detail: { error: "checks_refused", message: `“${rule.name}” runs after the load commits, so a hit cannot hold its rows.` } });
    }
    if (seen.has(check.rule_id)) return json(res, 422, { detail: { error: "checks_refused", message: `“${rule.name}” is attached twice.` } });
    seen.add(check.rule_id);
  }
  held.record = { checks, set_by: person.id ?? "analyst-1", set_at: "2026-11-28T12:00:00Z" };
  const all = HELD.get(person) ?? new Map<string, Held>();
  all.set(asked.recipeId, held);
  HELD.set(person, all);
  return json(res, 200, viewOf(asked.recipeId, held));
}
