/**
 * The service for the GOV.UK tree in front of the cases fixture (the case's gate, the case list's `level`, `GET /v1/me/rights`) with the
 * inspector's reads and writes answered first by `inspectorConduit.ts` (slice GG3d2's server half). One app per reader, each signed in
 * as its own bearer; the fixtures are shared, so two readers meet one world. Synthetic throughout (rule 9).
 */
import { createServer, request as forward } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import type { Express } from "express";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { Case, CasesConduit, Reader } from "./casesConduit.js";
import { inspectorFixture } from "./inspectorConduit.js";
import type { InspectorReader, InspectorWorld, Recorded, Written } from "./inspectorConduit.js";

export const CASE = "c-depot";
const UNIT = "depot-unit";
export const PATH = `/cases/graph?case=${CASE}`;
const CASES: Case[] = [{ id: CASE, name: "Depot deliveries", created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } }] as Case[];

export interface Signed {
  app: Express;
  cookie: string;
  token: string;
  calls: Recorded[];
  writes: Written[];
}

export interface ReaderSpec {
  level?: InspectorReader["level"] | null;
  rights?: string[];
}

const stops: (() => Promise<void>)[] = [];
export async function stopAll(): Promise<void> {
  while (stops.length > 0) await stops.pop()?.();
}

export async function signedIn(world: InspectorWorld, specs: ReaderSpec[] = [{ level: "editor", rights: ["investigate", "edit_graph"] }]): Promise<Signed[]> {
  const tokens = specs.map(() => bearer());
  const readers: InspectorReader[] = specs.map((s, i) => ({ token: tokens[i] as string, ...(s.level === null ? {} : { level: s.level ?? "editor" }), rights: s.rights ?? ["investigate", "edit_graph"] }));
  const caseReaders: Reader[] = readers.map((r) => ({ token: r.token, unit: UNIT, rights: r.rights ?? [], levels: (r.level ? { [CASE]: r.level } : {}) as Reader["levels"] }));
  const conduit: CasesConduit = await casesConduit(byRole({ readers: caseReaders, cases: CASES, views: [] }));
  const fixture = inspectorFixture({ caseId: CASE, readers, world });
  const front: Server = createServer((req, res) => {
    if (fixture.handle(req, res)) return;
    const target = new URL(conduit.url);
    const onward = forward({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    req.pipe(onward);
  });
  await new Promise<void>((resolve) => front.listen(0, "127.0.0.1", resolve));
  stops.push(async () => {
    await new Promise<void>((resolve) => {
      front.close(() => resolve());
      front.closeAllConnections();
    });
    await conduit.stop();
  });
  const url = `http://127.0.0.1:${(front.address() as AddressInfo).port}`;
  const out: Signed[] = [];
  for (const token of tokens) {
    const app = createApp({
      store: new MemorySessionStore({ clock: testClock() }),
      identityProvider: providerFor(token),
      sessionSecret: generateSecret(48),
      pages: PAGES,
      tree: "govuk",
      sessionEvents: noSessionEvents,
      forward: { conduitUrl: url, bodyMaxBytes: 64 * 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
      assets: { dir: "", manifest: {} },
    });
    const cookie = cookieFrom(await request(app).get("/session/sign-in"));
    out.push({ app, cookie, token, calls: fixture.calls, writes: fixture.writes });
  }
  fixture.calls.splice(0);
  return out;
}

export const getAs = (w: Signed, path: string) => request(w.app).get(path).set("Cookie", w.cookie);

/** A post of the page's own form, with the token the page drew (or `null` for none). */
export async function postAs(w: Signed, path: string, fields: Record<string, string>, token: string | null | "from-page" = "from-page") {
  const csrf = token === "from-page" ? csrfFromPage((await getAs(w, PATH)).text) : token;
  const form = new URLSearchParams({ ...(csrf === null ? {} : { _csrf: csrf }), ...fields }).toString();
  return request(w.app).post(path).set("Cookie", w.cookie).set("Content-Type", "application/x-www-form-urlencoded").send(form);
}
