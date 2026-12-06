/**
 * Admin › Connections on the GOV.UK tree (slice AD3k1; ADR-140 Amendments 4, 13 and 15; scenario CX, rows CX1 to CX9): every connection
 * as a table, each but Files tested by *Test connection: {name}*, the result said on its row. A secret is only ever its name. The fixture
 * Conduit (`adminConnectionsConduit.ts`) refuses as the real routes do, in their order (rule 15).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a connection dropped or sorted, its id or who named it shown                               -> CX1
 *  - the list drawn, or the datasets asked, for a person the Conduit refuses the list            -> CX2 (access control, the list)
 *  - the datasets' refusal making the whole page the 404 page, or a dataset shown by id          -> CX3 (access control, the datasets)
 *  - any settings value drawn beyond where it reads and its secret's name                       -> CX4
 *  - a test sent with a body, or its result lost                                                 -> CX5
 *  - a failed check drawn as the failure page                                                    -> CX6
 *  - a test by a person without the right drawn as anything but the 404 page                     -> CX7 (access control, the test)
 *  - a post outside the anti-forgery check                                                       -> CX8
 *  - a control needing a script                                                                  -> CX9
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import type * as Real from "@ospreyflow/glass-shared";
import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { ADMIN_CONNECTIONS_WORDS as W } from "../../server/views/adminConnectionsWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { buttonsIn, formsIn, headsIn, rowsIn } from "../batch5/support/read.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { announced } from "../kit/pageRules.js";
import { ADMINISTER_SYSTEM, NAMED_BY, connectionsConduit } from "./adminConnectionsConduit.js";
import type { ConnectionWorld, ConnectionsConduit, ConnectionsConduitOptions } from "./adminConnectionsConduit.js";

// The compiled service is checked against `server/types/glassShared.d.ts`. The kinds are held to the package's own type both ways; the two
// functions take the generated `Connection`, which the declarations cannot import, so their answers' types are held here and their words
// by CX1 and CX4 against React's.
type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.CONNECTION_KINDS, typeof Stub.CONNECTION_KINDS>,
  Conforms<typeof Stub.CONNECTION_KINDS, typeof Real.CONNECTION_KINDS>,
  Conforms<ReturnType<typeof Real.connectionWhere>, ReturnType<typeof Stub.connectionWhere>>,
  Conforms<ReturnType<typeof Real.connectionSecretOf>, ReturnType<typeof Stub.connectionSecretOf>>,
] = [true, true, true, true];

const CONNECTIONS = "/admin?section=connections";
const NOWHERE = "/nothing-is-served-here";

const conduits: ConnectionsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

/** Synthetic: every secret here is only a made-up name. */
const WORLD: ConnectionWorld[] = [
  { id: "conn-files", kind: "files", name: "Files", created_by: "system" },
  {
    id: "conn-sql", kind: "sql", name: "Supplier database", datasets: ["ds-suppliers", "ds-gone"],
    settings: { kind: "sql", host: "db.example.org", port: 5432, database: "suppliers", user: "reader", secret: "READER_PASSWORD", tls: "verify-full", ca_certificate: "-----BEGIN CERTIFICATE-----SYNTHETIC", schemas: ["public", "orders_view"] },
    test: { ok: true, words: "Signed in over TLS; the login is read-only." },
  },
  {
    id: "conn-api", kind: "api", name: "Deliveries API", datasets: ["ds-deliveries"],
    settings: { kind: "api", base_url: "https://api.example.org/v2", auth: "bearer", secret: "DELIVERIES_TOKEN", pagination: "page", page_param: "page" },
    test: { ok: false, words: "The host api.example.org is not on the egress allow-list: ask your operator to add it." },
  },
  { id: "conn-s3", kind: "s3", name: "Orders bucket", datasets: ["ds-suppliers"], settings: { kind: "s3", region: "eu-west-2", bucket: "orders-exports", prefix: "daily/" } },
];
const DATASETS = [
  { id: "ds-suppliers", name: "Suppliers", owning_unit: "North unit" },
  { id: "ds-deliveries", name: "Deliveries", owning_unit: "South unit" },
];

interface World {
  app: Express;
  conduit: ConnectionsConduit;
  cookie: string;
  csrf: string;
}

