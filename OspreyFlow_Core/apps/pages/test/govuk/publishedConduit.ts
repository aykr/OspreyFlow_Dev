/**
 * The Conduit for Reports › Published (FC12; R99, R100; Amendment 7 decision 5: reports are listed beside dossiers). Published reads two
 * route families, so this is one address in front of the two doubles that refuse what each real family refuses: `…/published/reports`
 * and `…/canvas-reports` go to `reportCanvasConduit.ts`, everything else to `dossiersConduit.ts`. Every call is recorded here, in the
 * order the page made it. Both doubles know the same readers.
 */
import { createServer, request as send } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { PEOPLE, dossiersConduit } from "./dossiersConduit.js";
import type { Call, DossiersConduit, World } from "./dossiersConduit.js";
import { canvasWorld, reportCanvasConduit } from "./reportCanvasConduit.js";
import type { CanvasConduit, CanvasWorld } from "./reportCanvasConduit.js";

export interface PublishedConduit extends DossiersConduit {
  canvas: CanvasWorld;
}

/** The canvas's world with nothing published: Published reads as it did before reports joined the list. */
export function noReportPublished(): CanvasWorld {
  const world = canvasWorld();
  for (const r of world.reports) r.published = [];
  return world;
}

/** The canvas's world with "Calls around the throw-overs" published at version 2, after the dossiers (newest first), and a draft
 * never published. */
export function reportPublished(): CanvasWorld {
  const world = canvasWorld();
  world.reports[0]!.publishedAt = { 2: "2026-12-05T12:00:00Z" };
  world.reports.push({ id: "r-draft", started_by: PEOPLE.alex!.id, published: [], versions: [
    { version: 1, made_by: PEOPLE.alex!.id, made_at: "2026-12-05T09:00:00Z", title: "Visits by week, a draft", blocks: [] },
  ] });
  return world;
}

const toCanvas = (path: string): boolean => /^\/v1\/investigations\/[^/]+\/(published\/reports|canvas-reports)(\/|$)/.test(path);

/** A list broken on purpose (rule 2's test, review3 M1): the path's last two parts (`published/dossiers` or `published/reports`) answered
 * with this status and body, the double not asked. */
export type Broken = Record<string, { status: number; body: unknown }>;

export async function publishedConduit(
  readers: { token: string; key: string }[], world?: World, canvas?: CanvasWorld, broken: Broken = {},
): Promise<PublishedConduit> {
  const dossiers = await dossiersConduit(readers, world);
  const reports: CanvasConduit = await reportCanvasConduit(readers, canvas);
  const calls: Call[] = [];
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks);
      const method = req.method ?? "GET";
      const url = new URL(req.url ?? "/", "http://fixture");
      calls.push({ method, url: `${url.pathname}${url.search}`, ...(raw.length === 0 ? {} : { body: JSON.parse(raw.toString("utf8")) as unknown }) });
      const wrong = broken[url.pathname.split("/").slice(-2).join("/")];
      if (wrong !== undefined) {
        res.writeHead(wrong.status, { "content-type": "application/json" });
        res.end(JSON.stringify(wrong.body));
        return;
      }
      const target = new URL(`${url.pathname}${url.search}`, toCanvas(url.pathname) ? reports.url : dossiers.url);
      const headers: Record<string, string> = {};
      for (const name of ["authorization", "content-type"]) if (typeof req.headers[name] === "string") headers[name] = req.headers[name];
      const out = send(target, { method, headers }, (answer) => {
        res.writeHead(answer.statusCode ?? 502, { "content-type": answer.headers["content-type"] ?? "application/json" });
        answer.pipe(res);
      });
      out.on("error", () => {
        res.writeHead(502);
        res.end();
      });
      out.end(raw);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    world: dossiers.world,
    canvas: reports.world,
    async stop() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await dossiers.stop();
      await reports.stop();
    },
  };
}
