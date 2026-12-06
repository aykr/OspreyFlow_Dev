/**
 * Connect, as a page of the GOV.UK tree (slice IS5f1; `spec/09_INGEST_STUDIO.md` §2, Connect; ADR-067, ADR-068, ADR-127 decision 3;
 * FUNCTIONS row `studio-connect`; scenario CN). The route, and what it draws:
 *
 *   GET  /studio/connect?dataset=<dataset>                       a new pipeline draft's Connect form
 *   GET  /studio/connect?dataset=<dataset>&pipeline=<id>         that draft's own settings, as stored
 *   GET  …&pipeline=<id>&step=profile                       its source profiled (slice IS5f2, `connectProfile.ts`)
 *   POST /studio/connect                                   `op` save (`POST` a draft, or `PATCH` it), or add-unit, add-key or clear-key
 *                                                          (each redrawn, nothing sent)
 *   POST /studio/connect?dataset=…[&pipeline=…]  multipart    a file from the person's computer (round 2, `connectUpload.ts`)
 *
 * In the Studio's frame, with Pipelines as the open place. React's `ConnectScreen` as one GOV.UK form, in React's order and words: the
 * label; the connector as radios (one not yet available is a disabled radio, with React's words); where the data is (a file already on
 * the server, as radios, or a typed path or address); the handling marking (the scheme's classifications at or below the reader's
 * clearance as radios, none chosen, with React's words for a blank); the handling code, the originator and the owning unit; the units
 * the source's rows may name, each a field, *Add unit* a submit button that draws one more and saves nothing (the brief's question 2
 * (a)); the columns that carry the marking; and the legal basis.
 *
 * Every read and write is made as the person (rules 3 and 4): the connectors, the handling scheme, the reader's clearance, the case's
 * files on the server and, when editing, the draft. The draft, or a case not theirs, refused is one sentence; the file listing refused
 * is said where the files would be. Saving is a post sent whatever the page guesses, of exactly `ConnectDraftInput` as React's
 * `formToInput` builds it, never `deduplicate` (IS5f3's). Its outcome is a banner held in the session for the draft's page, never in the
 * address. The deduplication key (slice IS5f3, ADR-127 decision 5) is a fieldset of the same form, in React's words: a column per row with
 * an optional transform (`GET /v1/ingest/transforms`, one column's only), *Add key column* and *Clear the key* (each redrawn, nothing
 * sent), and a binding the control does not author kept and sent back as it was. The save sends `deduplicate` only when the key
 * differs from the draft's own (`{"key": […]}`, or `{"key": []}` cleared), so a key left untouched is kept.
 * *Continue to Profile* is a link offered when the draft is `ready_for_profile` (IS5f2); a draft not ready says React's sentence.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import { offeredMarkings } from "./views/sourceGovernanceWords.js";
import {
  CONNECT_WORDS,
  EMPTY_FORM,
  HANDLING_BINDABLE,
  HANDLING_PART_LABELS,
  blankRecordedAs,
  describeFileSize,
  draftToForm,
  formFrom,
  formToInput,
  sourceDeclarationProblem,
} from "./views/connectWords.js";
import type { ConnectForm } from "./views/connectWords.js";
import { refusalWords, whyNot } from "./views/studioWords.js";
import { formKind } from "./csrf.js";
import { uploadPost } from "./connectUpload.js";
import { showProfile } from "./connectProfile.js";
import { PROFILE_WORDS } from "./views/profileWords.js";
import { DEDUP_WORDS, deduplicateOf, describeBinding, keyOf, oneColumnTransforms, repeatedOf, rowsFrom, rowsOf } from "./views/dedupWords.js";
import type { Binding, KeyRow } from "./views/dedupWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";

declare module "express-session" {
  interface SessionData {
    /** A draft just created or saved: its Connect page says so once (slice IS5f1). */
    connectSaved?: { datasetId: string; recipeId: string; words: string };
  }
}

const PATH = "/studio/connect";
const MAX_ID_CHARS = 200;
const SAVE_NEEDS = ["edit_pipelines"] as const;
const FILE_NEEDS = ["add_ingest_files"] as const;

