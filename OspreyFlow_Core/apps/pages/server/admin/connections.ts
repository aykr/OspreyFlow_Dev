/**
 * Admin › Connections, a section of the Admin page (slice AD3k1; ADR-140 Amendments 4, 13 and 15; ADR-152 decisions 5, 6 and 12; FUNCTIONS
 * row `admin`; scenario CX):
 *
 *   GET   /admin?section=connections                     every connection as a table, each but Files with *Test connection: {name}*
 *   POST  /admin?section=connections                     action=test: one `POST /v1/admin/connections/{id}/test`, answered by the table
 *   GET   /admin?section=connections&new=1[&kind=<kind>] naming a connection (slice AD3k2): the kind, then that kind's own form
 *   POST  /admin?section=connections                     action=create (slice AD3k2): one `POST /v1/admin/connections`, React's body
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
 *
 * Naming a connection (slice AD3k2; its brief's question 1 (a)): two plain steps, the kind as radios (a GET form), then that kind's own
 * fields, every one drawn, since a page with no script cannot show and hide them. The datasets' read decides each step first. The post
 * reads them again, makes React's own checks (`notYet`, moved to glass-shared with `connectionBody`), then sends React's body. **A
 * connection names its secret, never its value**: no field takes one; a secret's field holding anything but a name is refused on the page
 * and drawn again empty (question 2 (a)); a field the Conduit refuses is drawn again empty, its words said without anything typed, as the
 * Conduit redacts them. A connection named is a `303` to the list, which says "Named {name}." once.
 */
import type { Request } from "express";

import { CONNECTION_KINDS, EMPTY_CONNECTION_FIELDS, SECRET_NAME, connectionBody, connectionSecretOf, connectionWhere, notYet } from "@ospreyflow/glass-shared";
import type { ConnectionFields, ConnectionKind } from "@ospreyflow/glass-shared";
import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Conduit, Reply } from "../conduit.js";
import {
  ADMIN_CONNECTIONS_WORDS as W,
  CONDUIT_FIELD,
  KIND_FIELDS,
  NEW_CONNECTION_WORDS as N,
  NOT_YET_FIELD,
  connectionOf,
  connectionsOf,
  testOf,
} from "../views/adminConnectionsWords.js";
import type { FieldKey, ReadConnection } from "../views/adminConnectionsWords.js";
import { datasetsOf, sentence } from "../views/adminDatasetsWords.js";
import type { AdminDataset } from "../views/adminDatasetsWords.js";
import { ticked } from "../views/adminInviteWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** That a connection was named, said once by the list (slice AD3k2). Its name only: never a setting, never a secret. */
    connectionsSaid?: string;
  }
}

export const CONNECTIONS_HREF = "/admin?section=connections";
/** A connection's id as the form carries it: what the store makes, never a space or a slash. */
export const CONNECTION_ID = /^[A-Za-z0-9._:-]{1,128}$/;

type Result = { id: string; ok: boolean; words: string };

