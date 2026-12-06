/**
 * Managing the screening lists on the GOV.UK tree's screening-lists page (slice IS5c2; ADR-140 Amendments 9 and 13; ADR-133 Amendment
 * 3; FUNCTIONS row `studio-screening-lists`; scenario SL, rows SL13 to SL25). Part of `screeningLists.ts`'s page:
 *
 *   GET  /studio/screening-lists?dataset=…&import=1[&template=…]   Import a list: the template first, then its fields
 *   GET  /studio/screening-lists?dataset=…&schedule=<id>           a list's schedule
 *   GET  /studio/screening-lists?dataset=…&own=1                   Import rows for one of this dataset's lists
 *   POST /studio/screening-lists   `action` import, refresh, schedule, schedule-off or own-import
 *
 * React's three forms (`ImportListForm`, `ScheduleForm`, `OwnListForm`) as GOV.UK forms. Import, refresh and schedule are offered only
 * to whoever's deployment read (`GET /v1/studio/screening-lists`) answered 200; a post is sent whatever the page guesses, and the route
 * judges it (rules 3 and 4). Each body is exactly what React sends: an import `{name, template, location, mapping}`, never `dataset` or
 * `use` (the brief's question 2 (a), rule 9); a schedule `{schedule}`, or `{}` to refresh by hand only; a dataset's own rows
 * `{location, name, key_column}`, the last two null when not given. A list's file is named in the ingest folder, as React's form names
 * it: nothing is uploaded (question 1 (a)). Each outcome is a banner held in the session; each refusal is said in its own words, the
 * form kept; an unknown list is the route's words for one.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import { context } from "./studio.js";
import type { Frame } from "./studio.js";
import { SCREENING_WORDS, TEMPLATES } from "./views/screeningListsWords.js";
import { MANAGE_WORDS, importOutcomeOf, MAPPED, WEEKDAYS, importBody, importFormFrom, importGaps, scheduleOf } from "./views/screeningManageWords.js";
import type { ImportForm } from "./views/screeningManageWords.js";
import { refusalWords, whyNot } from "./views/studioWords.js";

const PATH = "/studio/screening-lists";
const OWN_NEEDS = ["add_ingest_files", "edit_pipelines"] as const;
const MAX_ID_CHARS = 200;

export const plainListId = (value: string | undefined): string | null =>
  value !== undefined && value !== "" && value.length <= MAX_ID_CHARS && /^[A-Za-z0-9._:-]+$/.test(value) && !/^\.+$/.test(value) ? value : null;

interface ManageView {
  kind: "refused" | "unreadable" | "stopped" | "import" | "schedule" | "own";
  problem: string[] | null;
  back: string;
  // Import a list.
  form: ImportForm;
  templates: { value: string; label: string; checked: boolean; id: string }[];
  templateChosen: boolean;
  blank: boolean;
  mapped: { key: string; label: string; value: string; id: string }[];
  // A schedule.
  listId: string;
  listName: string;
  every: string;
  hour: number;
  weekday: number;
  hours: { value: number; label: string }[];
  weekdays: { value: number; label: string }[];
  // Own rows.
  files: { value: string; label: string }[] | null;
  offered: string[] | null;
  offeredRead: boolean;
  why: string | null;
}

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const pageHref = (datasetId: string): string => `${PATH}?dataset=${encodeURIComponent(datasetId)}`;

function bare(frame: Frame, kind: ManageView["kind"], problem: string[] | null): ManageView {
  return {
    kind,
    problem,
    back: pageHref(frame.datasetId ?? ""),
    form: importFormFrom({}),
    templates: [],
    templateChosen: false,
    blank: false,
    mapped: [],
    listId: "",
    listName: "",
    every: "daily",
    hour: 5,
    weekday: 1,
    hours: Array.from({ length: 24 }, (_, h) => ({ value: h, label: `${String(h).padStart(2, "0")}:00` })),
    weekdays: WEEKDAYS.map((d, i) => ({ value: i + 1, label: d })),
    files: null,
    offered: null,
    offeredRead: false,
    why: null,
  };
}

function render(req: Request, res: Response, frame: Frame, view: ManageView, status = 200): void {
  const title = view.kind === "schedule" ? MANAGE_WORDS.scheduleTitle : view.kind === "own" ? MANAGE_WORDS.ownTitle : MANAGE_WORDS.importTitle;
  res.status(status).render("studio/screening-manage", context(req, frame, { title, mv: view, mw: MANAGE_WORDS, lw: SCREENING_WORDS }));
}

const refusal = (reply: Reply | undefined): number | null => {
  if (reply?.status === 401 || reply?.status === 403) return reply.status;
  if (reply?.status === 404) {
    const d = (reply.json as { detail?: unknown } | undefined)?.detail;
    // A coded not_found is the route's own (an unknown list); an uncoded one is the dataset's gate.
    return typeof d === "object" && d !== null ? null : 404;
  }
  return null;
};

/** A refusal's own words: a coded `detail`, a string one, or FastAPI's list of problems, each said; else the fixed words. */
export function wordsOf(reply: Reply, what: string): string[] {
  const said = reply.json as { detail?: unknown; error?: unknown } | undefined;
  const d = said?.detail;
  if (typeof d === "object" && d !== null && !Array.isArray(d) && typeof (d as { detail?: unknown }).detail === "string") return [(d as { detail: string }).detail];
  if (typeof d === "string" && d.trim() !== "") return [d];
  if (Array.isArray(d)) {
    const msgs = d.map((e) => (e as { msg?: unknown })?.msg).filter((m): m is string => typeof m === "string");
    if (msgs.length > 0) return msgs;
  }
  return [refusalWords(reply.status, reply.json, what)];
}

