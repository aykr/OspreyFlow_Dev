/**
 * A case's assessment page's words and the views it is drawn from (slice AE1; ADR-152 decisions 5, 6 and 12; FUNCTIONS row
 * `assessment-export`; scenario AS). Nothing here is a call or a right: a word, or a function from what the Conduit answered (or what a
 * form sent) to what the template draws or the call carries.
 *
 * The column headings and the empty-list sentences are this page's own; where the React tab (`apps/workspace/src/assessment/
 * JudgementsPanel.tsx`) has words for the same thing ("Statement", "Supporting evidence", "Contradicting evidence", "Assumptions"),
 * they are its words. The evidence is counted as the React tab counts it: the number of supporting items the route sent, and no
 * other count (decision 5). Who recorded a judgement or raised a gap is left out for 0.7.0 (the owner, 26 November 2026).
 *
 * **The strict reader.** A body is read field by field against the routes' models (`Judgement`, `IntelligenceGap` and `Assumption` in
 * `packages/schemas/domain.py`, `Yardstick` and `YardstickBand` in `packages/ontology/yardstick.py`): every field of the census must be
 * there, of its type, or the body is not a view (`undefined`), said as "could not be read", never as an empty list (rule 2).
 * **The field census.** `CENSUS` names, for each model, the fields the page draws, the fields it uses without drawing them, and the
 * fields it leaves out; Scenario AS's "Left out, by field name" sentence names the same, and
 * `tests/glass_trees/test_govuk_assessment_scenario.py` holds both to the models' own fields.
 *
 * A saved view's nodes are named as the drawing boards page names an item (`boardsWords.ts`, `nodeOf` and `itemLabel`, the React
 * board's rule), after their type, as the React tab names an option ("Organisation: Northgate Supplies Ltd").
 *
 * The view keeps every judgement, gap and assumption the Conduit sent, in the order it sent them: nothing here removes, sorts or counts
 * beyond the lengths of the lists it was sent. Plain words, British English.
 */
