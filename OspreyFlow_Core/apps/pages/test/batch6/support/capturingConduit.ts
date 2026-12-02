/**
 * A recorded Conduit that also keeps each request's body (0.7.5 batch 6): the kit's recorded Conduit (`test/kit/page.ts`, a foundation
 * file no batch edits) keeps the request line alone, and a slice whose test must show what a POST asked needs the body too.
 *
 * It answers from a `Recording` exactly as the kit's does (the query-matched answer first, then the bare one; 501 for anything not
 * recorded), and refuses a request with no bearer. It cannot know the kit's own random bearer, so it keeps each request's and the test
 * checks they are all one and the same: the person's own, never none.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { Recording } from "../../kit/page.js";

export interface Captured {
  url: string;
  /** Each request, in order: its line, its JSON body (if any) and its bearer. */
  seen: { request: string; body: unknown; bearer: string | undefined }[];
  close(): Promise<void>;
}

export async function capturingConduit(rec: Recording): Promise<Captured> {
  const seen: Captured["seen"] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://recorded");
      const bare = `${req.method} ${url.pathname}`;
      const withQuery = `${bare}${url.search}`;
      const send = (status: number, body: unknown): void => {
        if (body === undefined) {
          res.writeHead(status);
          res.end();
          return;
        }
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      const auth = req.headers.authorization;
      if (typeof auth !== "string" || !auth.startsWith("Bearer ")) return send(401, { detail: "Not authenticated" });
      if (bare === "POST /v1/session-events") return send(202, undefined);
      const text = Buffer.concat(chunks).toString("utf8");
      seen.push({ request: bare, body: text === "" ? undefined : (JSON.parse(text) as unknown), bearer: auth });
      const answer = rec.answers.find((a) => a.request === withQuery) ?? rec.answers.find((a) => a.request === bare);
      if (!answer) return send(501, { detail: `no recording: ${withQuery}` });
      send(answer.status, answer.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    seen,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
