/**
 * A fixture Conduit for the Submitted data tab (FC11 step 3b; R94): the case's own read, the reader's case list (their level), the case's
 * submitted list, *Verify*, `GET /v1/me` and `GET /v1/me/rights`, each answered as the real route answers it, in its order, and refusing
 * what it refuses (rule 15: a fixture models the refusals, not only the grants):
 *
 *  - every route: no bearer, or one no reader holds, is a 401;
 *  - the case's read and its list: a case the reader holds no level on is the 404 `investigation_not_found`, as the gate answers;
 *  - the list: `investigate` asked (a 403 `right_required` naming it), and only the rows the reader may read (rule 3: a row marked above
 *    their clearance is not sent, as the store's query and the graph read leave it out);
 *  - *Verify* (`POST …/submissions/{item}/verify`): `verify_submitted` first (403 `right_required`), then the Editor level (the case's
 *    gate: 403 for a Viewer), then the item as the reader may read it (404 `submission_not_found`, word for word for a missing one and a
 *    hidden one), then the content token (409 `changed_since_read`), then the store's rules: the adder never (409 `own_item`), only from
 *    Added (409 `wrong_state`), a comment required (422 `words_required`) and at most 2,000 characters (422 `too_long`).
 *
 * A test may answer a read itself (`*_answer`) or leave it unanswered (`no_answer`).
 */
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface SubmittedReader {
  token: string;
  account: string;
  unit: string;
  rights: string[];
  /** The reader's level on each case, by id; a case not named is one they hold no level on. */
  levels: Record<string, "viewer" | "editor" | "author">;
  /** The highest marking they may read: 0 OFFICIAL, 1 OFFICIAL-SENSITIVE. */
  clearance: number;
}

export interface SubmittedRow {
  item_id: string;
  kind: string;
  state: "added" | "verified" | "merged";
  label: string;
  type: string;
  added_by: string;
  added_by_name: string;
  added_at: string;
  verified_by?: string | null;
  verified_by_name?: string | null;
  verified_at?: string | null;
  verified_comment?: string | null;
  rejected_by?: string | null;
  rejected_by_name?: string | null;
  rejected_reason?: string | null;
  merged_by?: string | null;
  merged_by_name?: string | null;
  merged_at?: string | null;
  content: string;
  /** For the fixture alone: the row's marking (0 or 1); never sent. */
  marking?: number;
}

export interface SubmittedCase {
  id: string;
  name: string;
  owning_unit: string;
  rows: SubmittedRow[];
}

export interface Canned {
  status: number;
  body: unknown;
}

export interface SubmittedConduitOptions {
  readers: SubmittedReader[];
  cases: SubmittedCase[];
  list_answer?: Canned;
  verify_answer?: Canned;
  no_answer?: "list" | "verify";
}

export interface Call {
  method: string;
  url: string;
  body: string;
}

export interface SubmittedConduit {
  url: string;
  calls: Call[];
  options: SubmittedConduitOptions;
  stop: () => Promise<void>;
}

export const MISSING = { error: "submission_not_found", message: "There is no such submitted item." };
const COMMENT_MAX = 2000;
const right = (name: string): Canned => ({ status: 403, body: { detail: { error: "right_required", right: name } } });

/** A row as the route sends it: every field but the fixture's own marking. */
function sent(row: SubmittedRow, caseId: string): Record<string, unknown> {
  const { marking: _m, ...rest } = row;
  return { case_id: caseId, dataset_id: "ds-quay", verified_by: null, verified_by_name: null, verified_at: null, verified_comment: null,
           rejected_by: null, rejected_by_name: null, rejected_at: null, rejected_reason: null, merged_by: null, merged_by_name: null,
           merged_at: null, ...rest };  // prettier-ignore
}