interface View {
  kind: "refused" | "unreadable" | "stopped" | "form";
  problem: string[] | null;
  banner: string | null;
  /** The draft being edited (the code's recipe), or null for a new one. */
  pipelineId: string | null;
  form: ConnectForm;
  sourceKind: "file" | "typed";
  connectors: { group: string; entries: { value: string; label: string; checked: boolean; disabled: boolean; id: string }[] }[];
  greyed: boolean;
  files: { value: string; label: string; checked: boolean; id: string }[] | null;
  filesNote: string | null;
  markings: { value: string; label: string; checked: boolean; id: string }[];
  leftBlank: string | null;
  codes: { value: string; label: string; selected: boolean }[];
  units: string[];
  columns: { part: string; label: string; value: string; id: string }[];
  notReady: boolean;
  whySave: string | null;
  whyFile: string | null;
  /** Where the upload's own form posts: this page, for this case and draft. */
  uploadAction: string;
  /** Profile, offered only when the draft is ready for it (slice IS5f2). */
  profileHref: string | null;
  continueWord: string;
  /** The deduplication key's rows, and the transforms a column may take (slice IS5f3). */
  keyRows: { n: number; kind: string; field: string; kept: string; keptWords: string; options: { value: string; label: string; selected: boolean }[] }[];
  transformsNote: string | null;
  newVersion: boolean;
}

const plainId = (value: string | undefined): string | null =>
  value !== undefined && value !== "" && value.length <= MAX_ID_CHARS && /^[A-Za-z0-9._:-]+$/.test(value) && !/^\.+$/.test(value) ? value : null;
const pageHref = (datasetId: string, recipeId?: string): string =>
  `${PATH}?${new URLSearchParams(recipeId === undefined ? { dataset: datasetId } : { dataset: datasetId, pipeline: recipeId }).toString()}`;

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const refused = (reply: Reply | undefined): number | null => {
  if (reply?.status === 401 || reply?.status === 403) return reply.status;
  if (reply?.status === 404 && typeof (reply.json as { detail?: unknown } | undefined)?.detail !== "object") return 404;
  return null;
};

function render(req: Request, res: Response, frame: Frame, view: View, status = 200): void {
  res.status(status).render("studio/connect", context(req, frame, { title: CONNECT_WORDS.title, cv: view, cw: CONNECT_WORDS, dw: DEDUP_WORDS }));
}

function bare(kind: View["kind"], problem: string[] | null): View {
  return {
    kind,
    problem,
    banner: null,
    pipelineId: null,
    form: EMPTY_FORM,
    sourceKind: "file",
    connectors: [],
    greyed: false,
    files: null,
    filesNote: null,
    markings: [],
    leftBlank: null,
    codes: [],
    units: [],
    columns: [],
    notReady: false,
    whySave: null,
    whyFile: null,
    uploadAction: "",
    profileHref: null,
    continueWord: PROFILE_WORDS.continue,
    keyRows: [],
    transformsNote: null,
    newVersion: false,
  };
}

interface Catalogue {
  id: string;
  label: string;
  group: string;
  available: boolean;
}

function readCatalogue(value: unknown): Catalogue[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: Catalogue[] = [];
  for (const e of value as unknown[]) {
    const r = e as Record<string, unknown> | null;
    if (r === null || typeof r !== "object" || typeof r["id"] !== "string" || typeof r["label"] !== "string" || typeof r["group"] !== "string") return undefined;
    out.push({ id: r["id"], label: r["label"], group: r["group"], available: r["available"] === true });
  }
  return out;
}

/**
 * Draws the form: reads what it offers as the person, and, when editing, the draft. `over.form` is the form as posted (kept on a
 * refusal or an *Add unit*); otherwise the draft's own, or an empty one.
 */
