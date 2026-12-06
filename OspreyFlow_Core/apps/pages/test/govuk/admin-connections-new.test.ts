/**
 * Admin › Connections: naming a new connection, by kind, on the GOV.UK tree (slice AD3k2; ADR-140 Amendments 4, 13 and 15; scenario CX,
 * rows CX10 to CX21). Two plain steps: the kind, then that kind's own form, every field drawn since a page with no script cannot show and
 * hide them. **A connection names its secret, never its value**: no field takes a value, a secret's-name field holding anything but a
 * name is refused on the page and drawn again empty, and a field the Conduit refuses is drawn again empty too, so what was typed there is
 * never answered back (the owner's key rules, which no finding is accepted narrower than). The fixture Conduit
 * (`adminConnectionsConduit.ts`) refuses as `_connection_body`, the host check and the secret's owner check do, in their order (rule 15).
 *
 * The one "secret" in this file is plainly fake (`FAKE`): a made-up string standing for a password pasted by mistake.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the form drawn before the datasets' read has decided                                       -> CX10 (access control, the form's read)
 *  - a kind offered that React does not offer, or the step needing a script                      -> CX11
 *  - a field of another kind drawn on a kind's form                                              -> CX12
 *  - the body anything but React's `connectionBody`, or the banner left out                      -> CX13
 *  - a value in a secret's-name field echoed, sent, logged or kept in the session                -> CX14
 *  - a host refusal drawn as its code                                                            -> CX15
 *  - a field's refusal not on its field, its value echoed, or a Conduit's unredacted words shown -> CX16
 *  - `secret_in_use` drawn as its code                                                           -> CX17
 *  - a post with no dataset sent                                                                 -> CX18
 *  - a kind the section has not drawn as any form                                                -> CX19
 *  - a write by a person without the right drawn as anything but the 404 page, or outside the
 *    anti-forgery check                                                                          -> CX20 (access control, the write)
 *  - a control needing a script                                                                  -> CX21
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import type * as Real from "@ospreyflow/glass-shared";
import { connectionBody } from "@ospreyflow/glass-shared";
import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { KIND_FIELDS, NEW_CONNECTION_WORDS as N } from "../../server/views/adminConnectionsWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { bannerWords, buttonsIn, choicesOf, errorSummaryOf, fieldError, fieldLabelsIn, fieldOf, formsIn, legendOf } from "../batch5/support/read.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { ADMINISTER_SYSTEM, connectionsConduit } from "./adminConnectionsConduit.js";
import type { ConnectionWorld, ConnectionsConduit, ConnectionsConduitOptions } from "./adminConnectionsConduit.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds the new declarations to the package's own types.
type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.connectionBody, typeof Stub.connectionBody>,
  Conforms<typeof Real.notYet, typeof Stub.notYet>,
  Conforms<typeof Real.EMPTY_CONNECTION_FIELDS, typeof Stub.EMPTY_CONNECTION_FIELDS>,
  Conforms<typeof Stub.EMPTY_CONNECTION_FIELDS, typeof Real.EMPTY_CONNECTION_FIELDS>,
  Conforms<typeof Real.SECRET_NAME, typeof Stub.SECRET_NAME>,
] = [true, true, true, true, true];

const LIST = "/admin?section=connections";
const NEW = `${LIST}&new=1`;
const SQL = `${NEW}&kind=sql`;
const NOWHERE = "/nothing-is-served-here";
/** Plainly fake: stands for a password pasted into the wrong field by mistake. */
const FAKE = "fake pass 0000 not-a-real-secret";

const conduits: ConnectionsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const WORLD: ConnectionWorld[] = [
  { id: "conn-files", kind: "files", name: "Files", created_by: "system" },
  { id: "conn-old", kind: "sql", name: "Old orders database", datasets: ["ds-orders"], settings: { kind: "sql", host: "old.example.org", port: 5432, database: "orders", user: "reader", secret: "ORDERS_PASSWORD", tls: "verify-full", schemas: ["public"] } },
];
const DATASETS = [
  { id: "ds-suppliers", name: "Suppliers", owning_unit: "North unit" },
  { id: "ds-orders", name: "Orders", owning_unit: "North unit" },
  { id: "ds-joined", name: "Joined orders", owning_unit: "North unit", kind: "composite" as const },
];

interface World {
  app: Express;
  conduit: ConnectionsConduit;
  cookie: string;
  csrf: string;
  logs: string[];
  store: MemorySessionStore;
}

