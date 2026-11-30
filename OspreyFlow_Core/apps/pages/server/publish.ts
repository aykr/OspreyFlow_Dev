/**
 * Deploy (the Studio's Publish), as a page of the GOV.UK tree (slice IS5e1; `spec/09_INGEST_STUDIO.md` §6; ADR-140 decisions 2, 14 and
 * 16; ADR-152 decisions 6, 7 and 12; FUNCTIONS row `studio-publish`; scenario PB). The route, and what it draws:
 *
 *   GET  /studio/publish?case=<case>                    the dataset's pipelines, each a link
 *   GET  /studio/publish?case=<case>&pipeline=<id>      the pipeline: a draft's Deploy as vN and Deploy and run now, a deployed one's Run now
 *   POST /studio/publish                                 an action: `case`, `pipeline`, `action` (deploy, deploy-run or run)
 *   POST /studio/publish  (action schedule-continue, schedule-preview, schedule, pause or resume)   a deployed pipeline's schedule
 *   POST /studio/publish  (action reopen)                a deployed pipeline reopened for editing as a new draft version
 *
 * In the Studio's frame with Pipelines as the open place; it names no place of its own (the Pipelines place is IS4a's, F1). Every read
 * and write is made as the person (`conduit.ts`) and the Conduit authorises each (rules 3 and 4). An action is always posted, never
 * skipped on a guess of the person's rights. What is sent is the React screen's: a deploy carries the schedule the draft already holds
 * (read again for it) and sets none of its own; a run sends no other file (`source_location` null), so it runs on the file Test
 * checked. Deploy and run now runs only once the deploy is answered, and runs nothing when the deploy is refused. The run route answers
 * when the run has finished, and the page waits for it (IS5e1's question 1, (a)). An outcome is said once in a banner held in the
 * session for the page's next view, never in the address. A refusal by the right, the case or the recipe is one sentence with nothing of
 * the pipeline; any other is the screen's words or the Conduit's, never "try again"; a failing Conduit says nothing was changed.
 *
 * A deployed pipeline (or one that needs attention) has its schedule on the same page (slice IS5e2): React's schedule editor as a form.
 * Continue redraws it for the chosen radio and asks nothing (scripts off); Preview asks `POST /v1/ingest/schedule-preview` and saves
 * nothing; Update schedule sends exactly `ScheduleUpdateInput`, the cron made by the page's copy of React's `cronOf`, then asks the
 * preview for the banner's words; Pause and Resume are POSTs with no body. A pipeline owned externally draws no form.
 *
 * *Reopen for editing* (slice IS5e3) is offered on a deployed pipeline or one that needs attention: a POST of `…/versions` with no
 * body, then the page of the new draft, with a banner that says what the store did (the deployed version superseded, its schedule
 * not carried over). At Viewer level in the case it is a disabled button with the reason; the Conduit decides all the same.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import { mapRows } from "./views/datasetMapWords.js";
import { DEPLOY_WORDS, deployBody, isAboveClearance, outcomeOf, readDraft, refusalOf, statusLabel } from "./views/publishWords.js";
import type { Draft } from "./views/publishWords.js";
import {
  DEFAULT_ZONE,
  SCHEDULE_DAYS,
  SCHEDULE_KINDS,
  SCHEDULE_WORDS,
  SCHEDULE_ZONES,
  asKind,
  changed,
  choiceOf,
  choiceOfForm,
  cronOf,
  formOf,
  kindLabel,
  readPreview,
  runAt,
  scheduleBody,
  scheduleRefusalOf,
  ownedExternallyRefusal,
} from "./views/scheduleWords.js";
import type { ScheduleForm, ScheduleKind } from "./views/scheduleWords.js";
import { refusalWords, whyNot } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** An action just carried out: the page says so once, at its next view of that pipeline (slice IS5e1). */
    deploySaid?: { caseId: string; pipeline: string; lines: string[] };
  }
}