async function show(
  req: Request,
  res: Response,
  frame: Frame,
  recipeId: string | null,
  over: { problem?: string[]; status?: number; form?: ConnectForm; sourceKind?: "file" | "typed"; units?: string[]; keyRows?: KeyRow[]; source?: string } = {},
): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const [catalogueReply, schemeReply, meReply, filesReply, draftReply, transformsReply] = await Promise.all([
    ask(conduit, { path: "/v1/ingest/connectors" }),
    ask(conduit, { path: "/v1/handling-scheme" }),
    ask(conduit, { path: "/v1/me" }),
    ask(conduit, { path: v1("datasets", datasetId, "ingest", "source-files") }),
    recipeId === null ? Promise.resolve(undefined) : ask(conduit, { path: v1("datasets", datasetId, "ingest", "recipes", recipeId) }),
    ask(conduit, { path: "/v1/ingest/transforms" }),
  ]);
  // The draft (another unit's, or none, alike), a case not theirs, or a session ended: one sentence, and nothing of the form.
  const stop = refused(catalogueReply) ?? (recipeId === null ? null : refused(draftReply)) ?? (filesReply?.status === 404 || filesReply?.status === 401 ? filesReply.status : null);
  if (stop !== null) {
    render(req, res, frame, bare("refused", [refusalWords(stop, undefined, CONNECT_WORDS.refusedWhat)]), stop);
    return;
  }
  const catalogue = catalogueReply?.status === 200 ? readCatalogue(catalogueReply.json) : undefined;
  const draft = recipeId === null ? null : draftReply?.status === 200 ? (draftReply.json as Record<string, unknown> | undefined) : undefined;
  if (catalogue === undefined || draft === undefined || (draft !== null && typeof draft["recipe_id"] !== "string")) {
    render(req, res, frame, bare("unreadable", [CONNECT_WORDS.unreadable]), 502);
    return;
  }
  const scheme = schemeReply?.status === 200 ? (schemeReply.json as { classification?: unknown; handling_codes?: unknown } | undefined) : undefined;
  if (!scheme || !Array.isArray(scheme.classification) || !scheme.classification.every((c) => typeof c === "string")) {
    render(req, res, frame, bare("unreadable", [CONNECT_WORDS.schemeUnreadable]), 502);
    return;
  }
  const levels = scheme.classification as string[];
  const codes = typeof scheme.handling_codes === "object" && scheme.handling_codes !== null ? Object.entries(scheme.handling_codes as Record<string, { label?: unknown }>) : [];
  const me = meReply?.status === 200 ? (meReply.json as { clearance?: unknown } | undefined) : undefined;
  const clearance = typeof me?.clearance === "string" ? me.clearance : null;
  // A file just uploaded is chosen as the source, once (round 2); a form as posted keeps its own choice.
  const chosen = req.session.connectChosen;
  if (chosen !== undefined) delete req.session.connectChosen;
  const picked = chosen !== undefined && chosen.datasetId === datasetId && over.form === undefined ? chosen : undefined;
  // A new pipeline started from one of the map's sources (batch 1, slice 3): that file chosen, nothing else filled in.
  const stored = over.form ?? (draft === null ? (over.source === undefined ? EMPTY_FORM : { ...EMPTY_FORM, sourceLocation: over.source }) : draftToForm(draft));
  const form = picked === undefined ? stored : { ...stored, sourceLocation: picked.location };
  // The case's files on the server: refused is said where they would be (the right to add ingest files, or the role), never as none.
  let files: View["files"] = null;
  let filesNote: string | null = null;
  const listed = filesReply?.status === 200 ? (filesReply.json as { root?: unknown; files?: unknown } | undefined) : undefined;
  if (filesReply?.status === 403) filesNote = CONNECT_WORDS.filesRefused;
  else if (listed === undefined || !Array.isArray(listed.files)) filesNote = CONNECT_WORDS.filesUnreadable;
  else {
    files = (listed.files as Record<string, unknown>[])
      .filter((f) => typeof f["name"] === "string" && typeof f["source_location"] === "string")
      .map((f, i) => ({
        value: f["source_location"] as string,
        label: `${f["name"] as string} (${describeFileSize(typeof f["size_bytes"] === "number" ? f["size_bytes"] : 0)}${f["uploaded"] === true ? CONNECT_WORDS.uploaded : ""})`,
        checked: f["source_location"] === form.sourceLocation,
        id: `connect-file-${i + 1}`,
      }));
    if (files.length === 0) filesNote = CONNECT_WORDS.noFiles(typeof listed.root === "string" ? listed.root : "");
  }
  const onServer = files !== null && files.some((f) => f.value === form.sourceLocation);
  const sourceKind = over.sourceKind ?? (form.sourceLocation !== "" && !onServer ? "typed" : "file");
  const groups = new Map<string, View["connectors"][number]["entries"]>();
  for (const [i, c] of catalogue.entries()) {
    const list = groups.get(c.group) ?? [];
    list.push({ value: c.id, label: c.available ? c.label : `${c.label}${CONNECT_WORDS.notYet}`, checked: c.id === form.connectorProfile, disabled: !c.available, id: `connect-connector-${i + 1}` });
    groups.set(c.group, list);
  }
  const held = req.session.connectSaved;
  if (held !== undefined) delete req.session.connectSaved;
  const units = over.units ?? (form.units.length > 0 ? form.units : [""]);
  // The key: as posted, else the draft's own; one empty column row when there is none. The transforms unreadable: none offered, and said.
  const storedKeyOfDraft = draft === null ? [] : storedKey(draft);
  const rows: KeyRow[] = over.keyRows ?? rowsOf(storedKeyOfDraft);
  const drawn: KeyRow[] = rows.length > 0 ? rows : [{ kind: "column", field: "", transform: "" }];
  const listedTransforms = transformsReply?.status === 200 && Array.isArray(transformsReply.json) ? (transformsReply.json as { name: string; arity: number; parts?: string[] }[]) : null;
  const options = oneColumnTransforms(listedTransforms ?? []);
  render(
    req,
    res,
    frame,
    {
      ...bare("form", over.problem ?? null),
      banner: picked !== undefined ? CONNECT_WORDS.uploaded_(picked.name) : held !== undefined && held.datasetId === datasetId && held.recipeId === recipeId ? held.words : null,
      uploadAction: recipeId === null ? pageHref(datasetId) : pageHref(datasetId, recipeId),
      pipelineId: recipeId,
      form,
      sourceKind,
      connectors: [...groups.entries()].map(([group, entries]) => ({ group, entries })),
      greyed: catalogue.some((c) => !c.available),
      files,
      filesNote,
      markings: offeredMarkings(levels, clearance, form.classification || null).map((m) => ({ value: m, label: m, checked: m === form.classification, id: `connect-classification-${m.replace(/[^A-Za-z0-9-]/g, "-")}` })),
      leftBlank: form.classification === "" ? CONNECT_WORDS.leftBlank(blankRecordedAs(levels)) : null,
      codes: codes.map(([code, h]) => ({ value: code, label: `${code} — ${typeof h?.label === "string" ? h.label : code}`, selected: code === form.handlingCode })),
      units,
      columns: HANDLING_BINDABLE.map((part) => ({ part, label: CONNECT_WORDS.columnOf(HANDLING_PART_LABELS[part] as string), value: form.handlingColumns[part] ?? "", id: `connect-column-${part.replace(/_/g, "-")}` })),
      notReady: draft !== null && draft["ready_for_profile"] !== true,
      profileHref: draft !== null && draft["ready_for_profile"] === true && recipeId !== null ? `${pageHref(datasetId, recipeId)}&step=profile` : null,
      whySave: whyNot(frame.rights, SAVE_NEEDS),
      whyFile: whyNot(frame.rights, FILE_NEEDS),
      keyRows: drawn.map((r, i) =>
        r.kind === "kept"
          ? { n: i, kind: "kept", field: "", kept: JSON.stringify(r.binding), keptWords: DEDUP_WORDS.kept(describeBinding(r.binding)), options: [] }
          : {
              n: i,
              kind: "column",
              field: r.field,
              kept: "",
              keptWords: "",
              // A stored transform the catalogue does not offer (unreadable, or not a one-column one) stays chosen, so an untouched save
              // keeps it, as React keeps `part.transform` (catch-up, 29 November 2026).
              options: [
                ...options.map((o) => ({ ...o, selected: o.value === r.transform })),
                ...(r.transform !== "" && !options.some((o) => o.value === r.transform) ? [{ value: r.transform, label: r.transform, selected: true }] : []),
              ],
            },
      ),
      transformsNote: listedTransforms === null ? DEDUP_WORDS.transformsUnreadable : null,
      newVersion: draft !== null && typeof draft["version"] === "number" && draft["version"] > 1,
    },
    over.status ?? 200,
  );
}

