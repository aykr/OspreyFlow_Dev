/**
 * Registering a source on the GOV.UK tree's Sources place, as steps by form (slice IS5b4; ADR-140 decision 7 and Amendments 4 and 13;
 * FUNCTIONS row `studio-sources`; scenario SN, rows SN33 to SN46). Part of `studioSources.ts`'s page:
 *
 *   GET  /studio/sources?case=<case>&register=1&step=<step>&…   a step: connection, file (or what to read), governance, check
 *   POST /studio/sources   `action` register                     one `POST /v1/datasets/{d}/sources` of exactly `RegisterSourceInput`
 *
 * React's wizard (`RegisterSourceWizard.tsx`) as GOV.UK steps. Each step is a form whose earlier answers travel as hidden fields (the
 * brief's question 2 (a)): a few strings, nothing secret, nothing held on the server, and every one judged again by the Conduit. Back
 * and each *Change* link carry the answers. The dataset is always the case's own (the frame's), never an answer: a field naming
 * another is not read.
 *
 * Every step reads, as the person, the dataset's sources (the dataset's gate, the right and the Source author role, and the locations
 * already registered), the connections, and what the step draws: the folder's files, or the handling scheme and the reader's
 * clearance. A refusal of any read is one sentence (`refusalWords`), alike for each, with no connection, file or count drawn. A step
 * whose own answers are incomplete is drawn again with "Still to give: …". The registration is posted whatever the page guesses of the
 * person's rights; each refusal is said in an error summary on the step it belongs to, the answers kept and nothing written; a
 * composite or a drawn dataset is said, with no step after it.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import { context } from "./studio.js";
import type { Frame } from "./studio.js";
import { GOVERNANCE_WORDS, offeredMarkings } from "./views/sourceGovernanceWords.js";
import {
  ANSWER_FIELDS,
  KIND_WORDS,
  REGISTER_WORDS,
  STEPS,
  STEP_FIELDS,
  fileNameOf,
  governanceOfAnswers,
  readOf,
  registerBody,
  stepMissing,
  stepOfRefusal,
} from "./views/sourceRegisterWords.js";
import type { Answers, Step } from "./views/sourceRegisterWords.js";
import { SOURCES_WORDS } from "./views/studioSourcesWords.js";
import { refusalWords, whyNot } from "./views/studioWords.js";

const PATH = "/studio/sources";
/** The rights the route takes: `add_ingest_files`, and the Source author role, which is the right to edit pipelines. */
const REGISTER_NEEDS = ["add_ingest_files", "edit_pipelines"] as const;

interface ConnectionRow {
  id: string;
  kind: string;
  name: string;
}

interface RegisterView {
  kind: "refused" | "unreadable" | "stopped" | "step";
  step: Step;
  problem: string[] | null;
  /** The steps' names, React's, with the open one marked. */
  steps: { label: string; current: boolean }[];
  /** The answers not asked on this step, carried as hidden fields. */
  carried: [string, string][];
  answers: Answers;
  back: string;
  cancel: string;
  connections: { value: string; label: string; hint: string; checked: boolean; id: string }[];
  through: boolean;
  readKind: string;
  files: { value: string; label: string; checked: boolean; id: string }[] | null;
  landsAs: string;
  markings: { value: string; label: string; checked: boolean; id: string }[];
  codes: { value: string; label: string; selected: boolean }[];
  form: ReturnType<typeof governanceOfAnswers> | null;
  summary: { key: string; value: string; change: string }[];
  why: string | null;
  next: Step | null;
}

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const idOf = (prefix: string, value: string): string => `${prefix}-${value.replace(/[^A-Za-z0-9-]/g, "-")}`;
const listHref = (caseId: string): string => `${PATH}?case=${encodeURIComponent(caseId)}`;

/** A step's address, carrying every answer given: what Back and *Change* link to. */
export function stepHref(caseId: string, step: Step, answers: Answers): string {
  const q = new URLSearchParams({ case: caseId, register: "1", step });
  for (const key of ANSWER_FIELDS) if ((answers[key] ?? "") !== "") q.set(key, answers[key] as string);
  return `${PATH}?${q.toString()}`;
}

function readConnections(value: unknown): ConnectionRow[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: ConnectionRow[] = [];
  for (const c of value as unknown[]) {
    const r = c as { id?: unknown; kind?: unknown; name?: unknown } | null;
    if (r === null || typeof r !== "object" || typeof r.id !== "string" || typeof r.kind !== "string" || typeof r.name !== "string") return undefined;
    out.push({ id: r.id, kind: r.kind, name: r.name });
  }
  return out;
}

