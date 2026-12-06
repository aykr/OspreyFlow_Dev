/**
 * A Conduit for the report canvas's pages (FS6; R99, R100), refusing what the real routes refuse (rule 15): the route table's rights and
 * levels (`services/api/app.py`'s `…/canvas-reports` routes: a draft read with `investigate` at Viewer, changed with
 * `record_assessment` at Editor; `…/published/reports` with `read_reports`), the missing case's 404 for no level, a report not in the
 * case `report_not_found`, a block not on it `block_not_found`, a Move past an end `block_at_end` (409), an empty title or reason the dossiers' 422 `invalid_dossier_text`, a
 * version published twice `already_published` (409), a withdrawn one `publication_not_found`.
 *
 * Figures are computed for each reader when read, as `ReportCanvasService` does: an event block counts the calls the reader may see and
 * says `withheld` when any is above them (`any_withheld`); its marking is the highest it counted. The world's people are
 * `dossiersConduit.ts`'s.
 */
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { CASE, PEOPLE } from "./dossiersConduit.js";
import type { Person } from "./dossiersConduit.js";

const RANK = ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"];
const T = (day: number): string => `2026-12-0${day}T10:00:00Z`;
const VIEW_TITLE: Record<string, string> = {
  over_time: "over time, by week", day_hour: "by day and hour", map: "on the map", table: "a table", count: "a count", summary: "a summary",
};

