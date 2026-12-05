/**
 * The Studio pages' own calls to the Conduit, as the person (slice IS5a; ADR-152 decision 5).
 *
 * A server-rendered page reads and writes through the same door a script's call takes (`forward.ts`): the Conduit's address is
 * the forwarder's setting (`OSPREY_PAGES_CONDUIT_URL`), the bearer is the person's, from `accessTokenFor`, and the Conduit
 * authorises every route itself (rules 3 and 4): this adds no access rule of its own, and the page's words about a right are
 * words only. What is sent is built here, one header at a time: `Authorization`, `Accept` and, for a JSON body, `Content-Type`.
 * Nothing the browser sent goes on: not its cookie, its anti-forgery token, its address or its headers. A redirect is never
 * followed. The path is made from segments each encoded as one piece (`v1`), so a dataset's name cannot change the route.
 *
 * Nothing is logged here but a fixed phrase and a status: not a body (a release folder can hold recipes and mappings), not a
 * token, not an address.
 *
 * **A call that waits for a model** (slice GA1b: the Ask page's question) carries its own signal (`Call.deadline`: the page gives it
 * the shared package's 16-minute bound), in place of the upstream setting's whole-call bound, which every other call keeps unchanged.
 * Such a call is sent with `node:http` (or `node:https`), as the forwarder sends (`forward.ts`), with no agent and no timeout of its
 * own, because Node's own `fetch` stops waiting for an answer's headers after 300 seconds whatever signal it is given (undici's
 * `headersTimeout`; measured on this Node: `UND_ERR_HEADERS_TIMEOUT` after 302 seconds under a 3,600-second signal, GA1b's report): a
 * question to the deployment's own model, which the Conduit lets run for 900 seconds, would be cut at five minutes. The signal firing is
 * `ConduitDeadline`, told apart from a Conduit that could not be reached, since the Conduit may still finish.
 */
