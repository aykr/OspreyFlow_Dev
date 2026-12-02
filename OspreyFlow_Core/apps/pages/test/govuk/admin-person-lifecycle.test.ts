/**
 * Disabling a person with *Transfer to…*, enabling, removing, and naming an Author, as GOV.UK forms on Admin › People (slice AD3e2;
 * ADR-145 decision 6 and Amendments 5 and 9; ADR-112 Amendment 3; ADR-152 decisions 5 and 12; scenario AP, rows AP38 to AP50, written
 * first). The proof is the real service for the GOV.UK tree over the People fixture Conduit, which refuses as the real routes do, in their
 * order (`adminPeopleConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the plan drawn for a person the Conduit refuses, or a recipient offered who cannot take an item                  -> AP38, AP39
 *  - a transfer sent short, with more than its kind, id and recipient, or a disable without every choice              -> AP40, AP41
 *  - a refusal said by its code, an incomplete disable said as a failure alone, or a provider's own words shown       -> AP42
 *  - an enable with a body, a removal on the first press or where it is not offered                                    -> AP43, AP44
 *  - a removal refusal said by its code                                                                                -> AP45
 *  - a case's id in the text, an Author named by more than one call, a refusal said by its code                       -> AP46, AP47
 *  - a write by a person without the right told anything but the unknown path's page, or done without the token       -> AP48, AP49
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { removalWords } from "@ospreyflow/glass-shared";
import type * as Real from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { ADMIN_LIFECYCLE_WORDS } from "../../server/views/adminLifecycleWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { choiceGroupsIn } from "../batch5/support/read.js";
import { MANAGE_PEOPLE, account, adminConduit } from "./adminPeopleConduit.js";
import type { Account, AdminConduit, AdminConduitOptions, Reader } from "./adminPeopleConduit.js";

type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [Conforms<typeof Real.removalWords, typeof Stub.removalWords>, Conforms<typeof Real.clearsMarking, typeof Stub.clearsMarking>] = [true, true];

const PEOPLE_PAGE = "/admin?section=people";
const BLAKE = "/admin?section=people&person=p-blake";
const PLAN = `${BLAKE}&disable=plan`;
const REMOVE = `${BLAKE}&remove=confirm`;
const NOWHERE = "/nothing-is-served-here";

const conduits: AdminConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

function people(): Account[] {
  return [
    account({ id: "p-morgan", username: "morgan.manager", name: "Morgan Manager", roles: ["osprey-admin"], clearance: "SECRET", org_unit: "unit-north" }),
    account({ id: "p-blake", username: "blake.sample", name: "Blake Sample", roles: ["analyst"], clearance: "OFFICIAL", org_unit: "unit-north" }),
    account({ id: "p-casey", username: "casey.test", name: "Casey Test", roles: ["analyst"], clearance: "OFFICIAL", org_unit: "unit-north" }),
    account({ id: "p-drew", username: "drew.placeholder", name: "Drew Placeholder", roles: ["analyst"], enabled: false, clearance: "SECRET" }),
    account({ id: "p-svc", username: "svc.loader", name: "Loader service", roles: ["loader"], system_account: true, clearance: "SECRET" }),
  ];
}
const PLAN_ITEMS = {
  items: [
    { kind: "investigation", id: "case-estuary", label: "Estuary (case)", investigation_id: null, needs_clearance: null },
    { kind: "view", id: "view-harbour", label: "Harbour view (view)", investigation_id: "case-estuary", needs_clearance: "SECRET" },
    { kind: "board", id: "board-ferry", label: "Ferry board (board)", investigation_id: "case-estuary", needs_clearance: null },
  ],
  not_yet_listed: ["dashboards"],
};

interface World {
  app: Express;
  conduit: AdminConduit;
  cookie: string;
  csrf: string;
  selfId: string;
}

async function world(options: Partial<Omit<AdminConduitOptions, "readers">> & { reader?: Partial<Reader>; withSelf?: boolean } = {}): Promise<World> {
  const token = bearer();
  const selfId = `id-${token.slice(0, 6)}`;
  const { reader, withSelf, ...rest } = options;
  const world = people();
  if (withSelf === true) world.push(account({ id: selfId, username: "self.giver", name: "Self Giver", roles: ["osprey-admin"] }));
  const conduit = await adminConduit({
    readers: [{ token, rights: [MANAGE_PEOPLE], clearance: "SECRET", codes: ["OPEN"], ...reader }],
    people: world,
    plans: { "p-blake": PLAN_ITEMS },
    without_author: [{ investigation_id: "case-moorland", name: "Moorland" }, { investigation_id: "case-fenland", name: "Fenland" }],
    ...rest,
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
  return { app, conduit, cookie, csrf: csrfFromPage(home.text), selfId };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const post = (w: World, fields: Record<string, string | string[]>) => request(w.app).post(PEOPLE_PAGE).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, person: "p-blake", ...fields });
const writes = (c: AdminConduit): string[] => c.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.url} ${call.body ?? ""}`.trim());
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
const notFoundProblems = (a: { status: number; text: string }, b: { status: number; text: string }): string[] =>
  a.status === 404 && b.status === 404 && steady(a.text) === steady(b.text) ? [] : [`the answer (${a.status}) is not the page of a path nothing serves`];
/** Each select of the page: its label and its options' words. */
/** 0.7.5 batch 5: each choice, radios while it is short and a select once it is long (REQ-006), read as facts (`test/batch5/support/read.ts`). */
function selects(html: string): { label: string; options: string[] }[] {
  return choiceGroupsIn(html).map((g) => ({ label: g.label, options: g.options }));
}
// Each select is named by its item (catch-up, 29 November 2026), never by its place.
const TRANSFERS = { action: "disable", "to:investigation:case-estuary": "p-morgan", "to:view:view-harbour": "p-morgan", "to:board:board-ferry": "p-casey" };

