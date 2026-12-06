/**
 * Admin › Roles on the GOV.UK tree (slice AD3f1; ADR-145 decision 7 and Amendment 5; scenario AR, rows AR1 to AR12): the built-in roles
 * and the preset, the custom roles, a role made, copied and edited by form, and a role's versions. The fixture Conduit
 * (`adminRolesConduit.ts`) refuses as `custom_roles.role_refusal` does, in its order (rule 15).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a right shown by its id, or who changed a role drawn                                   -> AR1, AR9
 *  - the section offered or drawn for a reader the Conduit refuses                          -> AR2 (access control)
 *  - the versions drawn for a reader the Conduit refuses                                    -> AR3 (access control)
 *  - a copy carrying the preset's `gives`, or not the role's rights                         -> AR4
 *  - the write's body anything but exactly {"name", "rights"}                               -> AR5
 *  - a refusal's code drawn, or the answers lost                                            -> AR6
 *  - a right the giver cannot give offered                                                  -> AR7
 *  - a role the giver cannot change offered for editing                                     -> AR8
 *  - a write by a reader without the right drawn as anything but the 404 page               -> AR10 (access control)
 *  - a post outside the anti-forgery check                                                  -> AR11
 *  - a control needing a script, a box with no label                                        -> AR12
 */
import type * as Real from "@ospreyflow/glass-shared";
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { ADMIN_ROLES_WORDS } from "../../server/views/adminRolesWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { buttonsIn, choicesOf, errorSummaryOf, fieldOf, legendsIn, rowsIn, tablesIn } from "../batch5/support/read.js";
import { CHANGED_BY, MANAGE_PEOPLE, rolesConduit } from "./adminRolesConduit.js";
import type { CustomRoleWorld, RolesConduit, RolesConduitOptions } from "./adminRolesConduit.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds the new declarations to the package's own types.
type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [Conforms<typeof Real.ADMINISTRATION_RIGHTS, typeof Stub.ADMINISTRATION_RIGHTS>, Conforms<typeof Real.groupsFor, typeof Stub.groupsFor>] = [true, true];

const ROLES = "/admin?section=roles";
const NOWHERE = "/nothing-is-served-here";
const HOLDER = [MANAGE_PEOPLE, "administer_system", "manage_models", "read_audit"];

const conduits: RolesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const NORTH: CustomRoleWorld = {
  id: "role-north",
  name: "Northern desk",
  rights: ["create_case", "read_reports"],
  holders: 3,
  history: [
    { name: "North desk", rights: ["create_case"], at: "2026-11-01T09:00:00Z" },
    { name: "Northern desk", rights: ["create_case", "run_pipelines"], at: "2026-11-10T09:00:00Z" },
  ],
};
const AUDITORS: CustomRoleWorld = { id: "role-audit", name: "Auditors", rights: ["read_audit", "read_reports"], holders: 1 };

interface World {
  app: Express;
  conduit: RolesConduit;
  cookie: string;
  csrf: string;
}