import { request as httpRequest } from "node:http";
import type { IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";

import { SessionEnded, accessTokenFor } from "./accessToken.js";
import type { ForwardSettings } from "./config.js";
import { noteRead } from "./requestReads.js";
import type { SessionRecord } from "./sessionPolicy.js";

export interface Reply {
  status: number;
  /** The body as JSON, or `undefined` when it was not. */
  json: unknown;
  /** The body as text: a release's file is text. */
  text: string;
  /** The answer's media type alone (`image/png`), when it said one (slice AD4b: the logo's kind). */
  type?: string;
}

export interface Call {
  /** `PUT` and `DELETE` are the draft's (slice IS2a): a save and a discard, each carrying the version the person's copy was read at.
   * `PATCH` is a drawn item's change (slice GG4d: `PATCH .../board-items/{item_id}`, only what changed), and the site plan's control
   * points (slice GG5e1). */
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** A path made by `v1`. */
  path: string;
  query?: Record<string, string | number | boolean>;
  json?: unknown;
  /** A call that waits for a model (slice GA1b): its own bound, in place of the upstream setting's. When it fires the call is abandoned
   * and `ConduitDeadline` is thrown; the Conduit may still finish. */
  deadline?: AbortSignal;
  /** A file's bytes, sent as they are with their own type and a computed length, never logged (slice AD4b: the Themes logo, PNG or
   * SVG). Never with `json`. */
  bytes?: { data: Buffer; type: "image/png" | "image/svg+xml" };
  /**
   * A `multipart/form-data` body (slice GG5e1, the site plan's upload, the owner's Q1 (a)): its fields, then its one file, built here
   * by `fetch`'s own `FormData` (it writes the boundary). Only the site plans page sends one, after its own reader has checked the
   * anti-forgery token and the right before any byte of the file was read; the forwarder still refuses a multipart post to that path.
   */
  multipart?: { fields: Record<string, string>; file: { name: string; filename: string; data: Buffer } };
  /** A file's bytes sent as they are, with the content type named (slice GG4f2: a picture's upload, `PUT .../picture`); never with
   * `json`. The bytes are not read, changed or logged here. */
  raw?: { data: Buffer; contentType: string };
}

/** The Conduit could not be reached, or gave no answer in time. The reason is never kept: it could name an address. */
export class ConduitUnreachable extends Error {
  override name = "ConduitUnreachable";
}

/** A call's own deadline (`Call.deadline`) fired before the Conduit answered: it may still be working. */
export class ConduitDeadline extends ConduitUnreachable {
  override name = "ConduitDeadline";
}

/** `/v1/` and each segment encoded as one piece. */
export function v1(...segments: string[]): string {
  return `/v1/${segments.map((segment) => encodeURIComponent(segment)).join("/")}`;
}

export type Conduit = (call: Call) => Promise<Reply>;

/**
 * The Conduit as the person, with the person's token asked for at its first call and not before (0.7.5, review M3): for a page that
 * must hand its upload reader a Conduit before that reader has checked the form's token. A token that cannot be had is the Conduit
 * unreachable, as `conduitFor`'s callers say it; a session the provider has ended is thrown on, for the app's answer.
 */
export function conduitWhenAsked(settings: ForwardSettings, auth: SessionRecord, log: (message: string) => void = () => undefined): Conduit {
  let ready: Promise<Conduit> | undefined;
  return async (call) => {
    ready ??= conduitFor(settings, auth, log);
    let conduit: Conduit;
    try {
      conduit = await ready;
    } catch (error) {
      if (error instanceof SessionEnded) throw error;
      log("pages: the person's access could not be prepared (502)");
      throw new ConduitUnreachable();
    }
    return conduit(call);
  };
}

export async function conduitFor(
  settings: ForwardSettings,
  auth: SessionRecord,
  log: (message: string) => void = () => undefined,
): Promise<Conduit> {
  const token = await accessTokenFor(auth);
  const base = new URL(settings.conduitUrl);
  return async (call) => {
    const url = new URL(call.path, base);
    for (const [key, value] of Object.entries(call.query ?? {})) url.searchParams.set(key, String(value));
    const headers: Record<string, string> = { Authorization: `Bearer ${token}`, Accept: "application/json" };
    let body: string | FormData | ArrayBuffer | Blob | undefined;
    if (call.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(call.json);
    } else if (call.bytes !== undefined) {
      // A Blob of the bytes: fetch sends its length, computed, and the type is set here, once.
      headers["Content-Type"] = call.bytes.type;
      body = new Blob([new Uint8Array(call.bytes.data)]);
    } else if (call.multipart !== undefined) {
      const form = new FormData();
      for (const [name, value] of Object.entries(call.multipart.fields)) form.append(name, value);
      const { name, filename, data } = call.multipart.file;
      form.append(name, new Blob([new Uint8Array(data)]), filename);
      body = form;
    } else if (call.raw !== undefined) {
      headers["Content-Type"] = call.raw.contentType;
      // A copy in a buffer of its own: the bytes exactly as given, whatever pool the caller's came from.
      const bytes = new ArrayBuffer(call.raw.data.length);
      new Uint8Array(bytes).set(call.raw.data);
      body = bytes;
    }
    // The deadline path writes with `http.request`, so a file goes as its own bytes there, not as the Blob `fetch` takes; a multipart
    // body goes by `fetch` alone.
    if (call.deadline !== undefined && !(body instanceof FormData)) {
      const raw = call.bytes !== undefined ? new Uint8Array(call.bytes.data) : body instanceof ArrayBuffer ? new Uint8Array(body) : typeof body === "string" ? body : undefined;
      return waiting(url, call.method ?? "GET", headers, raw, call.deadline, log);
    }
    let response: Response;
    try {
      response = await fetch(url, {
        method: call.method ?? "GET",
        headers,
        ...(body === undefined ? {} : { body }),
        redirect: "manual",
        signal: AbortSignal.timeout(settings.upstreamTimeoutSeconds * 1000),
      });
    } catch {
      log("pages: studio: the Conduit could not be reached (502)");
      throw new ConduitUnreachable();
    }
    let text: string;
    try {
      text = await response.text();
    } catch {
      log("pages: studio: the Conduit's answer could not be read (502)");
      throw new ConduitUnreachable();
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    if (response.status >= 500) log(`pages: studio: the Conduit answered ${response.status}`);
    const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
    const reply: Reply = { status: response.status, json, text, ...(type ? { type } : {}) };
    // The person's own case list, kept for this request alone, so the frame does not read it again (`requestReads.ts`).
    noteRead(call.method ?? "GET", url, reply);
    return reply;
  };
}

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** A call that waits for a model: no agent, no socket timeout, no headers timeout; only `deadline` ends it before the answer. */
function waiting(url: URL, method: string, headers: Record<string, string>, body: string | Uint8Array | undefined, deadline: AbortSignal, log: (message: string) => void): Promise<Reply> {
  return new Promise<Reply>((resolve, reject) => {
    const deadlineReached = (): void => log("pages: studio: the Conduit gave no answer within the call's own deadline");
    if (deadline.aborted) {
      deadlineReached();
      reject(new ConduitDeadline());
      return;
    }
    let settled = false;
    const settle = (): boolean => {
      if (settled) return false;
      settled = true;
      deadline.removeEventListener("abort", onAbort);
      return true;
    };
    const fail = (error: ConduitUnreachable): void => {
      if (settle()) reject(error);
    };
    const send = url.protocol === "https:" ? httpsRequest : httpRequest;
    const sized = body === undefined ? headers : { ...headers, "Content-Length": String(Buffer.byteLength(body)) };
    // A redirect is never followed: `http.request` does not.
    const sent = send(url, { method, headers: sized, agent: false }, (answer: IncomingMessage) => {
      const chunks: Buffer[] = [];
      answer.on("data", (chunk: Buffer) => chunks.push(chunk));
      answer.on("error", () => {
        if (deadline.aborted) return fail(new ConduitDeadline());
        log("pages: studio: the Conduit's answer could not be read (502)");
        fail(new ConduitUnreachable());
      });
      answer.on("end", () => {
        if (!settle()) return;
        const status = answer.statusCode ?? 502;
        const text = Buffer.concat(chunks).toString("utf8");
        if (status >= 500) log(`pages: studio: the Conduit answered ${status}`);
        const type = String(answer.headers["content-type"] ?? "").split(";")[0]?.trim().toLowerCase();
        resolve({ status, json: parsed(text), text, ...(type ? { type } : {}) });
      });
    });
    function onAbort(): void {
      deadlineReached();
      fail(new ConduitDeadline());
      sent.destroy();
    }
    deadline.addEventListener("abort", onAbort, { once: true });
    sent.on("error", () => {
      if (deadline.aborted) return fail(new ConduitDeadline());
      log("pages: studio: the Conduit could not be reached (502)");
      fail(new ConduitUnreachable());
    });
    sent.end(body);
  });
}
