/**
 * A fixture Conduit for Review submitted data (FC11 step 4; R94; scenario RS): the Studio pages' fake Conduit (`test/support/fakeConduit.ts`,
 * which answers the frame's reads and refuses what the real one refuses) with the three routes of Load data's queue put in front of it,
 * each answered as `services/api/app.py` and `submitted_merge.py` answer it, in their order, and refusing what they refuse (rule 15: a
 * fixture models the refusals, not only the grants). Every other path goes through to the fake, unchanged.
 *
 *   GET  /v1/submissions/queue          `submissions_queue_route`
 *   POST /v1/submissions/{item}/reject  `reject_queued_submission_route`
 *   POST /v1/submissions/merge          `merge_submitted_route`
 *
 * Each route, first: no bearer or an unknown one is a 401, then the right `merge_submitted` (`require_right`, a dependency that runs
 * before the body is read): 403 `{"detail": {"error": "right_required", "right": "merge_submitted"}}` (no message, as the dependency has
 * none). Then:
 *
 *  - the queue: the verified items of the caller's own cases that they may read (rule 3: a row marked above their clearance is not
 *    sent), each as `SubmissionView` with FC11's names, `own`, `waits_for` and `content`, in the order of `(verified_at, item_id)`;
 *  - reject: the body (`RejectSubmissionBody`: a string `reason`, at most 4,000 characters; a field more is ignored, as pydantic's default
 *    does), then the item as the queue reads it (404 `submission_not_found`, word for word for a missing one, one not Verified and a
 *    hidden one), then the store's rules: the adder never (409 `own_item`; the verifier may), one merged never (409 `wrong_state`), a
 *    reason required (422 `words_required`) and at most 2,000 characters once its white space is made single (422 `too_long`). It
 *    answers the rejected item as `_submission_view` does: with no label, type or name (only the queue's own rows carry them);
 *  - merge: the body (`MergeSubmittedBody`, `extra="forbid"`, `items` 1 to 500, each `item_id` and `content` of at most 200), the case
 *    as the merger reads it and each item as the queue reads it (404, alike), a content token as read (409 `changed_since_read`), then
 *    `merge_submitted`'s own order: the two-person rule (409 `own_item`, saying which of the two), the dataset's Authors alone (403
 *    `not_an_author`), a new type's rights (403 `right_required` naming `accept_types`, then `edit_target_model`), a live model (409
 *    `no_live_model`), no draft open (409 `draft_open`), a link of a pending new type chosen without it (422 `type_waits`), a link
 *    whose end goes not with it (422 `link_waits`; seeded on a row as `blocked`). A dry run (`confirm` false) writes nothing; a merge
 *    (201) claims each item, writes one load for its elements and, for new types, makes the next model version live.
 *
 * The words of each refusal are `submitted_merge.py`'s and `submissions.py`'s, copied so that a change there is a change here.
 * Synthetic throughout (rule 9).
 */
import { createServer, request } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";

import type { FakeConduit, Person, Seen } from "../support/fakeConduit.js";
import { fakeConduit } from "../support/fakeConduit.js";

export interface QueueRow {
  item_id: string;
  kind: "node" | "link" | "picture" | "type_proposal";
  state?: "verified" | "added" | "merged";
  case_id: string;
  case_name: string;
  dataset_id: string;
  label: string;
  type: string;
  added_by: string;
  added_by_name: string;
  added_at?: string;
  verified_by: string;
  verified_by_name: string;
  verified_at?: string;
  verified_comment: string;
  content: string;
  waits_for?: string | null;
  /** For the fixture alone: the row's marking (0 or 1); never sent. */
  marking?: number;
  /** For the fixture alone: the refusal a merge of this row gives (a link whose end does not go with it, say). */
  blocked?: { status: number; error: string; message: string };
  /** What a rejection of it said, once rejected. */
  rejected_reason?: string | null;
}