function readFiles(value: unknown): { name: string; location: string }[] | undefined {
  const files = (value as { files?: unknown } | undefined)?.files;
  if (!Array.isArray(files)) return undefined;
  const out: { name: string; location: string }[] = [];
  for (const f of files as unknown[]) {
    const r = f as { name?: unknown; source_location?: unknown } | null;
    if (r === null || typeof r !== "object" || typeof r.name !== "string" || typeof r.source_location !== "string") return undefined;
    out.push({ name: r.name, location: r.source_location });
  }
  return out;
}

function readLocations(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: string[] = [];
  for (const s of value as unknown[]) {
    const loc = (s as { location?: unknown } | null)?.location;
    if (typeof loc !== "string") return undefined;
    out.push(loc);
  }
  return out;
}

function readScheme(value: unknown): { classification: string[]; codes: [string, string][] } | undefined {
  const s = value as { classification?: unknown; handling_codes?: unknown } | undefined;
  if (!s || !Array.isArray(s.classification) || !s.classification.every((c) => typeof c === "string")) return undefined;
  const codes = typeof s.handling_codes === "object" && s.handling_codes !== null ? Object.entries(s.handling_codes as Record<string, { label?: unknown }>) : [];
  return { classification: s.classification as string[], codes: codes.map(([code, h]) => [code, typeof h?.label === "string" ? h.label : code]) };
}

const refusedStatus = (reply: Reply | undefined): number | null =>
  reply?.status === 401 || reply?.status === 403 || reply?.status === 404 ? reply.status : null;

function render(req: Request, res: Response, frame: Frame, view: RegisterView, status = 200): void {
  res.status(status).render("studio/source-register", context(req, frame, { title: REGISTER_WORDS.title, rv: view, rw: REGISTER_WORDS, gw: GOVERNANCE_WORDS }));
}

function bare(frame: Frame, kind: RegisterView["kind"], step: Step, problem: string[] | null): RegisterView {
  return {
    kind,
    step,
    problem,
    steps: [],
    carried: [],
    answers: {},
    back: "",
    cancel: listHref(frame.caseId ?? ""),
    connections: [],
    through: false,
    readKind: "",
    files: null,
    landsAs: "",
    markings: [],
    codes: [],
    form: null,
    summary: [],
    why: null,
    next: null,
  };
}

/**
 * Draws a step: reads, as the person, what it needs; a refusal of any is the one sentence; an earlier step left incomplete is drawn
 * instead, with what it still needs. `over` is a refusal said on this step, with its status.
 */
