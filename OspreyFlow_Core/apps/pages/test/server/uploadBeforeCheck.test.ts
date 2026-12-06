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

import { RenewalHeld, accessTokenFor } from "../../server/accessToken.js";
import type { PageModule } from "../../server/pages.js";
import { UploadRefusal, readUploadForm } from "../../server/upload.js";
import { request } from "../support/http.js";
import { csrfOf, rig, signInAs, stopRigs } from "../support/providerRig.js";
import type { Rig } from "../support/providerRig.js";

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

/**
 * The same property on every real `upload: true` page, driven as its own route is driven (review M5 of 2 December 2026): A1a above
 * proved it only on a page whose handler does nothing before its reader, which is why the document page (M1), the Connect page's
 * upload (M2) and Admin › Themes' logo (M3) passed it while renewing first. And the header's shape (M4): a request that sends an
 * `X-CSRF-Token` header is checked by `csrf.ts`, not by a reader, and the renewal ran before that check too.
 *
 * Which test fails if it is broken (rule 12):
 *  - a real upload page asks for the person's token (a renewal) before its reader has checked the form's token   -> A1c
 *  - a forged upload to a real page is read past its first part (the file is taken in)                         -> A1c
 *  - a wrong `X-CSRF-Token` header renews the session before it is refused                                       -> A1d
 *  - a scripts-off form whose token `csrf.ts` or the forwarder checks renews the session before it is refused     -> A1e
 *  - the fix went too far: the right token, after the token's end, is not renewed or not carried on              -> A1f
 *  - the hold is gone: a page that asks for the token before its reader makes an exchange for a forgery          -> A1g
 */
interface RealUpload {
  name: string;
  /** The page's path and query, as its own form posts it. */
  target: string;
  /** The form's fields after the token, in the page's own order. */
  fields: ReadonlyArray<readonly [string, string]>;
}

const REAL_UPLOADS: readonly RealUpload[] = [
  { name: "document (the add form, M1)", target: "/cases/document?case=c1", fields: [["classification", "OFFICIAL"], ["legal_basis", "a basis"]] },
  { name: "studioConnect (a file from the person's computer, M2)", target: "/studio/connect?dataset=d1", fields: [] },
  { name: "admin (Themes' logo, M3)", target: "/admin?section=themes", fields: [] },
  { name: "studio (a release folder)", target: "/studio/releases", fields: [["dataset", "d1"]] },
  { name: "sitePlans (a site plan)", target: "/cases/sites", fields: [["case", "c1"], ["label", "Ground floor"], ["marking", "OFFICIAL"]] },
  { name: "boards (a drawn item's picture)", target: "/cases/boards?case=c1&board=b1", fields: [["action", "upload-picture"], ["node", "n1"], ["marking", "OFFICIAL"]] },
];

/** Every page the service serves: the real upload pages among them, each with its own id. */
async function realRig(): Promise<Rig> {
  const { ALL_PAGES } = await import("../../server/allPages.js");
  return rig({ pages: ALL_PAGES });
}

/**
 * A raw keep-alive upload, as a browser sends one: the token part (or none), the page's fields, and the head of a file, declaring a length
 * within every page's own limit (the smallest is the logo's, 256 KB and the form's allowance) so that no page may refuse it for its size.
 * Only a little of the file is sent, so a page that reads past the first part waits for the rest and never answers in time.
 */