export interface ReviewSeed {
  rows: QueueRow[];
  /** Whether the reader is one of the dataset's Authors (`is_author_of`). */
  author?: boolean;
  /** Each dataset's name, by id. */
  datasets?: Record<string, string>;
  /** The live model's version; none when null. */
  live?: number | null;
  /** A draft of the dataset's model is open. */
  draftOpen?: boolean;
  /** The highest marking they may read: 0 OFFICIAL, 1 OFFICIAL-SENSITIVE. */
  clearance?: number;
  /** The load a merge of elements writes. */
  loadId?: string;
}

const SEEDS = new WeakMap<Person, ReviewSeed>();
export function seedReview(person: Person, seed: ReviewSeed): ReviewSeed {
  SEEDS.set(person, seed);
  return seed;
}
export const rowsHeld = (person: Person): QueueRow[] => SEEDS.get(person)?.rows ?? [];

/** The words of the store and of `merge_submitted`, as they are there. */
export const ROUTE_WORDS = {
  missing: { error: "submission_not_found", message: "There is no such submitted item." },
  rejectOwn: "You added this item, so another person must decide whether to reject it.",
  rejectMerged: "This item has been merged, so it can no longer be rejected.",
  rejectNeedsWords: "Say why the item is rejected: a reason is required.",
  tooLong: "Keep it to 2,000 characters or fewer.",
  changed: "An item has changed since you read the queue: read it again before merging it.",
  mergeOwnAdded: "You added this item, so another person must merge it.",
  mergeOwnVerified: "You verified this item, so a third person must merge it.",
  notAnAuthor: "Only one of the dataset's Authors can merge into it.",
  needsTypeRight: "Merging a new type needs the right to add a new type to the dataset's model, which you do not hold.",
  needsLiveRight: "Merging a new type needs the right to make a version of the dataset's model live, which you do not hold.",
  noLive: (dataset: string): string =>
    `${dataset} has no live model yet: make its first version live on the Model tab before merging a new type into it.`,
  draftOpen: (dataset: string): string =>
    `${dataset}'s model has a draft open: make it live or discard it on the Model tab first, so that this merge makes live only its own new types.`,
  typeWaits: (label: string, type: string): string =>
    `${label} waits for its new type, ${type}, to be verified and merged with it: new types come first.`,
};

const COMMENT_MAX = 2000;
const RIGHT = "merge_submitted";

const send = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};
const pydantic = (res: ServerResponse, loc: (string | number)[], type: string, msg: string): true => send(res, 422, { detail: [{ type, loc, msg }] });

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const parts: Buffer[] = [];
    req.on("data", (chunk: Buffer) => parts.push(chunk));
    req.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
  });
}

/** One row as the queue route sends it: every field of `SubmissionView`, none of the fixture's own. */
function sent(row: QueueRow, me: string): Record<string, unknown> {
  return {
    item_id: row.item_id,
    kind: row.kind,
    case_id: row.case_id,
    dataset_id: row.dataset_id,
    state: "verified",
    added_by: row.added_by,
    added_at: row.added_at ?? "2026-12-07T09:41:00Z",
    verified_by: row.verified_by,
    verified_at: row.verified_at ?? "2026-12-07T10:00:00Z",
    verified_comment: row.verified_comment,
    rejected_by: null,
    rejected_at: null,
    rejected_reason: null,
    merged_by: null,
    content: row.content,
    merged_at: null,
    label: row.label,
    type: row.type,
    added_by_name: row.added_by_name,
    verified_by_name: row.verified_by_name,
    rejected_by_name: null,
    merged_by_name: null,
    case_name: row.case_name,
    own: row.added_by === me || row.verified_by === me,
    waits_for: row.waits_for ?? null,
  };
}

const sortedByVerified = (a: QueueRow, b: QueueRow): number =>
  `${a.verified_at ?? "2026-12-07T10:00:00Z"}|${a.item_id}`.localeCompare(`${b.verified_at ?? "2026-12-07T10:00:00Z"}|${b.item_id}`);

