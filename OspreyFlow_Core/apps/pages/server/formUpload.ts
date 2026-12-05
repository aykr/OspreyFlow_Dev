/**
 * A browser's file upload, scripts off, translated for one of the Conduit's raw upload routes (factored out of `forward.ts`, slice
 * GG3e; the owner's answer of 29 November 2026 to GG3e's question 3, (a): one reader and one allow-list, which the `/v1` forwarder
 * and the document page's server half both call).
 *
 * THE TRANSLATION. A `multipart/form-data` post becomes the route's own request: the form's fields come first and become the route's
 * query fields, the file part's name becomes `?name=`, and the file's bytes are sent raw, streamed as they arrive and never held. The
 * Conduit is unchanged.
 *
 * THE ALLOW-LIST. `UPLOAD_ROUTES` is the Conduit's raw upload routes (an ingest source file, through a case or its dataset twin; a
 * board node's picture; a node's picture; a document). A form is translated for those routes and no others; a form for any other path is
 * refused (415, or 403 when the form's token is still to be checked, so anti-forgery is said first). The forwarder streams a raw upload
 * to the same routes.
 *
 * ANTI-FORGERY. When the form's token is its only proof (`pending`: `csrf.ts` deferred it), the token must be the form's FIRST part and
 * right, or nothing is read: no field is taken and no byte of a file is read without it, and the session is not renewed before it (the
 * caller asks for the person's token in `open`, after the check: `accessToken.ts`). `_csrf` is never copied into the query. Every
 * field must come before the file (the query goes before the bytes); one file only; a file must be chosen.
 *
 * LIMITS. A declared length over the cap (with the form's envelope) is refused before a byte is read; a file past the cap is refused as it
 * streams. What it refuses it answers as `{ kind: "refused", status, detail }`, in words; the caller answers the browser. A browser that
 * stops sending is `stalled`; one that goes away is `gone`, and the call begun to the Conduit is then not a whole upload.
 *
 * The caller opens the call to the Conduit (`open`, given the route's method and the query) and reads its answer: the forwarder passes
 * it through, the page reads it. `beforeFile`, given only by the page, may refuse once the fields are in and before the file's first byte.
 */
import type { ClientRequest } from "node:http";

import { tokenChecked } from "./accessToken.js";
import { CSRF_REFUSED, tokensMatch } from "./csrf.js";
import { MultipartRefusal, boundaryOf, readMultipart } from "./multipart.js";
import type { FileSink } from "./multipart.js";
import { BodyStalled } from "./bodyStall.js";
import type { SessionRecord } from "./sessionPolicy.js";

/**
 * The raw-body upload routes of the Conduit (`services/api/app.py`): the body is the file's bytes and its name is in the query. This table
 * is the allow-list for the form translation, and for the forwarder's streamed (never held) body.
 */
export const UPLOAD_ROUTES: ReadonlyArray<{ method: "POST" | "PUT"; path: RegExp }> = [
  { method: "POST", path: /^\/v1\/investigations\/[^/]+\/ingest\/source-files$/ },
  // Its dataset twin (FC14, R102): Load data's Connect uploads through the dataset, with no case.
  { method: "POST", path: /^\/v1\/datasets\/[^/]+\/ingest\/source-files$/ },
  { method: "PUT", path: /^\/v1\/investigations\/[^/]+\/boards\/[^/]+\/nodes\/[^/]+\/picture$/ },
  { method: "PUT", path: /^\/v1\/investigations\/[^/]+\/nodes\/[^/]+\/picture$/ },
  { method: "POST", path: /^\/v1\/investigations\/[^/]+\/documents$/ },
];

export function uploadRouteFor(path: string): { method: "POST" | "PUT"; path: RegExp } | undefined {
  return UPLOAD_ROUTES.find((route) => route.path.test(path));
}

/** What a form's boundaries and headers add to a file's bytes. */
export const FORM_ENVELOPE_ALLOWANCE = 1024 * 1024;

export const FORM_UPLOAD_WORDS = {
  notAFileRoute:
    "That address does not take a file sent as a form. Choose the file from the page that offers it, or send it without a form.",
  unreadable: "The form could not be read. Go back and send it again.",
  fieldsFirst: "The form's fields must come before its file. Go back and send it again.",
  oneFile: "Send one file at a time.",
  noFileChosen: "No file was chosen. Go back and choose one.",
  noFileSent: "No file was sent. Go back and choose one.",
} as const;

/** Waits until a stream can take more, or can take no more. */
export function drained(target: ClientRequest): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      target.off("drain", done);
      target.off("close", done);
      target.off("error", done);
      resolve();
    };
    target.once("drain", done);
    target.once("close", done);
    target.once("error", done);
  });
}

