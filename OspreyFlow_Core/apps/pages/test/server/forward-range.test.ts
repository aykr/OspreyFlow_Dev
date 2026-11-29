/**
 * The forwarder carries a byte range (slice GG5b1, item 3; ADR-152 decision 5; `spec/02_GLASS_FRONTEND.md` §3.4): a `GET`'s
 * `Range` header goes upstream as the browser sent it, and the Conduit's ranged answer comes back as the Conduit sent it — the
 * `206` or `416`, its `Content-Range`, and with a `206` its `Accept-Ranges` and its `Content-Length`. The Conduit decides which
 * answers are ranged (the local-source route's `FileResponse` answers a range itself); the forwarder only stops dropping the
 * headers. A MapLibre basemap read through the page service is a PMTiles archive read by range, so with no range carried no tile
 * draws (GG5a's report).
 *
 * Every case is a real HTTP request through the service started as `main.ts` starts it, to a fixture Conduit that answers the
 * local-source route as Starlette's `FileResponse` does and refuses what it refuses (`../support/rangedConduit.ts`, rule 15).
 *
 * WHICH CASE FAILS IF IT BREAKS (rule 12), each shown red against a planted fault in the forwarder (the away report has the runs):
 *  - no `Range` carried (the forwarder as it stood): "a ranged GET ... comes back 206 with exactly the bytes asked for";
 *  - the forwarder's own length (or none: a chunked answer) in place of the Conduit's: "... the Conduit's Content-Length and
 *    Accept-Ranges";
 *  - the forwarder answering 416 itself: "a range past the end is the Conduit's 416", which asserts the Conduit was asked;
 *  - `Range: bytes=0-` added when the browser sent none: "a GET with no Range is the whole answer, 200, as before";
 *  - a malformed range tidied or dropped: "a malformed Range is passed as given".
 */
import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import type { IncomingHttpHeaders } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { IdentityProvider } from "../../server/identity.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { cookieFrom, csrfFromPage, request as pageRequest, TEST_SESSION_SECRET } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { startRangedConduit } from "../support/rangedConduit.js";
import type { RangedConduit } from "../support/rangedConduit.js";
import { generateSecret } from "../support/secret.js";

vi.setConfig({ testTimeout: 30_000 });

const HERE = dirname(fileURLToPath(import.meta.url));
/** GG6's synthetic archive (`apps/workspace/keyboard/fixtures/map-tiles.pmtiles`), read by path: a real PMTiles file. */
const ARCHIVE = readFileSync(resolve(HERE, "..", "..", "..", "workspace", "keyboard", "fixtures", "map-tiles.pmtiles"));
const SOURCE = "/v1/map/local-source/fixture-basemap";

interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

function get(port: number, path: string, headers: Record<string, string>, method = "GET"): Promise<Reply> {
  return new Promise((done, fail) => {
    const req = httpRequest({ host: "127.0.0.1", port, method, path, headers, agent: false }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (chunk: Buffer) => parts.push(chunk));
      res.on("end", () => done({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(parts) }));
      res.on("error", fail);
    });
    req.on("error", fail);
    req.end();
  });
}

const stops: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (stops.length) await stops.pop()?.();
});

interface World {
  conduit: RangedConduit;
  running: Running;
  /** The headers a signed-in browser sends through the front proxy. */
  browser: Record<string, string>;
}

async function world(): Promise<World> {
  const accessToken = `eyJ${generateSecret(24)}.${generateSecret(40)}.${generateSecret(43)}`;
  const conduit = await startRangedConduit({ providers: { "fixture-basemap": ARCHIVE, "not-built": null }, tokens: [accessToken] });
  stops.push(() => conduit.stop());
  const provider: IdentityProvider = {
    async signIn() {
      return { subject: "sub-a", displayName: "Person A", accessToken, refreshToken: generateSecret(40), idpSessionExpiresAt: Date.now() + 3_600_000 };
    },
  };
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: TEST_SESSION_SECRET,
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    { store: new MemorySessionStore(), identityProvider: provider, host: "127.0.0.1", sessionEvents: noSessionEvents, assets: null },
  );
  if (!running) throw new Error("the page service did not start");
  stops.push(() => running.stop());
  const signedIn = await pageRequest(`http://127.0.0.1:${running.port}`).get("/session/sign-in");
  if (signedIn.status !== 302) throw new Error(`sign-in answered ${signedIn.status}`);
  return { conduit, running, browser: { Cookie: cookieFrom(signedIn), "X-Forwarded-Proto": "https" } };
}

