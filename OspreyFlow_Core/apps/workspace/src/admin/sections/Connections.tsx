// The Admin area's Connections (ADR-140 Amendments 4, 13 and 15; L2.7): where the deployment's sources
// are read from, each named by an administrator and audited. Files (the ingest root) is built in; a
// SQL database, an HTTP API or JSON files are named here with their own settings and the datasets
// whose sources may read through them. **A connection names its secret, never its value**: the value
// is set by the operator in `deployment.env` (`OSPREY_CONNECTION_SECRET_<NAME>`), and no field here
// takes it, so none is ever sent or answered. A secret's field that holds anything other than a name
// is refused here before it is sent, and the Conduit refuses it again without answering it back
// (`test_admin_connection_fields.py`). Which hosts may be reached is the operator's, not Admin's
// (`connectors.private_hosts`, the egress allow-list), so this screen only says so. An Amazon S3 bucket
// or Amazon Athena (L1.9; ADR-148) is read as the deployment's own cloud role: it names no secret at
// all, and the form has no field one could be typed into.
import { useEffect, useMemo, useState } from "react";

import type { AdminDataset, Connection } from "../../../../../packages/schemas/generated";
import { Button } from "../../design/primitives/Button";
import { Input } from "../../design/primitives/Input";
import { Select } from "../../design/primitives/Select";
import { KEPT_WORDS, noLongerOffered, useSeenNames, WithdrawnWords } from "../withdrawn";
import {
  CLOUD_ROLE_TIP,
  CONNECTION_KINDS,
  EMPTY_CONNECTION_FIELDS,
  REACH_TIP,
  SECRET_NAME,
  SECRET_TIP,
  addConnection,
  connectionBody,
  connectionSecretOf,
  connectionWhere,
  type AdminApi,
  type ConnectionFields,
  type ConnectionKind,
  notYet,
  listAdminConnections,
  listAdminDatasets as listDatasets,
  testAdminConnection as testConnection,
} from "@ospreyflow/glass-shared";

// The kinds, where a connection reads and its secret's name: moved to glass-shared (slice AD3k1), imported back.
type Kind = ConnectionKind;
const KINDS = CONNECTION_KINDS;
const where = connectionWhere;
const secretOf = connectionSecretOf;

const KIND_WORDS: Record<string, string> = Object.fromEntries(KINDS.map((k) => [k.id, k.label]));

// The form's fields, what it sends and why it cannot be sent yet: moved to glass-shared (slice AD3k2), imported back.
type Fields = ConnectionFields;
const EMPTY = EMPTY_CONNECTION_FIELDS;
export { CLOUD_ROLE_TIP, REACH_TIP, SECRET_NAME, SECRET_TIP, connectionBody, notYet };