export async function showStep(
  req: Request,
  res: Response,
  frame: Frame,
  asked: Step,
  answers: Answers,
  over: { problem?: string[]; status?: number } = {},
): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const caseId = frame.caseId as string;
  // The dataset's sources first, every step: the right, the dataset's gate and the role, before anything of a connection is drawn.
  const [sourcesReply, connectionsReply] = await Promise.all([
    ask(conduit, { path: v1("datasets", datasetId, "sources") }),
    ask(conduit, { path: "/v1/ingest/connections" }),
  ]);
  const refused = refusedStatus(sourcesReply) ?? refusedStatus(connectionsReply);
  if (refused !== null) {
    render(req, res, frame, bare(frame, "refused", asked, [refusalWords(refused, undefined, REGISTER_WORDS.refusedWhat)]), refused);
    return;
  }
  const registered = sourcesReply?.status === 200 ? readLocations(sourcesReply.json) : undefined;
  const connections = connectionsReply?.status === 200 ? readConnections(connectionsReply.json) : undefined;
  if (registered === undefined || connections === undefined) {
    render(req, res, frame, bare(frame, "unreadable", asked, [registered === undefined ? SOURCES_WORDS.unreadable : REGISTER_WORDS.connectionsUnreadable]), 502);
    return;
  }
  const connection = connections.find((c) => c.id === answers["connection"]) ?? null;
  const kind = connection?.kind ?? null;
  // The first step before the one asked that is not complete is drawn instead, with what it still needs.
  let step: Step = asked;
  let problem = over.problem ?? null;
  let status = over.status ?? 200;
  for (const earlier of STEPS.slice(0, STEPS.indexOf(asked))) {
    const missing = stepMissing(earlier, kind, answers, connections.map((c) => c.id));
    if (missing.length > 0) {
      step = earlier;
      problem = [REGISTER_WORDS.stillToGive(missing)];
      status = 400;
      break;
    }
  }
  const through = kind !== null && kind !== "files";
  const names = REGISTER_WORDS.stepNames;
  const view: RegisterView = {
    ...bare(frame, "step", step, problem),
    steps: STEPS.map((s) => ({ label: s === "file" && through ? names.read : names[s], current: s === step })),
    carried: ANSWER_FIELDS.filter((k) => !STEP_FIELDS[step].includes(k) && (answers[k] ?? "") !== "").map((k) => [k, answers[k] as string]),
    answers,
    back: step === "connection" ? "" : stepHref(caseId, STEPS[STEPS.indexOf(step) - 1] as Step, answers),
    connections: connections.map((c) => ({
      value: c.id,
      label: c.kind === "files" ? REGISTER_WORDS.aFile : c.name,
      hint: c.kind === "files" ? "" : (KIND_WORDS[c.kind] ?? c.kind),
      checked: c.id === answers["connection"],
      id: idOf("register-connection", c.id),
    })),
    through,
    readKind: kind ?? "",
    next: step === "check" ? null : (STEPS[STEPS.indexOf(step) + 1] as Step),
  };
  if (step === "file" && !through) {
    const filesReply = await ask(conduit, { path: v1("datasets", datasetId, "source-files") });
    const filesRefused = refusedStatus(filesReply);
    if (filesRefused !== null) {
      render(req, res, frame, bare(frame, "refused", step, [refusalWords(filesRefused, undefined, REGISTER_WORDS.refusedWhat)]), filesRefused);
      return;
    }
    const files = filesReply?.status === 200 ? readFiles(filesReply.json) : undefined;
    if (files === undefined) {
      render(req, res, frame, bare(frame, "unreadable", step, [REGISTER_WORDS.filesUnreadable]), 502);
      return;
    }
    // The files not yet registered, as React offers them; none is the wizard's own sentence, and no Next.
    view.files = files
      .filter((f) => !registered.includes(f.location))
      .map((f) => ({ value: f.location, label: f.name, checked: f.location === answers["location"], id: idOf("register-file", f.location) }));
    if (view.files.length === 0) view.next = null;
  }
  if (step === "governance") {
    const [schemeReply, meReply] = await Promise.all([ask(conduit, { path: "/v1/handling-scheme" }), ask(conduit, { path: "/v1/me" })]);
    const schemeRefused = refusedStatus(schemeReply);
    if (schemeRefused !== null) {
      render(req, res, frame, bare(frame, "refused", step, [refusalWords(schemeRefused, undefined, REGISTER_WORDS.refusedWhat)]), schemeRefused);
      return;
    }
    const scheme = schemeReply?.status === 200 ? readScheme(schemeReply.json) : undefined;
    if (scheme === undefined) {
      render(req, res, frame, bare(frame, "unreadable", step, [GOVERNANCE_WORDS.schemeUnreadable]), 502);
      return;
    }
    const me = meReply?.status === 200 ? (meReply.json as { clearance?: unknown } | undefined) : undefined;
    const clearance = typeof me?.clearance === "string" ? me.clearance : null;
    const form = governanceOfAnswers(answers);
    // A file's name is the file's own until one is given, as React fills it.
    if ((answers["name"] ?? "") === "" && !through) answers["name"] = (answers["location"] ?? "").split(/[\\/]/).pop() ?? "";
    view.form = form;
    view.markings = offeredMarkings(scheme.classification, clearance, null).map((m) => ({ value: m, label: m, checked: m === form.classification, id: idOf("governance-classification", m) }));
    view.codes = scheme.codes.map(([code, label]) => ({ value: code, label: `${code}: ${label}`, selected: code === form.handling_code }));
    view.landsAs = through ? REGISTER_WORDS.landsAs(fileNameOf(answers["name"] ?? "")) : "";
  }
  if (step === "check") {
    const k = REGISTER_WORDS.keys;
    const form = governanceOfAnswers(answers);
    const read = through ? readOf(kind ?? "", answers) : null;
    const handling = [form.classification, form.handling_code, form.originator.trim(), form.owning_unit.trim()].filter(Boolean).join(", ");
    view.summary = [
      { key: k.connection, value: connection === null ? "" : connection.kind === "files" ? REGISTER_WORDS.aFile : connection.name, change: stepHref(caseId, "connection", answers) },
      through
        ? { key: k.read, value: read === null ? "" : readWords(read), change: stepHref(caseId, "file", answers) }
        : { key: k.file, value: (answers["location"] ?? "").split(/[\\/]/).pop() ?? "", change: stepHref(caseId, "file", answers) },
      { key: k.name, value: (answers["name"] ?? "").trim(), change: stepHref(caseId, "governance", answers) },
      { key: k.marking, value: handling, change: stepHref(caseId, "governance", answers) },
      { key: k.legalBasis, value: form.legal_basis.trim(), change: stepHref(caseId, "governance", answers) },
      { key: k.refresh, value: form.refresh_trigger === "watch" ? `${GOVERNANCE_WORDS.watch}: ${form.refresh_pattern.trim()}` : GOVERNANCE_WORDS.byHand, change: stepHref(caseId, "governance", answers) },
    ];
    view.why = whyNot(frame.rights, REGISTER_NEEDS);
  }
  view.carried = ANSWER_FIELDS.filter((k) => !STEP_FIELDS[step].includes(k) && (answers[k] ?? "") !== "").map((k) => [k, answers[k] as string]);
  render(req, res, frame, view, status);
}

