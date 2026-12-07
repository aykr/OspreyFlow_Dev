/**
 * R125's **Who can work on this dataset**: a view of Load data's own page (`/studio?dataset=…&view=access`), drawn from
 * `GET /v1/datasets/{id}/access` read as the person (rules 3 and 4: the Conduit asks Edit pipelines and the dataset's gate, and reads the
 * dataset through the reader's units). A refusal is one sentence with nothing of the dataset; a read that failed is said in words.
 * Access is by unit and role, so no person is named or counted.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import { context } from "./studio.js";
import type { Frame } from "./studio.js";
import { DATASET_ACCESS_WORDS, readAccess, whoDoes } from "./views/datasetAccessWords.js";
import { refusalWords } from "./views/studioWords.js";

function render(req: Request, res: Response, frame: Frame, view: Record<string, unknown>, status = 200): void {
  res.status(status).render("studio/dataset-access", context(req, frame, { title: DATASET_ACCESS_WORDS.title, av: view, aw: DATASET_ACCESS_WORDS }));
}

export async function showAccess(req: Request, res: Response, frame: Frame): Promise<void> {
  if (frame.datasetId === null || frame.conduit === undefined) {
    render(req, res, frame, { kind: "none" });
    return;
  }
  let reply;
  try {
    reply = await frame.conduit({ path: v1("datasets", frame.datasetId, "access") });
  } catch (error) {
    if (!(error instanceof ConduitUnreachable)) throw error;
    reply = undefined;
  }
  if (reply !== undefined && (reply.status === 401 || reply.status === 403 || reply.status === 404)) {
    render(req, res, frame, { kind: "refused", problem: refusalWords(reply.status, undefined, DATASET_ACCESS_WORDS.refusedWhat) }, reply.status);
    return;
  }
  const access = reply?.status === 200 ? readAccess(reply.json) : undefined;
  if (access === undefined) {
    render(req, res, frame, { kind: "unreadable", problem: DATASET_ACCESS_WORDS.unreadable }, 502);
    return;
  }
  const k = DATASET_ACCESS_WORDS.keys;
  render(req, res, frame, {
    kind: "access",
    rows: [
      { key: k.unit, value: access.unit },
      { key: k.load, value: whoDoes(access, "load") },
      { key: k.cases, value: whoDoes(access, "cases") },
      { key: k.reports, value: whoDoes(access, "reports") },
    ],
  });
}
