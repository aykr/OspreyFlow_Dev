/**
 * FE12's world (R100): a Reports viewer, and a Conduit fake that refuses what the real one refuses them. Shared by the sweep with no
 * script (`viewer-sweep.test.ts`, FV1 and FV2) and the walk with scripts on (`viewer-controls.spec.ts`, FV3).
 *
 *  - The reader holds the Reports viewer role's rights alone (`rights_for(["reports_viewer"])`) and a Viewer's level on the case.
 *  - Each route `services/api/app.py` gates on a right this reader does not hold, read from the Conduit's own source (`rightGates`),
 *    answers 403 `right_required` naming that right (rule 15). Every other request is answered from the recordings, made one case's;
 *    a request no recording answers is named in `unrecorded`, never answered quietly.
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { recording } from "../kit/page.js";
import type { Answer } from "../kit/page.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import type { Assets } from "./helpServer.js";

export const CASE = "c-viewer";
export const APP_PY = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "services", "api", "app.py");
/** The Reports viewer's rights, as `packages/schemas/rights.py`'s `rights_for(["reports_viewer"])` gives them (R128). */
export const VIEWER_RIGHTS = ["read_alert_queue", "read_cases", "read_data_feeds", "read_report_feed", "read_reports"] as const;

/** Every route the Conduit gates on a right, with the rights it asks, read from `app.py`: the decorator's own `dependencies`, inline or
 * by a module-level list's name (`_DRAWS`, `CASE_GRAPH_READS`), with or without a leading underscore or a type annotation; its path a
 * string, a module-level string constant, or a sum of them (`_DOSSIER + "/publications/{version}/withdraw"`; review3's S1). */
export function rightGates(source: string): { method: string; path: RegExp; route: string; rights: string[] }[] {
  const rightsIn = (deps: string): string[] => [...deps.matchAll(/require_right\(\s*Right\.([A-Z_]+)\s*\)/g)].map((m) => (m[1] ?? "").toLowerCase());
  const lists = new Map<string, string[]>();
  for (const m of source.matchAll(/^(_?[A-Z][A-Z_]*)(?:\s*:[^=\n]+)?\s*=\s*\[([\s\S]*?)\]\n/gm)) {
    const rights = rightsIn(m[2] ?? "");
    if (rights.length > 0) lists.set(m[1] ?? "", rights);
  }
  const constants = new Map<string, string>();
  for (const m of source.matchAll(/^(_?[A-Z][A-Z0-9_]*)(?:\s*:\s*str)?\s*=\s*"([^"\n]*)"\s*$/gm)) constants.set(m[1] ?? "", m[2] ?? "");
  // A path is a sum of parts, each a string or a constant's name: anything else is no path this reader knows, so it is left out.
  const pathOf = (expr: string): string | undefined => {
    const parts = expr.split("+").map((part) => part.trim());
    const values = parts.map((part) => (/^"[^"]*"$/.test(part) ? part.slice(1, -1) : constants.get(part)));
    return values.every((v) => v !== undefined) ? values.join("") : undefined;
  };
  const gates: { method: string; path: RegExp; route: string; rights: string[] }[] = [];
  for (const m of source.matchAll(/@app\.(get|post|put|patch|delete)\(\s*((?:"[^"\n]*"|_?[A-Z][A-Z0-9_]*)(?:\s*\+\s*(?:"[^"\n]*"|_?[A-Z][A-Z0-9_]*))*)([\s\S]*?)\)\n(?:@|async def|def)/g)) {
    const deps = m[3] ?? "";
    const rights = [...rightsIn(deps), ...[...lists].filter(([name]) => new RegExp(`dependencies=${name}\\b`).test(deps)).flatMap(([, r]) => r)];
    if (rights.length === 0) continue;
    const route = pathOf(m[2] ?? "");
    if (route === undefined) continue;
    const pattern = route.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{[^}:]+:path\}/g, ".+").replace(/\{[^}]+\}/g, "[^/]+");
    gates.push({ method: (m[1] ?? "").toUpperCase(), path: new RegExp(`^${pattern}$`), route, rights: [...new Set(rights)] });
  }
  return gates;
}

