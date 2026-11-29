// Admin › Connections' words about a connection, kept once for both front ends (ADR-152 decision 6; slice AD3k1 moved them, byte for byte
// but for their names, out of the React `admin/sections/Connections.tsx`, which imports them back): the kinds by their words, where a
// connection reads, and its secret, said only ever by its name (ADR-140 Amendment 13: a connection names its secret, never its value).
import type { Connection } from "../../../schemas/generated";

export type ConnectionKind = "files" | "sql" | "api" | "json" | "s3" | "athena";

export const CONNECTION_KINDS: { id: ConnectionKind; label: string }[] = [
  { id: "files", label: "Files" },
  { id: "sql", label: "SQL database" },
  { id: "api", label: "HTTP API" },
  { id: "json", label: "JSON files" },
  { id: "s3", label: "Amazon S3 bucket" },
  { id: "athena", label: "Amazon Athena" },
];

/** Where a connection reads: the host, the base address, the bucket or the workgroup its settings name, never a secret. */
export function connectionWhere(c: Connection): string {
  const s = c.settings;
  if (!s) return c.kind === "files" ? "the ingest root" : "";
  if (s.kind === "sql") return `${s.host}:${s.port}/${s.database}`;
  if (s.kind === "api") return s.base_url ?? "";
  if (s.kind === "s3") return `s3://${s.bucket}/${s.prefix ?? ""} (${s.region})`;
  if (s.kind === "athena") return `workgroup ${s.workgroup ?? "primary"}, catalog ${s.catalog ?? "AwsDataCatalog"}: ${s.databases.join(", ")} (${s.region})`;
  return "JSON files in the ingest root";
}

/** A connection's secret, by its name only: an S3 bucket or Athena has none, being read as the deployment's own cloud role. */
export function connectionSecretOf(c: Connection): string {
  if (c.kind === "s3" || c.kind === "athena") return "none: the deployment's own cloud role";
  const s = c.settings as { secret?: string | null } | null | undefined;
  return s?.secret ? s.secret : "none";
}