export interface FormUpload {
  /** The canonical path of the Conduit's route the file is for. */
  path: string;
  /** The browser's method. */
  method: string;
  contentType: string | undefined;
  /** The browser's declared length, when it declared one. */
  declared: number | undefined;
  /** The form's token is its only proof (`csrfDeferred`): it must be the first part, and right. */
  pending: boolean;
  /** The person's session: its anti-forgery token, and the record whose renewal waits for this check (`accessToken.ts`). */
  session: SessionRecord;
  /** The most bytes a file may have. */
  maxBytes: number;
  /** The words for a file over `maxBytes`. */
  tooLarge: string;
  /** The browser's body, as it arrives (with the stall limit); asked for only once the request has passed every check before it. */
  body: () => AsyncIterable<Buffer>;
  /** Asked once the fields are in and before the file's first byte: a refusal refuses the upload. */
  beforeFile?: (fields: URLSearchParams, filename: string) => MultipartRefusal | undefined;
  /**
   * Opens the call to the Conduit with the route's method and the query (the fields and the name): the file's bytes are written to it.
   * Asked only after the form's token has been checked, so this is where a caller asks for the person's token (a renewal). What it
   * throws, `translateFormUpload` throws.
   */
  open: (method: "POST" | "PUT", query: string) => ClientRequest | Promise<ClientRequest>;
  /** Whether the answer to the browser has begun: the rest of the file is then read and dropped. */
  settled: () => boolean;
}

/** The caller's `open` failed (the person's token could not be had, say): its own error is thrown on, not taken for a browser gone. */
class OpenFailed extends Error {
  constructor(readonly reason: unknown) {
    super("the call to the Conduit could not be opened");
    this.name = "OpenFailed";
  }
}

export type FormUploadOutcome =
  | { kind: "sent" }
  | { kind: "refused"; status: number; detail: string }
  | { kind: "stalled" }
  | { kind: "gone" };

/**
 * Reads the form and streams its file to the Conduit's route. On `sent` the whole file has been written to the call `open` gave and the
 * caller ends it (unless the answer has begun); on anything else the caller answers the browser and abandons that call.
 */
export async function translateFormUpload(u: FormUpload): Promise<FormUploadOutcome> {
  const route = uploadRouteFor(u.path);
  if (route === undefined || (u.method !== "POST" && u.method !== route.method)) {
    // Anti-forgery before anything else is said about the request.
    return u.pending ? { kind: "refused", status: 403, detail: CSRF_REFUSED } : { kind: "refused", status: 415, detail: FORM_UPLOAD_WORDS.notAFileRoute };
  }
  const boundary = boundaryOf(u.contentType);
  if (boundary === undefined) return { kind: "refused", status: 422, detail: FORM_UPLOAD_WORDS.unreadable };
  if (u.declared !== undefined && u.declared > u.maxBytes + FORM_ENVELOPE_ALLOWANCE) return { kind: "refused", status: 413, detail: u.tooLarge };
  const fields = new URLSearchParams();
  let fileSeen = false;
  let size = 0;
  let parts = 0;
  let verified = !u.pending;
  try {
    await readMultipart(u.body(), boundary, {
      field(name, value) {
        const first = parts === 0;
        parts += 1;
        if (name === "_csrf") {
          // Never copied into the query or the body. Where the token is the form's only proof, it must be the first part and right.
          if (!verified) {
            if (!first || !tokensMatch(value, u.session.csrfToken)) throw new MultipartRefusal(403, CSRF_REFUSED);
            verified = true;
            tokenChecked(u.session);
          }
          return;
        }
        if (!verified) throw new MultipartRefusal(403, CSRF_REFUSED);
        // The query goes before the bytes, so every field must come before the file.
        if (fileSeen) throw new MultipartRefusal(422, FORM_UPLOAD_WORDS.fieldsFirst);
        fields.append(name, value);
      },
      async file(_name, filename): Promise<FileSink> {
        // Before a byte of the file is read: no proof, no upload.
        if (!verified) throw new MultipartRefusal(403, CSRF_REFUSED);
        if (fileSeen) throw new MultipartRefusal(422, FORM_UPLOAD_WORDS.oneFile);
        // The page's own check of its fields (and of a file not chosen, so that it says every problem at once); the forwarder has none.
        const refused = u.beforeFile?.(fields, filename);
        if (refused !== undefined) throw refused;
        if (filename === "") throw new MultipartRefusal(422, FORM_UPLOAD_WORDS.noFileChosen);
        fileSeen = true;
        fields.set("name", filename);
        let up: ClientRequest;
        try {
          up = await u.open(route.method, fields.toString());
        } catch (error) {
          throw new OpenFailed(error);
        }
        return {
          async write(chunk) {
            size += chunk.length;
            if (size > u.maxBytes) throw new MultipartRefusal(413, u.tooLarge);
            if (u.settled() || up.destroyed) return;
            if (!up.write(chunk)) await drained(up);
          },
        };
      },
      fileEnd() {
        // Not ended here: a field after the file is still to be refused, and a call the Conduit has not been told is finished is one it
        // does not act on. It ends when the whole form has been read.
      },
    });
  } catch (error) {
    if (error instanceof OpenFailed) throw error.reason;
    if (error instanceof MultipartRefusal) return { kind: "refused", status: error.status, detail: error.detail };
    if (error instanceof BodyStalled) return { kind: "stalled" };
    // The browser went away mid-form: what the Conduit has is not a whole upload, so it is abandoned, not ended.
    return { kind: "gone" };
  }
  if (!fileSeen) return { kind: "refused", status: 422, detail: FORM_UPLOAD_WORDS.noFileSent };
  return { kind: "sent" };
}