import { BOARDS_WORDS, itemLabel, limitView, readEdge, readNode } from "./boardsWords.js";

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const ASSESSMENT_WORDS = {
  title: "Assessment",
  lede: "The case's judgements, intelligence gaps and assumptions, as you may see them.",
  contentsTitle: "Contents",
  judgements: "Judgements",
  judgementsCaption: "Judgements recorded in this case",
  judgementColumns: ["Statement", "Probability", "Evidence", "Review"],
  noJudgements: "No judgements are recorded for this case.",
  evidence: (n: number): string => counted(n, "supporting item", "supporting items"),
  replaced: "Rests on evidence that has since been replaced",
  flagged: (reason: string): string => `Flagged for review: ${reason}`,
  notFlagged: "Not flagged",
  gaps: "Intelligence gaps",
  gapsCaption: "Intelligence gaps recorded in this case",
  gapColumns: ["Question", "Status", "Linked entities"],
  noGaps: "No intelligence gaps are recorded for this case.",
  statuses: { open: "Open", tasked: "Tasked", answered: "Answered", closed: "Closed" },
  linked: (n: number): string => (n === 0 ? "None" : counted(n, "linked entity", "linked entities")),
  assumptions: "Assumptions",
  assumptionsCaption: "Assumptions recorded in this case",
  assumptionColumns: ["Statement", "If it is false", "Linked judgements"],
  noAssumptions: "No assumptions are recorded for this case.",
  noLinkedJudgements: "None",
  // The forms (an offer: the Conduit decides every write).
  record: "Record an assessment",
  recordLede: "Each form records one item in this case. Nothing can be changed or removed once recorded.",
  rightsUnread: "Your rights could not be read just now, so no form is offered.",
  formsUnread: "The forms could not be drawn just now. Nothing has changed. Try again in a few minutes.",
  chooseHeading: "Choose a saved view",
  chooseLede: "The forms' evidence, and what is exported, come from one of the case's saved views. Choose a view to list its items.",
  chooseLabel: "Saved view",
  chooseButton: "Use this view",
  noViews: "This case has no saved views to choose evidence from. Save a view on the case's page first.",
  chosen: (name: string): string => `Evidence is listed from the saved view "${name}".`,
  notChosen: "No view is chosen, so no evidence is listed.",
  emptyView: "The chosen view holds nothing you may see.",
  tooLarge: (wouldBe: number, kind: string, cap: number): string =>
    `This view is too large to list: ${wouldBe.toLocaleString("en-GB")} ${kind} against a limit of ${cap.toLocaleString("en-GB")}. No evidence is listed from it.`,
  tooLargeOptions: "You can:",
  judgementHeading: "Record a judgement",
  statement: "Statement",
  probability: "Probability",
  supporting: "Supporting evidence",
  supportingHint: "Choose at least one item.",
  contradicting: "Contradicting evidence",
  noEvidence: "Choose a saved view above to list its items.",
  saveJudgement: "Save the judgement",
  gapHeading: "Record an intelligence gap",
  question: "Question",
  linkedEntities: "Linked entities",
  saveGap: "Save the gap",
  assumptionHeading: "Record an assumption",
  ifFalse: "If it is false",
  ifFalseHint: "What follows if this assumption turns out to be false.",
  linkedJudgements: "Linked judgements",
  noJudgementsToLink: "No judgements are recorded to link to.",
  saveAssumption: "Save the assumption",
  // What the forms say.
  errorTitle: "There is a problem",
  errorPrefix: "Error:",
  enterStatement: "Enter the judgement's statement.",
  chooseProbability: "Choose a probability.",
  chooseSupporting: "Choose at least one item of supporting evidence.",
  unverifiableCitation: "One or more of the items you chose could not be confirmed as something you may see. Choose the evidence again.",
  enterQuestion: "Enter the gap's question.",
  unverifiableEntity: "One or more of the linked entities could not be confirmed as something you may see in this case. Choose them again.",
  enterAssumption: "Enter the assumption's statement.",
  enterIfFalse: "Say what follows if the assumption is false.",
  unverifiableJudgement: "One or more of the linked judgements could not be confirmed as something you may see in this case. Choose them again.",
  refusedWrite: "The entry was not accepted. Nothing was saved.",
  bannerTitle: "Success",
  done: { judgement: "The judgement is recorded.", gap: "The intelligence gap is recorded.", assumption: "The assumption is recorded." },
  writeFailedTitle: "Nothing was saved",
  writeFailed: "The entry could not be saved just now. Nothing was saved. Try again in a few minutes.",
  unreadable: "This case's assessment could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  // The export (slice AE2). The kinds, the blocked list's sentences and the reasons are the React panel's
  // (`apps/workspace/src/export/ExportPanel.tsx`); "Someone who may override must export this." is the pack export's draft's (GR6a2).
  exportHeading: "Export",
  exportLede: (name: string): string => `Exports what you may see of the saved view "${name}", as a file marked with its handling. Each export is recorded.`,
  exportNoView: "Choose a saved view above to export from it.",
  exportEmpty: "The chosen view holds nothing you may see, so there is nothing to export.",
  exportTooLarge: "The chosen view is too large to export.",
  whatToExport: "What to export",
  kinds: { subgraph: "A subgraph (JSON)", report: "The assessment as a report (HTML)" },
  exportButton: "Export",
  chooseKind: "Choose what to export.",
  blockedHard: "The following item cannot be included in this export:",
  blockedSoft: "The following item requires an originator's sign-off before this export can proceed:",
  reasons: { access_denied: "access denied", citation_unverifiable: "evidence not verifiable", consult_originator: "consult originator" },
  blockedItem: (label: string, reason: string): string => `${label} — ${reason}`,
  overrideNotYours: "Someone who may override must export this.",
  overrideLede: "To export past this block, give a justification and the originator's reference. Both are recorded.",
  justification: "Justification",
  originatorReference: "Originator reference",
  overrideButton: "Export with override",
  enterJustification: "Enter a justification.",
  justificationTooLong: "The justification must be 2,000 characters or fewer.",
  enterReference: "Enter the originator reference.",
  referenceTooLong: "The originator reference must be 200 characters or fewer.",
  exportRefused: "The export was not accepted. Nothing was exported.",
  editorOnlyTitle: "You cannot export from this case",
  editorOnly: "Only an editor of this case can export.",
  exportFailedTitle: "Nothing was exported",
  exportFailed: "The export could not be made just now. Nothing was exported. Try again in a few minutes.",
  // REQ-044: what a person without each right was doing (a right not named here is said as "do this").
  rightDoing: {
    investigate: "read a case's assessment",
    record_assessment: "record an assessment in a case",
    export: "export from a case",
    export_override: "export past an originator's block",
  },
  rightDoingOther: "do this",
  // A problem with the whole form, not one field (REQ-008: the summary links only to fields), and what to do about it (REQ-044).
  formProblemTodo: "Change what is needed below and send it again.",
  toPage: "Back to the assessment",
  toCase: "Back to the case",
  back: "Back to Home",
} as const;

