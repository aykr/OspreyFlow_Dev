/**
 * The pages server started for the GOV.UK tree against the saved view page's fixture Conduit (`savedViewConduit.ts`), for the page's browser
 * cases (slice GG2b; scenario GV1, GV2, GV8, GV12 and GV13): `saved-view.spec.ts`, `keyboard/saved-view.spec.ts`,
 * `scripts-off/saved-view.spec.ts` and `test/csp/saved-view.spec.ts`. The real assets are built once to a scratch folder, so the graph
 * module the page loads is the one the production build writes. Synthetic throughout (rule 9).
 *
 * One case with three views the signed-in reader made: `k-small`, five items on a line with saved places (a walk along its links is
 * predictable) and one item on its own; `k-forty`, 40 items and 60 links; and `k-empty`, none.
 */
import { createServer, request as forward } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { isManualPath, manualFixture } from "./manualResolutionConduit.js";
import type { ManualWrite } from "./manualResolutionConduit.js";
import { savedViewConduit } from "./savedViewConduit.js";
import type { Item, Link, SavedViewConduitOptions, View } from "./savedViewConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
// A saved view is answered on the case's level alone: its bar offers no About this case (R54 review M1).
import { CASE_BAR_STOPS_LEVEL_ALONE as CASE_BAR_STOPS, NAV_SEARCH_STOPS, caseNavStops } from "../support/caseBar.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";

const UNIT = "keyboard-unit";
const ME = "acct-k";
export const CASE = "k-harbour";

/** Five items on a line (a, b, c, d, e) and one on its own (f): the arrow walk from a goes to b, back from b to a. */
export const LINE: Item[] = [
  { id: "k-a", type: "Person", properties: { family_name: "Hale", given_names: "Rowan" }, marking: "OFFICIAL" },
  { id: "k-b", type: "Vessel", properties: { name: "Morning Star", imo: "9000001" }, marking: "OFFICIAL" },
  { id: "k-c", type: "Location", properties: { name: "North quay" }, marking: "OFFICIAL" },
  { id: "k-d", type: "Vehicle", properties: { name: "White van" }, marking: "OFFICIAL" },
  { id: "k-e", type: "Organisation", properties: { name: "Night crew" }, marking: "OFFICIAL" },
  { id: "k-f", type: "Person", properties: { name: "Lone caller" }, marking: "OFFICIAL" },
];
const LINE_LINKS: Link[] = [
  { id: "k-ab", type: "OWNS", source: "k-a", target: "k-b", marking: "OFFICIAL" },
  { id: "k-bc", type: "MOORED_AT", source: "k-b", target: "k-c", marking: "OFFICIAL" },
  { id: "k-cd", type: "SEEN_AT", source: "k-d", target: "k-c", marking: "OFFICIAL" },
  { id: "k-de", type: "USED_BY", source: "k-d", target: "k-e", marking: "OFFICIAL" },
];
const FORTY: Item[] = Array.from({ length: 40 }, (_, i) => ({ id: `k-n${i}`, type: i % 2 === 0 ? "Person" : "Vessel", properties: { name: `Forty ${i}` }, marking: "OFFICIAL" }));
const SIXTY: Link[] = Array.from({ length: 60 }, (_, i) => ({ id: `k-l${i}`, type: "KNOWS", source: `k-n${i % 40}`, target: `k-n${(i * 7 + 1) % 40}`, marking: "OFFICIAL" }));
/** 150 items, so each Matrix table has a second page (slice GG2d: Page Down). */
const BIG: Item[] = Array.from({ length: 150 }, (_, i) => ({ id: `k-big${i}`, type: "Person", properties: { name: `Caller ${String(i).padStart(3, "0")}` }, marking: "OFFICIAL" }));
const place = (ids: string[]): Record<string, { x: number; y: number }> => Object.fromEntries(ids.map((id, i) => [id, { x: i * 100, y: (i % 2) * 50 }]));
const VIEWS: View[] = [
  { id: "k-small", case_id: CASE, name: "The quay line", created_by: ME, created_at: "2026-11-10T09:30:00Z", shared: false, items: LINE.map((i) => i.id), layout: place(LINE.map((i) => i.id)) },
  { id: "k-forty", case_id: CASE, name: "Forty on the quay", created_by: ME, created_at: "2026-11-11T09:30:00Z", shared: false, items: FORTY.map((i) => i.id), layout: place(FORTY.map((i) => i.id)) },
  { id: "k-big", case_id: CASE, name: "Every caller", created_by: ME, created_at: "2026-11-12T08:30:00Z", shared: false, items: BIG.map((i) => i.id), layout: {} },
  { id: "k-empty", case_id: CASE, name: "Nothing left", created_by: ME, created_at: "2026-11-12T09:30:00Z", shared: false, items: [], layout: {} },
];

export const SMALL_PATH = `/cases/views?case=${CASE}&view=k-small`;
export const FORTY_PATH = `/cases/views?case=${CASE}&view=k-forty`;
export const BIG_PATH = `/cases/views?case=${CASE}&view=k-big`;
/** With scripts off: the skip links, the sign-out, each of the Matrix's column headings (its sort links), the ways back. The frame (FRM1)
 * adds the account link after the sign-out and the footer's two links last; this reader's `investigate` opens Analyse networks. */