async function world(options: Partial<Omit<ConnectionsConduitOptions, "readers" | "connections">> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await connectionsConduit({ readers: [{ token, rights: rights ?? [ADMINISTER_SYSTEM] }], connections: WORLD, datasets: DATASETS, ...rest });
  conduits.push(conduit);
  const logs: string[] = [];
  const store = new MemorySessionStore({ clock: testClock() });
  const app = createApp({
    store,
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 16384, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: (message) => logs.push(message),
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text), logs, store };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const post = (w: World, fields: Record<string, string | string[]>) => request(w.app).post(LIST).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, ...fields });
const asked = (c: ConnectionsConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const writes = (c: ConnectionsConduit): string[] => c.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.url} ${call.body ?? ""}`.trim());
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
async function isNotFound(w: World, res: { status: number; text: string }): Promise<boolean> {
  const nowhere = await getAs(w, NOWHERE);
  return res.status === 404 && steady(res.text) === steady(nowhere.text);
}
/** The labels of a form's fields and fieldsets, in order. */
// 0.7.5 batch 5: the fields are read as facts from the pack's markup (`test/batch5/support/read.ts`).
const labelsOf = (html: string): string[] => fieldLabelsIn(html, /^f-[A-Za-z]+$/);
const valueOf = (html: string, key: string): string | undefined => {
  const field = fieldOf(html, `f-${key}`);
  return field !== null && field.name === key && field.type === "text" ? field.value : undefined;
};

/** A SQL connection React would send, its secret only by name. */
const SQL_FIELDS: Record<string, string | string[]> = {
  action: "create", kind: "sql", name: "Supplier database", datasets: ["ds-suppliers"],
  host: "db.example.org", port: "5432", database: "suppliers", user: "reader", secret: "SUPPLIERS_PASSWORD", tls: "verify-full", schemas: "public, orders_view", ca: "",
};

describe("Admin › Connections: naming a connection (the govuk tree)", () => {
  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right names the right, where it was the 404 page.
  it("CX10: access control, the form's read: a person the Conduit refuses the datasets is told the right at either step, and nothing more is asked", async () => {
    const w = await world({ rights: ["manage_people"] });
    for (const path of [NEW, SQL]) expect(rightRefusalProblems(await getAs(w, path), "administer_system"), path).toEqual([]);
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/datasets", "GET /v1/admin/datasets"]);
    const holder = await world();
    await getAs(holder, SQL);
    expect(asked(holder.conduit)).toEqual(["GET /v1/admin/datasets", "GET /v1/me/rights", ...FRAME_READS]);
  });

  it("CX11: the first step is the kind as radios in React's words, a plain GET form to the second; the list links to it", async () => {
    const w = await world();
    expect(mainOf((await getAs(w, LIST)).text)).toContain(`<a href="/admin?section=connections&amp;new=1">${N.link}</a>`);
    const res = await getAs(w, NEW);
    expect(res.status).toBe(200);
    // The Admin frame's heading: the page's own name, no "Admin: " (the 6 December prototype).
    expect(textOf(/<h1>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe(N.title.replace(/^Admin: /, ""));
    const main = mainOf(res.text);
    expect(choicesOf(main, "kind").map((c) => `${c.value}: ${c.label}`)).toEqual([
      "files: Files", "sql: SQL database", "api: HTTP API", "json: JSON files", "s3: Amazon S3 bucket", "athena: Amazon Athena",
    ]);
    expect(formsIn(main)).toEqual([{ method: "get", action: "/admin", fields: ["section", "new", "kind", "kind", "kind", "kind", "kind", "kind"], inputs: ["kind", "kind", "kind", "kind", "kind", "kind"] }]);
    expect(main).toContain('<input type="hidden" name="section" value="connections">\n<input type="hidden" name="new" value="1">');
  });

  it("CX12: each kind's form is its own fields alone, in React's words; Files and JSON files take none; the datasets are every one but a composite", async () => {
    const w = await world();
    const common = [N.name];
    const expected: Record<string, string[]> = {
      files: common,
      sql: [...common, N.datasets, "Host", "Port", "Database", "Read-only login", "Secret's name (the login's password)", "TLS", "Schemas a source may read (comma-separated)", "Your own certificate authority (optional, PEM)"],
      api: [...common, N.datasets, "Base URL", "Sign-in", "Secret's name (the token)", "Paging", "Page parameter", "Where the next page's link is (a dotted path)", "Your own certificate authority (optional, PEM)"],
      json: [...common, N.datasets],
      s3: [...common, N.datasets, "Region", "Bucket", "Folder sources may read under (empty for the whole bucket)"],
      athena: [...common, N.datasets, "Region", "Workgroup", "Catalog", "Databases a source may read (comma-separated)", "Where Athena writes results, if the workgroup names nowhere (optional, s3://…)"],
    };
    for (const [kind, labels] of Object.entries(expected)) {
      const res = await getAs(w, `${NEW}&kind=${kind}`);
      expect(res.status, kind).toBe(200);
      expect(labelsOf(res.text), kind).toEqual(labels);
      expect(labels.slice(1).filter((l) => l !== N.datasets), kind).toEqual(KIND_FIELDS[kind as keyof typeof KIND_FIELDS].map((f) => f.label));
    }
    const sql = mainOf((await getAs(w, SQL)).text);
    expect(choicesOf(sql, "datasets").map((c) => c.label)).toEqual(["Suppliers", "Orders"]);
  });

  it("CX13: a valid SQL connection is one POST with exactly React's body, then a 303 to the list and \"Named {name}.\" once, its row listed", async () => {
    const w = await world();
    const res = await post(w, SQL_FIELDS);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(LIST);
    const fields = { ...Real_EMPTY(), host: "db.example.org", port: "5432", database: "suppliers", user: "reader", secret: "SUPPLIERS_PASSWORD", tls: "verify-full" as const, schemas: "public, orders_view", ca: "" };
    expect(writes(w.conduit)).toEqual([`POST /v1/admin/connections ${JSON.stringify(connectionBody("sql", "Supplier database", ["ds-suppliers"], fields))}`]);
    const after = await getAs(w, LIST);
    expect(bannerWords(after.text)).toEqual(["Named Supplier database."]);
    expect(textOf(mainOf(after.text))).toContain("db.example.org:5432/suppliers");
    expect(textOf(mainOf((await getAs(w, LIST)).text))).not.toContain("Named Supplier database.");
  });

  it("CX14: a value in a secret's-name field is refused on the page, drawn again empty, and is in no answer, session, log line or call", async () => {
    const w = await world();
    const res = await post(w, { ...SQL_FIELDS, secret: FAKE });
    expect(res.status).toBe(422);
    expect(textOf(mainOf(res.text))).toContain(N.secretValue);
    expect(valueOf(res.text, "secret")).toBe("");
    expect(valueOf(res.text, "host")).toBe("db.example.org");
    expect(res.text).not.toContain(FAKE);
    expect(res.text).not.toContain(FAKE.replace(/ /g, "+"));
    expect(writes(w.conduit)).toEqual([]);
    expect(w.logs.join("\n")).not.toContain(FAKE);
    const held = await Promise.all(w.store.keys().map((k) => w.store.get(k)));
    expect(held.length).toBeGreaterThan(0);
    for (const value of held) expect(value ?? "").not.toContain(FAKE);
    // An API's bearer field too; and with no bearer the field is never sent, and still never drawn again.
    for (const auth of ["bearer", "none"]) {
      const api = await post(w, { action: "create", kind: "api", name: "Deliveries API", datasets: ["ds-orders"], baseUrl: "https://api.example.org", auth, secret: FAKE, pagination: "none", pageParam: "page", nextAt: "", ca: "" });
      expect(api.text, auth).not.toContain(FAKE);
    }
    expect(writes(w.conduit).every((c) => !c.includes(FAKE))).toBe(true);
  });

  it("CX15: a host inside the deployment is the Conduit's words in the error summary, the answers kept, never its code", async () => {
    const w = await world({ inside_hosts: ["db.internal.example.org"] });
    const res = await post(w, { ...SQL_FIELDS, host: "db.internal.example.org" });
    expect(res.status).toBe(422);
    expect(textOf(mainOf(res.text))).toContain("db.internal.example.org is inside this deployment's own network");
    expect(res.text).not.toContain("read_refused");
    expect(valueOf(res.text, "database")).toBe("suppliers");
    expect(valueOf(res.text, "secret")).toBe("SUPPLIERS_PASSWORD");
  });

  it("CX16: a field the Conduit refuses is said on that field and drawn again empty; a Conduit's words that carry a typed value are said without it", async () => {
    const w = await world();
    const res = await post(w, { ...SQL_FIELDS, port: "70000" });
    expect(res.status).toBe(422);
    expect(fieldError(res.text, "f-port")).toBe("Input should be less than or equal to 65535.");
    expect(errorSummaryOf(res.text)?.items).toContainEqual({ words: "Port: Input should be less than or equal to 65535.", href: "#f-port" });
    expect(valueOf(res.text, "port")).toBe("");
    expect(res.text).not.toContain("connection_refused");
    // A Conduit that answered a typed value back (not the real route, which redacts): the page says its words without it.
    const loose = await world({ unredacted: true });
    const pasted = await post(loose, { ...SQL_FIELDS, host: FAKE });
    expect(pasted.status).toBe(422);
    expect(pasted.text).not.toContain(FAKE);
    expect(valueOf(pasted.text, "host")).toBe("");
    expect(textOf(mainOf(pasted.text))).toContain("Host: … is not a host or name this field takes.");
  });

  it("CX17: a secret another connection holds is the Conduit's words, never its code", async () => {
    const w = await world();
    const res = await post(w, { ...SQL_FIELDS, secret: "ORDERS_PASSWORD" });
    expect(res.status).toBe(422);
    expect(textOf(mainOf(res.text))).toContain("That secret is already used by another connection: a secret belongs to one connection, so give this one its own.");
    expect(res.text).not.toContain("secret_in_use");
  });

  it("CX18: no dataset ticked, or no name, is refused on the page in React's words, and nothing is sent", async () => {
    const w = await world();
    const { datasets: _unused, ...none } = SQL_FIELDS;
    void _unused;
    for (const [fields, words] of [[none, "Choose the datasets whose sources may read through it."], [{ ...SQL_FIELDS, name: " " }, "Give the connection a name."]] as const) {
      const res = await post(w, fields);
      expect(res.status, words).toBe(422);
      expect(textOf(mainOf(res.text)), words).toContain(words);
    }
    expect(writes(w.conduit)).toEqual([]);
  });

  it("CX19: a kind the section has not, or any other address of the form, is the 404 page, and nothing is asked; a post of one too", async () => {
    const w = await world();
    for (const path of [`${NEW}&kind=ftp`, `${NEW}&kind=`, `${LIST}&new=2`, `${LIST}&kind=sql`, `${SQL}&kind=api`]) expect(await isNotFound(w, await getAs(w, path)), path).toBe(true);
    expect(asked(w.conduit)).toEqual([]);
    expect(await isNotFound(w, await post(w, { ...SQL_FIELDS, kind: "ftp" }))).toBe(true);
    expect(writes(w.conduit)).toEqual([]);
  });

  it("CX20: access control, the write: by a person without the right the right is named and nothing is sent; with no anti-forgery token it is refused and nothing is sent", async () => {
    const w = await world({ rights: ["manage_people"] });
    expect(rightRefusalProblems(await post(w, SQL_FIELDS), "administer_system")).toEqual([]);
    expect(writes(w.conduit)).toEqual([]);
    const holder = await world();
    const bare = await request(holder.app).post(LIST).set("Cookie", holder.cookie).type("form").send(SQL_FIELDS);
    expect(bare.status).toBe(403);
    expect(asked(holder.conduit)).toEqual([]);
  });

  it("CX21: both steps have no script; every field is labelled, each choice a radio in a fieldset with its legend; the secret's field says to type its name only", async () => {
    const w = await world();
    for (const path of [NEW, SQL, `${NEW}&kind=api`]) expect(mainOf((await getAs(w, path)).text), path).not.toMatch(/<script|\son[a-z]+=|\sstyle=/i);
    const sql = mainOf((await getAs(w, SQL)).text);
    expect(fieldOf(sql, "f-secret")).toMatchObject({ name: "secret", value: "", type: "text" });
    expect(sql).toMatch(/<input[^>]*id="f-secret"[^>]*aria-describedby="f-secret-hint"/);
    expect(textOf(sql)).toContain("Type the name only, never the password or token itself");
    expect(legendOf(sql, "tls")).toBe("TLS");
    expect(buttonsIn(sql)).toEqual([{ words: "Name the connection", kind: "main" }]);
    expect(sql).not.toMatch(/type="password"/);
  });
});

/** React's empty fields, as the package holds them. */
function Real_EMPTY(): Real.ConnectionFields {
  return { host: "", port: "5432", database: "", user: "", secret: "", tls: "verify-full", schemas: "public", ca: "", baseUrl: "https://", auth: "none", pagination: "none", pageParam: "page", nextAt: "", region: "eu-west-2", bucket: "", prefix: "", workgroup: "primary", catalog: "AwsDataCatalog", databases: "", resultsLocation: "" };
}
