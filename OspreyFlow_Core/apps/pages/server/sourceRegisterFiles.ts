/**
 * The files loaded but not registered, offered for registration in one step (batch 1, slice 7b; the design of 16 November, §5.2;
 * gaps row 14a; scenario SN, rows SN47 to SN56). Part of `studioSources.ts`'s page:
 *
 *   GET  /studio/sources?dataset=<dataset>                    the list: a section naming the dataset's files no source reads (SN47)
 *   GET  /studio/sources?dataset=<dataset>&register=files     one form: each such file with its own governance, every file ticked
 *   POST /studio/sources   `action` register-files      one `POST /v1/datasets/{d}/sources` of exactly `RegisterSourceInput` per
 *                                                       ticked file, each judged by the Conduit as one registration is
 *
 * Each file still carries its own governance (the scout's conflict k): its marking, handling code, originator, owning unit and legal
 * basis are asked for that file alone, and nothing is copied from one file to another on the person's behalf. A ticked file missing
 * an answer sends no file at all. A file the Conduit refuses is said in its own words, for that file, on the form again with its
 * answers; a file it took is said registered and is no longer offered. Every read and write is the person's own (rules 3 and 4); a
 * refusal by the right, the dataset's gate or the Source author role is the one sentence, with nothing of the folder drawn.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import { context } from "./studio.js";
import type { Frame } from "./studio.js";
import { offeredMarkings } from "./views/sourceGovernanceWords.js";
import { FILE_FIELDS, REGISTER_FILES_WORDS, entriesFrom, fieldOfRefusal, fileBody, fileNameOfLocation, missingAnswers } from "./views/sourceRegisterFilesWords.js";
import type { FileEntry } from "./views/sourceRegisterFilesWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** Files just registered in one step: the list says so once, at its next view of that dataset (slice 7b). */
    sourcesRegistered?: { datasetId: string; words: string };
  }
}

const PATH = "/studio/sources";
/** The rights registering takes: `add_ingest_files`, and the Source author role, which is the right to edit pipelines. */
const REGISTER_NEEDS = ["add_ingest_files", "edit_pipelines"] as const;

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const refusedStatus = (reply: Reply | undefined): number | null =>
  reply?.status === 401 || reply?.status === 403 || reply?.status === 404 ? reply.status : null;
const listHref = (datasetId: string): string => `${PATH}?${new URLSearchParams({ dataset: datasetId }).toString()}`;
export const filesHref = (datasetId: string): string => `${PATH}?${new URLSearchParams({ dataset: datasetId, register: "files" }).toString()}`;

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

/** The list's section (SN47, SN53): the files no source reads, or that they could not be read; null when there is nothing to say. */
export interface Unregistered {
  files: string[];
  href: string;
  problem: string | null;
}

/**
 * The dataset's files no source reads, for the list (whose own read of the sources passed the gate, which takes the same two rights,
 * so the list's own refusal has already said what is needed): not asked when the person's rights are known and lack either; a
 * refusal says nothing more; a read that failed is said, never drawn as none (rule 2).
 */
export async function unregisteredFor(frame: Frame, registered: readonly string[]): Promise<Unregistered | null> {
  const datasetId = frame.datasetId as string;
  if (frame.rights !== null) {
    if (REGISTER_NEEDS.some((right) => !frame.rights?.has(right))) return null;
  }
  const reply = await ask(frame.conduit as Conduit, { path: v1("datasets", frame.datasetId as string, "source-files") });
  if (refusedStatus(reply) !== null) return null;
  const files = reply?.status === 200 ? readFiles(reply.json) : undefined;
  if (files === undefined) return { files: [], href: "", problem: REGISTER_FILES_WORDS.unreadable };
  const loose = files.filter((f) => !registered.includes(f.location));
  if (loose.length === 0) return null;
  return { files: loose.map((f) => f.name), href: filesHref(datasetId), problem: null };
}

/** The list's banner, said once: the files just registered in one step for this dataset. */
export function takeRegisteredBanner(req: Request, datasetId: string): string | null {
  const said = req.session.sourcesRegistered;
  if (said === undefined || said.datasetId !== datasetId) return null;
  delete req.session.sourcesRegistered;
  return said.words;
}

