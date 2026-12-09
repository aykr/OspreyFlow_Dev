/**
 * FE12, the Reports viewer's rules on every page (R100; spec 02 §1, "A Reports viewer is shown no write"): a Reports viewer is shown no
 * write action on any page they can open. A sweep, built on batch 8's R54 sweep (`test/batch8/sweep.test.ts`):
 *
 *  1. The reader holds the Reports viewer role's rights alone (`rights_for(["reports_viewer"])`: `read_alert_queue`, `read_cases`,
 *     `read_data_feeds`, `read_report_feed`, `read_reports`) and a Viewer's level on the case.
 *  2. The Conduit is a fake that refuses what the real one refuses: each route `services/api/app.py` gates on a right this reader does
 *     not hold, read from the Conduit's own source, answers 403 `right_required` naming that right (rule 15). Every other request is
 *     answered from the recordings, made one case's; a request no recording answers is named, never answered quietly.
 *  3. From Home, the case's page and each place a Reports viewer opens (Reports' Figures, Published, Data feeds, Dashboards; the alert
 *     queue), every link and GET form in the page's main landmark is followed, and every page of the case reached is walked in turn.
 *  4. Each page drawn (a 200) is read for a write offered: a form in the main landmark that posts, or a link to a page whose purpose is
 *     a write (an address asking `new`, `start`, `edit`, `add`, `withdraw`, `change` or `delete`).                         -> FV1
 *  5. The gate reader is shown red against planted `app.py` text of the shapes the real routes take (rule 15).               -> FV2
 */
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";

import { createApp } from "../../server/app.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { providerFor } from "../support/studioWorld.js";
import { readFileSync } from "node:fs";

import { APP_PY, CASE, rightGates, viewerConduit } from "./viewerWorld.js";

vi.setConfig({ testTimeout: 180_000 });

interface World {
  get(path: string): Promise<{ status: number; html: string; location?: string }>;
  unrecorded: Set<string>;
  close(): Promise<void>;
}

async function world(): Promise<World> {
  let current = "";
  const conduit = await viewerConduit(() => current);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(conduit.token),
    sessionSecret: generateSecret(48),
    pages: ALL_PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1 << 20, uploadMaxBytes: 1 << 20, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  return {
    async get(path) {
      current = path;
      const res = await request(app).get(path).set("Cookie", cookie);
      const location = res.headers["location"];
      return { status: res.status, html: res.text, ...(typeof location === "string" ? { location } : {}) };
    },
    unrecorded: conduit.unrecorded,
    close: () => conduit.stop(),
  };
}

const words = (el: Element): string => (el.textContent ?? "").replace(/\s+/g, " ").trim();
const ofTheCase = (path: string): boolean => new URL(path, "https://pages.test").searchParams.get("case") === CASE;
/** An address whose purpose is a write: its query asks a form that adds, starts, changes, withdraws or deletes something. */
// The words the page tree's write addresses use (review3's S2): each asks a form that adds, starts, changes, withdraws, deletes,
// removes, publishes, reopens, restores, takes a History step, hands over, verifies, rejects, reverts, undoes, discards, confirms, answers,
// promotes, marks, pins or invites. The words are one net; the refused-link check below is the other, and needs no list (review S4).
export const WRITE_MARKERS = ["new", "start", "edit", "add", "withdraw", "change", "delete", "remove", "publish", "reopen", "restore", "step", "hand", "verify", "reject", "revert", "undo", "discard", "confirm", "answer", "promote", "mark", "pin", "invite"] as const;
export const writes = (path: string): string | undefined => {
  const query = new URL(path, "https://pages.test").searchParams;
  return WRITE_MARKERS.find((m) => query.has(m));
};

/** The writes a page offers in its main landmark: each form that posts, and each link whose address is a write's. */
export function writesOffered(html: string, at: string): string[] {
  const dom = new JSDOM(html);
  const d = dom.window.document;
  const found: string[] = [];
  // A button that posts from within a form sent by GET (`formmethod`), a drawer's or a menu's, is a write too.
  for (const button of Array.from(d.querySelectorAll("main [formmethod]"))) {
    if ((button.getAttribute("formmethod") ?? "").toLowerCase() === "post") found.push(`a button that posts ("${words(button)}") to ${button.getAttribute("formaction") || at}`);
  }
  for (const form of Array.from(d.querySelectorAll("main form"))) {
    if ((form.getAttribute("method") ?? "get").toLowerCase() !== "post") continue;
    const button = form.querySelector("button, input[type=submit]");
    found.push(`a form that posts ("${button ? words(button) || (button.getAttribute("value") ?? "") : "?"}") to ${form.getAttribute("action") || at}`);
  }
  for (const a of Array.from(d.querySelectorAll("main a[href]"))) {
    const href = a.getAttribute("href") ?? "";
    if (href.startsWith("#") || /^\s*(javascript|mailto):/i.test(href)) continue;
    const target = new URL(href, `https://pages.test${at}`);
    if (target.host !== "pages.test") continue;
    const marker = writes(target.pathname + target.search);
    if (marker !== undefined) found.push(`a link "${words(a)}" to ${target.pathname + target.search} (asks ${marker})`);
  }
  dom.window.close();
  return found;
}

