/**
 * A fixture Conduit for the reader page (slice GG3b): a real HTTP server on a free port that RECORDS every call and REFUSES what the
 * real routes refuse (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic throughout (rule 9).
 *
 * What it refuses, in the real routes' order (`services/api/app.py`, `read_document_route` and `document_file_route`):
 *  - the router first, for anyone: a path it has not is 404 `{"detail": "Not Found"}`; a method the path does not serve is 405
 *    `{"detail": "Method Not Allowed"}` (the reader's and the file's paths are GET alone). Every other path under a case (the
 *    designations, the extraction, the candidates, the upload, the case's own read and the rest the real Conduit serves) is NOT modelled:
 *    500, recorded, never a 404 the real router would not give;
 *  - then who the bearer is: none is 401 `{"detail": "Not authenticated"}` (FastAPI's `HTTPBearer`; a token in the query is ignored);
 *    one it does not know is 401 with the resolver's own reason as the detail (`get_principal`: `detail=str(exc)`);
 *  - then the route-level right (`dependencies=[Depends(require_right(Right.INVESTIGATE))]`, run before the case's gate): without it,
 *    403 `{"detail": {"error": "right_required", "right": "investigate"}}`;
 *  - then the case's gate (`InvestigationViewerDep`): a case that does not exist, one of another unit and one the reader holds no level
 *    on are the same 404 `{"error": "investigation_not_found"}` (Viewer is the lowest level, so no level is too low for a read);
 *  - then the Document (`DocumentReaderService.read`, `DocumentContentService.file`): one not in this case, one above the reader's
 *    clearance, a node that is not a Document, and for the file one with no file held, are the same 404 `{"error": "document_not_found"}`.
 * What it sends, as the route's model does: `DocumentReaderView` with every field (FastAPI sends a field's default too), its spans
 * **with each span whose node the reader may not see left out** (`dossier.get_document_view`'s `narrow_to_visible`, rule 3), in the
 * order of their start (`spans.sort(key=lambda span: span.start)`); the file as its bytes with its own content type, and no other header
 * but a PDF's, which the route sends as a download under its own name (`PDF_DISPOSITION`), never a name a loader gave.
 * A test can make the reader's route fail (`reader_answer`, `reader_no_answer`).
 *
 * **Adding a file** (slice GG3e). `POST /v1/investigations/{id}/documents` (`upload_document_route`), refusing in the real route's order:
 *  - the router: the path serves POST alone (405 otherwise); then the bearer (401);
 *  - the route-level right (`require_right(Right.EXTRACT_FILES)`): 403 `{"detail": {"error": "right_required", "right": "extract_files"}}`;
 *  - the case's Editor gate (`InvestigationEditorDep`): no case, another unit's, no level, the same 404 `investigation_not_found`; a level
 *    too low (a Viewer) 403 with the denial's words as `detail` (`_authorized_at`: "a level too low is a 403");
 *  - `NoLoadingInACompositeCase`: a case reading a composite 409 `composite_read_only`, one reading a drawn dataset 409 `drawn_not_loaded`;
 *  - the query (`name`, `classification`, `legal_basis`, each `min_length=1`): 422 with FastAPI's `detail` list;
 *  - in the handler: a declared length over the Conduit's own limit 413; a bad name 400 and a type not allowed 415 (`validate_upload_name`,
 *    each `{"detail": "<sentence>"}` with no `error`); a marking of the scheme above the deployment's highest 422
 *    `above_the_deployments_highest_marking`, before the body; a stream past the limit 413;
 *  - the service: a kind the reader cannot show 422 `upload_refused`, a marking the uploader could not read themselves 422
 *    `upload_refused` (an unknown marking among them); then a canned answer if the test gives one (a 503 `not_writable`, a 409 at the cap);
 *  - kept: `DocumentUploadResult`, `{"document_id", "delta"}`, and the new Document joins the case, readable by the reader route.
 * The refusals before the body are answered at once and the rest of the body is read and dropped, as the real server does; every upload is
 * recorded with its query, its headers, its byte count and whether it arrived whole (`uploads`), and its bytes are never kept past 4 MB.
 * The add form's reads: `GET /v1/me/rights`, `GET /v1/me` (the reader's clearance, by name), `GET /v1/handling-scheme` (the scheme, lowest
 * first) and `GET /v1/investigations` (the cases the reader holds a level on, with it).
 *
 * **Marking words as an entity** (slice GG3f1). `POST /v1/investigations/{id}/documents/{document}/designations`
 * (`designate_in_document_route`), refusing in the real route's order: the router (POST alone, 405); the bearer (401); the right
 * (`require_right(Right.EXTRACT_FILES)`: 403 naming it); the case's Editor gate (404 `investigation_not_found`, 403 below Editor); the
 * body as FastAPI reads `Designation` (`entity_type` a string; `text` 1 to 500 characters **counted as code points**, as Python counts
 * them; `start` at least 0, `end` above 0: 422 with FastAPI's `detail`; an extra key is ignored, the model not forbidding one); then the
 * service: a type outside `DESIGNATABLE_TYPES` 422 `designation_refused`; the Document as the reader route reads it (404); and the words
 * not at those places **in the text this reader is sent** (`view.text[start:end]`, code points) 422 `designation_refused`. A marking
 * kept is recorded (`designations`) as the person's own **suggestion** with the document's findings (FC10: never a node, never a span in
 * the text), and answered `DesignationResult`, `{suggestion_id}`. A document may hold a different
 * text for a reader cleared below a level (`textBelow`), as the route's own read of it for them would.
 *
 * **A document's findings** (slice GG3f2; FC10 step 3), each in the real route's order after the bearer: `GET …/ingest/candidates?document_id=…`
 * (`extract_files`: 403 naming it; then any level: 404; the reader's own findings of that document, a finding above their clearance left
 * out, each as `DocumentFinding`: its locator, its state (`pending`, `placed`, `rejected` or the historic `accepted`), who reviewed it by
 * name, the board and item it was placed as, why it was dismissed, and `in_dataset` for a suggestion alone); `POST …/documents/{document}/extract`
 * (`extract_files`; Editor: 404 the case, 403 below; the Document: 404; the body `ExtractDocumentRequest`, `using` one of `recogniser` or
 * `model`, 422 otherwise, `recogniser` when no body; then the document's scan for that engine added as pending findings, answered
 * `DocumentExtractionResult`); `POST …/candidates/{id}/reject` (Dismiss: the same right, gate and Document; the optional body
 * `DismissBody`, `reason` at most 500 characters, an extra key refused, 422; a finding not of this document, or one the reader may not see,
 * 404 `extraction_candidate_not_found`; one not pending 409 `candidate_not_pending`; dismissed with who and why, nothing written).
 * **Accept is closed (R94, FC10):** `…/candidates/{id}/accept` and `…/candidates/accept` are no route: the router's own 404
 * `{"detail": "Not Found"}`, whatever the method, as FastAPI answers a path nothing serves.
 * **Place on the board** (`place_document_finding_route`), `POST …/documents/{document}/candidates/{id}/place`, in the real route's order:
 * the router (POST alone, 405); the bearer (401); the route-level rights of `_DRAWS`, `submit_data` then `investigate` (403
 * `right_required` naming the first the reader lacks); the case's Editor gate (404 the case, 403 below); the body `PlaceFindingBody`
 * (`extra="forbid"`, `board_id` and `marking` 1 or more characters, `grading` its three parts: 422, FastAPI's shape); then the service in its
 * order: the Document as the reader (404 `document_not_found`), the finding (404 `extraction_candidate_not_found` for one not theirs or of
 * another Document), its state (409 `candidate_not_pending` once placed or dismissed); the board as the items route asks it (`own_board`:
 * none, another's private one or another case's 404 `board_not_found`, then its creator 403 `not_the_boards_creator`); the grade (422
 * `grading_scheme`); then the board's own `check_marking` (422 `not_a_marking`, 409 `above_the_ceiling`, 409 `above_your_clearance`). A
 * drawing refused leaves the finding a suggestion (the claim given back). Placed: 201 `{element_id, item_id, watch_id}`, the finding `placed`
 * with its board and item, and the placement recorded (`placements`).
 * **The boards the place form reads** (the board page's own routes, as `boardsConduit.ts` models them): `GET …/boards` (`investigate`; the
 * case's boards the reader made or that are shared) and `GET …/boards/{id}` (`BoardOpened`: the markings the reader may use, the deployment's
 * grading scheme, `may_draw`); `GET /v1/me` names the reader by `Reader.id`.
 * The findings are kept per fixture, never on the caller's document. A test can hold the model's extract unanswered (`extract_silent`).
 */
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { GRADES_5X5X5, NOT_CREATOR, NOT_FOUND_BOARD, drawingRefused } from "./boardsConduit.js";