export function Connections({ api }: { api: AdminApi }) {
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [datasets, setDatasets] = useState<AdminDataset[]>([]);
  const [kind, setKind] = useState<Kind>("files");
  const [name, setName] = useState("");
  const [bound, setBound] = useState<string[]>([]);
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [tested, setTested] = useState<Record<string, { ok: boolean; words: string }>>({});

  useEffect(() => {
    listAdminConnections(api)
      .then(setConnections)
      .catch((e: Error) => setProblem(e.message));
    // A later read that fails keeps the datasets already read (CO3f): what is ticked stays on the screen.
    listDatasets(api)
      .then((all) => setDatasets(all.filter((d) => d.kind !== "composite")))
      .catch(() => undefined);
  }, [api]);

  const names = useMemo(() => new Map(datasets.map((d) => [d.id, d.name])), [datasets]);
  // A ticked dataset a later read no longer offers stays, ticked and marked, so what is sent is on the screen (CO3f).
  const datasetName = useSeenNames(datasets.map((d) => ({ value: d.id, label: d.name })));
  const withdrawn = bound.filter((id) => !names.has(id));
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields((f) => ({ ...f, [key]: value }));
  const blocked = notYet(kind, name, bound, fields);

  async function add() {
    setProblem(null);
    setSaid(null);
    if (blocked) return setProblem(blocked);
    try {
      const made = await addConnection(api, connectionBody(kind, name, bound, fields));
      setConnections((all) => [...(all ?? []), made]);
      setName("");
      setBound([]);
      setFields(EMPTY);
      setSaid(`Named ${made.name}.`);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "The connection could not be named.");
    }
  }

  async function test(c: Connection) {
    try {
      const result = await testConnection(api, c.id);
      setTested((t) => ({ ...t, [c.id]: result }));
    } catch (e) {
      setTested((t) => ({ ...t, [c.id]: { ok: false, words: e instanceof Error ? e.message : "Not tested." } }));
    }
  }

  const field = (label: string, key: keyof Fields, props: { tip?: string; tipId?: string; inputMode?: "numeric" } = {}) => (
    <div style={{ display: "grid", gap: "var(--sp-2)" }}>
      <label style={{ display: "grid", gap: "var(--sp-2)" }}>
        <span className="label">{label}</span>
        <Input
          value={fields[key] as string}
          onChange={(e) => set(key, e.target.value as never)}
          aria-describedby={props.tipId}
          inputMode={props.inputMode}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      {props.tip && props.tipId && (
        <span id={props.tipId} className="caption">
          {props.tip}
        </span>
      )}
    </div>
  );

  return (
    <section aria-label="Connections" style={{ display: "grid", gap: "var(--sp-12)", maxWidth: 760 }}>
      <p className="label" style={{ margin: 0 }}>
        Where sources are read from. Files, the ingest root, is built in. A SQL database, an HTTP API, JSON files, an Amazon
        S3 bucket or Amazon Athena are named here with the datasets whose sources may read through them; a source is
        registered on a connection in the Ingest Studio&apos;s Sources tab.
      </p>
      {problem && <p role="alert">{problem}</p>}
      {connections === null && !problem && <p className="label">Reading…</p>}
      {connections && (
        <table className="table" aria-label="Connections of this deployment">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Kind</th>
              <th scope="col">Reads</th>
              <th scope="col">Secret&apos;s name</th>
              <th scope="col">Datasets</th>
              <th scope="col">Named by</th>
              <th scope="col">
                <span className="visually-hidden">Test</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {connections.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td>{KIND_WORDS[c.kind] ?? c.kind}</td>
                <td>{where(c)}</td>
                <td>{c.kind === "files" || c.kind === "json" ? "—" : secretOf(c)}</td>
                <td>{(c.datasets ?? []).map((d) => names.get(d) ?? d).join(", ") || "—"}</td>
                <td>{c.created_by === "system" ? "built in" : c.created_by}</td>
                <td>
                  {c.kind !== "files" && (
                    <>
                      <Button onClick={() => void test(c)} aria-label={`Test connection: ${c.name}`}>
                        Test connection
                      </Button>
                      {tested[c.id] && (
                        <span role="status" className="caption" style={{ display: "block" }}>
                          {tested[c.id]!.ok ? "✓ " : "✗ "}
                          {tested[c.id]!.words}
                        </span>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <fieldset style={{ display: "grid", gap: "var(--sp-8)", border: "1px solid var(--border-subtle)", padding: "var(--sp-12)" }}>
        <legend className="label">Name a connection</legend>
        <label style={{ display: "grid", gap: "var(--sp-2)" }}>
          <span className="label">Kind</span>
          <Select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </Select>
        </label>
        <label style={{ display: "grid", gap: "var(--sp-2)" }}>
          <span className="label">Connection name</span>
          <Input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        </label>
        {kind !== "files" && (
          <fieldset style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: "var(--sp-4)" }}>
            <legend className="label">Datasets whose sources may read through it</legend>
            {datasets.length === 0 && withdrawn.length === 0 && <span className="caption">No dataset to bind it to yet.</span>}
            {[
              ...datasets.map((d) => ({ id: d.id, name: d.name })),
              ...withdrawn.map((id) => ({ id, name: noLongerOffered(datasetName(id)) })),
            ].map((d) => (
              <label key={d.id} style={{ display: "flex", gap: "var(--sp-8)", alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={bound.includes(d.id)}
                  onChange={(e) => setBound((b) => (e.target.checked ? [...b, d.id] : b.filter((x) => x !== d.id)))}
                />
                {d.name}
              </label>
            ))}
            {withdrawn.length > 0 && (
              <WithdrawnWords>
                {`${withdrawn.map(datasetName).join(", ")} ${withdrawn.length === 1 ? "is" : "are"} no longer offered. ${KEPT_WORDS}`}
              </WithdrawnWords>
            )}
          </fieldset>
        )}
        {kind === "sql" && (
          <>
            {field("Host", "host", { tip: REACH_TIP, tipId: "connection-reach-tip" })}
            {field("Port", "port", { inputMode: "numeric" })}
            {field("Database", "database")}
            {field("Read-only login", "user")}
            {field("Secret's name (the login's password)", "secret", { tip: SECRET_TIP, tipId: "connection-secret-tip" })}
            <label style={{ display: "grid", gap: "var(--sp-2)" }}>
              <span className="label">TLS</span>
              <Select value={fields.tls} onChange={(e) => set("tls", e.target.value as Fields["tls"])}>
                <option value="verify-full">Verify the server&apos;s certificate and name</option>
                <option value="require">Encrypt only, without checking the server</option>
              </Select>
            </label>
            {field("Schemas a source may read (comma-separated)", "schemas")}
          </>
        )}
        {kind === "api" && (
          <>
            {field("Base URL", "baseUrl", { tip: REACH_TIP, tipId: "connection-reach-tip" })}
            <label style={{ display: "grid", gap: "var(--sp-2)" }}>
              <span className="label">Sign-in</span>
              <Select value={fields.auth} onChange={(e) => set("auth", e.target.value as Fields["auth"])}>
                <option value="none">None</option>
                <option value="bearer">A bearer token, by its secret&apos;s name</option>
              </Select>
            </label>
            {fields.auth === "bearer" && field("Secret's name (the token)", "secret", { tip: SECRET_TIP, tipId: "connection-secret-tip" })}
            <label style={{ display: "grid", gap: "var(--sp-2)" }}>
              <span className="label">Paging</span>
              <Select value={fields.pagination} onChange={(e) => set("pagination", e.target.value as Fields["pagination"])}>
                <option value="none">One page</option>
                <option value="page">Numbered pages, until one is empty</option>
                <option value="next_link">Each page names the next</option>
              </Select>
            </label>
            {fields.pagination === "page" && field("Page parameter", "pageParam")}
            {fields.pagination === "next_link" && field("Where the next page's link is (a dotted path)", "nextAt")}
          </>
        )}
        {(kind === "s3" || kind === "athena") && (
          <>
            <p id="connection-cloud-role-tip" className="caption" style={{ margin: 0 }}>
              {CLOUD_ROLE_TIP}
            </p>
            {field("Region", "region", { tip: "", tipId: "connection-cloud-role-tip" })}
          </>
        )}
        {kind === "s3" && (
          <>
            {field("Bucket", "bucket")}
            {field("Folder sources may read under (empty for the whole bucket)", "prefix")}
          </>
        )}
        {kind === "athena" && (
          <>
            {field("Workgroup", "workgroup")}
            {field("Catalog", "catalog")}
            {field("Databases a source may read (comma-separated)", "databases")}
            {field("Where Athena writes results, if the workgroup names nowhere (optional, s3://…)", "resultsLocation")}
          </>
        )}
        {(kind === "sql" || kind === "api") && (
          <label style={{ display: "grid", gap: "var(--sp-2)" }}>
            <span className="label">Your own certificate authority (optional, PEM)</span>
            <textarea className="input" rows={3} value={fields.ca} spellCheck={false} onChange={(e) => set("ca", e.target.value)} />
          </label>
        )}
        <div>
          <Button variant="primary" onClick={() => void add()}>
            Name the connection
          </Button>
        </div>
      </fieldset>
      {said && <p role="status">{said}</p>}
    </section>
  );
}