function page(status: number, title: string, view: Record<string, unknown>, frame: boolean): SectionOutcome {
  const context = { title, page: "admin-connections", words: W, newWords: N, view, action: CONNECTIONS_HREF };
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
  return page(status, W.title, { kind: "table", rows, newHref: `${CONNECTIONS_HREF}&new=1`, ...extra }, true);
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

// ------------------------------------------------------------------------------------------------ naming a connection (slice AD3k2)

const KIND_IDS = new Set<string>(CONNECTION_KINDS.map((k) => k.id));
/** A name the Conduit's redaction leaves (`model_admin._NAMEABLE`): anything else typed is never answered back. */
const NAMEABLE = /^[a-z][a-z0-9_]{0,23}$/;

/** `GET /v1/admin/datasets`, as the person: the datasets a connection may bind (every one but a composite, as React offers them). */
async function bindableFor(conduit: Conduit): Promise<SectionOutcome | { datasets: AdminDataset[] }> {
  const reply = await ask(conduit, v1("admin", "datasets"));
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  const datasets = reply.status === 200 ? datasetsOf(reply.json) : undefined;
  return datasets === undefined ? unreadable() : { datasets: datasets.filter((d) => d.kind !== "composite") };
}

type FieldErrors = { field: string; words: string }[];

interface Typed {
  name: string;
  datasets: string[];
  fields: ConnectionFields;
  /** The fields drawn again empty: a secret's field not shaped like a name, and every field the Conduit refused. */
  emptied: Set<FieldKey>;
}

const kindLabel = (kind: ConnectionKind): string => CONNECTION_KINDS.find((k) => k.id === kind)?.label ?? kind;

function kindPage(): SectionOutcome {
  const view = { kind: "new-kind", options: CONNECTION_KINDS.map((k, i) => ({ value: k.id, label: k.label, checked: i === 0 })) };
  return page(200, N.title, view, true);
}

function formPage(status: number, kind: ConnectionKind, datasets: AdminDataset[], typed: Typed, errors: FieldErrors, onField: Partial<Record<string, string>>): SectionOutcome {
  const fields = KIND_FIELDS[kind].map((f) => {
    const value = typed.emptied.has(f.key) ? "" : typed.fields[f.key];
    return {
      ...f,
      id: "f-" + f.key,
      value,
      options: f.options?.map((o) => ({ ...o, checked: o.value === value })),
      error: onField[f.key] ?? null,
    };
  });
  const view = {
    kind: "new-form",
    connectionKind: kind,
    says: kind === "files" ? N.filesSays : kind === "json" ? N.jsonSays : null,
    name: typed.name,
    nameError: onField["name"] ?? null,
    binds: kind !== "files",
    datasets: datasets.map((d) => ({ id: d.id, name: d.name, checked: typed.datasets.includes(d.id) })),
    datasetsError: onField["datasets"] ?? null,
    fields,
    errors,
    cancelHref: CONNECTIONS_HREF,
  };
  return page(status, N.kindTitle(kindLabel(kind)), view, true);
}

const blank = (): Typed => ({ name: "", datasets: [], fields: { ...EMPTY_CONNECTION_FIELDS }, emptied: new Set() });

/** The form as posted: the kind's own fields only, a choice not one of its options left at React's start. */
function typedOf(kind: ConnectionKind, body: Record<string, unknown>): Typed {
  const fields: ConnectionFields = { ...EMPTY_CONNECTION_FIELDS };
  const into = fields as unknown as Record<string, string>;
  for (const f of KIND_FIELDS[kind]) {
    const v = body[f.key];
    if (typeof v !== "string") continue;
    if (f.options && !f.options.some((o) => o.value === v)) continue;
    into[f.key] = v;
  }
  const typed: Typed = { name: typeof body["name"] === "string" ? body["name"] : "", datasets: ticked(body, "datasets"), fields, emptied: new Set() };
  // A secret's field holding anything but a name is never drawn again (question 2 (a)): it may be the value itself.
  if (KIND_FIELDS[kind].some((f) => f.secret) && !SECRET_NAME.test(fields.secret.trim())) typed.emptied.add("secret");
  return typed;
}

/** Every string the post carried that the Conduit's redaction would hide, longest first: never answered back in any words. */
function hidden(body: Record<string, unknown>): string[] {
  const all = Object.entries(body)
    .filter(([k]) => k !== "_csrf")
    .flatMap(([, v]) => (Array.isArray(v) ? v : [v]))
    .filter((v): v is string => typeof v === "string");
  return [...new Set(all.map((v) => v.trim()).filter((v) => v !== "" && !NAMEABLE.test(v)))].sort((a, b) => b.length - a.length);
}
const without = (words: string, values: string[]): string => values.reduce((w, v) => w.split(v).join("…"), words);

async function newGet(conduit: Conduit, kind: string | undefined): Promise<SectionOutcome> {
  // The datasets' read decides first, as the person: a refusal is the page of a path nothing serves, and nothing more is asked.
  const read = await bindableFor(conduit);
  if (stops(read)) return read;
  if (kind === undefined) return kindPage();
  return formPage(200, kind as ConnectionKind, read.datasets, blank(), [], {});
}

/** The Conduit's `connection_refused`, each part on its field, said without anything typed, and that field drawn again empty. */
function refusedFields(kind: ConnectionKind, words: string, body: Record<string, unknown>, typed: Typed): { errors: FieldErrors; onField: Record<string, string> } {
  const errors: FieldErrors = [];
  const onField: Record<string, string> = {};
  for (const part of without(words, hidden(body)).split("; ")) {
    const at = part.indexOf(": ");
    const loc = at === -1 ? "" : part.slice(0, at);
    const msg = sentence(at === -1 ? part : part.slice(at + 2));
    const key = CONDUIT_FIELD[loc.split(".").pop() ?? ""];
    const spec = key !== undefined && key !== "name" && key !== "datasets" ? KIND_FIELDS[kind].find((f) => f.key === key) : undefined;
    if (spec) {
      typed.emptied.add(spec.key);
      onField[spec.key] = msg;
      errors.push({ field: "f-" + spec.key, words: spec.label + ": " + msg });
    } else if (key === "name" || key === "datasets") {
      onField[key] = msg;
      errors.push({ field: key === "name" ? "f-name" : "datasets", words: msg });
    } else errors.push({ field: "form", words: msg });
  }
  return { errors, onField };
}

async function createPost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const raw = body["kind"];
  if (typeof raw !== "string" || !KIND_IDS.has(raw)) return { kind: "not-found" };
  const kind = raw as ConnectionKind;
  // The datasets first, as the person: a refusal writes nothing.
  const read = await bindableFor(conduit);
  if (stops(read)) return read.kind === "page" ? notDone() : read;
  const typed = typedOf(kind, body);
  const blocked = notYet(kind, typed.name, typed.datasets, typed.fields);
  if (blocked !== null) {
    const field = NOT_YET_FIELD[blocked] ?? "form";
    const onField: Record<string, string> = { [field]: field === "secret" ? N.secretValue : blocked };
    const link = field === "form" ? "form" : field === "datasets" ? "datasets" : "f-" + field;
    return formPage(422, kind, read.datasets, typed, [{ field: link, words: blocked }], onField);
  }
  // React's body, exactly: the kind's own settings, a secret by its name, and nothing a secret's value could be in.
  let reply: Reply | undefined;
  try {
    reply = await conduit({ method: "POST", path: v1("admin", "connections"), json: connectionBody(kind, typed.name, typed.datasets, typed.fields) });
  } catch (error) {
    if (!(error instanceof ConduitUnreachable)) throw error;
  }
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 201) {
    const made = connectionOf(reply.json);
    if (made === undefined) return notDone();
    req.session.connectionsSaid = N.named(made.name);
    return { kind: "see-other", location: CONNECTIONS_HREF };
  }
  const detail = (reply.json as { detail?: { error?: unknown; detail?: unknown } } | null)?.detail;
  const error = typeof detail === "object" && detail !== null ? detail.error : undefined;
  const words = typeof detail === "object" && detail !== null && typeof detail.detail === "string" ? detail.detail : undefined;
  if (reply.status !== 422 || words === undefined) return notDone();
  if (error === "connection_refused") {
    const { errors, onField } = refusedFields(kind, words, body, typed);
    return formPage(422, kind, read.datasets, typed, errors, onField);
  }
  // `read_refused` and `secret_in_use`: the Conduit's own words, as it sent them (they may begin with the host it refused).
  return formPage(422, kind, read.datasets, typed, [{ field: "form", words: words.trim() }], {});
}