interface FilesView {
  kind: "refused" | "unreadable" | "stopped" | "form";
  problem: string | null;
  back: string;
  entries: {
    n: number;
    location: string;
    file: string;
    take: boolean;
    answers: Record<string, string>;
    markings: { value: string; text: string; checked: boolean }[];
    codes: { value: string; text: string; checked: boolean; selected: boolean }[];
  }[];
  codesAsSelect: boolean;
  errors: { text: string; href: string }[];
  errorOf: Record<string, string>;
  banner: string | null;
}

function render(req: Request, res: Response, frame: Frame, view: FilesView, status = 200): void {
  res.status(status).render("studio/source-register-files", context(req, frame, { title: REGISTER_FILES_WORDS.title, fv: view, fw: REGISTER_FILES_WORDS }));
}

function bare(frame: Frame, kind: FilesView["kind"], problem: string | null): FilesView {
  return { kind, problem, back: listHref(frame.datasetId ?? ""), entries: [], codesAsSelect: false, errors: [], errorOf: {}, banner: null };
}

/**
 * Draws the form for `entries` (or, when null, for the folder's files no source reads, each its own name until one is given): reads,
 * as the person, the sources (the gate, the right and the role), the folder's files when needed, the handling scheme and the
 * reader's clearance. A refusal of any is the one sentence; a failure is said, never "no files".
 */
async function drawForm(
  req: Request,
  res: Response,
  frame: Frame,
  entries: FileEntry[] | null,
  over: { errors?: [string, string][]; banner?: string | null; status?: number } = {},
): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const [sourcesReply, filesReply, schemeReply, meReply] = await Promise.all([
    ask(conduit, { path: v1("datasets", datasetId, "sources") }),
    entries === null ? ask(conduit, { path: v1("datasets", datasetId, "source-files") }) : Promise.resolve(undefined),
    ask(conduit, { path: "/v1/handling-scheme" }),
    ask(conduit, { path: "/v1/me" }),
  ]);
  const refused = refusedStatus(sourcesReply) ?? (entries === null ? refusedStatus(filesReply) : null) ?? refusedStatus(schemeReply);
  if (refused !== null) {
    render(req, res, frame, bare(frame, "refused", refusalWords(refused, undefined, REGISTER_FILES_WORDS.refusedWhat)), refused);
    return;
  }
  const registered = sourcesReply?.status === 200 ? readLocations(sourcesReply.json) : undefined;
  const files = entries === null ? (filesReply?.status === 200 ? readFiles(filesReply.json) : undefined) : [];
  const scheme = schemeReply?.status === 200 ? (schemeReply.json as { classification?: unknown; handling_codes?: unknown } | undefined) : undefined;
  const levels = Array.isArray(scheme?.classification) && scheme.classification.every((c) => typeof c === "string") ? (scheme.classification as string[]) : undefined;
  if (registered === undefined || files === undefined || levels === undefined) {
    render(req, res, frame, bare(frame, "unreadable", REGISTER_FILES_WORDS.unreadable), 502);
    return;
  }
  const codes =
    typeof scheme?.handling_codes === "object" && scheme.handling_codes !== null
      ? Object.entries(scheme.handling_codes as Record<string, { label?: unknown }>).map(([code, h]) => [code, typeof h?.label === "string" ? `${code}: ${h.label}` : code] as const)
      : [];
  const me = meReply?.status === 200 ? (meReply.json as { clearance?: unknown } | undefined) : undefined;
  const clearance = typeof me?.clearance === "string" ? me.clearance : null;
  const shown: FileEntry[] =
    entries ??
    files
      .filter((f) => !registered.includes(f.location))
      .map((f, i) => ({
        n: i + 1,
        location: f.location,
        file: fileNameOfLocation(f.location),
        take: true,
        answers: { ...(Object.fromEntries(FILE_FIELDS.map((k) => [k, ""])) as FileEntry["answers"]), name: f.name },
      }));
  const errors = over.errors ?? [];
  render(
    req,
    res,
    frame,
    {
      ...bare(frame, "form", null),
      entries: shown.map((e) => ({
        n: e.n,
        location: e.location,
        file: e.file,
        take: e.take,
        answers: e.answers,
        markings: offeredMarkings(levels, clearance, null).map((m) => ({ value: m, text: m, checked: m === e.answers.classification })),
        codes: codes.map(([value, text]) => ({ value, text, checked: value === e.answers.handling_code, selected: value === e.answers.handling_code })),
      })),
      codesAsSelect: codes.length >= 7,
      errors: errors.map(([id, text]) => ({ text, href: `#${id}` })),
      // Each field shows its own message too, in the summary's words (REQ-008).
      errorOf: Object.fromEntries(errors),
      banner: over.banner ?? null,
    },
    over.status ?? 200,
  );
}