/** A read in words, for the check: its kind's own fields. */
function readWords(read: Record<string, unknown>): string {
  const parts = Object.entries(read)
    .filter(([key, value]) => key !== "kind" && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0))
    .map(([key, value]) => `${key.replace("_", " ")}: ${Array.isArray(value) ? value.join(", ") : String(value)}`);
  return parts.join("; ");
}

/** Register: one post of exactly `RegisterSourceInput`, as the person, and its answer said on the step it belongs to. */
export async function registerPost(req: Request, res: Response, frame: Frame, answers: Answers): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const caseId = frame.caseId as string;
  // The connection's kind, read again as the person: a file's location is the file chosen; a connection's is its name's file. A read
  // refused or failed decides nothing: the registration is posted all the same, as a file's, and the route judges it.
  const connectionsReply = await ask(conduit, { path: "/v1/ingest/connections" });
  const connections = connectionsReply?.status === 200 ? (readConnections(connectionsReply.json) ?? []) : [];
  const kind = connections.find((c) => c.id === answers["connection"])?.kind ?? "files";
  const reply = await ask(conduit, { method: "POST", path: v1("datasets", datasetId, "sources"), json: registerBody(kind, answers) });
  const made = reply?.status === 201 ? (reply.json as { id?: unknown; name?: unknown } | undefined) : undefined;
  if (made !== undefined && typeof made.id === "string") {
    req.session.sourceChanged = { datasetId, sourceId: made.id, words: REGISTER_WORDS.registered(typeof made.name === "string" ? made.name : (answers["name"] ?? "").trim()) };
    res.redirect(303, `${PATH}?${new URLSearchParams({ case: caseId, source: made.id }).toString()}`);
    return;
  }
  const said = reply?.json as { detail?: unknown } | undefined;
  const coded = typeof said?.detail === "object" && said.detail !== null && !Array.isArray(said.detail) ? (said.detail as { error?: unknown; detail?: unknown }) : null;
  const plain = typeof said?.detail === "string" ? said.detail : null;
  if (reply?.status === 401 || reply?.status === 403 || (reply?.status === 404 && coded === null)) {
    // The right, the dataset's gate or the role: one sentence, and nothing of what was asked.
    render(req, res, frame, bare(frame, "refused", "check", [refusalWords(reply.status, undefined, REGISTER_WORDS.refusedWhat)]), reply.status);
    return;
  }
  const error = typeof (reply?.json as { error?: unknown } | undefined)?.error === "string" ? ((reply?.json as { error: string }).error) : null;
  if (reply?.status === 409 && (error === "composite_read_only" || error === "drawn_not_loaded")) {
    // A composite or a drawn dataset: its words, and no step after them.
    const words = plain ?? refusalWords(409, reply.json, REGISTER_WORDS.failedWhat);
    render(req, res, frame, bare(frame, "stopped", "check", [words]), 409);
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    const code = typeof coded?.error === "string" ? coded.error : "";
    const words = typeof coded?.detail === "string" && coded.detail.trim() !== "" ? coded.detail : refusalWords(reply.status, reply.json, REGISTER_WORDS.failedWhat);
    await showStep(req, res, frame, stepOfRefusal(code, kind) ?? "check", answers, { problem: [words], status: reply.status });
    return;
  }
  await showStep(req, res, frame, "check", answers, { problem: [refusalWords(502, undefined, REGISTER_WORDS.failedWhat)], status: 502 });
}
