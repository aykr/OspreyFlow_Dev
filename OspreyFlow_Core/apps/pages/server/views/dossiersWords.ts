/**
 * The words and the view of the case's Dossiers (FS2; R96, R97; the final prototype's screen `dossier`, 6 December 2026).
 *
 * The page reads, as the person: the case (`GET /v1/investigations/{case}`), its purpose and questions (`GET …/purpose`, each question's
 * status already per reader: FS5), the dossiers (`GET …/dossiers`), one dossier (`GET …/dossiers/{d}[?version=n]`), its versions
 * (`GET …/versions`), a comparison (`GET …/compare?version=n`), the yardstick (`GET /v1/yardstick`) and, to choose an item, the case's
 * items (`GET …/working-set/members`). The Conduit decides what each reader is sent (rule 3): a dossier they may not read is not in the
 * list, a cited one they may not read is not in its entries, and every count is of what was sent. The page counts nothing else.
 *
 * Every parser answers `undefined` for a body that is not the route's, and the page then says it could not be read.
 */

export const DOSSIERS_PATH = "/cases/dossiers";

export const dossiersHref = (caseId: string, extra = ""): string => `${DOSSIERS_PATH}?case=${encodeURIComponent(caseId)}${extra}`;
export const dossierHref = (caseId: string, dossierId: string, extra = ""): string =>
  dossiersHref(caseId, `&dossier=${encodeURIComponent(dossierId)}${extra}`);

export const STATUS_WORDS: Readonly<Record<string, string>> = { working: "Working", supported: "Supported", not_supported: "Not supported" };
export const STATUS_TAG: Readonly<Record<string, string>> = { working: "info", supported: "good", not_supported: "neutral" };
export const SIDE_WORDS: Readonly<Record<string, string>> = { for: "For", against: "Against" };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "4 December": the day and the month, as the prototype says a change's date. */
export const dayOf = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
const capital = (s: string): string => (s === "" ? s : s[0]!.toUpperCase() + s.slice(1));