export type Level = "viewer" | "editor" | "author";
export type Provenance = "asserted" | "inferred" | "unresolved";

export interface Reader {
  token: string;
  unit: string;
  rights: string[];
  /** The reader's level on each case, by id: a case not named is one they hold no level on. */
  levels: Record<string, Level>;
  /** The highest marking they may read: a node marked above it is one they may not see (a number, for the fixture alone). */
  clearance: number;
  /** The same clearance as the scheme names it (`GET /v1/me`'s `clearance`); absent, the scheme's marking at `clearance`. */
  clearance_name?: string;
  /** The reader's principal id (`GET /v1/me`'s `id`, a board's `created_by`); absent, `acct-reader`. */
  id?: string;
  /** How the directory names them (`reviewed_by_name` of what they placed or dismissed); absent, `Priya Shah`. */
  name?: string;
}

export interface Span {
  start: number;
  end: number;
  node_id: string;
  entity_type: string;
  provenance_state: Provenance;
  /** The marking of the span's node; absent, every reader of the document may see it. */
  marking?: number;
}

export interface Doc {
  case_id: string;
  id: string;
  /** `Document` for a document; any other is a node the reader route refuses as no document. */
  type?: string;
  marking?: number;
  title: string | null;
  text: string;
  truncated: boolean;
  spans: Span[];
  sent_at: string | null;
  sender_id: string | null;
  recipient_id: string | null;
  edge_id: string | null;
  event_id: string | null;
  media_kind: string | null;
  has_file: boolean;
  /** The held file: absent with `has_file` true, the file is missing from the store (the route's 404). */
  file?: { bytes: Buffer; type: string };
  /** Its findings so far, and what each engine's scan adds (slice GG3f2). */
  findings?: Finding[];
  scan?: { recogniser: Finding[]; model: Finding[] };
  /** The text a reader cleared below `clearance` is sent in place of `text` (slice GG3f1: the places are each reader's own). */
  textBelow?: { clearance: number; text: string };
}

export interface Case {
  id: string;
  owning_unit: string;
  /** A case reading a composite, or a drawn dataset: it loads and uploads nothing. */
  reads?: "composite" | "drawn";
}

