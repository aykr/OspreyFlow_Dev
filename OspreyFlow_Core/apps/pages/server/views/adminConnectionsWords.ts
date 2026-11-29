/**
 * Admin › Connections, its words and strict readers (slice AD3k1; ADR-140 Amendments 4, 13 and 15; scenario CX): every connection of the
 * deployment as a table, each tested by *Test connection*. The words are the React Connections screen's
 * (`apps/workspace/src/admin/sections/Connections.tsx`) where it has them; the kinds, where a connection reads and its secret's name are
 * glass-shared's (`admin/connectionWords.ts`, moved out of that screen). **A secret is only ever its name** (`Connection.settings`, "Never
 * a secret, only its name"): the name is not a credential, and no value of a secret ever reaches the page service. Who named a connection
 * (`created_by`) is read and never drawn (the drafts' convention 3).
 */
import { CONNECTION_KINDS } from "@ospreyflow/glass-shared";
import type { ConnectionKind, connectionWhere } from "@ospreyflow/glass-shared";

/** What glass-shared's two words take: the Conduit's `Connection` (the package's generated type; the service's declarations name its shape). */
export type ConnectionValue = Parameters<typeof connectionWhere>[0];

export const ADMIN_CONNECTIONS_WORDS = {
  title: "Admin: Connections",
  intro:
    "Where sources are read from. Files, the ingest root, is built in. A SQL database, an HTTP API, JSON files, an Amazon S3 bucket or Amazon Athena are named here with the datasets whose sources may read through them; a source is registered on a connection in the Ingest Studio's Sources tab.",
  caption: "Connections of this deployment",
  columns: ["Name", "Kind", "Reads", "Secret's name", "Datasets", "Test"],
  none: "—",
  noConnections: "No connection is named yet.",
  testButton: (name: string): string => `Test connection: ${name}`,
  connected: "Connected",
  notConnected: "Not connected",
  notTested: "The test could not be run just now. Try again in a few minutes.",
  unlistedDataset: "a dataset no longer listed",
  datasetsUnread: "The datasets could not be read just now.",
  unreadable: "The connections could not be read just now. Try again in a few minutes.",
  notDone: "That could not be done just now. Nothing was changed. Try again in a few minutes.",
  kind: (kind: ConnectionKind): string => CONNECTION_KINDS.find((k) => k.id === kind)?.label ?? kind,
} as const;

/** One `Connection`, read strictly for what the table draws; `created_by` is checked to be there and never kept. */
export interface ReadConnection {
  id: string;
  name: string;
  kind: ConnectionKind;
  datasets: string[];
  /** The Conduit's own object, for glass-shared's `connectionWhere` and `connectionSecretOf`. */
  raw: ConnectionValue;
}

const KINDS = new Set<string>(CONNECTION_KINDS.map((k) => k.id));
const isString = (v: unknown): v is string => typeof v === "string";

export function connectionOf(raw: unknown): ReadConnection | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const datasets = r["datasets"] ?? [];
  const settings = r["settings"] ?? null;
  if (!isString(r["id"]) || !isString(r["name"]) || !isString(r["kind"]) || !KINDS.has(r["kind"])) return undefined;
  if (!Array.isArray(datasets) || !datasets.every(isString)) return undefined;
  if (settings !== null && (typeof settings !== "object" || Array.isArray(settings) || (settings as { kind?: unknown }).kind !== r["kind"])) return undefined;
  const kind = r["kind"] as ConnectionKind;
  // The Conduit's own object, checked above for what the table reads; glass-shared's words read it as React's do.
  return { id: r["id"], name: r["name"], kind, datasets, raw: r as unknown as ConnectionValue };
}

/** `list[Connection]`, whole or not at all (rule 2). */
export function connectionsOf(raw: unknown): ReadConnection[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const rows = raw.map(connectionOf);
  return rows.every((r): r is ReadConnection => r !== undefined) ? rows : undefined;
}

/** `ConnectionTest`, strictly. */
export function testOf(raw: unknown): { ok: boolean; words: string } | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  return typeof r["ok"] === "boolean" && isString(r["words"]) ? { ok: r["ok"], words: r["words"] } : undefined;
}
