/**
 * The Studio's Sources place, as a page of the GOV.UK tree (slice IS5b1; ADR-140 decision 7 and Amendment 4; ADR-152 decisions 6, 7
 * and 12; FUNCTIONS row `studio-sources`; scenario SN). The route, and what it draws:
 *
 *   GET  /studio/sources?case=<case>    the dataset's registered sources, as a GOV.UK table
 *
 * In the Studio's frame, with Sources as the open place. The list is read once, as the person (`conduit.ts`), and the Conduit
 * authorises it (rules 3 and 4): the right to add ingest files, the dataset's gate and the Source author role. A refusal by any of them
 * is the one sentence (`refusalWords`), the same for each, with nothing of a source drawn and never the right or the role the Conduit
 * named. A list the page cannot read whole, or a read that failed, is said in words and never drawn in part or as none (rule 2).
 *
 * One module for the list and, from IS5b2, one source's page (`?source=<id>`), because a tree may not give one FUNCTIONS id to two
 * pages. Until then a source's name is plain text, and *Register a source* is not drawn until its form exists (IS5b4).
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import { SOURCES_WORDS, basisOf, fileOf, markingOf, readSources } from "./views/studioSourcesWords.js";
import { refusalWords } from "./views/studioWords.js";

const PATH = "/studio/sources";

interface SourcesView {
  kind: "none" | "refused" | "unreadable" | "list";
  problem: string | null;
  rows: { name: string; cells: string[] }[];
}

function render(req: Request, res: Response, frame: Frame, view: SourcesView, status = 200): void {
  res.status(status).render("studio/sources", context(req, frame, { title: SOURCES_WORDS.title, sv: view, sw: SOURCES_WORDS }));
}

async function sourcesGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, {
    path: PATH,
    place: "sources",
    caseId: one(req.query["case"]),
    ...(one(req.query["dataset"]) === undefined ? {} : { wantsDataset: one(req.query["dataset"]) as string }),
  });
  if (frame === "sent") return;
  if (frame.caseId === null || frame.datasetId === null || frame.conduit === undefined) {
    // No case, or a case that loads into no dataset: nothing is read.
    render(req, res, frame, { kind: "none", problem: null, rows: [] });
    return;
  }
  let reply: Reply | undefined;
  try {
    reply = await frame.conduit({ path: v1("datasets", frame.datasetId, "sources") });
  } catch (error) {
    if (!(error instanceof ConduitUnreachable)) throw error;
  }
  if (reply?.status === 401 || reply?.status === 403 || reply?.status === 404) {
    render(req, res, frame, { kind: "refused", problem: refusalWords(reply.status, undefined, SOURCES_WORDS.refusedWhat), rows: [] }, reply.status);
    return;
  }
  const list = reply?.status === 200 ? readSources(reply.json) : undefined;
  if (list === undefined) {
    render(req, res, frame, { kind: "unreadable", problem: SOURCES_WORDS.unreadable, rows: [] }, 502);
    return;
  }
  render(req, res, frame, {
    kind: "list",
    problem: null,
    rows: list.map((s) => ({ name: s.name, cells: [fileOf(s.location), markingOf(s), basisOf(s), String(s.version)] })),
  });
}

export const studioSources: PageModule = {
  id: "studio-sources",
  path: "/studio/sources",
  methods: ["GET"],
  // The GOV.UK tree's alone (slice IS5b1; the Default twin is owed for 0.7.5).
  trees: ["govuk"],
  place: { area: "studio", id: "sources" },
  handler: sourcesGet,
};