export interface Upload {
  url: string;
  query: URLSearchParams;
  headers: IncomingHttpHeaders;
  bytes: number;
  /** The body arrived whole (the call was ended, not abandoned). */
  complete: boolean;
}

export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
}

export interface Canned {
  status: number;
  body: unknown;
}

/** A board of the fixture's world (the board page's own, as `boardsConduit.ts` holds it): who made it and whether it is shared. */
export interface FxBoard {
  id: string;
  case_id: string;
  name: string;
  created_by: string;
  shared?: boolean;
}

export interface DocumentConduitOptions {
  readers: Reader[];
  cases: Case[];
  documents: Doc[];
  /** The boards the place form offers and the place route draws on. */
  boards?: FxBoard[];
  /** The case's ceiling, a marking of the scheme (the board's `above_the_ceiling`); absent, `CEILING`. */
  case_ceiling?: string;
  reader_answer?: Canned;
  reader_no_answer?: boolean;
  /** The deployment's scheme, lowest first; absent, `SCHEME`. */
  scheme?: string[];
  /** The deployment's highest marking; absent, `CEILING`. */
  ceiling?: string;
  /** The Conduit's own upload limit (`max_upload_bytes()`); absent, 512 MiB. */
  max_upload_bytes?: number;
  /** The upload's answer once its body is in and every refusal passed (a 503, a 409 at the cap). */
  upload_answer?: Canned;
  /** The upload is never answered: the call is held open with no byte back. */
  upload_silent?: boolean;
  /** The model's extract is never answered (slice GG3f2: the page's own bound must end the wait). */
  extract_silent?: boolean;
  /** The designations route's answer once its right, gate and body passed (slice GG3f1), in place of its own check. */
  designate_answer?: Canned;
  /** Answers each of the add form's reads with this, in place of its own. */
  reads_answer?: Partial<Record<"rights" | "me" | "scheme" | "list", Canned>>;
}

/** A finding of a document (slice GG3f2): its words, its type, its state, and the marking a reader must clear to see it. */
export interface Finding {
  id: string;
  entity_type: string;
  name: string;
  /** `accepted` is a historic row only: no route makes one now (FC10). */
  status: "pending" | "placed" | "rejected" | "accepted";
  marking?: number;
  /** Its place in the document's text, in code points (the locator `char span a-b`); absent, `0-1`. */
  span?: [number, number];
  /** An item of its type holding one of its identifiers is already in the case's datasets (said of a suggestion alone). */
  in_dataset?: boolean;
  /** Who placed or dismissed it, by name, and why it was dismissed; the board and item a placed one became. */
  by?: string;
  /** Who placed or dismissed it, by account (`reviewed_by`); absent, `acct-reader`, the default reader. The board and item a
   * placed finding became are sent to this person alone, as the route sends them (the clearance's M2; rules 3, 4). */
  placer?: string;
  reason?: string;
  board?: string;
  item?: string;
  /** Made by hand (a marking), not by a scan. */
  hand?: boolean;
}

/** A placement the place route drew: the finding, and the body it was sent. */
export interface Placed {
  document: string;
  finding: string;
  body: Record<string, unknown>;
}

/** A marking the designations route kept: its document and the body it was sent. */
export interface Marked {
  document: string;
  body: Record<string, unknown>;
}

export interface DocumentConduit {
  url: string;
  calls: Call[];
  uploads: Upload[];
  designations: Marked[];
  placements: Placed[];
  /** What each dismissal was sent, by the finding's id (`undefined` for no body). */
  dismissals: { finding: string; body: Record<string, unknown> | undefined }[];
  stop(): Promise<void>;
}

