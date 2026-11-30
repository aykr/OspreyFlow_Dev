/**
 * A `PATCH` in the page service's own calls to the Conduit (`conduit.ts`; slice GG4d: a drawn item's change is
 * `PATCH /v1/investigations/{id}/board-items/{item_id}`, and before it the calls were `GET`, `POST`, `PUT` and `DELETE`).
 *
 * Read at the far end, by a server on loopback: the method, the path, the body and the headers are what arrived, not what was
 * asked for. `tsc` (`npm run typecheck`, which reads `test/`) is what refuses this file where `Call` names no `PATCH`.
 */
import { randomUUID } from "node:crypto";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { conduitFor, v1 } from "../../server/conduit.js";
import type { SessionRecord } from "../../server/sessionPolicy.js";

interface Arrived {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingHttpHeaders;
  body: string;
}

const arrived: Arrived[] = [];
let server: Server;
let conduitUrl = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      arrived.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString("utf8") });
      res.writeHead(200, { "Content-Type": "application/json" }).end('{"changed":true}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  conduitUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe("a PATCH in the page service's own call to the Conduit", () => {
  it("arrives as a PATCH, with the person's bearer, a JSON body and no header beyond the three it builds", async () => {
    const token = randomUUID();
    const auth: SessionRecord = {
      v: 1,
      subject: "synthetic-subject",
      displayName: "A synthetic person",
      accessToken: token,
      refreshToken: "",
      csrfToken: randomUUID(),
      createdAt: Date.now(),
      idpSessionExpiresAt: Date.now() + 3_600_000,
    };
    const conduit = await conduitFor(
      { conduitUrl, bodyMaxBytes: 1_000_000, uploadMaxBytes: 1_000_000, upstreamTimeoutSeconds: 5 },
      auth,
    );

    const reply = await conduit({
      method: "PATCH",
      path: v1("investigations", "case/1", "board-items", "item 2"),
      json: { label: "Taller man" },
    });

    // The answer's media type (slice AD4b's `Reply.type`), as the stand-in sends it.
    expect(reply).toEqual({ status: 200, json: { changed: true }, text: '{"changed":true}', type: "application/json" });
    expect(arrived).toHaveLength(1);
    const [request] = arrived as [Arrived];
    expect(request.method).toBe("PATCH");
    // Each segment is encoded as one piece, so an id cannot change the route.
    expect(request.url).toBe("/v1/investigations/case%2F1/board-items/item%202");
    expect(JSON.parse(request.body)).toEqual({ label: "Taller man" });
    expect(request.headers.authorization).toBe(`Bearer ${token}`);
    expect(request.headers["content-type"]).toBe("application/json");
    expect(request.headers.accept).toBe("application/json");
    expect(request.headers.cookie).toBeUndefined();
  });
});
