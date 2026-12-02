/**
 * An upload does nothing before its anti-forgery check (0.7.5 foundation, slice A1; backlog A10 of the owner's 0.7.1 list, the line's
 * item 67). An upload's form carries its token as its first part, checked by the page's own reader (`upload.ts`), because the
 * anti-forgery middleware cannot read a multipart body. Before A1 two things happened ahead of that check:
 *  - the session's access token was renewed (an exchange with the identity provider), for a request that may be a forgery;
 *  - an upload answered before its body was read (a bad id's 404) left Node to read the rest of the body, with no limit, so that the
 *    connection could be used again.
 *
 * Which test fails if it is broken (rule 12; each shown red before the fix):
 *  - an upload with a wrong token, sent after the access token has ended, renews it                         -> A1a
 *  - an upload with the right token is not taken at all (the fix went too far)                              -> A1a
 *  - an upload answered before its body is read keeps the connection, waiting for the rest of the body    -> A1b
 */
import { createServer } from "node:http";
import { connect } from "node:net";
import type { AddressInfo } from "node:net";

import type { Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PageModule } from "../../server/pages.js";
import { UploadRefusal, readUploadForm } from "../../server/upload.js";
import { request } from "../support/http.js";
import { csrfOf, rig, signInAs, stopRigs } from "../support/providerRig.js";

vi.setConfig({ testTimeout: 30_000 });
afterEach(stopRigs);

/** The token's life in the fake provider, so a test can step past it. */
const LIFE = 300;

const uploadPage: PageModule = {
  id: "kit-upload",
  path: "/_test/upload",
  methods: ["POST"],
  trees: ["govuk"],
  upload: true,
  handler: async (req: Request, res: Response) => {
    const auth = req.session.auth;
    if (!auth) return void res.status(401).send("no session");
    try {
      await readUploadForm(req, { auth, maxBytes: 1_000_000, maxFiles: 1, stallMs: 2_000, tooLarge: "too large", tooMany: "too many" });
    } catch (error) {
      if (error instanceof UploadRefusal) return void res.status(error.token ? 403 : error.status).send(error.token ? "refused" : error.words);
      throw error;
    }
    res.status(200).send("uploaded");
  },
};

/** An upload whose id is not one the person may write: answered before a byte of the body is read. */
const earlyPage: PageModule = {
  id: "kit-upload-early",
  path: "/_test/upload-early",
  methods: ["POST"],
  trees: ["govuk"],
  upload: true,
  handler: (_req: Request, res: Response) => {
    res.status(404).send("not found");
  },
};

const pages = [uploadPage, earlyPage];
const functionIds = new Set(["kit-upload", "kit-upload-early"]);
const CRLF = "\r\n";
const BOUNDARY = "kitboundary";

/** A raw keep-alive request, as a browser sends one: it declares ten megabytes and sends only the token and a little of the file. */
function rawUpload(cookie: string, csrf: string): string {
  const head = [
    `--${BOUNDARY}`,
    'Content-Disposition: form-data; name="_csrf"',
    "",
    csrf,
    `--${BOUNDARY}`,
    'Content-Disposition: form-data; name="file"; filename="big.bin"',
    "Content-Type: application/octet-stream",
    "",
    "",
  ].join(CRLF);
  return [
    "POST /_test/upload-early HTTP/1.1",
    "Host: pages.test",
    "X-Forwarded-Proto: https",
    `Cookie: ${cookie}`,
    "Connection: keep-alive",
    `Content-Type: multipart/form-data; boundary=${BOUNDARY}`,
    `Content-Length: ${10 * 1024 * 1024}`,
    "",
    head,
  ].join(CRLF);
}

describe("an upload does nothing before its anti-forgery check", () => {
  it("A1a: a wrong token after the access token's end is refused with no renewal; the right one is taken", async () => {
    const r = await rig({ pages, functionIds });
    const person = await signInAs(r);
    const csrf = await csrfOf(r, person);
    r.advance(LIFE + 30);
    const forged = await request(r.app).post("/_test/upload").set("Cookie", person.cookie).field("_csrf", "not-the-token").attach("file", Buffer.from("x"), "x.txt");
    expect(forged.status).toBe(403);
    expect(r.fake.refreshes, "no exchange with the identity provider for a request whose token is wrong").toEqual([]);

    const own = await request(r.app).post("/_test/upload").set("Cookie", person.cookie).field("_csrf", csrf).attach("file", Buffer.from("x"), "x.txt");
    expect(own.status).toBe(200);
  });

  it("A1b: an upload answered before its body is read closes the connection, so the rest of the body is never read", async () => {
    const r = await rig({ pages, functionIds });
    const person = await signInAs(r);
    const csrf = await csrfOf(r, person);
    const server = createServer(r.app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    const socket = connect(port, "127.0.0.1");
    try {
      const answer = await new Promise<{ text: string; closedAfterMs: number }>((resolve, reject) => {
        let text = "";
        let answeredAt = 0;
        const done = (): void => resolve({ text, closedAfterMs: answeredAt === 0 ? Number.POSITIVE_INFINITY : Date.now() - answeredAt });
        socket.on("data", (chunk: Buffer) => {
          text += chunk.toString("latin1");
          if (answeredAt === 0 && text.includes(CRLF + CRLF)) answeredAt = Date.now();
        });
        socket.on("close", done);
        socket.on("error", done);
        setTimeout(() => reject(new Error("the connection was still open after 5 s: the server was waiting for the rest of the body")), 5_000).unref();
        socket.write(rawUpload(person.cookie, csrf));
        socket.write(Buffer.alloc(64 * 1024));
      });
      expect(answer.text).toMatch(/^HTTP\/1\.1 404/);
      expect(answer.text.toLowerCase()).toContain("connection: close");
      expect(answer.closedAfterMs).toBeLessThan(2_000);
    } finally {
      socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
