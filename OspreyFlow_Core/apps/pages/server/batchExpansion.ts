/**
 * The cap's third choice on the GOV.UK pages: a batch expansion started, followed and opened (slice GG2f2; ADR-151; ADR-152 decisions 1,
 * 5, 6 and 9; FUNCTIONS row `working-set-batch`; scenario GW):
 *
 *   POST /cases/graph/batch?case=<id>
 *       *Run as a batch job* on the live page's refusal (GG2f1a), or *Start it again* on a failed job: a plain form with `_csrf`, the
 *       refused request in its fields (`node`, `depth`, the one `type` if any) and an optional `name`. The server half sends exactly that
 *       `ExpandRequest`, its three fields picked by name as `packages/glass-shared/src/workingset/batchExpansionApi.ts` picks them (a misspelt field would run the expansion over
 *       every type), then a `303` to the job's page. A `409 batch_expansion_running` is a `303` to the running job's page, the route's own
 *       `detail` said there once.
 *   GET  /cases/graph/batch?case=<id>&job=<id>
 *       the job, read once per render (`GET …/batch-expansions/{job}`): its `words` as given, *Check again* (the same address), and when
 *       done *Open the view* (GG2b's `/cases/views?case=…&view=…`) with what the view holds. No automatic reload with scripts off (WCAG
 *       2.2.1); with scripts on the page module (`modules/batch-expansion.ts`) reads the same route every two seconds through the `/v1`
 *       forwarder (ADR-151 decision 4) and stops at a final state.
 *
 * The Conduit authorises every call (rules 3 and 4); this page checks no level of its own. What it answers: another person's job, another
 * case's, a made-up id, a case the reader may not open and a malformed address are the 404 page of a path nothing serves; a 401 the Studio's
 * words; the route's 403 to a start the page's words, nothing queued; a body that is not a job "could not be read" (502), never a guess.
 * The request a job was started with is kept in the person's session (never in the page), for *Start it again* on a failed job.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { BATCH_WORDS, isFinal, jobOf, refusedSaid } from "./views/batchWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { refusalWords } from "./views/studioWords.js";

/** The request a job was started with, by job id: kept for *Start it again*, never written into a page. */
interface Started {
  caseId: string;
  node: string;
  depth: number;
  type: string | null;
  name: string | null;
}

declare module "express-session" {
  interface SessionData {
    /** The batch jobs this person started, by id (slice GG2f2): their requests, for *Start it again*. At most the last ten. */
    batchStarted?: Record<string, Started>;
    /** The running job's words, to be said once on its page after a start was refused for it (slice GG2f2). */
    batchSaid?: { job: string; says: string };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const PATH = "/cases/graph/batch";
const KEPT = 10;
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
export const jobHref = (caseId: string, jobId: string): string => `${PATH}?case=${encodeURIComponent(caseId)}&job=${encodeURIComponent(jobId)}`;
const liveHref = (caseId: string): string => `/cases/graph?case=${encodeURIComponent(caseId)}`;
const viewHref = (caseId: string, viewId: string): string => `/cases/views?case=${encodeURIComponent(caseId)}&view=${encodeURIComponent(viewId)}`;

function context(view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title: BATCH_WORDS.title, page: "batch-expansion", words: BATCH_WORDS, view, ...extra };
}

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function conduitAs(req: Request, failed: () => void): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    failed();
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: batch expansion: the person's access could not be prepared (502)");
    failed();
    return undefined;
  }
}

const ended = (res: Response): void => void res.status(401).render("batch-expansion", context({ kind: "ended" }, { ended: refusalWords(401, undefined, "") }));

// ------------------------------------------------------------------------------------------------ the job's page

async function batchGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const jobId = req.query["job"];
  if (!plain(caseId) || !plain(jobId) || Object.keys(req.query).some((key) => key !== "case" && key !== "job")) return notFound(res);
  const unreadable = (status = 502): void => void res.status(status).render("batch-expansion", context({ kind: "unreadable", toGraph: liveHref(caseId) }));
  const conduit = await conduitAs(req, () => unreadable(503));
  if (conduit === undefined) return;
  const reply = await ask(conduit, { path: v1("investigations", caseId, "batch-expansions", jobId) });
  if (reply === undefined || reply.status >= 500) return unreadable();
  if (reply.status === 401) return ended(res);
  // Another's job, another case's, none at all, a case the reader may not open: the route's one 404, and the page of a path nothing serves.
  if (reply.status >= 400) return notFound(res);
  const job = reply.status === 200 ? jobOf(jobId, reply.json) : undefined;
  if (job === undefined) return unreadable();
  const said = req.session.batchSaid?.job === jobId ? req.session.batchSaid.says : undefined;
  if (said !== undefined) delete req.session.batchSaid;
  const started = req.session.batchStarted?.[jobId];
  const again = started !== undefined && started.caseId === caseId;
  const words = job.state === "refused" ? refusedSaid(job.words) : job.words;
  const pageData = JSON.stringify({ page: "batch-expansion", case: caseId, job: jobId, words: { nothingSaved: BATCH_WORDS.nothingSaved, open: BATCH_WORDS.open } }).replace(/</g, "\\u003c");
  res.render(
    "batch-expansion",
    context(
      {
        kind: "job",
        state: job.state,
        final: isFinal(job.state),
        words,
        said,
        open: job.state === "done" && job.viewId !== undefined ? viewHref(caseId, job.viewId) : undefined,
        holds: job.state === "done" && job.viewId !== undefined && job.nodes !== undefined && job.links !== undefined ? BATCH_WORDS.holds(job.nodes, job.links) : undefined,
        again: again ? { caseId, job: jobId } : undefined,
        checkAgain: jobHref(caseId, jobId),
        toGraph: liveHref(caseId),
      },
      isFinal(job.state) ? {} : { pageData, polls: true },
    ),
  );
}