async function rawRealUpload(r: Rig, u: RealUpload, cookie: string, token: string | undefined, header?: string): Promise<{ status: number; closedAfterMs: number }> {
  const parts: string[] = [];
  const part = (name: string, value: string): void => {
    parts.push(`--${BOUNDARY}`, `Content-Disposition: form-data; name="${name}"`, "", value);
  };
  if (token !== undefined) part("_csrf", token);
  for (const [name, value] of u.fields) part(name, value);
  parts.push(`--${BOUNDARY}`, 'Content-Disposition: form-data; name="file"; filename="big.bin"', "Content-Type: application/octet-stream", "", "");
  const head = [
    `POST ${u.target} HTTP/1.1`,
    "Host: pages.test",
    "X-Forwarded-Proto: https",
    `Cookie: ${cookie}`,
    ...(header === undefined ? [] : [`X-CSRF-Token: ${header}`]),
    "Connection: keep-alive",
    `Content-Type: multipart/form-data; boundary=${BOUNDARY}`,
    `Content-Length: ${1024 * 1024}`,
    "",
    parts.join(CRLF),
  ].join(CRLF);
  const server = createServer(r.app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const socket = connect((server.address() as AddressInfo).port, "127.0.0.1");
  try {
    return await new Promise<{ status: number; closedAfterMs: number }>((resolve, reject) => {
      let text = "";
      let answeredAt = 0;
      const done = (): void => {
        const status = /^HTTP\/1\.1 (\d{3})/.exec(text)?.[1];
        resolve({ status: status === undefined ? 0 : Number(status), closedAfterMs: answeredAt === 0 ? Number.POSITIVE_INFINITY : Date.now() - answeredAt });
      };
      socket.on("data", (chunk: Buffer) => {
        text += chunk.toString("latin1");
        if (answeredAt === 0 && text.includes(CRLF + CRLF)) answeredAt = Date.now();
      });
      socket.on("close", done);
      socket.on("error", done);
      setTimeout(() => reject(new Error(`${u.name}: no answer and the connection still open after 8 s: the page was reading the file`)), 8_000).unref();
      socket.write(head);
      socket.write(Buffer.alloc(16 * 1024));
    });
  } finally {
    socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("every real upload page checks the form's token before it renews anything or reads the file", () => {
  for (const u of REAL_UPLOADS) {
    it(`A1c: ${u.name}: a wrong or missing token after the token's end is refused, with no exchange, no Conduit call and the file unread`, async () => {
      const r = await realRig();
      const person = await signInAs(r);
      await csrfOf(r, person);
      r.advance(LIFE + 30);
      for (const token of ["not-the-token", undefined]) {
        const forged = await rawRealUpload(r, u, person.cookie, token);
        expect(forged.status, `${u.name}, token ${String(token)}`).toBe(403);
        expect(forged.closedAfterMs, `${u.name}: answered before the file was read, and the connection closed`).toBeLessThan(2_000);
      }
      expect(r.fake.refreshes, `${u.name}: no exchange with the identity provider for a request whose token is wrong`).toEqual([]);
      expect(r.upstream.calls, `${u.name}: nothing asked of the Conduit for a forgery`).toEqual([]);
    });

    it(`A1d: ${u.name}: a wrong X-CSRF-Token header after the token's end is refused with no exchange, even beside a right form token`, async () => {
      const r = await realRig();
      const person = await signInAs(r);
      const csrf = await csrfOf(r, person);
      r.advance(LIFE + 30);
      const forged = await rawRealUpload(r, u, person.cookie, csrf, "not-the-token");
      expect(forged.status).toBe(403);
      expect(r.fake.refreshes, `${u.name}: no exchange before the header is compared`).toEqual([]);
      expect(r.upstream.calls).toEqual([]);
    });

    it(`A1f: ${u.name}: the right token after the token's end is taken: one exchange, after the check, and the renewed token carried`, async () => {
      const r = await realRig();
      const person = await signInAs(r);
      const csrf = await csrfOf(r, person);
      r.advance(LIFE + 30);
      let sent = request(r.app).post(u.target).set("Cookie", person.cookie).field("_csrf", csrf);
      for (const [name, value] of u.fields) sent = sent.field(name, value);
      const own = await sent.attach("file", Buffer.from("x"), "x.png");
      expect(own.text, `${u.name}: not refused as a forgery`).not.toContain("This request could not be checked");
      expect(r.fake.refreshes.map((x) => x.status), `${u.name}: one exchange`).toEqual([200]);
      expect(r.upstream.calls.length, `${u.name}: the page went on to ask the Conduit`).toBeGreaterThan(0);
      expect(r.upstream.calls.map((c) => c.status), `${u.name}: every call carried the renewed token`).toEqual(r.upstream.calls.map(() => 200));
    });
  }
});

/** A page that asks for the person's token before its reader has checked the form: the hold (`accessToken.ts`) is what stops it. */
const asksFirstPage: PageModule = {
  id: "kit-upload",
  path: "/_test/upload",
  methods: ["POST"],
  trees: ["govuk"],
  upload: true,
  handler: async (req: Request, res: Response) => {
    const auth = req.session.auth;
    if (!auth) return void res.status(401).send("no session");
    let held = false;
    try {
      await accessTokenFor(auth);
    } catch (error) {
      if (!(error instanceof RenewalHeld)) throw error;
      held = true;
    }
    try {
      await readUploadForm(req, { auth, maxBytes: 1_000_000, maxFiles: 1, stallMs: 2_000, tooLarge: "too large", tooMany: "too many" });
    } catch (error) {
      if (error instanceof UploadRefusal) return void res.status(error.token ? 403 : error.status).send(error.token ? "refused" : error.words);
      throw error;
    }
    // After the check the token may be asked for, and is renewed.
    await accessTokenFor(auth);
    res.status(200).send(held ? "held, then uploaded" : "uploaded");
  },
};

describe("a request whose check is a later reader's is held: no exchange is made for it before that check", () => {
  it("A1g: a page that asks for the token before its reader, after the token's end, is refused the exchange until the token is checked", async () => {
    const r = await rig({ pages: [asksFirstPage], functionIds: new Set(["kit-upload"]) });
    const person = await signInAs(r);
    const csrf = await csrfOf(r, person);
    r.advance(LIFE + 30);
    const forged = await request(r.app).post("/_test/upload").set("Cookie", person.cookie).field("_csrf", "not-the-token").attach("file", Buffer.from("x"), "x.txt");
    expect(forged.status).toBe(403);
    expect(r.fake.refreshes, "the hold refused the early ask: no exchange").toEqual([]);

    const own = await request(r.app).post("/_test/upload").set("Cookie", person.cookie).field("_csrf", csrf).attach("file", Buffer.from("x"), "x.txt");
    expect(own.text).toBe("held, then uploaded");
    expect(r.fake.refreshes.map((x) => x.status), "one exchange, after the check").toEqual([200]);
  });
});

describe("a form whose token is checked after the renewal middleware is not renewed for a forgery", () => {
  it("A1e: a wrong token in a scripts-off page form, a /v1 form or a /v1 header, after the token's end, makes no exchange", async () => {
    const r = await rig();
    const person = await signInAs(r);
    const csrf = await csrfOf(r, person);
    r.advance(LIFE + 30);
    // A page's url-encoded form: `csrf.ts` reads the field once the body is parsed, after the renewal middleware.
    const page = await request(r.app).post("/_test/form").set("Cookie", person.cookie).type("form").send({ _csrf: "not-the-token", note: "x" });
    expect(page.status).toBe(403);
    // A scripts-off form to `/v1`: the forwarder checks its token.
    const v1Form = await request(r.app).post("/v1/investigations").set("Cookie", person.cookie).type("form").send({ _csrf: "not-the-token", name: "x" });
    expect(v1Form.status).toBe(403);
    const v1Upload = await request(r.app).post("/v1/investigations/c1/documents").set("Cookie", person.cookie).field("_csrf", "not-the-token").attach("file", Buffer.from("x"), "x.txt");
    expect(v1Upload.status).toBe(403);
    // A script's call with a wrong header.
    const v1Header = await request(r.app).post("/v1/investigations").set("Cookie", person.cookie).set("X-CSRF-Token", "not-the-token").send({ name: "x" });
    expect(v1Header.status).toBe(403);
    expect(r.fake.refreshes, "no exchange for any of them").toEqual([]);
    expect(r.upstream.calls).toEqual([]);

    // And the right ones are each renewed once between them (single flight), after the check, and carried on.
    const own = await request(r.app).post("/_test/form").set("Cookie", person.cookie).type("form").send({ _csrf: csrf, note: "x" });
    expect(own.status).toBe(200);
    const ownV1 = await request(r.app).post("/v1/investigations").set("Cookie", person.cookie).type("form").send({ _csrf: csrf, name: "x" });
    expect(ownV1.status).toBe(200);
    expect(r.fake.refreshes.map((x) => x.status)).toEqual([200]);
    expect(r.upstream.calls.map((c) => c.status)).toEqual([200]);
  });
});