const PATH = "/studio/publish";
const MAX_ID_CHARS = 200;
const DEPLOY_NEEDS = ["publish_pipelines"] as const;
const RUN_NEEDS = ["run_pipelines"] as const;
const BOTH_NEEDS = ["publish_pipelines", "run_pipelines"] as const;
/** The schedule's routes need the right to schedule; Update, Pause and Resume also the Source approver's (React's `SCHEDULE_RIGHTS`). */
const SCHEDULE_NEEDS = ["schedule_pipelines"] as const;
const SCHEDULE_UPDATE_NEEDS = ["schedule_pipelines", "publish_pipelines"] as const;
const REOPEN_NEEDS = ["edit_pipelines"] as const;

type ScheduleAction = "schedule-continue" | "schedule-preview" | "schedule" | "pause" | "resume";
type Action = "deploy" | "deploy-run" | "run" | "reopen" | ScheduleAction;

/** The schedule form as the template draws it (slice IS5e2). */
interface ScheduleView {
  owned: boolean;
  form: ScheduleForm;
  kinds: typeof SCHEDULE_KINDS;
  days: { value: string; label: string }[];
  zones: string[];
  preview: { words: string; runs: string[] } | null;
  why: { schedule: string | null; update: string | null };
  watchHint: string;
  watchDisabled: boolean;
  paused: string | null;
  owner: string | null;
  /** Pause or Resume, when a schedule or a watch is set; null when there is nothing to pause. */
  pause: "pause" | "resume" | null;
}

type Preview = { words: string; next_runs: string[] };

interface PageView {
  kind: "none" | "pipelines" | "refused" | "unreadable" | "pipeline";
  problem: string | null;
  banner: string[] | null;
  pipelines: { text: string; href: string }[];
  pipelineId: string | null;
  draft: Draft | null;
  status: string;
  why: { deploy: string | null; deployRun: string | null; run: string | null; reopen: string | null };
  schedule: ScheduleView | null;
  back: string;
  /** The draft's Test (slice IS5g1). */
  test: string;
  /** The form's address, said by the module so the words and template need not. */
  action: string;
}

const listHref = (caseId: string): string => `${PATH}?case=${encodeURIComponent(caseId)}`;
const pipelineHref = (caseId: string, pipeline: string): string => `${PATH}?${new URLSearchParams({ case: caseId, pipeline }).toString()}`;
const plainId = (value: string | undefined): string | null =>
  value !== undefined && value !== "" && value.length <= MAX_ID_CHARS && /^[A-Za-z0-9._:-]+$/.test(value) && !/^\.+$/.test(value) ? value : null;

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** The status of a refusal by the right, the case or the recipe; null for any other answer (a source above clearance is said, not refused). */
const refusedStatus = (reply: Reply | undefined): number | null =>
  reply?.status === 401 || reply?.status === 404 || (reply?.status === 403 && !isAboveClearance(reply.json)) ? reply.status : null;

function bare(frame: Frame, kind: PageView["kind"], problem: string | null = null): PageView {
  return {
    kind,
    problem,
    banner: null,
    pipelines: [],
    pipelineId: null,
    draft: null,
    status: "",
    why: { deploy: null, deployRun: null, run: null, reopen: null },
    schedule: null,
    back: listHref(frame.caseId ?? ""),
    test: "",
    action: PATH,
  };
}

function render(req: Request, res: Response, frame: Frame, view: PageView, status = 200): void {
  res.status(status).render("studio/publish", context(req, frame, { title: DEPLOY_WORDS.title, dv: view, dw: DEPLOY_WORDS, sw: SCHEDULE_WORDS }));
}