/** Every way on offered in a page's main landmark that the reader is refused: its target answers 403 or 404 for them. A link or a GET form
 * the viewer is shown but cannot follow is a write (or a page of the case) offered to a reader who may not have it, whatever its words are
 * (review S4). `statusOf` gives the status the target answers for this reader; a way that answers nothing is named too. */
export async function refusedOffered(html: string, at: string, statusOf: (path: string) => Promise<number>): Promise<string[]> {
  const refused: string[] = [];
  for (const to of waysOn(html, at)) {
    const status = await statusOf(to);
    if (status === 403 || status === 404) refused.push(`${at}: a way on to ${to} answers ${status}`);
  }
  return refused;
}

/** Every way on from a page with no script: each link to the service, and each form sent by GET with its own values. */
function waysOn(html: string, at: string): string[] {
  const dom = new JSDOM(html);
  const d = dom.window.document;
  const ways: string[] = [];
  for (const a of Array.from(d.querySelectorAll("main a[href]"))) {
    const href = a.getAttribute("href") ?? "";
    if (href.startsWith("#") || /^\s*(javascript|mailto):/i.test(href)) continue;
    const target = new URL(href, `https://pages.test${at}`);
    if (target.host !== "pages.test" || target.pathname.startsWith("/session/") || /\.(css|js|svg|png|ico|woff2?)$/.test(target.pathname)) continue;
    ways.push(target.pathname + target.search);
  }
  for (const form of Array.from(d.querySelectorAll("main form"))) {
    if ((form.getAttribute("method") ?? "get").toLowerCase() !== "get") continue;
    const target = new URL(form.getAttribute("action") || at, `https://pages.test${at}`);
    const body = new URLSearchParams();
    for (const c of Array.from(form.querySelectorAll("input, select, textarea")) as HTMLInputElement[]) {
      if (!c.name || c.disabled || ["submit", "button", "reset", "file", "image"].includes(c.type)) continue;
      if (["checkbox", "radio"].includes(c.type) && !c.checked) continue;
      // An empty field of words is given a search's words; a number's field is sent as served (batch 8's sweep does the same).
      const wordsField = (["text", "search"].includes(c.type) && c.getAttribute("inputmode") !== "numeric") || c.tagName === "TEXTAREA";
      body.append(c.name, c.value || (wordsField ? "harbour" : ""));
    }
    target.search = body.toString();
    ways.push(target.pathname + target.search);
  }
  dom.window.close();
  return ways;
}

/** The fewest gates the real app.py holds: 7 December 2026's count, less a margin for a route retired. */
const GATES_FLOOR = 400;

const STARTS = ["/", `/cases?case=${CASE}`, `/cases/graph?case=${CASE}`, `/reports?case=${CASE}`, `/reports/published?case=${CASE}`, `/reports/data-feeds?case=${CASE}`, `/reports/dashboards?case=${CASE}`, `/alert-queue?case=${CASE}`];