export const DOSSIERS_WORDS = {
  title: "Dossiers",
  caseRecord: (name: string): string => `${name} · Case record`,
  lede: "A dossier is a hypothesis: the items that bear on it, for and against, with your comments, the analysis you cite, the gaps and your conclusion. Every change is a version, and nothing is ever overwritten. Dossiers stay in this case and never go to the dataset.",
  howItWorks: "How this works",
  purposeHeading: "What this case is for",
  noPurpose: "This case has no purpose written yet.",
  changePurpose: "Change",
  questionsCaption: "Questions this case should answer",
  questionHead: "Question",
  statusHead: "Status",
  addressHead: "Dossiers that address it",
  actionHead: "Action",
  open: "Open",
  answered: "Answered",
  noneYet: "None yet",
  noQuestions: "No questions are written for this case yet.",
  markAnswered: "Mark as answered",
  markOpen: "Mark as open",
  rule5: "Only a person marks a question answered, never a model, and names the dossier that answers it.",
  dossiersHeading: (n: number): string => `Dossiers (${n})`,
  start: "Start a dossier",
  startHint: "Or select items on the graph, the map or the board and choose Add to a dossier.",
  listCaption: "Dossiers in this case",
  hypothesisHead: "Hypothesis",
  forHead: "For",
  againstHead: "Against",
  versionsHead: "Versions",
  lastHead: "Last change",
  startedBy: (name: string): string => `Started by ${name}`,
  noDossiers: "No dossiers yet.",
  resultsHeading: (n: number): string => `Saved results (${n})`,
  resultHead: "Result",
  savedHead: "Saved",
  noResults: "None yet. Save a result from the Analyse panel on the graph.",
  // one dossier
  backToList: "Dossiers",
  versionLine: (n: number, who: string, day: string): string => `Dossier · version ${n}, ${who}, ${day}`,
  oldVersion: (n: number, latest: number): string => `You are looking at version ${n}. The current version is ${latest}.`,
  addresses: "Addresses:",
  addressesNone: "Addresses no question yet.",
  change: "Change",
  marking: "Marking",
  markingWhy: "(the highest of what it cites)",
  dossierTab: "Dossier",
  versionsTab: (n: number): string => `Versions (${n})`,
  evidence: (side: string, n: number): string => `Evidence ${side} (${n})`,
  itemHead: "Item",
  commentHead: "Comment",
  noEvidence: "Nothing yet.",
  takeOut: "Take out",
  addItem: "Add an item",
  citeResult: "Cite a saved result",
  analysisHeading: (n: number): string => `Analysis cited (${n})`,
  noAnalysis: "No analysis cited yet.",
  citeDossier: "Cite another dossier",
  dossierDetail: (version: number, status: string, marking: string): string => `Dossier, version ${version} · ${status} · ${marking}`,
  newer: (latest: number): string => `A newer version exists: version ${latest}.`,
  useVersion: (latest: number): string => `Use version ${latest}`,
  gapsHeading: "Gaps",
  noGaps: "No gaps written yet.",
  addGap: "Add a gap",
  addGapButton: "Add the gap",
  removeGap: "Take out the gap",
  conclusionHeading: "Conclusion",
  judgement: "Your judgement",
  confidence: "Confidence",
  choose: "Choose",
  yardstickHint: "The UK probability yardstick.",
  saveConclusion: "Save the conclusion",
  noConclusion: "No conclusion yet.",
  closeHeading: "Close the dossier",
  closeHint: "Needs a conclusion and a confidence. A closed dossier is read-only and stays in the case record.",
  supported: "Supported",
  notSupported: "Not supported",
  closed: "This dossier is closed. It is read-only and stays in the case record.",
  closedShort: "Closed. Read-only.",
  publish: "Publish this version",
  publishedTag: "Published",
  publishedWhere: (n: number): string => `Version ${n} is in Reports, Published.`,
  reopen: "Reopen",
  // versions and compare
  versionsLede: "Every change is a version. Restoring brings an earlier version back as a new version, so nothing is lost.",
  versionsCaption: "Versions",
  whoHead: "Who",
  whenHead: "When",
  whatHead: "What changed",
  current: "Current",
  compare: (n: number): string => `Compare version ${n} with now`,
  restore: (n: number): string => `Restore version ${n} as a new version`,
  compareCaption: (n: number): string => `Version ${n} compared with now`,
  versionHead: (n: number): string => `Version ${n}`,
  nowHead: "Now",
  changed: "Changed",
  // start, add, cite, question, answer
  startTitle: "Start a dossier",
  startLede: "Write the hypothesis as one statement you can test, such as “Ryan Vance runs the handset supply on Wing F”.",
  hypothesisLabel: "Hypothesis",
  startButton: "Start the dossier",
  cancel: "Cancel",
  addTitle: "Add an item",
  addLede: "Choose an item of this case, whether it bears for or against the hypothesis, and say why.",
  itemLegend: "Item",
  noItems: "This case holds no items you can add yet. Add items to the case from the graph or the search.",
  sideLegend: "For or against",
  sideFor: "For the hypothesis",
  sideAgainst: "Against the hypothesis",
  commentLabel: "Comment",
  commentHint: "Why it bears on the hypothesis.",
  addButton: "Add the item",
  citeTitle: "Cite another dossier",
  citeLede: "A cited dossier is pinned to its current version. If it changes later, this dossier says so, and nothing changes until you choose.",
  citeLegend: "Dossier",
  noOthers: "There is no other dossier in this case to cite.",
  citeButton: "Cite the dossier",
  citeResultTitle: "Cite a saved result",
  citeResultLede: "A saved result is kept as it was found, with what was asked. Cite it for or against the hypothesis.",
  resultLegend: "Saved result",
  noResultsToCite: "There is no saved result in this case to cite. Save a result from the Analyse panel on the graph.",
  citeResultButton: "Cite the result",
  chooseResult: "Choose a saved result.",
  questionTitle: "Which question does this dossier address?",
  questionNone: "No question",
  questionButton: "Save the question",
  answerTitle: "Which dossiers answer this question?",
  answerLegend: "Dossiers",
  answerHint: "Choose each dossier that answers it. You can name up to ten.",
  answerNone: "There is no dossier you can name yet. Start one first.",
  answerButton: "Mark as answered",
  chooseDossier: "Choose the dossier that answers this question.",
  chooseItem: "Choose an item.",
  chooseOther: "Choose a dossier to cite.",
  chooseSide: "Choose whether it bears for or against the hypothesis.",
  writeHypothesis: "Write the hypothesis.",
  writeGap: "Write the gap.",
  tooLong: (what: string): string => `The ${what} can be at most 2000 characters.`,
  // what was done, said once
  bannerTitle: "Done",
  done: {
    started: "The dossier is started.",
    item: "The item is added.",
    cited: "The dossier is cited.",
    resultCited: "The saved result is cited.",
    takenOut: "Taken out of the dossier.",
    pinned: "The citation now uses the newer version.",
    gap: "The gap is added.",
    gapRemoved: "The gap is taken out.",
    conclusion: "The conclusion is saved.",
    closedSupported: "The dossier is closed as Supported.",
    closedNotSupported: "The dossier is closed as Not supported.",
    question: "The question it addresses is saved.",
    restored: "The earlier version is restored as a new version.",
    published: "This version is published and frozen. Reports viewers can read it in Reports, Published.",
    dossierReopened: "The dossier is open again.",
    answered: "The question is marked answered.",
    reopened: "The question is open again.",
  },
  errorTitle: "There is a problem",
  errorPrefix: "Error:",
  // refusals
  rightTitle: "You cannot see this case's dossiers",
  rightNeeded: (right: string): string => `You need the right ${RIGHT_WORDS[right] ?? right} to see a case's dossiers.`,
  rightNext: "Ask your administrator for it if your work needs it.",
  cannotChange: "You cannot change this case's dossiers. You need to be an editor of the case with the right to record assessments.",
  cannotAnswer: "Only the case's Authors can mark its questions answered.",
  unreadableTitle: "The dossiers could not be read",
  unreadable: "The dossiers could not be read just now. Try again in a few minutes.",
  writeFailedTitle: "Nothing was changed",
  writeFailed: "The change could not be made just now. Nothing has changed. Try again in a few minutes.",
  refused: "That could not be done. Check what you entered and try again.",
  ended: "Your session has ended. Sign in again.",
  toCase: "Back to the case",
  back: "Back to Home",
} as const;

