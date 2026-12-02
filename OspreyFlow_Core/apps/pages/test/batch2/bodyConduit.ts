/**
 * Batch 2's own addition to the kit (the kit's files are the foundation's, and shared): a recorded Conduit that also keeps each request's
 * body, for a test that must say exactly what a page sent. It answers from a `Recording` as the kit's does (`"METHOD /path?query"` first,
 * then `"METHOD /path"`; 501 for anything unrecorded, listed in `unrecorded`), refuses a request with no bearer as the real one does
 * (401), and answers the sign-in's own report itself. Open a page against it with the kit's `openPage(path, { recording, app: { forward:
 * forwardTo(conduit) } })`: the kit's own Conduit is then not asked.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { Recording } from "../kit/page.js";

export interface Sent {
  request: string;
  body: unknown;
}

export interface BodyConduit {
  url: string;
  sent: Sent[];
  unrecorded: string[];
  close(): Promise<void>;
}

const open: BodyConduit[] = [];

export async function closeBodies(): Promise<void> {
  while (open.length > 0) await open.pop()?.close();
}

export async function bodyConduit(rec: Recording): Promise<BodyConduit> {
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
      sent.push({ request: bare, body: text === "" ? undefined : (JSON.parse(text) as unknown) });
      const answer = rec.answers.find((a) => a.request === withQuery) ?? rec.answers.find((a) => a.request === bare);
      if (!answer) {
        unrecorded.push(withQuery);
        return reply(501, { detail: `no recording: ${withQuery}` });
      }
      reply(answer.status, answer.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const conduit: BodyConduit = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    sent,
    unrecorded,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
  open.push(conduit);
  return conduit;
}

/** The app's forwarder settings for this Conduit, as the kit gives its own. */
export const forwardTo = (conduit: BodyConduit) => ({ conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 });
