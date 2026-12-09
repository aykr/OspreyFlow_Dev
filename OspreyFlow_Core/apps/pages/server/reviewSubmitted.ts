/**
 * Review submitted data, a Studio page of the GOV.UK tree (FC11 step 4; R94; the final prototype's `review` screen; ADR-152 decisions 6,
 * 7 and 12; FUNCTIONS row `studio-review-submitted`; scenario RV). The route, and what it draws:
 *
 *   GET  /studio/review-submitted?dataset=<dataset>                 the queue of verified items for the open dataset, by case
 *   GET  /studio/review-submitted?dataset=<dataset>&reject=<item>   the page that asks for a rejection's reason
 *   POST /studio/review-submitted                                   one step: `action` reject (`item`, `reason`), dry-run or merge
 *                                                                   (`from`, the submitted case; each `item` with its `content:<item>`)
 *
 * In the Studio's frame with Runs as the open place; it adds no tab, link or strip to the frame and is reached by its path (the layout
 * freeze). The dataset opens the frame, as it does every Studio page (ADR-140 Amendment 25). Every read and write is made as the person and
 * the Conduit authorises each (rules 3 and 4): the page draws what `GET /v1/submissions/queue` sends this reader, keeps only the open
 * dataset's rows (a view of what was sent, never a check of access), and decides nothing about rights, ends or the two-person rule: a
 * refusal of the route is said in words and nothing is done. A row's own flag and what a link waits for are the route's.
 *  - The rows are grouped by case (a merge takes one case), a new type first within its case; a row the reader added or verified, or a
 *    link that waits for its end, has no box and no *Reject*; any other has a box (its id the value, its content token a hidden field
 *    and never words) and *Reject*, a link to the asking page.
 *  - A rejection is one `POST /v1/submissions/{item}/reject` with the reason alone, after one read of the queue for the words that say it
 *    (the label and the adder's name, which the route's answer for a rejected item does not carry); it is said once after a 303.
 *  - A dry run is one `POST /v1/submissions/merge` with `confirm` false; the page it answers offers *Merge N into the dataset*, which
 *    posts exactly the same items and tokens with `confirm` true. The page keeps no memory of the dry run: the route checks the content
 *    tokens again and decides, whichever was posted.
 *  - The queue not answered, failing or not the route's is a 502 in words and never an empty list (rule 2); a merge not answered is said
 *    as unconfirmed, never as nothing changed; a 401 says to sign in again; the right not held, a missing item, a changed one and each of
 *    the route's own refusals are said in words with the queue drawn again, the choices kept.
 * GET and POST only; the GOV.UK tree's alone.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import { MERGE_MAX, REVIEW_WORDS as W, mergeAnswerOf, queueOf } from "./views/reviewSubmittedWords.js";
import type { MergeAnswer, QueueRow } from "./views/reviewSubmittedWords.js";
import { refusalWords } from "./views/studioWords.js";

/** A call of the Conduit; `undefined` when it gave no answer. Its own, as `ruleDraft.ts`'s: a Load data page takes no case page's module
 * (`tests/glass_trees/test_load_data_reads_no_case.py`), and `cases.ts` would bring the case pages' with it. */
async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

declare module "express-session" {
  interface SessionData {
    /** An outcome just carried out: the queue says so once, at its next view for that dataset (FC11 step 4). */
    reviewSaid?: { datasetId: string; lines: string[] };
  }
}

const PATH = "/studio/review-submitted";
const MAX_ID_CHARS = 200;
const QUEUE = v1("submissions", "queue");

interface RowView {
  label: string;
  what: string;
  caseName: string;
  addedBy: string;
  verifiedBy: string;
  box: { boxId: string; id: string; token: string; ticked: boolean } | null;
  note: string[];
  rejectHref: string | null;
  chooseWhich: string;
}

interface GroupView {
  name: string;
  from: string;
  rows: RowView[];
}

interface View {
  kind: "none" | "refused" | "unreadable" | "list" | "reject" | "dry";
  problem: string | null;
  banner: string[] | null;
  groups: GroupView[];
  empty: string | null;
  reject: { heading: string; hint: string; itemId: string; typed: string } | null;
  dry: { into: string; rows: { key: string; value: string }[]; note: string | null; from: string; items: { id: string; token: string }[]; mergeLabel: string } | null;
  back: string;
  action: string;
}

const listHref = (datasetId: string): string => `${PATH}?${new URLSearchParams({ dataset: datasetId }).toString()}`;
const rejectHref = (datasetId: string, item: string): string => `${PATH}?${new URLSearchParams({ dataset: datasetId, reject: item }).toString()}`;
const plainId = (value: string | undefined): string | null =>
  value !== undefined && value !== "" && value.length <= MAX_ID_CHARS && /^[A-Za-z0-9._:-]+$/.test(value) && !/^\.+$/.test(value) ? value : null;