/** Each model the page reads: the fields it draws, those it uses without drawing them, and those it leaves out (Scenario AS names the
 * last). */
export const CENSUS = {
  Judgement: { drawn: ["statement", "probability_band", "supporting", "resolved_citations", "flagged_for_review", "flag_reason"], used: ["id"], left: ["investigation_id", "contradicting", "author", "author_name", "created_at"] },
  IntelligenceGap: { drawn: ["question", "linked_entities", "status"], left: ["id", "investigation_id", "raised_by", "raised_by_name", "created_at"] },
  Assumption: { drawn: ["statement", "if_false_impact", "linked_judgements"], left: ["id", "investigation_id", "created_at"] },
  Yardstick: { drawn: ["bands"], left: ["name"] },
  YardstickBand: { drawn: ["label"], left: ["lower", "upper"] },
  // The export (slice AE2): its answer's mark and manifest go into the file, never onto the page; the threshold into the call.
  ExportResult: { drawn: [], used: ["mark", "manifest"], left: ["ledger_entry_id"] },
  ThresholdResponse: { drawn: [], used: ["threshold"], left: [] },
} as const;

/** `IntelligenceGap.status`'s own values, which `tests/glass_trees/test_govuk_assessment_scenario.py` holds to the model. */
export const GAP_STATUSES = ["open", "tasked", "answered", "closed"] as const;
/** The right that offers the forms: `Right.RECORD_ASSESSMENT`, which the three saves ask for. */
export const RECORD_ASSESSMENT = "record_assessment";
/** The rights that offer the export and its override (slice AE2): `Right.EXPORT` and `Right.EXPORT_OVERRIDE`, which the route asks for. */
export const EXPORT = "export";
export const EXPORT_OVERRIDE = "export_override";
/** The two kinds this page exports (the chart is AE3's). */
export const EXPORT_KINDS = ["subgraph", "report"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];
/** The override's fields' limits (the pack export's draft's, GR6a2, so the two pages agree). */
export const JUSTIFICATION_MAX = 2000;
export const REFERENCE_MAX = 200;

// ---------------------------------------------------------------------------------------------------- the strict reader

type Check = (value: unknown) => boolean;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText: Check = (value) => typeof value === "string";
const isTexts: Check = (value) => Array.isArray(value) && (value as unknown[]).every(isText);
const isNumber: Check = (value) => typeof value === "number" && Number.isFinite(value);
const isFlag: Check = (value) => typeof value === "boolean";
const isTime: Check = (value) => typeof value === "string" && !Number.isNaN(new Date(value).getTime());
const orNull = (check: Check): Check => (value) => value === null || check(value);
const oneOf = (values: readonly string[]): Check => (value) => values.some((known) => known === value);
const listOf = (check: Check): Check => (value) => Array.isArray(value) && (value as unknown[]).every(check);
const isTextMap: Check = (value) => isObject(value) && Object.values(value).every(isText);

type Model = keyof typeof CENSUS;
type Fields<M extends Model> = (typeof CENSUS)[M] extends { used: readonly string[] }
  ? (typeof CENSUS)[M]["drawn" | "used" | "left"][number]
  : (typeof CENSUS)[M]["drawn" | "left"][number];