export type Done = keyof typeof DOSSIERS_WORDS.done;

const RIGHT_WORDS: Readonly<Record<string, string>> = { investigate: "to investigate", record_assessment: "to record assessments" };

// ------------------------------------------------------------------------------------------------ parsing

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";
const num = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

export interface Question {
  id: string;
  text: string;
  status: "open" | "answered";
  dossiers: { id: string; title: string }[];
}

export interface Purpose {
  purpose: string;
  questions: Question[];
}

export function purposeOf(body: unknown): Purpose | undefined {
  if (!isObj(body) || !str(body["purpose"]) || !Array.isArray(body["questions"])) return undefined;
  const questions: Question[] = [];
  for (const q of body["questions"] as unknown[]) {
    if (!isObj(q) || !str(q["id"]) || !str(q["text"]) || (q["status"] !== "open" && q["status"] !== "answered") || !Array.isArray(q["dossiers"])) return undefined;
    const dossiers = (q["dossiers"] as unknown[]).filter((d): d is Obj => isObj(d) && str(d["id"]) && str(d["title"])).map((d) => ({ id: d["id"] as string, title: d["title"] as string }));
    questions.push({ id: q["id"], text: q["text"], status: q["status"], dossiers });
  }
  return { purpose: body["purpose"], questions };
}

export interface Summary {
  id: string;
  hypothesis: string;
  status: string;
  question_id: string | null;
  for_count: number;
  against_count: number;
  versions: number;
  started_by_name: string;
  last_by_name: string;
  last_at: string;
}