function bare(frame: Frame, kind: View["kind"], problem: string | null = null): View {
  return { kind, problem, banner: null, groups: [], empty: null, reject: null, dry: null, back: listHref(frame.datasetId ?? ""), action: PATH };
}

function render(req: Request, res: Response, frame: Frame, view: View, status = 200): void {
  res.status(status).render("studio/review-submitted", context(req, frame, { title: W.title, rv: view, rw: W }));
}

/** The route's refusal code and words, from `{"detail": {"error": …, "message": …, "right": …}}`. */
function refusalOf(reply: Reply | undefined): { code: string | undefined; message: string | undefined; right: string | undefined } {
  const detail = typeof reply?.json === "object" && reply.json !== null ? (reply.json as Record<string, unknown>)["detail"] : undefined;
  const said = typeof detail === "object" && detail !== null && !Array.isArray(detail) ? (detail as Record<string, unknown>) : {};
  const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() !== "" ? v : undefined);
  return { code: text(said["error"]), message: text(said["message"]), right: text(said["right"]) };
}

/** What a refusal of a read or a post says, with its status: `null` for an answer that is not a refusal (it is read, or it failed). */
function refusalWordsOf(reply: Reply | undefined, what: string): { words: string; status: number } | null {
  if (reply === undefined || reply.status < 400 || reply.status >= 500) return null;
  // A 401 is said by `refusalWords` below, in the Studio's words to sign in again.
  const { code, message, right } = refusalOf(reply);
  if (reply.status === 404) return { words: W.gone, status: 404 };
  if (reply.status === 403 && (code === "right_required" || code === undefined) && (message === undefined || right === "merge_submitted")) {
    return { words: W.needsRight, status: 403 };
  }
  if (code === "changed_since_read") return { words: W.changed, status: reply.status };
  // The merge's and the store's own refusals are worded for the person: said as the route words them.
  if (code !== undefined && message !== undefined) return { words: message, status: reply.status };
  return { words: refusalWords(reply.status, reply.json, what), status: reply.status };
}

/** The queue's rows grouped by case, a new type first within its case, each case in the order its first row came. */
function groupsOf(rows: QueueRow[], datasetId: string, ticked: ReadonlySet<string>): GroupView[] {
  const order: string[] = [];
  const byCase = new Map<string, QueueRow[]>();
  for (const r of rows) {
    if (!byCase.has(r.caseId)) {
      byCase.set(r.caseId, []);
      order.push(r.caseId);
    }
    byCase.get(r.caseId)?.push(r);
  }
  return order.map((id, g) => {
    const held = byCase.get(id) as QueueRow[];
    const ordered = [...held.filter((r) => r.kind === "type_proposal"), ...held.filter((r) => r.kind !== "type_proposal")];
    return {
      name: held[0]?.caseName ?? "",
      from: id,
      rows: ordered.map((r, i): RowView => {
        const waiting = r.waitsFor !== null;
        const choosable = !r.own && !waiting;
        return {
          label: r.label,
          what: W.kindAndType(W.kinds[r.kind] ?? W.kinds["node"] ?? "Item", r.type),
          caseName: r.caseName,
          addedBy: r.addedByName,
          verifiedBy: W.verifiedBy(r.verifiedByName, r.verifiedComment),
          box: choosable ? { boxId: `review-box-${g}-${i}`, id: r.itemId, token: r.content, ticked: ticked.has(r.itemId) } : null,
          note: [...(r.own ? [W.own] : []), ...(r.waitsFor !== null ? [W.waits(r.waitsFor)] : [])],
          rejectHref: choosable ? rejectHref(datasetId, r.itemId) : null,
          chooseWhich: W.chooseWhich(r.label),
        };
      }),
    };
  });
}

interface Read {
  rows: QueueRow[];
}

/** The queue, read as the person: the rows, or the page that said why not (`undefined`). */
async function readQueue(req: Request, res: Response, frame: Frame): Promise<Read | undefined> {
  const reply = await ask(frame.conduit as Conduit, { path: QUEUE });
  const refusal = refusalWordsOf(reply, W.readWhat);
  if (refusal !== null) {
    render(req, res, frame, bare(frame, "refused", refusal.words), refusal.status);
    return undefined;
  }
  const rows = reply?.status === 200 ? queueOf(reply.json) : undefined;
  if (rows === undefined) {
    render(req, res, frame, bare(frame, "unreadable", W.unreadable), 502);
    return undefined;
  }
  return { rows: rows.filter((r) => r.datasetId === frame.datasetId) };
}