describe("the forwarder carries a byte range (GG5b1, item 3)", () => {
  it("MP1: a ranged GET of the PMTiles file comes back 206 with Content-Range and exactly the bytes asked for", async () => {
    const { conduit, running, browser } = await world();
    const reply = await get(running.port, SOURCE, { ...browser, Range: "bytes=0-126" });
    expect(conduit.seen.at(-1)?.headers["range"]).toBe("bytes=0-126");
    expect(reply.status).toBe(206);
    expect(reply.headers["content-range"]).toBe(`bytes 0-126/${ARCHIVE.length}`);
    expect(reply.body.equals(ARCHIVE.subarray(0, 127))).toBe(true);
    // A read from the middle, as PMTiles reads a directory or a tile: the bytes asked for, and no others.
    const middle = await get(running.port, SOURCE, { ...browser, Range: "bytes=127-511" });
    expect(middle.status).toBe(206);
    expect(middle.headers["content-range"]).toBe(`bytes 127-511/${ARCHIVE.length}`);
    expect(middle.body.equals(ARCHIVE.subarray(127, 512))).toBe(true);
  });

  it("MP2: the ranged answer carries the Conduit's Content-Length and Accept-Ranges, and is not re-chunked", async () => {
    const { running, browser } = await world();
    const reply = await get(running.port, SOURCE, { ...browser, Range: "bytes=10-49" });
    expect(reply.status).toBe(206);
    expect(reply.headers["content-length"]).toBe("40");
    expect(reply.headers["accept-ranges"]).toBe("bytes");
    expect(reply.headers["transfer-encoding"]).toBeUndefined();
    expect(reply.body.length).toBe(40);
    // A range the Conduit shortens to the file's end: its length, not the one the browser asked for.
    const tail = await get(running.port, SOURCE, { ...browser, Range: `bytes=${ARCHIVE.length - 5}-99999` });
    expect(tail.status).toBe(206);
    expect(tail.headers["content-length"]).toBe("5");
    expect(tail.headers["content-range"]).toBe(`bytes ${ARCHIVE.length - 5}-${ARCHIVE.length - 1}/${ARCHIVE.length}`);
    expect(tail.body.equals(ARCHIVE.subarray(ARCHIVE.length - 5))).toBe(true);
  });

  it("MP3: a range past the end is the Conduit's 416 and its Content-Range, passed through", async () => {
    const { conduit, running, browser } = await world();
    const before = conduit.seen.length;
    const reply = await get(running.port, SOURCE, { ...browser, Range: `bytes=${ARCHIVE.length + 10}-` });
    // The Conduit was asked: the 416 is its answer, not one the forwarder made up.
    expect(conduit.seen.length).toBe(before + 1);
    expect(conduit.seen.at(-1)?.headers["range"]).toBe(`bytes=${ARCHIVE.length + 10}-`);
    expect(reply.status).toBe(416);
    expect(reply.headers["content-range"]).toBe(`bytes */${ARCHIVE.length}`);
    expect(reply.body.length).toBe(0);
  });

  it("MP4: a GET with no Range is the whole answer, 200, as before, and no Range is sent upstream", async () => {
    const { conduit, running, browser } = await world();
    const reply = await get(running.port, SOURCE, browser);
    expect(conduit.seen.at(-1)?.headers["range"]).toBeUndefined();
    expect(reply.status).toBe(200);
    expect(reply.body.equals(ARCHIVE)).toBe(true);
    expect(reply.headers["content-range"]).toBeUndefined();
  });

  it("MP5: a malformed Range is passed as given, and the Conduit's own refusal comes back", async () => {
    const { conduit, running, browser } = await world();
    for (const [range, words] of [
      ["bytes 0-10", "Malformed range header."],
      ["lines=0-10", "Only support bytes range"],
      ["bytes=abc", "Range header: range must be requested"],
    ] as const) {
      const reply = await get(running.port, SOURCE, { ...browser, Range: range });
      expect(conduit.seen.at(-1)?.headers["range"]).toBe(range);
      expect(reply.status).toBe(400);
      expect(reply.body.toString("utf8")).toBe(words);
    }
  });

  it("MP6: the Conduit's 404s for an unknown provider and for a basemap not built pass through unchanged", async () => {
    const { running, browser } = await world();
    const unknown = await get(running.port, "/v1/map/local-source/nobody", { ...browser, Range: "bytes=0-10" });
    expect(unknown.status).toBe(404);
    expect(JSON.parse(unknown.body.toString("utf8"))).toEqual({ detail: "unknown local source provider" });
    const unbuilt = await get(running.port, "/v1/map/local-source/not-built", { ...browser, Range: "bytes=0-10" });
    expect(unbuilt.status).toBe(404);
    expect(String(JSON.parse(unbuilt.body.toString("utf8"))["detail"])).toMatch(/^basemap not built — /);
    expect(unbuilt.headers["content-range"]).toBeUndefined();
  });

  it("MP7: a Range is carried for a GET alone: a POST's is not sent on", async () => {
    const { conduit, running, browser } = await world();
    // A POST with no body and no anti-forgery token is refused here before the Conduit is asked; with the header the token is
    // read from the session's page, so this sends the header the forwarder checks and reads what reached the Conduit.
    const page = await pageRequest(`http://127.0.0.1:${running.port}`).get("/").set("Cookie", browser["Cookie"] as string);
    const csrf = csrfFromPage(page.text);
    const before = conduit.seen.length;
    await get(running.port, SOURCE, { ...browser, Range: "bytes=0-10", "X-CSRF-Token": csrf }, "POST");
    expect(conduit.seen.length).toBe(before + 1);
    expect(conduit.seen.at(-1)?.method).toBe("POST");
    expect(conduit.seen.at(-1)?.headers["range"]).toBeUndefined();
  });

  it("MP8: with no session nothing is forwarded, a range or not: 401, and the Conduit is not contacted", async () => {
    const { conduit, running } = await world();
    const before = conduit.connections();
    const reply = await get(running.port, SOURCE, { "X-Forwarded-Proto": "https", Range: "bytes=0-10" });
    expect(reply.status).toBe(401);
    expect(reply.headers["content-range"]).toBeUndefined();
    expect(conduit.connections()).toBe(before);
  });
});