const isUnknownList = (reply: Reply | undefined): boolean =>
  reply?.status === 404 && ((reply.json as { detail?: { error?: unknown } } | undefined)?.detail?.error === "not_found");

/** The deployment read, as the person: the lists, or the status that refused it, or null when it failed. */
async function deployment(frame: Frame): Promise<{ lists: Record<string, unknown>[] } | { refused: number } | null> {
  const reply = await ask(frame.conduit as Conduit, { path: "/v1/studio/screening-lists" });
  if (reply?.status === 401 || reply?.status === 403) return { refused: reply.status };
  if (reply?.status === 200 && Array.isArray(reply.json)) return { lists: reply.json as Record<string, unknown>[] };
  return null;
}

// ------------------------------------------------------------------------------------------------------------ Import a list

export async function showImport(req: Request, res: Response, frame: Frame, fields: Record<string, string | undefined>, over: { problem?: string[]; status?: number } = {}): Promise<void> {
  const read = await deployment(frame);
  if (read !== null && "refused" in read) {
    render(req, res, frame, bare(frame, "refused", [refusalWords(read.refused, undefined, MANAGE_WORDS.importList)]), read.refused);
    return;
  }
  if (read === null) {
    render(req, res, frame, bare(frame, "unreadable", [SCREENING_WORDS.unreadable]), 502);
    return;
  }
  const form = importFormFrom(fields);
  const chosen = TEMPLATES.some((t) => t.value === form["template"]);
  render(
    req,
    res,
    frame,
    {
      ...bare(frame, "import", over.problem ?? null),
      form,
      templateChosen: chosen,
      blank: form["template"] === "blank",
      templates: TEMPLATES.map((t) => ({ value: t.value, label: t.label, checked: t.value === form["template"], id: `import-template-${t.value}` })),
      mapped: MAPPED.map((m) => ({ key: m.key, label: m.required ? m.label : MANAGE_WORDS.optional(m.label), value: form[`col_${m.key}`] ?? "", id: `import-col-${m.key.replace(/_/g, "-")}` })),
    },
    over.status ?? 200,
  );
}

