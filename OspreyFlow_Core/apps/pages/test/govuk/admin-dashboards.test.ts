/**
 * Admin › Dashboard identities on the GOV.UK tree (slice AD3g; ADR-111 decision 7 and Amendment 2; ADR-148 Amendment 10; scenario DI,
 * rows DI1 to DI11): the report sync's identities as a table, one registered and its secret shown once, one removed after a
 * confirmation; and the `admin` row closed. The fixture Conduit (`adminDashboardsConduit.ts`) refuses as the real routes do, in their
 * order (rule 15). Its one secret is plainly fake (`FAKE_DASHBOARD_SECRET`).
 *
 * **The owner's key rules bind this file, never accepted narrower**: a secret is sent once and shown back only on the registration's own
 * 200 page (A-O-A9 (a)); never in the session, the address, a log line or a hidden field; removed, never revealed; only a holder of the
 * right.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an identity dropped, or its freshness not in React's words                                -> DI1
 *  - the list drawn, or the sign-in kind asked, for a person the Conduit refuses the list        -> DI2 (access control, the list)
 *  - the register form drawn from the scheme alone, for a person the Conduit refuses              -> DI3 (access control, the form)
 *  - the secret held for a 303, kept in the session or a log line, in a hidden field, or shown again -> DI4
 *  - the Entra application id field on Keycloak, or a secret on Entra                           -> DI5
 *  - a refusal drawn as its code, or the mart's "registration undone" lost                       -> DI6
 *  - the delete sent on the first press, or its words lost                                       -> DI7
 *  - a register or remove by a person without the right drawn as anything but the 404 page       -> DI8 (access control, the writes)
 *  - a post outside the anti-forgery check                                                       -> DI9
 *  - the `admin` row left open, or a section of the React place with no page here                -> DI10
 *  - a control needing a script                                                                  -> DI11
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import type * as Real from "@ospreyflow/glass-shared";
import { entraRegistered } from "@ospreyflow/glass-shared";
import { SECTIONS } from "../../server/admin/sections.js";
import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { ADMIN_DASHBOARDS_WORDS as W } from "../../server/views/adminDashboardsWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { bannerWords, buttonsIn, choicesOf, errorSummaryOf, fieldOf, legendOf, rowsIn } from "../batch5/support/read.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { FAKE_DASHBOARD_SECRET, MANAGE_DASHBOARDS, dashboardsConduit } from "./adminDashboardsConduit.js";
import type { DashboardWorld, DashboardsConduit, DashboardsConduitOptions } from "./adminDashboardsConduit.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds the new declarations to the package's own types.
// `feedFreshness` takes the generated `DashboardIdentity`, which the declarations cannot import: its answer's type is held here and its
// words by DI1 against React's.
type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.entraRegistered, typeof Stub.entraRegistered>,
  Conforms<typeof Real.ENTRA_DASHBOARD_ROLE, typeof Stub.ENTRA_DASHBOARD_ROLE>,
  Conforms<ReturnType<typeof Real.feedFreshness>, ReturnType<typeof Stub.feedFreshness>>,
] = [true, true, true];

const LIST = "/admin?section=dashboards";
const NEW = `${LIST}&new=1`;
const NOWHERE = "/nothing-is-served-here";
const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const conduits: DashboardsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const WORLD: DashboardWorld[] = [
  { client_id: "osprey-dashboard-orders", account_id: "svc-orders-0001", name: "orders", clearance: "OFFICIAL", org_unit: "North unit", last_pulled: "2026-11-28T09:15:00Z", cases_pulled: 2 },
  { client_id: "osprey-dashboard-deliveries", account_id: "svc-deliveries-0002", name: "deliveries", clearance: "OFFICIAL-SENSITIVE", org_unit: "South unit", last_pulled: "2026-11-20T08:00:00Z", last_failure: "the feed was refused (403)", failed_at: "2026-11-27T07:30:00Z" },
];

interface World {
  app: Express;
  conduit: DashboardsConduit;
  cookie: string;
  csrf: string;
  logs: string[];
  store: MemorySessionStore;
}

async function world(options: Partial<Omit<DashboardsConduitOptions, "readers" | "dashboards">> & { rights?: string[]; clearance?: string } = {}): Promise<World> {
  const token = bearer();
  const { rights, clearance, ...rest } = options;
  const conduit = await dashboardsConduit({ readers: [{ token, rights: rights ?? [MANAGE_DASHBOARDS], clearance: clearance ?? "SECRET", unit: "North unit" }], dashboards: WORLD, ...rest });
  conduits.push(conduit);
  const logs: string[] = [];
  const store = new MemorySessionStore({ clock: testClock() });
  const app = createApp({
    store,
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: (message) => logs.push(message),
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text), logs, store };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const post = (w: World, fields: Record<string, string>) => request(w.app).post(LIST).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, ...fields });
const asked = (c: DashboardsConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const writes = (c: DashboardsConduit): string[] => c.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.url} ${call.body ?? ""}`.trim());
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
async function isNotFound(w: World, res: { status: number; text: string }): Promise<boolean> {
  const nowhere = await getAs(w, NOWHERE);
  return res.status === 404 && steady(res.text) === steady(nowhere.text);
}
// 0.7.5 batch 5: the table, the banner, the fields and the buttons are read as facts from the pack's markup (`test/batch5/support/read.ts`).
const rowsOf = (html: string): string[][] => rowsIn(html);
// The sections offered: the Admin index's cards (the 6 December prototype), since a section page lists none.
const navLabels = (html: string): string[] => [...html.matchAll(/<h3 class="app-card__title"><a href="[^"]*"[^>]*>([^<]+)<\/a><\/h3>/g)].map((m) => m[1] as string);
const register = (w: World, fields: Record<string, string> = {}) => post(w, { action: "register", name: "Supplier figures", clearance: "OFFICIAL", unit: "North unit", ...fields });
const REMOVE_ORDERS = `${LIST}&remove=osprey-dashboard-orders`;

describe("Admin › Dashboard identities (the govuk tree)", () => {
  it("DI1: the table: every identity in the order sent, its account, what it reads at, the cases it reads (another unit's not said), its figures' freshness, Choose cases and a Remove link", async () => {
    const w = await world();
    const res = await getAs(w, LIST);
    expect(res.status).toBe(200);
    // The Admin frame's heading: the page's own name, no "Admin: " (the 6 December prototype).
    expect(textOf(/<h1>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe("Dashboards");
    expect(rowsOf(res.text)).toEqual([
      ["osprey-dashboard-orders", "svc-orders-0001", "OFFICIAL · North unit", "None yet", "Pulled 2026-11-28 09:15 UTC · 2 cases", "Choose cases for osprey-dashboard-orders Remove osprey-dashboard-orders"],
      ["osprey-dashboard-deliveries", "svc-deliveries-0002", "OFFICIAL-SENSITIVE · South unit", "Another unit's", "Failing since 2026-11-27 07:30 UTC: the feed was refused (403); last good pull 2026-11-20 08:00 UTC", ""],
    ]);
    expect(mainOf(res.text)).toContain("<code>svc-orders-0001</code>");
    expect(mainOf(res.text)).toContain(`<a href="/admin?section=dashboards&amp;remove=osprey-dashboard-orders">Remove osprey-dashboard-orders</a>`);
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/dashboards", "GET /v1/me/rights", ...FRAME_READS]);
    expect(navLabels((await getAs(w, "/admin")).text)).toContain("Dashboards");
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right names the right, where it was the 404 page.
  it("DI2: access control, the list: a person without the right is told the right, the sign-in kind is never asked, and Dashboard identities is never offered", async () => {
    const w = await world({ rights: ["administer_system"] });
    expect(rightRefusalProblems(await getAs(w, LIST), MANAGE_DASHBOARDS)).toEqual([]);
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/dashboards"]);
    expect(navLabels((await getAs(w, "/admin")).text)).not.toContain("Dashboards");
  });

  it("DI3: access control, the register form's reads: the sign-in kind decides first; for a person the Conduit refuses it, the right is named and the scheme is never asked", async () => {
    const w = await world({ rights: ["administer_system"] });
    expect(rightRefusalProblems(await getAs(w, NEW), MANAGE_DASHBOARDS)).toEqual([]);
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/dashboards/sign-in"]);
    const holder = await world();
    const res = await getAs(holder, NEW);
    expect(res.status).toBe(200);
    expect(asked(holder.conduit)).toEqual(["GET /v1/admin/dashboards/sign-in", "GET /v1/handling-scheme", "GET /v1/me/rights", ...FRAME_READS]);
    expect(choicesOf(res.text, "clearance").map((c) => c.value)).toEqual(["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"]);
  });

  it("DI4: register on Keycloak (A-O-A9 (a)): one POST with exactly {name, clearance, org_unit}; the answer is its own 200 with the secret once; it is in no session, address, log line, hidden field or later page", async () => {
    const w = await world();
    const res = await register(w);
    expect(writes(w.conduit)).toEqual([`POST /v1/admin/dashboards ${JSON.stringify({ name: "Supplier figures", clearance: "OFFICIAL", org_unit: "North unit" })}`]);
    expect(res.status).toBe(200);
    expect(res.headers["location"]).toBeUndefined();
    expect(res.headers["cache-control"]).toMatch(/no-store/);
    const main = mainOf(res.text);
    expect(textOf(main)).toContain(W.secretShown("osprey-dashboard-supplier-figures"));
    expect(main).toContain(`<code>${FAKE_DASHBOARD_SECRET}</code>`);
    expect(res.text.split(FAKE_DASHBOARD_SECRET).length - 1).toBe(1);
    expect(res.text).not.toMatch(new RegExp(`<input[^>]*value="${FAKE_DASHBOARD_SECRET}"`));
    expect(textOf(main)).toContain(W.secretKept);
    expect(w.logs.join("\n")).not.toContain(FAKE_DASHBOARD_SECRET);
    const held = await Promise.all(w.store.keys().map((k) => w.store.get(k)));
    expect(held.length).toBeGreaterThan(0);
    for (const value of held) expect(value ?? "").not.toContain(FAKE_DASHBOARD_SECRET);
    for (const path of [LIST, NEW, `${LIST}&remove=osprey-dashboard-supplier-figures`]) expect((await getAs(w, path)).text, path).not.toContain(FAKE_DASHBOARD_SECRET);
    expect(rowsOf((await getAs(w, LIST)).text).map((r) => r[0])).toContain("osprey-dashboard-supplier-figures");
  });

  it("DI5: on Entra ID the form asks the application id and sends it; no secret is answered, so the list says React's Entra words once; on Keycloak there is no such field", async () => {
    expect(mainOf((await getAs(await world(), NEW)).text)).not.toContain(W.applicationId);
    const w = await world({ kind: "entra" });
    expect(fieldOf((await getAs(w, NEW)).text, "application_id")?.label).toBe(W.applicationId);
    w.conduit.calls.splice(0);
    const app = "0a1b2c3d-0000-4000-8000-00000000abcd";
    const res = await register(w, { application_id: app });
    expect(writes(w.conduit)).toEqual([`POST /v1/admin/dashboards ${JSON.stringify({ name: "Supplier figures", clearance: "OFFICIAL", org_unit: "North unit", application_id: app })}`]);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(LIST);
    const after = await getAs(w, LIST);
    expect(textOf(mainOf(after.text))).toContain(entraRegistered(app));
    expect(textOf(mainOf((await getAs(w, LIST)).text))).not.toContain(entraRegistered(app));
    // On Entra a missing application id is refused on the page, and nothing is sent.
    w.conduit.calls.splice(0);
    const missing = await register(w, { application_id: "" });
    expect(missing.status).toBe(422);
    expect(textOf(mainOf(missing.text))).toContain(W.applicationMissing);
    expect(writes(w.conduit)).toEqual([]);
  });

  it("DI6: above one's own clearance, outside one's own unit, a name held, the provider's refusal and the mart unreachable are each the Conduit's or React's words, the answers kept, never a code or a secret", async () => {
    const cases: [Partial<DashboardsConduitOptions> & { clearance?: string }, Record<string, string>, string, string][] = [
      [{ clearance: "OFFICIAL" }, { clearance: "SECRET" }, W.aboveClearance("SECRET"), "dashboard_above_your_clearance"],
      [{}, { name: "Orders" }, W.exists, "dashboard_exists"],
      // The conductor, 6 December 2026: only one of the administrator's own units (rule 3).
      [{}, { unit: "South unit" }, "You can register a dashboard only for your own unit (South unit asked).", "dashboard_outside_your_unit"],
      [{ idp_refuses: true }, {}, "The identity provider did not register the dashboard (500).", "identity_provider_refused"],
      [{ mart_unreachable: true }, {}, "The reporting mart could not be reached, so osprey-dashboard-supplier-figures was not registered. Nothing was changed: register it again when the mart is back.", "reporting_mart_unreachable"],
    ];
    for (const [options, fields, words, code] of cases) {
      const w = await world(options);
      const res = await register(w, fields);
      expect(res.status, code).toBeGreaterThanOrEqual(400);
      expect(errorSummaryOf(res.text)?.title, code).toBe("There is a problem");
      expect(textOf(mainOf(res.text)), code).toContain(words);
      expect(res.text, code).not.toContain(code);
      expect(res.text, code).not.toContain(FAKE_DASHBOARD_SECRET);
      expect(mainOf(res.text), code).toContain(`value="${fields["unit"] ?? "North unit"}"`);
    }
  });

  it("DI7: Remove is its confirmation page first, sending nothing; confirmed, one DELETE, a 303 and the banner once; the mart unreachable is its words, still registered", async () => {
    const w = await world();
    const confirm = await getAs(w, REMOVE_ORDERS);
    expect(confirm.status).toBe(200);
    expect(textOf(mainOf(confirm.text))).toContain(W.removeSays("osprey-dashboard-orders"));
    expect(writes(w.conduit)).toEqual([]);
    const res = await post(w, { action: "remove", dashboard: "osprey-dashboard-orders" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(LIST);
    expect(writes(w.conduit)).toEqual(["DELETE /v1/admin/dashboards/osprey-dashboard-orders"]);
    const after = await getAs(w, LIST);
    expect(bannerWords(after.text)).toEqual([W.removed("osprey-dashboard-orders")]);
    expect(rowsOf(after.text).map((r) => r[0])).toEqual(["osprey-dashboard-deliveries"]);
    const stuck = await world({ mart_unreachable: true });
    const refused = await post(stuck, { action: "remove", dashboard: "osprey-dashboard-orders" });
    expect(refused.status).toBe(503);
    expect(textOf(mainOf(refused.text))).toContain("so osprey-dashboard-orders was not removed and its figures are still there.");
    expect(refused.text).not.toContain("reporting_mart_unreachable");
  });

  it("DI8: access control, the writes: a register or a remove by a person without the right names the right and nothing is sent; a remove of an identity the list does not hold, or an action the section has not, is the 404 page", async () => {
    const w = await world({ rights: ["administer_system"] });
    for (const res of [await register(w), await post(w, { action: "remove", dashboard: "osprey-dashboard-orders" }), await getAs(w, REMOVE_ORDERS)]) {
      expect(rightRefusalProblems(res, MANAGE_DASHBOARDS)).toEqual([]);
    }
    expect(writes(w.conduit)).toEqual([]);
    const holder = await world();
    for (const res of [await post(holder, { action: "remove", dashboard: "osprey-dashboard-nowhere" }), await getAs(holder, `${LIST}&remove=osprey-dashboard-nowhere`), await post(holder, { action: "reveal", dashboard: "osprey-dashboard-orders" })]) {
      expect(await isNotFound(holder, res)).toBe(true);
    }
    expect(writes(holder.conduit)).toEqual([]);
  });

  it("DI9: a register or a remove with no anti-forgery token is refused and sends nothing", async () => {
    const w = await world();
    for (const fields of [{ action: "register", name: "Supplier figures", clearance: "OFFICIAL", unit: "North unit" }, { action: "remove", dashboard: "osprey-dashboard-orders" }] as Record<string, string>[]) {
      const res = await request(w.app).post(LIST).set("Cookie", w.cookie).type("form").send(fields);
      expect(res.status, fields["action"]).toBe(403);
    }
    expect(asked(w.conduit)).toEqual([]);
  });

  it("DI10: the admin row is closed: its route is /admin, and every section of the React place but the two coming ones has its page here", () => {
    const functions = readFileSync(join(PAGES_DIR, "FUNCTIONS.yaml"), "utf8");
    const row = /\n  - id: admin\n([\s\S]*?)\n  - id: /.exec(functions)?.[1] ?? "";
    expect(/\n    route: "([^"]*)"/.exec(row)?.[1]).toBe("/admin");
    const place = JSON.parse(readFileSync(join(PAGES_DIR, "test", "react-record", "admin-sections.json"), "utf8")) as { groups: { sections: { id: string; coming?: string }[] }[] };
    const built = place.groups.flatMap((g) => g.sections).filter((s) => s.coming === undefined).map((s) => s.id);
    // Themes (slice AD4b) is the GOV.UK tree's own section, with no React twin (T-5 (a)): the one section here that the place does not hold.
    // Menu (0.7.5 lane B2, FC13; R101, which retired Places and views), Organisation and units (R89) and Cases (R90) are the GOV.UK
    // tree's own, with no React twin, as Themes is.
    const govukOnly = ["themes", "menu", "units", "cases"];
    expect([...SECTIONS.map((s) => s.id)].filter((id) => !govukOnly.includes(id)).sort()).toEqual([...built].sort());
    expect(SECTIONS.map((s) => s.id)).toContain("themes");
  });

  it("DI11: the table, the register form, the secret's page and the confirmation have no script; each choice is radios in a fieldset with its legend; no field is a password field", async () => {
    const w = await world();
    for (const path of [LIST, NEW, REMOVE_ORDERS]) expect(mainOf((await getAs(w, path)).text), path).not.toMatch(/<script|\son[a-z]+=|\sstyle=/i);
    expect(mainOf((await register(w)).text)).not.toMatch(/<script|\son[a-z]+=|\sstyle=|<input/i);
    const form = mainOf((await getAs(w, NEW)).text);
    const served = (await getAs(w, NEW)).text;
    expect(legendOf(served, "clearance")).toBe("Reads at clearance");
    expect([fieldOf(served, "name")?.label, fieldOf(served, "unit")?.label]).toEqual([W.name, W.unit]);
    expect(buttonsIn(served)).toEqual([{ words: "Register", kind: "main" }]);
    expect(form).not.toMatch(/type="password"/);
    expect(buttonsIn((await getAs(w, REMOVE_ORDERS)).text)).toEqual([{ words: "Remove osprey-dashboard-orders", kind: "warning" }]);
  });
});