/** The dataset's pipelines, from the registry the frame read: the dataset map's filter (DM7), as CK1's chooser. */
function showPipelines(req: Request, res: Response, frame: Frame): void {
  if (frame.caseId === null) {
    render(req, res, frame, bare(frame, "none"));
    return;
  }
  if (frame.datasetId === null) {
    render(req, res, frame, bare(frame, "none", DEPLOY_WORDS.noDataset));
    return;
  }
  const registry = frame.registry;
  if (registry === null || registry.list === undefined) {
    const refused = registry !== null && registry.status >= 400 && registry.status < 500;
    render(
      req,
      res,
      frame,
      bare(frame, refused ? "refused" : "unreadable", refused ? refusalWords(registry.status, undefined, DEPLOY_WORDS.readWhat) : DEPLOY_WORDS.pipelinesUnreadable),
      refused ? registry.status : 502,
    );
    return;
  }
  const caseId = frame.caseId;
  render(req, res, frame, {
    ...bare(frame, "pipelines"),
    pipelines: mapRows(registry.list, frame.datasetId).map((row) => ({ text: `${row.name} — ${row.status} (${row.version})`, href: pipelineHref(caseId, row.id) })),
  });
}

/** The schedule form for a deployed pipeline: the draft's own schedule, or the form as posted, with a preview just asked. */
function scheduleView(frame: Frame, d: Draft, form: ScheduleForm | undefined, preview: Preview | undefined, refusedAsOwned = false): ScheduleView | null {
  if (d.status !== "published" && d.status !== "flagged") return null;
  const drawn = form ?? formOf(choiceOf(d.schedule_cron), d.schedule_timezone ?? DEFAULT_ZONE, d.schedule_watch ?? "");
  return {
    owned: refusedAsOwned || d.owned_externally_by !== null,
    form: drawn,
    kinds: SCHEDULE_KINDS,
    days: SCHEDULE_DAYS.map((label, i) => ({ value: String(i), label })),
    zones: SCHEDULE_ZONES.includes(drawn.zone) ? SCHEDULE_ZONES : [drawn.zone, ...SCHEDULE_ZONES],
    preview: preview === undefined ? null : { words: preview.words, runs: preview.next_runs.map((at) => runAt(at, drawn.zone)) },
    why: { schedule: whyNot(frame.rights, SCHEDULE_NEEDS), update: whyNot(frame.rights, SCHEDULE_UPDATE_NEEDS) },
    watchHint: d.dataset_id === null ? SCHEDULE_WORDS.noFolder : SCHEDULE_WORDS.watchHint(d.dataset_id),
    watchDisabled: d.dataset_id === null,
    paused: d.schedule_paused ? SCHEDULE_WORDS.paused(d.schedule_paused_reason) : null,
    owner: d.schedule_owner === null ? null : SCHEDULE_WORDS.owner(d.schedule_owner),
    pause: d.schedule_cron || d.schedule_watch ? (d.schedule_paused ? "resume" : "pause") : null,
  };
}

