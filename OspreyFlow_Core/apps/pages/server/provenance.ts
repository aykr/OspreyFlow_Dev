/**
 * Load data's provenance report, step 5 of the strip (FC15; the prototype of 5 December 2026, `provrep`; FUNCTIONS row
 * `studio-provenance`; scenario PR):
 *
 *   GET /studio/provenance?dataset=<dataset>[&period=7d|30d|all]                the report: where the items come from, what changed through
 *                                                                              submitted data, and the period's runs
 *   GET /studio/provenance?dataset=<dataset>&period=…&format=csv              the same report as a file
 *
 * In Load data's frame, read as the person (`conduit.ts`): `GET /v1/datasets/{id}/provenance` (behind the dataset's gate and
 * `edit_pipelines`; the items counted by the graph as the reader, rule 3), and `GET /v1/datasets/{id}/promotions` (behind its own
 * right), of which the submissions decided in the period are drawn. A refusal of the report is one sentence and nothing of it; a
 * refusal of the promotions is said in its part, the rest of the report shown. No case is read; no id is drawn as text.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import {
  PERIODS,
  PROVENANCE_WORDS as W,
  csvCell,
  isPeriod,
  readItemHistory,
  readReport,
  readSubmissions,
  shareOf,
  sourceName,
  whenWords,
} from "./views/provenanceWords.js";
import type { ItemHistory, Period, Report, RunRow, Submission } from "./views/provenanceWords.js";
import { refusalWords } from "./views/studioWords.js";

const PATH = "/studio/provenance";

async function ask(conduit: Conduit, path: string, query?: Record<string, string>): Promise<Reply | undefined> {
  try {
    return await conduit({ path, query });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** How a name or number becomes items of the dataset (with the adviser, 6 December 2026: a lookup here, or the graph's own search):
 * the items that match, or `undefined` when they could not be read. */
export type Finder = (conduit: Conduit, datasetId: string, text: string) => Promise<{ id: string; label: string }[] | undefined>;

/**
 * FC15 part 1's switch (the owner's ruling of 6 December 2026, 08:01): One item reads FC4's route, which lands with C2. Off, the page
 * has no One item and never asks the route: absent, never drawn disabled. `find` is the lookup still with the adviser; without it the
 * history is reached by the item's id alone (`?item=`, as the graph's link or a lookup's choice gives it), and no box is drawn.
 */
export const ITEM_HISTORY: { on: boolean; find: Finder | undefined } = { on: false, find: undefined };

interface OneView {
  status: number;
  box: { period: string; value: string } | null;
  said?: string;
  matches?: { href: string; label: string }[];
  history?: { caption: string; head: readonly string[]; rows: string[][]; withheld: boolean };
}

const capitalised = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function historyView(h: ItemHistory): NonNullable<OneView["history"]> {
  const rows = h.entries.map((e) => {
    const through = e.pipeline ?? e.caseName ?? (["added", "matched", "links_updated", "withdrawn"].includes(e.event) ? W.anotherLoad : "");
    return [String(e.revision), whenWords(e.at), W.events[e.event] ?? e.event, through, e.by === null ? "" : capitalised(e.by), e.fields.join(", ")];
  });
  return { caption: W.historyCaption(h.item.label, h.item.type), head: W.historyHead, rows, withheld: h.withheld };
}

/** One item's history from FC4's route: a missing item and one the reader may not see are its one 404, said in the same words. */
async function historyOf(conduit: Conduit, datasetId: string, itemId: string): Promise<Pick<OneView, "status" | "said" | "history">> {
  const reply = await ask(conduit, v1("datasets", datasetId, "items", itemId, "provenance"));
  if (reply === undefined) return { status: 502, said: W.historyUnread };
  if (reply.status === 404) return { status: 404, said: W.noItem };
  if (reply.status >= 400) return { status: reply.status, said: refusalWords(reply.status, reply.json, W.oneCaption) };
  const history = reply.status === 200 ? readItemHistory(reply.json) : undefined;
  return history === undefined ? { status: 502, said: W.historyUnread } : { status: 200, history: historyView(history) };
}

async function oneItem(req: Request, conduit: Conduit, datasetId: string, period: Period): Promise<OneView | undefined> {
  if (!ITEM_HISTORY.on) return undefined;
  const find = ITEM_HISTORY.find;
  const text = one(req.query["find"])?.trim();
  const itemId = one(req.query["item"]);
  const view: OneView = { status: 200, box: find === undefined ? null : { period, value: text ?? "" } };
  if (itemId !== undefined && itemId !== "") return { ...view, ...(await historyOf(conduit, datasetId, itemId)) };
  if (find === undefined || text === undefined || text === "") return view;
  const found = await find(conduit, datasetId, text);
  if (found === undefined) return { ...view, status: 502, said: W.historyUnread };
  if (found.length === 0) return { ...view, said: W.noMatch(text) };
  if (found.length === 1) return { ...view, ...(await historyOf(conduit, datasetId, (found[0] as { id: string }).id)) };
  const href = (id: string): string => `${PATH}?${new URLSearchParams({ dataset: datasetId, item: id }).toString()}`;
  return { ...view, said: W.severalMatch, matches: found.map((m) => ({ href: href(m.id), label: m.label })) };
}

