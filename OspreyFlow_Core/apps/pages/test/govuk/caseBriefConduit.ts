/**
 * A fixture Conduit for a case's brief page (slice GR1g1; scenario CS's rows CS86 to CS100): a real HTTP server on a free port that
 * RECORDS every call and REFUSES what the real routes refuse (rule 15). Synthetic throughout (rule 9).
 *
 * It models, from `services/api/app.py` and `services/api/case_brief.py`:
 *  - `GET /v1/investigations/{id}` (the case, to a reader with a level on it), `GET /v1/investigations` (the reader's cases, each with its
 *    level), `GET /v1/me/rights`;
 *  - `GET …/brief` (`investigate`, then any level), and its five writes: `PUT …/brief/priority`, `POST …/brief/requirements` (201),
 *    `PUT …/brief/requirements/{id}`, `DELETE` of it and `PUT …/requirements/{id}/status`.
 * What it refuses, in the routes' order: the router on the decoded path (another method 405; any other case path 500, recorded; any
 * other path 404); no bearer 401; an unknown one 401; **the right first** (`work_cases` for a write, `investigate` for the brief's read:
 * 403 `right_required`, before the case's gate); then the case's gate: no such case, another unit and no level one 404
 * `investigation_not_found`, and a write below Author the gate's 403 (`InsufficientAccessError`'s words); then the body as FastAPI reads
 * `BriefTextBody` and `BriefStatusBody`, **`extra="forbid"`**: a key the model does not have (a `status` on an add, a `_csrf`) is 422
 * `extra_forbidden`, a missing or mistyped field 422; then the service: a requirement not in this case's brief 404
 * `requirement_not_found` ("That requirement is not in this brief."), an add at twenty 409 `too_many_requirements`, a text over 2,000
 * characters after its spaces are trimmed (or an empty requirement) 422 `invalid_brief_text`, each with its sentence as `detail`.
 * Every write that passes changes the fixture's brief and answers the brief as it now is.
 *
 * **The attachments (slice GR1g2)**, from `case_brief.py` and `case_brief_resolvers.py`: `POST …/requirements/{id}/attachments`
 * (`BriefAttachmentBody`, `extra="forbid"`: `kind` one of `trend`, `pattern`, `assessment`, `view`, `id` 1 to 200 characters) and `DELETE
 * …/attachments/{kind}/{id}`, behind the same right and gate; an attach whose target does not exist **and** one the Author may not read
 * are one 404 `attachment_not_found`, "That cannot be attached to this brief."; ten is the most, **counting only what the Author may
 * read** (409 `too_many_attachments`); an attach already there is no change; a take-off of one not there is no change. The brief's read
 * sends each attachment with its title **as this reader may read it, and leaves out the rest**, with no count. The four lists, each its
 * bearer's own: `GET …/trends` (`run_analysis`, any level), `GET …/patterns` (`investigate`; the reader's own patterns, by
 * `pattern_id`), `GET …/judgements` (`investigate`; those the reader may see), and `GET /v1/investigations` (a "view" is a case the
 * reader may open). A test can make one list fail (`listAnswer`).
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface BriefReader {
  id: string;
  unit: string;
  rights: string[];
  /**
   * The case's Author grants to this reader, by case id (R90): the only level a world states. Every other level is derived, as
   * `InvestigationStore` derives it, by `briefLevelOf`.
   */
  levels: Record<string, "author">;
}

/** The reader's level on a case as R90 derives it: none for another unit's case; Author by the grant; Editor for `work_cases`, Viewer for
 * `read_cases`, in the case's unit; none otherwise (the missing case's 404). */
export function briefLevelOf(reader: BriefReader, c: { id: string; owning_unit: string }): "viewer" | "editor" | "author" | undefined {
  if (c.owning_unit !== reader.unit) return undefined;
  if (reader.levels[c.id] === "author") return "author";
  if (reader.rights.includes("work_cases")) return "editor";
  if (reader.rights.includes("read_cases")) return "viewer";
  return undefined;
}

export type Kind = "trend" | "pattern" | "assessment" | "view";

export interface Requirement {
  id: string;
  text: string;
  status: "open" | "answered";
  answered_at: string | null;
  attachments?: { kind: Kind; id: string }[];
}

