/**
 * The test kit's page opener and recorded Conduit (0.7.5 foundation, slice K2): a page opened signed in, in the page
 * service's own app, against Conduit answers recorded in `test/recorded/<name>.json`. No store (the session store is in
 * memory), no container, no stack.
 *
 * A recording is a list of answers, each `"METHOD /path"` (or `"METHOD /path?query"`, matched first when the query is the
 * same) with the status and body the Conduit gave. An answer may also say `when`: top-level fields of the JSON body the request must
 * send, each equal, so one path asked two ways is answered each its own way (FC6 part 4: the timeline's count and its kinds' counts,
 * both `POST /v1/analytics/histogram`); an answer with a `when` that matches is taken before one with none, and a request no `when`
 * fits and no plain answer holds is answered by the first of its path, as before `when` was read (a recording made for another
 * harness, `graph-timeline.json`, keeps its answers). The recorded Conduit:
 *  - refuses, as the real one does, any request that does not carry the person's own bearer (401);
 *  - answers a request it holds no recording for with 501, and the page's test fails naming it: a page is never quietly
 *    given an answer nobody recorded;
 *  - answers the sign-in's own report (`POST /v1/session-events`, sent in the background) itself: it is the sign-in's
 *    request, not the page's, and appears in neither `calls` nor `unrecorded`.
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import type { Response } from "supertest";

import { createApp } from "../../server/app.js";
import type { AppDeps } from "../../server/app.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const RECORDED_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "recorded");
const SIGN_IN_REPORT = "POST /v1/session-events";

export interface Answer {
  request: string;
  /** Top-level fields of the request's JSON body, each equal (compared as JSON), for this answer to be taken. */
  when?: Record<string, unknown>;
  status: number;
  body?: unknown;
}

/** Whether a request's body sends each of `when`'s fields with the same value. */
function sends(body: string, when: Record<string, unknown>): boolean {
  let sent: unknown;
  try {
    sent = JSON.parse(body);
  } catch {
    return false;
  }
  if (typeof sent !== "object" || sent === null) return false;
  return Object.entries(when).every(([key, value]) => JSON.stringify((sent as Record<string, unknown>)[key]) === JSON.stringify(value));
}

export interface Recording {
  about?: string;
  answers: Answer[];
}

/** The recording `test/recorded/<name>.json`. */
export function recording(name: string): Recording {
  return JSON.parse(readFileSync(join(RECORDED_DIR, `${name}.json`), "utf8")) as Recording;
}

export interface RecordedConduit {
  url: string;
  /** Every request the page made, as `"METHOD /path"`, in order. */
  calls: string[];
  /** The requests no answer was recorded for. */
  unrecorded: string[];
  /** Batch 9: each request that carried a body, as `"METHOD /path"` with the body as sent (text), in order. */
  sent: { request: string; body: string }[];
  close(): Promise<void>;
}

const open: { close(): Promise<void> }[] = [];

/** Closes every recorded Conduit the kit opened. A test file calls it in `afterEach`. */
export async function closeAll(): Promise<void> {
  while (open.length > 0) await open.pop()?.close();
}

/** A Conduit on a free port that answers only from `rec`, and only to `token`. */
export async function recordedConduit(rec: Recording, token: string): Promise<RecordedConduit> {
  const calls: string[] = [];
  const unrecorded: string[] = [];
  const sent: { request: string; body: string }[] = [];
  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://recorded");
    const withQuery = `${req.method} ${url.pathname}${url.search}`;
    const bare = `${req.method} ${url.pathname}`;
    const send = (status: number, body: unknown): void => {
      if (body === undefined) {
        res.writeHead(status);
        res.end();
        return;
      }
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      if (req.headers.authorization !== `Bearer ${token}`) return send(401, { detail: "Not authenticated" });
      if (bare === SIGN_IN_REPORT) return send(202, undefined);
      calls.push(bare);
      const body = Buffer.concat(chunks).toString("utf8");
      if (body !== "") sent.push({ request: bare, body });
      const fits = (a: Answer, request: string, conditioned: boolean): boolean =>
        a.request === request && (conditioned ? a.when !== undefined && sends(body, a.when) : a.when === undefined);
      const answer =
        rec.answers.find((a) => fits(a, withQuery, true)) ??
        rec.answers.find((a) => fits(a, bare, true)) ??
        rec.answers.find((a) => fits(a, withQuery, false)) ??
        rec.answers.find((a) => fits(a, bare, false)) ??
        rec.answers.find((a) => a.request === withQuery) ??
        rec.answers.find((a) => a.request === bare);
      if (!answer) {
        unrecorded.push(withQuery);
        return send(501, { detail: `no recording: ${withQuery}` });
      }
      send(answer.status, answer.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const conduit: RecordedConduit = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    unrecorded,
    sent,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
  open.push(conduit);
  return conduit;
}

export interface OpenOptions {
  /** The recording's name under `test/recorded/`, or the recording itself. */
  recording: string | Recording;
  /** Who the person is to the sign-in. */
  subject?: string;
  /** More of the app's settings, for a page that needs one. */
  app?: Partial<AppDeps>;
}

export interface OpenedPage {
  /** The address the page was served at (after any redirect the kit followed). */
  url: string;
  status: number;
  /** The page as served. */
  html: string;
  /** Its visible words, one space between. */
  text: string;
  res: Response;
  app: Express;
  /** The session cookie, as the browser sends it back. */
  cookie: string;
  calls: string[];
  unrecorded: string[];
  conduit: RecordedConduit;
}

/** Signs a person in to a fresh app and opens `path`. Fails, naming each request, when the page made one no answer was
 * recorded for. */
export async function openPage(path: string, options: OpenOptions): Promise<OpenedPage> {
  const rec = typeof options.recording === "string" ? recording(options.recording) : options.recording;
  const token = bearer();
  const conduit = await recordedConduit(rec, token);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token, options.subject),
    sessionSecret: generateSecret(48),
    pages: ALL_PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 },
    ...options.app,
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  conduit.calls.splice(0);
  const res = await request(app).get(path).set("Cookie", cookie);
  if (conduit.unrecorded.length > 0) {
    throw new Error(`${path} made request(s) with no recording: ${conduit.unrecorded.join(", ")}`);
  }
  return { url: path, status: res.status, html: res.text, text: textOf(res.text), res, app, cookie, calls: conduit.calls, unrecorded: conduit.unrecorded, conduit };
}