async function importPost(req: Request, res: Response, frame: Frame, fields: Record<string, string>): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const form = importFormFrom(fields);
  if (!TEMPLATES.some((t) => t.value === form["template"])) {
    await showImport(req, res, frame, fields, { problem: [MANAGE_WORDS.stillToGive(["a template"])], status: 400 });
    return;
  }
  const gaps = importGaps(form);
  if (gaps.length > 0) {
    // React's words, and nothing sent.
    await showImport(req, res, frame, fields, { problem: [MANAGE_WORDS.stillToGive(gaps)], status: 400 });
    return;
  }
  const made = await ask(conduit, { method: "POST", path: "/v1/studio/screening-lists", json: importBody(form) });
  const list = made?.status === 201 ? (made.json as { id?: unknown; name?: unknown } | undefined) : undefined;
  if (list !== undefined && typeof list.id === "string") {
    // React's own next step: the list's first import, at once.
    const done = await ask(conduit, { method: "POST", path: `/v1/studio/screening-lists/${encodeURIComponent(list.id)}/refresh` });
    const outcome = done?.status === 200 ? importOutcomeOf(done.json) : undefined;
    const name = typeof list.name === "string" ? list.name : form["name"] ?? "";
    // A refused or failed first import is a 200 too: said as a problem in its words, never as done (catch-up, 29 November 2026).
    req.session.screeningChanged = {
      datasetId: frame.datasetId as string,
      words: outcome === undefined ? MANAGE_WORDS.addedNotImported(name) : outcome.through ? MANAGE_WORDS.added(outcome.words) : MANAGE_WORDS.addedNotLoaded(name, outcome.words),
      ...(outcome !== undefined && !outcome.through ? { problem: true as const } : {}),
    };
    res.redirect(303, pageHref(frame.datasetId as string));
    return;
  }
  const status = refusal(made);
  if (status !== null) {
    render(req, res, frame, bare(frame, "refused", [refusalWords(status, undefined, MANAGE_WORDS.importList)]), status);
    return;
  }
  if (made !== undefined && made.status >= 400 && made.status < 500) {
    await showImport(req, res, frame, fields, { problem: wordsOf(made, MANAGE_WORDS.importList), status: made.status });
    return;
  }
  await showImport(req, res, frame, fields, { problem: [refusalWords(502, undefined, MANAGE_WORDS.failedWhat)], status: 502 });
}

// -------------------------------------------------------------------------------------------------------------- Refresh now

async function refreshPost(req: Request, res: Response, frame: Frame, listId: string, back: (over: { problem?: string; status?: number }) => Promise<void>): Promise<void> {
  const reply = await ask(frame.conduit as Conduit, { method: "POST", path: `/v1/studio/screening-lists/${encodeURIComponent(listId)}/refresh` });
  const outcome = reply?.status === 200 ? importOutcomeOf(reply.json) : undefined;
  if (outcome !== undefined && !outcome.through) {
    await back({ problem: outcome.words, status: 200 });
    return;
  }
  if (outcome !== undefined) {
    req.session.screeningChanged = { datasetId: frame.datasetId as string, words: MANAGE_WORDS.refreshed(outcome.words) };
    res.redirect(303, pageHref(frame.datasetId as string));
    return;
  }
  if (isUnknownList(reply)) {
    await back({ problem: SCREENING_WORDS.noSuchList, status: 404 });
    return;
  }
  const status = refusal(reply);
  if (status !== null) {
    render(req, res, frame, bare(frame, "refused", [refusalWords(status, undefined, MANAGE_WORDS.refreshNow)]), status);
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    await back({ problem: wordsOf(reply, MANAGE_WORDS.refreshNow).join(" "), status: reply.status });
    return;
  }
  await back({ problem: refusalWords(502, undefined, MANAGE_WORDS.failedWhat), status: 502 });
}

// ------------------------------------------------------------------------------------------------------------ The schedule

export async function showSchedule(
  req: Request,
  res: Response,
  frame: Frame,
  listId: string | null,
  back: (over: { problem?: string; status?: number }) => Promise<void>,
  over: { problem?: string[]; status?: number; fields?: Record<string, string> } = {},
): Promise<void> {
  const read = await deployment(frame);
  if (read !== null && "refused" in read) {
    render(req, res, frame, bare(frame, "refused", [refusalWords(read.refused, undefined, MANAGE_WORDS.schedule)]), read.refused);
    return;
  }
  if (read === null) {
    render(req, res, frame, bare(frame, "unreadable", [SCREENING_WORDS.unreadable]), 502);
    return;
  }
  const list = listId === null ? undefined : read.lists.find((l) => l["id"] === listId);
  if (list === undefined) {
    await back({ problem: SCREENING_WORDS.noSuchList, status: 404 });
    return;
  }
  const kept = (list["schedule"] ?? null) as { every?: unknown; hour?: unknown; weekday?: unknown } | null;
  const f = over.fields;
  const every = f?.["every"] === "weekly" || (f === undefined && kept?.every === "weekly") ? "weekly" : "daily";
  const hour = f !== undefined ? Number(f["hour"]) : typeof kept?.hour === "number" ? kept.hour : 5;
  const weekday = f !== undefined ? Number(f["weekday"]) : typeof kept?.weekday === "number" ? kept.weekday : 1;
  render(
    req,
    res,
    frame,
    { ...bare(frame, "schedule", over.problem ?? null), listId: list["id"] as string, listName: String(list["name"] ?? ""), every, hour, weekday },
    over.status ?? 200,
  );
}

