/**
 * A person's page on Admin › People: their roles and their access, as GOV.UK forms (slice AD3e1; ADR-145 Amendment 5; ADR-114 Amendment 5;
 * ADR-148 Amendment 15; ADR-152 decisions 5 and 12; scenario AP, rows AP25 to AP37, written first; the owner's O-A2 (a): the giver's own
 * page offers the same, and the Conduit decides). The proof is the real service for the GOV.UK tree over the People fixture Conduit, which
 * refuses as the real routes do, in their order (`adminPeopleConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a person's page drawn for an id the list does not hold, or for a person the Conduit refuses; an id in visible text -> AP25, AP26
 *  - a role the giver cannot give offered, other grants dropped by a save, the preset sent short                        -> AP27, AP28, AP30
 *  - a refusal shown by its code or a right's identifier, the answers lost                                              -> AP29, AP31
 *  - on Entra ID, a field the deployment does not set drawn or sent                                                     -> AP32
 *  - a write by a person without the right told anything but a page naming the right, or done without the token        -> AP33, AP35
 *  - a read asked twice                                                                                                 -> AP34
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { withheldRights } from "@ospreyflow/glass-shared";
import type * as Real from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_PERSON_WORDS } from "../../server/views/adminPersonWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { FRAME_READS } from "../support/frameRead.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { choicesOf } from "../batch5/support/read.js";
import { BUILT_IN_RIGHTS, MANAGE_PEOPLE, account, adminConduit } from "./adminPeopleConduit.js";
import type { Account, AdminConduit, AdminConduitOptions, Reader } from "./adminPeopleConduit.js";

import type * as Stub from "../../server/types/glassShared.js";

type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [Conforms<typeof Real.SUPER_USER, typeof Stub.SUPER_USER>] = [true];

const BLAKE = "/admin?section=people&person=p-blake";
const NOWHERE = "/nothing-is-served-here";

const conduits: AdminConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

function people(): Account[] {
  return [
    account({ id: "p-morgan", username: "morgan.manager", name: "Morgan Manager", roles: ["osprey-admin"] }),
    account({ id: "p-blake", username: "blake.sample", name: "Blake Sample", roles: ["analyst", "right:read_reports", "loader"], clearance: "OFFICIAL", org_unit: "unit-north", receivable_handling_codes: ["OPEN"] }),
  ];
}

interface World {
  app: Express;
  conduit: AdminConduit;
  cookie: string;
  csrf: string;
  /** The reader's own id, as the fixture's `GET /v1/me` gives it. */
  self: string;
}

async function world(
  options: Partial<Omit<AdminConduitOptions, "readers">> & { reader?: Partial<Reader>; selfAccount?: Partial<Account> } = {},
): Promise<World> {
  const token = bearer();
  const self = `id-${token.slice(0, 6)}`;
  const { reader, selfAccount, ...rest } = options;
  const listed = rest.people ?? people();
  const conduit = await adminConduit({
    readers: [{ token, rights: [MANAGE_PEOPLE], clearance: "OFFICIAL-SENSITIVE", codes: ["OPEN"], ...reader }],
    custom: [{ id: "night-desk", name: "Night desk", rights: ["create_case"] }],
    ...rest,
    // The reader's own account, under the id the fixture's `GET /v1/me` gives them (AD3e1 point 2).
    people: selfAccount === undefined ? listed : [...listed, account({ username: "self.giver", name: "Self Giver", ...selfAccount, id: self })],
  });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text), self };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const post = (w: World, fields: Record<string, string | string[]>) =>
  request(w.app).post("/admin?section=people").set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, person: "p-blake", ...fields });
