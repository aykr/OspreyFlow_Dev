/**
 * Who can sign in, on Admin › People (slice AD3e3; the owner's O-A1 (a) and O-A3 (a); scenario AP, rows AP51 to AP64): resetting a
 * person's sign-in on Keycloak, joining a refused organisation arrival to an account, admitting guest accounts and adding a person by
 * Entra object id on Entra ID. The fixture Conduit (`adminPeopleConduit.ts`) models each route's own refusals (rule 15).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the arrivals asked before the people, or drawn for a reader the Conduit refuses       -> AP51 (access control)
 *  - the guests' setting drawn for a reader the Conduit refuses                            -> AP52 (access control)
 *  - the reset sending a body, or not a 303 and a banner when emailed                      -> AP53
 *  - the one-time code held in the session, a redirect, a hidden field or a log line       -> AP54 (O-A1 (a))
 *  - the reset offered on Entra ID                                                         -> AP55
 *  - an arrival's subject in the visible text                                              -> AP56 (rule 7)
 *  - the join's body anything but exactly {"subject"}                                      -> AP57
 *  - the Conduit's refusal code drawn in place of its words                                -> AP58
 *  - the guests' body anything but exactly {"admitted": <bool>}                            -> AP59
 *  - an object id the route refuses sent to it                                             -> AP60
 *  - the add offered on Keycloak, or a hand post's refusal drawn as the 502 page          -> AP61
 *  - a write by a person without the right drawn as anything but the 404 page             -> AP62 (access control)
 *  - a post outside the anti-forgery check                                                 -> AP63
 *  - a control needing a script, or a stop out of order                                   -> AP64
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_SIGN_IN_WORDS } from "../../server/views/adminSignInWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { choiceGroupsIn, choicesOf, fieldOf } from "../batch5/support/read.js";
import { MANAGE_PEOPLE, ONE_TIME_CODE, account, adminConduit } from "./adminPeopleConduit.js";
import type { Account, AdminConduit, AdminConduitOptions, Reader } from "./adminPeopleConduit.js";

const PEOPLE_PAGE = "/admin?section=people";
const BLAKE = "/admin?section=people&person=p-blake";
const RESET = `${BLAKE}&reset=confirm`;
const NOWHERE = "/nothing-is-served-here";
const SUBJECT = "org-subject-0000-synthetic";
const OBJECT_ID = "0f8e2a1c-1b2c-4d3e-8f90-123456789abc";

const conduits: AdminConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

function people(): Account[] {
  return [
    account({ id: "p-morgan", username: "morgan.manager", name: "Morgan Manager", roles: ["osprey-admin"], clearance: "SECRET", org_unit: "unit-north" }),
    account({ id: "p-blake", username: "blake.sample", name: "Blake Sample", roles: ["analyst"], clearance: "OFFICIAL", org_unit: "unit-north", email: "blake@example.test" }),
    account({ id: "p-svc", username: "svc.loader", name: "Loader service", roles: ["loader"], system_account: true }),
  ];
}
const ARRIVALS = [
  { subject: SUBJECT, provider_username: "blake.s@organisation.example", last_refused: "2026-11-28T10:15:00Z", attempts: 3 },
  { subject: "org-subject-0001-synthetic", provider_username: "", last_refused: "2026-11-27T09:00:00Z", attempts: 1 },
];

interface World {
  app: Express;
  conduit: AdminConduit;
  cookie: string;
  csrf: string;
  logs: string[];
  store: MemorySessionStore;
}

async function world(options: Partial<Omit<AdminConduitOptions, "readers">> & { reader?: Partial<Reader> } = {}): Promise<World> {
  const token = bearer();
  const { reader, ...rest } = options;
  const conduit = await adminConduit({ readers: [{ token, rights: [MANAGE_PEOPLE], clearance: "SECRET", codes: ["OPEN"], ...reader }], people: people(), arrivals: ARRIVALS, ...rest });
  conduits.push(conduit);
  const logs: string[] = [];
  const store = new MemorySessionStore({ clock: testClock() });
  const app = createApp({
    store,
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: (message) => logs.push(message),
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text), logs, store };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const post = (w: World, fields: Record<string, string>) => request(w.app).post(PEOPLE_PAGE).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, ...fields });
const writes = (c: AdminConduit): string[] => c.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.url} ${call.body ?? ""}`.trim());
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
async function isNotFound(w: World, res: { status: number; text: string }): Promise<boolean> {
  const nowhere = await getAs(w, NOWHERE);
  return res.status === 404 && steady(res.text) === steady(nowhere.text);
}

describe("who can sign in, on Admin › People (the govuk tree)", () => {
  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("AP51: access control: the arrivals are read after the people, and a reader the Conduit refuses gets the 404 page with the arrivals not asked", async () => {
    const w = await world();
    const res = await getAs(w, PEOPLE_PAGE);
    expect(res.status).toBe(200);
    const order = w.conduit.calls.map((c) => c.url);
    expect(order.indexOf("/v1/admin/organisation-arrivals")).toBeGreaterThan(order.indexOf("/v1/admin/people"));
    const refused = await world({ reader: { rights: [] } });
    const answer = await getAs(refused, PEOPLE_PAGE);
    expect(rightRefusalProblems(answer, "manage_people")).toEqual([]);
    expect(refused.conduit.calls.map((c) => c.url)).not.toContain("/v1/admin/organisation-arrivals");
  });

  it("AP51: a failed read of the arrivals, or of the guests' setting, is said in words, and the People table is still drawn", async () => {
    const w = await world({ sign_in_kind: "entra", sign_in_reads_fail: true });
    const res = await getAs(w, PEOPLE_PAGE);
    expect(res.status).toBe(200);
    const main = textOf(mainOf(res.text));
    expect(main).toContain(ADMIN_SIGN_IN_WORDS.arrivalsUnread);
    expect(main).toContain(ADMIN_SIGN_IN_WORDS.guestsUnread);
    expect(main).toContain("Blake Sample");
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("AP52: access control: on Entra ID the guests' setting is read behind the right; a reader without it gets the 404 page", async () => {
    const w = await world({ sign_in_kind: "entra", guests_admitted: true });
    const res = await getAs(w, PEOPLE_PAGE);
    expect(res.status).toBe(200);
    // 0.7.5 batch 5: read as facts from the pack's markup.
    expect(choicesOf(res.text, "admitted").map((c) => ({ value: c.value, checked: c.checked }))).toEqual([{ value: "yes", checked: true }]);
    expect(mainOf(res.text)).not.toContain("someone-synthetic");
    const refused = await world({ sign_in_kind: "entra", reader: { rights: [] } });
    expect(rightRefusalProblems(await getAs(refused, PEOPLE_PAGE), "manage_people")).toEqual([]);
    // On Keycloak there is no guests' form and no read of it.
    const kc = await world();
    await getAs(kc, PEOPLE_PAGE);
    expect(kc.conduit.calls.map((c) => c.url)).not.toContain("/v1/admin/sign-in/guests");
  });

  it("AP53: the reset on Keycloak, emailed: its words, then one POST with no body, a 303 to the person, and the banner once", async () => {
    const w = await world({ mail: true });
    expect(mainOf((await getAs(w, BLAKE)).text)).toContain('href="/admin?section=people&amp;person=p-blake&amp;reset=confirm"');
    const ask = await getAs(w, RESET);
    expect(ask.status).toBe(200);
    expect(textOf(mainOf(ask.text))).toContain(ADMIN_SIGN_IN_WORDS.resetSays);
    w.conduit.calls.splice(0);
    const res = await post(w, { action: "reset", person: "p-blake" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(BLAKE);
    expect(writes(w.conduit)).toEqual(["POST /v1/admin/people/p-blake/reset-sign-in"]);
    const after = await getAs(w, BLAKE);
    expect(textOf(mainOf(after.text))).toContain(ADMIN_SIGN_IN_WORDS.resetEmailed("blake@example.test"));
    expect(textOf(mainOf((await getAs(w, BLAKE)).text))).not.toContain(ADMIN_SIGN_IN_WORDS.resetEmailed("blake@example.test"));
  });

  it("AP54: the reset by a one-time code (O-A1 (a)): its own 200 page shows the code once; it is in no session, redirect, hidden field or log line", async () => {
    const w = await world();
    const res = await post(w, { action: "reset", person: "p-blake" });
    expect(res.status).toBe(200);
    expect(res.headers["location"]).toBeUndefined();
    expect(res.headers["cache-control"]).toMatch(/no-store/);
    expect(textOf(mainOf(res.text)).split(ONE_TIME_CODE).length - 1).toBe(1);
    expect(res.text).not.toMatch(new RegExp(`<input[^>]*value="${ONE_TIME_CODE}"`));
    expect(w.logs.join("\n")).not.toContain(ONE_TIME_CODE);
    // The session store, read entry by entry: no session holds it.
    const held = await Promise.all(w.store.keys().map((k) => w.store.get(k)));
    expect(held.length).toBeGreaterThan(0);
    for (const value of held) expect(value ?? "").not.toContain(ONE_TIME_CODE);
    // The next pages say nothing of it: it was this answer's alone.
    for (const path of [BLAKE, PEOPLE_PAGE]) expect((await getAs(w, path)).text, path).not.toContain(ONE_TIME_CODE);
  });

  it("AP55: on Entra ID the reset is not offered; its confirmation and a post by hand are the 404 page, and nothing is sent", async () => {
    const w = await world({ sign_in_kind: "entra" });
    expect(mainOf((await getAs(w, BLAKE)).text)).not.toContain("reset=confirm");
    expect(await isNotFound(w, await getAs(w, RESET))).toBe(true);
    expect(await isNotFound(w, await post(w, { action: "reset", person: "p-blake" }))).toBe(true);
    expect(writes(w.conduit)).toEqual([]);
  });

  it("AP56: two arrivals are a table, with no subject anywhere in the visible text; Join leads to the confirmation in React's words", async () => {
    const w = await world();
    const main = mainOf((await getAs(w, PEOPLE_PAGE)).text);
    expect(textOf(main)).toContain(ADMIN_SIGN_IN_WORDS.arrivals);
    expect(textOf(main)).toContain("blake.s@organisation.example");
    expect(textOf(main)).toContain(ADMIN_SIGN_IN_WORDS.noName);
    expect(textOf(main)).not.toContain(SUBJECT);
    const ask = await post(w, { action: "join-ask", subject: SUBJECT, person: "p-blake" });
    expect(ask.status).toBe(200);
    expect(textOf(mainOf(ask.text))).toContain("Join blake.s@organisation.example to Blake Sample (blake.sample)?");
    expect(textOf(mainOf(ask.text))).not.toContain(SUBJECT);
    expect(writes(w.conduit)).toEqual([]);
  });

  it("AP57: the join confirmed is one POST with exactly {\"subject\"}, then a 303 to People and the banner", async () => {
    const w = await world();
    const res = await post(w, { action: "join", subject: SUBJECT, person: "p-blake" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(PEOPLE_PAGE);
    expect(writes(w.conduit)).toEqual([`POST /v1/admin/people/p-blake/organisation-link ${JSON.stringify({ subject: SUBJECT })}`]);
    expect(textOf(mainOf((await getAs(w, PEOPLE_PAGE)).text))).toContain(ADMIN_SIGN_IN_WORDS.joined("blake.s@organisation.example", "Blake Sample"));
  });

  it("AP58: already_linked is said in the Conduit's words for an administrator, never its code", async () => {
    const w = await world({ linked: ["p-blake"] });
    const res = await post(w, { action: "join", subject: SUBJECT, person: "p-blake" });
    expect(res.status).toBe(409);
    expect(textOf(mainOf(res.text))).toContain("blake.sample is already joined to an organisation account.");
    expect(res.text).not.toContain("already_linked");
  });

  it("AP59: guests on Entra ID: one PUT with exactly {\"admitted\": true}; unticked sends false; locks_out_administrators in words", async () => {
    const w = await world({ sign_in_kind: "entra" });
    const on = await post(w, { action: "guests", admitted: "yes" });
    expect(on.status).toBe(303);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/sign-in/guests ${JSON.stringify({ admitted: true })}`]);
    w.conduit.calls.splice(0);
    const lock = await world({ sign_in_kind: "entra", guests_admitted: true, guests_lock_out: true });
    const off = await post(lock, { action: "guests" });
    expect(writes(lock.conduit)).toEqual([`PUT /v1/admin/sign-in/guests ${JSON.stringify({ admitted: false })}`]);
    expect(off.status).toBe(409);
    expect(textOf(mainOf(off.text))).toContain("No guest may be the last who can manage people");
    expect(off.text).not.toContain("locks_out_administrators");
  });

  it("AP60: an object id in upper case or short is refused on the page with the pattern said, and nothing is sent", async () => {
    const w = await world({ sign_in_kind: "entra" });
    for (const id of [OBJECT_ID.toUpperCase(), "0f8e2a1c-1b2c", "", " "]) {
      const res = await post(w, { action: "add", object_id: id });
      expect(res.status, id).toBe(422);
      expect(textOf(mainOf(res.text))).toContain(ADMIN_SIGN_IN_WORDS.objectIdWrong);
    }
    expect(writes(w.conduit)).toEqual([]);
    const ok = await post(w, { action: "add", object_id: OBJECT_ID });
    expect(ok.status).toBe(303);
    expect(writes(w.conduit)).toEqual([`POST /v1/admin/people/by-object-id ${JSON.stringify({ object_id: OBJECT_ID })}`]);
  });

  it("AP61: on Keycloak the add is not offered; a post by hand is the Conduit's not_entra, said in its words", async () => {
    const w = await world();
    expect(mainOf((await getAs(w, PEOPLE_PAGE)).text)).not.toContain('name="object_id"');
    const res = await post(w, { action: "add", object_id: OBJECT_ID });
    expect(res.status).toBe(409);
    expect(textOf(mainOf(res.text))).toContain("People are invited on this deployment");
    expect(res.text).not.toContain("not_entra");
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("AP62: access control: every write by a person without the right is the 404 page", async () => {
    for (const [kind, fields] of [
      ["keycloak", { action: "reset", person: "p-blake" }],
      ["keycloak", { action: "join-ask", subject: SUBJECT, person: "p-blake" }],
      ["keycloak", { action: "join", subject: SUBJECT, person: "p-blake" }],
      ["entra", { action: "guests", admitted: "yes" }],
      ["entra", { action: "add", object_id: OBJECT_ID }],
    ] as const) {
      const w = await world({ sign_in_kind: kind, reader: { rights: [] } });
      const res = await post(w, fields);
      expect(rightRefusalProblems(res, "manage_people"), fields.action).toEqual([]);
      expect(writes(w.conduit), fields.action).toEqual([]);
    }
  });

  it("AP63: a post with no anti-forgery token is refused and sends nothing", async () => {
    const w = await world({ sign_in_kind: "entra" });
    for (const fields of [{ action: "reset", person: "p-blake" }, { action: "join", subject: SUBJECT, person: "p-blake" }, { action: "guests", admitted: "yes" }, { action: "add", object_id: OBJECT_ID }]) {
      const res = await request(w.app).post(PEOPLE_PAGE).set("Cookie", w.cookie).type("form").send(fields);
      expect(res.status, fields.action).toBe(403);
    }
    expect(writes(w.conduit)).toEqual([]);
  });

  it("AP64: each form is native, labelled and posts with no script; the confirmation's stops come in order", async () => {
    const w = await world();
    const list = mainOf((await getAs(w, PEOPLE_PAGE)).text);
    expect(list).not.toMatch(/<script|\son[a-z]+=/i);
    // A short list of people is radios (REQ-006): the choice is read whether it is radios or a select.
    expect(choiceGroupsIn(list).filter((g) => g.name === "person")[0]?.label).toBe("Join to");
    const ask = mainOf((await getAs(w, RESET)).text);
    const stops = [...ask.matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => textOf(m[2] as string));
    expect(stops).toEqual([ADMIN_SIGN_IN_WORDS.reset, ADMIN_SIGN_IN_WORDS.keep]);
    const entra = mainOf((await getAs(await world({ sign_in_kind: "entra" }), PEOPLE_PAGE)).text);
    expect(fieldOf(entra, "object_id")?.label).toBe("Entra object id");
    expect(choicesOf(entra, "admitted").map((c) => c.label)).toEqual(["Admit guest accounts"]);
  });
});
