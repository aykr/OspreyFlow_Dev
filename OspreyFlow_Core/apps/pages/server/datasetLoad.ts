/**
 * A whole-dataset load, on the GOV.UK tree (slice IS6b3; the owner's word of 29 November 2026; ADR-141 Amendment 4, approved by the
 * owner and not yet applied; scenario DL, DL35 to DL50). The dataset map's one action, and the views of the load, on the map's own
 * path (`studioDatasetMap` hands them here on the GOV.UK tree):
 *
 *   POST /studio/dataset-map  with action=load                                  the start: the case, the dataset, the order's number
 *   GET  /studio/dataset-map?case=<case>&dataset=<dataset>&load=<id>            one load's report (IS6b2's read)
 *   GET  /studio/dataset-map?case=<case>&dataset=<dataset>&view=loads[&before=]  the dataset's loads, newest first, 50 a page
 *
 * On the map's path, not a path of its own (the brief's question 3 proposed `/studio/dataset-load`): a page's id is its row of
 * `FUNCTIONS.yaml`, that file is the owner's inventory of 50 functions, and the load is the dataset map's own action, so it takes
 * no row of its own.
 *
 * Every read and the start are made as the person (`conduit.ts`): the Conduit authorises each (rules 3 and 4) and this page adds no
 * access rule of its own. The start is refused by the Conduit in its own words (an order through a Pipeline the person cannot see,
 * in its one sentence; a cycle naming its Pipelines; an order that moved on; a load already running), and the page draws the map
 * again (`datasetMap.draw`, the map's own drawing) with those words in an error summary, adding no name or count. A load or
 * dataset the person may not see, one that does not exist and a right not held all read the dataset map's one sentence. A read
 * that failed says so and is never drawn as no loads (rule 2). No script, and no automatic refresh: a running report has a
 * "Check again" link to the same address.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import { draw as drawMap } from "./datasetMap.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import { DATASET_LOAD_WORDS, isCursor, isLoadId, listView, reportView, startRefusal } from "./views/datasetLoadWords.js";
import type { ListView, ReportView } from "./views/datasetLoadWords.js";

export type LoadPageView =
  /** Nothing of the page is drawn: the frame has already said why (the cases could not be read). */
  | { kind: "none" }
  | { kind: "refused" }
  | { kind: "unreadable" }
  | { kind: "report"; report: ReportView; checkAgainHref: string }
  | { kind: "list"; list: ListView; olderHref: string | null };

const PATH = "/studio/dataset-map";

/** A call to the Conduit as the person, or `undefined` when it could not be reached: a failure is never an answer. */
async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const address = (query: Record<string, string>): string => `${PATH}?${new URLSearchParams(query).toString()}`;

function render(req: Request, res: Response, frame: Frame, view: LoadPageView, status: number): void {
  const mapHref = `/studio/dataset-map?${new URLSearchParams({ case: frame.caseId ?? "", dataset: frame.datasetId ?? "" }).toString()}`;
  res.status(status).render(
    "studio/dataset-load",
    context(req, frame, { title: DATASET_LOAD_WORDS.title, dl: view, loadWords: DATASET_LOAD_WORDS, mapHref, problem: null, notice: null }),
  );
}

/** What a read answered, as the page draws it: a refusal (any 4xx) is the one sentence, anything else not read is an alert. */
function refusedOrUnreadable(reply: Reply | undefined): { view: LoadPageView; status: number } {
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) return { view: { kind: "refused" }, status: 403 };
  return { view: { kind: "unreadable" }, status: 502 };
}

/** Whether a request to the map's path is one of the load's views (GOV.UK tree only): a report or the list. */
export function isLoadView(req: Request): boolean {
  if (req.app.locals["tree"] !== "govuk") return false;
  if (req.method === "POST") return (req.body as Record<string, unknown> | undefined)?.["action"] === "load";
  return req.query["load"] !== undefined || req.query["view"] === "loads";
}