function render(req: Request, res: Response, frame: Frame, status: number, view: Record<string, unknown>): void {
  res.status(status).render("studio/provenance", context(req, frame, { title: W.title, pv: view, pw: W }));
}

/** The submissions part: the list, or the sentence that says why there is none to show. */
async function submissionsOf(conduit: Conduit, datasetId: string, since: string | null): Promise<{ rows: Submission[] } | { said: string }> {
  const reply = await ask(conduit, v1("datasets", datasetId, "promotions"));
  if (reply === undefined) return { said: W.submissionsUnread };
  if (reply.status === 403 || reply.status === 404) return { said: W.submissionsRefused };
  const rows = reply.status === 200 ? readSubmissions(reply.json, since) : undefined;
  return rows === undefined ? { said: W.submissionsUnread } : { rows };
}

/** FC15 part 2's two counts: withheld with the rest; a finished run from before the ledger kept them is Not recorded, never 0; a run
 * that did not finish says nothing, as its other counts do. */
function kept(r: RunRow, n: number | null): string {
  if (r.withheld) return W.withheld;
  if (n !== null) return String(n);
  return r.outcome === "succeeded" ? W.notRecorded : "";
}

function csvOf(report: Report, submissions: { rows: Submission[] } | { said: string }): string {
  const line = (cells: string[]): string => cells.map(csvCell).join(",");
  const out = [line(W.sourcesHead.slice())];
  for (const s of report.sources) out.push(line([sourceName(s), String(s.items), shareOf(s.items, report.total), s.kind === "pipeline" ? whenWords(s.lastLoaded) : ""]));
  out.push("", line(W.runsHead.slice()));
  for (const r of report.runs) {
    const count = (n: number | null): string => (r.withheld ? W.withheld : String(n ?? ""));
    out.push(line([W.outcomes[r.outcome] ?? r.outcome, r.pipeline, whenWords(r.startedAt), count(r.added), count(r.matched), count(r.links), kept(r, r.updated), kept(r, r.withdrawn), W.triggers[r.trigger] ?? r.trigger]));
  }
  out.push("", line(W.submissionsHead.slice()));
  if ("rows" in submissions) for (const s of submissions.rows) out.push(line([s.what, s.caseName, s.addedBy, s.verifiedBy, s.outcome]));
  else out.push(line([submissions.said]));
  return `${out.join("\r\n")}\r\n`;
}

async function provenanceGet(req: Request, res: Response): Promise<void> {
  const asked = one(req.query["period"]);
  const period: Period = asked === undefined ? "30d" : isPeriod(asked) ? asked : "30d";
  const frame = await loadFrame(req, res, { path: PATH, place: "runs", dataset: one(req.query["dataset"]) });
  if (frame === "sent") return;
  if (frame.datasetId === null || frame.conduit === undefined) return render(req, res, frame, 200, { kind: "none" });
  const datasetId = frame.datasetId;
  const reply = await ask(frame.conduit, v1("datasets", datasetId, "provenance"), { period });
  if (reply === undefined) return render(req, res, frame, 502, { kind: "unreadable", message: W.unreadable });
  if (reply.status >= 400) return render(req, res, frame, reply.status, { kind: "refused", message: refusalWords(reply.status, reply.json, W.what) });
  const report = reply.status === 200 ? readReport(reply.json) : undefined;
  if (report === undefined) return render(req, res, frame, 502, { kind: "unreadable", message: W.unreadable });
  const submissions = await submissionsOf(frame.conduit, datasetId, report.since);
  if (one(req.query["format"]) === "csv") {
    const safe = datasetId.replace(/[^A-Za-z0-9_-]/g, "-");
    res.status(200).type("text/csv; charset=utf-8").set("Content-Disposition", `attachment; filename="provenance-${safe}-${period}.csv"`);
    res.send(csvOf(report, submissions));
    return;
  }
  const oneView = await oneItem(req, frame.conduit, datasetId, period);
  render(req, res, frame, oneView?.status ?? 200, {
    one: oneView,
    kind: "report",
    action: PATH,
    datasetId,
    periods: PERIODS.map((p) => ({ value: p, text: W.periods[p], checked: p === period })),
    csvHref: `${PATH}?${new URLSearchParams({ dataset: datasetId, period, format: "csv" }).toString()}`,
    sources: report.sources.map((s) => ({ name: sourceName(s), items: String(s.items), share: shareOf(s.items, report.total), last: s.kind === "pipeline" ? whenWords(s.lastLoaded) : "" })),
    runs: report.runs.map((r) => {
      const count = (n: number | null): string => (r.withheld ? W.withheld : String(n ?? ""));
      return { result: W.outcomes[r.outcome] ?? r.outcome, pipeline: r.pipeline, when: whenWords(r.startedAt), added: count(r.added), matched: count(r.matched), links: count(r.links), updated: kept(r, r.updated), withdrawn: kept(r, r.withdrawn), by: W.triggers[r.trigger] ?? r.trigger };
    }),
    submissions: "rows" in submissions ? submissions.rows : null,
    submissionsSaid: "rows" in submissions ? W.submissionsSaid(submissions.rows.length) : submissions.said,
  });
}

export const studioProvenance: PageModule = {
  id: "studio-provenance",
  path: PATH,
  methods: ["GET"],
  trees: ["govuk"],
  handler: async (req, res) => {
    await provenanceGet(req, res);
  },
};
