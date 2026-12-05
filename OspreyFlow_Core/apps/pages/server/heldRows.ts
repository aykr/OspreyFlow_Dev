/**
 * *Held rows*, a page of Load data's Runs on the GOV.UK tree (slice RM6, moved by WP-DS item 3 and Q1, approved by the owner on
 * 5 December 2026: ADR-140 Amendment 25; ADR-109 ruling 1, fail closed; ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS row
 * `studio-runs`; scenario RU from RU27). The rows a check held on a run are the run's dataset's, and are released or rejected here,
 * in Load data > the dataset > Runs > the run, by a data engineer holding the release right; never in a case's Rules and alerts.
 *
 *   GET  /studio/runs/held?dataset=<dataset>[&done=…|&problem=…]   each load's held rows; for a holder of `decide_held_rows`, a reason
 *                                                                  and the decisions
 *   POST /studio/runs/held                                         dataset, action=release|reject, load, reason: first the question,
 *                                                                  naming the load and its rows; then, with confirm=1 and the rows
 *                                                                  shown (`id`), the decision and a 303 back with what the route said
 *
 * In the Studio's frame with Runs as the open place; it names no place of its own (the Runs place is IS5d1's page, which links here
 * from a run that held rows). Reads, as the person: their rights, read once by the frame, only to draw the decisions where React draws
 * them (`decide_held_rows`; *Release and load* only for one who may also run pipelines, the release route's loader role) — not a gate:
 * every route decides; then `GET /v1/datasets/{dataset}/held-rows`, behind the dataset's gate and `read_held_rows`, which answers only
 * the rows of that dataset whose marking the reader may read (rule 3, in the store's own query). A refusal of it is one sentence, the
 * same for every refusal of its kind; nothing of the route's own words is drawn.
 *
 * **A decision is over exactly the rows the person was shown** (Q2 (a); `HeldRowDecision`, "one decision over exactly what was seen"):
 * the question carries that load's rows' ids from the read it was drawn from, and the confirmed form sends exactly those, checked first
 * against the person's own read (every id still held for them, all of the one load, at most 1,000), with the reason. A rejection with no
 * reason is said in an error summary, and nothing is sent. Each write's refusal is the page's own sentence, matched on the route's answer
 * (the right's or the loader role's 403, a source above the person's clearance, a row already decided or no longer there, a composite
 * dataset); any other 4xx is the unknown path's page. The anti-forgery token is the service's own (`csrf.ts`). No case is read.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import { HELD_WORDS, MAX_IDS, MAX_REASON, readHeld, readReport } from "./views/heldRowsWords.js";
import type { LoadView } from "./views/heldRowsWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { refusalWords } from "./views/studioWords.js";

const PATH = "/studio/runs/held";

/** The page's address for a dataset, with what a decision said after it (`tail`, from `&`). */
export const heldHref = (datasetId: string, tail = ""): string => `${PATH}?${new URLSearchParams({ dataset: datasetId }).toString()}${tail}`;

type Kind = "none" | "list" | "confirm" | "ended" | "refused" | "unreadable";

function render(req: Request, res: Response, frame: Frame, status: number, view: Record<string, unknown> & { kind: Kind }): void {
  const runs = frame.datasetId === null ? null : `/studio/runs?${new URLSearchParams({ dataset: frame.datasetId }).toString()}`;
  res.status(status).render("studio/held-rows", context(req, frame, { title: HELD_WORDS.title, hv: { runs, ...view }, hw: HELD_WORDS }));
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const field = (body: unknown, name: string): unknown => (typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined);
const text = (body: unknown, name: string): string | undefined => {
  const value = field(body, name);
  return typeof value === "string" ? value : undefined;
};

/** What the person may decide, as React's panel draws it: `decide_held_rows`, and the loader's right to release. */
function mayDecide(frame: Frame): { reject: boolean; release: boolean } {
  const reject = frame.rights !== null && frame.rights.has("decide_held_rows");
  return { reject, release: reject && frame.rights !== null && frame.rights.has("run_pipelines") };
}

/** The dataset's held rows read as the person, or `undefined` once the page's own answer is sent. */
async function readLoads(req: Request, res: Response, frame: Frame, conduit: Conduit, datasetId: string): Promise<LoadView[] | undefined> {
  const reply = await ask(conduit, { path: v1("datasets", datasetId, "held-rows") });
  if (reply === undefined || reply.status >= 500) return void render(req, res, frame, 502, { kind: "unreadable", message: HELD_WORDS.unreadable });
  if (reply.status === 401) return void render(req, res, frame, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  // The right's 403 and the dataset's 404 alike: one sentence each, never the route's words (rule 3).
  if (reply.status >= 400) return void render(req, res, frame, reply.status, { kind: "refused", message: refusalWords(reply.status, undefined, HELD_WORDS.readWhat) });
  const loads = reply.status === 200 ? readHeld(reply.json) : undefined;
  if (loads === undefined) return void render(req, res, frame, 502, { kind: "unreadable", message: HELD_WORDS.unreadable });
  return loads;
}

/** `GET /studio/runs/held?dataset=…`. */
async function heldGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, { path: PATH, place: "runs", dataset: one(req.query["dataset"]) });
  if (frame === "sent") return;
  if (frame.datasetId === null || frame.conduit === undefined) return render(req, res, frame, 200, { kind: "none" });
  const datasetId = frame.datasetId;
  const loads = await readLoads(req, res, frame, frame.conduit, datasetId);
  if (loads === undefined) return;
  const done = req.query["done"];
  const count = (name: string): number | undefined => {
    const value = req.query[name];
    return typeof value === "string" && /^\d{1,6}$/.test(value) ? Number(value) : undefined;
  };
  const said =
    done === "released" && count("links") !== undefined ? HELD_WORDS.done.released(count("links") as number)
    : done === "releasedWithheld" ? HELD_WORDS.done.releasedWithheld
    : done === "rejected" && count("rows") !== undefined ? HELD_WORDS.done.rejected(count("rows") as number)
    : undefined;
  const problem = typeof req.query["problem"] === "string" && Object.hasOwn(HELD_WORDS.problems, req.query["problem"]) ? HELD_WORDS.problems[req.query["problem"]] : undefined;
  render(req, res, frame, 200, { kind: "list", datasetId, action: PATH, loads, may: mayDecide(frame), said, problem });
}