function fieldsOf(req: Request): { fields: Record<string, string>; units: string[] } {
  const fields: Record<string, string> = {};
  let units: string[] = [];
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null) {
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
      if (key === "unit") units = (Array.isArray(value) ? value : [value]).filter((u): u is string => typeof u === "string");
      else if (typeof value === "string") fields[key] = value;
    }
  }
  return { fields, units };
}

async function connectGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, { path: PATH, place: "pipelines", dataset: one(req.query["dataset"]) });
  if (frame === "sent") return;
  if (frame.datasetId === null || frame.conduit === undefined) {
    render(req, res, frame, bare("refused", [refusalWords(404, undefined, CONNECT_WORDS.refusedWhat)]), 404);
    return;
  }
  const asked = one(req.query["pipeline"]);
  const recipeId = asked === undefined ? null : plainId(asked);
  if (asked !== undefined && recipeId === null) {
    // An id the page cannot use is a draft that is not there: the same sentence as the Conduit's for one.
    render(req, res, frame, bare("refused", [refusalWords(404, undefined, CONNECT_WORDS.refusedWhat)]), 404);
    return;
  }
  if (recipeId !== null && one(req.query["step"]) === "profile") {
    await showProfile(req, res, frame, recipeId, pageHref(frame.datasetId, recipeId));
    return;
  }
  const source = recipeId === null ? one(req.query["source"]) : undefined;
  await show(req, res, frame, recipeId, source === undefined || source.length > 1024 ? {} : { source });
}

