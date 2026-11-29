/**
 * A pipeline's definition on the GOV.UK tree (slice IS4d; ADR-140 decision 3 and Amendments 22 and 23; the owner's O6 (a);
 * `spec/09_INGEST_STUDIO.md` §1.5, item 10; Scenario PD, rows PD27 to PD37):
 *
 *   GET  …/studio/pipelines?case=<case>&pipeline=<pipeline>&view=definition   `GET …/ingest/recipes/{id}/pipeline/yaml`
 *   POST /studio/pipelines   `_csrf`, `case`, `pipeline`, `text`               `PUT …/ingest/recipes/{id}/pipeline/yaml` with `{text}`
 *
 * **Who may edit it** (O6 (a)): whoever the Conduit lets save the pipeline. The page draws the form for a draft whose case the
 * person holds at the editor's level or above; for a viewer, or a deployed pipeline, it draws the text with the words for why. It
 * never refuses a save from its own guess of a right: an expert step changed without `write_sql_transforms`, a composite case, a
 * gate's refusal, are each the Conduit's to say, and the page says them in the Conduit's words, with what was typed kept.
 *
 * **Not an expression language (rule 8).** The text is a declaration, read by the Conduit with `yaml.safe_load` and never run;
 * the page adds nothing to it, and nothing on the view runs. The page's word is "definition": where the Conduit's own refusal says
 * "YAML", the page says "definition".
 */
import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import { PIPELINES_WORDS } from "./views/pipelinesWords.js";

export const DEFINITION_WORDS = {
  link: "Definition",
  heading: (name: string, version: string) => `The definition of ${name}, version ${version}`,
  lede: "The pipeline's definition: its steps, each with its settings, and the lines between them, as the Studio keeps them.",
  declaration: "The definition is a declaration, read and never run: changing it changes the steps, as the drawer's forms do.",
  label: "The pipeline's definition",
  hint: "Each step's settings, and the lines between steps. A step that runs SQL needs the right to write SQL transforms.",
  save: "Save the definition",
  saved: "The definition is saved.",
  stale: "Someone changed this pipeline since you opened its definition, so nothing was saved. Your text is kept below: open the definition again to see the change.",
  viewer: "To change this definition you need the editor's level on this case.",
  deployed: "This pipeline is deployed, so its definition is not changed here: open a new version of it to change it.",
  problemTitle: "There is a problem",
  notSaved: "The definition was not saved.",
  refused: "This pipeline is no longer one of this dataset's, so its definition was not saved.",
  unreadable: "The definition could not be read just now. Try again in a few minutes.",
  notSent: "The definition could not be saved just now. Nothing has changed. Try again in a few minutes.",
  back: "Back to the steps",
  ended: PIPELINES_WORDS.ended,
} as const;