async function schedulePost(
  req: Request,
  res: Response,
  frame: Frame,
  listId: string,
  off: boolean,
  fields: Record<string, string>,
  back: (over: { problem?: string; status?: number }) => Promise<void>,
): Promise<void> {
  const schedule = off ? null : scheduleOf(fields);
  if (!off && schedule === null) {
    await showSchedule(req, res, frame, listId, back, { problem: [refusalWords(400, { detail: "That schedule was not understood: nothing was changed." }, MANAGE_WORDS.schedule)], status: 400, fields });
    return;
  }
  // By hand only is the schedule left out, `{}` (ListScheduleInput's default).
  const reply = await ask(frame.conduit as Conduit, { method: "PUT", path: `/v1/studio/screening-lists/${encodeURIComponent(listId)}/schedule`, json: off ? {} : { schedule } });
  const saved = reply?.status === 200 ? (reply.json as { name?: unknown; schedule_words?: unknown } | undefined) : undefined;
  if (saved !== undefined && typeof saved.name === "string") {
    req.session.screeningChanged = { datasetId: frame.datasetId as string, words: MANAGE_WORDS.scheduled(saved.name, typeof saved.schedule_words === "string" ? saved.schedule_words : null) };
    res.redirect(303, pageHref(frame.datasetId as string));
    return;
  }
  if (isUnknownList(reply)) {
    await back({ problem: SCREENING_WORDS.noSuchList, status: 404 });
    return;
  }
  const status = refusal(reply);
  if (status !== null) {
    render(req, res, frame, bare(frame, "refused", [refusalWords(status, undefined, MANAGE_WORDS.schedule)]), status);
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    await showSchedule(req, res, frame, listId, back, { problem: wordsOf(reply, MANAGE_WORDS.schedule), status: reply.status, fields });
    return;
  }
  await showSchedule(req, res, frame, listId, back, { problem: [refusalWords(502, undefined, MANAGE_WORDS.failedWhat)], status: 502, fields });
}

// ------------------------------------------------------------------------------------- A dataset's own list rows

export async function showOwn(req: Request, res: Response, frame: Frame, fields: Record<string, string | undefined>, over: { problem?: string[]; status?: number } = {}): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const [filesReply, offeredReply] = await Promise.all([
    ask(conduit, { path: v1("datasets", datasetId, "source-files") }),
    ask(conduit, { path: v1("datasets", datasetId, "reference-lists", "offered") }),
  ]);
  const refused = refusal(filesReply);
  if (refused !== null) {
    render(req, res, frame, bare(frame, "refused", [refusalWords(refused, undefined, MANAGE_WORDS.ownWhat)]), refused);
    return;
  }
  const listed = filesReply?.status === 200 ? (filesReply.json as { files?: unknown } | undefined)?.files : undefined;
  if (!Array.isArray(listed) || !listed.every((f) => typeof (f as { name?: unknown })?.name === "string" && typeof (f as { source_location?: unknown })?.source_location === "string")) {
    render(req, res, frame, bare(frame, "unreadable", [MANAGE_WORDS.filesUnreadable]), 502);
    return;
  }
  // The lists the dataset reads, as React lists them; a refusal of that read (it needs the right to edit pipelines) shows none of them.
  const offeredList = offeredReply?.status === 200 && Array.isArray(offeredReply.json) ? (offeredReply.json as { name?: unknown; version?: unknown; deployment_wide?: unknown }[]) : null;
  const offered =
    offeredList === null
      ? null
      : offeredList.map((o) => MANAGE_WORDS.readsLine(String(o.name ?? ""), typeof o.version === "number" ? o.version : 0, o.deployment_wide === true));
  const form: ImportForm = { list_id: fields["list_id"] ?? "", location: fields["location"] ?? "", name: fields["name"] ?? "", key_column: fields["key_column"] ?? "" };
  render(
    req,
    res,
    frame,
    {
      ...bare(frame, "own", over.problem ?? null),
      form,
      files: (listed as { name: string; source_location: string }[]).map((f) => ({ value: f.source_location, label: f.name })),
      offered,
      offeredRead: offered !== null,
      why: whyNot(frame.rights, OWN_NEEDS),
    },
    over.status ?? 200,
  );
}

