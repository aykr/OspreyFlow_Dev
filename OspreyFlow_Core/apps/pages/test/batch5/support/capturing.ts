/**
 * The kit's `openPage`, against recorded answers that also keeps each request's body (0.7.5 batch 5): for a test of what a write sends.
 * The kit's recorded Conduit (`test/kit/page.ts`) keeps the requests' names alone; this answers the same way (the person's bearer only,
 * 501 for a request no answer was recorded for) and keeps `METHOD /path` with the body as sent. Batch 6 has its own
 * (`test/batch6/support/capturingConduit.ts`); the conductor may fold one into the kit once the batches have landed.
 */
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { createApp } from "../../../server/app.js";
import { ALL_PAGES } from "../../../server/allPages.js";
import { MemorySessionStore } from "../../../server/sessionStore.js";
import type { OpenedPage, Recording } from "../../kit/page.js";
import { testClock } from "../../support/clock.js";
import { cookieFrom, request } from "../../support/http.js";
import { generateSecret } from "../../support/secret.js";
import { bearer, providerFor, textOf } from "../../support/studioWorld.js";

export interface Captured {
  request: string;
  body: string;
}

/** Opens `path` signed in, against `rec`; `sent` holds every request the page made, with its body. Close with `close()`. */
export async function openCapturing(path: string, rec: Recording): Promise<{ page: OpenedPage; sent: Captured[]; close(): Promise<void> }> {
  const token = bearer();
  const sent: Captured[] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://recorded");
      const bare = `${req.method} ${url.pathname}`;
      const send = (status: number, body?: unknown): void => {
        res.writeHead(status, body === undefined ? {} : { "content-type": "application/json" });
        res.end(body === undefined ? undefined : JSON.stringify(body));
      };
      if (req.headers.authorization !== `Bearer ${token}`) return send(401, { detail: "Not authenticated" });
      if (bare === "POST /v1/session-events") return send(202);
      sent.push({ request: bare, body: Buffer.concat(chunks).toString("utf8") });
      const answer = rec.answers.find((a) => a.request === `${bare}${url.search}`) ?? rec.answers.find((a) => a.request === bare);
      return answer === undefined ? send(501, { detail: `no recording: ${bare}` }) : send(answer.status, answer.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: ALL_PAGES,
    tree: "govuk",
    forward: { conduitUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  sent.splice(0);
  const res = await request(app).get(path).set("Cookie", cookie);
  const page = { url: path, status: res.status, html: res.text, text: textOf(res.text), res, app, cookie, calls: [], unrecorded: [] } as unknown as OpenedPage;
  return { page, sent, close: () => new Promise((resolve) => server.close(() => resolve())) };
}