/** Reads the draft once (or uses the read given) and draws it, with a problem above it or a banner just said. */
async function showPipeline(
  req: Request,
  res: Response,
  frame: Frame,
  pipeline: string | null,
  over: {
    problem?: string | null;
    banner?: string[] | null;
    status?: number;
    read?: Reply | undefined;
    form?: ScheduleForm;
    preview?: Preview;
    /** The schedule route refused the pipeline as owned externally: the draft read never says so, so the refusal does. */
    owned?: boolean;
  } = {},
): Promise<void> {
  if (frame.caseId === null || frame.conduit === undefined) {
    render(req, res, frame, bare(frame, "none"));
    return;
  }
  if (pipeline === null) {
    render(req, res, frame, bare(frame, "refused", refusalWords(404, undefined, DEPLOY_WORDS.readWhat)), 404);
    return;
  }
  const reply = over.read ?? (await ask(frame.conduit, { path: v1("investigations", frame.caseId, "ingest", "recipes", pipeline) }));
  const refused = refusedStatus(reply);
  if (refused !== null) {
    render(req, res, frame, bare(frame, "refused", refusalWords(refused, undefined, DEPLOY_WORDS.readWhat)), refused);
    return;
  }
  const d = reply?.status === 200 ? readDraft(reply.json) : undefined;
  if (d === undefined) {
    render(req, res, frame, bare(frame, "unreadable", DEPLOY_WORDS.unreadableDraft), 502);
    return;
  }
  const held = req.session.deploySaid;
  if (held !== undefined) delete req.session.deploySaid;
  const banner = over.banner ?? (held !== undefined && held.caseId === frame.caseId && held.pipeline === pipeline ? held.lines : null);
  render(
    req,
    res,
    frame,
    {
      ...bare(frame, "pipeline", over.problem ?? null),
      banner,
      pipelineId: pipeline,
      test: `/studio/verify?${new URLSearchParams({ case: frame.caseId, pipeline }).toString()}`,
      draft: d,
      status: statusLabel(d.status),
      why: {
        deploy: whyNot(frame.rights, DEPLOY_NEEDS),
        deployRun: whyNot(frame.rights, BOTH_NEEDS),
        run: whyNot(frame.rights, RUN_NEEDS),
        // Reopening writes, at the editor's level in the case: a viewer is told so (words only; the Conduit decides).
        reopen: whyNot(frame.rights, REOPEN_NEEDS) ?? (frame.servingCase?.level === "viewer" ? DEPLOY_WORDS.reopenAsViewer : null),
      },
      schedule: scheduleView(frame, d, over.form, over.preview, over.owned === true),
    },
    over.status ?? 200,
  );
}

async function deployGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, {
    path: PATH,
    place: "pipelines",
    caseId: one(req.query["case"]),
    ...(one(req.query["dataset"]) === undefined ? {} : { wantsDataset: one(req.query["dataset"]) as string }),
  });
  if (frame === "sent") return;
  const asked = req.query["pipeline"];
  if (asked === undefined) {
    showPipelines(req, res, frame);
    return;
  }
  await showPipeline(req, res, frame, plainId(one(asked)));
}

function fieldsOf(req: Request): Record<string, string> {
  const fields: Record<string, string> = {};
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null) {
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

const SCHEDULE_ACTIONS: readonly string[] = ["schedule-continue", "schedule-preview", "schedule", "pause", "resume"];
const isScheduleAction = (action: Action): action is ScheduleAction => SCHEDULE_ACTIONS.includes(action);
const asAction = (value: string | undefined): Action | null =>
  value === "deploy" || value === "deploy-run" || value === "run" || value === "reopen" || (value !== undefined && SCHEDULE_ACTIONS.includes(value))
    ? (value as Action)
    : null;

/**
 * The schedule form as posted, and whether its radio changed since it was drawn. A changed radio is redrawn as React's `changed`
 * makes it, from the fields drawn before (the hidden `drawn` says which), so its fields are there to fill.
 */
function postedForm(fields: Record<string, string>): { form: ScheduleForm; moved: boolean } {
  const kind = asKind(fields["kind"]) ?? "none";
  const drawn = asKind(fields["drawn"]) ?? kind;
  const zone = fields["zone"] !== undefined && fields["zone"] !== "" ? fields["zone"] : DEFAULT_ZONE;
  const watch = fields["watch"] ?? "";
  const as = (k: ScheduleKind): ScheduleForm => ({
    kind: k,
    minute: fields["minute"] ?? "",
    time: fields["time"] ?? "",
    day: fields["day"] ?? "",
    cron: fields["cron"] ?? "",
    zone,
    watch,
  });
  if (kind === drawn) return { form: as(kind), moved: false };
  return { form: formOf(changed(kind, choiceOfForm(as(drawn))), zone, watch), moved: true };
}

/**
 * What a refused write says: one sentence for the right, the case or the recipe; else the screen's or the Conduit's words. A run the
 * Conduit did not answer (unreached, timed out, or failing) is not said to have changed nothing: it may still be running, so it is
 * said as one that could not be confirmed, and the Runs place shows its outcome (IS5e1's question 1, (a)).
 */
function refusedWrite(reply: Reply | undefined, what: string, failed: string, isRun = false): { gate: boolean; words: string; status: number } {
  const gate = refusedStatus(reply);
  if (gate !== null) return { gate: true, words: refusalWords(gate, undefined, what), status: gate };
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    return { gate: false, words: refusalOf(reply.json) ?? refusalWords(reply.status, reply.json, failed), status: reply.status };
  }
  return { gate: false, words: isRun ? DEPLOY_WORDS.runUnconfirmed : refusalWords(502, undefined, failed), status: 502 };
}