export interface CanvasBlock {
  id: string;
  source: "item" | "event" | "dossier";
  kind: string;
  view: string;
  property: string | null;
  date_from: string | null;
  date_to: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CanvasVersion {
  version: number;
  made_by: string;
  made_at: string;
  title: string;
  blocks: CanvasBlock[];
}

export interface CanvasReport {
  id: string;
  started_by: string;
  versions: CanvasVersion[];
  /** Live publications, by version. */
  published: number[];
  /** When each version was published, where a test needs the order (newest first, as the store sends); the 5th otherwise. */
  publishedAt?: Record<number, string>;
}

export interface CanvasWorld {
  reports: CanvasReport[];
  /** The case's calls: when, and the classification of their source. */
  calls: { at: string; marking: string }[];
}

export function canvasWorld(): CanvasWorld {
  const block = (id: string, view: string, y: number): CanvasBlock =>
    ({ id, source: "event", kind: "CALLED", view, property: null, date_from: "2026-03-01", date_to: "2026-04-30", x: 0, y, w: 6, h: 4 });
  return {
    reports: [
      { id: "r-calls", started_by: PEOPLE.priya!.id, published: [2], versions: [
        { version: 1, made_by: PEOPLE.priya!.id, made_at: T(4), title: "Calls around the throw-overs", blocks: [block("b-count", "count", 0)] },
        { version: 2, made_by: PEOPLE.priya!.id, made_at: T(5), title: "Calls around the throw-overs", blocks: [block("b-count", "count", 0), block("b-week", "over_time", 4)] },
      ] },
    ],
    calls: [
      ...[2, 3, 4, 5].map((d) => ({ at: `2026-03-0${d}T09:00:00Z`, marking: "OFFICIAL" })),
      { at: "2026-03-09T22:00:00Z", marking: "SECRET" },
    ],
  };
}

export interface CanvasConduit {
  url: string;
  calls: { method: string; url: string; body?: unknown }[];
  world: CanvasWorld;
  stop(): Promise<void>;
}

const sees = (who: Person, marking: string): boolean => RANK.indexOf(marking) <= RANK.indexOf(who.clearance);
const nameOf = (id: string): string | null => Object.values(PEOPLE).find((p) => p.id === id)?.name ?? null;

export async function reportCanvasConduit(readers: { token: string; key: string }[], given?: CanvasWorld): Promise<CanvasConduit> {
  const world = given ?? canvasWorld();
  const calls: CanvasConduit["calls"] = [];
  const tokens = new Map(readers.map((r) => [r.token, PEOPLE[r.key]!]));
  let ids = 0;

  const latest = (r: CanvasReport): CanvasVersion => r.versions[r.versions.length - 1]!;
  const figures = (who: Person, b: CanvasBlock): Record<string, unknown> => {
    const seen = world.calls.filter((c) => sees(who, c.marking));
    const marks = seen.map((c) => c.marking);
    const marking = marks.reduce((top, m) => (RANK.indexOf(m) > RANK.indexOf(top) ? m : top), "OFFICIAL");
    const withheld = seen.length < world.calls.length;
    const title = `${b.kind}: ${VIEW_TITLE[b.view] ?? b.view}`;
    const points = b.view === "over_time" ? [{ label: "2 Mar", value: seen.filter((c) => c.at < "2026-03-09").length }, { label: "9 Mar", value: seen.filter((c) => c.at >= "2026-03-09").length }] : [];
    return { block: b, title, total: seen.length, points, rows: [], withheld, marking, note: null, status: null, confidence: null };
  };
  const view = (who: Person, r: CanvasReport, v: CanvasVersion, frozen = false): Record<string, unknown> => {
    const blocks = v.blocks.map((b) => figures(who, b));
    const marks = blocks.map((b) => String(b["marking"]));
    return { id: r.id, version: v.version, latest_version: frozen ? v.version : latest(r).version, title: v.title,
      marking: marks.reduce((top, m) => (RANK.indexOf(m) > RANK.indexOf(top) ? m : top), "OFFICIAL"), blocks,
      published: frozen ? r.published.filter((p) => p <= v.version) : r.published, started_by: r.started_by,
      made_by: v.made_by, made_by_name: nameOf(v.made_by), made_at: v.made_at };
  };

  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const body = raw === "" ? undefined : (JSON.parse(raw) as Record<string, unknown>);
      const method = req.method ?? "GET";
      const url = new URL(req.url ?? "/", "http://fixture");
      calls.push({ method, url: `${url.pathname}${url.search}`, ...(body === undefined ? {} : { body }) });
      const send = (status: number, json: unknown): void => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(json));
      };
      const who = tokens.get((req.headers.authorization ?? "").replace(/^Bearer /, ""));
      if (who === undefined) return send(401, { detail: "Not signed in" });
      const path = url.pathname;
      if (path === "/v1/me/rights") return send(200, { rights: who.rights });
      if (path === "/v1/investigations" && method === "GET")
        return send(200, who.level === undefined ? [] : [{ id: CASE, name: "Fenwick Moor throw-overs", level: who.level, created_at: T(1) }]);
      const m = /^\/v1\/investigations\/([^/]+)(\/.*)?$/.exec(path);
      if (m === null) return send(404, { detail: "Not Found" });
      const [, caseId, rest = ""] = m;
      const routes: [RegExp, string, string, "viewer" | "editor"][] = [
        [/^\/canvas-reports$/, "GET", "investigate", "viewer"],
        [/^\/canvas-reports$/, "POST", "record_assessment", "editor"],
        [/^\/canvas-reports\/[^/]+$/, "GET", "investigate", "viewer"],
        [/^\/canvas-reports\/[^/]+\/title$/, "PUT", "record_assessment", "editor"],
        [/^\/canvas-reports\/[^/]+\/(blocks|tidy|publish)$/, "POST", "record_assessment", "editor"],
        [/^\/canvas-reports\/[^/]+\/blocks\/[^/]+(\/place)?$/, "PUT", "record_assessment", "editor"],
        [/^\/canvas-reports\/[^/]+\/blocks\/[^/]+\/order$/, "POST", "record_assessment", "editor"],
        [/^\/canvas-reports\/[^/]+\/blocks\/[^/]+$/, "DELETE", "record_assessment", "editor"],
        [/^\/canvas-reports\/[^/]+\/publications\/\d+\/withdraw$/, "POST", "record_assessment", "editor"],
        [/^\/published\/reports$/, "GET", "read_reports", "viewer"],
        [/^\/published\/reports\/[^/]+$/, "GET", "read_reports", "viewer"],
      ];
      const route = routes.find(([re, verb]) => re.test(rest) && verb === method);
      if (route === undefined) return send(500, { detail: `not modelled: ${method} ${path}` });
      const [, , right, needs] = route;
      if (!who.rights.includes(right)) return send(403, { detail: { error: "right_required", right } });
      if (caseId !== CASE || who.level === undefined) return send(404, { error: "investigation_not_found" });
      if (needs === "editor" && who.level === "viewer") return send(403, { detail: "This needs editor access to the case." });
      const text = (value: unknown, what: string): string | undefined => {
        const t = typeof value === "string" ? value.trim() : "";
        if (t === "") send(422, { error: "invalid_dossier_text", detail: `The ${what} cannot be empty.` });
        return t === "" ? undefined : t;
      };

      if (rest === "/canvas-reports" && method === "GET")
        return send(200, { reports: world.reports.map((r) => { const v = latest(r); return { id: r.id, title: v.title, blocks: v.blocks.length, version: v.version,
          published: r.published.length > 0, last_by: v.made_by, last_by_name: nameOf(v.made_by), last_at: v.made_at }; }) });
      if (rest === "/canvas-reports" && method === "POST") {
        const title = text(body?.["title"], "title");
        if (title === undefined) return;
        const r: CanvasReport = { id: `r-new-${++ids}`, started_by: who.id, published: [], versions: [{ version: 1, made_by: who.id, made_at: T(6), title, blocks: [] }] };
        world.reports.push(r);
        return send(201, view(who, r, latest(r)));
      }
      if (rest === "/published/reports")
        return send(200, { published: world.reports.flatMap((r) => r.published.map((v) => ({ id: r.id, version: v, title: r.versions[v - 1]!.title,
          published_by: r.started_by, published_by_name: nameOf(r.started_by), published_at: r.publishedAt?.[v] ?? T(5) })))
          .sort((a, z) => z.published_at.localeCompare(a.published_at)) });
      const pm = /^\/published\/reports\/([^/]+)$/.exec(rest);
      if (pm !== null) {
        const r = world.reports.find((x) => x.id === pm[1]);
        if (r === undefined) return send(404, { error: "report_not_found", detail: "That report is not in this case." });
        if (r.published.length === 0) return send(404, { error: "publication_not_found", detail: "That version is not published, or was withdrawn already." });
        return send(200, view(who, r, r.versions[Math.max(...r.published) - 1]!, true));
      }
      const rm = /^\/canvas-reports\/([^/]+)(\/.*)?$/.exec(rest);
      const report = rm === null ? undefined : world.reports.find((x) => x.id === rm[1]);
      if (report === undefined) return send(404, { error: "report_not_found", detail: "That report is not in this case." });
      const tail = rm![2] ?? "";
      const now = latest(report);
      if (method === "GET") {
        const asked = url.searchParams.get("version");
        const v = asked === null ? now : report.versions[Number(asked) - 1];
        if (v === undefined) return send(404, { error: "report_version_not_found", detail: "That report has no such version." });
        return send(200, view(who, report, v));
      }
      const next = (change: (v: CanvasVersion) => CanvasVersion): void => {
        report.versions.push({ ...change(structuredClone(now)), version: now.version + 1, made_by: who.id, made_at: T(6) });
        send(tail === "/blocks" ? 201 : 200, view(who, report, latest(report)));
      };
      const bm = /^\/blocks\/([^/]+)(\/place|\/order)?$/.exec(tail);
      if (bm !== null && !now.blocks.some((b) => b.id === bm[1])) return send(404, { error: "block_not_found", detail: "That block is not on this report." });
      if (tail === "/title") {
        const title = text(body?.["title"], "title");
        return title === undefined ? undefined : next((v) => ({ ...v, title }));
      }
      if (tail === "/blocks") {
        const b: CanvasBlock = { id: `b-new-${++ids}`, source: body?.["source"] as CanvasBlock["source"], kind: String(body?.["kind"]), view: String(body?.["view"]),
          property: (body?.["property"] as string | null) ?? null, date_from: (body?.["date_from"] as string | null) ?? null, date_to: (body?.["date_to"] as string | null) ?? null,
          x: 0, y: Math.max(0, ...now.blocks.map((x) => x.y + x.h)), w: 6, h: 4 };
        return next((v) => ({ ...v, blocks: [...v.blocks, b] }));
      }
      if (bm !== null && method === "DELETE") return next((v) => ({ ...v, blocks: v.blocks.filter((b) => b.id !== bm[1]) }));
      if (bm !== null && bm[2] === "/order") {
        // As `report_canvas.with_block_reordered`: a direction other than up or down is FastAPI's 422; at an end, 409 `block_at_end`;
        // else the block and its neighbour in reading order exchange places (with sizes) and positions in the list, in one version.
        const direction = body?.["direction"];
        if (direction !== "up" && direction !== "down") return send(422, { detail: [{ loc: ["body", "direction"], msg: "Input should be 'up' or 'down'" }] });
        const order = now.blocks.map((b, i) => ({ b, i })).sort((a, z) => a.b.y - z.b.y || a.b.x - z.b.x || a.i - z.i).map((e) => e.i);
        const n = now.blocks.findIndex((b) => b.id === bm[1]);
        const at = order.indexOf(n) + (direction === "up" ? -1 : 1);
        if (at < 0 || at >= order.length) return send(409, { error: "block_at_end", detail: "That block is already at that end of the report." });
        const m = order[at]!;
        return next((v) => {
          const blocks = [...v.blocks];
          const mine = blocks[n]!, theirs = blocks[m]!;
          const place = (b: CanvasBlock) => ({ x: b.x, y: b.y, w: b.w, h: b.h });
          blocks[m] = { ...mine, ...place(theirs) };
          blocks[n] = { ...theirs, ...place(mine) };
          return { ...v, blocks };
        });
      }
      if (bm !== null && bm[2] === "/place")
        return next((v) => ({ ...v, blocks: v.blocks.map((b) => (b.id === bm[1] ? { ...b, x: Number(body?.["x"]), y: Number(body?.["y"]), w: Number(body?.["w"]), h: Number(body?.["h"]) } : b)) }));
      if (bm !== null) return next((v) => ({ ...v, blocks: v.blocks.map((b) => (b.id === bm[1] ? { ...b, ...(body ?? {}) } : b)) }));
      if (tail === "/tidy") return next((v) => ({ ...v, blocks: v.blocks.map((b, i) => ({ ...b, x: 0, y: i * 4 })) }));
      if (tail === "/publish") {
        if (report.published.includes(now.version)) return send(409, { error: "already_published", detail: "That version is already published." });
        report.published.push(now.version);
        return send(201, { report_id: report.id, version: now.version, published_by: who.id, published_at: T(6) });
      }
      const wm = /^\/publications\/(\d+)\/withdraw$/.exec(tail);
      if (wm !== null) {
        const reason = text(body?.["reason"], "reason");
        if (reason === undefined) return;
        const v = Number(wm[1]);
        if (!report.published.includes(v)) return send(404, { error: "publication_not_found", detail: "That version is not published, or was withdrawn already." });
        report.published = report.published.filter((x) => x !== v);
        return send(200, { report_id: report.id, version: v });
      }
      return send(500, { detail: `not modelled: ${method} ${path}` });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}`, calls, world, stop: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}
