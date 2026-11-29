/**
 * Admin › Connections, a section of the Admin page (slice AD3k1; ADR-140 Amendments 4, 13 and 15; ADR-152 decisions 5, 6 and 12; FUNCTIONS
 * row `admin`; scenario CX):
 *
 *   GET   /admin?section=connections      every connection of the deployment as a table, each but Files with *Test connection: {name}*
 *   POST  /admin?section=connections      action=test: one `POST /v1/admin/connections/{id}/test`, answered by the table and its result
 *
 * It reads as the person, through the same door a script's call takes (`conduit.ts`). The Conduit authorises every read and write behind
 * the right to administer the system: this section checks no right itself and adds no rule. Its own read decides first, the connections
 * (`GET /v1/admin/connections`): a refusal is the page of a path nothing serves and nothing more is asked. Only then the datasets
 * (`GET /v1/admin/datasets`), for each connection's datasets by name; a refusal or a failure of that read is said in that column alone,
 * and nothing else is lost. A dataset the list does not hold is said as such, never by its id.
 *
 * **A secret is only ever its name** (ADR-140 Amendment 13). The table draws where a connection reads and its secret's name, glass-shared's
 * words (`connectionWhere`, `connectionSecretOf`, moved out of the React screen), and nothing else of its settings. Who named it is read
 * and never drawn (the drafts' convention 3).
 *
 * *Test connection* (the brief's question 2 (a)): the post reads the list first, as the person (a connection it does not list, or Files,
 * which has no test, is the page of a path nothing serves, and nothing is sent), then sends one `POST …/test` with no body. A test reads
 * nothing and changes nothing but one audit entry, so its answer is the table again (a 200) with the result on its row: "Connected" or
 * "Not connected" and the Conduit's words (question 3 (a)), never held in the session.
 */
import type { Request } from "express";

import { connectionSecretOf, connectionWhere } from "@ospreyflow/glass-shared";
import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Conduit, Reply } from "../conduit.js";
import { ADMIN_CONNECTIONS_WORDS as W, connectionsOf, testOf } from "../views/adminConnectionsWords.js";
import type { ReadConnection } from "../views/adminConnectionsWords.js";
import { datasetsOf } from "../views/adminDatasetsWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

export const CONNECTIONS_HREF = "/admin?section=connections";
/** A connection's id as the form carries it: what the store makes, never a space or a slash. */
export const CONNECTION_ID = /^[A-Za-z0-9._:-]{1,128}$/;

type Result = { id: string; ok: boolean; words: string };

function page(status: number, title: string, view: Record<string, unknown>, frame: boolean): SectionOutcome {
  const context = { title, page: "admin-connections", words: W, view, action: CONNECTIONS_HREF };
  return { kind: "page", status, template: "admin/connections", context, frame };
}
const message = (status: number, words: string): SectionOutcome => page(status, W.title, { kind: "message", words }, false);
const unreadable = (status = 502): SectionOutcome => message(status, W.unreadable);
const notDone = (status = 502): SectionOutcome => message(status, W.notDone);
const ended = (): SectionOutcome => message(401, refusalWords(401, undefined, ""));
const stops = (r: unknown): r is SectionOutcome => typeof r === "object" && r !== null && "kind" in r && typeof (r as { kind: unknown }).kind === "string";

/** `GET /v1/admin/connections`, as the person: the list, or the outcome that stops the page. */
export async function connectionsFor(conduit: Conduit): Promise<SectionOutcome | { connections: ReadConnection[] }> {
  const reply = await ask(conduit, v1("admin", "connections"));
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  const connections = reply.status === 200 ? connectionsOf(reply.json) : undefined;
  return connections === undefined ? unreadable() : { connections };
}

/** `GET /v1/admin/datasets`, as the person: the names by id, or `undefined` when they cannot be read (said in the column). */
export async function datasetNamesFor(conduit: Conduit): Promise<SectionOutcome | { names: Map<string, string> | undefined }> {
  const reply = await ask(conduit, v1("admin", "datasets"));
  if (reply?.status === 401) return ended();
  const datasets = reply?.status === 200 ? datasetsOf(reply.json) : undefined;
  return { names: datasets === undefined ? undefined : new Map(datasets.map((d) => [d.id, d.name])) };
}

async function tableView(conduit: Conduit, connections: ReadConnection[], status: number, result: Result | null, extra: Record<string, unknown> = {}): Promise<SectionOutcome> {
  const read = await datasetNamesFor(conduit);
  if (stops(read)) return read;
  const { names } = read;
  const rows = connections.map((c) => ({
    id: c.id,
    name: c.name,
    kind: W.kind(c.kind),
    reads: connectionWhere(c.raw),
    secret: c.kind === "files" || c.kind === "json" ? W.none : connectionSecretOf(c.raw),
    datasets: names === undefined ? W.datasetsUnread : c.datasets.map((d) => names.get(d) ?? W.unlistedDataset).join(", ") || W.none,
    test: c.kind === "files" ? null : { words: W.testButton(c.name) },
    result: result !== null && result.id === c.id ? { tag: result.ok ? W.connected : W.notConnected, words: result.words } : null,
  }));
  return page(status, W.title, { kind: "table", rows, ...extra }, true);
}

async function testPost(conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const id = body["connection"];
  if (typeof id !== "string" || !CONNECTION_ID.test(id)) return { kind: "not-found" };
  // The list first, as the person: a refusal, a connection it does not list, or Files (which has no test), sends nothing.
  const read = await connectionsFor(conduit);
  if (stops(read)) return read.kind === "page" ? notDone() : read;
  const connection = read.connections.find((c) => c.id === id);
  if (!connection || connection.kind === "files") return { kind: "not-found" };
  let reply: Reply | undefined;
  try {
    reply = await conduit({ method: "POST", path: v1("admin", "connections", connection.id, "test") });
  } catch (error) {
    if (!(error instanceof ConduitUnreachable)) throw error;
  }
  if (reply?.status === 401) return ended();
  if (reply !== undefined && (reply.status === 403 || reply.status === 404)) return { kind: "not-found" };
  const result = reply?.status === 200 ? testOf(reply.json) : undefined;
  return tableView(conduit, read.connections, 200, result ? { id: connection.id, ...result } : { id: connection.id, ok: false, words: W.notTested });
}

async function connectionsGet(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  const read = await connectionsFor(access.conduit);
  return stops(read) ? read : tableView(access.conduit, read.connections, 200, null);
}

async function connectionsPost(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const body = (typeof req.body === "object" && req.body !== null ? req.body : {}) as Record<string, unknown>;
  if (body["action"] !== "test") return { kind: "not-found" };
  if ("failed" in access) return notDone(access.failed);
  return testPost(access.conduit, body);
}

export const connections: AdminSection = {
  id: "connections",
  label: "Connections",
  group: "Data",
  order: 2,
  right: "administer_system",
  get: connectionsGet,
  post: connectionsPost,
};
