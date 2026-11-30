/**
 * A fixture Conduit for an entity's own picture on the live graph (slice GG2h1; ADR-105; scenario GW126 to GW139): the four picture
 * routes and the handling scheme, as `services/api/app.py` serves them. It RECORDS every call and REFUSES what the real routes refuse, in
 * their order (rule 15's second example: a fixture that only grants proves the page agrees with our hopes). Synthetic throughout (rule 9).
 *
 * `PUT /v1/investigations/{id}/nodes/{node}/picture` (`set_entity_picture_route`):
 *  - the router: the path serves GET, PUT and DELETE (405 otherwise); then the bearer: none 401 `Not authenticated`, one it does not know
 *    401 with the resolver's reason;
 *  - the route-level right (`require_right(Right.EDIT_GRAPH)`): 403 `{"detail": {"error": "right_required", "right": "edit_graph"}}`;
 *  - the case's Editor gate (`InvestigationEditorDep`): another case, or one the reader holds no level on, 404 `investigation_not_found`;
 *    a Viewer 403 with the denial's words as `detail`;
 *  - the query (`name`, `classification`, `legal_basis`, each `min_length=1`): 422 with FastAPI's `detail` list;
 *  - in the handler, **before the body is read**: a declared length over the limit 413; a bad name 400 and a type not allowed 415
 *    (`validate_upload_name` with `PICTURE_EXTENSIONS`, png, jpg, jpeg, gif and webp, so an SVG is 415); a marking of the scheme above the
 *    deployment's highest 422 `above_the_deployments_highest_marking` (ADR-148 decision 10); then a stream past the limit 413;
 *  - the service: a node not in the case 404 `node_not_found`; a marking the uploader could not read 422 `upload_refused`;
 *  - kept: the picture replaces the one the reader could see (the old one is kept, unseen), the Document and its `DEPICTS` link are pushed
 *    on the stream, and the answer is `{document_id, deltas}`.
 * The refusals before the body are answered at once, the rest of the body read and dropped, as the real server does; each upload records
 * how many bytes had arrived when it was answered (`answeredAt`), so a fixture that read the body first is seen.
 * `DELETE` (`remove_entity_picture_route`): the same right and gate; no picture the reader can see 404 `picture_not_found`; else the link is
 * taken off the stream. `POST …/pictures` and `GET …/nodes/{node}/picture`: `require_right(Right.INVESTIGATE)` and the Viewer gate; **only
 * the pictures the reader may see** are answered (a picture marked above them is as none: the file is 404 `picture_not_found`).
 * `GET /v1/handling-scheme`: the scheme, lowest first, to any signed-in reader.
 */
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

export type PictureLevel = "viewer" | "editor" | "author";

export interface PictureReader {
  token: string;
  level?: PictureLevel;
  rights: string[];
  /** The highest marking they may read, as a place in `SCHEME`. */
  clearance: number;
}

export interface HeldPicture {
  documentId: string;
  marking: number;
  bytes: Buffer;
  type: string;
  /** Kept, no longer shown: a picture replaced or removed (ADR-105). */
  kept?: boolean;
}

export interface PictureWorld {
  /** Each item's pictures, newest last. */
  pictures: Record<string, HeldPicture[]>;
  /** The items in the case (a node not among them is 404 `node_not_found`). */
  nodes: string[];
  /** The Conduit's own upload limit; absent, 512 MiB. */
  maxUploadBytes?: number;
}

export interface PictureCall {
  method: string;
  url: string;
  headers: IncomingMessage["headers"];
  query: URLSearchParams;
  status: number;
  /** For an upload, how many bytes of the body had arrived when it was answered. */
  answeredAt?: number;
  bytes: number;
}

export const SCHEME = ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET", "TOP SECRET"];
export const CEILING = "SECRET";
export const CEILING_WORDS = "This deployment holds nothing marked above SECRET, so the import was not made.";
export const LIMIT_WORDS = "That file is larger than the upload limit.";
export const TYPE_WORDS = "That type of file cannot be uploaded.";
export const BAD_NAME_WORDS = "That file name cannot be used. Use a plain name of up to 200 characters, with no folders, and not starting with a dot.";
export const LEVEL_TOO_LOW = "this needs the editor level on the case";
const PICTURE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