/** A trend, a pattern or a judgement of the world, and which of its readers (by key) may read it. A "view" is a case (`cases`). */
export interface Thing {
  kind: Exclude<Kind, "view">;
  id: string;
  title: string;
  readers: string[];
}

export interface BriefCase {
  id: string;
  name: string;
  owning_unit: string;
  priority: string;
  requirements: Requirement[];
}

export interface BriefWorld {
  readers: Record<string, BriefReader>;
  cases: BriefCase[];
  things: Thing[];
}

const AT = "2026-11-03T08:30:00Z";

export function briefWorld(): BriefWorld {
  return {
    readers: {
      author: { id: "acct-author", unit: "u-docks", rights: ["investigate", "work_cases", "run_analysis"], levels: { "c-pier": "author", "c-quay": "author" } },
      authorNoRight: { id: "acct-author2", unit: "u-docks", rights: ["investigate"], levels: { "c-pier": "author" } },
      // R90: an Editor by their role in the case's unit, a Viewer by theirs; an outsider is another unit's (a same-unit holder of
      // work_cases is an Editor of every case of the unit, so the real Conduit has no such outsider).
      editor: { id: "acct-editor", unit: "u-docks", rights: ["investigate", "work_cases"], levels: {} },
      viewer: { id: "acct-viewer", unit: "u-docks", rights: ["investigate", "read_cases"], levels: {} },
      outsider: { id: "acct-outsider", unit: "u-other", rights: ["investigate", "work_cases"], levels: {} },
      elsewhere: { id: "acct-elsewhere", unit: "u-other", rights: ["investigate", "read_cases"], levels: {} },
      noInvestigate: { id: "acct-noinv", unit: "u-docks", rights: ["work_cases"], levels: { "c-pier": "author" } },
    },
    cases: [
      {
        id: "c-pier",
        name: "Pier deliveries",
        owning_unit: "u-docks",
        priority: "",
        requirements: [
          { id: "r-berth", text: "Which vessels berth after midnight?", status: "open", answered_at: null, attachments: [{ kind: "pattern", id: "p-hidden" }] },
          { id: "r-manifest", text: "Who signs the night manifest?", status: "answered", answered_at: AT },
        ],
      },
      { id: "c-quay", name: "Quay stores", owning_unit: "u-docks", priority: "", requirements: [{ id: "r-quay", text: "Where are the stores kept?", status: "open", answered_at: null }] },
      // R90: a case none of the readers holds a level on is a third unit's (any u-docks case is a u-docks role's level).
      { id: "c-sealed", name: "Sealed yard", owning_unit: "u-yard", priority: "", requirements: [] },
    ],
    things: [
      { kind: "trend", id: "t-night", title: "Night arrivals", readers: ["author", "editor", "viewer"] },
      { kind: "trend", id: "t-day", title: "Day departures", readers: ["author", "editor", "viewer"] },
      { kind: "pattern", id: "p-crates", title: "Crates moved twice", readers: ["author"] },
      { kind: "pattern", id: "p-hidden", title: "Another's pattern", readers: ["editor"] },
      { kind: "assessment", id: "j-berth", title: "Vessels berth at night unannounced", readers: ["author", "editor"] },
    ],
  };
}

export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body?: unknown;
}

export interface BriefConduit {
  url: string;
  calls: Call[];
  world: BriefWorld;
  stop(): Promise<void>;
}

export interface BriefConduitOptions {
  readers: { token: string; key: string }[];
  /** A list answered so, or not at all, in place of the route's. */
  listAnswer?: { kind: Kind; answer: { status: number; body: unknown } | "no-answer" };
  world?: BriefWorld;
  /** A write answered so, or not at all, in place of the route's (after the bearer is known). */
  writeAnswer?: { status: number; body: unknown } | "no-answer";
}

export const AUTHOR_NEEDED = "author access is needed on this case; this account has editor";