// ------------------------------------------------------------------------------------------------ starting one

/** A form's fields, each one string: a field sent twice is not what the page's forms send. */
function fieldsOf(req: Request): Record<string, string> | undefined {
  const body: unknown = req.body;
  const fields: Record<string, string> = {};
  if (typeof body !== "object" || body === null) return fields;
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (typeof value !== "string") return undefined;
    if (key !== "_csrf") fields[key] = value;
  }
  return fields;
}

async function batchPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  if (!plain(caseId) || Object.keys(req.query).length !== 1) return notFound(res);
  const fields = fieldsOf(req);
  if (fields === undefined) return notFound(res);
  // *Start it again*: the request kept for that job, or nothing (a form that is none of the page's).
  let asked: Started;
  if (fields["again"] !== undefined) {
    const kept = plain(fields["again"]) ? req.session.batchStarted?.[fields["again"]] : undefined;
    if (kept === undefined || kept.caseId !== caseId) return notFound(res);
    asked = kept;
  } else {
    const node = fields["node"];
    const depth = Number(fields["depth"]);
    const type = fields["type"];
    if (!plain(node) || !/^[1-4]$/.test(fields["depth"] ?? "") || (type !== undefined && !/^[A-Za-z0-9_]{1,200}$/.test(type))) return notFound(res);
    const name = (fields["name"] ?? "").trim();
    if (name.length > 200) {
      // Refused on the page, with the figure, and nothing sent: the form again, what was typed kept.
      res.status(422).render("batch-expansion", context({ kind: "name", problem: BATCH_WORDS.nameTooLong(name.length), node, depth, type: type ?? "", name, caseId, toGraph: liveHref(caseId) }));
      return;
    }
    asked = { caseId, node, depth, type: type ?? null, name: name === "" ? null : name };
  }
  const refused = (status: number, says: string): void => void res.status(status).render("batch-expansion", context({ kind: "refused", says, toGraph: liveHref(caseId) }));
  const conduit = await conduitAs(req, () => refused(502, BATCH_WORDS.notStarted));
  if (conduit === undefined) return;
  // `ExpandRequest`'s three fields, picked by name (`packages/glass-shared/src/workingset/batchExpansionApi.ts`), and the name only when one was given.
  const json = { request: { node_ids: [asked.node], depth: asked.depth, edge_types: asked.type === null ? null : [asked.type] }, ...(asked.name === null ? {} : { name: asked.name }) };
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "batch-expansions"), json });
  if (reply === undefined || reply.status >= 500) return refused(502, BATCH_WORDS.notStarted);
  if (reply.status === 401) return ended(res);
  const body = reply.json as { id?: unknown; error?: unknown; detail?: unknown } | undefined;
  if (reply.status === 409 && body?.error === "batch_expansion_running" && plain(body.id)) {
    req.session.batchSaid = { job: body.id, says: typeof body.detail === "string" ? body.detail : "" };
    res.redirect(303, jobHref(caseId, body.id));
    return;
  }
  if (reply.status === 403) return refused(403, BATCH_WORDS.editorNeeded);
  if (reply.status === 404) return notFound(res);
  if (reply.status !== 202 || !plain(body?.id)) return refused(502, BATCH_WORDS.notStarted);
  const kept = Object.entries(req.session.batchStarted ?? {}).slice(-(KEPT - 1));
  req.session.batchStarted = { ...Object.fromEntries(kept), [body.id]: asked };
  res.redirect(303, jobHref(caseId, body.id));
}

export const batchExpansionPage: PageModule = {
  id: "working-set-batch",
  path: PATH,
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: (req, res, next) => void (req.method === "POST" ? batchPost(req, res) : batchGet(req, res)).catch(next),
};
