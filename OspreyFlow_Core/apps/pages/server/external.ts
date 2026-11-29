/**
 * External orchestration and the dataset's quota, as a page of the GOV.UK tree (slice IS5d5; ADR-141 decisions 6, 9 and 11, Amendment 1;
 * ADR-152 decisions 6, 7 and 12; FUNCTIONS row `studio-runs-external-orchestration`; scenario XO). The route, and what it draws:
 *
 *   GET  /studio/runs/external?case=<case>[&pipeline=<id>]   the deployed pipelines; for one, its quota and whether it is owned externally
 *   POST /studio/runs/external                               `action` mark (with `client`) or clear, for `pipeline`
 *
 * In the Studio's frame with Runs as the open place; it names no place (the Runs place links here for each deployed pipeline). A pipeline
 * is drawn only when it is one of the dataset's deployed pipelines in the frame's registry, so another unit's and none are one sentence,
 * alike, with nothing read of either. Every read and write is made as the person and the Conduit authorises each (rules 3 and 4): the
 * quota's day count is drawn only when the route gave it (rule 7), and a write is posted whatever the page guesses.
 *
 * **No job file.** The owner's O1 of 29 November 2026 is (a): this page builds owned externally and the quota and offers no job file,
 * because ADR-141 Amendment 2 point 3 replaces React's per-pipeline Airflow job with one neutral file for the whole dataset, whose run
 * route (the whole-dataset load, X3) is not built. The row's route is therefore not written here: that is the owner's, with the parity
 * line drafted for them.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import { mapRows } from "./views/datasetMapWords.js";
import { CLIENT_ID, EXTERNAL_WORDS, quotaInWords, readQuotaUse } from "./views/externalWords.js";
import { isDeployed, refusalWords, whyNot } from "./views/studioWords.js";
import type { Pipeline } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** A write just made: the page says so once, at its next view of that pipeline (slice IS5d5). */
    externalSaid?: { caseId: string; pipeline: string; lines: string[] };
  }
}

const PATH = "/studio/runs/external";
const MAX_ID_CHARS = 200;

interface View {
  kind: "none" | "refused" | "list" | "pipeline";
  problem: string | null;
  banner: string[] | null;
  links: { text: string; href: string }[];
  pipelineId: string | null;
  label: string;
  quota: string | null;
  noRight: boolean;
  owned: string | null;
  ownedProblem: string | null;
  why: string | null;
  client: string;
  back: string;
  action: string;
}

const pageHref = (caseId: string, pipeline?: string): string =>
  `${PATH}?${new URLSearchParams(pipeline === undefined ? { case: caseId } : { case: caseId, pipeline }).toString()}`;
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

function bare(frame: Frame, kind: View["kind"], problem: string | null = null): View {
  return {
    kind,
    problem,
    banner: null,
    links: [],
    pipelineId: null,
    label: "",
    quota: null,
    noRight: false,
    owned: null,
    ownedProblem: null,
    why: null,
    client: "",
    back: `/studio/runs?${new URLSearchParams({ case: frame.caseId ?? "" }).toString()}`,
    action: PATH,
  };
}

function render(req: Request, res: Response, frame: Frame, view: View, status = 200): void {
  res.status(status).render("studio/external", context(req, frame, { title: EXTERNAL_WORDS.title, xv: view, xw: EXTERNAL_WORDS }));
}

/** The dataset's deployed pipelines, from the registry the frame read (DM7's filter), with each one's registry entry. */
function deployedOf(frame: Frame): { id: string; name: string; entry: Pipeline }[] | null {
  if (frame.datasetId === null || frame.registry === null || frame.registry.list === undefined) return null;
  const byId = new Map(frame.registry.list.filter(isDeployed).map((p) => [String(p.recipe_id ?? ""), p]));
  return mapRows(frame.registry.list, frame.datasetId)
    .filter((row) => row.deployed && byId.has(row.id))
    .map((row) => ({ id: row.id, name: row.name, entry: byId.get(row.id) as Pipeline }));
}

