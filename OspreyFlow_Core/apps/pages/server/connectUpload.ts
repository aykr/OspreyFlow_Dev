/**
 * Connect's "From your computer" on the GOV.UK tree (slice IS5f1, round 2; ADR-067; scenario CN11 and CN12). Part of
 * `studioConnect.ts`'s page:
 *
 *   POST /studio/connect?dataset=<dataset>[&pipeline=<id>]   `multipart/form-data`: one file, sent on to
 *                                                            `POST /v1/datasets/{dataset}/ingest/source-files?name=`
 *
 * The form is read by the one shared form translation the `/v1` forwarder and the document page also call (`formUpload.ts`,
 * `translateFormUpload`; the owner's answer to GG3e's question 3, (a)), whose allow-list already holds this route. So the page holds no
 * reader of its own: the form's token must be its first part and right before a byte of the file is read (`csrf.ts` defers it for this
 * page's path, `upload: true`), the file's bytes are streamed to the route as they arrive and never held, and a declared length over the
 * cap is refused before a byte is read. The page reads the route's answer itself: a file kept is a `303` back to Connect with that file
 * chosen as the source (held once in the session, never in the address); a refusal is the route's `detail` sentence, said on the form;
 * the right, the role or the dataset's gate refused is the one sentence.
 */
import { request as httpRequest } from "node:http";
import type { ClientRequest } from "node:http";
import { request as httpsRequest } from "node:https";

import type { Request, Response } from "express";

import { SessionEnded, accessTokenFor } from "./accessToken.js";
import { untilStalled } from "./bodyStall.js";
import { v1 } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { CSRF_REFUSED, csrfDeferred } from "./csrf.js";
import { FORM_UPLOAD_WORDS, translateFormUpload } from "./formUpload.js";
import { MultipartRefusal } from "./multipart.js";