/** A file from the person's computer (round 2): streamed through the shared form translation, its answer said here. */
async function connectUpload(req: Request, res: Response): Promise<void> {
  const datasetId = one(req.query["dataset"]);
  const asked = one(req.query["pipeline"]);
  const recipeId = asked === undefined ? null : plainId(asked);
  if (datasetId === undefined || plainId(datasetId) === null || (asked !== undefined && recipeId === null)) {
    res.status(404).render("error", { ...NOT_FOUND });
    req.resume();
    return;
  }
  // The upload first: nothing of the page is read before the form's token is checked as its first part.
  const outcome = await uploadPost(req, res, datasetId, recipeId === null ? pageHref(datasetId) : pageHref(datasetId, recipeId));
  if (outcome.kind === "done") return;
  const frame = await loadFrame(req, res, { path: PATH, place: "pipelines", dataset: datasetId });
  if (frame === "sent") return;
  if (outcome.kind === "refused" || frame.datasetId === null || frame.conduit === undefined) {
    const status = outcome.kind === "refused" ? outcome.status : 404;
    render(req, res, frame, bare("refused", [refusalWords(status, undefined, CONNECT_WORDS.uploadWhat)]), status);
    return;
  }
  await show(req, res, frame, recipeId, { problem: [outcome.words], status: outcome.status });
}