export async function submittedConduit(options: SubmittedConduitOptions): Promise<SubmittedConduit> {
  const calls: Call[] = [];
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const parts: Buffer[] = [];
    req.on("data", (chunk: Buffer) => parts.push(chunk));
    req.on("end", () => {
      const url = req.url ?? "/";
      const body = Buffer.concat(parts).toString("utf8");
      calls.push({ method: req.method ?? "", url, body });
      answer(req, res, url.split("?")[0] ?? "", body);
    });
  });
  const answer = (req: IncomingMessage, res: ServerResponse, path: string, raw: string): void => {
    const send = (status: number, payload: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(payload));
    };
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" });
    const method = req.method ?? "GET";
    const held = (id: string): SubmittedCase | undefined =>
      options.cases.find((c) => c.id === id && c.owning_unit === reader.unit && reader.levels[c.id] !== undefined);
    if (path === "/v1/me" && method === "GET") return send(200, { id: reader.account, org_unit: reader.unit, clearance: "OFFICIAL", roles: [] });
    if (path === "/v1/me/rights" && method === "GET") return send(200, { rights: [...reader.rights].sort() });
    if (path === "/v1/investigations" && method === "GET") {
      return send(200, options.cases.filter((c) => held(c.id) !== undefined).map((c) => ({
        id: c.id, name: c.name, level: reader.levels[c.id], created_at: "2026-11-02T09:00:00Z", created_by: "acct-maker",
        domains: [], tab_hidden: false, datasets: ["Quay ledger"], dataset_ids: ["ds-quay"],
      })));  // prettier-ignore
    }
    const caseRead = /^\/v1\/investigations\/([^/]+)$/.exec(path);
    if (caseRead && method === "GET") {
      const found = held(caseRead[1] as string);
      if (!found) return send(404, { detail: { error: "investigation_not_found" } });
      return send(200, { id: found.id, name: found.name, created_at: "2026-11-02T09:00:00Z", created_by: "acct-maker", owning_unit: found.owning_unit, domains: [] });
    }
    const list = /^\/v1\/investigations\/([^/]+)\/submissions$/.exec(path);
    if (list && method === "GET") {
      if (options.no_answer === "list") return void req.socket.destroy();
      if (!reader.rights.includes("investigate")) return send(right("investigate").status, right("investigate").body);
      const found = held(list[1] as string);
      if (!found) return send(404, { detail: { error: "investigation_not_found" } });
      if (options.list_answer) return send(options.list_answer.status, options.list_answer.body);
      return send(200, found.rows.filter((r) => (r.marking ?? 0) <= reader.clearance).map((r) => sent(r, found.id)));
    }
    const verify = /^\/v1\/investigations\/([^/]+)\/submissions\/([^/]+)\/verify$/.exec(path);
    if (verify && method === "POST") {
      if (options.no_answer === "verify") return void req.socket.destroy();
      // `_VERIFIES`, in its order: verify_submitted, then investigate, each `require_right`'s 403 before the case is looked for.
      if (!reader.rights.includes("verify_submitted")) return send(right("verify_submitted").status, right("verify_submitted").body);
      if (!reader.rights.includes("investigate")) return send(right("investigate").status, right("investigate").body);
      const found = held(verify[1] as string);
      if (!found) return send(404, { detail: { error: "investigation_not_found" } });
      // `_authorize`'s Editor gate: a 403 whose detail is the InsufficientAccessError's words, a string with no code.
      if (reader.levels[found.id] === "viewer") return send(403, { detail: "editor access is needed on this case; this account has viewer" });
      if (options.verify_answer) return send(options.verify_answer.status, options.verify_answer.body);
      const row = found.rows.find((r) => r.item_id === verify[2] && (r.marking ?? 0) <= reader.clearance);
      if (!row) return send(404, { detail: MISSING });
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return send(422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
      }
      const { comment, content } = parsed;
      if (typeof comment !== "string" || typeof content !== "string" || Object.keys(parsed).some((k) => k !== "comment" && k !== "content")) {
        return send(422, { detail: [{ type: "missing", loc: ["body"], msg: "Field required" }] });
      }
      if (content !== row.content) return send(409, { detail: { error: "changed_since_read", message: "This item has changed since you opened it: read it again before verifying it." } });
      if (row.added_by === reader.account) return send(409, { detail: { error: "own_item", message: "You added this item, so another person must verify it." } });
      if (row.state !== "added") return send(409, { detail: { error: "wrong_state", message: "This item is not waiting to be verified. Someone may have acted on it already." } });
      const words = comment.trim();
      if (words === "") return send(422, { detail: { error: "words_required", message: "Say why the item is right: a comment is required." } });
      if (words.length > COMMENT_MAX) return send(422, { detail: { error: "too_long", message: `A comment is at most ${COMMENT_MAX} characters.` } });
      Object.assign(row, { state: "verified", verified_by: reader.account, verified_by_name: reader.account, verified_at: "2026-12-07T10:00:00Z",
                           verified_comment: words, rejected_by: null, rejected_by_name: null, rejected_reason: null });  // prettier-ignore
      return send(200, sent(row, found.id));
    }
    if (path.startsWith("/v1/")) return send(404, { detail: "Not Found" });
    return send(404, { detail: "Not Found" });
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, calls, options, stop: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}