describe("disable, enable, remove and name an Author (the govuk tree)", () => {
  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("AP38: Disable… on an enabled person's page opens the plan; a person without the right gets the 404 page", async () => {
    const w = await world();
    expect(mainOf((await getAs(w, BLAKE)).text)).toContain('href="/admin?section=people&amp;person=p-blake&amp;disable=plan"');
    expect((await getAs(w, PLAN)).status).toBe(200);
    const v = await world({ reader: { rights: ["administer_system"] } });
    expect(rightRefusalProblems(await getAs(v, PLAN), "manage_people")).toEqual([]);
  });

  it("AP39: the plan in React's words, one Transfer to per item, only enabled people who clear its marking, and the kinds not listed", async () => {
    const res = await getAs(await world(), PLAN);
    const text = textOf(mainOf(res.text));
    expect(text).toContain("Blake Sample answers for 3 things. Choose who takes each one: nothing is deleted, and every transfer is audited.");
    expect(text).toContain("Not listed here yet: dashboards.");
    const s = selects(res.text);
    expect(s.map((x) => x.label)).toEqual(["Transfer to, for Estuary (case)", "Transfer to, for Harbour view (view)", "Transfer to, for Ferry board (board)"]);
    // Radios, as the lists are short (REQ-006): no "Transfer to…" placeholder to choose.
    expect(s[0]?.options).toEqual(["Morgan Manager (morgan.manager)", "Casey Test (casey.test)"]);
    expect(s[1]?.options).toEqual(["Morgan Manager (morgan.manager)"]);
    expect(textOf(res.text)).not.toMatch(/p-morgan|p-casey|case-estuary/);
  });

  it("AP40: Transfer and disable is one POST with exactly each item's kind, id and recipient, then a 303 and a banner", async () => {
    const w = await world();
    const sent = await post(w, TRANSFERS);
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(BLAKE);
    expect(writes(w.conduit)).toEqual([
      'POST /v1/admin/people/p-blake/disable {"transfers":[{"kind":"investigation","id":"case-estuary","to":"p-morgan"},{"kind":"view","id":"view-harbour","to":"p-morgan"},{"kind":"board","id":"board-ferry","to":"p-casey"}]}',
    ]);
    expect(textOf(mainOf((await getAs(w, BLAKE)).text))).toContain("Blake Sample is disabled.");
    // Nothing owned: Confirm disabling, one POST with no transfers.
    const v = await world({ plans: {} });
    expect(textOf(mainOf((await getAs(v, PLAN)).text))).toContain("Confirm disabling");
    expect((await post(v, { action: "disable" })).status).toBe(303);
    expect(writes(v.conduit)).toEqual(['POST /v1/admin/people/p-blake/disable {"transfers":[]}']);
  });

  // Catch-up, 29 November 2026: the selects were named by place (`to_1`…), matched against the plan read again at the post, so a plan
  // that changed between the page and the post gave a choice to another item. Each select now names its item.
  it("AP40: each choice goes to the item it was made for, even when the plan changed between the page and the post", async () => {
    const plans = { "p-blake": { ...PLAN_ITEMS, items: [...PLAN_ITEMS.items] } };
    const w = await world({ plans });
    const page = await getAs(w, PLAN);
    const fields = choiceGroupsIn(page.text).map((g) => ({ label: g.label, name: g.name }));
    expect(fields.length).toBe(3);
    const chosen: Record<string, string> = { action: "disable" };
    for (const f of fields) chosen[f.name] = f.label.includes("Ferry") ? "p-casey" : "p-morgan";
    plans["p-blake"].items.reverse();
    const sent = await post(w, chosen);
    expect(sent.status).toBe(303);
    const sentBody = writes(w.conduit)[0]?.replace(/^POST \S+ /, "") ?? "{}";
    const transfers = (JSON.parse(sentBody) as { transfers: { kind: string; id: string; to: string }[] }).transfers;
    expect([...transfers].sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { kind: "board", id: "board-ferry", to: "p-casey" },
      { kind: "investigation", id: "case-estuary", to: "p-morgan" },
      { kind: "view", id: "view-harbour", to: "p-morgan" },
    ]);
  });

  it("AP42: a refusal's words name no account or item id: the recipient by their name, and a plan that changed in the page's words", async () => {
    const refused = await world({ refused_recipients: ["p-casey"] });
    const r = await post(refused, TRANSFERS);
    expect(r.status).toBe(409);
    // Visible words: an option's value is an account id by design, and never shown.
    expect(textOf(mainOf(r.text))).not.toContain("p-casey");
    expect(textOf(mainOf(r.text))).toContain("Casey Test");
    const moved = await world({ not_in_plan: true });
    const m = await post(moved, TRANSFERS);
    expect(m.status).toBe(409);
    expect(textOf(mainOf(m.text))).not.toContain("board-ferry");
    expect(textOf(mainOf(m.text))).toContain(ADMIN_LIFECYCLE_WORDS.notInPlan);
  });

  it("AP41: a choice left empty is refused on the page, naming the item, and nothing is sent", async () => {
    const w = await world();
    const sent = await post(w, { ...TRANSFERS, "to:view:view-harbour": "" });
    expect(sent.status).toBe(422);
    expect(textOf(mainOf(sent.text))).toContain(ADMIN_LIFECYCLE_WORDS.chooseFor("Harbour view (view)"));
    expect(writes(w.conduit)).toEqual([]);
  });

  it("AP42: the disable's refusals in words, the plan again; an incomplete disable says what stands and draws the plan afresh", async () => {
    const own = await world({ withSelf: true, plans: {} });
    const mine = await request(own.app).post(PEOPLE_PAGE).set("Cookie", own.cookie).type("form").send({ _csrf: own.csrf, action: "disable", person: own.selfId });
    expect(mine.status).toBe(409);
    expect(textOf(mainOf(mine.text))).toContain("You cannot disable your own account.");
    const refused = await world({ refused_recipients: ["p-casey"] });
    const r = await post(refused, TRANSFERS);
    expect(r.status).toBe(409);
    // The Conduit's own sentence, the recipient by their name (the real one begins with their account id).
    expect(textOf(mainOf(r.text))).toContain("Ferry board (board): Casey Test is not cleared to the marking it needs; choose someone who is.");
    expect(selects(r.text).length).toBe(3);
    expect(mainOf(r.text)).not.toContain("recipient_refused");
    const incomplete = await world({ disable_incomplete: true });
    const i = await post(incomplete, TRANSFERS);
    expect(i.status).toBe(502);
    expect(textOf(mainOf(i.text))).toContain(ADMIN_LIFECYCLE_WORDS.incomplete);
    expect(i.text).not.toContain("idp.internal");
    // The transfers made stand (`app.py`: "The transfers just made stand"), so the plan read afresh holds nothing left to transfer.
    expect(selects(i.text).length).toBe(0);
  });

  it("AP43: Enable on a disabled person's page is one POST with no body, then a 303 and a banner", async () => {
    const w = await world();
    const page = await getAs(w, "/admin?section=people&person=p-drew");
    expect(mainOf(page.text)).toMatch(/name="action" value="enable"/);
    const sent = await request(w.app).post(PEOPLE_PAGE).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, action: "enable", person: "p-drew" });
    expect(sent.status).toBe(303);
    expect(writes(w.conduit)).toEqual(["POST /v1/admin/people/p-drew/enable"]);
    expect(textOf(mainOf((await getAs(w, "/admin?section=people&person=p-drew")).text))).toContain("Drew Placeholder is enabled.");
  });

  it("AP44: Remove… asks first in React's words; confirming is one DELETE and a 303 to People; not offered on Entra ID or for a service account", async () => {
    const w = await world();
    const confirm = await getAs(w, REMOVE);
    expect(textOf(mainOf(confirm.text))).toContain(removalWords({ name: "Blake Sample", username: "blake.sample" }));
    expect(writes(w.conduit)).toEqual([]);
    const sent = await post(w, { action: "remove" });
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(PEOPLE_PAGE);
    expect(writes(w.conduit)).toEqual(["DELETE /v1/admin/people/p-blake"]);
    expect(textOf(mainOf((await getAs(w, PEOPLE_PAGE)).text))).toContain("Blake Sample's account is removed.");
    for (const [options, path] of [[{ sign_in_kind: "entra" as const }, REMOVE], [{}, "/admin?section=people&person=p-svc&remove=confirm"]] as const) {
      const v = await world(options);
      expect(notFoundProblems(await getAs(v, path), await getAs(v, NOWHERE)), path).toEqual([]);
      expect(mainOf((await getAs(v, path.replace("&remove=confirm", ""))).text)).not.toContain("remove=confirm");
    }
  });

  it("AP45: removing one's own account, the last manager or a team's lead is said in words, and nothing changes", async () => {
    const own = await world({ withSelf: true });
    const mine = await request(own.app).post(PEOPLE_PAGE).set("Cookie", own.cookie).type("form").send({ _csrf: own.csrf, action: "remove", person: own.selfId });
    expect(mine.status).toBe(409);
    expect(textOf(mainOf(mine.text))).toContain("You cannot remove your own account.");
    const last = await world();
    const m = await request(last.app).post(PEOPLE_PAGE).set("Cookie", last.cookie).type("form").send({ _csrf: last.csrf, action: "remove", person: "p-morgan" });
    expect(m.status).toBe(409);
    expect(textOf(mainOf(m.text))).toContain(ADMIN_LIFECYCLE_WORDS.locksOut);
    expect(mainOf(m.text)).not.toMatch(/locks_out_administrators|manage_people/);
    // A team's lead (catch-up, 29 November 2026: the row and the title named it and no case set a lead).
    const lead = await world({ team_leads: { "team-harbour": ["p-casey"] } });
    const l = await request(lead.app).post(PEOPLE_PAGE).set("Cookie", lead.cookie).type("form").send({ _csrf: lead.csrf, action: "remove", person: "p-casey" });
    expect(l.status).toBe(409);
    expect(textOf(mainOf(l.text))).toContain(ADMIN_LIFECYCLE_WORDS.leadLeavesTeam);
    expect(mainOf(l.text)).not.toMatch(/lead_leaves_team|team-harbour/);
    expect(writes(lead.conduit).filter((c) => c.startsWith("DELETE"))).toEqual(["DELETE /v1/admin/people/p-casey"]);
  });

  it("AP46: the cases with no Author above the table, in React's sentence, each with its choice and button; no case id in the text", async () => {
    const res = await getAs(await world(), PEOPLE_PAGE);
    const text = textOf(mainOf(res.text));
    expect(text).toContain("2 cases of your unit have no Author: nobody can share them, or answer for them.");
    expect(selects(res.text).map((s) => s.label)).toEqual(["Author for Moorland", "Author for Fenland"]);
    expect(text).toContain("Name an Author of Moorland");
    expect(textOf(res.text)).not.toMatch(/case-moorland|case-fenland/);
  });

  it("AP47: Name an Author is one PUT, then a 303 and a banner; a case with an Author already is said in words", async () => {
    const w = await world();
    const sent = await request(w.app).post(PEOPLE_PAGE).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, action: "author", case: "case-moorland", account: "p-casey" });
    expect(sent.status).toBe(303);
    expect(writes(w.conduit)).toEqual(["PUT /v1/admin/cases/case-moorland/authors/p-casey"]);
    expect(textOf(mainOf((await getAs(w, PEOPLE_PAGE)).text))).toContain("Casey Test is now an Author of Moorland.");
    const v = await world({ with_author: ["case-moorland"] });
    const had = await request(v.app).post(PEOPLE_PAGE).set("Cookie", v.cookie).type("form").send({ _csrf: v.csrf, action: "author", case: "case-moorland", account: "p-casey" });
    expect(had.status).toBe(409);
    expect(textOf(mainOf(had.text))).toContain(ADMIN_LIFECYCLE_WORDS.hasAnAuthor("Moorland"));
    expect(mainOf(had.text)).not.toContain("has_an_author");
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("AP48: every write here by a person without the right is the 404 page", async () => {
    for (const fields of [TRANSFERS, { action: "enable" }, { action: "remove" }, { action: "author", case: "case-moorland", account: "p-casey" }] as Record<string, string>[]) {
      const w = await world({ reader: { rights: ["administer_system"] } });
      expect(rightRefusalProblems(await post(w, fields), "manage_people"), fields["action"]).toEqual([]);
      expect(writes(w.conduit)).toEqual([]);
    }
  });

  it("AP49: no anti-forgery token sends nothing", async () => {
    const w = await world();
    for (const fields of [TRANSFERS, { action: "enable" }, { action: "remove" }, { action: "author", case: "case-moorland", account: "p-casey" }]) {
      const bare = await request(w.app).post(PEOPLE_PAGE).set("Cookie", w.cookie).type("form").send({ person: "p-blake", ...fields });
      expect(bare.status).toBe(403);
    }
    expect(writes(w.conduit)).toEqual([]);
  });

  it("AP50: each page's forms are plain POSTs with the token first; no script, handler or style", async () => {
    const w = await world();
    for (const path of [PLAN, REMOVE, PEOPLE_PAGE, "/admin?section=people&person=p-drew"]) {
      const res = await getAs(w, path);
      for (const f of mainOf(res.text).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)) {
        expect(f[1], path).toMatch(/method="post" action="\/admin\?section=people"/);
        expect(f[2], path).toMatch(/^\s*<input type="hidden" name="_csrf" value="[^"]+">/);
      }
      expect(strip(res.text)).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
    }
  });
});