/**
 * Deploy, and Deploy and run now, the actions themselves (slice IS4e exports them, so that the pipeline editor's buttons and this
 * page's are one call): the draft read as the person for the schedule it carries, `POST …/publish`, then, for Deploy and run now
 * only once the deploy is answered, `POST …/run`. A run is never sent after a refused deploy.
 */
export type Deployed =
  | { kind: "done"; lines: string[] }
  | { kind: "gate"; words: string; status: number }
  | { kind: "unread"; read: Reply | undefined }
  | { kind: "refused"; words: string; status: number; banner?: string[] };
export async function deployPipeline(conduit: Conduit, caseId: string, pipeline: string, andRun: boolean): Promise<Deployed> {
  const base = v1("investigations", caseId, "ingest", "recipes", pipeline);
  const read = await ask(conduit, { path: base });
  const d = read?.status === 200 ? readDraft(read.json) : undefined;
  if (d === undefined) return { kind: "unread", read };
  const deployed = await ask(conduit, { method: "POST", path: `${base}/publish`, json: deployBody(d) });
  if (deployed?.status !== 200) {
    const said = refusedWrite(deployed, DEPLOY_WORDS.deployWhat, DEPLOY_WORDS.deployFailed);
    if (said.gate) return { kind: "gate", words: said.words, status: said.status };
    return { kind: "refused", words: andRun ? DEPLOY_WORDS.deployStopped(said.words) : said.words, status: said.status };
  }
  const version = readDraft(deployed.json)?.version ?? d.version;
  if (!andRun) return { kind: "done", lines: [DEPLOY_WORDS.deployed(version)] };
  // Deploy and run now: the run, only now that the deploy is answered.
  const ran = await ask(conduit, { method: "POST", path: `${base}/run`, json: { source_location: null } });
  if (ran?.status === 200) return { kind: "done", lines: [DEPLOY_WORDS.deployedThenRun(version), ...(outcomeOf(ran.json) ?? [DEPLOY_WORDS.unreadableReport])] };
  const said = refusedWrite(ran, DEPLOY_WORDS.runWhat, DEPLOY_WORDS.runFailed, true);
  // The deploy stands: its banner says so, and the run's refusal (or that it could not be confirmed) is the problem beside it.
  return { kind: "refused", words: said.words, status: said.status, banner: [DEPLOY_WORDS.deployed(version)] };
}