const calls = (c: AdminConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const writes = (c: AdminConduit): string[] => c.calls.filter((call) => call.method === "PUT").map((call) => `${call.url} ${call.body ?? ""}`);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
const notFoundProblems = (a: { status: number; text: string }, b: { status: number; text: string }): string[] =>
  a.status === 404 && b.status === 404 && steady(a.text) === steady(b.text) ? [] : [`the answer (${a.status}) is not the page of a path nothing serves`];
/** 0.7.5 batch 5: read as facts from the pack's markup (`test/batch5/support/read.ts`). */
function boxes(html: string, name: string): { value: string; checked: boolean; disabled: boolean; label: string }[] {
  return choicesOf(html, name);
}

describe("a person's page (the govuk tree)", () => {
  it("AP25: each name links to the person's page; an id not in the list, repeated, a dot segment or not plain is the 404 page; no id in the text", async () => {
    const w = await world();
    const list = await getAs(w, "/admin?section=people");
    expect(mainOf(list.text)).toContain('<a href="/admin?section=people&amp;person=p-blake">Blake Sample</a>');
    const page = await getAs(w, BLAKE);
    expect(page.status).toBe(200);
    expect(textOf(mainOf(page.text))).toContain("Blake Sample");
    expect(textOf(page.text)).not.toMatch(/p-blake|p-morgan/);
    const nowhere = await getAs(w, NOWHERE);
    for (const q of ["person=p-unknown", "person=p-blake&person=p-blake", "person=..", "person=a%2Fb", "person=", "person[x]=p-blake"]) {
      expect(notFoundProblems(await getAs(w, `/admin?section=people&${q}`), nowhere), q).toEqual([]);
    }
  });

  // AX16 (0.7.5 batch 5, slice A11; REQ-044): a refusal for want of a right names the right (rightRefusalProblems).
  it("AP26: a person without the right: the list refused, the missing right named, nothing more asked", async () => {
    const w = await world({ reader: { rights: ["administer_system"] } });
    expect(rightRefusalProblems(await getAs(w, BLAKE), "manage_people")).toEqual([]);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/people"]);
  });

  it("AP27: each built-in and custom role for the person, the other grants kept, the preset, a role the giver cannot give disabled with its sentence", async () => {
    const res = await getAs(await world(), BLAKE);
    const roles = boxes(res.text, "roles");
    expect(roles.map((r) => r.label)).toEqual(["Analyst for Blake Sample", "Data Engineer for Blake Sample", "Admin for Blake Sample", "Reports Viewer for Blake Sample", "Rule author for Blake Sample", "Night desk for Blake Sample"]);
    expect(roles.filter((r) => r.checked).map((r) => r.value)).toEqual(["analyst"]);
    expect(roles.find((r) => r.value === "osprey-admin")?.disabled).toBe(true);
    expect(roles.filter((r) => r.value !== "osprey-admin").every((r) => !r.disabled)).toBe(true);
    const text = textOf(mainOf(res.text));
    expect(text).toContain("You cannot give Admin here: it would give Administer system and Read audit, which you do not hold.");
    expect(text).toContain("Other grants (single rights, older roles) are kept as they are.");
    expect(text).toContain("Right: Read reports");
    expect(boxes(res.text, "super_user").map((b) => b.label)).toEqual(["Super user for Blake Sample (Analyst, Data Engineer and Rule author together)"]);
    // The offer is the shared rule's, over what the person holds now.
    const ctx = { builtIn: BUILT_IN_RIGHTS, custom: [{ id: "night-desk", rights: ["create_case"] }], giver: new Set([MANAGE_PEOPLE]) };
    const held = ["analyst", "right:read_reports", "loader"];
    expect(roles.filter((r) => r.disabled).map((r) => r.value)).toEqual(roles.map((r) => r.value).filter((v) => !held.includes(v) && withheldRights([...held, v], held, ctx).length > 0));
  });

  it("AP28: saving roles is one PUT with the ticked roles and the other grants kept, then a 303 and Saved. once", async () => {
    const w = await world();
    const sent = await post(w, { action: "roles", roles: ["analyst", "role:night-desk"] });
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(BLAKE);
    expect(writes(w.conduit)).toEqual(['/v1/admin/people/p-blake/roles {"roles":["analyst","role:night-desk","right:read_reports","loader"]}']);
    expect(w.conduit.calls.map((c) => c.body ?? "").join("")).not.toContain(w.csrf);
    const after = await getAs(w, BLAKE);
    expect(textOf(mainOf(after.text))).toContain("Saved.");
    expect(textOf(mainOf((await getAs(w, BLAKE)).text))).not.toContain("Saved.");
  });

  it("AP29: refusals are the form again in the page's words, never a code or a right's identifier", async () => {
    const cases: [Partial<Omit<AdminConduitOptions, "readers">> & { reader?: Partial<Reader> }, Record<string, string | string[]>, string][] = [
      [{}, { action: "roles", roles: ["analyst", "osprey-admin"] }, "You cannot give Administer system and Read audit: only someone who holds a right can give it."],
      [{ people: [account({ id: "p-blake", username: "blake.sample", name: "Blake Sample", roles: ["osprey-admin"] })], reader: { rights: [MANAGE_PEOPLE, "administer_system", "read_audit"] } }, { action: "roles", roles: ["analyst"] }, ADMIN_PERSON_WORDS.locksOut],
      [{ people: [...people().slice(0, 1), account({ id: "p-blake", username: "blake.sample", name: "Blake Sample", roles: ["role:night-desk"] })], team_leads: { "role:night-desk": ["p-blake"] } }, { action: "roles", roles: [] }, ADMIN_PERSON_WORDS.leadLeavesTeam],
      [{ people: [...people().slice(0, 1), account({ id: "p-blake", username: "blake.sample", name: "Blake Sample", roles: [], system_account: true })], team_leads: { "role:night-desk": [] } }, { action: "roles", roles: ["role:night-desk"] }, ADMIN_PERSON_WORDS.serviceAccount],
    ];
    for (const [options, fields, words] of cases) {
      const w = await world(options);
      const sent = await post(w, fields);
      expect(sent.status, words).toBe(409);
      const main = mainOf(sent.text);
      expect(main).toContain('class="govuk-error-summary"');
      expect(textOf(main)).toContain(words);
      expect(main).not.toMatch(/beyond_your_rights|locks_out_administrators|lead_leaves_team|service_account|manage_people|administer_system/);
      expect(writes(w.conduit).length).toBe(1);
    }
  });

  it("AP30: the Super user preset with one of its roles unticked is refused on the page, and nothing is sent", async () => {
    const w = await world();
    const sent = await post(w, { action: "roles", roles: ["analyst", "data_engineer"], super_user: "1" });
    expect(sent.status).toBe(422);
    expect(textOf(mainOf(sent.text))).toContain(ADMIN_PERSON_WORDS.presetShort);
    expect(writes(w.conduit)).toEqual([]);
    const whole = await post(w, { action: "roles", roles: ["analyst", "data_engineer", "rule_author"], super_user: "1" });
    expect(whole.status).toBe(303);
  });

  it("AP31: access offers clearances up to the giver's own and their codes; a save is one PUT and Saved.; above their own is said in words", async () => {
    const w = await world();
    const page = await getAs(w, BLAKE);
    expect(boxes(page.text, "clearance").map((b) => [b.value, b.checked])).toEqual([["OFFICIAL", true], ["OFFICIAL-SENSITIVE", false]]);
    expect(boxes(page.text, "receivable_handling_codes").map((b) => [b.value, b.checked])).toEqual([["OPEN", true]]);
    const sent = await post(w, { action: "access", clearance: "OFFICIAL-SENSITIVE", org_unit: "unit-south", receivable_handling_codes: "OPEN" });
    expect(sent.status).toBe(303);
    expect(writes(w.conduit)).toEqual(['/v1/admin/people/p-blake/access {"clearance":"OFFICIAL-SENSITIVE","org_unit":"unit-south","receivable_handling_codes":["OPEN"]}']);
    expect(textOf(mainOf((await getAs(w, BLAKE)).text))).toContain("Saved.");
    const above = await post(w, { action: "access", clearance: "SECRET", org_unit: "unit-south" });
    expect(above.status).toBe(403);
    expect(textOf(mainOf(above.text))).toContain("You cannot give a clearance above your own (SECRET asked).");
    expect(mainOf(above.text)).toContain('value="unit-south"');
  });

  it("AP32: on Entra ID only the fields the deployment sets are drawn and sent; with none, no access form", async () => {
    const w = await world({ sign_in_kind: "entra", administrator_sets: ["clearance"] });
    const page = await getAs(w, BLAKE);
    expect(boxes(page.text, "clearance").length).toBe(2);
    expect(mainOf(page.text)).not.toMatch(/name="org_unit"|name="receivable_handling_codes"/);
    await post(w, { action: "access", clearance: "OFFICIAL", org_unit: "smuggled", receivable_handling_codes: "OPEN" });
    expect(writes(w.conduit)).toEqual(['/v1/admin/people/p-blake/access {"clearance":"OFFICIAL"}']);
    const none = await getAs(await world({ sign_in_kind: "entra", administrator_sets: [] }), BLAKE);
    expect(mainOf(none.text)).not.toMatch(/name="clearance"/);
    const v = await world({ sign_in_kind: "entra", administrator_sets: [] });
    expect(notFoundProblems(await post(v, { action: "access", clearance: "OFFICIAL" }), await getAs(v, NOWHERE))).toEqual([]);
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): the right named, where it was the 404 page.
  it("AP33: both writes by a person without the right name the right", async () => {
    for (const fields of [{ action: "roles", roles: ["analyst"] }, { action: "access", clearance: "OFFICIAL", org_unit: "unit-north" }] as Record<string, string | string[]>[]) {
      const w = await world({ reader: { rights: ["administer_system"] } });
      expect(rightRefusalProblems(await post(w, fields), "manage_people"), String(fields["action"])).toEqual([]);
      expect(writes(w.conduit)).toEqual([]);
      // The security batch's S8 (AD3d): the write's own refusal, reached. The right withdrawn after the reads, the PUT is sent and refused
      // by the Conduit, and that too names the right (batch 5's A11); the form drawn again, or the 404 page, is red here.
      const late = await world({ rights_withdrawn_before_write: true });
      const refused = await post(late, fields);
      expect(writes(late.conduit).map((c) => c.split(" ")[0]), String(fields["action"])).toEqual([`/v1/admin/people/p-blake/${String(fields["action"])}`]);
      expect(rightRefusalProblems(refused, "manage_people"), String(fields["action"])).toEqual([]);
    }
  });

  it("AP34: one render reads the people, the roles, the sign-in kind, the giver's details, the scheme and the rights, once each", async () => {
    const w = await world();
    expect((await getAs(w, BLAKE)).status).toBe(200);
    // R89 and R90: the units the unit is chosen from, then what the person can reach, once each after the offer.
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/people", "GET /v1/admin/roles", "GET /v1/admin/sign-in", "GET /v1/me", "GET /v1/handling-scheme", "GET /v1/me/rights", "GET /v1/admin/units", "GET /v1/admin/people/p-blake/reach", ...FRAME_READS]);
  });

  it("AP35: no anti-forgery token sends nothing; a post naming no write, or no listed person, is the 404 page", async () => {
    const w = await world();
    const bare = await request(w.app).post("/admin?section=people").set("Cookie", w.cookie).type("form").send({ action: "roles", person: "p-blake", roles: "analyst" });
    expect(bare.status).toBe(403);
    expect(notFoundProblems(await post(w, { action: "roles", person: "p-unknown", roles: "analyst" }), await getAs(w, NOWHERE))).toEqual([]);
    expect(notFoundProblems(await post(w, { action: "roles", roles: "not-a-role" }), await getAs(w, NOWHERE))).toEqual([]);
    expect(writes(w.conduit)).toEqual([]);
  });

  it("AP36: both forms are plain POSTs to the section with the token first; no script, handler or style", async () => {
    const res = await getAs(await world(), BLAKE);
    const forms = [...mainOf(res.text).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)];
    expect(forms.length).toBe(2);
    for (const f of forms) {
      expect(f[1]).toMatch(/method="post" action="\/admin\?section=people"/);
      expect(f[2]).toMatch(/^\s*<input type="hidden" name="_csrf" value="[^"]+">/);
    }
    expect(strip(res.text)).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
  });

  it("AP37: the giver's own page offers the same forms (O-A2 (a)); the Conduit decides", async () => {
    // AD3e1 point 2 (the security batch's S8): the person IS the reader (their `GET /v1/me` id), holding Admin, the only one who
    // manages people. Both forms are drawn, and a save that takes Admin away is sent and said as the Conduit refuses it.
    const blake = people().filter((p) => p.id === "p-blake");
    const w = await world({ people: blake, selfAccount: { roles: ["osprey-admin"] } });
    const own = await getAs(w, `/admin?section=people&person=${w.self}`);
    expect(own.status).toBe(200);
    expect([...mainOf(own.text).matchAll(/<form\b/g)].length).toBe(2);
    const saved = await post(w, { action: "roles", person: w.self, roles: ["analyst"] });
    expect(writes(w.conduit)).toEqual([`/v1/admin/people/${w.self}/roles {"roles":["analyst"]}`]);
    expect(saved.status).toBe(409);
    expect(textOf(mainOf(saved.text))).toContain(ADMIN_PERSON_WORDS.locksOut);
    expect(saved.text).not.toContain("locks_out_administrators");
  });
});