async function connectPost(req: Request, res: Response): Promise<void> {
  const { fields, units } = fieldsOf(req);
  const frame = await loadFrame(req, res, { path: PATH, place: "pipelines", dataset: fields["dataset"] });
  if (frame === "sent") return;
  if (frame.datasetId === null || frame.conduit === undefined) {
    render(req, res, frame, bare("refused", [refusalWords(404, undefined, CONNECT_WORDS.refusedWhat)]), 404);
    return;
  }
  const datasetId = frame.datasetId;
  const recipeId = fields["pipeline"] === undefined || fields["pipeline"] === "" ? null : plainId(fields["pipeline"]);
  if (fields["pipeline"] !== undefined && fields["pipeline"] !== "" && recipeId === null) {
    render(req, res, frame, bare("refused", [refusalWords(404, undefined, CONNECT_WORDS.refusedWhat)]), 404);
    return;
  }
  const form = formFrom(fields, units);
  const sourceKind = fields["source_kind"] === "typed" ? "typed" : "file";
  const keyRows = rowsFrom(fields);
  if (fields["op"] === "add-key" || fields["op"] === "clear-key") {
    // Add key column and Clear the key, without a script: drawn again with one more row, or none, and nothing sent.
    const next: KeyRow[] = fields["op"] === "add-key" ? [...keyRows, { kind: "column", field: "", transform: "" }] : [];
    await show(req, res, frame, recipeId, { form, sourceKind, units, keyRows: next });
    return;
  }
  if (fields["op"] === "add-unit") {
    // The GOV.UK "add another" without a script: the form drawn again with one more unit field, and nothing sent.
    await show(req, res, frame, recipeId, { form, sourceKind, units: [...units, ""], keyRows });
    return;
  }
  if (fields["op"] !== "save") {
    await show(req, res, frame, recipeId, { form, sourceKind, units, keyRows, problem: [refusalWords(400, { detail: "That was not understood: nothing was saved." }, CONNECT_WORDS.saveWhat)], status: 400 });
    return;
  }
  // React's own checks before a save: a label and a connector, and a unit column with a unit to name.
  const gaps = [!form.label && "a label", !form.connectorProfile && "a connector"].filter(Boolean) as string[];
  const declaration = sourceDeclarationProblem(form);
  const repeated = repeatedOf(keyRows);
  if (gaps.length > 0 || declaration !== null || repeated !== null) {
    await show(req, res, frame, recipeId, { form, sourceKind, units, keyRows, problem: [...(gaps.length > 0 ? [CONNECT_WORDS.stillToGive(gaps)] : []), ...(declaration === null ? [] : [declaration]), ...(repeated === null ? [] : [repeated])], status: 400 });
    return;
  }
  const conduit = frame.conduit;
  let previous: Record<string, unknown> | null = null;
  if (recipeId !== null) {
    // The draft as stored, so a declaration emptied is sent empty (React's `formToInput`); a refusal of it is the save's.
    const stored = await ask(conduit, { path: v1("datasets", datasetId, "ingest", "recipes", recipeId) });
    previous = stored?.status === 200 ? ((stored.json as Record<string, unknown> | undefined) ?? null) : null;
  }
  // The key only when it differs from the draft's own: set, or cleared to `{"key": []}`; left as stored, it is not sent.
  const deduplicate = deduplicateOf(keyOf(keyRows), previous === null ? [] : storedKey(previous));
  const body = { ...formToInput(form, previous), ...(deduplicate === undefined ? {} : { deduplicate }) };
  const reply = await ask(
    conduit,
    recipeId === null
      ? { method: "POST", path: v1("datasets", datasetId, "ingest", "recipes"), json: body }
      : { method: "PATCH", path: v1("datasets", datasetId, "ingest", "recipes", recipeId), json: body },
  );
  const saved = reply?.status === 201 || reply?.status === 200 ? (reply.json as { recipe_id?: unknown; version?: unknown; label?: unknown } | undefined) : undefined;
  if (saved !== undefined && typeof saved.recipe_id === "string") {
    const label = typeof saved.label === "string" ? saved.label : form.label;
    req.session.connectSaved = {
      datasetId,
      recipeId: saved.recipe_id,
      words: recipeId === null ? CONNECT_WORDS.created(label) : CONNECT_WORDS.saved(label, typeof saved.version === "number" ? saved.version : 1),
    };
    res.redirect(303, pageHref(datasetId, saved.recipe_id));
    return;
  }
  const said = reply?.json as { error?: unknown; detail?: unknown } | undefined;
  const stop = refused(reply);
  if (stop !== null) {
    // The right, the role, the case's gate, or the draft: one sentence, and nothing of the form.
    render(req, res, frame, bare("refused", [refusalWords(stop, undefined, CONNECT_WORDS.saveWhat)]), stop);
    return;
  }
  if (reply?.status === 409 && (said?.error === "composite_read_only" || said?.error === "drawn_not_loaded")) {
    render(req, res, frame, bare("stopped", [typeof said.detail === "string" ? said.detail : refusalWords(409, reply.json, CONNECT_WORDS.saveWhat)]), 409);
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    const d = said?.detail;
    const words =
      typeof d === "object" && d !== null && !Array.isArray(d) && typeof (d as { detail?: unknown }).detail === "string"
        ? [(d as { detail: string }).detail]
        : Array.isArray(d)
          ? d.map((e) => (e as { msg?: unknown })?.msg).filter((m): m is string => typeof m === "string")
          : [refusalWords(reply.status, reply.json, CONNECT_WORDS.saveWhat)];
    const listed = (reply.json as { problems?: unknown } | undefined)?.problems;
    const problems = Array.isArray(listed) ? listed.filter((p): p is string => typeof p === "string") : [];
    await show(req, res, frame, recipeId, { form, sourceKind, units, keyRows, problem: problems.length > 0 ? problems : words.length > 0 ? words : [refusalWords(reply.status, reply.json, CONNECT_WORDS.saveWhat)], status: reply.status });
    return;
  }
  await show(req, res, frame, recipeId, { form, sourceKind, units, keyRows, problem: [refusalWords(502, undefined, CONNECT_WORDS.saveWhat)], status: 502 });
}

/** A draft's own deduplication key, as stored: its bindings, or none. */
function storedKey(draft: Record<string, unknown>): Binding[] {
  const key = (draft["deduplicate"] as { key?: unknown } | null | undefined)?.key;
  return Array.isArray(key) ? (key.filter((b) => typeof b === "object" && b !== null) as Binding[]) : [];
}

export const studioConnect: PageModule = {
  id: "studio-connect",
  path: "/studio/connect",
  methods: ["GET", "POST"],
  // The GOV.UK tree's alone (slice IS5f1; the Default twin is owed for 0.7.5).
  trees: ["govuk"],
  // No place of its own: Connect is a step of Pipelines, which opens with it marked (`loadFrame`'s `place`).
  // The upload's form is read by the shared form translation, which checks its token as the first part (`csrf.ts`, round 2).
  upload: true,
  handler: async (req, res) => {
    if (req.method === "POST" && formKind(req.headers["content-type"]) === "multipart") await connectUpload(req, res);
    else if (req.method === "POST") await connectPost(req, res);
    else await connectGet(req, res);
  },
};