/** Whether the Studio can be asked at all: a Conduit and an open dataset; else the frame's own words, drawn. */
function askable(req: Request, res: Response, frame: Frame): boolean {
  // No Conduit, or the frame could not read the person's datasets (an ended session among them): the frame says which, in its own words.
  if (frame.conduit === undefined || frame.datasetsProblem !== null) {
    render(req, res, frame, bare(frame, "none"));
    return false;
  }
  if (frame.datasetId === null) {
    render(req, res, frame, bare(frame, "none", W.noDataset));
    return false;
  }
  return true;
}

async function showList(req: Request, res: Response, frame: Frame, over: { problem?: string; status?: number; ticked?: ReadonlySet<string> } = {}): Promise<void> {
  if (!askable(req, res, frame)) return;
  const read = await readQueue(req, res, frame);
  if (read === undefined) return;
  const datasetId = frame.datasetId as string;
  const held = req.session.reviewSaid;
  if (held !== undefined) delete req.session.reviewSaid;
  render(
    req,
    res,
    frame,
    {
      ...bare(frame, "list", over.problem ?? null),
      banner: held !== undefined && held.datasetId === datasetId ? held.lines : null,
      groups: groupsOf(read.rows, datasetId, over.ticked ?? new Set()),
      empty: read.rows.length === 0 ? W.none : null,
    },
    over.status ?? 200,
  );
}

/** The asking page for a rejection: what is rejected, the reason's box, the item kept; with a problem said where a post was refused. */
function showReject(req: Request, res: Response, frame: Frame, row: QueueRow, over: { problem?: string; typed?: string; status?: number } = {}): void {
  render(
    req,
    res,
    frame,
    { ...bare(frame, "reject", over.problem ?? null), reject: { heading: W.rejectHeading(row.label), hint: W.reasonHint(row.addedByName), itemId: row.itemId, typed: over.typed ?? "" } },
    over.status ?? 200,
  );
}

async function reviewGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, {
    path: PATH,
    place: "runs",
    dataset: one(req.query["dataset"]),
  });
  if (frame === "sent") return;
  const asked = req.query["reject"];
  if (asked === undefined) return showList(req, res, frame);
  if (!askable(req, res, frame)) return;
  const item = plainId(one(asked));
  const read = await readQueue(req, res, frame);
  if (read === undefined) return;
  const row = item === null ? undefined : read.rows.find((r) => r.itemId === item);
  if (row === undefined) return render(req, res, frame, bare(frame, "refused", W.gone), 404);
  showReject(req, res, frame, row);
}

/** Every value a form sent for a field: a group of boxes sends one for each. */
function valuesOf(req: Request, name: string): string[] {
  const value: unknown = (req.body as Record<string, unknown> | undefined)?.[name];
  if (typeof value === "string") return [value];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}
const oneOf = (req: Request, name: string): string | undefined => valuesOf(req, name)[0];

async function rejectPost(req: Request, res: Response, frame: Frame): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const item = plainId(oneOf(req, "item"));
  const reason = oneOf(req, "reason") ?? "";
  if (item === null) return render(req, res, frame, bare(frame, "refused", W.gone), 404);
  // The words that say it (its label and its adder) come from the queue as it stands, before the rejection takes the item out of it.
  const before = await readQueue(req, res, frame);
  if (before === undefined) return;
  const row = before.rows.find((r) => r.itemId === item);
  const reply = await ask(conduit, { method: "POST", path: v1("submissions", item, "reject"), json: { reason } });
  if (reply?.status === 200) {
    req.session.reviewSaid = { datasetId, lines: [W.rejected(row?.label ?? "The item", row?.addedByName ?? "")] };
    res.redirect(303, listHref(datasetId));
    return;
  }
  const { code } = refusalOf(reply);
  if (reply !== undefined && reply.status === 422 && (code === "words_required" || code === "too_long")) {
    const problem = code === "words_required" ? W.reasonRequired : W.reasonTooLong;
    if (row !== undefined) return showReject(req, res, frame, row, { problem, typed: reason.slice(0, 2001), status: 422 });
    return showList(req, res, frame, { problem, status: 422 });
  }
  const refusal = refusalWordsOf(reply, W.doneWhat);
  if (refusal !== null) {
    if (refusal.status === 401 || refusal.status === 403) return render(req, res, frame, bare(frame, "refused", refusal.words), refusal.status);
    return showList(req, res, frame, { problem: refusal.words, status: refusal.status });
  }
  // Not answered, or the route failed: it may have been done.
  await showList(req, res, frame, { problem: W.rejectUnanswered, status: 502 });
}