describe("FE12: a Reports viewer is shown no write on any page they can open (R100)", () => {
  it("FV1: from Home, the case and each Reports place, no page drawn offers a form that posts or a link to a write", async () => {
    const w = await world();
    try {
      const seen = new Set<string>();
      const queue = [...STARTS];
      const offered: string[] = [];
      const walked = (to: string): boolean => seen.has(to) || queue.includes(to);
      const reached: string[] = [];
      while (queue.length > 0 && seen.size < 120) {
        const path = queue.shift() as string;
        if (seen.has(path)) continue;
        seen.add(path);
        const page = await w.get(path);
        reached.push(`${page.status} ${path}${page.location ? ` -> ${page.location}` : ""}`);
        if (page.status !== 200) continue;
        for (const found of writesOffered(page.html, path)) offered.push(`${path}: ${found}`);
        // The other net: any way on the viewer is shown that is refused them, 403 or 404, with no word list to miss it.
        offered.push(...(await refusedOffered(page.html, path, async (to) => {
          // A probe asks only whether the way is refused: a page no recording answers is not the sweep's to name (it is not walked).
          const before = new Set(w.unrecorded);
          const { status } = await w.get(to);
          for (const line of [...w.unrecorded]) if (!before.has(line) && !walked(to)) w.unrecorded.delete(line);
          return status;
        })));
        // Walk on through the case's pages, never into a write's address (that is the finding, not a page to walk).
        if (path === "/" || ofTheCase(path)) for (const to of waysOn(page.html, path)) if (!seen.has(to) && writes(to) === undefined && (ofTheCase(to) || to === "/")) queue.push(to);
      }
      // The sweep's own coverage (rule 15): every place a Reports viewer opens was drawn, so a world that answered none fails here.
      const opened = ["/", `/reports?case=${CASE}`, `/reports/published?case=${CASE}`, `/reports/data-feeds?case=${CASE}`, `/reports/dashboards?case=${CASE}`, `/alert-queue?case=${CASE}`];
      expect(opened.filter((path) => !reached.includes(`200 ${path}`)), reached.join("\n")).toEqual([]);
      expect(reached.filter((line) => line.startsWith("200 ")).length).toBeGreaterThanOrEqual(15);
      expect({ offered, unrecorded: [...w.unrecorded].sort() }).toEqual({ offered: [], unrecorded: [] });
    } finally {
      await w.close();
    }
  });

  it("FV2b: the gate reader holds against the real app.py: hundreds of gates, and named ones of each shape (review3's S1)", () => {
    // A change of the decorators' shape the reader did not follow would find fewer gates, and the fake would refuse less: a floor, and
    // a gate of each shape: a path that is a string with a list's name, a sum of a constant and a string, and inline rights.
    const gates = rightGates(readFileSync(APP_PY, "utf8"));
    expect(gates.length).toBeGreaterThan(GATES_FLOOR);
    const asks = (method: string, path: string): string[] | undefined => gates.find((g) => g.method === method && g.path.test(path))?.rights;
    expect(asks("GET", "/v1/investigations/c/dossiers")).toEqual(["investigate"]);
    // The F2/C4 sweep (R162(3)): a dossier write asks investigate after its own right.
    expect(asks("POST", "/v1/investigations/c/dossiers/d/publications/2/withdraw")).toEqual(["record_assessment", "investigate"]);
    expect(asks("POST", "/v1/investigations/c/canvas-reports/r/publications/2/withdraw")).toEqual(["record_assessment", "investigate"]);
    expect(asks("GET", "/v1/investigations/c/published/reports")).toEqual(["read_reports"]);
  });

  it("FV2: the gate reader finds a right inline and by a list's name, and leaves out a route that asks none (rule 15)", () => {
    const planted = [
      'CASE_READS = [Depends(require_right(Right.INVESTIGATE))]',
      "",
      '@app.post(\n    "/v1/investigations/{investigation_id}/boards/{board_id}/links",\n    dependencies=[Depends(require_right(Right.SUBMIT_DATA)), Depends(require_right(Right.INVESTIGATE))],\n)\nasync def draw_link(',
      '@app.get(\n    "/v1/investigations/{investigation_id}/views",\n    dependencies=CASE_READS,\n)\nasync def views(',
      '@app.get("/v1/me")\nasync def me(',
      "",
    ].join("\n");
    const gates = rightGates(planted);
    expect(gates.map((g) => [g.method, g.route, g.rights])).toEqual([
      ["POST", "/v1/investigations/{investigation_id}/boards/{board_id}/links", ["submit_data", "investigate"]],
      ["GET", "/v1/investigations/{investigation_id}/views", ["investigate"]],
    ]);
    expect(gates[0]?.path.test("/v1/investigations/c/boards/b/links")).toBe(true);
    expect(writes("/reports/published?case=c&report=r&withdraw=2")).toBe("withdraw");
    for (const word of ["answer", "promote", "mark", "pin", "invite", "remove", "publish", "reopen", "restore", "step", "hand", "verify", "reject", "revert", "undo", "discard", "confirm"]) {
      expect(writes(`/cases/history?case=c&${word}=1`), word).toBe(word);
    }
    expect(writes("/reports/published?case=c&report=r")).toBeUndefined();
    expect(writesOffered('<main><form method="post" action="/x"><button>Withdraw</button></form><form><button formmethod="post" formaction="/y">Save</button></form><a href="/cases/boards?case=c&new=1">New</a><a href="/x?case=c">Read</a></main>', "/")).toEqual([
      'a button that posts ("Save") to /y',
      'a form that posts ("Withdraw") to /x',
      'a link "New" to /cases/boards?case=c&new=1 (asks new)',
    ]);
  });

  it("FV2c: a way on the viewer is shown and refused (403 or 404) is flagged whatever its words, a followable one is not (review S4; rule 15)", async () => {
    // The shape the sweep reads: a link and a GET form in the main landmark. `/cases/handover?case=c&to=x` carries none of the write words.
    const page =
      '<main><a href="/cases/handover?case=c&to=x">Hand over</a><a href="/cases/history?case=c">History</a><a href="/gone?case=c">Gone</a><form method="get" action="/cases/lookup"><input name="q" type="search"></form><form method="post" action="/cases/x"><button>Save</button></form></main>';
    const answers: Record<string, number> = { "/cases/handover?case=c&to=x": 403, "/cases/history?case=c": 200, "/gone?case=c": 404, "/cases/lookup?q=harbour": 403 };
    const asked: string[] = [];
    const refused = await refusedOffered(page, "/cases?case=c", async (to) => {
      asked.push(to);
      return answers[to] ?? 200;
    });
    expect(refused).toEqual([
      "/cases?case=c: a way on to /cases/handover?case=c&to=x answers 403",
      "/cases?case=c: a way on to /gone?case=c answers 404",
      "/cases?case=c: a way on to /cases/lookup?q=harbour answers 403",
    ]);
    expect(writes("/cases/handover?case=c&to=x")).toBeUndefined(); // the word list alone would have missed it
    expect(asked).toHaveLength(4);
    expect(await refusedOffered(page, "/cases?case=c", async () => 200)).toEqual([]);
  });
});
