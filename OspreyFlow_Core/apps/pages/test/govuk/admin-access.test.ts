/**
 * Admin's access pages on the GOV.UK tree (the owner's rulings R89 and R90 of 5 December 2026; ADR-145 Amendment 21, ADR-052
 * Amendments 13 and 14; the prototype's screens, wave 2f): Organisation and units, Cases with Change Author, a person's "What <name> can
 * reach" and unit choice, and the cases a dashboard pulls. Each against a fixture Conduit that refuses what the real routes refuse, in
 * their order (`adminPeopleConduit.ts`, `adminDashboardsConduit.ts`; rule 15).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a unit's counts, the people not on the list or the organisation's name not drawn                      -> OU1
 *  - a unit added with more than its name, a duplicate or a blank name not said in words, the words lost    -> OU2
 *  - Remove offered for a unit something belongs to, a refused removal not said                            -> OU3
 *  - the section offered or answered without manage_people                                                 -> OU4
 *  - a case's dataset, unit or Author not drawn, No Author not flagged, anything of the case's contents     -> CA1
 *  - Change Author sending anything but the account, a refusal said in the route's words                   -> CA2
 *  - Admin › Cases without administer_system                                                               -> CA3
 *  - a person's reach missing a part, or the unit typed rather than chosen from the list                   -> PR1
 *  - a dashboard's cases sent as anything but the ticked ids, a refusal not said                           -> DC1
 *  - a script, a hidden field a script would show                                                          -> OA1
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_CASES_WORDS as CW } from "../../server/views/adminCasesWords.js";
import { ADMIN_DASHBOARDS_WORDS as DW } from "../../server/views/adminDashboardsWords.js";
import { ADMIN_PERSON_WORDS as PW } from "../../server/views/adminPersonWords.js";
import { ADMIN_UNITS_WORDS as UW } from "../../server/views/adminUnitsWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { choicesOf } from "../batch5/support/read.js";
import { account, adminConduit, MANAGE_ORGANISATION, MANAGE_PEOPLE } from "./adminPeopleConduit.js";
import type { AdminConduit, AdminConduitOptions } from "./adminPeopleConduit.js";
import { MANAGE_DASHBOARDS, dashboardsConduit } from "./adminDashboardsConduit.js";
import type { DashboardsConduit } from "./adminDashboardsConduit.js";

const UNITS = "/admin?section=units";
const CASES = "/admin?section=cases";
const DASHBOARDS = "/admin?section=dashboards";

/** The Admin frame of the 6 December prototype (the adviser's NOTE_ADMIN_FRAME): the back link, the caption, the one heading. */
function adminFrameOf(html: string): { back: { text: string; href: string } | undefined; caption: string | undefined; h1: string | undefined; sectionList: boolean } {
  const main = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? "";
  // GOV.UK's back link: its address and its class in either order.
  const back = /<a\b(?=[^>]*class="govuk-back-link")[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(main);
  return {
    back: back ? { href: (back[1] as string).replace(/&amp;/g, "&"), text: textOf(back[2] as string).replace(/\s+/g, " ").trim() } : undefined,
    caption: /<span class="govuk-caption-m">([\s\S]*?)<\/span>/.exec(main)?.[1]?.trim(),
    h1: /<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(main)?.[1]?.replace(/<[^>]+>/g, "").trim(),
    sectionList: /aria-label="Admin sections"/.test(html),
  };
}
const NOWHERE = "/nothing-is-served-here";
const NORTH = "Intelligence unit, North";
const SOUTH = "Intelligence unit, South";

const stops: { stop(): Promise<void> }[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.stop();
});

const PEOPLE = [
  account({ id: "p-priya", username: "priya.shah", name: "Priya Shah", roles: ["analyst"], org_unit: NORTH, clearance: "OFFICIAL", receivable_handling_codes: ["H"] }),
  account({ id: "p-alex", username: "alex.morgan", name: "Alex Morgan", roles: ["analyst"], org_unit: NORTH }),
  account({ id: "p-rae", username: "rae.viewer", name: "Rae Viewer", roles: ["reports_viewer"], org_unit: NORTH }),
  account({ id: "p-chris", username: "chris.byrne", name: "Chris Byrne", roles: ["analyst"], org_unit: NORTH, enabled: false }),
  account({ id: "p-kim", username: "kim.hart", name: "Kim Hart", roles: ["analyst"], org_unit: "Intel North" }),
];