/** One record of a model: every field of its census line has its check, so a field with no check cannot be written. */
type Shape<M extends Model> = Record<Fields<M>, Check>;

const shaped = <M extends Model>(shape: Shape<M>): Check => (value) =>
  isObject(value) && Object.entries<Check>(shape).every(([field, check]) => check(value[field]));

const isJudgement = shaped<"Judgement">({
  id: isText, investigation_id: isText, statement: isText, probability_band: isText, supporting: isTexts, contradicting: isTexts,
  resolved_citations: isTextMap, author: isText, author_name: orNull(isText), created_at: isTime, flagged_for_review: isFlag, flag_reason: orNull(isText),
});
const isGap = shaped<"IntelligenceGap">({
  id: isText, investigation_id: isText, question: isText, raised_by: isText, raised_by_name: orNull(isText), linked_entities: isTexts,
  status: oneOf(GAP_STATUSES), created_at: isTime,
});
const isAssumption = shaped<"Assumption">({
  id: isText, investigation_id: isText, statement: isText, if_false_impact: isText, linked_judgements: isTexts, created_at: isTime,
});
const isBand = shaped<"YardstickBand">({ label: isText, lower: isNumber, upper: isNumber });
const isYardstick = shaped<"Yardstick">({ name: isText, bands: listOf(isBand) });

/** What the strict reader has proved of a judgement, in the fields the page uses. */
interface Judgement {
  id: string;
  statement: string;
  probability_band: string;
  supporting: string[];
  resolved_citations: Record<string, string>;
  flagged_for_review: boolean;
  flag_reason: string | null;
}

interface Gap {
  question: string;
  linked_entities: string[];
  status: (typeof GAP_STATUSES)[number];
}

interface Assumption {
  statement: string;
  if_false_impact: string;
  linked_judgements: string[];
}

/** The list under `key` of a list route's body (`JudgementListResponse` and its two twins), each read by `check`. */
function listIn<T>(body: unknown, key: string, check: Check): T[] | undefined {
  if (!isObject(body)) return undefined;
  const list = body[key];
  return Array.isArray(list) && (list as unknown[]).every(check) ? (list as T[]) : undefined;
}

// ---------------------------------------------------------------------------------------------------- the lists

export interface JudgementRow {
  statement: string;
  band: string;
  evidence: string;
  replaced: boolean;
  review: string;
}

export interface GapRow {
  question: string;
  status: string;
  linked: string;
}

export interface AssumptionRow {
  statement: string;
  ifFalse: string;
  linked: string[];
}

export interface Lists {
  judgements: JudgementRow[];
  gaps: GapRow[];
  assumptions: AssumptionRow[];
  /** The judgements this reader was sent, by id and statement: an assumption's links, and the assumption form's checkboxes. */
  shown: { id: string; statement: string }[];
}

/** The three lists as the page draws them, from the three routes' bodies in the order sent; `undefined` when any body is not its route's. */
export function listsOf(judgementsBody: unknown, gapsBody: unknown, assumptionsBody: unknown): Lists | undefined {
  const judgements = listIn<Judgement>(judgementsBody, "judgements", isJudgement);
  const gaps = listIn<Gap>(gapsBody, "gaps", isGap);
  const assumptions = listIn<Assumption>(assumptionsBody, "assumptions", isAssumption);
  if (judgements === undefined || gaps === undefined || assumptions === undefined) return undefined;
  const statements = new Map(judgements.map((j) => [j.id, j.statement]));
  return {
    judgements: judgements.map((j) => ({
      statement: j.statement,
      band: j.probability_band,
      evidence: ASSESSMENT_WORDS.evidence(j.supporting.length),
      replaced: Object.keys(j.resolved_citations).length > 0,
      review: j.flagged_for_review && j.flag_reason ? ASSESSMENT_WORDS.flagged(j.flag_reason) : j.flagged_for_review ? ASSESSMENT_WORDS.flagged("no reason was recorded") : ASSESSMENT_WORDS.notFlagged,
    })),
    gaps: gaps.map((g) => ({ question: g.question, status: ASSESSMENT_WORDS.statuses[g.status], linked: ASSESSMENT_WORDS.linked(g.linked_entities.length) })),
    // A linked judgement the page was not sent is one the route already left out; one it was sent is named by its statement. The page
    // never draws an id: a link the lists do not hold (which the route does not send) is not drawn.
    assumptions: assumptions.map((a) => ({
      statement: a.statement,
      ifFalse: a.if_false_impact,
      linked: a.linked_judgements.flatMap((id) => {
        const said = statements.get(id);
        return said === undefined ? [] : [said];
      }),
    })),
    shown: judgements.map((j) => ({ id: j.id, statement: j.statement })),
  };
}