async function ownPost(req: Request, res: Response, frame: Frame, fields: Record<string, string>): Promise<void> {
  const listId = (fields["list_id"] ?? "").trim();
  const location = fields["location"] ?? "";
  const gaps = [!listId && "the list's id", !location && "the file"].filter(Boolean) as string[];
  if (gaps.length > 0) {
    await showOwn(req, res, frame, fields, { problem: [MANAGE_WORDS.ownGaps(gaps)], status: 400 });
    return;
  }
  const name = (fields["name"] ?? "").trim();
  const key = (fields["key_column"] ?? "").trim();
  const reply = await ask(frame.conduit as Conduit, {
    method: "POST",
    path: v1("datasets", frame.datasetId as string, "reference-lists", listId, "import"),
    json: { location, name: name || null, key_column: key || null },
  });
  const words = reply?.status === 200 ? (reply.json as { words?: unknown } | undefined)?.words : undefined;
  if (typeof words === "string") {
    req.session.screeningChanged = { datasetId: frame.datasetId as string, words: MANAGE_WORDS.ownDone(words) };
    res.redirect(303, pageHref(frame.datasetId as string));
    return;
  }
  const status = refusal(reply);
  if (status !== null) {
    render(req, res, frame, bare(frame, "refused", [refusalWords(status, undefined, MANAGE_WORDS.ownWhat)]), status);
    return;
  }
  const said = reply?.json as { error?: unknown; detail?: unknown } | undefined;
  if (reply?.status === 409 && (said?.error === "composite_read_only" || said?.error === "drawn_not_loaded")) {
    render(req, res, frame, bare(frame, "stopped", [typeof said.detail === "string" ? said.detail : refusalWords(409, reply.json, MANAGE_WORDS.ownWhat)]), 409);
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    await showOwn(req, res, frame, fields, { problem: wordsOf(reply, MANAGE_WORDS.ownWhat), status: reply.status });
    return;
  }
  await showOwn(req, res, frame, fields, { problem: [refusalWords(502, undefined, MANAGE_WORDS.ownWhat)], status: 502 });
}

/** The page's management GETs; false when the address asks none of them. */
export async function manageGet(req: Request, res: Response, frame: Frame, query: Record<string, string | undefined>, back: (over: { problem?: string; status?: number }) => Promise<void>): Promise<boolean> {
  if (query["import"] === "1") await showImport(req, res, frame, query);
  else if (query["schedule"] !== undefined) await showSchedule(req, res, frame, plainListId(query["schedule"]), back);
  else if (query["own"] === "1") await showOwn(req, res, frame, query);
  else return false;
  return true;
}

/** The page's management posts; false for any other action. */
export async function managePost(req: Request, res: Response, frame: Frame, fields: Record<string, string>, back: (over: { problem?: string; status?: number }) => Promise<void>): Promise<boolean> {
  const action = fields["action"];
  if (action === "import") {
    await importPost(req, res, frame, fields);
    return true;
  }
  if (action === "own-import") {
    await ownPost(req, res, frame, fields);
    return true;
  }
  if (action === "refresh" || action === "schedule" || action === "schedule-off") {
    const listId = plainListId(fields["list"]);
    if (listId === null) {
      await back({ problem: SCREENING_WORDS.noSuchList, status: 404 });
      return true;
    }
    if (action === "refresh") await refreshPost(req, res, frame, listId, back);
    else await schedulePost(req, res, frame, listId, action === "schedule-off", fields, back);
    return true;
  }
  return false;
}
