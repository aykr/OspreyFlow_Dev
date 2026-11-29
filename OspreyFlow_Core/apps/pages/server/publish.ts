/**
 * Deploy (the Studio's Publish), as a page of the GOV.UK tree (slice IS5e1; `spec/09_INGEST_STUDIO.md` §6; ADR-140 decisions 2, 14 and
 * 16; ADR-152 decisions 6, 7 and 12; FUNCTIONS row `studio-publish`; scenario PB). The route, and what it draws:
 *
 *   GET  /studio/publish?case=<case>                    the dataset's pipelines, each a link
 *   GET  /studio/publish?case=<case>&pipeline=<id>      the pipeline: a draft's Deploy as vN and Deploy and run now, a deployed one's Run now
 *   POST /studio/publish                                 an action: `case`, `pipeline`, `action` (deploy, deploy-run or run)
 *
 * In the Studio's frame with Pipelines as the open place; it names no place of its own (the Pipelines place is IS4a's, F1). Every read
 * and write is made as the person (`conduit.ts`) and the Conduit authorises each (rules 3 and 4). An action is always posted, never
 * skipped on a guess of the person's rights. What is sent is the React screen's: a deploy carries the schedule the draft already holds
 * (read again for it) and sets none of its own; a run sends no other file (`source_location` null), so it runs on the file Test
 * checked. Deploy and run now runs only once the deploy is answered, and runs nothing when the deploy is refused. The run route answers
 * when the run has finished, and the page waits for it (IS5e1's question 1, (a)). An outcome is said once in a banner held in the
 * session for the page's next view, never in the address. A refusal by the right, the case or the recipe is one sentence with nothing of
 * the pipeline; any other is the screen's words or the Conduit's, never "try again"; a failing Conduit says nothing was changed.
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

type Action = "deploy" | "deploy-run" | "run";

interface PageView {
  kind: "none" | "pipelines" | "refused" | "unreadable" | "pipeline";
  problem: string | null;
  banner: string[] | null;
  pipelines: { text: string; href: string }[];
  pipelineId: string | null;
  draft: Draft | null;
  status: string;
  why: { deploy: string | null; deployRun: string | null; run: string | null };
  back: string;
  /** The form's address, said by the module so the words and template need not. */
  action: string;
}

const listHref = (caseId: string): string => `${PATH}?case=${encodeURIComponent(caseId)}`;
const pipelineHref = (caseId: string, pipeline: string): string => `${PATH}?${new URLSearchParams({ case: caseId, pipeline }).toString()}`;
const plainId = (value: string | undefined): string | null =>
  value !== undefined && value !== "" && value.length <= MAX_ID_CHARS && /^[A-Za-z0-9._:-]+$/.test(value) ? value : null;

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
    why: { deploy: null, deployRun: null, run: null },
    back: listHref(frame.caseId ?? ""),
    action: PATH,
  };
}

function render(req: Request, res: Response, frame: Frame, view: PageView, status = 200): void {
  res.status(status).render("studio/publish", context(req, frame, { title: DEPLOY_WORDS.title, dv: view, dw: DEPLOY_WORDS }));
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

/** Reads the draft once (or uses the read given) and draws it, with a problem above it or a banner just said. */
async function showPipeline(
  req: Request,
  res: Response,
  frame: Frame,
  pipeline: string | null,
  over: { problem?: string | null; banner?: string[] | null; status?: number; read?: Reply | undefined } = {},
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
      draft: d,
      status: statusLabel(d.status),
      why: { deploy: whyNot(frame.rights, DEPLOY_NEEDS), deployRun: whyNot(frame.rights, BOTH_NEEDS), run: whyNot(frame.rights, RUN_NEEDS) },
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

const asAction = (value: string | undefined): Action | null => (value === "deploy" || value === "deploy-run" || value === "run" ? value : null);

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

  // A deploy carries the schedule the draft holds, so the draft is read for it, as the person.
  const read = await ask(frame.conduit, { path: base });
  const d = read?.status === 200 ? readDraft(read.json) : undefined;
  if (d === undefined) {
    await showPipeline(req, res, frame, pipeline, { read });
    return;
  }
  const deployed = await ask(frame.conduit, { method: "POST", path: `${base}/publish`, json: deployBody(d) });
  if (deployed?.status !== 200) {
    const said = refusedWrite(deployed, DEPLOY_WORDS.deployWhat, DEPLOY_WORDS.deployFailed);
    if (said.gate) {
      render(req, res, frame, bare(frame, "refused", said.words), said.status);
      return;
    }
    await showPipeline(req, res, frame, pipeline, {
      problem: action === "deploy-run" ? DEPLOY_WORDS.deployStopped(said.words) : said.words,
      status: said.status,
      read,
    });
    return;
  }
  const version = readDraft(deployed.json)?.version ?? d.version;
  if (action === "deploy") {
    done([DEPLOY_WORDS.deployed(version)]);
    return;
  }
  // Deploy and run now: the run, only now that the deploy is answered.
  const ran = await run();
  if (ran?.status === 200) {
    done([DEPLOY_WORDS.deployedThenRun(version), ...(outcomeOf(ran.json) ?? [DEPLOY_WORDS.unreadableReport])]);
    return;
  }
  const said = refusedWrite(ran, DEPLOY_WORDS.runWhat, DEPLOY_WORDS.runFailed, true);
  // The deploy stands: its banner says so, and the run's refusal (or that it could not be confirmed) is the problem beside it.
  await showPipeline(req, res, frame, pipeline, { problem: said.words, banner: [DEPLOY_WORDS.deployed(version)], status: said.status });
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