async function deployPost(req: Request, res: Response): Promise<void> {
  const fields = fieldsOf(req);
  const frame = await loadFrame(req, res, { path: PATH, place: "pipelines", caseId: fields["case"] });
  if (frame === "sent") return;
  const pipeline = plainId(fields["pipeline"]);
  const action = asAction(fields["action"]);
  if (frame.caseId === null || frame.conduit === undefined || pipeline === null) {
    await showPipeline(req, res, frame, pipeline);
    return;
  }
  if (action === null) {
    await showPipeline(req, res, frame, pipeline, { problem: DEPLOY_WORDS.notUnderstood, status: 400 });
    return;
  }
  const caseId = frame.caseId;
  const base = v1("investigations", caseId, "ingest", "recipes", pipeline);
  const done = (lines: string[]): void => {
    req.session.deploySaid = { caseId, pipeline, lines };
    res.redirect(303, pipelineHref(caseId, pipeline));
  };
  const run = (): Promise<Reply | undefined> => ask(frame.conduit as Conduit, { method: "POST", path: `${base}/run`, json: { source_location: null } });

  if (isScheduleAction(action)) {
    await schedulePost(req, res, frame, frame.conduit, base, pipeline, action, fields, done);
    return;
  }

  if (action === "reopen") {
    // No body: the route takes none. A 201 is the new draft, one version ahead.
    const reply = await ask(frame.conduit, { method: "POST", path: `${base}/versions` });
    const reopened = reply?.status === 201 ? readDraft(reply.json) : undefined;
    if (reopened !== undefined) {
      done(DEPLOY_WORDS.reopened(reopened.version));
      return;
    }
    const said = refusedWrite(reply?.status === 201 ? undefined : reply, DEPLOY_WORDS.reopenWhat, DEPLOY_WORDS.reopenFailed);
    if (said.gate) {
      render(req, res, frame, bare(frame, "refused", said.words), said.status);
      return;
    }
    await showPipeline(req, res, frame, pipeline, { problem: said.words, status: said.status });
    return;
  }

  if (action === "run") {
    const reply = await run();
    if (reply?.status === 200) {
      done(outcomeOf(reply.json) ?? [DEPLOY_WORDS.unreadableReport]);
      return;
    }
    const said = refusedWrite(reply, DEPLOY_WORDS.runWhat, DEPLOY_WORDS.runFailed, true);
    if (said.gate) {
      render(req, res, frame, bare(frame, "refused", said.words), said.status);
      return;
    }
    await showPipeline(req, res, frame, pipeline, { problem: said.words, status: said.status });
    return;
  }

  // A deploy carries the schedule the draft holds, so the draft is read for it, as the person (the action is `deployPipeline`).
  const outcome = await deployPipeline(frame.conduit, caseId, pipeline, action === "deploy-run");
  if (outcome.kind === "done") {
    done(outcome.lines);
    return;
  }
  if (outcome.kind === "unread") {
    await showPipeline(req, res, frame, pipeline, { read: outcome.read });
    return;
  }
  if (outcome.kind === "gate") {
    render(req, res, frame, bare(frame, "refused", outcome.words), outcome.status);
    return;
  }
  await showPipeline(req, res, frame, pipeline, { problem: outcome.words, status: outcome.status, ...(outcome.banner ? { banner: outcome.banner } : {}) });
}

/** A refused schedule write or preview: one sentence for the right, the case or the recipe; else the screen's or the Conduit's words. */
function refusedSchedule(reply: Reply | undefined, failed: string): { gate: boolean; words: string; status: number } {
  if (reply !== undefined && reply.status >= 400 && reply.status < 500 && refusedStatus(reply) === null) {
    const words = scheduleRefusalOf(reply.json) ?? refusalOf(reply.json) ?? refusalWords(reply.status, reply.json, failed);
    return { gate: false, words, status: reply.status };
  }
  return refusedWrite(reply, SCHEDULE_WORDS.scheduleWhat, failed);
}