/** A synthetic scheme, lowest first, and its highest marking held. */
export const SCHEME = ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET", "TOP SECRET"];
export const CEILING = "SECRET";
export const EXTRACT_REFUSAL = { detail: { error: "right_required", right: "extract_files" } };
export const LEVEL_TOO_LOW = "this needs the editor level on the case";
/** The route's words (`services/api/app.py`, `services/api/ingest_sources.py`, `services/api/document_content.py`). */
export const UPLOAD_LIMIT_WORDS = "That file is larger than the upload limit.";
export const BAD_NAME_WORDS = "That file name cannot be used. Use a plain name of up to 200 characters, with no folders, and not starting with a dot.";
export const TYPE_WORDS = "That type of file cannot be uploaded.";
export const COMPOSITE_WORDS = "this case reads a composite dataset, which is read-only for now";
export const DRAWN_WORDS = "a drawn dataset is drawn on its board, not loaded: nothing is loaded or run into it, and it reaches another dataset by being merged into it";
export const CEILING_WORDS = "This deployment holds nothing marked above SECRET, so the import was not made.";
/** What the real service keeps (`_UPLOAD_TYPES`): each extension and its kind. */
export const UPLOAD_TYPES: Record<string, string> = { png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", tif: "image", tiff: "image", heic: "image", mp4: "video", mov: "video", webm: "video", txt: "text" };
const DOCUMENTS_ROUTE = /^\/v1\/investigations\/([^/]+)\/documents$/;

/** A 1x1 PNG: a real picture, so a browser can be seen to load it (synthetic: one grey pixel). */
export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

/** The header the route sends with a PDF, and with no other type (`document_file_route`; its own test holds the route to it). */
export const PDF_DISPOSITION = 'attachment; filename="document.pdf"';
export const NOT_FOUND_CASE = { error: "investigation_not_found" };
export const NOT_FOUND_DOCUMENT = { error: "document_not_found" };
/** The resolver's reason for a bearer it does not know: one of its own sentences (`packages/principal_auth`), standing for all. */
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";
export const RIGHT_REFUSAL = { detail: { error: "right_required", right: "investigate" } };

/** What the Conduit sends for a document to this reader (`DocumentReaderView`): a span whose node they may not see is left out. */
/** The text this reader is sent. */
export const textOf = (d: Doc, reader: Pick<Reader, "clearance">): string => (d.textBelow !== undefined && reader.clearance < d.textBelow.clearance ? d.textBelow.text : d.text);

export const readerViewOf = (d: Doc, reader: Pick<Reader, "clearance">, added: readonly Span[] = []): Record<string, unknown> => ({
  document_id: d.id,
  title: d.title,
  text: textOf(d, reader),
  truncated: d.truncated,
  spans: [...d.spans, ...added]
    .sort((a, b) => a.start - b.start)
    .filter((s) => (s.marking ?? 0) <= reader.clearance)
    .map((s) => ({ start: s.start, end: s.end, node_id: s.node_id, entity_type: s.entity_type, provenance_state: s.provenance_state })),
  sent_at: d.sent_at,
  sender_id: d.sender_id,
  recipient_id: d.recipient_id,
  edge_id: d.edge_id,
  event_id: d.event_id,
  media_kind: d.media_kind,
  has_file: d.has_file,
});

const ROUTE = /^\/v1\/investigations\/([^/]+)\/documents\/([^/]+)\/(reader|file)$/;
/** The routes of the findings: Accept (one and all) is closed, so it is no route here (FC10). */
const FINDINGS = /^\/v1\/investigations\/([^/]+)\/documents\/([^/]+)\/(extract|candidates\/([^/]+)\/(reject|place))$/;
const CLOSED = /^\/v1\/investigations\/[^/]+\/documents\/[^/]+\/candidates\/(?:accept|[^/]+\/accept)$/;
const BOARDS = /^\/v1\/investigations\/([^/]+)\/boards(?:\/([^/]+))?$/;
const DESIGNATIONS = /^\/v1\/investigations\/([^/]+)\/documents\/([^/]+)\/designations$/;

export async function documentConduit(options: DocumentConduitOptions): Promise<DocumentConduit> {
  const calls: Call[] = [];
  const uploads: Upload[] = [];
  const designations: Marked[] = [];
  const placements: Placed[] = [];
  const dismissals: DocumentConduit["dismissals"] = [];
  /** Each document's findings, copied on first use, so a document shared between fixtures is never changed (slice GG3f2). */
  const findingsOf = new Map<string, Finding[]>();
  const findings = (d: Doc): Finding[] => {
    if (!findingsOf.has(d.id)) findingsOf.set(d.id, (d.findings ?? []).map((f) => ({ ...f })));
    return findingsOf.get(d.id) as Finding[];
  };
  let scanned = 0;
  /** The spans this conduit's markings drew, by document: kept here, so a document shared between fixtures is never changed. */
  const drawn = new Map<string, Span[]>();
  let marked = 0;
  const scheme = options.scheme ?? SCHEME;
  const ceiling = options.ceiling ?? CEILING;
  const limit = options.max_upload_bytes ?? 512 * 1024 * 1024;
  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    calls.push({ method: req.method ?? "", url, headers: req.headers });
    if (DOCUMENTS_ROUTE.test(url.split("?")[0] ?? "")) return upload(req, res, url);
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => answer(req, res, url, Buffer.concat(chunks).toString("utf8")));
  });
  const json = (res: ServerResponse, status: number, body: unknown): void => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
  };
  const bearerOf = (req: IncomingMessage, res: ServerResponse): Reader | undefined => {
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return void json(res, 401, { detail: "Not authenticated" });
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return void json(res, 401, { detail: UNKNOWN_BEARER });
    return reader;
  };
  const clearanceOf = (reader: Reader): string => reader.clearance_name ?? scheme[reader.clearance] ?? "";

  /** `POST /v1/investigations/{id}/documents`, in the route's order (the module's comment). */
  const upload = (req: IncomingMessage, res: ServerResponse, url: string): void => {
    const query = new URLSearchParams(url.split("?")[1] ?? "");
    const record: Upload = { url, query, headers: req.headers, bytes: 0, complete: false };
    uploads.push(record);
    const parts: Buffer[] = [];
    const hash = createHash("sha256");
    let early = false;
    req.on("data", (chunk: Buffer) => {
      record.bytes += chunk.length;
      if (early) return;
      hash.update(chunk);
      if (record.bytes <= 4 * 1024 * 1024) parts.push(chunk);
    });
    // A refusal before the body: answered now; the rest of the body is read and dropped.
    const refuse = (status: number, body: unknown): void => {
      early = true;
      json(res, status, body);
    };
    req.on("end", () => {
      record.complete = true;
      if (early) return;
      after();
    });
    if (req.method !== "POST") return refuse(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return refuse(401, { detail: "Not authenticated" });
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return refuse(401, { detail: UNKNOWN_BEARER });
    if (!reader.rights.includes("extract_files")) return refuse(403, EXTRACT_REFUSAL);
    const caseId = decodeURIComponent(DOCUMENTS_ROUTE.exec(url.split("?")[0] ?? "")?.[1] ?? "");
    const found = options.cases.find((c) => c.id === caseId);
    const level = found && found.owning_unit === reader.unit ? reader.levels[found.id] : undefined;
    if (!found || level === undefined) return refuse(404, NOT_FOUND_CASE);
    if (level === "viewer") return refuse(403, { detail: LEVEL_TOO_LOW });
    if (found.reads === "composite") return refuse(409, { error: "composite_read_only", detail: COMPOSITE_WORDS });
    if (found.reads === "drawn") return refuse(409, { error: "drawn_not_loaded", detail: DRAWN_WORDS });
    const missing = ["name", "classification", "legal_basis"].filter((key) => (query.get(key) ?? "") === "");
    if (missing.length > 0) return refuse(422, { detail: missing.map((key) => ({ type: "missing", loc: ["query", key], msg: "Field required", input: null })) });
    const declared = req.headers["content-length"];
    if (typeof declared === "string" && /^\d+$/.test(declared) && Number(declared) > limit) return refuse(413, { detail: UPLOAD_LIMIT_WORDS });
    const name = query.get("name") as string;
    if (name.length > 200 || name.startsWith(".") || name.includes("/") || name.includes("\\") || /[\u0000-\u001f\u007f]/.test(name)) return refuse(400, { detail: BAD_NAME_WORDS });
    const extension = name.includes(".") ? (name.split(".").pop() ?? "").toLowerCase() : "";
    if (!(extension in UPLOAD_TYPES)) return refuse(415, { detail: TYPE_WORDS });
    const classification = query.get("classification") as string;
    if (scheme.includes(classification) && scheme.indexOf(classification) > scheme.indexOf(ceiling)) {
      return refuse(422, { error: "above_the_deployments_highest_marking", detail: CEILING_WORDS, problems: [CEILING_WORDS] });
    }
    // The body, then: a stream past the limit, the service's refusals, a canned answer, or the Document kept.
    const after = (): void => {
      if (options.upload_silent === true) return;
      if (record.bytes > limit) return json(res, 413, { detail: UPLOAD_LIMIT_WORDS });
      if (!scheme.includes(classification) || scheme.indexOf(classification) > scheme.indexOf(clearanceOf(reader))) {
        return json(res, 422, { error: "upload_refused", detail: `the marking ${classification} is one you could not read yourself` });
      }
      if (options.upload_answer) return json(res, options.upload_answer.status, options.upload_answer.body);
      const id = `content:${hash.digest("hex").slice(0, 32)}`;
      const kind = UPLOAD_TYPES[extension] as string;
      const kept = record.bytes <= 4 * 1024 * 1024 ? { bytes: Buffer.concat(parts), type: kind === "text" ? "text/plain" : `${kind}/${extension}` } : undefined;
      options.documents.push({
        case_id: caseId, id, title: name, text: "", truncated: false, spans: [], sent_at: null, sender_id: null, recipient_id: null,
        edge_id: null, event_id: null, media_kind: kind, has_file: true, marking: scheme.indexOf(classification), ...(kept ? { file: kept } : {}),
      });
      json(res, 200, { document_id: id, delta: { op: "add", nodes: [{ id, type: "Document" }], edges: [] } });
    };
  };
  const answer = (req: IncomingMessage, res: ServerResponse, url: string, text = ""): void => {
    const send = (status: number, body: unknown): void => {
      res.statusCode = status;
      if (typeof body === "string") {
        res.setHeader("Content-Type", "text/plain");
        res.end(body);
        return;
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    const path = url.split("?")[0] ?? "";
    const method = req.method ?? "";
    const reads: Record<string, "rights" | "me" | "scheme" | "list"> = { "/v1/me/rights": "rights", "/v1/me": "me", "/v1/handling-scheme": "scheme", "/v1/investigations": "list" };
    const read = reads[path];
    if (read !== undefined) {
      if (method !== "GET") return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf(req, res);
      if (!reader) return;
      const canned = options.reads_answer?.[read];
      if (canned) return send(canned.status, canned.body);
      if (read === "rights") return send(200, { rights: [...reader.rights].sort() });
      if (read === "me") return send(200, { id: reader.id ?? "acct-reader", clearance: clearanceOf(reader), org_unit: reader.unit, roles: [], receivable_handling_codes: [] });
      if (read === "scheme") return send(200, { name: "synthetic", classification: scheme, handling_codes: {}, action_codes: {}, sanitisation_codes: {} });
      return send(
        200,
        options.cases
          .filter((c) => c.owning_unit === reader.unit && reader.levels[c.id] !== undefined)
          // Named as a case is, never by its id: the frame draws the name in "Where you are" (S2 (ii)), and no page shows an id.
          .map((c) => ({ id: c.id, name: `Case ${c.id.replace(/^c-/, "")}`, created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", domains: [], tab_hidden: false, datasets: [], dataset_ids: [], level: reader.levels[c.id] })),
      );
    }
    // Accept is closed (R94, FC10): no route serves it, so the router answers as it does for any path it has not.
    if (CLOSED.test(path)) return send(404, { detail: "Not Found" });
    const boards = BOARDS.exec(path);
    if (boards) return boardsRoute(req, res, method, decodeURIComponent(boards[1] as string), boards[2] === undefined ? undefined : decodeURIComponent(boards[2]));
    const listing = /^\/v1\/investigations\/([^/]+)\/ingest\/candidates$/.exec(path);
    const finding = FINDINGS.exec(path);
    if (listing || finding) return findingsRoute(req, res, method, url, text);
    const designating = DESIGNATIONS.exec(path);
    if (designating) return designate(req, res, method, decodeURIComponent(designating[1] as string), decodeURIComponent(designating[2] as string), text);
    // The router answers first, as FastAPI's does.
    const match = ROUTE.exec(path);
    if (!match) {
      if (/^\/v1\/investigations(?:\/.*)?$/.test(path)) return send(500, { detail: "the fixture Conduit does not model this route" });
      return send(404, { detail: "Not Found" });
    }
    if (method !== "GET") return send(405, { detail: "Method Not Allowed" });
    const caseId = decodeURIComponent(match[1] as string);
    const documentId = decodeURIComponent(match[2] as string);
    const route = match[3] as "reader" | "file";
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: UNKNOWN_BEARER });
    // The route-level right, before the case's gate.
    if (!reader.rights.includes("investigate")) return send(403, RIGHT_REFUSAL);
    // The case's gate: no such case, another unit, no level: one 404.
    const found = options.cases.find((c) => c.id === caseId);
    if (!found || found.owning_unit !== reader.unit || reader.levels[found.id] === undefined) return send(404, NOT_FOUND_CASE);
    // The Document: not in this case, above the reader, not a Document: one 404.
    const doc = options.documents.find((d) => d.case_id === caseId && d.id === documentId);
    if (!doc || (doc.marking ?? 0) > reader.clearance || (doc.type ?? "Document") !== "Document") return send(404, NOT_FOUND_DOCUMENT);
    if (route === "file") {
      if (!doc.has_file || doc.file === undefined) return send(404, NOT_FOUND_DOCUMENT);
      res.statusCode = 200;
      res.setHeader("Content-Type", doc.file.type);
      if (doc.file.type === "application/pdf") res.setHeader("Content-Disposition", PDF_DISPOSITION);
      res.end(doc.file.bytes);
      return;
    }
    if (options.reader_no_answer === true) return void req.socket.destroy();
    if (options.reader_answer) return send(options.reader_answer.status, options.reader_answer.body);
    send(200, readerViewOf(doc, reader, drawn.get(doc.id)));
  };
  const UNIT_OF = (d: Doc): string => options.cases.find((c) => c.id === d.case_id)?.owning_unit ?? "";

  /** A finding as the list route sends it (`DocumentFinding`), with every field. */
  const wireFinding = (d: Doc, f: Finding, reader: Reader): Record<string, unknown> => {
    const [from, to] = f.span ?? [0, 1];
    const reviewer = f.status === "pending" ? null : (f.placer ?? "acct-reader");
    const own = reviewer !== null && reviewer === (reader.id ?? "acct-reader");
    return {
      id: f.id, document_id: d.id, entity_type: f.entity_type, properties: { name: f.name }, confidence: 0.8, model: f.hand === true ? "hand" : "recogniser-1",
      locator: "char span " + String(from) + "-" + String(to),
      excerpt_hash: "", handling: { classification: scheme[f.marking ?? 0] }, status: f.status, owning_unit: UNIT_OF(d), created_by: (reader.id ?? "acct-reader") === "acct-scanner" ? "acct-scanner" : null, created_at: "2026-11-02T09:00:00Z",
      // Landing C3's re-check (rule 7): the account goes to its own holder alone (`as_read_by`).
      reviewed_by: own ? reviewer : null, reviewed_at: f.status === "pending" ? null : "2026-11-03T09:00:00Z", node_id: f.status === "accepted" ? "n-" + f.id : null, dataset_id: null, view_id: null,
      placed_board_id: own ? (f.board ?? null) : null, placed_item_id: own ? (f.item ?? null) : null, review_reason: f.reason ?? null,
      reviewed_by_name: f.status === "pending" ? null : (f.by ?? null),
      in_dataset: f.status === "pending" ? (f.in_dataset ?? false) : null,
    };
  };

  /** The board page's own reads, as `boardsConduit.ts` answers them: the list of the case's boards, and one opened. */
  const boardsRoute = (req: IncomingMessage, res: ServerResponse, method: string, caseId: string, boardId: string | undefined): void => {
    if (method !== "GET") return json(res, 405, { detail: "Method Not Allowed" });
    const reader = bearerOf(req, res);
    if (!reader) return;
    if (!reader.rights.includes("investigate")) return json(res, 403, RIGHT_REFUSAL);
    const found = options.cases.find((c) => c.id === caseId);
    if (!found || found.owning_unit !== reader.unit || reader.levels[found.id] === undefined) return json(res, 404, NOT_FOUND_CASE);
    const me = reader.id ?? "acct-reader";
    const mine = (options.boards ?? []).filter((b) => b.case_id === caseId && (b.shared === true || b.created_by === me));
    const wire = (b: FxBoard): Record<string, unknown> => ({ id: b.id, case_id: b.case_id, name: b.name, created_by: b.created_by, created_at: "2026-11-02T09:05:00Z", shared: b.shared === true, drawn: 0, start: "blank" });
    if (boardId === undefined) return json(res, 200, mine.map(wire));
    const board = mine.find((b) => b.id === boardId);
    if (!board) return json(res, 404, NOT_FOUND_BOARD);
    const ceilingRank = scheme.indexOf(options.case_ceiling ?? ceiling);
    const within = scheme.filter((_m, i) => i <= reader.clearance && i <= ceilingRank);
    json(res, 200, {
      board: wire(board), nodes: [], edges: [], drawn: [], items: {}, layout: {}, missing: 0, node_types: ["Person", "Organisation", "Location", "Endpoint"], link_types: [],
      markings: within, ceiling: within.at(-1) ?? null, grading_scheme: GRADES_5X5X5.scheme, grading_grades: GRADES_5X5X5,
      may_draw: board.created_by === me && reader.rights.includes("submit_data"),
    });
  };

  /** The findings' routes, in their order (the module's comment). */
  const findingsRoute = (req: IncomingMessage, res: ServerResponse, method: string, url: string, text: string): void => {
    const path = url.split("?")[0] ?? "";
    const listing = /^\/v1\/investigations\/([^/]+)\/ingest\/candidates$/.exec(path);
    const match = FINDINGS.exec(path);
    if (listing ? method !== "GET" : method !== "POST") return json(res, 405, { detail: "Method Not Allowed" });
    const reader = bearerOf(req, res);
    if (!reader) return;
    const placing = match?.[5] === "place";
    // `_DRAWS`: the place route's rights are `submit_data` then `investigate`, not `extract_files`.
    if (placing) {
      for (const right of ["submit_data", "investigate"]) if (!reader.rights.includes(right)) return json(res, 403, { detail: { error: "right_required", right } });
    } else if (!reader.rights.includes("extract_files")) return json(res, 403, EXTRACT_REFUSAL);
    const caseId = decodeURIComponent((listing ?? match)?.[1] as string);
    const found = options.cases.find((c) => c.id === caseId);
    const level = found && found.owning_unit === reader.unit ? reader.levels[found.id] : undefined;
    if (!found || level === undefined) return json(res, 404, NOT_FOUND_CASE);
    const sees = (f: Finding): boolean => (f.marking ?? 0) <= reader.clearance;
    if (listing) {
      const documentId = new URLSearchParams(url.split("?")[1] ?? "").get("document_id");
      if (documentId === null) return json(res, 422, { detail: [{ type: "missing", loc: ["query", "document_id"], msg: "Field required" }] });
      const d = options.documents.find((x) => x.case_id === caseId && x.id === documentId);
      return json(res, 200, d === undefined ? [] : findings(d).filter(sees).map((f) => wireFinding(d, f, reader)));
    }
    if (level === "viewer") return json(res, 403, { detail: LEVEL_TOO_LOW });
    const documentId = decodeURIComponent(match?.[2] as string);
    const d = options.documents.find((x) => x.case_id === caseId && x.id === documentId);
    let body: Record<string, unknown> | undefined;
    try {
      body = text === "" ? undefined : (JSON.parse(text) as Record<string, unknown>);
    } catch {
      return json(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
    }
    const what = match?.[3] as string;
    const fastApi = (type: string, loc: string[], msg: string): void => json(res, 422, { detail: [{ type, loc: ["body", ...loc], msg }] });
    // The body's own model, after the dependencies and before the service (FastAPI): `DismissBody` and `PlaceFindingBody`, both `extra="forbid"`.
    if (match?.[5] === "reject" && body !== undefined) {
      const extra = Object.keys(body).find((key) => key !== "reason");
      if (extra !== undefined) return fastApi("extra_forbidden", [extra], "Extra inputs are not permitted");
      const reason = body["reason"];
      if (reason !== undefined && reason !== null && typeof reason !== "string") return fastApi("string_type", ["reason"], "Input should be a valid string");
      if (typeof reason === "string" && Array.from(reason).length > 500) return fastApi("string_too_long", ["reason"], "String should have at most 500 characters");
    }
    if (placing) {
      const given = body ?? {};
      const extra = Object.keys(given).find((key) => !["board_id", "marking", "grading"].includes(key));
      if (extra !== undefined) return fastApi("extra_forbidden", [extra], "Extra inputs are not permitted");
      for (const field of ["board_id", "marking"]) {
        const value = given[field];
        if (value === undefined) return fastApi("missing", [field], "Field required");
        if (typeof value !== "string") return fastApi("string_type", [field], "Input should be a valid string");
        if (value.length < 1) return fastApi("string_too_short", [field], "String should have at least 1 character");
      }
      const grade = given["grading"];
      if (typeof grade !== "object" || grade === null || Array.isArray(grade)) return fastApi("missing", ["grading"], "Field required");
      for (const part of ["source", "intelligence", "handling"]) {
        const value = (grade as Record<string, unknown>)[part];
        if (typeof value !== "string" || value.length < 1 || value.length > 16) return fastApi("string_type", ["grading", part], "Input should be a valid string of 1 to 16 characters");
      }
    }
    // The service: the Document as the reader (`_held_document`).
    if (!d || (d.marking ?? 0) > reader.clearance || (d.type ?? "Document") !== "Document") return json(res, 404, NOT_FOUND_DOCUMENT);
    if (what === "extract") {
      const using = body?.["using"] ?? "recogniser";
      if (using !== "recogniser" && using !== "model") return json(res, 422, { detail: [{ type: "literal_error", loc: ["body", "using"], msg: "Input should be 'recogniser' or 'model'" }] });
      if (using === "model" && options.extract_silent === true) return;
      const added = (d.scan?.[using] ?? []).map((f) => ({ ...f, id: f.id + "-" + String((scanned += 1)), status: "pending" as const }));
      findings(d).push(...added);
      return json(res, 200, { document_id: d.id, text: d.text, candidates: added.filter(sees).map((f) => wireFinding(d, f, reader)) });
    }
    const id = decodeURIComponent(match?.[4] as string);
    const target = findings(d).find((f) => f.id === id);
    if (target === undefined || !sees(target)) return json(res, 404, { error: "extraction_candidate_not_found" });
    if (target.status !== "pending") return json(res, 409, { error: "candidate_not_pending" });
    if (!placing) {
      target.status = "rejected";
      target.by = reader.name ?? "Priya Shah";
      if (typeof body?.["reason"] === "string" && body["reason"] !== "") target.reason = body["reason"];
      dismissals.push({ finding: id, body });
      return json(res, 200, { status: "rejected" });
    }
    // `own_board`: the board (none, another's private one, another case's alike), then its creator.
    const given = body as Record<string, unknown>;
    const me = reader.id ?? "acct-reader";
    const board = (options.boards ?? []).find((b) => b.id === given["board_id"] && b.case_id === caseId && (b.shared === true || b.created_by === me));
    if (!board) return json(res, 404, NOT_FOUND_BOARD);
    if (board.created_by !== me) return json(res, 403, NOT_CREATOR);
    // `_graded_in_the_deployments_scheme`, then the board's `declare`: `check_marking` (the scheme, the case's ceiling, the reader's clearance).
    const grade = given["grading"] as Record<string, string>;
    const fits = (grade["scheme"] ?? "5x5x5") === GRADES_5X5X5.scheme && GRADES_5X5X5.source.includes(grade["source"] ?? "") && GRADES_5X5X5.intelligence.includes(grade["intelligence"] ?? "") && GRADES_5X5X5.handling.includes(grade["handling"] ?? "");
    if (!fits) {
      const refused = drawingRefused("grading_scheme", "this deployment grades in " + GRADES_5X5X5.scheme + ": that grade is not one of it", 422);
      return json(res, refused.status, refused.body);
    }
    const marking = given["marking"] as string;
    if (!scheme.includes(marking)) return json(res, 422, { error: "not_a_marking", detail: marking + " is not a marking of this deployment" });
    if (scheme.indexOf(marking) > scheme.indexOf(options.case_ceiling ?? ceiling)) return json(res, 409, { error: "above_the_ceiling", detail: marking + " is above this case's ceiling" });
    if (scheme.indexOf(marking) > reader.clearance) return json(res, 409, { error: "above_your_clearance", detail: marking + " is above your own clearance, " + clearanceOf(reader) });
    target.status = "placed";
    target.by = reader.name ?? "Priya Shah";
    target.board = board.id;
    target.item = "i-placed-" + String(placements.length + 1);
    placements.push({ document: documentId, finding: id, body: given });
    json(res, 201, { element_id: "n-placed-" + String(placements.length), item_id: target.item, watch_id: "w-placed-" + String(placements.length) });
  };

  /** `POST …/documents/{document}/designations`, in the route's order (the module's comment). */
  const designate = (req: IncomingMessage, res: ServerResponse, method: string, caseId: string, documentId: string, text: string): void => {
    if (method !== "POST") return json(res, 405, { detail: "Method Not Allowed" });
    const reader = bearerOf(req, res);
    if (!reader) return;
    if (!reader.rights.includes("extract_files")) return json(res, 403, EXTRACT_REFUSAL);
    const found = options.cases.find((c) => c.id === caseId);
    const level = found && found.owning_unit === reader.unit ? reader.levels[found.id] : undefined;
    if (!found || level === undefined) return json(res, 404, NOT_FOUND_CASE);
    if (level === "viewer") return json(res, 403, { detail: LEVEL_TOO_LOW });
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return json(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
    }
    const problems: Record<string, unknown>[] = [];
    const { entity_type, text: words, start, end } = body;
    if (typeof entity_type !== "string") problems.push({ type: "string_type", loc: ["body", "entity_type"], msg: "Input should be a valid string" });
    const length = typeof words === "string" ? Array.from(words).length : -1;
    if (typeof words !== "string" || length < 1 || length > 500) problems.push({ type: "string_too_long", loc: ["body", "text"], msg: "String should have 1 to 500 characters" });
    if (!Number.isInteger(start) || (start as number) < 0) problems.push({ type: "greater_than_equal", loc: ["body", "start"], msg: "Input should be greater than or equal to 0" });
    if (!Number.isInteger(end) || (end as number) <= 0) problems.push({ type: "greater_than", loc: ["body", "end"], msg: "Input should be greater than 0" });
    if (problems.length > 0) return json(res, 422, { detail: problems });
    if (options.designate_answer) return json(res, options.designate_answer.status, options.designate_answer.body);
    if (!["Person", "Organisation", "Location", "Endpoint"].includes(entity_type as string)) {
      return json(res, 422, { error: "designation_refused", detail: `${String(entity_type)} cannot be marked by hand` });
    }
    const doc = options.documents.find((d) => d.case_id === caseId && d.id === documentId);
    if (!doc || (doc.marking ?? 0) > reader.clearance || (doc.type ?? "Document") !== "Document" || !reader.rights.includes("investigate")) return json(res, 404, NOT_FOUND_DOCUMENT);
    // Python's slice: code points, of the text this reader is sent.
    const points = Array.from(textOf(doc, reader));
    if (points.slice(start as number, end as number).join("") !== words) return json(res, 422, { error: "designation_refused", detail: "the words are not at that place in the text" });
    marked += 1;
    designations.push({ document: documentId, body });
    // FC10: the words become the person's own suggestion, kept with the document's findings: never a node, and no span in the text.
    findings(doc).push({ id: "s-marked-" + String(marked), entity_type: entity_type as string, name: words as string, status: "pending", span: [start as number, end as number], hand: true });
    json(res, 200, { suggestion_id: "s-marked-" + String(marked) });
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    uploads,
    designations,
    placements,
    dismissals,
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