/** Puts the three routes in front of the Studio pages' fake Conduit: the `conduit` a world option takes. */
export async function reviewSubmittedConduit(people: Person[]): Promise<FakeConduit> {
  const fake = await fakeConduit(people);
  const server = createServer((req, res) => {
    void handle(req, res).catch(() => res.destroy());
  });

  const forward = (req: IncomingMessage, res: ServerResponse, body: string): void => {
    const upstream = new URL(fake.url);
    const out = request(
      { host: upstream.hostname, port: upstream.port, method: req.method, path: req.url, headers: { ...req.headers, host: upstream.host }, agent: false },
      (back) => {
        res.writeHead(back.statusCode ?? 502, back.headers);
        back.pipe(res);
      },
    );
    out.on("error", () => res.destroy());
    out.end(body);
  };

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const target = new URL(req.url ?? "/", "http://conduit.test");
    const path = target.pathname;
    const method = req.method ?? "GET";
    const body = await readBody(req);
    const mine = path === "/v1/submissions/queue" || path === "/v1/submissions/merge" || /^\/v1\/submissions\/[^/]+\/reject$/.test(path);
    if (!mine) return forward(req, res, body);
    const seen: Seen = { method, url: req.url ?? "", path, query: target.searchParams, headers: req.headers, rawHeaders: req.rawHeaders, body };
    fake.calls.push(seen);
    const header = req.headers["authorization"];
    const bearer = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const person = bearer === undefined ? undefined : fake.people.get(bearer);
    if (person === undefined) {
      send(res, 401, { detail: "Not authenticated" });
      return;
    }
    const planted = fake.planted.get(path);
    if (planted !== undefined) {
      if (planted === "dropped") res.destroy();
      else send(res, planted.status, planted.body);
      return;
    }
    const isMerge = path === "/v1/submissions/merge";
    const isQueue = path === "/v1/submissions/queue";
    if ((isQueue && method !== "GET") || (!isQueue && method !== "POST")) {
      send(res, 405, { detail: "Method Not Allowed" });
      return;
    }
    // 1. The right, a dependency: before the body, and before anything is looked for.
    if (!person.rights.includes(RIGHT)) {
      send(res, 403, { detail: { error: "right_required", right: RIGHT } });
      return;
    }
    const seed = SEEDS.get(person) ?? { rows: [] };
    const me = person.id ?? "analyst-1";
    const clearance = seed.clearance ?? 0;
    const cases = new Set(person.cases.map((c) => c.id));
    const readable = (row: QueueRow): boolean => (row.state ?? "verified") === "verified" && cases.has(row.case_id) && (row.marking ?? 0) <= clearance;
    const queue = (): QueueRow[] => seed.rows.filter(readable).sort(sortedByVerified);
    if (isQueue) {
      send(res, 200, queue().map((row) => sent(row, me)));
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      pydantic(res, ["body"], "json_invalid", "JSON decode error");
      return;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      pydantic(res, ["body"], "model_attributes_type", "Input should be a valid dictionary or object to extract fields from");
      return;
    }
    const fields = parsed as Record<string, unknown>;
    if (!isMerge) {
      // 2. The reject body: a string `reason`, at most 4,000 characters; another field is ignored.
      const reason = fields["reason"];
      if (reason === undefined) return void pydantic(res, ["body", "reason"], "missing", "Field required");
      if (typeof reason !== "string") return void pydantic(res, ["body", "reason"], "string_type", "Input should be a valid string");
      if (reason.length > 4000) return void pydantic(res, ["body", "reason"], "string_too_long", "String should have at most 4000 characters");
      // 3. The item as the queue reads it.
      const id = decodeURIComponent(path.split("/")[3] as string);
      const row = queue().find((r) => r.item_id === id);
      if (row === undefined) return void send(res, 404, { detail: ROUTE_WORDS.missing });
      // 4. The store: `_check_reject`, then `_words`.
      if (row.added_by === me) return void send(res, 409, { detail: { error: "own_item", message: ROUTE_WORDS.rejectOwn } });
      const words = reason.split(/\s+/).filter((w) => w !== "").join(" ");
      if (words === "") return void send(res, 422, { detail: { error: "words_required", message: ROUTE_WORDS.rejectNeedsWords } });
      if (words.length > COMMENT_MAX) return void send(res, 422, { detail: { error: "too_long", message: ROUTE_WORDS.tooLong } });
      row.state = "added";
      row.rejected_reason = words;
      send(res, 200, {
        item_id: row.item_id, kind: row.kind, case_id: row.case_id, dataset_id: row.dataset_id, state: "added", added_by: row.added_by,
        added_at: row.added_at ?? "2026-12-07T09:41:00Z", verified_by: null, verified_at: null, verified_comment: null, rejected_by: me,
        rejected_at: "2026-12-07T11:00:00Z", rejected_reason: words, merged_by: null, content: row.content, merged_at: null, label: "",
        type: "", added_by_name: "", verified_by_name: null, rejected_by_name: null, merged_by_name: null, case_name: "", own: false,
        waits_for: null,
      }); // prettier-ignore
      return;
    }
    // 2. The merge body (`MergeSubmittedBody`, `extra="forbid"`).
    const extra = Object.keys(fields).find((k) => !["case_id", "items", "confirm"].includes(k));
    if (extra !== undefined) return void pydantic(res, ["body", extra], "extra_forbidden", "Extra inputs are not permitted");
    const caseId = fields["case_id"];
    if (caseId === undefined) return void pydantic(res, ["body", "case_id"], "missing", "Field required");
    if (typeof caseId !== "string") return void pydantic(res, ["body", "case_id"], "string_type", "Input should be a valid string");
    if (caseId.length < 1) return void pydantic(res, ["body", "case_id"], "string_too_short", "String should have at least 1 character");
    if (caseId.length > 200) return void pydantic(res, ["body", "case_id"], "string_too_long", "String should have at most 200 characters");
    const items = fields["items"];
    if (items === undefined) return void pydantic(res, ["body", "items"], "missing", "Field required");
    if (!Array.isArray(items)) return void pydantic(res, ["body", "items"], "list_type", "Input should be a valid list");
    if (items.length < 1) return void pydantic(res, ["body", "items"], "too_short", "List should have at least 1 item after validation, not 0");
    if (items.length > 500) return void pydantic(res, ["body", "items"], "too_long", "List should have at most 500 items after validation");
    const chosen: { item_id: string; content: string }[] = [];
    for (const [i, raw] of items.entries()) {
      if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return void pydantic(res, ["body", "items", i], "model_attributes_type", "Input should be a valid dictionary or object to extract fields from");
      const one = raw as Record<string, unknown>;
      const stray = Object.keys(one).find((k) => k !== "item_id" && k !== "content");
      if (stray !== undefined) return void pydantic(res, ["body", "items", i, stray], "extra_forbidden", "Extra inputs are not permitted");
      if (typeof one["item_id"] !== "string") return void pydantic(res, ["body", "items", i, "item_id"], one["item_id"] === undefined ? "missing" : "string_type", "Field required");
      if (one["item_id"].length < 1 || one["item_id"].length > 200) return void pydantic(res, ["body", "items", i, "item_id"], "string_too_long", "String should have between 1 and 200 characters");
      if (typeof one["content"] !== "string") return void pydantic(res, ["body", "items", i, "content"], one["content"] === undefined ? "missing" : "string_type", "Field required");
      if (one["content"].length > 200) return void pydantic(res, ["body", "items", i, "content"], "string_too_long", "String should have at most 200 characters");
      chosen.push({ item_id: one["item_id"], content: one["content"] });
    }
    const confirm = fields["confirm"] ?? false;
    if (typeof confirm !== "boolean") return void pydantic(res, ["body", "confirm"], "bool_type", "Input should be a valid boolean");
    // 3. The case as the merger reads it, and each item as the queue reads it: a missing, hidden or not Verified one is the same 404.
    const ids = [...new Set(chosen.map((c) => c.item_id))];
    const held = queue().filter((r) => r.case_id === caseId);
    if (!cases.has(caseId) || ids.some((id) => !held.some((r) => r.item_id === id))) return void send(res, 404, { detail: ROUTE_WORDS.missing });
    const rows = ids.map((id) => held.find((r) => r.item_id === id) as QueueRow);
    // 4. The content as read.
    if (chosen.some((c) => c.content !== (held.find((r) => r.item_id === c.item_id) as QueueRow).content)) {
      return void send(res, 409, { detail: { error: "changed_since_read", message: ROUTE_WORDS.changed } });
    }
    // 5. `merge_submitted`: the two-person rule first.
    for (const row of rows) {
      if (row.added_by === me || row.verified_by === me) {
        return void send(res, 409, { detail: { error: "own_item", message: row.added_by === me ? ROUTE_WORDS.mergeOwnAdded : ROUTE_WORDS.mergeOwnVerified } });
      }
    }
    const datasetId = rows[0]?.dataset_id ?? "";
    const datasetName = seed.datasets?.[datasetId] ?? "the dataset";
    if (seed.author === false) return void send(res, 403, { detail: { error: "not_an_author", message: ROUTE_WORDS.notAnAuthor } });
    const types = rows.filter((r) => r.kind === "type_proposal");
    const elements = rows.filter((r) => r.kind !== "type_proposal");
    let modelFrom: number | null = null;
    if (types.length > 0) {
      if (!person.rights.includes("accept_types")) return void send(res, 403, { detail: { error: "right_required", message: ROUTE_WORDS.needsTypeRight, right: "accept_types" } });
      if (!person.rights.includes("edit_target_model")) return void send(res, 403, { detail: { error: "right_required", message: ROUTE_WORDS.needsLiveRight, right: "edit_target_model" } });
      if ((seed.live ?? null) === null) return void send(res, 409, { detail: { error: "no_live_model", message: ROUTE_WORDS.noLive(datasetName) } });
      if (seed.draftOpen === true) return void send(res, 409, { detail: { error: "draft_open", message: ROUTE_WORDS.draftOpen(datasetName) } });
      modelFrom = seed.live as number;
    }
    // A link of a new type that is still waiting, chosen without it, and a link whose end goes not with it: each seeded on its row.
    for (const row of elements) {
      if (row.blocked !== undefined) return void send(res, row.blocked.status, { detail: { error: row.blocked.error, message: row.blocked.message } });
    }
    const nodes = elements.filter((r) => r.kind === "node").length;
    const pictures = elements.filter((r) => r.kind === "picture").length;
    const links = elements.length - nodes - pictures;
    const outcome = {
      dry_run: !confirm,
      case_id: caseId,
      dataset_id: datasetId,
      dataset_name: datasetName,
      nodes,
      links,
      pictures,
      new_types: types.map((r) => r.label),
      model_from: modelFrom,
      model_to: modelFrom === null ? null : modelFrom + 1,
      load_id: null as string | null,
      promotion_id: null as string | null,
    };
    if (!confirm) return void send(res, 200, outcome);
    for (const row of rows) row.state = "merged";
    if (modelFrom !== null) seed.live = modelFrom + 1;
    if (elements.length > 0) {
      outcome.load_id = seed.loadId ?? "L-0457";
      outcome.promotion_id = "p-merge-1";
    }
    send(res, 201, outcome);
  };

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  const stopFake = fake.stop;
  return {
    ...fake,
    url: `http://127.0.0.1:${port}`,
    stop: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await stopFake();
    },
  };
}