export function summariesOf(body: unknown): Summary[] | undefined {
  if (!isObj(body) || !Array.isArray(body["dossiers"])) return undefined;
  const out: Summary[] = [];
  for (const d of body["dossiers"] as unknown[]) {
    if (!isObj(d) || !str(d["id"]) || !str(d["hypothesis"]) || !str(d["status"]) || !num(d["for_count"]) || !num(d["against_count"]) || !num(d["versions"]) || !str(d["last_at"]))
      return undefined;
    out.push({
      id: d["id"], hypothesis: d["hypothesis"], status: d["status"], question_id: str(d["question_id"]) ? d["question_id"] : null,
      for_count: d["for_count"], against_count: d["against_count"], versions: d["versions"],
      started_by_name: str(d["started_by_name"]) ? d["started_by_name"] : "an analyst", last_by_name: str(d["last_by_name"]) ? d["last_by_name"] : "an analyst",
      last_at: d["last_at"],
    });
  }
  return out;
}

export interface Entry {
  id: string;
  kind: "item" | "dossier" | "result";
  side: "for" | "against";
  ref: string;
  comment: string;
  title: string;
  detail: string;
  marking: string;
  version: number | null;
  latest_version: number | null;
}

export interface Dossier {
  id: string;
  version: number;
  latest_version: number;
  hypothesis: string;
  status: string;
  question_id: string | null;
  marking: string;
  entries: Entry[];
  gaps: { id: string; text: string }[];
  conclusion: { text: string; confidence: string | null } | null;
  started_by_name: string;
  made_by_name: string;
  made_at: string;
  /** Its versions published and not withdrawn (FS4). */
  published: number[];
}

export function dossierOf(body: unknown): Dossier | undefined {
  if (!isObj(body) || !str(body["id"]) || !num(body["version"]) || !num(body["latest_version"]) || !str(body["hypothesis"]) || !str(body["status"]) || !str(body["marking"]))
    return undefined;
  if (!Array.isArray(body["entries"]) || !Array.isArray(body["gaps"])) return undefined;
  const entries: Entry[] = [];
  for (const e of body["entries"] as unknown[]) {
    if (!isObj(e) || !str(e["id"]) || !str(e["ref"]) || !str(e["title"]) || !str(e["marking"])) return undefined;
    if (e["side"] !== "for" && e["side"] !== "against") return undefined;
    if (e["kind"] !== "item" && e["kind"] !== "dossier" && e["kind"] !== "result") return undefined;
    entries.push({
      id: e["id"], kind: e["kind"], side: e["side"], ref: e["ref"], comment: str(e["comment"]) ? e["comment"] : "", title: e["title"],
      detail: str(e["detail"]) ? e["detail"] : "", marking: e["marking"], version: num(e["version"]) ? e["version"] : null,
      latest_version: num(e["latest_version"]) ? e["latest_version"] : null,
    });
  }
  const gaps = (body["gaps"] as unknown[]).filter((g): g is Obj => isObj(g) && str(g["id"]) && str(g["text"])).map((g) => ({ id: g["id"] as string, text: g["text"] as string }));
  const c = body["conclusion"];
  const conclusion = isObj(c) && str(c["text"]) ? { text: c["text"], confidence: str(c["confidence"]) ? c["confidence"] : null } : null;
  return {
    id: body["id"], version: body["version"], latest_version: body["latest_version"], hypothesis: body["hypothesis"], status: body["status"],
    question_id: str(body["question_id"]) ? body["question_id"] : null, marking: body["marking"], entries, gaps, conclusion,
    started_by_name: str(body["started_by_name"]) ? body["started_by_name"] : "an analyst",
    made_by_name: str(body["made_by_name"]) ? body["made_by_name"] : "an analyst", made_at: str(body["made_at"]) ? body["made_at"] : "",
    published: Array.isArray(body["published"]) ? (body["published"] as unknown[]).filter(num) : [],
  };
}

export interface SavedResultRow {
  id: string;
  title: string;
  summary: string;
  marking: string;
  savedBy: string;
  savedDay: string;
}

