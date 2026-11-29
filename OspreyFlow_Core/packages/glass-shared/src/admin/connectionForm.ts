// Admin › Connections' form for naming a connection, kept once for both front ends (ADR-152 decision 6; slice AD3k2 moved it, byte for
// byte but for its names, out of the React `admin/sections/Connections.tsx`, which imports it back): the fields, what the form sends, and
// why it cannot be sent yet. **A connection names its secret, never its value** (ADR-140 Amendment 13): no field here takes a value, and a
// secret's field holding anything but a name is refused before it is sent, since it may be the value itself.
import type { ConnectionInput } from "../../../schemas/generated";
import type { ConnectionKind } from "./connectionWords";

/** L1.9 (ADR-148): an S3 or Athena connection signs in as the deployment's own cloud role, so it has no
 * field for a key or a secret, and says so. */
export const CLOUD_ROLE_TIP =
  "Read as this deployment's own cloud role, never with a key: there is no field for one. The host is made from the region (and the bucket), and your operator must add it to the egress allow-list.";
/** The shapes the Conduit takes (`schemas/sources.py`): a region, a bucket without a dot, a folder. */
const REGION = /^[a-z]{2}(-gov)?-[a-z]+-[0-9]{1,2}$/;
const BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const FOLDER = /^([A-Za-z0-9_][A-Za-z0-9_.=-]{0,199}\/){0,20}$/;
/** A workgroup's or catalog's name, as Athena takes it (`schemas/sources.py`'s `ATHENA_NAME`). */
const ATHENA_NAME = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;

/** The shape a secret's name takes (`schemas/sources.py`'s `SECRET_NAME`): capitals, digits and `_`. */
export const SECRET_NAME = /^[A-Z][A-Z0-9_]{0,63}$/;

export const SECRET_TIP =
  "The name of a secret your operator sets in deployment.env as OSPREY_CONNECTION_SECRET_<NAME>. Type the name only, never the password or token itself: the value never passes through Admin, and each secret belongs to one connection.";
export const REACH_TIP =
  "A host inside your network is reached only if your operator admits it in osprey.yaml (connectors.private_hosts); an API's host must also be on the operator's egress allow-list.";

export interface ConnectionFields {
  host: string;
  port: string;
  database: string;
  user: string;
  secret: string;
  tls: "verify-full" | "require";
  schemas: string;
  ca: string;
  baseUrl: string;
  auth: "none" | "bearer";
  pagination: "none" | "page" | "next_link";
  pageParam: string;
  nextAt: string;
  region: string;
  bucket: string;
  prefix: string;
  workgroup: string;
  catalog: string;
  databases: string;
  resultsLocation: string;
}

export const EMPTY_CONNECTION_FIELDS: ConnectionFields = {
  host: "", port: "5432", database: "", user: "", secret: "", tls: "verify-full", schemas: "public", ca: "",
  baseUrl: "https://", auth: "none", pagination: "none", pageParam: "page", nextAt: "",
  region: "eu-west-2", bucket: "", prefix: "", workgroup: "primary", catalog: "AwsDataCatalog", databases: "", resultsLocation: "",
}; // prettier-ignore

const list = (text: string) => text.split(",").map((s) => s.trim()).filter(Boolean);

/** What the form sends: the kind's own settings, the secret by name, and nothing a secret's value
 * could be in. */
export function connectionBody(kind: ConnectionKind, name: string, datasets: string[], f: ConnectionFields): ConnectionInput {
  const ca = f.ca.trim() ? { ca_certificate: f.ca.trim() } : {};
  if (kind === "files") return { kind, name: name.trim() } as ConnectionInput;
  if (kind === "json") return { kind, name: name.trim(), datasets, settings: { kind } } as ConnectionInput;
  if (kind === "s3") {
    return { kind, name: name.trim(), datasets,
      settings: { kind, region: f.region.trim(), bucket: f.bucket.trim(), prefix: f.prefix.trim() } } as ConnectionInput; // prettier-ignore
  }
  if (kind === "athena") {
    const results = f.resultsLocation.trim() ? { results_location: f.resultsLocation.trim() } : {};
    return { kind, name: name.trim(), datasets,
      settings: { kind, region: f.region.trim(), workgroup: f.workgroup.trim(), catalog: f.catalog.trim(), databases: list(f.databases), ...results } } as ConnectionInput; // prettier-ignore
  }
  if (kind === "sql") {
    return {
      kind, name: name.trim(), datasets,
      settings: {
        kind, host: f.host.trim(), port: Number(f.port), database: f.database.trim(), user: f.user.trim(),
        secret: f.secret.trim(), tls: f.tls, ...ca,
        schemas: f.schemas.split(",").map((s) => s.trim()).filter(Boolean),
      },
    } as ConnectionInput; // prettier-ignore
  }
  return {
    kind, name: name.trim(), datasets,
    settings: {
      kind, base_url: f.baseUrl.trim(), auth: f.auth, ...(f.auth === "bearer" ? { secret: f.secret.trim() } : {}),
      pagination: f.pagination, ...(f.pagination === "page" ? { page_param: f.pageParam.trim() } : {}),
      ...(f.pagination === "next_link" ? { next_at: f.nextAt.trim() } : {}), ...ca,
    },
  } as ConnectionInput; // prettier-ignore
}

/** Why the form cannot be sent yet, or `null`. A secret's field holding anything but a name is never
 * sent: it may be the value itself. */
export function notYet(kind: ConnectionKind, name: string, datasets: string[], f: ConnectionFields): string | null {
  if (!name.trim()) return "Give the connection a name.";
  if (kind === "files") return null;
  if (datasets.length === 0) return "Choose the datasets whose sources may read through it.";
  const needsSecret = kind === "sql" || (kind === "api" && f.auth === "bearer");
  if (needsSecret && !SECRET_NAME.test(f.secret.trim()))
    return "The secret's field takes its name in capitals (such as TELCO_API), never the password or token itself.";
  if (kind === "sql" && (!f.host.trim() || !f.database.trim() || !f.user.trim())) return "Give the host, the database and the login.";
  if (kind === "api" && !/^https:\/\/[^\s/]+/.test(f.baseUrl.trim())) return "The base URL starts https:// and names its host.";
  if ((kind === "s3" || kind === "athena") && !REGION.test(f.region.trim())) return "Give the region as AWS names it, such as eu-west-2.";
  if (kind === "s3" && !BUCKET.test(f.bucket.trim())) return "Give the bucket's name: lower-case letters, digits and '-', with no dot.";
  if (kind === "s3" && !FOLDER.test(f.prefix.trim())) return "A folder is names each ending in '/', such as exports/, or empty for the whole bucket.";
  if (kind === "athena" && !ATHENA_NAME.test(f.workgroup.trim())) return "Give the workgroup's name as Athena shows it, such as primary.";
  if (kind === "athena" && !ATHENA_NAME.test(f.catalog.trim())) return "Give the catalog's name as Athena shows it, such as AwsDataCatalog.";
  if (kind === "athena" && list(f.databases).length === 0) return "Name the databases a source may read.";
  return null;
}