export async function briefConduit(options: BriefConduitOptions): Promise<BriefConduit> {
  const world = options.world ?? briefWorld();
  const calls: Call[] = [];
  let made = 0;
  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      let body: unknown;
      if (text !== "") {
        try {
          body = JSON.parse(text) as unknown;
        } catch {
          body = text;
        }
      }
      calls.push({ method: req.method ?? "", url, headers: req.headers, ...(text === "" ? {} : { body }) });
      answer(req, res, url, body);
    });
  });

  /** A target's title as this reader may read it (`case_brief_resolvers.py`); `undefined` for one that does not exist or they may not. */
  const titleFor = (key: string, kind: Kind, id: string): string | undefined => {
    const reader = world.readers[key];
    if (kind === "view") {
      const found = world.cases.find((c) => c.id === id);
      return found !== undefined && reader !== undefined && briefLevelOf(reader, found) !== undefined ? found.name : undefined;
    }
    return world.things.find((t) => t.kind === kind && t.id === id && t.readers.includes(key))?.title;
  };
  let asKey = "";
  const wire = (c: BriefCase): Record<string, unknown> => ({
    priority: c.priority,
    requirements: c.requirements.map((r) => ({
      id: r.id,
      text: r.text,
      status: r.status,
      answered_at: r.answered_at,
      attachments: (r.attachments ?? []).flatMap((a) => {
        const title = titleFor(asKey, a.kind, a.id);
        return title === undefined ? [] : [{ kind: a.kind, id: a.id, title }];
      }),
    })),
  });

  const answer = (req: IncomingMessage, res: ServerResponse, url: string, body: unknown): void => {
    const send = (status: number, sent: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(sent));
    };
    const path = decodeURIComponent(url.split("?")[0] ?? "");
    const method = req.method ?? "";
    const oneCase = /^\/v1\/investigations\/([^/]+)$/.exec(path);
    const brief = /^\/v1\/investigations\/([^/]+)\/brief$/.exec(path);
    const priority = /^\/v1\/investigations\/([^/]+)\/brief\/priority$/.exec(path);
    const requirements = /^\/v1\/investigations\/([^/]+)\/brief\/requirements$/.exec(path);
    const requirement = /^\/v1\/investigations\/([^/]+)\/brief\/requirements\/([^/]+)$/.exec(path);
    const status = /^\/v1\/investigations\/([^/]+)\/brief\/requirements\/([^/]+)\/status$/.exec(path);
    const attach = /^\/v1\/investigations\/([^/]+)\/brief\/requirements\/([^/]+)\/attachments$/.exec(path);
    const detach = /^\/v1\/investigations\/([^/]+)\/brief\/requirements\/([^/]+)\/attachments\/([^/]+)\/([^/]+)$/.exec(path);
    const kindList = /^\/v1\/investigations\/([^/]+)\/(trends|patterns|judgements)$/.exec(path);
    type Route = "rights" | "list" | "case" | "brief" | "priority" | "add" | "change" | "remove" | "status" | "attach" | "detach" | "trends" | "patterns" | "judgements";
    let detachKind: string | undefined;
    let detachId: string | undefined;
    let route: Route | undefined;
    let caseId: string | undefined;
    let requirementId: string | undefined;
    const allowed = (m: string, r: Route): void => {
      if (method === m) route = r;
    };
    if (path === "/v1/me/rights") allowed("GET", "rights");
    else if (path === "/v1/investigations") allowed("GET", "list");
    else if (oneCase) {
      caseId = oneCase[1];
      allowed("GET", "case");
    } else if (brief) {
      caseId = brief[1];
      allowed("GET", "brief");
    } else if (priority) {
      caseId = priority[1];
      allowed("PUT", "priority");
    } else if (requirements) {
      caseId = requirements[1];
      allowed("POST", "add");
    } else if (requirement) {
      caseId = requirement[1];
      requirementId = requirement[2];
      allowed("PUT", "change");
      allowed("DELETE", "remove");
    } else if (status) {
      caseId = status[1];
      requirementId = status[2];
      allowed("PUT", "status");
    } else if (attach) {
      caseId = attach[1];
      requirementId = attach[2];
      allowed("POST", "attach");
    } else if (detach) {
      caseId = detach[1];
      requirementId = detach[2];
      detachKind = detach[3];
      detachId = detach[4];
      allowed("DELETE", "detach");
    } else if (kindList) {
      caseId = kindList[1];
      allowed("GET", kindList[2] as Route);
    } else if (/^\/v1\/investigations(\/.*)?$/.test(path)) return send(500, { detail: "the fixture Conduit does not model this route" });
    else return send(404, { detail: "Not Found" });
    if (route === undefined) return send(405, { detail: "Method Not Allowed" });

    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const key = options.readers.find((r) => r.token === token)?.key;
    const reader = key === undefined ? undefined : world.readers[key];
    if (reader === undefined) return send(401, { detail: "token is missing required claim: subject ('sub')" });
    asKey = key as string;

    if (route === "rights") return send(200, { rights: reader.rights });
    const levelOf = (c: BriefCase): string | undefined => briefLevelOf(reader, c);
    const listKind: Kind | undefined = route === "list" ? "view" : route === "trends" ? "trend" : route === "patterns" ? "pattern" : route === "judgements" ? "assessment" : undefined;
    if (listKind !== undefined && options.listAnswer?.kind === listKind) {
      if (options.listAnswer.answer === "no-answer") return void req.socket.destroy();
      return send(options.listAnswer.answer.status, options.listAnswer.answer.body);
    }
    if (route === "list") {
      return send(200, world.cases.filter((c) => levelOf(c) !== undefined).map((c) => ({ id: c.id, name: c.name, level: levelOf(c), created_at: AT, created_by: "acct-author", domains: [], tab_hidden: false, datasets: [], dataset_ids: [] })));
    }
    const writing = route !== "case" && route !== "brief" && route !== "trends" && route !== "patterns" && route !== "judgements";
    if (options.writeAnswer !== undefined && writing) {
      if (options.writeAnswer === "no-answer") return void req.socket.destroy();
      return send(options.writeAnswer.status, options.writeAnswer.body);
    }
    // The route's right, before the case's gate.
    const needs = writing ? "work_cases" : route === "trends" ? "run_analysis" : route === "brief" || route === "patterns" || route === "judgements" ? "investigate" : undefined;
    if (needs !== undefined && !reader.rights.includes(needs)) return send(403, { detail: { error: "right_required", right: needs } });
    // A brief write asks `investigate` as well, after `work_cases` (`app.py`'s `_CHANGE_BRIEF`: each answers with the whole brief).
    if (writing && !reader.rights.includes("investigate")) return send(403, { detail: { error: "right_required", right: "investigate" } });
    const found = world.cases.find((c) => c.id === caseId);
    const level = found === undefined ? undefined : levelOf(found);
    if (found === undefined || level === undefined) return send(404, { error: "investigation_not_found" });
    if (writing && level !== "author") return send(403, { detail: AUTHOR_NEEDED.replace("editor", level) });
    if (route === "case") return send(200, { id: found.id, name: found.name, created_at: AT, created_by: "acct-author", owning_unit: found.owning_unit, domains: [] });
    if (route === "brief") return send(200, wire(found));
    const mine = (kind: Exclude<Kind, "view">): Thing[] => world.things.filter((t) => t.kind === kind && t.readers.includes(key as string));
    if (route === "trends") return send(200, mine("trend").map((t) => ({ id: t.id, title: t.title, investigation_id: found.id, created_by: "acct-author", created_at: AT, updated_at: AT, outside_case_domains: false })));
    if (route === "patterns") return send(200, { patterns: mine("pattern").map((t) => ({ id: `${t.id}-v1`, pattern_id: t.id, version: 1, name: t.title, owner_id: reader.id, created_at: AT, definition: {}, dataset_id: null })) });
    if (route === "judgements") {
      return send(200, { judgements: mine("assessment").map((t) => ({ id: t.id, investigation_id: found.id, statement: t.title, probability_band: "likely", supporting: [], contradicting: [], resolved_citations: {}, author: "acct-author", author_name: null, created_at: AT, flagged_for_review: false, flag_reason: null })) });
    }
    const KINDS = ["trend", "pattern", "assessment", "view"];
    if (route === "detach") {
      if (!KINDS.includes(detachKind as string)) return send(422, { detail: [{ type: "literal_error", loc: ["path", "kind"], msg: "Input should be 'trend', 'pattern', 'assessment' or 'view'" }] });
      const target = found.requirements.find((r) => r.id === requirementId);
      if (target === undefined) return send(404, { error: "requirement_not_found", detail: "That requirement is not in this brief." });
      target.attachments = (target.attachments ?? []).filter((a) => !(a.kind === detachKind && a.id === detachId));
      return send(200, wire(found));
    }
    // The body, as FastAPI reads it: `extra="forbid"`.
    if (route === "attach") {
      const record = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
      const problems: Record<string, unknown>[] = [];
      for (const extra of Object.keys(record).filter((k) => k !== "kind" && k !== "id")) problems.push({ type: "extra_forbidden", loc: ["body", extra], msg: "Extra inputs are not permitted" });
      if (!KINDS.includes(record["kind"] as string)) problems.push({ type: "literal_error", loc: ["body", "kind"], msg: "Input should be 'trend', 'pattern', 'assessment' or 'view'" });
      const id = record["id"];
      if (typeof id !== "string" || id.length < 1 || id.length > 200) problems.push({ type: "string_type", loc: ["body", "id"], msg: "Input should be a valid string of 1 to 200 characters" });
      if (problems.length > 0) return send(422, { detail: problems });
      const target = found.requirements.find((r) => r.id === requirementId);
      if (target === undefined) return send(404, { error: "requirement_not_found", detail: "That requirement is not in this brief." });
      const kind = record["kind"] as Kind;
      if (titleFor(key as string, kind, id as string) === undefined) return send(404, { error: "attachment_not_found", detail: "That cannot be attached to this brief." });
      const list = (target.attachments ??= []);
      if (list.some((a) => a.kind === kind && a.id === id)) return send(200, wire(found));
      if (list.filter((a) => titleFor(key as string, a.kind, a.id) !== undefined).length >= 10) {
        return send(409, { error: "too_many_attachments", detail: "A requirement can have at most 10 attachments." });
      }
      list.push({ kind, id: id as string });
      return send(200, wire(found));
    }
    if (route !== "remove") {
      const fields = route === "status" ? ["status"] : ["text"];
      const record = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : undefined;
      if (record === undefined) return send(422, { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary or object to extract fields from" }] });
      const problems: Record<string, unknown>[] = [];
      for (const extra of Object.keys(record).filter((k) => !fields.includes(k))) problems.push({ type: "extra_forbidden", loc: ["body", extra], msg: "Extra inputs are not permitted" });
      const value = record[fields[0] as string];
      if (value === undefined) problems.push({ type: "missing", loc: ["body", fields[0]], msg: "Field required" });
      else if (route === "status" && value !== "open" && value !== "answered") problems.push({ type: "literal_error", loc: ["body", "status"], msg: "Input should be 'open' or 'answered'" });
      else if (typeof value !== "string") problems.push({ type: "string_type", loc: ["body", fields[0]], msg: "Input should be a valid string" });
      if (problems.length > 0) return send(422, { detail: problems });
    }
    const refuse = (code: number, error: string, detail: string): void => send(code, { error, detail });
    const cleaned = (text: string, allowEmpty: boolean): string | undefined => {
      const trimmed = text.trim();
      if (!trimmed && !allowEmpty) return void refuse(422, "invalid_brief_text", "A requirement cannot be empty.");
      if (trimmed.length > 2000) return void refuse(422, "invalid_brief_text", "A brief's text can be at most 2000 characters.");
      return trimmed;
    };
    const text = (body as Record<string, unknown> | undefined)?.["text"] as string;
    if (route === "priority") {
      const value = cleaned(text, true);
      if (value === undefined) return;
      found.priority = value;
      return send(200, wire(found));
    }
    if (route === "add") {
      const value = cleaned(text, false);
      if (value === undefined) return;
      if (found.requirements.length >= 20) return refuse(409, "too_many_requirements", "A brief can hold at most 20 requirements.");
      made += 1;
      found.requirements.push({ id: `r-made-${made}`, text: value, status: "open", answered_at: null });
      return send(201, wire(found));
    }
    const target = found.requirements.find((r) => r.id === requirementId);
    if (target === undefined) return refuse(404, "requirement_not_found", "That requirement is not in this brief.");
    if (route === "change") {
      const value = cleaned(text, false);
      if (value === undefined) return;
      target.text = value;
    } else if (route === "remove") {
      found.requirements = found.requirements.filter((r) => r !== target);
    } else {
      target.status = (body as { status: "open" | "answered" }).status;
      target.answered_at = target.status === "answered" ? AT : null;
    }
    send(200, wire(found));
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    world,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