async function world(options: Partial<Omit<ConnectionsConduitOptions, "readers" | "connections">> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await connectionsConduit({ readers: [{ token, rights: rights ?? [ADMINISTER_SYSTEM] }], connections: WORLD, datasets: DATASETS, ...rest });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const post = (w: World, fields: Record<string, string>) => request(w.app).post(CONNECTIONS).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, ...fields });
const asked = (c: ConnectionsConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const writes = (c: ConnectionsConduit): string[] => c.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.url} ${call.body ?? ""}`.trim());
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
async function isNotFound(w: World, res: { status: number; text: string }): Promise<boolean> {
  const nowhere = await getAs(w, NOWHERE);
  return res.status === 404 && steady(res.text) === steady(nowhere.text);
}
// 0.7.5 batch 5: the table is read as facts from the pack's markup (`test/batch5/support/read.ts`).
const rowsOf = (html: string): string[][] => rowsIn(html);
const headsOf = (html: string): string[] => headsIn(html);
// The sections offered: the Admin index's cards (the 6 December prototype), since a section page lists none.
const navLabels = (html: string): string[] => [...html.matchAll(/<h3 class="app-card__title"><a href="[^"]*"[^>]*>([^<]+)<\/a><\/h3>/g)].map((m) => m[1] as string);
const test = (w: World, connection: string) => post(w, { action: "test", connection });

describe("Admin › Connections (the govuk tree)", () => {
  it("CX1: the table: every connection in the order sent, its kind in words, where it reads, its secret's name and its datasets by name; no id, and who named it never drawn", async () => {
    const w = await world();
    const res = await getAs(w, CONNECTIONS);
    expect(res.status).toBe(200);
    // The Admin frame's heading: the page's own name, no "Admin: " (the 6 December prototype).
    expect(textOf(/<h1>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe("Connections");
    expect(headsOf(res.text)).toEqual(["Name", "Kind", "Reads", "Secret's name", "Datasets", "Test"]);
    expect(rowsOf(res.text)).toEqual([
      ["Files", "Files", "the ingest root", "—", "—", ""],
      ["Supplier database", "SQL database", "db.example.org:5432/suppliers", "READER_PASSWORD", `Suppliers, ${W.unlistedDataset}`, "Test connection: Supplier database"],
      ["Deliveries API", "HTTP API", "https://api.example.org/v2", "DELIVERIES_TOKEN", "Deliveries", "Test connection: Deliveries API"],
      ["Orders bucket", "Amazon S3 bucket", "s3://orders-exports/daily/ (eu-west-2)", "none: the deployment's own cloud role", "Suppliers", "Test connection: Orders bucket"],
    ]);
    for (const hidden of ["conn-files", "conn-sql", "conn-api", "conn-s3", "ds-gone", NAMED_BY]) expect(textOf(mainOf(res.text)), hidden).not.toContain(hidden);
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/connections", "GET /v1/admin/datasets", "GET /v1/me/rights", ...FRAME_READS]);
    expect(navLabels((await getAs(w, "/admin")).text)).toContain("Connections");
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right names the right, where it was the 404 page.
  it("CX2: access control, the list: a person without the right is told the right, the datasets are never asked, and Connections is never offered", async () => {
    const w = await world({ rights: ["manage_people"] });
    expect(rightRefusalProblems(await getAs(w, CONNECTIONS), ADMINISTER_SYSTEM)).toEqual([]);
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/connections"]);
    expect(navLabels((await getAs(w, "/admin")).text)).not.toContain("Connections");
  });

  it("CX3: access control, the datasets: refused after the list was served, the table is drawn with \"The datasets could not be read\" in its column, and nothing else lost", async () => {
    for (const status of [403, 500]) {
      const w = await world({ datasets_status: status });
      const res = await getAs(w, CONNECTIONS);
      expect(res.status, String(status)).toBe(200);
      const rows = rowsOf(res.text);
      expect(rows.map((r) => r[0])).toEqual(["Files", "Supplier database", "Deliveries API", "Orders bucket"]);
      expect(rows.slice(1).map((r) => r[4])).toEqual([W.datasetsUnread, W.datasetsUnread, W.datasetsUnread]);
      expect(textOf(mainOf(res.text))).not.toContain("ds-suppliers");
    }
  });

  it("CX4: a secret is drawn only by its name, and of the settings only where the connection reads: no login, certificate, schema or paging value", async () => {
    const w = await world();
    const main = textOf(mainOf((await getAs(w, CONNECTIONS)).text));
    expect(main).toContain("READER_PASSWORD");
    for (const hidden of ["reader", "BEGIN CERTIFICATE", "SYNTHETIC", "orders_view", "verify-full", "bearer", "page_param"]) expect(main, hidden).not.toContain(hidden);
  });

  it("CX5: Test connection is one POST …/test with no body, answered by the table again (a 200) with \"Connected\" and the words on that row", async () => {
    const w = await world();
    const res = await test(w, "conn-sql");
    expect(res.status).toBe(200);
    expect(writes(w.conduit)).toEqual(["POST /v1/admin/connections/conn-sql/test"]);
    const rows = rowsOf(res.text);
    expect(rows[1]?.[5]).toBe("Test connection: Supplier database Connected Signed in over TLS; the login is read-only.");
    expect(rows[2]?.[5]).toBe("Test connection: Deliveries API");
    expect(rowsOf(res.text).find((r) => r[0] === "Supplier database")?.[5]).toContain("Connected Signed in over TLS; the login is read-only.");
    expect(announced(res.text)).toContain("Connected Signed in over TLS; the login is read-only.");
  });

  it("CX6: a check that fails is a 200 with \"Not connected\" and the Conduit's words, never the failure page; a test that cannot run says so on its row", async () => {
    const w = await world();
    const res = await test(w, "conn-api");
    expect(res.status).toBe(200);
    expect(rowsOf(res.text)[2]?.[5]).toBe("Test connection: Deliveries API Not connected The host api.example.org is not on the egress allow-list: ask your operator to add it.");
    const failing = await world({ test_fails: true });
    const broken = await test(failing, "conn-sql");
    expect(broken.status).toBe(200);
    expect(rowsOf(broken.text)[1]?.[5]).toBe(`Test connection: Supplier database Not connected ${W.notTested}`);
  });

  it("CX7: access control, the test: by a person without the right the right is named and no test is sent; a connection the list does not hold, Files, or an action the section has not is the 404 page", async () => {
    const w = await world({ rights: ["manage_people"] });
    expect(rightRefusalProblems(await test(w, "conn-sql"), ADMINISTER_SYSTEM)).toEqual([]);
    expect(writes(w.conduit)).toEqual([]);
    const holder = await world();
    for (const res of [await test(holder, "conn-nowhere"), await test(holder, "conn-files"), await post(holder, { action: "rename", connection: "conn-sql" })]) {
      expect(await isNotFound(holder, res)).toBe(true);
    }
    expect(writes(holder.conduit)).toEqual([]);
    for (const path of [`${CONNECTIONS}&connection=conn-sql`, `${CONNECTIONS}&x=1`]) expect(await isNotFound(holder, await getAs(holder, path)), path).toBe(true);
    // The right withdrawn between the list and the test: the Conduit's 403 at the test names the right, never a result.
    const withdrawn = await world({ test_refused: true });
    expect(rightRefusalProblems(await test(withdrawn, "conn-sql"), ADMINISTER_SYSTEM)).toEqual([]);
  });

  it("CX8: a test with no anti-forgery token is refused and sends nothing", async () => {
    const w = await world();
    const res = await request(w.app).post(CONNECTIONS).set("Cookie", w.cookie).type("form").send({ action: "test", connection: "conn-sql" });
    expect(res.status).toBe(403);
    expect(asked(w.conduit)).toEqual([]);
  });

  it("CX9: the table has no script; each Test connection is a native form with one button, named for its connection", async () => {
    const w = await world();
    const main = mainOf((await getAs(w, CONNECTIONS)).text);
    expect(main).not.toMatch(/<script|\son[a-z]+=|\sstyle=/i);
    // 0.7.5 batch 5: a row's own action is a grey GOV.UK button in its own native form.
    expect(main).toContain('<input type="hidden" name="action" value="test">\n<input type="hidden" name="connection" value="conn-sql">');
    const tests = buttonsIn(main).filter((b) => b.words.startsWith("Test connection: "));
    expect(tests).toHaveLength(3);
    expect(tests).toContainEqual({ words: "Test connection: Supplier database", kind: "secondary" });
    expect(formsIn(main).filter((f) => f.fields.includes("connection"))).toHaveLength(3);
  });
});