/** The GET: the form for the folder's files no source reads. */
export async function showFiles(req: Request, res: Response, frame: Frame): Promise<void> {
  await drawForm(req, res, frame, null);
}

/** The words of a refusal of one file, and its code: the route's own detail where it gave one, else `refusalWords`. */
function refusalOf(reply: Reply | undefined): { code: string; words: string } {
  const json = reply?.json as { detail?: unknown; error?: unknown } | undefined;
  const coded = typeof json?.detail === "object" && json.detail !== null && !Array.isArray(json.detail) ? (json.detail as { error?: unknown; detail?: unknown }) : null;
  const code = typeof coded?.error === "string" ? coded.error : typeof json?.error === "string" ? json.error : "";
  if (reply === undefined || reply.status >= 500) return { code, words: refusalWords(502, undefined, REGISTER_FILES_WORDS.failedWhat) };
  const words = typeof coded?.detail === "string" && coded.detail.trim() !== "" ? coded.detail : refusalWords(reply.status, reply.json, REGISTER_FILES_WORDS.failedWhat);
  return { code, words };
}

/** The POST: each ticked file one registration, as the person; what was taken said, what was refused said for its file. */
export async function filesPost(req: Request, res: Response, frame: Frame, fields: Record<string, string>): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const entries = entriesFrom(fields);
  const ticked = entries.filter((e) => e.take);
  if (ticked.length === 0) {
    const first = entries[0]?.n ?? 1;
    await drawForm(req, res, frame, entries, { errors: [[`take-${first}`, REGISTER_FILES_WORDS.chooseOne]], status: 400 });
    return;
  }
  const missing = missingAnswers(entries);
  if (missing.length > 0) {
    await drawForm(req, res, frame, entries, { errors: missing, status: 400 });
    return;
  }
  const taken: string[] = [];
  const takenNumbers = new Set<number>();
  const refused: [string, string][] = [];
  let status = 0;
  for (const e of ticked) {
    const reply = await ask(conduit, { method: "POST", path: v1("datasets", datasetId, "sources"), json: fileBody(e) });
    const made = reply?.status === 201 ? (reply.json as { id?: unknown; name?: unknown } | undefined) : undefined;
    if (made !== undefined && typeof made.id === "string") {
      taken.push(typeof made.name === "string" ? made.name : e.answers.name.trim());
      takenNumbers.add(e.n);
      continue;
    }
    const plainDetail = typeof (reply?.json as { detail?: unknown } | undefined)?.detail === "string";
    const error = (reply?.json as { error?: unknown } | undefined)?.error;
    if (reply !== undefined && (reply.status === 401 || reply.status === 403 || (reply.status === 404 && (plainDetail || reply.json === undefined)))) {
      // The right, the dataset's gate or the role: one sentence, nothing of what was asked; no other file would fare otherwise.
      const view = bare(frame, "refused", refusalWords(reply.status, undefined, REGISTER_FILES_WORDS.refusedWhat));
      if (taken.length > 0) view.banner = REGISTER_FILES_WORDS.registered(taken);
      render(req, res, frame, view, reply.status);
      return;
    }
    if (reply?.status === 409 && (error === "composite_read_only" || error === "drawn_not_loaded")) {
      const view = bare(frame, "stopped", plainDetail ? ((reply.json as { detail: string }).detail) : refusalWords(409, reply.json, REGISTER_FILES_WORDS.failedWhat));
      render(req, res, frame, view, 409);
      return;
    }
    const { code, words } = refusalOf(reply);
    refused.push([`${fieldOfRefusal(code)}-${e.n}`, `${e.answers.name.trim() || e.file}: ${words}`]);
    if (status === 0) status = reply === undefined || reply.status >= 500 ? 502 : reply.status;
  }
  const banner = taken.length > 0 ? REGISTER_FILES_WORDS.registered(taken) : null;
  if (refused.length === 0) {
    if (banner !== null) req.session.sourcesRegistered = { datasetId, words: banner };
    res.redirect(303, listHref(datasetId));
    return;
  }
  await drawForm(req, res, frame, entries.filter((e) => !takenNumbers.has(e.n)), { errors: refused, banner, status });
}