async function world(options: Partial<Omit<RolesConduitOptions, "readers">> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await rolesConduit({ readers: [{ token, rights: rights ?? HOLDER }], custom: [NORTH, AUDITORS], ...rest });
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
/** A form post, the rights sent as the browser sends repeated boxes. */
const post = (w: World, fields: Record<string, string | string[]>) => {
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries({ _csrf: w.csrf, ...fields })) for (const one of Array.isArray(v) ? v : [v]) form.append(k, one);
  return request(w.app).post(ROLES).set("Cookie", w.cookie).type("form").send(form.toString());
};
const writes = (c: RolesConduit): string[] => c.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.url} ${call.body ?? ""}`.trim());
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
async function isNotFound(w: World, res: { status: number; text: string }): Promise<boolean> {
  const nowhere = await getAs(w, NOWHERE);
  return res.status === 404 && steady(res.text) === steady(nowhere.text);
}
// 0.7.5 batch 5: the form is read as facts from the pack's markup (`test/batch5/support/read.ts`).
const checkedOf = (html: string): string[] => choicesOf(html, "rights").filter((c) => c.checked).map((c) => c.value).sort();
const nameOf = (html: string): string | undefined => fieldOf(html, "name")?.value;

describe("Admin › Roles (the govuk tree)", () => {
  it("AR1: the catalogue: the built-in roles and the preset with their rights in words, then the custom roles with v{n}, rights and holders; no id and no changer", async () => {
    const w = await world();
    const res = await getAs(w, ROLES);
    expect(res.status).toBe(200);
    const main = mainOf(res.text);
    const text = textOf(main);
    expect(text).toContain(ADMIN_ROLES_WORDS.intro);
    expect(tablesIn(main).map((t) => t.caption)).toContain("Built-in roles");
    expect(text).toContain("Analyst Create case, Promote to dataset, Record assessment Copy Analyst into a new role");
    expect(text).toContain("Super user A preset: gives Analyst, Data Engineer, Rule author together");
    expect(text).toContain("Northern desk v3 Create case, Read reports 3 people Edit Northern desk Copy Northern desk into a new role Versions of Northern desk");
    expect(text).toContain("Auditors v1 Read audit, Read reports 1 person");
    for (const id of ["create_case", "osprey-admin", "super_user", "role-north", "role-audit"]) expect(text, id).not.toContain(id);
    expect(res.text).not.toContain(CHANGED_BY);
    // The catalogue is read first; then the frame's rights.
    expect(w.conduit.calls.map((c) => c.url)).toEqual(["/v1/admin/roles", "/v1/me/rights", "/v1/me/rights", "/v1/handling-scheme"]);
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("AR2: access control: a reader the Conduit refuses gets the 404 page, and the side navigation never offers Roles to them", async () => {
    const w = await world({ rights: ["administer_system"] });
    expect(rightRefusalProblems(await getAs(w, ROLES), "manage_people")).toEqual([]);
    expect(w.conduit.calls.map((c) => c.url)).toEqual(["/v1/admin/roles"]);
    // The form's pages too: the catalogue decides, and the giver's rights are not asked.
    for (const q of ["&role=new", "&role=new&copy=analyst", "&role=role-north&edit=1"]) {
      w.conduit.calls.splice(0);
      expect(rightRefusalProblems(await getAs(w, `${ROLES}${q}`), "manage_people"), q).toEqual([]);
      expect(w.conduit.calls.map((c) => c.url), q).toEqual(["/v1/admin/roles"]);
    }
    const index = await getAs(w, "/admin");
    expect(index.status).toBe(200);
    expect(mainOf(index.text)).not.toContain('href="/admin?section=roles"');
    const holder = await world();
    expect(mainOf((await getAs(holder, "/admin")).text)).toContain('<a href="/admin?section=roles">Roles and rights</a>');
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("AR3: access control: the versions of a role for a reader the Conduit refuses, or of a role it does not hold, are the 404 page", async () => {
    const w = await world({ rights: ["administer_system"] });
    expect(rightRefusalProblems(await getAs(w, `${ROLES}&role=role-north&versions=1`), "manage_people")).toEqual([]);
    expect(w.conduit.calls.map((c) => c.url)).toEqual(["/v1/admin/roles/role-north/versions"]);
    const holder = await world();
    expect(await isNotFound(holder, await getAs(holder, `${ROLES}&role=role-nowhere&versions=1`))).toBe(true);
    // (`&role=<id>` alone is the role's own page since slice AD3f2, so it is not among these.)
    for (const q of ["&role=role-north&team=1", "&role=role-north&edit=1&versions=1", "&copy=analyst", "&role=new&edit=1", "&role=role-north&edit=2", "&extra=1"]) {
      expect(await isNotFound(holder, await getAs(holder, `${ROLES}${q}`)), q).toBe(true);
    }
  });

  it("AR4: Copy Analyst is the form with Analyst (copy) and its rights ticked; the preset's copy carries its rights, never its roles", async () => {
    const w = await world();
    const res = await getAs(w, `${ROLES}&role=new&copy=analyst`);
    expect(res.status).toBe(200);
    // The Admin frame's heading: the page's own name, no "Admin: " (the 6 December prototype).
    expect(textOf(/<h1>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe("New role");
    expect(nameOf(res.text)).toBe("Analyst (copy)");
    expect(checkedOf(res.text)).toEqual(["create_case", "promote_to_dataset", "record_assessment"]);
    const preset = await getAs(w, `${ROLES}&role=new&copy=super_user`);
    expect(nameOf(preset.text)).toBe("Super user (copy)");
    expect(checkedOf(preset.text)).toEqual(["author_rules", "create_case", "edit_pipelines", "run_pipelines"]);
    expect(mainOf(preset.text)).not.toMatch(/value="(analyst|data_engineer|rule_author)"/);
    expect(await isNotFound(w, await getAs(w, `${ROLES}&role=new&copy=no-such-role`))).toBe(true);
  });

  it("AR5: saving a new role is one POST with exactly {\"name\", \"rights\"}, then a 303 and \"{name} saved as v1.\" once; an edit is one PUT and its next version", async () => {
    const w = await world();
    const res = await post(w, { action: "save", name: " Southern desk ", rights: ["read_reports", "create_case"] });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(ROLES);
    expect(writes(w.conduit)).toEqual([`POST /v1/admin/roles ${JSON.stringify({ name: "Southern desk", rights: ["read_reports", "create_case"] })}`]);
    expect(textOf(mainOf((await getAs(w, ROLES)).text))).toContain("Southern desk saved as v1.");
    expect(textOf(mainOf((await getAs(w, ROLES)).text))).not.toContain("saved as");
    w.conduit.calls.splice(0);
    const edit = await post(w, { action: "save", role: "role-north", name: "Northern desk", rights: ["create_case"] });
    expect(edit.status).toBe(303);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/roles/role-north ${JSON.stringify({ name: "Northern desk", rights: ["create_case"] })}`]);
    expect(textOf(mainOf((await getAs(w, ROLES)).text))).toContain("Northern desk saved as v4.");
  });

  it("AR6: each refusal is its sentence in the error summary, the answers kept, never its code; an empty name is refused on the page and nothing sent", async () => {
    const w = await world({ locks_out: ["role-north"] });
    const cases: [Record<string, string | string[]>, string, string][] = [
      [{ action: "save", name: "Analyst", rights: ["read_reports"] }, "A role called Analyst already exists.", "name_taken"],
      [{ action: "save", name: "Empty desk" }, "A role needs at least one right.", "no_rights"],
      [{ action: "save", name: "Both halves", rights: ["promote_to_dataset", "review_promotions"] }, "A role cannot hold both Promote to dataset and Review promotions: no role both proposes and approves the same kind of decision.", "forbidden_pair"],
      [{ action: "save", name: "Made up", rights: ["not_a_right"] }, "Not a right of this deployment: not_a_right.", "unknown_right"],
      [{ action: "save", role: "role-north", name: "Northern desk", rights: ["read_reports"] }, "This would leave nobody able to manage people: keep manage_people with at least one enabled person who has signed in.", "locks_out_administrators"],
    ];
    for (const [fields, words, code] of cases) {
      const res = await post(w, fields);
      expect(res.status, code).toBe(409);
      const main = mainOf(res.text);
      expect(errorSummaryOf(main)?.title, code).toBe("There is a problem");
      expect(textOf(main), code).toContain(words);
      expect(res.text, code).not.toContain(code);
      expect(nameOf(res.text), code).toBe(fields["name"]);
      const sent = fields["rights"];
      expect(checkedOf(res.text), code).toEqual((Array.isArray(sent) ? sent : []).filter((r) => r !== "not_a_right").sort());
    }
    w.conduit.calls.splice(0);
    for (const name of ["", "   ", "x".repeat(61)]) {
      const res = await post(w, { action: "save", name, rights: ["read_reports"] });
      expect(res.status).toBe(422);
      expect(textOf(mainOf(res.text))).toContain(name.length > 60 ? ADMIN_ROLES_WORDS.nameLong : ADMIN_ROLES_WORDS.nameMissing);
    }
    expect(writes(w.conduit)).toEqual([]);
  });

  it("AR7: a right the giver lacks is drawn disabled with its sentence; a post of it by hand is the Conduit's refusal, said", async () => {
    const w = await world({ rights: [MANAGE_PEOPLE] });
    const form = mainOf((await getAs(w, `${ROLES}&role=new`)).text);
    expect(choicesOf(form, "rights").find((c) => c.value === "administer_system")?.disabled).toBe(true);
    expect(form).toMatch(/value="administer_system" disabled aria-describedby="[^"]+-item-hint"/);
    expect(textOf(form)).toContain("You cannot give Administer system here: you do not hold it.");
    expect(choicesOf(form, "rights").find((c) => c.value === "manage_people")?.disabled).toBe(false);
    expect(form).toMatch(/value="manage_people" aria-describedby="[^"]+-item-hint"/);
    const copy = await getAs(w, `${ROLES}&role=new&copy=osprey-admin`);
    expect(checkedOf(copy.text)).toEqual(["manage_people"]);
    const res = await post(w, { action: "save", name: "Sneaky", rights: ["administer_system"] });
    expect(res.status).toBe(409);
    expect(textOf(mainOf(res.text))).toContain("You cannot give a right you do not hold: Administer system.");
  });

  it("AR8: a role that gives a right the giver lacks is not offered for editing: its sentence, and no Save", async () => {
    const w = await world({ rights: [MANAGE_PEOPLE] });
    const res = await getAs(w, `${ROLES}&role=role-audit&edit=1`);
    expect(res.status).toBe(200);
    const main = mainOf(res.text);
    expect(textOf(main)).toContain("You cannot change this role: it gives Read audit, which you do not hold.");
    expect(main).not.toContain("<form");
    expect(main).not.toContain(">Save<");
    const free = await getAs(w, `${ROLES}&role=role-north&edit=1`);
    expect(nameOf(free.text)).toBe("Northern desk");
    expect(checkedOf(free.text)).toEqual(["create_case", "read_reports"]);
    expect(mainOf(free.text)).toContain('<input type="hidden" name="role" value="role-north">');
  });

  it("AR9: the versions, v1 to v3 in order with name, rights and date; no changer", async () => {
    const w = await world();
    const res = await getAs(w, `${ROLES}&role=role-north&versions=1`);
    expect(res.status).toBe(200);
    // The Admin frame's heading: the page's own name, no "Admin: " (the 6 December prototype).
    expect(textOf(/<h1>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe("Versions of Northern desk");
    const rows = rowsIn(res.text).map((r) => r.join(" "));
    expect(rows).toEqual([
      "v1 North desk Create case 1 Nov 2026 09:00 UTC",
      "v2 Northern desk Create case, Run pipelines 10 Nov 2026 09:00 UTC",
      "v3 Northern desk Create case, Read reports 20 Nov 2026 09:00 UTC",
    ]);
    expect(res.text).not.toContain(CHANGED_BY);
    expect(w.conduit.calls.map((c) => c.url)).toEqual(["/v1/admin/roles/role-north/versions", "/v1/me/rights", "/v1/me/rights", "/v1/handling-scheme"]);
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("AR10: access control: a write by a reader without the right is the 404 page, and nothing is written", async () => {
    const w = await world({ rights: ["administer_system"] });
    const tries: Record<string, string | string[]>[] = [{ action: "save", name: "Southern desk", rights: ["read_reports"] }, { action: "save", role: "role-north", name: "Northern desk", rights: ["read_reports"] }];
    for (const fields of tries) {
      expect(rightRefusalProblems(await post(w, fields), "manage_people")).toEqual([]);
    }
    expect(writes(w.conduit)).toEqual([]);
    const holder = await world();
    const odd: Record<string, string | string[]>[] = [{ action: "save", role: "role-nowhere", name: "X", rights: ["read_reports"] }, { action: "delete", role: "role-north" }];
    for (const fields of odd) {
      expect(await isNotFound(holder, await post(holder, fields))).toBe(true);
    }
    expect(writes(holder.conduit)).toEqual([]);
  });

  it("AR11: a post with no anti-forgery token is refused and sends nothing", async () => {
    const w = await world();
    const res = await request(w.app).post(ROLES).set("Cookie", w.cookie).type("form").send({ action: "save", name: "Southern desk", rights: "read_reports" });
    expect(res.status).toBe(403);
    expect(writes(w.conduit)).toEqual([]);
  });

  it("AR12: no script; each place is a fieldset with its legend, each box labelled with its sentence; every action a link or a plain form", async () => {
    const w = await world();
    for (const path of [ROLES, `${ROLES}&role=new`, `${ROLES}&role=role-north&versions=1`]) {
      const main = mainOf((await getAs(w, path)).text);
      expect(main, path).not.toMatch(/<script|\son[a-z]+=/i);
    }
    const form = mainOf((await getAs(w, `${ROLES}&role=new`)).text);
    // 0.7.5 batch 5: each place said by its task name (REQ-050), read as facts from the pack's markup.
    expect(legendsIn(form)).toEqual(["Cases", "Analyse networks", "Rules and alerts", "Load data", "Reporting", "Administration"]);
    expect(fieldOf(form, "name")?.label).toBe("Role name");
    expect(choicesOf(form, "rights").find((c) => c.value === "read_reports")?.label).toBe("Read reports");
    expect(form).toMatch(/value="read_reports" aria-describedby="[^"]+-item-hint"/);
    expect(buttonsIn(form)).toEqual([{ words: "Save", kind: "main" }]);
  });
});