/** A deployed pipeline's schedule: Continue, Preview, Update, Pause and Resume (slice IS5e2). Each is posted whatever the page guesses. */
async function schedulePost(
  req: Request,
  res: Response,
  frame: Frame,
  conduit: Conduit,
  base: string,
  pipeline: string,
  action: ScheduleAction,
  fields: Record<string, string>,
  done: (lines: string[]) => void,
): Promise<void> {
  const refuse = async (reply: Reply | undefined, failed: string, form?: ScheduleForm, read?: Reply): Promise<void> => {
    const said = refusedSchedule(reply, failed);
    if (said.gate) {
      render(req, res, frame, bare(frame, "refused", said.words), said.status);
      return;
    }
    await showPipeline(req, res, frame, pipeline, {
      problem: said.words,
      status: said.status,
      ...(form ? { form } : {}),
      ...(read ? { read } : {}),
      ...(ownedExternallyRefusal(reply) ? { owned: true } : {}),
    });
  };

  if (action === "pause" || action === "resume") {
    // No body: the routes take none.
    const reply = await ask(conduit, { method: "POST", path: `${base}/schedule/${action}` });
    if (reply?.status === 200) {
      done([action === "pause" ? SCHEDULE_WORDS.pausedSaid : SCHEDULE_WORDS.resumedSaid]);
      return;
    }
    await refuse(reply, SCHEDULE_WORDS.scheduleFailed);
    return;
  }

  const { form, moved } = postedForm(fields);
  if (action === "schedule-continue") {
    await showPipeline(req, res, frame, pipeline, { form });
    return;
  }
  // A radio changed without Continue: its fields were never drawn, so they are drawn now, and nothing is asked.
  if (moved && form.kind !== "none") {
    await showPipeline(req, res, frame, pipeline, { form, problem: SCHEDULE_WORDS.details(kindLabel(form.kind)), status: 400 });
    return;
  }
  const cron = cronOf(choiceOfForm(form));
  if (form.kind !== "none" && cron === null) {
    await showPipeline(req, res, frame, pipeline, { form, problem: SCHEDULE_WORDS.noTime, status: 400 });
    return;
  }
  const previewOf = (expression: string, zone: string): Promise<Reply | undefined> =>
    ask(conduit, { method: "POST", path: v1("ingest", "schedule-preview"), json: { cron: expression, timezone: zone } });

  if (action === "schedule-preview") {
    // The pipeline is read first, as the person: nothing is previewed for one they may not read.
    const read = await ask(conduit, { path: base });
    if (read?.status !== 200 || cron === null) {
      await showPipeline(req, res, frame, pipeline, { form, read });
      return;
    }
    const answered = await previewOf(cron, form.zone);
    const preview = answered?.status === 200 ? readPreview(answered.json) : undefined;
    if (preview !== undefined) {
      await showPipeline(req, res, frame, pipeline, { form, read, preview });
      return;
    }
    await refuse(answered?.status === 200 ? undefined : answered, SCHEDULE_WORDS.previewFailed, form, read);
    return;
  }

  const body = scheduleBody(form);
  const saved = await ask(conduit, { method: "PATCH", path: `${base}/schedule`, json: body });
  if (saved?.status !== 200) {
    await refuse(saved, SCHEDULE_WORDS.scheduleFailed, form);
    return;
  }
  const lines: string[] = [SCHEDULE_WORDS.updated];
  if (body.schedule_cron !== null) {
    // The banner says the schedule in the preview's words, the executor's own; when they cannot be read, only that it was updated.
    const words = await previewOf(body.schedule_cron, body.schedule_timezone ?? DEFAULT_ZONE);
    const preview = words?.status === 200 ? readPreview(words.json) : undefined;
    if (preview !== undefined) lines.push(SCHEDULE_WORDS.runs(preview.words));
  }
  const d = readDraft(saved.json);
  if (body.schedule_watch !== null) lines.push(SCHEDULE_WORDS.watching(body.schedule_watch, d?.dataset_id ?? ""));
  if (body.schedule_cron === null && body.schedule_watch === null) lines.push(SCHEDULE_WORDS.notScheduled);
  done(lines);
}

export const publishPage: PageModule = {
  id: "studio-publish",
  path: "/studio/publish",
  methods: ["GET", "POST"],
  // The GOV.UK tree's alone (slice IS5e1; the Default twin is owed for 0.7.5). Opened with Pipelines as the open place, it names no place
  // of its own: the Pipelines place is IS4a's page.
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await deployPost(req, res);
    else await deployGet(req, res);
  },
};
