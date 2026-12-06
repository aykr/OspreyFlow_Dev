/**
 * What the rule area's map walks share (B6, RULE-ED part 4; the owner's R113): the pages service against two Conduits joined at one
 * address, the rule editor's recorded one (`test/recorded/rule-editor.json`) for every read but the map's, and the case map's fixture
 * (`caseMapConduit.ts`) for the map's providers and its local basemap, read by range through the real forwarder (GG6's synthetic
 * archive). The real assets are built to a scratch folder by the caller; the glyphs are one synthetic range of the one listed fontstack.
 * Synthetic throughout (rule 9). Any request neither answers fails the walk.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { recordedConduit, recording } from "../kit/page.js";
import type { RecordedConduit, Recording } from "../kit/page.js";
import { ARCHIVE_FILE } from "../csp/mapServer.js";
import { FONT, blockGlyphRange } from "../csp/mapModuleServer.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { caseMapConduit } from "./caseMapConduit.js";
import type { Assets } from "./helpServer.js";

const PROVIDER = "synthetic-local";

/** The rule editor's recording, then Home's, without the map's providers (the map's Conduit answers those). */
function rules(walk: Recording): Recording {
  const answers = walk.answers.filter((a) => !a.request.startsWith("GET /v1/map/"));
  for (const answer of recording("home").answers) if (!answers.some((a) => a.request === answer.request)) answers.push(answer);
  return { about: "The rule area's walks.", answers };
}

export async function withRuleArea(assets: Assets, walk: Recording, run: (base: string, conduit: RecordedConduit) => Promise<void>): Promise<void> {
  const token = `kbd-${generateSecret(24)}`;
  const mapToken = `map-${generateSecret(24)}`;
  const recorded = await recordedConduit(rules(walk), token);
  const maps = await caseMapConduit({
    readers: [{ token: mapToken, id: "sub-writer", unit: "unit-1", cases: [], clearance: "OFFICIAL", rights: ["investigate"] }],
    cases: [],
    views: [],
    items: [],
    links: [],
    ontology: { entity_types: [], edge_types: [] },
    geometries: [],
    providers: [{ id: PROVIDER, archive: readFileSync(ARCHIVE_FILE) }],
    defaultProvider: PROVIDER,
  });
  // One address: the map's reads to the map's Conduit, with its own bearer; every other read to the recorded one, as sent.
  const join_ = createServer((req, res) => {
    const toMap = (req.url ?? "").startsWith("/v1/map/");
    const target = new URL(toMap ? maps.url : recorded.url);
    const headers = { ...req.headers, host: target.host, ...(toMap ? { authorization: `Bearer ${mapToken}` } : {}) };
    const out = httpRequest({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers }, (reply) => {
      res.writeHead(reply.statusCode ?? 502, reply.headers);
      reply.pipe(res);
    });
    req.pipe(out);
  });
  await new Promise<void>((resolve) => join_.listen(0, "127.0.0.1", resolve));
  const root = mkdtempSync(join(tmpdir(), "ospreyflow-pages-rule-area-"));
  const glyphs = join(root, "fonts");
  mkdirSync(join(glyphs, FONT), { recursive: true });
  writeFileSync(join(glyphs, FONT, "0-255.pbf"), blockGlyphRange(FONT, "0-255"));
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: `http://127.0.0.1:${(join_.address() as AddressInfo).port}`,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
      OSPREY_PAGES_GLYPHS_DIR: glyphs,
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: `r-${token}`, idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`, recorded);
  } finally {
    await running.stop();
    await new Promise<void>((resolve) => join_.close(() => resolve()));
    await recorded.close();
    await maps.stop();
  }
  if (recorded.unrecorded.length > 0) throw new Error(`asked of the recorded Conduit and answered by no recording: ${recorded.unrecorded.join(", ")}`);
}