declare module "express-session" {
  interface SessionData {
    /** A file just uploaded on Connect: chosen as the source at the page's next view, once (slice IS5f1). */
    connectChosen?: { datasetId: string; location: string; name: string };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
  bodyStallMs: number;
}

/** What the upload's outcome asks of the page: drawn again with a problem or a refusal, or nothing (already answered). */
export type UploadOutcome = { kind: "problem"; status: number; words: string } | { kind: "refused"; status: number } | { kind: "done" };

export const UPLOAD_WORDS = {
  tooLarge: "That file is larger than the upload limit.",
  stalled: "The file stopped arriving before it was whole, so nothing was kept. Choose it again.",
  failed: "Uploading the file could not be carried out just now. Nothing was kept. Try again in a few minutes.",
} as const;

/** After a refusal before the body was read: take what the browser is still sending, up to a limit and a time, so it can read the answer. */
function drain(req: Request): void {
  let seen = 0;
  req.on("data", (chunk: Buffer) => {
    seen += chunk.length;
    if (seen > 1024 * 1024) req.destroy();
  });
  req.resume();
  const timer = setTimeout(() => req.destroy(), 5000);
  timer.unref();
  req.once("close", () => clearTimeout(timer));
}

class UpstreamTimeout extends Error {}
type Answer = { status: number; json: unknown } | "unreachable" | "timeout";

/** Streams the form's one file to the route as the person, and says what came of it; a success has redirected already. */
export async function uploadPost(req: Request, res: Response, datasetId: string, back: string): Promise<UploadOutcome> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    drain(req);
    return { kind: "problem", status: 503, words: UPLOAD_WORDS.failed };
  }
  const forward = settings.forward;
  // The person's token is asked for in `open`, once the form's token has been checked (review M2): never before, so that a forgery
  // makes no exchange with the identity provider.
  const path = v1("datasets", datasetId, "ingest", "source-files");
  const base = new URL(forward.conduitUrl);
  const transport = base.protocol === "https:" ? httpsRequest : httpRequest;
  let upstream: ClientRequest | undefined;
  let answered = false;
  let settle: (answer: Answer) => void = () => undefined;
  const answer = new Promise<Answer>((resolve) => (settle = resolve));
  const open = async (method: "POST" | "PUT", query: string): Promise<ClientRequest> => {
    const token = await accessTokenFor(auth);
    const created = transport({
      hostname: base.hostname.replace(/^\[|\]$/g, ""),
      port: base.port || undefined,
      method,
      path: `${path}?${query}`,
      // Built here, one by one: the person's bearer, and nothing of the browser's.
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/octet-stream" },
      agent: false,
      timeout: forward.upstreamTimeoutSeconds * 1000,
    });
    created.on("timeout", () => created.destroy(new UpstreamTimeout()));
    created.on("error", (error) => {
      answered = true;
      settle(error instanceof UpstreamTimeout ? "timeout" : "unreachable");
    });
    created.on("response", (reply) => {
      answered = true;
      const parts: Buffer[] = [];
      let size = 0;
      reply.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size <= 64 * 1024) parts.push(chunk);
      });
      reply.on("end", () => {
        let json: unknown;
        try {
          json = JSON.parse(Buffer.concat(parts).toString("utf8"));
        } catch {
          json = undefined;
        }
        settle({ status: reply.statusCode ?? 502, json });
      });
      reply.on("error", () => settle("unreachable"));
    });
    upstream = created;
    return created;
  };
  const declaredRaw = req.headers["content-length"];
  let outcome: Awaited<ReturnType<typeof translateFormUpload>>;
  try {
    outcome = await translateFormUpload({
      path,
      method: req.method,
      contentType: req.headers["content-type"],
      declared: declaredRaw !== undefined && /^\d+$/.test(declaredRaw) ? Number(declaredRaw) : undefined,
      pending: csrfDeferred(req),
      session: auth,
      maxBytes: forward.uploadMaxBytes,
      tooLarge: UPLOAD_WORDS.tooLarge,
      body: () => untilStalled(req.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>, settings.bodyStallMs),
      // The form has no field of its own beyond the token: any other is a form this page did not draw.
      beforeFile: (fields) => ([...fields.keys()].length > 0 ? new MultipartRefusal(422, FORM_UPLOAD_WORDS.unreadable) : undefined),
      open,
      settled: () => answered,
    });
  } catch (error) {
    // The person's token, asked for once the form's was checked, could not be had.
    upstream?.destroy();
    if (error instanceof SessionEnded) throw error;
    drain(req);
    return { kind: "problem", status: 502, words: UPLOAD_WORDS.failed };
  }
  if (outcome.kind !== "sent") {
    upstream?.destroy();
    if (outcome.kind === "gone") return { kind: "done" };
    if (outcome.kind === "stalled") {
      settings.log("pages: connect: the browser stopped sending its file (408)");
      res.once("finish", () => req.destroy());
      return { kind: "problem", status: 408, words: UPLOAD_WORDS.stalled };
    }
    drain(req);
    if (outcome.status === 403 && outcome.detail === CSRF_REFUSED) {
      // The form's token refused: the anti-forgery page, as `csrf.ts` answers a page's form, and nothing more.
      res.status(403).render("error", {
        title: "Request not carried out",
        message: "This request could not be checked, so it was not carried out. Go back, reload the page and try again.",
      });
      return { kind: "done" };
    }
    return { kind: "problem", status: outcome.status, words: outcome.detail };
  }
  if (!answered) upstream?.end();
  const got = await answer;
  if (got === "unreachable" || got === "timeout") {
    settings.log(`pages: connect: the Conduit ${got === "timeout" ? "gave no answer in time (504)" : "could not be reached (502)"}`);
    return { kind: "problem", status: got === "timeout" ? 504 : 502, words: UPLOAD_WORDS.failed };
  }
  if (got.status === 401 || got.status === 403 || got.status === 404) return { kind: "refused", status: got.status };
  const said = got.json as { source_location?: unknown; name?: unknown; detail?: unknown; error?: unknown } | undefined;
  if (got.status === 201 && typeof said?.source_location === "string") {
    req.session.connectChosen = { datasetId, location: said.source_location, name: typeof said.name === "string" ? said.name : said.source_location };
    res.redirect(303, back);
    return { kind: "done" };
  }
  if (got.status >= 400 && got.status < 500) {
    // The upload's refusals are its `detail` sentences (400, 409, 413, 415, 503 included below); a composite's is its words.
    if (typeof said?.detail === "string" && said.detail.trim() !== "") return { kind: "problem", status: got.status, words: said.detail };
  }
  if (got.status === 503 && typeof said?.detail === "string") return { kind: "problem", status: 503, words: said.detail };
  return { kind: "problem", status: 502, words: UPLOAD_WORDS.failed };
}
