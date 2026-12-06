/**
 * Admin › Roles' teams on the GOV.UK tree (slice AD3f2; ADR-112 Amendment 5 decisions 3 to 5; scenario AR, rows AR13 to AR22): a custom
 * role's own page, made a team with a name and a mailbox, its lead named or handed over, its cover set until a day or ended. The fixture
 * Conduit (`adminRolesConduit.ts`) refuses as `make_team_route`, `_member_of` and the lead and cover routes do, in their order (rule 15).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the role's page or its team drawn for a reader the Conduit refuses                       -> AR13 (access control)
 *  - the team's body anything but exactly {"display_name", "mailbox"}                         -> AR14
 *  - a mailbox the route refuses sent to it                                                   -> AR15
 *  - a member's id in the page's text, or the lead's body anything but exactly {"lead"}       -> AR16
 *  - a cover's refusal drawn as its code, or a date that is no date sent                      -> AR17
 *  - the end of a cover sending more than {"cover": null}                                     -> AR18
 *  - a member's refusal drawn as anything but its words                                       -> AR19
 *  - a team write by a reader without the right drawn as anything but the 404 page            -> AR20 (access control)
 *  - a post outside the anti-forgery check                                                    -> AR21
 *  - a control needing a script                                                               -> AR22
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_ROLES_WORDS } from "../../server/views/adminRolesWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { buttonsIn, choicesOf, errorSummaryOf, fieldOf, legendsIn } from "../batch5/support/read.js";
import { CHANGED_BY, MANAGE_PEOPLE, rolesConduit } from "./adminRolesConduit.js";
import type { CustomRoleWorld, PersonWorld, RolesConduit, RolesConduitOptions } from "./adminRolesConduit.js";

const ROLES = "/admin?section=roles";
const DESK = `${ROLES}&role=role-desk`;
const PLAIN = `${ROLES}&role=role-plain`;
const NOWHERE = "/nothing-is-served-here";

const conduits: RolesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const PEOPLE: PersonWorld[] = [
  { id: "p-ash", name: "Ash Example", username: "ash.example", roles: ["role:role-desk"] },
  { id: "p-bo", name: "Bo Sample", username: "bo.sample", roles: ["role:role-desk"] },
  { id: "p-nameless", name: null, username: "nameless.person", roles: ["role:role-desk"] },
  { id: "p-off", name: "Off Person", username: "off.person", roles: ["role:role-desk"], enabled: false },
  { id: "p-out", name: "Out Sider", username: "out.sider", roles: [] },
  { id: "p-svc", name: "Loader service", username: "svc.loader", roles: ["role:role-svc"], system_account: true },
];
const DESK_ROLE: CustomRoleWorld = { id: "role-desk", name: "Northern desk", rights: ["create_case"], holders: 4, team: { display_name: "Northern desk team", mailbox: "desk@example.org", lead: "p-ash", cover: "p-bo", cover_until: "2026-12-31" } };
const PLAIN_ROLE: CustomRoleWorld = { id: "role-plain", name: "Plain role", rights: ["read_reports"], holders: 0 };
const SVC_ROLE: CustomRoleWorld = { id: "role-svc", name: "Loaders", rights: ["run_pipelines"], holders: 1 };

interface World {
  app: Express;
  conduit: RolesConduit;
  cookie: string;
  csrf: string;
}

async function world(options: Partial<Omit<RolesConduitOptions, "readers">> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const custom = [structuredClone(DESK_ROLE), structuredClone(PLAIN_ROLE), structuredClone(SVC_ROLE)];
  const conduit = await rolesConduit({ readers: [{ token, rights: rights ?? [MANAGE_PEOPLE] }], custom, people: PEOPLE, ...rest });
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
const post = (w: World, fields: Record<string, string>) => request(w.app).post(ROLES).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, ...fields });
const writes = (c: RolesConduit): string[] => c.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.url} ${call.body ?? ""}`.trim());
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
async function isNotFound(w: World, res: { status: number; text: string }): Promise<boolean> {
  const nowhere = await getAs(w, NOWHERE);
  return res.status === 404 && steady(res.text) === steady(nowhere.text);
}
// 0.7.5 batch 5: the form is read as facts from the pack's markup (`test/batch5/support/read.ts`).
const radios = (html: string, name: string): string[] => choicesOf(html, name).map((c) => `${c.label}${c.checked ? " (chosen)" : ""}`);

describe("Admin › Roles' teams (the govuk tree)", () => {
  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("AR13: access control: a role's page, and its team, for a reader the Conduit refuses is the 404 page; a role it does not hold too", async () => {
    const w = await world({ rights: ["administer_system"] });
    expect(rightRefusalProblems(await getAs(w, DESK), "manage_people")).toEqual([]);
    expect(w.conduit.calls.map((c) => c.url)).toEqual(["/v1/admin/roles"]);
    const holder = await world();
    expect(await isNotFound(holder, await getAs(holder, `${ROLES}&role=role-nowhere`))).toBe(true);
    const res = await getAs(holder, DESK);
    expect(res.status).toBe(200);
    // The Admin frame's heading: the page's own name, no "Admin: " (the 6 December prototype).
    expect(textOf(/<h1>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe("Northern desk");
    expect(textOf(mainOf(res.text))).toContain("Lead: Ash Example; covering until 31 December 2026: Bo Sample. Acting today: Bo Sample.");
    // Who changed the role is sent and never drawn (the drafts' convention 3).
    expect(res.text).not.toContain(CHANGED_BY);
    // The catalogue links each custom role's page.
    expect(mainOf((await getAs(holder, ROLES)).text)).toContain('<a href="/admin?section=roles&amp;role=role-desk">Team for Northern desk</a>');
  });

  it("AR14: Make a team is one PUT with exactly {\"display_name\", \"mailbox\"}, then a 303 to the role and \"Made a team.\" once; again, \"Team saved.\"", async () => {
    const w = await world();
    const plain = mainOf((await getAs(w, PLAIN)).text);
    expect(textOf(plain)).toContain(ADMIN_ROLES_WORDS.notATeam);
    expect(buttonsIn(plain)).toContainEqual({ words: "Make a team", kind: "main" });
    const res = await post(w, { action: "team", role: "role-plain", display_name: "Plain team", mailbox: "plain@example.org" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(PLAIN);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/roles/role-plain/team ${JSON.stringify({ display_name: "Plain team", mailbox: "plain@example.org" })}`]);
    const after = await getAs(w, PLAIN);
    expect(textOf(mainOf(after.text))).toContain("Made a team.");
    expect(textOf(mainOf((await getAs(w, PLAIN)).text))).not.toContain("Made a team.");
    expect(buttonsIn(mainOf(after.text))).toContainEqual({ words: "Save team", kind: "main" });
    await post(w, { action: "team", role: "role-plain", display_name: "Plain team two", mailbox: "plain@example.org" });
    expect(textOf(mainOf((await getAs(w, PLAIN)).text))).toContain("Team saved.");
  });

  it("AR15: a mailbox that is not an email address, or an empty name, is refused on the page with the error summary, and nothing is sent", async () => {
    const w = await world();
    for (const [name, mailbox, said] of [["Plain team", "not-an-address", ADMIN_ROLES_WORDS.mailboxWrong], ["", "plain@example.org", ADMIN_ROLES_WORDS.nameMissingTeam], ["Plain team", "two words@example.org", ADMIN_ROLES_WORDS.mailboxWrong]] as const) {
      const res = await post(w, { action: "team", role: "role-plain", display_name: name, mailbox });
      expect(res.status, mailbox).toBe(422);
      expect(errorSummaryOf(res.text)?.title).toBe("There is a problem");
      expect(textOf(mainOf(res.text))).toContain(said);
      expect(mainOf(res.text)).toContain(`value="${mailbox}"`);
    }
    expect(writes(w.conduit)).toEqual([]);
  });

  it("AR16: the lead is radios of the members by name, never an id; Hand over is one PUT with exactly {\"lead\"}, then \"Lead saved.\"", async () => {
    const w = await world();
    const res = await getAs(w, DESK);
    expect(radios(res.text, "lead")).toEqual(["Ash Example (chosen)", "Bo Sample", "A member without a name", "Off Person"]);
    for (const id of ["p-ash", "p-bo", "p-nameless", "nameless.person"]) expect(textOf(mainOf(res.text)), id).not.toContain(id);
    expect(buttonsIn(mainOf(res.text))).toContainEqual({ words: "Hand over", kind: "main" });
    const handed = await post(w, { action: "lead", role: "role-desk", lead: "p-bo" });
    expect(handed.status).toBe(303);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/teams/role-desk/lead ${JSON.stringify({ lead: "p-bo" })}`]);
    const after = await getAs(w, DESK);
    expect(textOf(mainOf(after.text))).toContain("Lead saved.");
    // A cover who becomes lead stops covering.
    expect(textOf(mainOf(after.text))).toContain("Lead: Bo Sample. Acting today: Bo Sample.");
  });

  it("AR17: a cover is a member other than the lead and a real day; the lead chosen by hand and a past day are said in words; a day that is no date is refused on the page", async () => {
    const w = await world();
    expect(radios((await getAs(w, DESK)).text, "cover")).toEqual(["Bo Sample (chosen)", "A member without a name", "Off Person"]);
    const ok = await post(w, { action: "cover", role: "role-desk", cover: "p-nameless", "until-day": "5", "until-month": "1", "until-year": "2027" });
    expect(ok.status).toBe(303);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/teams/role-desk/cover ${JSON.stringify({ cover: "p-nameless", until: "2027-01-05" })}`]);
    expect(textOf(mainOf((await getAs(w, DESK)).text))).toContain("Cover saved.");
    for (const [fields, words, code] of [
      [{ cover: "p-ash", "until-day": "5", "until-month": "1", "until-year": "2027" }, "The lead cannot cover for themselves.", "cover_is_lead"],
      [{ cover: "p-bo", "until-day": "1", "until-month": "1", "until-year": "2026" }, "A cover needs a last day, today or later.", "cover_date"],
    ] as const) {
      const res = await post(w, { action: "cover", role: "role-desk", ...fields });
      expect(res.status, code).toBe(409);
      expect(textOf(mainOf(res.text)), code).toContain(words);
      expect(res.text, code).not.toContain(code);
    }
    w.conduit.calls.splice(0);
    for (const [d, m, y] of [["31", "2", "2027"], ["", "1", "2027"], ["5", "13", "2027"], ["5", "1", "27"]]) {
      const res = await post(w, { action: "cover", role: "role-desk", cover: "p-bo", "until-day": d as string, "until-month": m as string, "until-year": y as string });
      expect(res.status, `${d}/${m}/${y}`).toBe(422);
      expect(textOf(mainOf(res.text))).toContain(ADMIN_ROLES_WORDS.dateWrong);
    }
    expect(writes(w.conduit)).toEqual([]);
  });

  it("AR18: End cover is one PUT with exactly {\"cover\": null}, then \"Cover ended.\"", async () => {
    const w = await world();
    const res = await post(w, { action: "end-cover", role: "role-desk", cover: "p-bo", "until-day": "5", "until-month": "1", "until-year": "2027" });
    expect(res.status).toBe(303);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/teams/role-desk/cover ${JSON.stringify({ cover: null })}`]);
    const after = mainOf((await getAs(w, DESK)).text);
    expect(textOf(after)).toContain("Cover ended.");
    expect(textOf(after)).toContain("Lead: Ash Example. Acting today: Ash Example.");
    expect(after).not.toContain(">End cover<");
  });

  it("AR19: not_a_member, disabled and service_account are each said in the Conduit's words", async () => {
    const w = await world();
    for (const [fields, words, code] of [
      [{ action: "lead", role: "role-desk", lead: "p-out" }, "Only a member of the team may be its lead or cover.", "not_a_member"],
      [{ action: "lead", role: "role-desk", lead: "p-off" }, "Off Person is disabled.", "disabled"],
      [{ action: "lead", role: "role-desk", lead: "p-svc" }, "A service account owns nothing and is never a lead or cover.", "service_account"],
      [{ action: "team", role: "role-svc", display_name: "Loaders", mailbox: "loaders@example.org" }, "A service account is never a team member, and svc.loader holds this role: take it away first.", "service_account"],
    ] as const) {
      const res = await post(w, fields);
      expect(res.status, code).toBe(409);
      expect(textOf(mainOf(res.text)), code).toContain(words);
      expect(res.text, code).not.toContain(`"${code}"`);
      expect(res.text, code).not.toContain(`>${code}<`);
    }
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("AR20: access control: every team write by a reader without the right is the 404 page, and nothing is written; a lead for a role that is no team too", async () => {
    const w = await world({ rights: ["administer_system"] });
    const tries: Record<string, string>[] = [
      { action: "team", role: "role-plain", display_name: "Plain team", mailbox: "plain@example.org" },
      { action: "lead", role: "role-desk", lead: "p-bo" },
      { action: "cover", role: "role-desk", cover: "p-bo", "until-day": "5", "until-month": "1", "until-year": "2027" },
      { action: "end-cover", role: "role-desk" },
    ];
    for (const fields of tries) {
      expect(rightRefusalProblems(await post(w, fields), "manage_people"), fields["action"]).toEqual([]);
    }
    expect(writes(w.conduit)).toEqual([]);
    const holder = await world();
    expect(await isNotFound(holder, await post(holder, { action: "lead", role: "role-plain", lead: "p-bo" }))).toBe(true);
    expect(await isNotFound(holder, await post(holder, { action: "team", role: "role-nowhere", display_name: "X", mailbox: "x@example.org" }))).toBe(true);
    expect(writes(holder.conduit)).toEqual([]);
  });

  it("AR21: a team post with no anti-forgery token is refused and sends nothing", async () => {
    const w = await world();
    const bare: Record<string, string>[] = [{ action: "team", role: "role-plain", display_name: "Plain team", mailbox: "plain@example.org" }, { action: "lead", role: "role-desk", lead: "p-bo" }, { action: "end-cover", role: "role-desk" }];
    for (const fields of bare) {
      const res = await request(w.app).post(ROLES).set("Cookie", w.cookie).type("form").send(fields);
      expect(res.status, fields["action"]).toBe(403);
    }
    expect(writes(w.conduit)).toEqual([]);
  });

  it("AR22: the role's page has no script; each form is native, its radios in a fieldset with a legend, the last day a GOV.UK date input with its labels", async () => {
    const w = await world();
    const main = mainOf((await getAs(w, DESK)).text);
    expect(main).not.toMatch(/<script|\son[a-z]+=/i);
    expect(fieldOf(main, "display_name")?.label).toBe("Team name");
    expect(fieldOf(main, "mailbox")?.label).toBe("Team mailbox");
    expect(legendsIn(main)).toEqual(["Lead", "Cover", "Last day"]);
    for (const part of ["Day", "Month", "Year"]) expect(fieldOf(main, `until-${part.toLowerCase()}`)).toMatchObject({ label: part, type: "text" });
    expect(main).toContain('value="31"');
  });
});
