/**
 * Batch 8's own addition to the kit (the kit's files are the foundation's, and shared; batch 2's `bodyConduit.ts` is batch 2's): a recorded
 * Conduit for a page that asks one path twice with different bodies (the graph page's timeline asks `POST /v1/analytics/histogram` by
 * the day and by weekday and hour). An answer may carry `when`, a part of the request body it answers: every key it names must be in the
 * body with the same value, objects compared key by key the same way. An answer with a matching `when` is taken first, then one with no
 * `when`; the query form (`"METHOD /path?query"`) before the bare path, as the kit does. Like the kit's, it refuses a request with no
 * bearer (401), answers anything unrecorded with 501 and lists it in `unrecorded`, and answers the sign-in's own report itself. It also
 * keeps each request's body in `sent`, so a test can say exactly what the page asked.
 *
 * Which test fails if this is broken: `graph-timeline.test.ts`'s B8D2 asks that the strip's read carries no window and B8D6 that the
 * compared case's read names that case; both read `sent`, and every timeline case reads the answer `when` picks.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";

export interface MatchedAnswer {
  request: string;
  when?: Record<string, unknown>;
  status: number;
  body?: unknown;
}

export interface MatchedRecording {
  about?: string;
  answers: MatchedAnswer[];
}

export interface Sent {
  request: string;
  body: unknown;
}

export interface MatchConduit {
  url: string;
  sent: Sent[];
  unrecorded: string[];
  close(): Promise<void>;
}

const open: MatchConduit[] = [];

export async function closeMatched(): Promise<void> {
  while (open.length > 0) await open.pop()?.close();
}

/** Whether `body` holds every key of `part` with the same value; objects compared the same way, anything else by its JSON. */
export function holds(body: unknown, part: unknown): boolean {
  if (typeof part !== "object" || part === null || Array.isArray(part)) return JSON.stringify(body) === JSON.stringify(part);
  if (typeof body !== "object" || body === null || Array.isArray(body)) return false;
  return Object.entries(part).every(([key, value]) => holds((body as Record<string, unknown>)[key], value));
}

export async function matchConduit(rec: MatchedRecording): Promise<MatchConduit> {
  const sent: Sent[] = [];
  const unrecorded: string[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://recorded");
      const bare = `${req.method} ${url.pathname}`;
      const withQuery = `${bare}${url.search}`;
      const reply = (status: number, body?: unknown): void => {
        if (body === undefined) {
          res.writeHead(status);
          res.end();
          return;
        }
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      if (!/^Bearer \S+$/.test(req.headers.authorization ?? "")) return reply(401, { detail: "Not authenticated" });
      if (bare === "POST /v1/session-events") return reply(202);
      const text = Buffer.concat(chunks).toString("utf8");
      const body = text === "" ? undefined : (JSON.parse(text) as unknown);
      sent.push({ request: bare, body });
      const fits = (a: MatchedAnswer, request: string): boolean => a.request === request && a.when !== undefined && holds(body, a.when);
      const plain = (a: MatchedAnswer, request: string): boolean => a.request === request && a.when === undefined;
      const answer =
        rec.answers.find((a) => fits(a, withQuery)) ??
        rec.answers.find((a) => fits(a, bare)) ??
        rec.answers.find((a) => plain(a, withQuery)) ??
        rec.answers.find((a) => plain(a, bare));
      if (!answer) {
        unrecorded.push(`${withQuery} ${text}`);
        return reply(501, { detail: `no recording: ${withQuery}` });
      }
      reply(answer.status, answer.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const conduit: MatchConduit = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    sent,
    unrecorded,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
  open.push(conduit);
  return conduit;
}

/** The kit's `openPage` against a matching Conduit; fails, naming each request, when the page made one nothing answered. */
export async function openMatched(path: string, rec: MatchedRecording, subject?: string): Promise<OpenedPage & { matched: MatchConduit }> {
  const matched = await matchConduit(rec);
  const page = await openPage(path, {
    recording: { answers: [] },
    ...(subject === undefined ? {} : { subject }),
    app: { forward: { conduitUrl: matched.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 } },
  });
  if (matched.unrecorded.length > 0) throw new Error(`${path} made request(s) with no recording: ${matched.unrecorded.join(", ")}`);
  return { ...page, matched };
}
