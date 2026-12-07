/**
 * The fake Conduit's answer to a source's governance edit and its default marking (slice IS5b3; scenario SN, rows SN23 to SN32), and
 * the handling scheme they are chosen from, as `services/api/app.py` and `services/api/sources.py` answer them:
 *
 *   PATCH /v1/datasets/{d}/sources/{s}/governance        `edit_dataset_source_governance`
 *   PUT   /v1/datasets/{d}/sources/{s}/default-marking   `set_dataset_source_default_marking`
 *   GET   /v1/handling-scheme                            `get_handling_scheme_route`
 *
 * It refuses as the real routes do, in their order (rule 15), which FastAPI fixes:
 *
 *  1. the route's own dependencies, in the order listed: for the governance edit `edit_pipelines`, then `add_ingest_files`, then
 *     `NoLoadingAComposite` (which runs the dataset's gate first: 404, then the composite's 409); for the default marking
 *     `publish_pipelines`, then `add_ingest_files`, then the Source author role (`edit_pipelines`), then `NoLoadingAComposite`;
 *  2. the handler's parameters: the dataset's gate again, the body (`SourceGovernanceInput`: `handling` an object whose `units` is a
 *     list of non-empty names, `legal_basis`, `refresh`; `SourceDefaultMarkingInput`, `extra="forbid"`, `default_marking` a string
 *     of 1 to 64 characters or null), then for the default marking the Source approver role (`publish_pipelines`, held already);
 *  3. the handler: the source (404 `not_found`, alike for another dataset's and none); then **SE2's three checks**, only of a marking
 *     the edit changes (`governance_marking_problems`, word for word: not in the scheme, above the editor's clearance, above the
 *     deployment's highest marking, below the source's current marking, or left out on a marked source), 422
 *     `governance_marking_refused` with `problems`; the default marking's own (`default_marking_problems`), 422
 *     `default_marking_refused`; then a seeded race, 409 `source_changed`; then the write: a new version, and the deployed pipelines
 *     reading it named as needing attention.
 *
 * The scheme and the ceiling are the fake's: OFFICIAL, OFFICIAL-SENSITIVE, SECRET, TOP SECRET, and a ceiling of SECRET. Synthetic
 * (rule 9).
 */
import type { ServerResponse } from "node:http";

import type { Person } from "../support/fakeConduit.js";

export const SCHEME = {
  name: "synthetic",
  classification: ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET", "TOP SECRET"],
  // As the real scheme answers them: HC-1 open (any reader cleared may read its rows), HC-2 restricted (ADR-140 Amendment 28, C-2237).
  handling_codes: { "HC-1": { label: "Share within the team", dissemination: "permitted" }, "HC-2": { label: "Named people only", dissemination: "restricted" } },
  action_codes: {},
  sanitisation_codes: {},
};
const CEILING = "SECRET";

/**
 * ADR-140 Amendment 28 as the conductor's C-2237 corrected it, word for word (`received_code_problems`): a code judged as reading judges
 * it. One the scheme does not hold is refused; an open one passes; a restricted one must be the person's own, with the rows' unit theirs
 * (the fake's every person is of unit-1, as its `GET /v1/me` says).
 */
export function codeProblems(code: string, handling: Record<string, unknown>, person: Person): string[] {
  const held = (SCHEME.handling_codes as Record<string, { dissemination: string }>)[code];
  if (held === undefined) return [`the handling code ${code} is not one of the ${SCHEME.name} handling scheme's codes`];
  if (held.dissemination !== "restricted") return [];
  // Where a column names a unit part, every unit a cell may name (`units`) must be the person's too (the M1 re-check's S1).
  const columns = (handling["handling_columns"] ?? {}) as Record<string, unknown>;
  const cellUnits = "owning_unit" in columns || "originator" in columns ? (Array.isArray(handling["units"]) ? (handling["units"] as unknown[]) : [null]) : [];
  if ((person.receivableCodes ?? []).includes(code) && [handling["owning_unit"], handling["originator"]].includes("unit-1") && cellUnits.every((u) => u === "unit-1")) return [];
  return [`the handling code ${code} is restricted to those who receive it, in the rows' own unit, and you may not read rows given it: a source's rows are never given a code the person declaring it could not read`];
}

/** What a write answers beside the source: the deployed pipelines reading it, by label, and a race to answer instead. */
const EXTRA = new WeakMap<Person, { needsAttention: string[]; raceOn?: Set<string> }>();
export function seedGovernance(person: Person, extra: { needsAttention: string[]; raceOn?: string[] }): void {
  EXTRA.set(person, { needsAttention: extra.needsAttention, ...(extra.raceOn ? { raceOn: new Set(extra.raceOn) } : {}) });
}

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};
const pydantic = (res: ServerResponse, loc: (string | number)[], msg: string): true => json(res, 422, { detail: [{ type: "value_error", loc, msg }] });

/** `marking_problems`, word for word (also the registration's own check: `sourceRegisterConduit.ts`). */
export function markingProblems(marking: string, own: unknown, clearance: string, subject: string, lowering: string, ownName: string): string[] {
  const levels = SCHEME.classification;
  if (!levels.includes(marking)) return [`'${marking}' is not a classification of the ${SCHEME.name} handling scheme: use one of ${levels.join(", ")}`];
  const problems: string[] = [];
  if (!levels.includes(clearance) || levels.indexOf(marking) > levels.indexOf(clearance)) {
    problems.push(`${subject} is above your clearance: a source's rows are never marked higher than the person declaring it may read`);
  }
  if (levels.indexOf(marking) > levels.indexOf(CEILING)) problems.push(`${subject} is above this deployment's highest marking, ${CEILING}`);
  if (typeof own === "string" && levels.includes(own) && levels.indexOf(marking) < levels.indexOf(own)) {
    problems.push(`${subject} is below the source's ${ownName} marking, ${own}: ${lowering}`);
  }
  return problems;
}