/** What `GET /v1/me/rights` offers: the forms, the export and the override; `undefined` when the body is not the route's (nothing is
 * offered, and it is said). */
export function offersOf(body: unknown): { record: boolean; export: boolean; override: boolean } | undefined {
  if (!isObject(body) || !isTexts(body["rights"])) return undefined;
  const rights = body["rights"] as string[];
  return { record: rights.includes(RECORD_ASSESSMENT), export: rights.includes(EXPORT), override: rights.includes(EXPORT_OVERRIDE) };
}

/** The yardstick's bands' words, in the route's own order; `undefined` when the body is not the route's. */
export function bandsOf(body: unknown): string[] | undefined {
  if (!isYardstick(body)) return undefined;
  return (body as { bands: { label: string }[] }).bands.map((band) => band.label);
}

// ---------------------------------------------------------------------------------------------------- the evidence's view

export interface ViewChoice {
  id: string;
  name: string;
}

/** The case's saved views as the chooser offers them (`GET …/views`), in the order sent; `undefined` when the body is not the route's. */
export function viewChoices(caseId: string, body: unknown): ViewChoice[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: ViewChoice[] = [];
  for (const row of body as unknown[]) {
    if (!isObject(row) || !isText(row["id"]) || row["id"] === "" || row["case_id"] !== caseId || !isText(row["name"])) return undefined;
    out.push({ id: row["id"] as string, name: row["name"] as string });
  }
  return out;
}

export interface Option {
  value: string;
  label: string;
}

export type Evidence =
  | { kind: "none" }
  | { kind: "listed"; name: string; nodes: Option[] }
  | { kind: "too-large"; says: string; options: string[] };

/** One view opened (`GET …/views/{view}`, `CaseViewOpened`): its nodes as the checkboxes offer them, in the order sent, each by its type
 * and label; `undefined` when the body is not the route's. Its links are not evidence (only a node can be cited: `Judgement`'s own
 * disclosed limitation), so they are read for their shape alone. */
export function evidenceOf(body: unknown): Evidence | undefined {
  if (!isObject(body) || !isObject(body["view"]) || !isText(body["view"]["name"]) || !Array.isArray(body["nodes"]) || !Array.isArray(body["edges"])) return undefined;
  const nodes: Option[] = [];
  for (const row of body["nodes"] as unknown[]) {
    const node = readNode(row);
    if (node === undefined) return undefined;
    nodes.push({ value: node.id, label: `${node.type}: ${itemLabel(node)}` });
  }
  return { kind: "listed", name: body["view"]["name"] as string, nodes };
}

/** The working-set cap's typed refusal (a 409) as this page says it: the figure and the three options, in the boards page's words. */
export function evidenceTooLarge(body: unknown): Evidence | undefined {
  const limit = limitView(body);
  if (limit === undefined || !isObject(body)) return undefined;
  const kind = BOARDS_WORDS.kinds[body["cap_kind"] as keyof typeof BOARDS_WORDS.kinds];
  return { kind: "too-large", says: ASSESSMENT_WORDS.tooLarge(body["would_be"] as number, kind, body["cap"] as number), options: limit.options };
}

// ---------------------------------------------------------------------------------------------------- the forms

export type Action = "judgement" | "gap" | "assumption" | "export";
export const ACTIONS: readonly Action[] = ["judgement", "gap", "assumption", "export"];