export async function loadGet(req: Request, res: Response): Promise<void> {
  const wanted = one(req.query["dataset"]);
  const frame = await loadFrame(req, res, {
    path: PATH,
    place: "dataset-map",
    caseId: one(req.query["case"]),
    ...(wanted === undefined ? {} : { wantsDataset: wanted }),
  });
  if (frame === "sent") return;
  frame.pipelinesProblem = null;
  if (frame.casesProblem !== null) return render(req, res, frame, { kind: "none" }, 200);
  const conduit = frame.conduit;
  const datasetId = frame.datasetId;
  // A dataset no case of the person's reads, a case that is not theirs, or none named: the one sentence, nothing asked.
  if (frame.switchProblem !== null || datasetId === null || conduit === undefined || wanted !== datasetId) {
    return render(req, res, frame, { kind: "refused" }, 200);
  }
  const loadId = one(req.query["load"]);
  if (loadId !== undefined) {
    if (!isLoadId(loadId)) return render(req, res, frame, { kind: "refused" }, 404);
    const reply = await ask(conduit, { path: v1("datasets", datasetId, "loads", loadId) });
    if (reply?.status === 200) {
      const report = reportView(reply.json, frame.datasetName);
      if (report !== undefined) {
        const checkAgainHref = address({ case: frame.caseId ?? "", dataset: datasetId, load: loadId });
        return render(req, res, frame, { kind: "report", report, checkAgainHref }, 200);
      }
      return render(req, res, frame, { kind: "unreadable" }, 502);
    }
    const { view, status } = refusedOrUnreadable(reply);
    return render(req, res, frame, view, status);
  }
  const before = one(req.query["before"]);
  if (before !== undefined && !isCursor(before)) return render(req, res, frame, { kind: "refused" }, 400);
  const reply = await ask(conduit, { path: v1("datasets", datasetId, "loads"), ...(before === undefined ? {} : { query: { before } }) });
  if (reply?.status === 200) {
    const list = listView(reply.json, frame.datasetName);
    if (list !== undefined) {
      const olderHref = list.next === null ? null : address({ case: frame.caseId ?? "", dataset: datasetId, view: "loads", before: list.next });
      return render(req, res, frame, { kind: "list", list, olderHref }, 200);
    }
    return render(req, res, frame, { kind: "unreadable" }, 502);
  }
  const { view, status } = refusedOrUnreadable(reply);
  render(req, res, frame, view, status);
}

/** The form's fields that are one string each: anything else is not what the page sends. */
function fieldsOf(req: Request): Record<string, string> {
  const fields: Record<string, string> = {};
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null) {
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

export async function loadPost(req: Request, res: Response): Promise<void> {
  const fields = fieldsOf(req);
  const wanted = fields["dataset"];
  // The map's own frame, so a refusal draws the map again as it now is.
  const frame = await loadFrame(req, res, {
    path: "/studio/dataset-map",
    place: "dataset-map",
    caseId: fields["case"],
    ...(wanted === undefined || wanted === "" ? {} : { wantsDataset: wanted }),
  });
  if (frame === "sent") return;
  frame.pipelinesProblem = null;
  if (frame.caseId === null || frame.casesProblem !== null) return render(req, res, frame, { kind: "none" }, frame.caseId === null ? 422 : 502);
  const conduit = frame.conduit;
  const datasetId = frame.datasetId;
  // A form for a dataset that is not one of the person's, or no dataset: the one sentence, and nothing is sent.
  if (frame.switchProblem !== null || datasetId === null || conduit === undefined || wanted !== datasetId) {
    return render(req, res, frame, { kind: "refused" }, 403);
  }
  const raw = fields["expected_order_version"] ?? "";
  if (!/^\d{1,9}$/.test(raw)) {
    await drawMap(req, res, frame, { status: 400, problem: DATASET_LOAD_WORDS.notUnderstood });
    return;
  }
  const reply = await ask(conduit, {
    method: "POST",
    path: v1("investigations", frame.caseId, "datasets", datasetId, "loads"),
    json: { expected_order_version: Number(raw) },
  });
  if (reply === undefined || reply.status >= 500) {
    await drawMap(req, res, frame, { status: 502, problem: DATASET_LOAD_WORDS.startFailed });
    return;
  }
  if (reply.status === 202) {
    const loadId = (reply.json as { load_id?: unknown } | undefined)?.load_id;
    if (isLoadId(loadId)) {
      res.redirect(303, address({ case: frame.caseId, dataset: datasetId, load: loadId }));
      return;
    }
    await drawMap(req, res, frame, { status: 502, problem: DATASET_LOAD_WORDS.startFailed });
    return;
  }
  if (reply.status === 401) {
    await drawMap(req, res, frame, { status: 401, problem: DATASET_LOAD_WORDS.sessionEnded });
    return;
  }
  // A right not held, a case or a dataset the Conduit does not open: one sentence, nothing of the dataset.
  if (reply.status === 403 || reply.status === 404) return render(req, res, frame, { kind: "refused" }, 403);
  const status = reply.status === 409 || reply.status === 422 ? reply.status : 400;
  await drawMap(req, res, frame, { status, problem: startRefusal(reply.status, reply.json) });
}
