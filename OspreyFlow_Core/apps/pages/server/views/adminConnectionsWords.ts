/**
 * Admin › Connections, its words and strict readers (slice AD3k1; ADR-140 Amendments 4, 13 and 15; scenario CX): every connection of the
 * deployment as a table, each tested by *Test connection*. The words are the React Connections screen's
 * (`apps/workspace/src/admin/sections/Connections.tsx`) where it has them; the kinds, where a connection reads and its secret's name are
 * glass-shared's (`admin/connectionWords.ts`, moved out of that screen). **A secret is only ever its name** (`Connection.settings`, "Never
 * a secret, only its name"): the name is not a credential, and no value of a secret ever reaches the page service. Who named a connection
 * (`created_by`) is read and never drawn (the drafts' convention 3).
 */
import { CLOUD_ROLE_TIP, CONNECTION_KINDS, REACH_TIP, SECRET_TIP } from "@ospreyflow/glass-shared";
import type { ConnectionFields, ConnectionKind, connectionWhere } from "@ospreyflow/glass-shared";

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
  errorTitle: "There is a problem",
  kind: (kind: ConnectionKind): string => CONNECTION_KINDS.find((k) => k.id === kind)?.label ?? kind,
} as const;

// ------------------------------------------------------------------------------------------------ naming a connection (slice AD3k2)

export type FieldKey = keyof ConnectionFields;
export interface FieldSpec {
  key: FieldKey;
  label: string;
  hint?: string;
  /** A text field (the default), a multi-line one, or radios of these options. */
  input?: "textarea" | "numeric";
  options?: { value: string; label: string }[];
  /** A secret's name: its value is drawn again only when it is shaped like a name, else emptied (the brief's question 2 (a)). */
  secret?: boolean;
}

const SECRET_HINT = SECRET_TIP;
const CA: FieldSpec = { key: "ca", label: "Your own certificate authority (optional, PEM)", input: "textarea" };

/** Each kind's own fields, in React's order and words (`Connections.tsx`), every one drawn since a page with no script shows them all. */
export const KIND_FIELDS: Record<ConnectionKind, FieldSpec[]> = {
  files: [],
  sql: [
    { key: "host", label: "Host", hint: REACH_TIP },
    { key: "port", label: "Port", input: "numeric" },
    { key: "database", label: "Database" },
    { key: "user", label: "Read-only login" },
    { key: "secret", label: "Secret's name (the login's password)", hint: SECRET_HINT, secret: true },
    { key: "tls", label: "TLS", options: [{ value: "verify-full", label: "Verify the server's certificate and name" }, { value: "require", label: "Encrypt only, without checking the server" }] },
    { key: "schemas", label: "Schemas a source may read (comma-separated)" },
    CA,
  ],
  api: [
    { key: "baseUrl", label: "Base URL", hint: REACH_TIP },
    { key: "auth", label: "Sign-in", options: [{ value: "none", label: "None" }, { value: "bearer", label: "A bearer token, by its secret's name" }] },
    { key: "secret", label: "Secret's name (the token)", hint: `Only for a bearer token. ${SECRET_HINT}`, secret: true },
    { key: "pagination", label: "Paging", options: [{ value: "none", label: "One page" }, { value: "page", label: "Numbered pages, until one is empty" }, { value: "next_link", label: "Each page names the next" }] },
    { key: "pageParam", label: "Page parameter", hint: "Only for numbered pages." },
    { key: "nextAt", label: "Where the next page's link is (a dotted path)", hint: "Only when each page names the next." },
    CA,
  ],
  json: [],
  s3: [
    { key: "region", label: "Region", hint: CLOUD_ROLE_TIP },
    { key: "bucket", label: "Bucket" },
    { key: "prefix", label: "Folder sources may read under (empty for the whole bucket)" },
  ],
  athena: [
    { key: "region", label: "Region", hint: CLOUD_ROLE_TIP },
    { key: "workgroup", label: "Workgroup" },
    { key: "catalog", label: "Catalog" },
    { key: "databases", label: "Databases a source may read (comma-separated)" },
    { key: "resultsLocation", label: "Where Athena writes results, if the workgroup names nowhere (optional, s3://…)" },
  ],
};

/** The Conduit's field (the last part of a refusal's `loc`) as the form's. */
export const CONDUIT_FIELD: Record<string, FieldKey | "name" | "datasets"> = {
  name: "name", datasets: "datasets", host: "host", port: "port", database: "database", user: "user", secret: "secret", tls: "tls",
  schemas: "schemas", ca_certificate: "ca", base_url: "baseUrl", auth: "auth", pagination: "pagination", page_param: "pageParam",
  next_at: "nextAt", region: "region", bucket: "bucket", prefix: "prefix", workgroup: "workgroup", catalog: "catalog",
  databases: "databases", results_location: "resultsLocation",
}; // prettier-ignore

/** `notYet`'s words (glass-shared, React's) as the field each is about, for the error summary's link. */
export const NOT_YET_FIELD: Record<string, string> = {
  "Give the connection a name.": "name",
  "Choose the datasets whose sources may read through it.": "datasets",
  "The secret's field takes its name in capitals (such as TELCO_API), never the password or token itself.": "secret",
  "Give the host, the database and the login.": "host",
  "The base URL starts https:// and names its host.": "baseUrl",
  "Give the region as AWS names it, such as eu-west-2.": "region",
  "Give the bucket's name: lower-case letters, digits and '-', with no dot.": "bucket",
  "A folder is names each ending in '/', such as exports/, or empty for the whole bucket.": "prefix",
  "Give the workgroup's name as Athena shows it, such as primary.": "workgroup",
  "Give the catalog's name as Athena shows it, such as AwsDataCatalog.": "catalog",
  "Name the databases a source may read.": "databases",
};

export const NEW_CONNECTION_WORDS = {
  link: "Name a connection",
  title: "Admin: Name a connection",
  kindTitle: (label: string): string => `Admin: Name a connection: ${label}`,
  kindLegend: "Kind",
  kindHint: "Choose what it reads, then give its settings on the next page.",
  continue: "Continue",
  name: "Connection name",
  datasets: "Datasets whose sources may read through it",
  noDatasets: "No dataset to bind it to yet.",
  filesSays: "Files is the ingest root, built in: it takes no settings and names no dataset.",
  jsonSays: "JSON files in the ingest root: a source names its file pattern and where its records are.",
  submit: "Name the connection",
  cancel: "Cancel",
  named: (name: string): string => `Named ${name}.`,
  secretValue: "Type the secret's name, not the secret.",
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
