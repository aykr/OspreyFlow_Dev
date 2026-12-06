/**
 * Inviting a person, a GOV.UK form on Admin › People (slice AD3d; ADR-114 Amendment 5; ADR-145 Amendment 5 and decision 13; ADR-152
 * decisions 5 and 12; scenario AP, rows AP12 to AP24, written first; the owner's O-A1 (a): a one-time code is shown once, on the POST's
 * own 200 page, never in the session or the address). The proof is the real service for the GOV.UK tree over the People fixture Conduit,
 * which refuses what the real routes refuse, in the invite route's own order (`adminPeopleConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the invite offered on Entra ID, or its form drawn there                                                           -> AP12
 *  - a clearance above the inviter's, a code they do not hold, or a role they cannot give offered as givable          -> AP13, AP24
 *  - the form or the write told to a person the Conduit refuses                                                        -> AP14, AP15
 *  - the form passed on (the anti-forgery token or another field), or no 303 and banner                               -> AP16
 *  - the one-time code put in the session, the address or the log, or not shown, or the page stored                   -> AP17
 *  - a refusal shown in the Conduit's raw words, the answers lost, or a refusal drawn as a failure                     -> AP18 to AP20
 *  - a form drawn from details that could not be read                                                                  -> AP21
 *  - a write without the anti-forgery token carried out                                                                -> AP22
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { ROLES, withheldRights } from "@ospreyflow/glass-shared";
import type * as Real from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { ADMIN_INVITE_WORDS } from "../../server/views/adminInviteWords.js";
import { ADMIN_PEOPLE_WORDS } from "../../server/views/adminPeopleWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { fieldError } from "../batch5/support/read.js";
import { BUILT_IN_RIGHTS, MANAGE_PEOPLE, ONE_TIME_CODE, account, adminConduit } from "./adminPeopleConduit.js";
import type { AdminConduit, AdminConduitOptions, Reader } from "./adminPeopleConduit.js";

type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.ROLES, typeof Stub.ROLES>,
  Conforms<typeof Real.withheldRights, typeof Stub.withheldRights>,
  Conforms<typeof Real.withheldWords, typeof Stub.withheldWords>,
  Conforms<typeof Real.WITHHELD_RULE, typeof Stub.WITHHELD_RULE>,
  Conforms<typeof Real.givableLevels, typeof Stub.givableLevels>,
  Conforms<typeof Real.givableCodes, typeof Stub.givableCodes>,
] = [true, true, true, true, true, true];

const PEOPLE_PAGE = "/admin?section=people";
const FORM = "/admin?section=people&invite=1";
const NOWHERE = "/nothing-is-served-here";

const conduits: AdminConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: AdminConduit;
  store: MemorySessionStore;
  logged: string[];
  cookie: string;
  csrf: string;
}

/** A holder of the right to manage people, cleared to OFFICIAL-SENSITIVE with the OPEN code, who does not hold `administer_system`. */
async function world(options: Partial<Omit<AdminConduitOptions, "readers">> & { reader?: Partial<Reader> } = {}): Promise<World> {
  const token = bearer();
  const { reader, ...rest } = options;
  const conduit = await adminConduit({
    readers: [{ token, rights: [MANAGE_PEOPLE], clearance: "OFFICIAL-SENSITIVE", codes: ["OPEN"], ...reader }],
    people: [account({ id: "p-alex", username: "alex.example", name: "Alex Example", roles: ["analyst"] })],
    // R89: the organisation's units, a person's unit chosen from them.
    units: ["unit-north", "unit-south"],
    ...rest,
  });
  conduits.push(conduit);
  const store = new MemorySessionStore({ clock: testClock() });
  const logged: string[] = [];
  const app = createApp({
    store,
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    log: (message: string) => void logged.push(message),
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, store, logged, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const post = (w: World, fields: Record<string, string | string[]>) =>
  request(w.app).post(PEOPLE_PAGE).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, action: "invite", ...fields });
const calls = (c: AdminConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
const notFoundProblems = (a: { status: number; text: string }, b: { status: number; text: string }): string[] =>
  a.status === 404 && b.status === 404 && steady(a.text) === steady(b.text) ? [] : [`the answer (${a.status}) is not the page of a path nothing serves`];

interface Choice {
  name: string;
  value: string;
  disabled: boolean;
  describedBy: string | undefined;
}
/** The form's radios and checkboxes, by field name: each value, whether it is disabled, and what describes it. */
function choicesOf(html: string, name: string): Choice[] {
  return [...mainOf(html).matchAll(/<input\b([^>]*)>/g)]
    .map((m) => m[1] as string)
    .filter((a) => new RegExp(`\\sname="${name}"`).test(a) && /type="(?:radio|checkbox)"/.test(a))
    .map((a) => ({ name, value: /value="([^"]*)"/.exec(a)?.[1] ?? "", disabled: /\sdisabled\b/.test(a), describedBy: /aria-describedby="([^"]*)"/.exec(a)?.[1] }));
}
const VALID = { username: "blake.sample", first_name: "Blake", last_name: "Sample", email: "", clearance: "OFFICIAL", org_unit: "unit-north", receivable_handling_codes: "OPEN", roles: "analyst" };

describe("inviting a person (the govuk tree)", () => {
  it("AP12: the list offers Invite people on Keycloak only; on Entra ID no link, and the form is the 404 page", async () => {
    const k = await world();
    const list = await getAs(k, PEOPLE_PAGE);
    // The 6 December prototype's green button.
    expect(mainOf(list.text)).toMatch(/<a\b(?=[^>]*class="govuk-button")[^>]*href="\/admin\?section=people&amp;invite=1"[^>]*>\s*Invite people\s*<\/a>/);
    const e = await world({ sign_in_kind: "entra" });
    expect(mainOf((await getAs(e, PEOPLE_PAGE)).text)).not.toContain("Invite people");
    expect(notFoundProblems(await getAs(e, FORM), await getAs(e, NOWHERE))).toEqual([]);
    // Planted: the form drawn whatever the kind is caught by the same comparison.
    expect(notFoundProblems({ status: 200, text: (await getAs(k, FORM)).text }, await getAs(e, NOWHERE))).not.toEqual([]);
  });

  it("AP13: every React field; clearances up to the inviter's own; codes only theirs; a role they cannot give disabled with its sentence", async () => {
    const w = await world();
    const res = await getAs(w, FORM);
    expect(res.status).toBe(200);
    const fields = [...mainOf(res.text).matchAll(/\sname="([^"]+)"/g)].map((m) => m[1] as string);
    for (const name of ["_csrf", "action", "username", "first_name", "last_name", "email", "clearance", "org_unit", "receivable_handling_codes", "roles"]) expect(fields).toContain(name);
    expect(choicesOf(res.text, "clearance").map((c) => c.value)).toEqual(["OFFICIAL", "OFFICIAL-SENSITIVE"]);
    // R89: the unit is chosen from the organisation's list, never typed.
    expect(choicesOf(res.text, "org_unit").map((c) => c.value)).toEqual(["unit-north", "unit-south"]);
    expect(mainOf(res.text)).not.toMatch(/<input\b[^>]*name="org_unit"[^>]*type="text"|<input\b[^>]*type="text"[^>]*name="org_unit"/);
    expect(choicesOf(res.text, "receivable_handling_codes").map((c) => c.value)).toEqual(["OPEN"]);
    const roles = choicesOf(res.text, "roles");
    expect(roles.map((r) => r.value)).toEqual(ROLES.map((r) => r.id));
    const admin = roles.find((r) => r.value === "osprey-admin");
    expect(admin?.disabled).toBe(true);
    expect(textOf(mainOf(res.text))).toContain("You cannot give Admin here: it would give Administer system and Read audit, which you do not hold.");
    expect(textOf(mainOf(res.text))).toContain(ADMIN_INVITE_WORDS.withheldRule);
    expect(roles.filter((r) => r.value !== "osprey-admin").every((r) => !r.disabled)).toBe(true);
  });

  // AX16 (0.7.5 batch 5, slice A11; REQ-044): a refusal for want of a right names the right (rightRefusalProblems).
  it("AP14: a person without the right who opens the form: the sign-in kind refused, the missing right named, nothing more asked", async () => {
    const w = await world({ reader: { rights: ["administer_system"] } });
    expect(rightRefusalProblems(await getAs(w, FORM), "manage_people")).toEqual([]);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/sign-in"]);
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("AP15: the invitation posted by a person without the right is refused by the Conduit, and the page names the right", async () => {
    const w = await world({ reader: { rights: ["administer_system"] } });
    const sent = await post(w, VALID);
    expect(rightRefusalProblems(sent, "manage_people")).toEqual([]);
    expect(textOf(mainOf(sent.text))).not.toMatch(/right_required|manage_people/);
    // The security batch's S8 (AD3d): the refusal is the Conduit's, so the invitation reached it, once, and nothing else was asked;
    // a page that refused on its own (a rights check of its own before the post) is red here.
    expect(calls(w.conduit).filter((c) => !c.startsWith("GET /v1/admin/sign-in"))).toEqual(["POST /v1/admin/people"]);
  });

  it("AP65: the sign-in kind's read (AD3d): refused, the People list names the right; failing, the list is drawn with no invitation offered; failing on the form, its words", async () => {
    const refusal = { status: 403, body: { detail: { error: "right_required", right: "manage_people" } } };
    const refused = await world({ sign_in_answer: refusal });
    expect(rightRefusalProblems(await getAs(refused, PEOPLE_PAGE), "manage_people")).toEqual([]);
    const failing = await world({ sign_in_answer: { status: 500, body: { detail: "Internal Server Error" } } });
    const list = await getAs(failing, PEOPLE_PAGE);
    expect(list.status).toBe(200);
    expect(mainOf(list.text)).toContain("<table");
    expect(textOf(mainOf(list.text))).not.toContain(ADMIN_INVITE_WORDS.link);
    expect(mainOf(list.text)).not.toContain(FORM.replace("&", "&amp;"));
    const form = await getAs(failing, FORM);
    expect(form.status).toBe(502);
    expect(textOf(mainOf(form.text))).toContain(ADMIN_PEOPLE_WORDS.unreadable);
    expect(mainOf(form.text)).not.toMatch(/<form\b/);
  });

  it("AP16: delivered by email: one POST with exactly the invitation's fields, a 303 to People, and the banner once", async () => {
    const w = await world({ mail: true });
    const sent = await post(w, { ...VALID, email: "blake@example.org", roles: ["analyst", "rule_author"] });
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(PEOPLE_PAGE);
    const writes = w.conduit.calls.filter((c) => c.method === "POST");
    expect(writes.length).toBe(1);
    const body = JSON.parse(writes[0]?.body ?? "{}") as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["clearance", "email", "first_name", "last_name", "org_unit", "receivable_handling_codes", "roles", "username"]);
    expect(body).toEqual({ username: "blake.sample", first_name: "Blake", last_name: "Sample", email: "blake@example.org", clearance: "OFFICIAL", org_unit: "unit-north", receivable_handling_codes: ["OPEN"], roles: ["analyst", "rule_author"] });
    expect(writes[0]?.body).not.toContain(w.csrf);
    const after = await getAs(w, PEOPLE_PAGE);
    expect(textOf(mainOf(after.text))).toContain("An email with a link to set a password went to blake@example.org. They choose their own password there.");
    expect(textOf(mainOf((await getAs(w, PEOPLE_PAGE)).text))).not.toContain("An email with a link");
  });

  it("AP17: a one-time code: the POST's own 200 page shows it once; never in the session, the address, a redirect or the log; not stored", async () => {
    const w = await world({ mail: false });
    const sent = await post(w, VALID);
    expect(sent.status).toBe(200);
    expect(sent.headers["location"]).toBeUndefined();
    expect(sent.headers["cache-control"]).toMatch(/no-store/);
    const main = textOf(mainOf(sent.text));
    expect(main).toContain("Give this one-time code to Blake Sample in person. It is shown once, here; at first sign-in they choose their own password.");
    expect(sent.text.split(ONE_TIME_CODE).length - 1).toBe(1);
    // Nowhere it could rest: the session store, the log, the next page.
    for (const key of w.store.keys()) expect(await w.store.get(key)).not.toContain(ONE_TIME_CODE);
    expect(w.logged.join("\n")).not.toContain(ONE_TIME_CODE);
    expect((await getAs(w, PEOPLE_PAGE)).text).not.toContain(ONE_TIME_CODE);
    // A reload posts again: the Conduit refuses the name now held, and the page says so (no second code).
    const again = await post(w, VALID);
    expect(again.text).not.toContain(ONE_TIME_CODE);
    expect(textOf(mainOf(again.text))).toContain("That sign-in name or email address is already held.");
  });

  it("AP18: a clearance above the inviter's, or a code they do not hold, is the form again: the summary in words, the answers kept", async () => {
    for (const [fields, words] of [
      [{ clearance: "SECRET" }, "You cannot give a clearance above your own (SECRET asked)."],
      [{ receivable_handling_codes: ["OPEN", "RESTRICTED"] }, "You cannot give a handling code you do not hold yourself (RESTRICTED)."],
    ] as [Record<string, string | string[]>, string][]) {
      const w = await world();
      const sent = await post(w, { ...VALID, ...fields });
      expect(sent.status, words).toBe(403);
      const main = mainOf(sent.text);
      expect(main).toContain('class="govuk-error-summary"');
      expect(textOf(main)).toContain(words);
      expect(main).not.toMatch(/above_your_clearance|handling_code_you_do_not_hold/);
      expect(main).toContain('value="blake.sample"');
      expect(w.conduit.calls.filter((c) => c.method === "POST").length).toBe(1);
    }
  });

  it("AP19: a role beyond the inviter's rights (409) is the form again, naming the rights in the Help page's words", async () => {
    const w = await world();
    const sent = await post(w, { ...VALID, roles: ["analyst", "osprey-admin"] });
    expect(sent.status).toBe(409);
    expect(textOf(mainOf(sent.text))).toContain("You cannot give Administer system and Read audit: only someone who holds a right can give it.");
    expect(mainOf(sent.text)).not.toContain("beyond_your_rights");
  });

  it("AP20: a name already held, or a field refused, is said on its field; a required answer left empty is refused on the page", async () => {
    const w = await world();
    const held = await post(w, { ...VALID, username: "alex.example" });
    expect(held.status).toBe(409);
    // 0.7.5 batch 5: the field's own message, read as GOV.UK draws it.
    expect(fieldError(held.text, "username")).toContain("That sign-in name or email address is already held.");
    const pattern = await post(w, { ...VALID, username: "Blake Sample" });
    expect(pattern.status).toBe(422);
    expect(mainOf(pattern.text)).toMatch(/id="username-error"/);
    expect(textOf(mainOf(pattern.text))).toContain(ADMIN_INVITE_WORDS.usernameWrong);
    const before = w.conduit.calls.length;
    const empty = await post(w, { ...VALID, username: "", org_unit: "" });
    expect(empty.status).toBe(422);
    expect(textOf(mainOf(empty.text))).toContain(ADMIN_INVITE_WORDS.usernameMissing);
    expect(textOf(mainOf(empty.text))).toContain(ADMIN_INVITE_WORDS.unitMissing);
    expect(w.conduit.calls.slice(before).filter((c) => c.method === "POST")).toEqual([]);
  });

  it("AP21: details that cannot be read: no form, the React sentences, a 502", async () => {
    for (const [options, words] of [
      [{ me_answer: { status: 500, body: {} } }, "Your own clearance and handling codes could not be read"],
      [{ scheme_answer: { status: 200, body: { classification: "x" } } }, "This deployment's classifications and handling codes could not be read"],
      [{ roles_answer: { status: 503, body: {} } }, "The roles this deployment offers could not be read"],
    ] as const) {
      const res = await getAs(await world(options), FORM);
      expect(res.status, words).toBe(502);
      expect(textOf(mainOf(res.text))).toContain(words);
      expect(mainOf(res.text)).not.toMatch(/<form\b/);
    }
  });

  it("AP22: no anti-forgery token sends nothing; a post naming no write is the 404 page", async () => {
    const w = await world();
    const bare = await request(w.app).post(PEOPLE_PAGE).set("Cookie", w.cookie).type("form").send({ action: "invite", ...VALID });
    expect(bare.status).toBe(403);
    expect(notFoundProblems(await post(w, { ...VALID, action: "disable" }), await getAs(w, NOWHERE))).toEqual([]);
    expect(w.conduit.calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  it("AP23: with scripts off the form is a plain POST with the token first; no script, handler or style", async () => {
    const res = await getAs(await world(), FORM);
    const form = /<form\b([^>]*)>([\s\S]*?)<\/form>/.exec(mainOf(res.text));
    expect(form?.[1]).toMatch(/method="post" action="\/admin\?section=people"/);
    expect(form?.[2]).toMatch(/^\s*<input type="hidden" name="_csrf" value="[^"]+">/);
    expect(strip(res.text)).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
  });

  it("AP24: the form disables exactly the roles withheldRights withholds, for the same inputs", async () => {
    for (const rights of [[MANAGE_PEOPLE], [MANAGE_PEOPLE, "administer_system", "read_audit"]]) {
      const res = await getAs(await world({ reader: { rights } }), FORM);
      const disabled = choicesOf(res.text, "roles").filter((r) => r.disabled).map((r) => r.value);
      const ctx = { builtIn: BUILT_IN_RIGHTS, custom: [], giver: new Set(rights) };
      expect(disabled).toEqual(ROLES.map((r) => r.id).filter((id) => withheldRights([id], [], ctx).length > 0));
    }
  });
});