async function show(req: Request, res: Response, frame: Frame, asked: string | null, over: { problem?: string; status?: number; client?: string } = {}): Promise<void> {
  if (frame.caseId === null || frame.conduit === undefined) {
    render(req, res, frame, bare(frame, "none"));
    return;
  }
  if (frame.datasetId === null) {
    render(req, res, frame, bare(frame, "none", EXTERNAL_WORDS.noDataset));
    return;
  }
  const deployed = deployedOf(frame);
  if (deployed === null) {
    const status = frame.registry?.status ?? 502;
    render(req, res, frame, bare(frame, "refused", refusalWords(status >= 400 && status < 500 ? status : 502, undefined, EXTERNAL_WORDS.readWhat)), status >= 400 && status < 500 ? status : 502);
    return;
  }
  const caseId = frame.caseId;
  if (asked === null) {
    render(req, res, frame, {
      ...bare(frame, deployed.length === 0 ? "none" : "list", deployed.length === 0 ? EXTERNAL_WORDS.noneDeployed : null),
      links: deployed.map((p) => ({ text: p.name, href: pageHref(caseId, p.id) })),
    });
    return;
  }
  const pipeline = deployed.find((p) => p.id === asked);
  if (pipeline === undefined) {
    // Another unit's pipeline, another dataset's, a draft or none: one sentence, alike, and nothing read.
    render(req, res, frame, bare(frame, "refused", refusalWords(404, undefined, EXTERNAL_WORDS.readWhat)), 404);
    return;
  }
  const base = v1("investigations", caseId, "ingest", "recipes", pipeline.id);
  const [quotaReply, ownedReply] = await Promise.all([
    ask(frame.conduit, { path: `${base}/quota` }),
    // Only a reader whose rights may hold the right to schedule is asked; the Conduit decides all the same.
    frame.rights !== null && !frame.rights.has("schedule_pipelines") ? Promise.resolve(undefined) : ask(frame.conduit, { path: `${base}/owned-externally` }),
  ]);
  const use = quotaReply?.status === 200 ? readQuotaUse(quotaReply.json) : undefined;
  const withheld = quotaReply?.status === 422 ? (quotaReply.json as { problems?: unknown } | undefined)?.problems : undefined;
  const quota = use !== undefined ? quotaInWords(use) : Array.isArray(withheld) && typeof withheld[0] === "string" ? withheld[0] : null;
  const noRight = (frame.rights !== null && !frame.rights.has("schedule_pipelines")) || ownedReply?.status === 401 || ownedReply?.status === 403;
  const ownedBody = ownedReply?.status === 200 ? (ownedReply.json as { client_id?: unknown } | null) : undefined;
  const owned = ownedBody !== undefined && ownedBody !== null && typeof ownedBody.client_id === "string" ? ownedBody.client_id : null;
  const raw = pipeline.entry as Record<string, unknown>;
  const scheduled = Boolean(raw["schedule_cron"] || raw["schedule_watch"]);
  const held = req.session.externalSaid;
  if (held !== undefined) delete req.session.externalSaid;
  render(
    req,
    res,
    frame,
    {
      ...bare(frame, "pipeline", over.problem ?? null),
      banner: held !== undefined && held.caseId === caseId && held.pipeline === pipeline.id ? held.lines : null,
      pipelineId: pipeline.id,
      label: pipeline.name,
      quota,
      noRight,
      owned,
      ownedProblem: !noRight && ownedReply?.status !== 200 ? EXTERNAL_WORDS.ownedUnreadable : null,
      why:
        whyNot(frame.rights, ["schedule_pipelines", "publish_pipelines"]) ??
        (scheduled ? EXTERNAL_WORDS.hasSchedule : raw["status"] !== "published" ? EXTERNAL_WORDS.notDeployed : null),
      client: over.client ?? "",
    },
    over.status ?? 200,
  );
}

async function externalGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, {
    path: PATH,
    place: "runs",
    caseId: one(req.query["case"]),
    ...(one(req.query["dataset"]) === undefined ? {} : { wantsDataset: one(req.query["dataset"]) as string }),
  });
  if (frame === "sent") return;
  const asked = req.query["pipeline"];
  await show(req, res, frame, asked === undefined ? null : (plainId(one(asked)) ?? "\u0000"));
}

async function externalPost(req: Request, res: Response): Promise<void> {
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries((req.body ?? {}) as Record<string, unknown>)) if (typeof value === "string") fields[key] = value;
  const frame = await loadFrame(req, res, { path: PATH, place: "runs", caseId: fields["case"] });
  if (frame === "sent") return;
  const pipeline = plainId(fields["pipeline"]);
  const action = fields["action"];
  if (frame.caseId === null || frame.conduit === undefined || pipeline === null || (action !== "mark" && action !== "clear")) {
    await show(req, res, frame, pipeline ?? "\u0000");
    return;
  }
  const caseId = frame.caseId;
  const client = (fields["client"] ?? "").trim();
  if (action === "mark" && !CLIENT_ID.test(client)) {
    await show(req, res, frame, pipeline, { problem: EXTERNAL_WORDS.badClient, status: 400, client: fields["client"] ?? "" });
    return;
  }
  const label = deployedOf(frame)?.find((p) => p.id === pipeline)?.name ?? pipeline;
  const path = `${v1("investigations", caseId, "ingest", "recipes", pipeline)}/owned-externally`;
  const reply = await ask(frame.conduit, action === "mark" ? { method: "PUT", path, json: { client_id: client } } : { method: "DELETE", path });
  if ((action === "mark" && reply?.status === 200) || (action === "clear" && reply?.status === 204)) {
    req.session.externalSaid = { caseId, pipeline, lines: [action === "mark" ? EXTERNAL_WORDS.marked(label, client) : EXTERNAL_WORDS.cleared(label)] };
    res.redirect(303, pageHref(caseId, pipeline));
    return;
  }
  const detail = (reply?.json as { detail?: unknown } | undefined)?.detail;
  // The right, the case, the recipe or the role: one sentence. The handler's 409 and 422 are in its words (a string `detail`).
  if (reply !== undefined && (reply.status === 401 || reply.status === 403 || reply.status === 404)) {
    render(req, res, frame, bare(frame, "refused", refusalWords(reply.status, undefined, EXTERNAL_WORDS.writeWhat)), reply.status);
    return;
  }
  const words =
    reply !== undefined && reply.status >= 400 && reply.status < 500
      ? typeof detail === "string" && detail.trim() !== ""
        ? detail
        : refusalWords(reply.status, reply.json, EXTERNAL_WORDS.writeWhat)
      : refusalWords(502, undefined, EXTERNAL_WORDS.writeFailed);
  await show(req, res, frame, pipeline, { problem: words, status: reply !== undefined && reply.status < 500 ? reply.status : 502, client: fields["client"] ?? "" });
}

export const studioExternal: PageModule = {
  id: "studio-runs-external-orchestration",
  path: "/studio/runs/external",
  methods: ["GET", "POST"],
  // The GOV.UK tree's alone (slice IS5d5; the Default twin is owed for 0.7.5). Opened with Runs as the open place, it names no place of
  // its own: the Runs place is IS5d1's page.
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await externalPost(req, res);
    else await externalGet(req, res);
  },
};