/** The case's saved results this reader may read, from `GET …/results`. */
export function resultsOf(body: unknown): SavedResultRow[] | undefined {
  if (!isObj(body) || !Array.isArray(body["results"])) return undefined;
  const out: SavedResultRow[] = [];
  for (const r of body["results"] as unknown[]) {
    if (!isObj(r) || !str(r["id"]) || !str(r["title"]) || !str(r["summary"]) || !str(r["marking"]) || !str(r["saved_at"])) return undefined;
    out.push({ id: r["id"], title: r["title"], summary: r["summary"], marking: r["marking"],
      savedBy: str(r["saved_by_name"]) ? r["saved_by_name"] : "an analyst", savedDay: dayOf(r["saved_at"]) });
  }
  return out;
}

export interface VersionRow {
  version: number;
  who: string;
  when: string;
  changes: string;
}

export function versionsOf(body: unknown): VersionRow[] | undefined {
  if (!isObj(body) || !Array.isArray(body["versions"])) return undefined;
  const out: VersionRow[] = [];
  for (const v of body["versions"] as unknown[]) {
    if (!isObj(v) || !num(v["version"]) || !str(v["made_at"]) || !Array.isArray(v["changes"])) return undefined;
    out.push({ version: v["version"], who: str(v["made_by_name"]) ? v["made_by_name"] : "an analyst", when: dayOf(v["made_at"]), changes: (v["changes"] as unknown[]).filter(str).join("; ") });
  }
  return out.sort((a, b) => b.version - a.version);
}

export interface CompareRow {
  label: string;
  then: string[];
  now: string[];
  changed: boolean;
}

export function compareOf(body: unknown): CompareRow[] | undefined {
  if (!isObj(body) || !Array.isArray(body["rows"])) return undefined;
  const out: CompareRow[] = [];
  for (const r of body["rows"] as unknown[]) {
    if (!isObj(r) || !str(r["label"]) || !Array.isArray(r["then"]) || !Array.isArray(r["now"])) return undefined;
    out.push({ label: r["label"], then: (r["then"] as unknown[]).filter(str), now: (r["now"] as unknown[]).filter(str), changed: r["changed"] === true });
  }
  return out;
}

/** The yardstick's bands, in order, from `GET /v1/yardstick`. */
export function bandsOf(body: unknown): { value: string; text: string }[] | undefined {
  if (!isObj(body) || !Array.isArray(body["bands"])) return undefined;
  const bands = (body["bands"] as unknown[]).filter((b): b is Obj => isObj(b) && str(b["label"]));
  return bands.map((b) => ({ value: b["label"] as string, text: capital(b["label"] as string) }));
}

/** The case's items a person may add, from `GET …/working-set/members`: each node's id, name and kind. */
export function itemsOf(body: unknown): { id: string; name: string; type: string }[] | undefined {
  if (!isObj(body) || !Array.isArray(body["nodes"])) return undefined;
  return (body["nodes"] as unknown[])
    .filter((n): n is Obj => isObj(n) && str(n["id"]) && str(n["type"]))
    .map((n) => {
      const props = isObj(n["properties"]) ? n["properties"] : {};
      const name = ["name", "label", "title"].map((k) => props[k]).find(str);
      return { id: n["id"] as string, name: name ?? `An unnamed ${String(n["type"]).toLowerCase()}`, type: n["type"] as string };
    });
}

/** The rights `GET /v1/me/rights` lists; `undefined` when it is not the route's body. */
export function rightsOf(body: unknown): string[] | undefined {
  if (!isObj(body) || !Array.isArray(body["rights"])) return undefined;
  return (body["rights"] as unknown[]).every(str) ? (body["rights"] as string[]) : undefined;
}

/** The right a 403 names (`right_required`), if it names one. */
export function rightRequired(body: unknown): string | undefined {
  const detail = isObj(body) ? body["detail"] : undefined;
  return isObj(detail) && detail["error"] === "right_required" && str(detail["right"]) ? detail["right"] : undefined;
}

/** The route's own refusal, `{error, detail}`, if it is one. */
export function routeSentence(body: unknown): { error: string; detail: string } | undefined {
  return isObj(body) && str(body["error"]) && str(body["detail"]) && body["detail"] !== "" ? { error: body["error"], detail: body["detail"] } : undefined;
}