/** The recordings the viewer's pages are answered from, each made `c-viewer`'s by the names it is renamed by. The first answer wins. */
const SOURCES: [string, string[]][] = [
  ["home", []],
  ["case-page", ["c-quay"]],
  ["b4-queue-one-alert", ["case-b4"]],
  ["reports-figures", ["case-wing"]],
  ["reports-published", ["case-estuary"]],
  ["reports-data-feeds", ["case-wing"]],
  ["reports-dashboards-two", ["case-harbour"]],
  // The case's graph, which a Viewer of the case opens on its level alone (R54; CS7); a Reports viewer is refused its reads (R103).
  ["graph", ["c-harbour"]],
];
function answers(): Answer[] {
  const recorded = SOURCES.flatMap(([name, names]) => {
    let text = JSON.stringify(recording(name));
    for (const from of names) text = text.replaceAll(from, CASE);
    return (JSON.parse(text) as { answers: Answer[] }).answers;
  });
  // The second dashboard's pass, as the recording answers the first's: a synthetic token the page hands only to the dashboard's frame.
  const pass = recorded.find((a) => a.request === "POST /v1/reports/dashboards/harbour-weekly/guest-token");
  // The figures' feed, which a holder of read_report_feed downloads (the recording answers only its refusal).
  const feed: Answer = { request: `GET /v1/investigations/${CASE}/reports/feed`, status: 200, body: "week,raised\n2026-11-30,3\n" };
  return [...recorded, feed, ...(pass ? [{ ...pass, request: "POST /v1/reports/dashboards/compliance-board/guest-token" }] : [])];
}

/** The answers that make this reader a Reports viewer: their rights, and a Viewer's level on the case wherever a case list says one. */
function asViewer(known: Answer[]): Answer[] {
  const rights: Answer = { request: "GET /v1/me/rights", status: 200, body: { rights: [...VIEWER_RIGHTS] } };
  const lists = known
    .filter((a) => a.request === "GET /v1/investigations")
    .slice(0, 1)
    .map((a) => {
      const text = JSON.stringify(a.body).replace(/"(access_level|level)":"(author|editor)"/g, '"$1":"viewer"');
      return { ...a, body: JSON.parse(text) as unknown };
    });
  // The reader's Needs you, as the real route answers a reader without `accept_types`: no proposal to decide (`my_needs_you_route` counts
  // proposals for a holder of that right alone), so Home offers a Reports viewer no link to a Studio page they are refused (review S4).
  const needs = known
    .filter((a) => a.request === "GET /v1/me/needs-you" && a.status === 200)
    .slice(0, 1)
    .map((a) => ({ ...a, body: { ...(a.body as Record<string, unknown>), proposals: [] } }));
  return [rights, ...lists, ...needs];
}

export interface ViewerConduit {
  url: string;
  token: string;
  unrecorded: Set<string>;
  /** Every write the pages sent (a method but GET), as `METHOD /path`. */
  writes: string[];
  stop(): Promise<void>;
}

/** The Conduit fake a Reports viewer's pages are answered by. `current` names the page asking, for an unrecorded request's message. */
export async function viewerConduit(current: () => string = () => ""): Promise<ViewerConduit> {
  const token = bearer();
  const gates = rightGates(readFileSync(APP_PY, "utf8"));
  const recorded = answers();
  const known = [...asViewer(recorded), ...recorded];
  const unrecorded = new Set<string>();
  const writes: string[] = [];
  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://fake");
    const send = (status: number, body?: unknown): void => {
      res.writeHead(status, body === undefined ? {} : { "content-type": "application/json" });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    req.resume();
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { detail: "Not authenticated" });
    if (`${req.method} ${url.pathname}` === "POST /v1/session-events") return send(202);
    if (req.method !== "GET") writes.push(`${req.method} ${url.pathname}`);
    const gate = gates.find((g) => g.method === req.method && g.path.test(url.pathname));
    const wanting = gate?.rights.find((r) => !(VIEWER_RIGHTS as readonly string[]).includes(r));
    if (wanting !== undefined) return send(403, { detail: { error: "right_required", right: wanting } });
    const answer = known.find((a) => a.request === `${req.method} ${url.pathname}${url.search}`) ?? known.find((a) => a.request === `${req.method} ${url.pathname}`);
    if (!answer) {
      unrecorded.add(`${req.method} ${url.pathname}${url.search} (for ${current()})`);
      return send(501, { detail: "no recording" });
    }
    send(answer.status, answer.body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    token,
    unrecorded,
    writes,
    stop: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** The pages service as a deployment runs it, for a browser, signed in as the Reports viewer, answered by `viewerConduit`. */
export async function withViewer(assets: Assets, run: (base: string, conduit: ViewerConduit) => Promise<void>): Promise<void> {
  const conduit = await viewerConduit();
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-viewer", displayName: "Rae Viewer", accessToken: conduit.token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`, conduit);
  } finally {
    await running.stop();
    await conduit.stop();
  }
}