export const TABLES_TAB_ORDER = [
  "a: Skip to main content",
  "a: Home",
  ...GLASS_PLACE_STOPS,
  ...NAV_SEARCH_STOPS, "a: Your account",
  "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops(null, { analyse: true }),
  "a: Skip to the Matrix",
  ...["Name", "Type", "Marking", "Source", "Links in view", "Link", "From", "To", "Marking", "Source"].map((h) => `a: ${h}`),
  // Batch 7's W5 (MP83, LK1): a saved view links to its map, before the ways back.
  "a: See this view's places on a map",
  "a: Back to this case",
  "a: Back to Home",
  ...FOOTER_TAB_STOPS,
];
/** With the graph drawn: the zoom buttons, the canvas, then each Matrix grid once (its first row's name), and the ways back. */
export const GRAPH_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops(null, { analyse: true }), "a: Skip to the Matrix", "button: Zoom in", "button: Zoom out", "button: Fit to view", "div: The saved view as a graph", "th: Hale, Rowan", "th: Moored at", "a: See this view's places on a map", "a: Back to this case", "a: Back to Home", ...FOOTER_TAB_STOPS];

export interface SavedViewServer {
  base: string;
  /** The fixture's options, live: a case may change what the next read answers. */
  options: SavedViewConduitOptions;
  /** The calls to the case routes so far, read when asked. */
  calls(): { method: string; url: string }[];
  /** GG2h3: each manual link or split the view's forms sent, with its body. */
  manualCalls: ManualWrite[];
}

export async function withSavedView(
  assets: Assets,
  run: (server: SavedViewServer) => Promise<void>,
  over: Partial<SavedViewConduitOptions> = {},
  /** GG2h3: the reader's rights and level on the case, answered in front of the fixture, and the manual routes; absent, neither. */
  resolve?: { level: "viewer" | "editor"; rights: string[] },
): Promise<void> {
  const token = bearer();
  const conduit = await savedViewConduit({
    // The one reader the real route admits: `open_case_view` takes `investigate` (CASE_GRAPH_READS, R103), so a reader without it is
    // never shown a saved view, and R121 (a reader known to lack it is offered no graph link) would hide the case row from one here.
    readers: [{ token, id: ME, unit: UNIT, cases: [CASE], clearance: "OFFICIAL", rights: ["investigate"] }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    views: VIEWS,
    items: [...LINE, ...FORTY, ...BIG],
    links: [...LINE_LINKS, ...SIXTY],
    ...over,
  });
  // GG2h3: in front of the fixture, the person's rights and their case list as the real routes answer them, and the manual routes.
  const manual = manualFixture({ caseId: CASE, readers: [{ token, level: resolve?.level, rights: resolve?.rights ?? [] }], items: () => [...LINE, ...FORTY, ...BIG].map((i) => i.id) });
  let front: Server | undefined;
  let upstream = conduit.url;
  if (resolve) {
    front = createServer((req, res) => {
      const path = (req.url ?? "").split("?")[0] ?? "";
      const json = (status: number, body: unknown): void => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(body));
      };
      if (path === "/v1/me/rights") return json(200, { rights: resolve.rights });
      if (path === "/v1/investigations") return json(200, [{ id: CASE, name: "Harbour watch", level: resolve.level, owning_unit: UNIT }]);
      if (isManualPath(decodeURIComponent(path))) {
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => manual.handle(req, res, Buffer.concat(chunks).toString("utf8")));
        return;
      }
      const target = new URL(conduit.url);
      const onward = forward({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      });
      req.pipe(onward);
    });
    await new Promise<void>((done) => front?.listen(0, "127.0.0.1", done));
    upstream = `http://127.0.0.1:${(front.address() as AddressInfo).port}`;
  }
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: upstream,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    // The calls to the Conduit's case routes: a sign-in's own report (`/v1/session-events`, SE8c) is not the page's.
    await run({
      base: `http://127.0.0.1:${running.port}`,
      options: conduit.options,
      calls() {
        return conduit.calls.filter((c) => c.url.startsWith("/v1/investigations/"));
      },
      manualCalls: manual.calls,
    });
  } finally {
    await running.stop();
    if (front) await new Promise<void>((done) => front?.close(() => done()));
    await conduit.stop();
  }
}

export async function openView(page: Page, base: string, path = SMALL_PATH): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${path}`);
}

/** The graph's ready mark (`modules/graph/index.ts`, `READY_ATTRIBUTE`): set once a frame of the view is drawn and shown. */
export const READY = '#graph[data-graph-state="ready"]';

/**
 * The page's stops in order, `count` presses of Tab from the top, each named as `helpServer.ts`'s `tabOrder` names one, then whether one
 * more press leaves the page's last stop. `tabOrder` stops at the first name it has seen before, and the Matrix's two tables share column
 * names (Marking, Provenance), so the Matrix's pages count their stops instead.
 */
export async function stops(page: Page, count: number): Promise<{ names: string[]; thenLeaves: boolean }> {
  const name = (): Promise<string> =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return "(page)";
      const label = el.getAttribute("aria-label") ?? el.textContent ?? "";
      return el.tagName.toLowerCase() + ": " + label.replace(/\s+/g, " ").trim();
    });
  const names: string[] = [];
  for (let i = 0; i < count; i += 1) {
    await page.keyboard.press("Tab");
    names.push(await name());
  }
  await page.keyboard.press("Tab");
  const after = await name();
  return { names, thenLeaves: after === "(page)" || after === names[0] };
}