/** Each form's fields, by name: a field that is not one of its form's, or a single field sent twice, is not this page's form. */
const SINGLE: Record<Action, readonly string[]> = {
  judgement: ["statement", "band"],
  gap: ["question"],
  assumption: ["statement", "if_false"],
  export: ["kind", "justification", "originator_reference"],
};
const MANY: Record<Action, readonly string[]> = {
  judgement: ["supporting", "contradicting"],
  gap: ["entities"],
  assumption: ["judgements"],
  export: [],
};

export interface Typed {
  action: Action;
  text: Record<string, string>;
  ticked: Record<string, string[]>;
  /** An export sent from the override's form (its two fields there, filled in or not). */
  override: boolean;
}

/** A form's fields, read as its form sends them (`_csrf` and `action` aside); `undefined` when the post is none of the page's forms. */
export function typedOf(body: unknown): Typed | undefined {
  if (!isObject(body)) return undefined;
  const action = body["action"];
  if (!ACTIONS.some((known) => known === action)) return undefined;
  const which = action as Action;
  const text: Record<string, string> = {};
  const ticked: Record<string, string[]> = {};
  for (const name of MANY[which]) ticked[name] = [];
  for (const [key, value] of Object.entries(body)) {
    if (key === "_csrf" || key === "action") {
      if (typeof value !== "string") return undefined;
      continue;
    }
    if (SINGLE[which].includes(key)) {
      if (typeof value !== "string") return undefined;
      text[key] = value;
    } else if (MANY[which].includes(key)) {
      const values = typeof value === "string" ? [value] : value;
      if (!Array.isArray(values) || !values.every((v) => typeof v === "string" && v !== "")) return undefined;
      ticked[key] = values as string[];
    } else return undefined;
  }
  const override = which === "export" && ("justification" in text || "originator_reference" in text);
  for (const name of SINGLE[which]) text[name] ??= "";
  return { action: which, text, ticked, override };
}

export interface Problem {
  text: string;
  href: string;
  /** The field it is said beside. */
  field: string;
}

const filled = (value: string | undefined): boolean => value !== undefined && value.trim() !== "";

/** What is wrong with what was typed, in the order the fields come, each linked to its field; empty when the form may be sent. */
export function problemsOf(typed: Typed, bands: readonly string[]): Problem[] {
  const out: Problem[] = [];
  if (typed.action === "judgement") {
    if (!filled(typed.text["statement"])) out.push({ text: ASSESSMENT_WORDS.enterStatement, href: "#judgement-statement", field: "judgement-statement" });
    if (!bands.includes(typed.text["band"] ?? "")) out.push({ text: ASSESSMENT_WORDS.chooseProbability, href: "#judgement-band", field: "judgement-band" });
    if ((typed.ticked["supporting"] ?? []).length === 0) out.push({ text: ASSESSMENT_WORDS.chooseSupporting, href: "#judgement-supporting", field: "judgement-supporting" });
  } else if (typed.action === "gap") {
    if (!filled(typed.text["question"])) out.push({ text: ASSESSMENT_WORDS.enterQuestion, href: "#gap-question", field: "gap-question" });
  } else if (typed.action === "export") {
    if (!EXPORT_KINDS.some((kind) => kind === typed.text["kind"])) out.push({ text: ASSESSMENT_WORDS.chooseKind, href: "#export-kind", field: "export-kind" });
    if (typed.override) {
      const justification = typed.text["justification"] ?? "";
      const reference = typed.text["originator_reference"] ?? "";
      if (!filled(justification)) out.push({ text: ASSESSMENT_WORDS.enterJustification, href: "#export-justification", field: "export-justification" });
      else if (justification.length > JUSTIFICATION_MAX) out.push({ text: ASSESSMENT_WORDS.justificationTooLong, href: "#export-justification", field: "export-justification" });
      if (!filled(reference)) out.push({ text: ASSESSMENT_WORDS.enterReference, href: "#export-reference", field: "export-reference" });
      else if (reference.length > REFERENCE_MAX) out.push({ text: ASSESSMENT_WORDS.referenceTooLong, href: "#export-reference", field: "export-reference" });
    }
  } else {
    if (!filled(typed.text["statement"])) out.push({ text: ASSESSMENT_WORDS.enterAssumption, href: "#assumption-statement", field: "assumption-statement" });
    if (!filled(typed.text["if_false"])) out.push({ text: ASSESSMENT_WORDS.enterIfFalse, href: "#assumption-if-false", field: "assumption-if-false" });
  }
  return out;
}