/** `POST /studio/runs/held`: the question, then the decision. */
async function heldPost(req: Request, res: Response): Promise<void> {
  const action = text(req.body, "action");
  const load = identifier(text(req.body, "load"));
  // A form the page did not draw is a path nothing serves.
  if ((action !== "release" && action !== "reject") || load === undefined) return notFound(res);
  const reasonText = (text(req.body, "reason") ?? "").trim();
  if (reasonText.length > MAX_REASON) return notFound(res);
  const reason = reasonText === "" ? null : reasonText;
  const frame = await loadFrame(req, res, { path: PATH, place: "runs", dataset: text(req.body, "dataset") });
  if (frame === "sent") return;
  // A form naming no dataset of the person's unit reads and sends nothing.
  if (frame.datasetId === null || frame.conduit === undefined) return render(req, res, frame, 200, { kind: "none" });
  const datasetId = frame.datasetId;
  const conduit = frame.conduit;
  const back = (tail: string): void => res.redirect(303, heldHref(datasetId, `&${tail}`));

  if (action === "reject" && reason === null) {
    // Said before anything is sent: the page drawn again as the person reads it, with the error summary.
    const loads = await readLoads(req, res, frame, conduit, datasetId);
    if (loads === undefined) return;
    return render(req, res, frame, 400, { kind: "list", datasetId, action: PATH, loads, may: mayDecide(frame), error: { load } });
  }

  const loads = await readLoads(req, res, frame, conduit, datasetId);
  if (loads === undefined) return;
  const shown = loads.find((l) => l.load === load);

  if (text(req.body, "confirm") !== "1") {
    if (shown === undefined) return back("problem=moved");
    return render(req, res, frame, 200, { kind: "confirm", datasetId, action: PATH, decision: action, load: shown, reason, cancel: heldHref(datasetId) });
  }

  // Exactly the rows the question showed: every id still held for this person, all of this one load.
  const posted = field(req.body, "id");
  const ids = (Array.isArray(posted) ? posted : posted === undefined ? [] : [posted]).map((id) => identifier(id));
  if (ids.length === 0 || ids.length > MAX_IDS || ids.some((id) => id === undefined)) return notFound(res);
  if (shown === undefined || ids.some((id) => !shown.ids.includes(id as string))) return back("problem=moved");
  const path =
    action === "release" ? v1("datasets", datasetId, "ingest", "recipes", shown.recipe, "held-rows", "release") : v1("datasets", datasetId, "held-rows", "reject");
  const sent = await ask(conduit, { method: "POST", path, json: { ids, reason } });
  if (sent === undefined || sent.status >= 500) return render(req, res, frame, 502, { kind: "unreadable", message: HELD_WORDS.notConfirmed });
  if (sent.status === 401) return render(req, res, frame, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (sent.status === 200) {
    if (action === "reject") return back(`done=rejected&rows=${Array.isArray(sent.json) ? sent.json.length : ids.length}`);
    const report = readReport(sent.json);
    if (report === undefined) return render(req, res, frame, 502, { kind: "unreadable", message: HELD_WORDS.notConfirmed });
    return back(report.withheld ? "done=releasedWithheld" : `done=released&links=${report.links}`);
  }
  const error = field(sent.json, "error");
  const detail = field(sent.json, "detail");
  if (sent.status === 403 && error === "source_above_clearance") return back("problem=aboveClearance");
  // The right's refusal (`right_required`) and the loader role's (`require_studio_role`, a string `detail`).
  if (sent.status === 403 && (typeof detail === "string" || field(detail, "error") === "right_required")) {
    return back(`problem=${action === "release" ? "releaseRight" : "rejectRight"}`);
  }
  if (sent.status === 422 && error === "release_refused") return back("problem=decided");
  // A row no longer there for the person (decided by someone else, or gone): the list as it stands now.
  if (sent.status === 404 && error === "held_row_not_found") return back("problem=moved");
  if (sent.status === 409 && (error === "composite_read_only" || error === "drawn_not_loaded")) return back("problem=composite");
  if (sent.status >= 400 && sent.status < 500) return notFound(res);
  return render(req, res, frame, 502, { kind: "unreadable", message: HELD_WORDS.notConfirmed });
}

export const studioHeldRows: PageModule = {
  id: "studio-runs-held",
  path: PATH,
  methods: ["GET", "POST"],
  // The GOV.UK tree's alone (WP-DS item 3, Q1). Opened with Runs as the open place, it names no place of its own: the Runs place is
  // IS5d1's page, which links here from a run that held rows.
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await heldPost(req, res);
    else await heldGet(req, res);
  },
};