const CASE_ROWS = (): NonNullable<AdminConduitOptions["cases"]> => [
  { id: "c-fm", name: "Fenwick Moor throw-overs", unit: NORTH, dataset: { id: "pid", name: "Prison Intelligence Dataset (synthetic demo)" }, authors: [{ id: "p-priya", name: "Priya Shah" }], no_author: false },
  { id: "c-oc", name: "Old contraband review", unit: NORTH, dataset: { id: "pid", name: "Prison Intelligence Dataset (synthetic demo)" }, authors: [{ id: "p-chris", name: "Chris Byrne" }], no_author: true },
  { id: "c-south", name: "East's own case", unit: "Intelligence unit, East", dataset: null, authors: [{ id: "p-sam", name: "Sam South" }], no_author: false },
  { id: "c-home", name: "Prison Intelligence Dataset (synthetic demo)", unit: NORTH, dataset: { id: "pid", name: "Prison Intelligence Dataset (synthetic demo)" }, authors: [], no_author: true, home: true },
];

interface World {
  app: Express;
  conduit: AdminConduit;
  cookie: string;
  csrf: string;
}

async function world(rights: string[] = [MANAGE_PEOPLE, "administer_system"], options: Partial<AdminConduitOptions> = {}, unit = NORTH): Promise<World> {
  const token = bearer();
  const conduit = await adminConduit({
    // The access pages review M3: the administrator is of a unit, and every read is held to it as the real routes are.
    readers: [{ token, rights, clearance: "SECRET", codes: ["H"], unit }],
    people: PEOPLE.map((p) => ({ ...p })),
    units: [NORTH, SOUTH],
    cases: CASE_ROWS(),
    ...options,
  });
  stops.push(conduit);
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

const getAs = (w: { app: Express; cookie: string }, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postTo = (w: { app: Express; cookie: string; csrf: string }, path: string, fields: Record<string, string | string[]>) => {
  const pairs: [string, string][] = [["_csrf", w.csrf]];
  for (const [k, v] of Object.entries(fields)) for (const one of Array.isArray(v) ? v : [v]) pairs.push([k, one]);
  return request(w.app).post(path).set("Cookie", w.cookie).type("form").send(new URLSearchParams(pairs).toString());
};
const writes = (c: { calls: { method: string; url: string; body?: string }[] }): string[] => c.calls.filter((x) => x.method !== "GET").map((x) => `${x.method} ${x.url} ${x.body ?? ""}`.trim());
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const said = (html: string): string => textOf(mainOf(html)).replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const tableRows = (html: string): string[] =>
  [...(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(mainOf(html))?.[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) =>
    [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string).replace(/&quot;/g, '"').replace(/\s+/g, " ").trim()).join(" | "),
  );
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
async function isNotFound(w: World, res: { status: number; text: string }): Promise<boolean> {
  const nowhere = await getAs(w, NOWHERE);
  return res.status === 404 && steady(res.text) === steady(nowhere.text);
}
const scriptsOff = (html: string): string[] => {
  const found: string[] = [];
  for (const s of strip(html).matchAll(/<script\b([^>]*)>/g)) if (!/type="application\/json"/.test(s[1] as string)) found.push("a script");
  if (/\son[a-z]+\s*=/i.test(strip(html))) found.push("an event handler");
  return found;
};

describe("Admin › Organisation and units (R89)", () => {
  it("OU1: the organisation's name with Change, each unit with its people, datasets and cases, and each person whose unit is not on the list", async () => {
    const w = await world();
    const res = await getAs(w, UNITS);
    expect(res.status).toBe(200);
    // Review S1: the administrator's own unit is counted; another unit is named, not counted.
    expect(tableRows(res.text)).toEqual([`${NORTH} | 4 | 0 | 3`, `${SOUTH} | ${UW.notCounted} | ${UW.notCounted} | ${UW.notCounted}`]);
    expect(said(res.text)).toContain(UW.notOnTheList(1));
    expect(said(res.text)).toContain(UW.personNotOnTheList("Kim Hart", "Intel North"));
    expect(mainOf(res.text)).toContain('href="/admin?section=themes"');
    expect(said(res.text)).toContain(UW.unitsSays);
    // Another unit's counts not sent are said as not counted, never as none.
    const uncounted = await world(undefined, { units_answer: { status: 200, body: { units: [{ name: SOUTH, people: null, datasets: null, cases: null }], not_on_the_list: [] } } });
    expect(tableRows((await getAs(uncounted, UNITS)).text)).toEqual([`${SOUTH} | ${UW.notCounted} | ${UW.notCounted} | ${UW.notCounted}`]);
  });

  it("OU2: Add a unit is one POST of exactly the name, a 303 and a banner said once; a duplicate or a blank name is said at the field, the words kept", async () => {
    // ADR-145 Amendment 25 (R126): a holder of Manage the organisation adds a unit.
    const w = await world([MANAGE_PEOPLE, "administer_system", MANAGE_ORGANISATION]);
    const done = await postTo(w, UNITS, { action: "add", name: "  Intelligence unit, East " });
    expect([done.status, done.headers["location"]]).toEqual([303, UNITS]);
    expect(writes(w.conduit)).toEqual(['POST /v1/admin/units {"name":"  Intelligence unit, East "}']);
    const after = await getAs(w, UNITS);
    expect(said(after.text)).toContain(UW.added("Intelligence unit, East"));
    expect(said((await getAs(w, UNITS)).text)).not.toContain(UW.added("Intelligence unit, East"));
    for (const [typed, sentence, status] of [["intelligence UNIT,  north", UW.taken, 409], ["   ", UW.enterName, 422], ["x".repeat(61), UW.tooLong, 422]] as const) {
      w.conduit.calls.splice(0);
      const res = await postTo(w, UNITS, { action: "add", name: typed });
      expect(res.status, typed).toBe(status);
      expect(mainOf(res.text), typed).toMatch(/govuk-error-summary/);
      expect(said(res.text), typed).toContain(sentence);
      expect(/<input\b[^>]*id="unit-name"[^>]*>/.exec(mainOf(res.text))?.[0], typed).toContain(`value="${typed}"`);
      expect(res.text, typed).not.toContain("unit_taken");
    }
  });

  it("OU3: a unit's page offers Remove only when nothing belongs to it; a removal is one DELETE, a 303 and a banner; a refused one is said", async () => {
    const w = await world();
    // A holder of Manage the organisation (C3) is told North cannot be removed while something belongs to it, with no form.
    const holder = await world([MANAGE_PEOPLE, "administer_system", MANAGE_ORGANISATION]);
    const north = await getAs(holder, `${UNITS}&unit=${encodeURIComponent(NORTH)}`);
    expect(north.status).toBe(200);
    expect(said(north.text)).toContain(UW.notRemovable);
    expect(mainOf(north.text)).not.toMatch(/<form\b/);
    // Another unit is not counted for this administrator (review S1): its page says so.
    const south = await getAs(w, `${UNITS}&unit=${encodeURIComponent(SOUTH)}`);
    expect(said(south.text)).toContain(UW.notCounted);
    // C3 (R101): Remove is offered to a holder of Manage the organisation alone. South's own administrator without it sees South
    // counted and empty, and is told who can remove it, with no form; a removal sent all the same is refused and said.
    const plain = await world(undefined, {}, SOUTH);
    const theirs = await getAs(plain, `${UNITS}&unit=${encodeURIComponent(SOUTH)}`);
    expect(said(theirs.text)).toContain(UW.onlyOrganisation);
    expect(mainOf(theirs.text)).not.toMatch(/<form\b/);
    // The C3 review's S2: no "Remove this unit" heading over a part that can never apply to them.
    expect(said(theirs.text)).not.toContain(UW.removeHeading);
    expect(said(north.text)).toContain(UW.removeHeading);
    const notTheirs = await postTo(plain, UNITS, { action: "remove", unit: SOUTH });
    expect(notTheirs.status).toBe(403);
    expect(said(notTheirs.text)).toContain(UW.onlyOrganisation);
    // A holder sees it counted and empty: Remove is offered and done.
    const s = await world([MANAGE_PEOPLE, "administer_system", MANAGE_ORGANISATION], {}, SOUTH);
    const own = await getAs(s, `${UNITS}&unit=${encodeURIComponent(SOUTH)}`);
    expect(said(own.text)).toContain(UW.removable);
    s.conduit.calls.splice(0);
    const gone = await postTo(s, UNITS, { action: "remove", unit: SOUTH });
    expect([gone.status, gone.headers["location"]]).toEqual([303, UNITS]);
    expect(writes(s.conduit)).toEqual([`DELETE /v1/admin/units/${encodeURIComponent(SOUTH)}`]);
    expect(said((await getAs(s, UNITS)).text)).toContain(UW.removed(SOUTH));
    const refused = await postTo(await world([MANAGE_PEOPLE, MANAGE_ORGANISATION]), UNITS, { action: "remove", unit: NORTH });
    expect(refused.status).toBe(409);
    expect(said(refused.text)).toContain(UW.notEmpty);
    expect(await isNotFound(w, await getAs(w, `${UNITS}&unit=No%20such%20unit`))).toBe(true);
  });

  it("OU6: an administrator without Manage the organisation sees the list alone, told who can add a unit; an add sent all the same is refused and said, nothing added (R126)", async () => {
    const w = await world();
    const res = await getAs(w, UNITS);
    expect(res.status).toBe(200);
    expect(tableRows(res.text)).toEqual([`${NORTH} | 4 | 0 | 3`, `${SOUTH} | ${UW.notCounted} | ${UW.notCounted} | ${UW.notCounted}`]);
    expect(mainOf(res.text)).not.toMatch(/<form\b/);
    expect(mainOf(res.text)).not.toContain('id="unit-name"');
    expect(said(res.text)).not.toContain(UW.addHeading);
    expect(said(res.text)).toContain(UW.onlyOrganisationAdds);
    w.conduit.calls.splice(0);
    const sent = await postTo(w, UNITS, { action: "add", name: "Intelligence unit, East" });
    expect(sent.status).toBe(403);
    expect(said(sent.text)).toContain(UW.onlyOrganisationAdds);
    expect(said((await getAs(w, UNITS)).text)).not.toContain("Intelligence unit, East");
  });

  it("OU5: a holder of Manage the organisation sees every unit's people, datasets and cases counted (C3, R101)", async () => {
    const w = await world([MANAGE_PEOPLE, MANAGE_ORGANISATION]);
    const res = await getAs(w, UNITS);
    expect(res.status).toBe(200);
    expect(tableRows(res.text)).toEqual([`${NORTH} | 4 | 0 | 3`, `${SOUTH} | 0 | 0 | 0`]);
  });

  it("OU4: without manage_people the section and its writes are the page that is not there, and nothing is sent", async () => {
    const w = await world(["administer_system"]);
    // The Admin page names the missing right (slice A11), never the section's content.
    const res = await getAs(w, UNITS);
    expect(res.status).toBe(403);
    expect(said(res.text)).toContain("Manage people");
    expect(said(res.text)).not.toContain(NORTH);
    w.conduit.calls.splice(0);
    const posted = await postTo(w, UNITS, { action: "add", name: "East" });
    // The route judges a write: asked once, refused, said as the missing right, and nothing added.
    expect(posted.status).not.toBe(303);
    expect(said((await getAs(await world(), UNITS)).text)).not.toContain("East");
  });
});

describe("Admin › Cases (R90)", () => {
  it("CA1: every case of the unit with the dataset it reads, its unit and Author, No Author flagged; a case's page says who can work it; never its contents", async () => {
    const w = await world();
    const res = await getAs(w, CASES);
    expect(res.status).toBe(200);
    expect(tableRows(res.text)).toEqual([
      `Fenwick Moor throw-overs | Prison Intelligence Dataset (synthetic demo) | ${NORTH} | Priya Shah`,
      `Old contraband review | Prison Intelligence Dataset (synthetic demo) | ${NORTH} | ${CW.noAuthor}`,
      `Prison Intelligence Dataset (synthetic demo) | Prison Intelligence Dataset (synthetic demo) | ${NORTH} | ${CW.noAuthor}`,
    ]);
    expect(said(res.text)).toContain(CW.lede);
    const page = await getAs(w, `${CASES}&case=c-oc`);
    expect(said(page.text)).toContain(CW.who(NORTH));
    expect(said(page.text)).toContain(CW.stranded);
    // The access pages review M1: the people who may be the Author, by name, each radio sending their account id; no one typed.
    expect(said(page.text)).toContain(CW.changeHint(NORTH));
    expect(choicesOf(page.text, "account").map((c) => [c.value, c.checked])).toEqual([["p-alex", false], ["p-priya", false]]);
    expect(mainOf(page.text)).not.toMatch(/<input\b[^>]*name="account"[^>]*type="text"/);
    // Another unit's case is the page that is not there (M3).
    expect((await getAs(w, `${CASES}&case=c-south`)).status).toBe(404);
    // The case's id is in the form's value alone, never in the words.
    expect(said(page.text)).not.toContain("c-oc");
  });

  it("CA2: Change Author is one PUT naming the account, a 303 and a banner; a refusal is said in the page's words", async () => {
    const w = await world();
    const done = await postTo(w, CASES, { action: "author", case: "c-oc", account: "p-alex" });
    expect([done.status, done.headers["location"]]).toEqual([303, CASES]);
    expect(writes(w.conduit)).toEqual(["PUT /v1/admin/cases/c-oc/authors/p-alex"]);
    const after = await getAs(w, CASES);
    expect(said(after.text)).toContain(CW.changed("Alex Morgan", "Old contraband review"));
    // The name a person signs in with is no account id: refused (M1); another unit's case is not there (M3).
    const byName = await postTo(w, CASES, { action: "author", case: "c-fm", account: "alex.morgan" });
    expect(said(byName.text)).toContain(CW.cannot(NORTH));
    expect((await postTo(w, CASES, { action: "author", case: "c-south", account: "p-alex" })).status).toBe(404);
    expect(tableRows(after.text)[1]).toBe(`Old contraband review | Prison Intelligence Dataset (synthetic demo) | ${NORTH} | Alex Morgan`);
    const rae = await postTo(w, CASES, { action: "author", case: "c-fm", account: "p-rae" });
    expect(rae.status).toBe(409);
    expect(said(rae.text)).toContain(CW.cannot(NORTH));
    expect(rae.text).not.toContain("who can sign in</");
    const home = await postTo(w, CASES, { action: "author", case: "c-home", account: "p-alex" });
    expect(said(home.text)).toContain(CW.homeCase);
    const none = await postTo(w, CASES, { action: "author", case: "c-fm" });
    expect(none.status).toBe(422);
    expect(said(none.text)).toContain(CW.choose);
  });

  it("CA3: without administer_system, Admin › Cases and its writes are the page that is not there", async () => {
    const w = await world([MANAGE_PEOPLE]);
    const res = await getAs(w, CASES);
    expect(res.status).toBe(403);
    expect(said(res.text)).toContain("Administer system");
    expect(said(res.text)).not.toContain("Fenwick");
    const posted = await postTo(w, CASES, { action: "author", case: "c-oc", account: "p-alex" });
    expect(posted.status).not.toBe(303);
    expect(writes(w.conduit).filter((x) => x.startsWith("PUT"))).toEqual([]);
  });
});

describe("Admin › a person (R89, R90)", () => {
  it("PR1: what the person can reach, by unit, datasets, role, clearance and codes, and the unit chosen from the list, never typed", async () => {
    const w = await world();
    const res = await getAs(w, "/admin?section=people&person=p-priya");
    expect(res.status).toBe(200);
    expect(said(res.text)).toContain(PW.reachHeading("Priya Shah"));
    expect(said(res.text)).toContain(PW.reachWorks);
    expect(said(res.text)).toContain(NORTH);
    expect(choicesOf(res.text, "org_unit").map((c) => c.value)).toEqual([NORTH, SOUTH]);
    expect(choicesOf(res.text, "org_unit").filter((c) => c.checked).map((c) => c.value)).toEqual([NORTH]);
    // Kim's directory unit is not on the list, so not this administrator's unit: their page warns of it, and their reach is the
    // route's 404, said as a person not of the unit (the access pages review M3 and S2).
    const kim = await getAs(w, "/admin?section=people&person=p-kim");
    expect(said(kim.text)).toContain(PW.unitOffList("Intel North"));
    expect(said(kim.text)).toContain(PW.reachNotYours("Kim Hart"));
    expect(said(kim.text)).not.toContain(PW.reachUnread);
    expect(mainOf(res.text)).not.toMatch(/<input\b[^>]*name="org_unit"[^>]*type="text"/);
  });
});

describe("Admin › Dashboards: the cases each dashboard pulls (ADR-052 Amendment 14)", () => {
  async function dashWorld(): Promise<{ app: Express; conduit: DashboardsConduit; cookie: string; csrf: string }> {
    const token = bearer();
    const conduit = await dashboardsConduit({
      readers: [{ token, rights: [MANAGE_DASHBOARDS], clearance: "SECRET" }],
      dashboards: [{ client_id: "osprey-dashboard-orders", account_id: "svc-1", name: "orders", clearance: "OFFICIAL", org_unit: NORTH, chosen: ["c-fm"] }],
      cases: [{ id: "c-fm", name: "Fenwick Moor throw-overs" }, { id: "c-wf", name: "Wing F phones" }],
    });
    stops.push(conduit);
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

  it("DC1: a dashboard's page ticks the cases it pulls; Save is one PUT of exactly the ticked ids, a 303 and a banner; a refused choice is said", async () => {
    const w = await dashWorld();
    const list = await getAs(w, DASHBOARDS);
    expect(mainOf(list.text)).toContain('href="/admin?section=dashboards&amp;cases=osprey-dashboard-orders"');
    const page = await getAs(w, `${DASHBOARDS}&cases=osprey-dashboard-orders`);
    expect(page.status).toBe(200);
    expect(choicesOf(page.text, "case_ids").map((c) => [c.label, c.checked])).toEqual([["Fenwick Moor throw-overs", true], ["Wing F phones", false]]);
    w.conduit.calls.splice(0);
    const done = await postTo(w, DASHBOARDS, { action: "cases", client: "osprey-dashboard-orders", case_ids: ["c-fm", "c-wf"] });
    expect([done.status, done.headers["location"]]).toEqual([303, `${DASHBOARDS}&cases=osprey-dashboard-orders`]);
    expect(writes(w.conduit)).toEqual(['PUT /v1/admin/dashboards/osprey-dashboard-orders/cases {"case_ids":["c-fm","c-wf"]}']);
    const after = await getAs(w, `${DASHBOARDS}&cases=osprey-dashboard-orders`);
    expect(said(after.text)).toContain(DW.casesSaved("osprey-dashboard-orders"));
    expect(choicesOf(after.text, "case_ids").filter((c) => c.checked).length).toBe(2);
    const none = await postTo(w, DASHBOARDS, { action: "cases", client: "osprey-dashboard-orders" });
    expect(none.status).toBe(303);
    expect(writes(w.conduit).at(-1)).toBe('PUT /v1/admin/dashboards/osprey-dashboard-orders/cases {"case_ids":[]}');
    const refused = await postTo(w, DASHBOARDS, { action: "cases", client: "osprey-dashboard-orders", case_ids: ["c-elsewhere"] });
    expect(refused.status).toBe(422);
    expect(said(refused.text)).toContain(DW.caseRefused);
    const unknown = await getAs(w, `${DASHBOARDS}&cases=osprey-dashboard-gone`);
    expect(unknown.status).toBe(404);
  });

  async function twoUnits(): Promise<{ app: Express; conduit: DashboardsConduit; cookie: string; csrf: string }> {
    const token = bearer();
    const conduit = await dashboardsConduit({
      readers: [{ token, rights: [MANAGE_DASHBOARDS], clearance: "SECRET", unit: NORTH }],
      dashboards: [
        { client_id: "osprey-dashboard-orders", account_id: "svc-1", name: "orders", clearance: "OFFICIAL", org_unit: NORTH, chosen: ["c-fm", "c-wf"] },
        { client_id: "osprey-dashboard-south", account_id: "svc-2", name: "south", clearance: "OFFICIAL", org_unit: SOUTH, chosen: ["c-fm"] },
      ],
      cases: [{ id: "c-fm", name: "Fenwick Moor throw-overs" }, { id: "c-wf", name: "Wing F phones" }],
    });
    stops.push(conduit);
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
    return { app, conduit, cookie, csrf: csrfFromPage(home.text) };
  }

  it("DC5: a reader of two units has each unit's dashboards as their own, and a third unit's as another's (the fake's unit_among)", async () => {
    const EAST = "Intelligence unit, East";
    const token = bearer();
    const conduit = await dashboardsConduit({
      readers: [{ token, rights: [MANAGE_DASHBOARDS], clearance: "SECRET", units: [NORTH, EAST] }],
      dashboards: [
        { client_id: "osprey-dashboard-orders", account_id: "svc-1", name: "orders", clearance: "OFFICIAL", org_unit: NORTH, chosen: ["c-fm"] },
        { client_id: "osprey-dashboard-east", account_id: "svc-2", name: "east", clearance: "OFFICIAL", org_unit: EAST, chosen: [] },
        { client_id: "osprey-dashboard-south", account_id: "svc-3", name: "south", clearance: "OFFICIAL", org_unit: SOUTH, chosen: ["c-fm"] },
      ],
      cases: [{ id: "c-fm", name: "Fenwick Moor throw-overs" }],
    });
    stops.push(conduit);
    const app = createApp({
      store: new MemorySessionStore({ clock: testClock() }),
      identityProvider: providerFor(token),
      sessionSecret: generateSecret(48),
      pages: PAGES,
      tree: "govuk",
      forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    });
    const cookie = cookieFrom(await request(app).get("/session/sign-in"));
    const w = { app, conduit, cookie, csrf: "" };
    const list = mainOf((await getAs(w, DASHBOARDS)).text);
    expect(list).toContain("cases=osprey-dashboard-orders");
    expect(list).toContain("cases=osprey-dashboard-east");
    expect(list).not.toContain("cases=osprey-dashboard-south");
    expect((await getAs(w, `${DASHBOARDS}&cases=osprey-dashboard-east`)).status).toBe(200);
    expect((await getAs(w, `${DASHBOARDS}&cases=osprey-dashboard-south`)).status).toBe(404);
  });

  it("DC4: another unit's dashboard is offered no action the Conduit refuses; Figures follows the chosen cases; the last column is Actions (the conductor's FE10 review)", async () => {
    const w = await twoUnits();
    const list = mainOf((await getAs(w, DASHBOARDS)).text);
    const heads = [...list.matchAll(/<th\b[^>]*scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((h) => textOf(h[1] ?? "").trim());
    expect(heads.at(-1)).toBe("Actions");
    expect(list).not.toContain("cases=osprey-dashboard-south");
    expect(list).not.toContain("remove=osprey-dashboard-south");
    expect(list).toContain("cases=osprey-dashboard-orders");
    const rows = [...(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(list)?.[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => r[1] ?? "");
    expect(rows[0]).toContain("Never pulled yet");
    expect(rows[0]).not.toContain("no case is chosen");
    // The page asked for another unit's dashboard's removal draws the not-found page, and nothing is removed.
    expect((await getAs(w, `${DASHBOARDS}&remove=osprey-dashboard-south`)).status).toBe(404);
    expect(w.conduit.dashboards.map((d) => d.client_id)).toEqual(["osprey-dashboard-orders", "osprey-dashboard-south"]);
  });

  it("DC3: the list says the cases each of the reader's unit's dashboards reads and nothing of another unit's; a dashboard's page says its unit and clearance; Register is the green button (FE10 gaps)", async () => {
    const token = bearer();
    const conduit = await dashboardsConduit({
      readers: [{ token, rights: [MANAGE_DASHBOARDS], clearance: "SECRET", unit: NORTH }],
      dashboards: [
        { client_id: "osprey-dashboard-orders", account_id: "svc-1", name: "orders", clearance: "OFFICIAL", org_unit: NORTH, chosen: ["c-fm", "c-wf"] },
        { client_id: "osprey-dashboard-south", account_id: "svc-2", name: "south", clearance: "OFFICIAL", org_unit: SOUTH, chosen: ["c-fm"] },
      ],
      cases: [{ id: "c-fm", name: "Fenwick Moor throw-overs" }, { id: "c-wf", name: "Wing F phones" }],
    });
    stops.push(conduit);
    const app = createApp({
      store: new MemorySessionStore({ clock: testClock() }),
      identityProvider: providerFor(token),
      sessionSecret: generateSecret(48),
      pages: PAGES,
      tree: "govuk",
      forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    });
    const cookie = cookieFrom(await request(app).get("/session/sign-in"));
    const w = { app, conduit, cookie, csrf: "" };
    const list = (await getAs(w, DASHBOARDS)).text;
    const rows = [...(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(mainOf(list))?.[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => r[1] ?? "");
    expect(mainOf(list)).toMatch(/<th\b[^>]*>\s*Cases it reads\s*<\/th>/);
    expect(rows[0]).toMatch(/Fenwick Moor throw-overs<br>Wing F phones/);
    expect(rows[1]).toContain("Another unit&#39;s");
    expect(rows[1]).not.toMatch(/Fenwick Moor|Wing F/);
    expect(mainOf(list)).toMatch(/<a href="\/admin\?section=dashboards&amp;new=1"[^>]*class="govuk-button"[^>]*>\s*Register a dashboard\s*<\/a>/);
    const page = await getAs(w, `${DASHBOARDS}&cases=osprey-dashboard-orders`);
    expect(said(page.text)).toContain(`Cases of ${NORTH}. It reads their figures at OFFICIAL or below. Each change is audited.`);
    expect(conduit.calls.map((c) => `${c.method} ${c.url}`)).toContain("GET /v1/admin/dashboards/osprey-dashboard-orders");
    // Another unit's dashboard is the routes' 404: not there, and nothing of it is said.
    expect((await getAs(w, `${DASHBOARDS}&cases=osprey-dashboard-south`)).status).toBe(404);
  });

  it("OF1: FE10's and C3's pages are the Admin frame: ‹ Admin, the group's caption and the heading; one level down ‹ the parent and the parent as the caption (the 6 December prototype)", async () => {
    const d = await dashWorld();
    expect(adminFrameOf((await getAs(d, DASHBOARDS)).text)).toEqual({ back: { text: "Admin", href: "/admin" }, caption: "What people see", h1: "Dashboards", sectionList: false });
    expect(adminFrameOf((await getAs(d, `${DASHBOARDS}&cases=osprey-dashboard-orders`)).text)).toEqual({
      back: { text: "Dashboards", href: DASHBOARDS }, caption: "Dashboards", h1: "Which cases does osprey-dashboard-orders read?", sectionList: false,
    });
    const u = await world([MANAGE_PEOPLE, "administer_system", MANAGE_ORGANISATION]);
    expect(adminFrameOf((await getAs(u, UNITS)).text)).toEqual({ back: { text: "Admin", href: "/admin" }, caption: "People and access", h1: "Organisation and units", sectionList: false });
    expect(adminFrameOf((await getAs(u, `${UNITS}&unit=${encodeURIComponent(NORTH)}`)).text)).toEqual({
      back: { text: "Organisation and units", href: UNITS }, caption: "Units", h1: NORTH, sectionList: false,
    });
  });

  it("DC2: the list and a dashboard's page say what the prototype says, and nothing of the case Author's grant C4 removed (FE10)", async () => {
    const w = await dashWorld();
    const listPage = (await getAs(w, DASHBOARDS)).text;
    const list = mainOf(listPage);
    expect(said(listPage)).toContain(
      "A dashboard shows a unit's figures to people who don't open cases. You choose which cases each dashboard reads; nobody gives it access one case at a time. It never reads above the clearance you give it.",
    );
    expect(list).not.toMatch(/Author/);
    expect(list).toContain(">Account<");
    const page = (await getAs(w, `${DASHBOARDS}&cases=osprey-dashboard-orders`)).text;
    expect(textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(page)?.[1] ?? "").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim()).toBe("Which cases does osprey-dashboard-orders read?");
    expect(mainOf(page)).toMatch(/<button[^>]*>\s*Save\s*<\/button>/);
    await postTo(w, DASHBOARDS, { action: "cases", client: "osprey-dashboard-orders", case_ids: ["c-fm"] });
    expect(said((await getAs(w, `${DASHBOARDS}&cases=osprey-dashboard-orders`)).text)).toContain("The cases osprey-dashboard-orders reads are saved.");
  });
});

describe("the access pages with scripts off", () => {
  it("OA1: each page is whole without a script", async () => {
    const w = await world();
    for (const path of [UNITS, `${UNITS}&unit=${encodeURIComponent(SOUTH)}`, CASES, `${CASES}&case=c-oc`, "/admin?section=people&person=p-priya"]) {
      const res = await getAs(w, path);
      expect(res.status, path).toBe(200);
      expect(scriptsOff(res.text), path).toEqual([]);
    }
  });
});