/** The route's own body for a form, built field by field: no anti-forgery token, no view, nothing the route does not take. */
export function bodyOf(caseId: string, typed: Typed): { path: "judgements" | "gaps" | "assumptions"; json: Record<string, unknown> } {
  if (typed.action === "export") throw new Error("an export's body is exportBodyOf's");
  if (typed.action === "judgement") {
    return {
      path: "judgements",
      json: {
        investigation_id: caseId,
        statement: typed.text["statement"],
        probability_band: typed.text["band"],
        supporting: typed.ticked["supporting"],
        contradicting: typed.ticked["contradicting"],
      },
    };
  }
  if (typed.action === "gap") {
    // Always open, as the React tab sends it: the page offers no status.
    return { path: "gaps", json: { investigation_id: caseId, question: typed.text["question"], linked_entities: typed.ticked["entities"], status: "open" } };
  }
  return {
    path: "assumptions",
    json: { investigation_id: caseId, statement: typed.text["statement"], if_false_impact: typed.text["if_false"], linked_judgements: typed.ticked["judgements"] },
  };
}

/** A save's 422 the page says on a field, in its own words; `undefined` for any other 422 (said for the whole form). */
export function refusalOf(typed: Typed, body: unknown): Problem | undefined {
  const error = isObject(body) ? body["error"] : undefined;
  if (typed.action === "judgement" && error === "no_supporting_reference") return { text: ASSESSMENT_WORDS.chooseSupporting, href: "#judgement-supporting", field: "judgement-supporting" };
  if (typed.action === "judgement" && error === "unverifiable_citation") return { text: ASSESSMENT_WORDS.unverifiableCitation, href: "#judgement-supporting", field: "judgement-supporting" };
  if (typed.action === "gap" && error === "unverifiable_link") return { text: ASSESSMENT_WORDS.unverifiableEntity, href: "#gap-entities", field: "gap-entities" };
  if (typed.action === "assumption" && error === "unverifiable_link") return { text: ASSESSMENT_WORDS.unverifiableJudgement, href: "#assumption-judgements", field: "assumption-judgements" };
  return undefined;
}

// ---------------------------------------------------------------------------------------------------- the export (slice AE2)

/** One item of the export's selection, as the React panel's `selectionItems` builds it. Its `handling` is the very object the view
 * route sent, never read into another shape: the route takes a link's handling as submitted, so a page that rewrote one would be the
 * weak point `services/api/export.py` names. */
export interface ExportItem {
  id: string;
  kind: "node" | "edge";
  handling: unknown;
  label: string;
}

export interface Selection {
  items: ExportItem[];
  /** The view's nodes and links as sent, for the subgraph's file. */
  nodes: Record<string, unknown>[];
  edges: Record<string, unknown>[];
  /** A cited node's name in the report: its label in the view ("Type: label"), as the React panel names one on its canvas. */
  labels: Map<string, string>;
}

/** The chosen view opened (`CaseViewOpened`) as the export's selection: every node, then every link, in the order sent; `undefined`
 * when the body is not the route's. A node is labelled "Type: label", a link "TYPE edge", as the React panel labels them. */
export function selectionOf(body: unknown): Selection | undefined {
  if (!isObject(body) || !Array.isArray(body["nodes"]) || !Array.isArray(body["edges"])) return undefined;
  const items: ExportItem[] = [];
  const labels = new Map<string, string>();
  for (const raw of body["nodes"] as unknown[]) {
    const node = readNode(raw);
    if (node === undefined) return undefined;
    const label = `${node.type}: ${itemLabel(node)}`;
    labels.set(node.id, label);
    items.push({ id: node.id, kind: "node", handling: (raw as Record<string, unknown>)["handling"], label });
  }
  for (const raw of body["edges"] as unknown[]) {
    const edge = readEdge(raw);
    if (edge === undefined) return undefined;
    items.push({ id: edge.id, kind: "edge", handling: (raw as Record<string, unknown>)["handling"], label: `${edge.type} edge` });
  }
  return { items, nodes: body["nodes"] as Record<string, unknown>[], edges: body["edges"] as Record<string, unknown>[], labels };
}