async function mergePost(req: Request, res: Response, frame: Frame, dry: boolean): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const from = plainId(oneOf(req, "from"));
  const chosen: { id: string; token: string }[] = [];
  let short = 0;
  for (const id of new Set(valuesOf(req, "item"))) {
    const token = oneOf(req, `content:${id}`);
    if (plainId(id) !== null && token !== undefined) chosen.push({ id, token });
    else short += 1;
  }
  const ticked = new Set(chosen.map((c) => c.id));
  if (from === null || chosen.length === 0) return showList(req, res, frame, { problem: W.nothingChosen, status: 400, ticked });
  // A ticked item that came without what the queue showed of it (a hand-made post): the whole post is refused in words, never
  // merged without it (the FC11 clearance's S4; rule 2).
  if (short > 0) return showList(req, res, frame, { problem: W.notUnderstood, status: 400, ticked });
  // More than the route takes in one call: said with the figure, the ticks kept, nothing sent (rule 2: never a silent cut).
  if (chosen.length > MERGE_MAX) return showList(req, res, frame, { problem: W.tooMany(chosen.length), status: 422, ticked });
  const reply = await ask(conduit, {
    method: "POST",
    path: v1("submissions", "merge"),
    json: { case_id: from, items: chosen.map((c) => ({ item_id: c.id, content: c.token })), confirm: !dry },
  });
  const answer = reply !== undefined && reply.status === (dry ? 200 : 201) ? mergeAnswerOf(reply.json) : undefined;
  if (answer !== undefined && answer.dryRun === dry) {
    if (!dry) {
      req.session.reviewSaid = { datasetId, lines: [W.merged(chosen.length, answer.datasetName, answer.loadId)] };
      res.redirect(303, listHref(datasetId));
      return;
    }
    drawDry(req, res, frame, answer, from, chosen);
    return;
  }
  const refusal = refusalWordsOf(reply, W.doneWhat);
  if (refusal !== null) {
    if (refusal.status === 401 || (refusal.status === 403 && refusal.words === W.needsRight)) return render(req, res, frame, bare(frame, "refused", refusal.words), refusal.status);
    return showList(req, res, frame, { problem: refusal.words, status: refusal.status, ticked });
  }
  // Not answered, failed, or not the route's: a dry run changed nothing; a merge may have happened.
  await showList(req, res, frame, { problem: dry ? W.dryUnanswered : W.mergeUnanswered, status: 502, ticked });
}

function drawDry(req: Request, res: Response, frame: Frame, a: MergeAnswer, from: string, chosen: { id: string; token: string }[]): void {
  const types =
    a.newTypes.length === 0
      ? W.noNewTypes
      : `${a.newTypes.join(", ")}${a.modelFrom !== null && a.modelTo !== null ? ` (${W.modelVersion(a.modelFrom, a.modelTo)})` : ""}`;
  render(req, res, frame, {
    ...bare(frame, "dry"),
    dry: {
      into: a.datasetName,
      rows: [
        { key: W.newTypes, value: types },
        { key: W.items, value: String(a.nodes) },
        { key: W.links, value: String(a.links) },
        { key: W.pictures, value: String(a.pictures) },
      ],
      note: a.newTypes.length > 0 ? W.revertNote : null,
      from,
      items: chosen,
      mergeLabel: W.mergeButton(chosen.length),
    },
  });
}

async function reviewPost(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, { path: PATH, place: "runs", dataset: oneOf(req, "dataset") });
  if (frame === "sent") return;
  if (!askable(req, res, frame)) return;
  const action = oneOf(req, "action");
  if (action === "reject") return rejectPost(req, res, frame);
  if (action === "dry-run" || action === "merge") return mergePost(req, res, frame, action === "dry-run");
  await showList(req, res, frame, { problem: W.notUnderstood, status: 400 });
}

export const studioReviewSubmitted: PageModule = {
  id: "studio-review-submitted",
  path: "/studio/review-submitted",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  // A merge form carries each chosen item's id and content token: up to the route's 500 items, well over the usual 32 KiB.
  formBytes: 256 * 1024,
  // Two fields a chosen item (its id and its token) and a few of the form's own: one more than the route takes is still read, and said.
  formFields: 2 * (MERGE_MAX + 1) + 16,
  // Past either limit the post is not read at all: what the page can take is said, never the bare "not understood" (RV16).
  formTooLarge: { title: W.tooManyTitle, message: W.tooManyToRead },
  handler: async (req, res) => {
    if (req.method === "POST") await reviewPost(req, res);
    else await reviewGet(req, res);
  },
};
