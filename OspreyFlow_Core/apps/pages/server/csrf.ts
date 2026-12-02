/**
 * Anti-forgery (ADR-152 decision 5). A cookie authenticates the browser's calls, so a state-changing
 * request needs a token that only a page of ours could have read: the synchroniser token held in the
 * session, sent in the `_csrf` form field or the `X-CSRF-Token` header, compared in constant time. On a `/v1` path a refusal
 * is JSON, and the body is the forwarder's to read (it may be a file): a script sends the header; a scripts-off form cannot
 * set one, so a url-encoded form carries `_csrf` as a field and a multipart form as its FIRST part, and the forwarder
 * checks it (`csrfDeferred`) before anything is sent on, and before any byte of a file is read. A header that is sent must be
 * right: a wrong one is not rescued by a form field.
 * A page route that takes a browser's file upload (a `PageModule` with `upload: true`, slice IS5a) is the one other place a
 * form's token is read from a multipart body by the route itself: it too is "deferred", for exactly the paths such pages
 * declare and for a multipart body only, and the route's reader (`upload.ts`) checks the token as the form's FIRST part before
 * a byte of any file is read. The document page's add form (slice GG3e) is read by the forwarder's own reader instead
 * (`formUpload.ts`, `translateFormUpload`), which checks it the same way. Any other page, and any other body, is checked here as before.
 * Default-deny: every method but GET, HEAD and OPTIONS needs it.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

import { isV1Path, rawPathOf, refuseJson } from "./v1.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const CSRF_REFUSED = "This request could not be checked, so it was not carried out. Reload the page and try again.";

/** The kind of form a `Content-Type` names, or undefined for anything else. */
export function formKind(contentType: string | undefined): "multipart" | "urlencoded" | undefined {
  if (contentType === undefined) return undefined;
  if (/^\s*multipart\/form-data\s*(;|$)/i.test(contentType)) return "multipart";
  if (/^\s*application\/x-www-form-urlencoded\s*(;|$)/i.test(contentType)) return "urlencoded";
  return undefined;
}

/** Requests on a `/v1` path whose token is in the form body: the forwarder reads it, and must check it before sending anything on. */
/**
 * Whether this request's anti-forgery check is left to a later reader, before any middleware has read it (0.7.5, slice A1): an
 * unsafe request with no token header whose body is a form that only a later reader may read, either an upload to an upload page
 * (its token is the form's first part, `upload.ts`) or a scripts-off form to `/v1` (the forwarder reads it). Nothing may act for
 * such a request before that reader has checked the token: not the access token's renewal, and not a read of the whole body.
 */
export function checkIsLater(req: Parameters<RequestHandler>[0], uploadPaths: ReadonlySet<string>): boolean {
  if (SAFE_METHODS.has(req.method) || headerToken(req) !== undefined) return false;
  const kind = formKind(req.headers["content-type"]);
  if (kind === undefined) return false;
  const path = rawPathOf(req);
  return isV1Path(path) || (kind === "multipart" && uploadPaths.has(path));
}

const deferred = new WeakSet<object>();
export function csrfDeferred(req: object): boolean {
  return deferred.has(req);
}

/** True only for two equal, non-empty strings. Both are hashed first, so the comparison takes the same time whatever their lengths. */
export function tokensMatch(supplied: unknown, expected: unknown): boolean {
  if (typeof supplied !== "string" || typeof expected !== "string") return false;
  if (supplied.length === 0 || expected.length === 0) return false;
  const a = createHash("sha256").update(supplied).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

function headerToken(req: Parameters<RequestHandler>[0]): string | undefined {
  const header = req.headers["x-csrf-token"];
  return typeof header === "string" && header.length > 0 ? header : undefined;
}

function bodyToken(req: Parameters<RequestHandler>[0]): unknown {
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null) return (body as Record<string, unknown>)["_csrf"];
  return undefined;
}

export function csrfProtection(options: { uploadPaths?: ReadonlySet<string> } = {}): RequestHandler {
  const uploadPaths = options.uploadPaths ?? new Set<string>();
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }
    const auth = req.session?.auth;
    const v1 = isV1Path(rawPathOf(req));
    const header = headerToken(req);
    if (auth && v1) {
      if (header !== undefined) {
        if (tokensMatch(header, auth.csrfToken)) {
          next();
          return;
        }
      } else if (formKind(req.headers["content-type"]) !== undefined) {
        // A scripts-off form cannot set a header. Its token is in the body, which only the forwarder reads (it may hold a
        // file): the forwarder checks it before it sends anything on, and refuses without it.
        deferred.add(req);
        next();
        return;
      }
    } else if (auth && header === undefined && uploadPaths.has(rawPathOf(req)) && formKind(req.headers["content-type"]) === "multipart") {
      // The upload page's own reader checks the token, as the form's first part, before reading any file.
      deferred.add(req);
      next();
      return;
    } else if (auth && tokensMatch(header ?? bodyToken(req), auth.csrfToken)) {
      next();
      return;
    }
    if (v1) {
      // A `/v1` call is a script's or a form's, and the Glass reads `detail`: the Conduit's own shape, in words.
      if (auth) {
        refuseJson(res, 403, CSRF_REFUSED);
      } else {
        refuseJson(res, 401, "You are not signed in, or your session has ended. Sign in again.");
      }
      return;
    }
    res.status(403).render("error", {
      title: "Request not carried out",
      message:
        "This request could not be checked, so it was not carried out. Go back, reload the page and try again.",
    });
  };
}