const NODE_ROUTE = /^\/v1\/investigations\/([^/]+)\/nodes\/([^/]+)\/picture$/;
const BATCH_ROUTE = /^\/v1\/investigations\/([^/]+)\/pictures$/;

/** Whether the picture fixture answers this path. */
export function isPicturePath(path: string): boolean {
  return NODE_ROUTE.test(path) || BATCH_ROUTE.test(path) || path === "/v1/handling-scheme";
}

export function picturesFixture(options: { caseId: string; readers: PictureReader[]; world: PictureWorld; push?: (frame: Record<string, unknown>) => void }) {
  const calls: PictureCall[] = [];
  const { world } = options;
  const limit = (): number => world.maxUploadBytes ?? 512 * 1024 * 1024;
  const json = (res: ServerResponse, status: number, body: unknown): void => {
    if (res.headersSent) return;
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
  };
  const seen = (reader: PictureReader, nodeId: string): HeldPicture | undefined =>
    [...(world.pictures[nodeId] ?? [])].reverse().find((p) => !p.kept && p.marking <= reader.clearance);
  let counter = 0;

  /** Answers one request; the body is read here (an upload's is counted, and its first 4 MB kept). */
  const handle = (req: IncomingMessage, res: ServerResponse): void => {
    const url = req.url ?? "/";
    const path = decodeURIComponent(url.split("?")[0] ?? "");
    const query = new URLSearchParams(url.split("?")[1] ?? "");
    const call: PictureCall = { method: req.method ?? "", url, headers: req.headers, query, status: 0, bytes: 0 };
    calls.push(call);
    const parts: Buffer[] = [];
    let answered = false;
    const answer = (status: number, body: unknown): void => {
      if (answered) return;
      answered = true;
      call.status = status;
      call.answeredAt = call.bytes;
      json(res, status, body);
    };
    let afterBody: (() => void) | null = null;
    req.on("data", (chunk: Buffer) => {
      call.bytes += chunk.length;
      if (!answered && call.bytes <= 4 * 1024 * 1024) parts.push(chunk);
    });
    req.on("end", () => {
      if (afterBody && !answered) afterBody();
    });
    const later = (run: () => void): void => {
      afterBody = run;
    };

    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const who = (): PictureReader | undefined => {
      if (token === undefined) return void answer(401, { detail: "Not authenticated" });
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) return void answer(401, { detail: "token is missing required claim: subject ('sub')" });
      return reader;
    };

    if (path === "/v1/handling-scheme") {
      if (req.method !== "GET") return answer(405, { detail: "Method Not Allowed" });
      if (!who()) return;
      return answer(200, { name: "synthetic", classification: SCHEME, handling_codes: {}, action_codes: {}, sanitisation_codes: {} });
    }
    const batch = BATCH_ROUTE.exec(path);
    const node = NODE_ROUTE.exec(path);
    const caseId = decodeURIComponent((batch ?? node)?.[1] ?? "");
    const nodeId = node ? decodeURIComponent(node[2] ?? "") : "";
    if (batch && req.method !== "POST") return answer(405, { detail: "Method Not Allowed" });
    if (node && !["GET", "PUT", "DELETE"].includes(req.method ?? "")) return answer(405, { detail: "Method Not Allowed" });
    const reader = who();
    if (!reader) return;
    const writes = node !== null && req.method !== "GET";
    const right = writes ? "edit_graph" : "investigate";
    if (!reader.rights.includes(right)) return answer(403, { detail: { error: "right_required", right } });
    if (caseId !== options.caseId || reader.level === undefined) return answer(404, { error: "investigation_not_found" });
    if (writes && reader.level === "viewer") return answer(403, { detail: LEVEL_TOO_LOW });

    if (batch) {
      return later(() => {
        let ids: unknown;
        try {
          ids = (JSON.parse(Buffer.concat(parts).toString("utf8")) as { node_ids?: unknown }).node_ids;
        } catch {
          ids = undefined;
        }
        if (!Array.isArray(ids)) return answer(422, { detail: [{ type: "missing", loc: ["body", "node_ids"], msg: "Field required", input: null }] });
        answer(200, ids.filter((id): id is string => typeof id === "string").flatMap((id) => {
          const own = seen(reader, id);
          return own ? [{ node_id: id, document_id: own.documentId }] : [];
        }));
      });
    }
    if (req.method === "GET") {
      return later(() => {
        const own = seen(reader, nodeId);
        if (!own) return answer(404, { error: "picture_not_found" });
        answered = true;
        call.status = 200;
        res.statusCode = 200;
        res.setHeader("Content-Type", own.type);
        res.end(own.bytes);
      });
    }
    if (req.method === "DELETE") {
      return later(() => {
        if (!world.nodes.includes(nodeId)) return answer(404, { error: "node_not_found" });
        const own = seen(reader, nodeId);
        if (!own) return answer(404, { error: "picture_not_found" });
        own.kept = true;
        const edge = `depicts-${own.documentId}`;
        options.push?.({ op: "remove", node_ids: [], edge_ids: [edge] });
        answer(200, { op: "replace_edge", old_edge_id: edge, edge: null });
      });
    }
    // PUT: the query, then the refusals before the body, in the handler's order.
    const missing = ["name", "classification", "legal_basis"].filter((key) => (query.get(key) ?? "") === "");
    if (missing.length > 0) return answer(422, { detail: missing.map((key) => ({ type: "missing", loc: ["query", key], msg: "Field required", input: null })) });
    const declared = req.headers["content-length"];
    if (typeof declared === "string" && /^\d+$/.test(declared) && Number(declared) > limit()) return answer(413, { detail: LIMIT_WORDS });
    const name = query.get("name") as string;
    if (name.length > 200 || name.startsWith(".") || name.includes("/") || name.includes("\\") || /[\u0000-\u001f\u007f]/.test(name)) return answer(400, { detail: BAD_NAME_WORDS });
    const extension = name.includes(".") ? (name.split(".").pop() ?? "").toLowerCase() : "";
    if (!(extension in PICTURE_TYPES)) return answer(415, { detail: TYPE_WORDS });
    const classification = query.get("classification") as string;
    if (SCHEME.includes(classification) && SCHEME.indexOf(classification) > SCHEME.indexOf(CEILING)) {
      return answer(422, { error: "above_the_deployments_highest_marking", detail: CEILING_WORDS, problems: [CEILING_WORDS] });
    }
    later(() => {
      if (call.bytes > limit()) return answer(413, { detail: LIMIT_WORDS });
      if (!world.nodes.includes(nodeId)) return answer(404, { error: "node_not_found" });
      const marking = SCHEME.indexOf(classification);
      if (marking < 0 || marking > reader.clearance) return answer(422, { error: "upload_refused", detail: `the marking ${classification} is one you could not read yourself` });
      const bytes = Buffer.concat(parts);
      counter += 1;
      const documentId = `content:${createHash("sha256").update(bytes).update(String(counter)).digest("hex").slice(0, 24)}`;
      const before = seen(reader, nodeId);
      if (before) before.kept = true;
      (world.pictures[nodeId] ??= []).push({ documentId, marking, bytes, type: PICTURE_TYPES[extension] as string });
      const at = "2026-11-30T09:00:00Z";
      const handling = { classification, handling_code: "P", originator: "u", owning_unit: "u" };
      const doc = { id: documentId, type: "Document", properties: { title: name }, provenance: { state: "asserted", sources: [], first_seen: at }, handling, audit: { created_at: at, created_by: "acct" } };
      const edge = { id: `depicts-${documentId}`, type: "DEPICTS", source: documentId, target: nodeId, properties: {}, provenance: { state: "asserted", sources: [], first_seen: at }, handling, audit: { created_at: at, created_by: "acct" } };
      const delta = { op: "add", nodes: [doc], edges: [edge] };
      options.push?.(delta);
      answer(200, { document_id: documentId, deltas: [delta] });
    });
  };
  return { calls, handle };
}