export interface GovernanceAsked {
  method: string;
  dataset: string;
  sourceId: string;
  /** "governance" or "default-marking". */
  route: string;
  body: string;
  person: Person;
  clearance: string;
  has: (...rights: string[]) => boolean;
  visibleDataset: (id: string) => boolean;
  compositeWords: string;
}

export function answerGovernance(res: ServerResponse, asked: GovernanceAsked): boolean {
  const { method, route, person } = asked;
  if (!((route === "governance" && method === "PATCH") || (route === "default-marking" && method === "PUT"))) return false;
  const rights = route === "governance" ? ["edit_pipelines", "add_ingest_files"] : ["publish_pipelines", "add_ingest_files"];
  for (const right of rights) if (!asked.has(right)) return json(res, 403, { detail: `Missing right: ${right}` });
  if (route === "default-marking" && !asked.has("edit_pipelines")) {
    return json(res, 403, { detail: "You may not edit pipelines here. It is held by the Data Engineer role, or by a custom role an administrator gives it to; ask an administrator in Admin › Roles." });
  }
  if (!asked.visibleDataset(asked.dataset)) return json(res, 404, { detail: "not_found" });
  if (person.datasetKind === "composite") return json(res, 409, { error: "composite_read_only", detail: asked.compositeWords });
  let sent: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(asked.body);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
    sent = parsed as Record<string, unknown>;
  } catch {
    return pydantic(res, ["body"], "Input should be a valid dictionary");
  }
  if (route === "governance") {
    const handling = sent["handling"];
    if (typeof handling !== "object" || handling === null || Array.isArray(handling)) return pydantic(res, ["body", "handling"], "Field required");
    const units = (handling as Record<string, unknown>)["units"];
    if (units !== undefined && (!Array.isArray(units) || units.some((u) => typeof u !== "string" || u.trim() === ""))) {
      return pydantic(res, ["body", "handling"], "Value error, handling units must be a list of non-empty unit names");
    }
  } else {
    if (Object.keys(sent).some((k) => k !== "default_marking")) return json(res, 422, { detail: [{ type: "extra_forbidden", loc: ["body"], msg: "Extra inputs are not permitted" }] });
    const d = sent["default_marking"];
    if (!(d === null || d === undefined || (typeof d === "string" && d.length >= 1 && d.length <= 64))) {
      return json(res, 422, { detail: [{ type: "string_too_short", loc: ["body", "default_marking"], msg: "String should have at least 1 character" }] });
    }
  }
  const found = (person.sources ?? []).find((s) => s["id"] === asked.sourceId && s["dataset_id"] === asked.dataset);
  if (found === undefined) return json(res, 404, { detail: "not_found" });
  const current = (found["handling"] as Record<string, unknown>)["classification"];
  const extra = EXTRA.get(person) ?? { needsAttention: [] };
  if (route === "governance") {
    const handling = sent["handling"] as Record<string, unknown>;
    const marking = handling["classification"];
    let problems: string[] = [];
    if (marking !== current) {
      problems =
        marking === undefined || marking === null
          ? [`the marking is left out, which is below the source's current marking, ${String(current)}: an edit never lowers a marking`]
          : typeof marking !== "string"
            ? [`the marking must be one of the ${SCHEME.name} handling scheme's classifications`]
            : markingProblems(marking, current, asked.clearance, "the marking", "an edit never lowers a marking", "current");
    }
    // ADR-140 Amendment 28, word for word (`handling_code_problems`): a code the edit changes, or whose units it changes, judged as reading judges it.
    const code = handling["handling_code"];
    const currentCode = (found["handling"] as Record<string, unknown>)["handling_code"];
    if ((code === undefined || code === null || code === "") && typeof currentCode === "string" && currentCode !== "") {
      // The conductor's ruling S-R1: an edit never removes a source's code.
      problems.push(`the handling code is left out, which would remove the source's code ${currentCode}: an edit never removes a handling code`);
    } else if (typeof code === "string" && code !== "") {
      const kept = found["handling"] as Record<string, unknown>;
      const moved = ["owning_unit", "originator", "units", "handling_columns"].some((u) => JSON.stringify(handling[u]) !== JSON.stringify(kept[u]));
      if (code !== currentCode || moved) problems.push(...codeProblems(code, handling, person));
    }
    if (problems.length > 0) return json(res, 422, { error: "governance_marking_refused", problems });
    if (extra.raceOn?.has(asked.sourceId)) {
      return json(res, 409, { error: "source_changed", message: "the source was edited by someone else while this edit was being checked, so nothing was written: try again" });
    }
    found["handling"] = handling;
    found["legal_basis"] = (sent["legal_basis"] as string | null | undefined) ?? null;
    if (sent["refresh"]) found["refresh"] = { ...(found["refresh"] as Record<string, unknown>), ...(sent["refresh"] as Record<string, unknown>) };
  } else {
    const marking = typeof sent["default_marking"] === "string" ? (sent["default_marking"] as string).trim() : null;
    if (marking !== null) {
      const problems = markingProblems(marking, current, asked.clearance, "the default marking", "a default never lowers a marking", "own");
      if (problems.length > 0) return json(res, 422, { error: "default_marking_refused", problems });
    }
    if (marking === found["default_marking"]) return json(res, 200, { source: found, needs_attention: [] });
    found["default_marking"] = marking;
    found["default_marking_set_by"] = person.id ?? "analyst-1";
    found["default_marking_set_at"] = "2026-11-29T10:00:00Z";
  }
  found["version"] = (found["version"] as number) + 1;
  return json(res, 200, { source: found, needs_attention: extra.needsAttention });
}