// ------------------------------------------------------------------------------------------------ the section

const QUERY_KEYS = new Set(["section", "new", "kind"]);

async function connectionsGet(req: Request, access: Access): Promise<SectionOutcome> {
  const keys = Object.keys(req.query);
  if (keys.some((k) => !QUERY_KEYS.has(k)) || keys.some((k) => typeof req.query[k] !== "string")) return { kind: "not-found" };
  const fresh = req.query["new"] as string | undefined;
  const kind = req.query["kind"] as string | undefined;
  if (fresh !== undefined && fresh !== "1") return { kind: "not-found" };
  if (kind !== undefined && (fresh === undefined || !KIND_IDS.has(kind))) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  if (fresh === "1") return newGet(access.conduit, kind);
  const read = await connectionsFor(access.conduit);
  if (stops(read)) return read;
  const said = req.session.connectionsSaid;
  if (said !== undefined) delete req.session.connectionsSaid;
  return tableView(access.conduit, read.connections, 200, null, { said: said ?? null });
}

async function connectionsPost(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const body = (typeof req.body === "object" && req.body !== null ? req.body : {}) as Record<string, unknown>;
  const action = body["action"];
  if (action !== "test" && action !== "create") return { kind: "not-found" };
  if ("failed" in access) return notDone(access.failed);
  return action === "create" ? createPost(req, access.conduit, body) : testPost(access.conduit, body);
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