export interface DefinitionView {
  heading: string;
  /** The text: as the Conduit wrote it, or as the person typed it when a save was refused. `null` when it could not be read. */
  text: string | null;
  /** The text as the Conduit wrote it when the person opened it: sent back with the save, and checked again just before it (O7). */
  base: string;
  editable: boolean;
  /** Why the text is read-only, in words; `null` when it may be edited. */
  why: string | null;
  saved: boolean;
  /** A refused save's words, each one line of the error summary. */
  problems: string[];
  /** A failure, said in an alert in the text's place. */
  alert: string | null;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<{ status: number; json: unknown }> {
  try {
    const reply = await conduit(call);
    return { status: reply.status, json: reply.json };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return { status: 0, json: undefined };
    throw error;
  }
}

const path = (caseId: string, pipelineId: string): string => v1("investigations", caseId, "ingest", "recipes", pipelineId, "pipeline", "yaml");

/** The page's word for the Conduit's: "definition" where it says "YAML". */
const inPageWords = (said: string): string => said.replace(/\bthe YAML\b/g, "the definition").replace(/\bYAML\b/g, "definition");

/** The levels at which the Conduit lets a person save (`InvestigationEditorDep`). */
const SAVES = new Set(["editor", "author", "owner"]);

/** The definition, read for the view; `typed` and `problems` when a save was refused. */
export async function definitionOf(
  conduit: Conduit,
  at: { caseId: string; pipelineId: string; name: string; version: string; level: string | undefined; status: unknown },
  after: { saved: boolean; typed?: string; problems?: string[]; base?: string },
): Promise<DefinitionView> {
  const editable = SAVES.has(at.level ?? "") && at.status === "draft";
  const why = editable ? null : !SAVES.has(at.level ?? "") ? DEFINITION_WORDS.viewer : DEFINITION_WORDS.deployed;
  const base = { heading: DEFINITION_WORDS.heading(at.name, at.version), editable, why, saved: after.saved && after.problems === undefined, problems: after.problems ?? [] };
  if (after.typed !== undefined) return { ...base, editable: true, why: null, text: after.typed, base: after.base ?? "", alert: null };
  const read = await ask(conduit, { path: path(at.caseId, at.pipelineId) });
  if (read.status === 401) return { ...base, text: null, base: "", alert: DEFINITION_WORDS.ended };
  const text = textOf(read);
  if (text === undefined) return { ...base, text: null, base: "", alert: DEFINITION_WORDS.unreadable };
  return { ...base, text, base: text, alert: null };
}

/** A read's text, or `undefined` for an answer that is not exactly `{text}`. */
const textOf = (read: { status: number; json: unknown }): string | undefined =>
  read.status === 200 && isObject(read.json) && typeof read.json["text"] === "string" && Object.keys(read.json).length === 1 ? read.json["text"] : undefined;

/**
 * The save: the stored definition read again and held to `base`, the text the person began from (the owner's O7 (a): the PUT
 * carries no expected version, so a change made meanwhile is caught here, not atomically); then one PUT of exactly the text.
 * `null` when it is saved; otherwise the words of why not, each one line.
 */
export async function saveDefinition(conduit: Conduit, at: { caseId: string; pipelineId: string }, text: string, base: string | undefined): Promise<string[] | null> {
  const now = await ask(conduit, { path: path(at.caseId, at.pipelineId) });
  const stored = textOf(now);
  if (now.status === 401) return [DEFINITION_WORDS.ended];
  if (now.status === 403 || now.status === 404) return [DEFINITION_WORDS.refused];
  if (stored === undefined) return [DEFINITION_WORDS.notSent];
  // A browser sends a form's line breaks as CR LF (the HTML form encoding), so the two are compared with line breaks alike.
  const lines = (t: string): string => t.replace(/\r\n?/g, "\n");
  if (base === undefined || lines(stored) !== lines(base)) return [DEFINITION_WORDS.stale];
  const answer = await ask(conduit, { method: "PUT", path: path(at.caseId, at.pipelineId), json: { text } });
  if (answer.status === 200) return null;
  const said = isObject(answer.json) ? answer.json : {};
  const problems = Array.isArray(said["problems"]) ? said["problems"].filter((p): p is string => typeof p === "string") : [];
  const detail = said["detail"];
  // The gate's refusals and the expert right's (422 and 403, each with its problems), in the Conduit's words.
  if (problems.length > 0 && (answer.status === 422 || answer.status === 403)) return problems.map(inPageWords);
  // A composite case's refusal and the store's draft-only rule, in their words.
  if (answer.status === 409 && said["error"] === "composite_read_only" && typeof detail === "string") return [detail];
  if (answer.status === 409 && said["error"] === "studio_recipe_not_a_draft") return [DEFINITION_WORDS.deployed];
  // The case's level (a viewer's forged save) and every other refusal of the person, in the viewer's words or the list's.
  if (answer.status === 403) return [DEFINITION_WORDS.viewer];
  if (answer.status === 404) return [DEFINITION_WORDS.refused];
  if (answer.status === 401) return [DEFINITION_WORDS.ended];
  return [DEFINITION_WORDS.notSent];
}