/** The resolution threshold (`ThresholdResponse`); `undefined` when the body is not the route's. */
export function thresholdOf(body: unknown): number | undefined {
  return isObject(body) && isNumber(body["threshold"]) ? (body["threshold"] as number) : undefined;
}

/** The export's call, as the React panel builds it: the kind, the selection, every judgement the page was sent for the report (none for
 * the subgraph), the threshold, and the override's two fields only from the override's form. */
export function exportBodyOf(typed: Typed, selection: Selection, judgementIds: string[], threshold: number): Record<string, unknown> {
  const kind = typed.text["kind"] as ExportKind;
  return {
    artefact_kind: kind,
    items: selection.items,
    judgement_ids: kind === "report" ? judgementIds : [],
    resolution_threshold: threshold,
    ...(typed.override ? { justification: typed.text["justification"], originator_reference: typed.text["originator_reference"] } : {}),
  };
}

export interface Blocked {
  intro: string;
  items: string[];
  /** Every blocked item asks the originator's sign-off: the override may be offered. */
  overridable: boolean;
}

const REASONS = ["access_denied", "consult_originator", "citation_unverifiable"] as const;

/** A blocked export (`export_blocked` or `override_required`, a 422) as the page says it, in the React panel's words; `undefined` for
 * any other 422. Every item the route named is said, in its order. */
export function blockedOf(body: unknown): Blocked | undefined {
  if (!isObject(body)) return undefined;
  const error = body["error"];
  const blocked = body["blocked"];
  if ((error !== "export_blocked" && error !== "override_required") || !Array.isArray(blocked)) return undefined;
  const items: string[] = [];
  for (const item of blocked as unknown[]) {
    if (!isObject(item) || !isText(item["label"]) || !REASONS.some((r) => r === item["reason"])) return undefined;
    items.push(ASSESSMENT_WORDS.blockedItem(item["label"] as string, ASSESSMENT_WORDS.reasons[item["reason"] as (typeof REASONS)[number]]));
  }
  const overridable = error === "override_required";
  return { intro: overridable ? ASSESSMENT_WORDS.blockedSoft : ASSESSMENT_WORDS.blockedHard, items, overridable };
}

/** What the export's `200` must hold for the file to be made: its mark (with its case and its moment) and its manifest. */
export function resultOf(body: unknown): { mark: Record<string, unknown> & { investigation_id: string; exported_at: string }; manifest: Record<string, unknown> } | undefined {
  if (!isObject(body) || !isObject(body["mark"]) || !isObject(body["manifest"])) return undefined;
  const mark = body["mark"];
  const manifest = body["manifest"];
  if (mark["osprey_mark"] !== "OspreyFlow" || !isText(mark["investigation_id"]) || !isTime(mark["exported_at"]) || !isText(mark["handling_level"])) return undefined;
  if (manifest["policy"] !== "disclose" && manifest["policy"] !== "omit") return undefined;
  return { mark: mark as Record<string, unknown> & { investigation_id: string; exported_at: string }, manifest };
}

/** The case's name for the report's title, from `GET /v1/investigations` (the React panel reads the same list); `undefined` when the
 * list does not hold the case, as the panel falls back to the case's id. */
export function caseEntryOf(caseId: string, body: unknown): { name: string; created_at: string } | undefined {
  if (!Array.isArray(body)) return undefined;
  const found = (body as unknown[]).find((row) => isObject(row) && row["id"] === caseId);
  return isObject(found) && isText(found["name"]) && isTime(found["created_at"]) ? { name: found["name"] as string, created_at: found["created_at"] as string } : undefined;
}

// ---------------------------------------------------------------------------------------------------- the addresses

export const assessmentHref = (caseId: string, viewId?: string): string =>
  `/cases/assessment?case=${encodeURIComponent(caseId)}${viewId === undefined ? "" : `&view=${encodeURIComponent(viewId)}`}`;
