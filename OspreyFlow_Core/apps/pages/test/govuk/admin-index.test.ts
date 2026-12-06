/**
 * The Admin index at `/admin` and its side navigation, a page of the GOV.UK tree (slice AD3c; ADR-145 decision 13; ADR-152 decisions 5,
 * 7 and 12; FUNCTIONS row `admin`; scenario AX of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). One page, the section in its query
 * (`/admin?section=people`), each section a module listed in `server/admin/sections.ts`. `tests/glass_trees/test_govuk_admin_index_scenario.py`
 * holds the scenario and this file in step: each case's id is a row of the scenario.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that refuses what the real routes
 * refuse (`adminPeopleConduit.ts`, with `GET /v1/me/rights`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a section offered whatever the rights, or one the person holds left out                                         -> AX1, AX2
 *  - a coming section drawn as a link                                                                                -> AX2
 *  - an index with nothing to offer drawn empty instead of the unknown path's page                                   -> AX3
 *  - the side navigation used as the control: a section opened by its address not asked of the Conduit              -> AX4
 *  - an unsigned read, a section that is not exactly one plain listed id, a write, the old address                   -> AX5 to AX8
 *  - People drawn outside the frame, or not marked current                                                           -> AX9
 *  - the rights asked before the section decided, or more than once                                                  -> AX10
 *  - a list drawn from a failed or partial rights read                                                               -> AX11
 *  - the menu's order taken from the file's lines, no label, no heading per group                                    -> AX12
 *  - a script, a handler, an inline style, a skipped heading                                                         -> AX13
 *  - a stop out of order                                                                                             -> AX14
 *  - a fixture that grants what the real routes refuse                                                               -> AX15
 * Every planted fault is the real page, file or fixture with one thing changed, run through the same check (rule 15).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { navGroups } from "../../server/admin/page.js";
import { SECTIONS } from "../../server/admin/sections.js";
import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_WORDS, REFUSED_WORDS } from "../../server/views/adminWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { FOOTER_HREFS, FOOTER_TEXTS } from "../support/footerStops.js";
import { CONDUIT_DISABLED_DETAIL, DISABLED_ACCOUNT_WORDS } from "@ospreyflow/glass-shared";
import { FRAME_READS } from "../support/frameRead.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { MANAGE_PEOPLE, account, adminConduit } from "./adminPeopleConduit.js";
import type { AdminConduit, AdminConduitOptions } from "./adminPeopleConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const INDEX = "/admin";
const PEOPLE = "/admin?section=people";
const NOWHERE = "/nothing-is-served-here";
const ADMINISTER_SYSTEM = "administer_system";


/** The Admin frame of the 6 December prototype (the adviser's NOTE_ADMIN_FRAME): the back link, the caption, the one heading. */
function adminFrameOf(html: string): { back: { text: string; href: string } | undefined; caption: string | undefined; h1: string | undefined; sectionList: boolean } {
  const main = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? "";
  const back = /<a class="govuk-back-link" href="([^"]*)">([\s\S]*?)<\/a>/.exec(main);
  return {
    back: back ? { href: (back[1] as string).replace(/&amp;/g, "&"), text: textOf(back[2] as string).replace(/\s+/g, " ").trim() } : undefined,
    caption: /<span class="govuk-caption-m">([\s\S]*?)<\/span>/.exec(main)?.[1]?.trim(),
    h1: /<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(main)?.[1]?.replace(/<[^>]+>/g, "").trim(),
    sectionList: /aria-label="Admin sections"/.test(html),
  };
}

// ------------------------------------------------------------------------------------------------ the world

const conduits: AdminConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: AdminConduit;
  token: string;
  cookie: string;
  csrf: string;
}

interface WorldOptions extends Partial<Omit<AdminConduitOptions, "readers">> {
  rights?: string[];
}

async function world(options: WorldOptions = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await adminConduit({
    readers: [{ token, rights: rights ?? [MANAGE_PEOPLE] }],
    people: [account({ id: "p-alex", username: "alex.example", name: "Alex Example", roles: ["analyst"] })],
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
  const res = await request(app).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, token, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const calls = (c: AdminConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";

interface NavItem {
  label: string;
  href: string | undefined;
  current: boolean;
}
interface Nav {
  label: string | undefined;
  groups: { heading: string; items: NavItem[] }[];
}

/** The side navigation, as the page draws it; `undefined` when there is none. */
function navOf(html: string): Nav | undefined {
  const found = /<nav\b([^>]*)>([\s\S]*?)<\/nav>/.exec(mainOf(html));
  if (!found) return undefined;
  const groups: Nav["groups"] = [];
  for (const g of (found[2] as string).matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>\s*<ul\b[^>]*>([\s\S]*?)<\/ul>/g)) {
    const items = [...(g[2] as string).matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((li) => {
      const a = /<a\b([^>]*)>([\s\S]*?)<\/a>/.exec(li[1] as string);
      return a
        ? { label: textOf(a[2] as string), href: attr(a[1] as string, "href")?.replace(/&amp;/g, "&"), current: attr(a[1] as string, "aria-current") === "page" }
        : { label: textOf(li[1] as string), href: undefined, current: false };
    });
    groups.push({ heading: textOf(g[1] as string), items });
  }
  return { label: attr(found[1] as string, "aria-label"), groups };
}

interface Stop {
  tag: string;
  href: string | undefined;
  text: string;
}
function focusable(html: string): Stop[] {
  const stops: Stop[] = [];
  for (const m of strip(html).matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>|<(input|select|textarea)\b([^>]*)>/g)) {
    const tag = (m[1] ?? m[4]) as string;
    const attrs = (m[2] ?? m[5]) as string;
    if (tag === "input" && /\stype="hidden"/.test(attrs)) continue;
    if (tag === "a" && attr(attrs, "href") === undefined) continue;
    stops.push({ tag, href: attr(attrs, "href")?.replace(/&amp;/g, "&"), text: textOf(m[3] ?? "") });
  }
  return stops;
}

const headings = (html: string): { level: number; text: string }[] =>
  [...strip(html).matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: textOf(m[3] as string) }));

/** A page's structure and its needs of a script: the same function reads the real page and each planted one (AX13). */
function pageProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  const h = headings(mainOf(page));
  if (h.filter((x) => x.level === 1).length !== 1) found.push(`the main landmark has ${h.filter((x) => x.level === 1).length} headings of the first level`);
  if (h[0]?.level !== 1) found.push("the first heading is not of the first level");
  h.forEach((x, i) => {
    const before = h[i - 1]?.level ?? 0;
    if (x.level > before + 1) found.push(`the heading ${JSON.stringify(x.text)} skips from level ${before} to ${x.level}`);
  });
  for (const s of page.matchAll(/<script\b([^>]*)>/g)) {
    if (attr(s[1] as string, "type") !== "application/json") found.push("a script element that is not a data block");
  }
  if (/\son[a-z]+\s*=/i.test(page)) found.push("an event-handler attribute");
  if (/\sstyle\s*=/i.test(page) || /<style\b/i.test(page)) found.push("an inline style");
  if (/<(form|button|input|select|textarea)\b/.test(mainOf(page))) found.push("the main landmark holds a control or a form");
  return found;
}

/** The unknown path's page, byte for byte but for the token and the nonce. */
const notFoundProblems = (refused: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  refused.status === 404 && unknown.status === 404 && steady(refused.text) === steady(unknown.text) ? [] : [`the answer (${refused.status}) is not the page of a path nothing serves`];

/** What the side navigation of a person with `rights` must offer, read from the React place's own list (`sections.json`). */
interface JsonSection {
  id: string;
  label: string;
  right: string;
  coming?: string;
}
const SECTIONS_JSON = JSON.parse(read(PAGES_DIR, "test", "react-record", "admin-sections.json")) as { groups: { label: string; sections: JsonSection[] }[] };

/** A section of the GOV.UK tree alone, which the React place does not list: Admin › Themes, last in Running (slice AD4b; the owner's
 * T-5 (a) of 29 November 2026, no React part). `test_govuk_admin_index_scenario.py` holds the same entry. */
const GOVUK_ONLY: Record<string, { id: string; label: string; right: string; coming?: string; at?: number }[]> = {
  // 0.7.5 lane B2 (FC13; R101): Admin › Menu, the rights by place, beside Roles, opened by Manage people.
  // Places and views (batch 5's A13, REQ-075) followed Themes here until R101 retired it (0.7.5 lane B2, FC13).
  Running: [
    { id: "themes", label: "Themes", right: "administer_system" },
  ],
  // R89 and R90 (group 4's part 4): Organisation and units first in People, and Cases after Datasets in Data, with no React twin yet.
  People: [{ id: "units", label: "Organisation and units", right: "manage_people", at: 0 }, { id: "menu", label: "Menu", right: "manage_people" }],
  Data: [{ id: "cases", label: "Cases", right: "administer_system", at: 1 }],
};
function placed(sections: readonly JsonSection[], extra: readonly (JsonSection & { at?: number })[]): JsonSection[] {
  const out = [...sections];
  for (const s of extra) out.splice(s.at ?? out.length, 0, s);
  return out;
}
function expectedNav(rights: string[], built: readonly string[], current?: string): Nav["groups"] {
  return SECTIONS_JSON.groups
    .map((g) => ({
      heading: g.label,
      items: placed(g.sections, GOVUK_ONLY[g.label] ?? [])
        .filter((s) => rights.includes(s.right) && (s.coming !== undefined || built.includes(s.id)))
        .map((s) =>
          s.coming !== undefined
            ? { label: `${s.label} ${ADMIN_WORDS.coming} ${s.coming}`, href: undefined, current: false }
            : { label: s.label, href: `/admin?section=${s.id}`, current: s.id === current },
        ),
    }))
    .filter((g) => g.items.length > 0);
}
const BUILT = SECTIONS.map((s) => s.id);

// ------------------------------------------------------------------------------------------------ the index

describe("the Admin index (the govuk tree)", () => {
  it("AX17: a section page is the prototype's frame: ‹ Admin first, its group as a small caption, its own one heading, and no section list (the 6 December prototype)", async () => {
    const w = await world();
    const frame = adminFrameOf((await getAs(w, PEOPLE)).text);
    expect(frame).toEqual({ back: { text: "Admin", href: "/admin" }, caption: "People and access", h1: "People", sectionList: false });
  });

  it("AX18: every section this world serves has the same frame, its group's caption and its heading without \"Admin:\"", async () => {
    const w = await world({ rights: [MANAGE_PEOPLE, ADMINISTER_SYSTEM] });
    for (const [id, caption, h1] of [
      ["people", "People and access", "People"],
      ["roles", "People and access", "Roles and rights"],
      ["units", "People and access", "Organisation and units"],
      ["menu", "What people see", "Menu"],
    ] as const) {
      const frame = adminFrameOf((await getAs(w, `/admin?section=${id}`)).text);
      expect(frame, id).toEqual({ back: { text: "Admin", href: "/admin" }, caption, h1, sectionList: false });
    }
  });

  it("AX19: the index alone lists the groups, in the prototype's order, each its sections as cards linking to them", async () => {
    const w = await world({ rights: [MANAGE_PEOPLE, ADMINISTER_SYSTEM] });
    const main = mainOf((await getAs(w, INDEX)).text);
    expect([...main.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => textOf(m[1] as string).trim())).toEqual(["People and access", "Data", "What people see", "Running the service"]);
    const cards = [...main.matchAll(/<div class="app-card">\s*<h3[^>]*><a[^>]*href="\/admin\?section=([a-z-]+)"[^>]*>([^<]*)<\/a><\/h3>/g)].map((m) => [m[1], m[2]]);
    expect(cards.slice(0, 4)).toEqual([["units", "Organisation and units"], ["people", "People"], ["roles", "Roles and rights"], ["grading-scheme", "Grading scheme"]]);
  });

  it("AX1: a holder of the right to manage people alone is offered the People group's built section, and nothing else", async () => {
    const w = await world({ rights: [MANAGE_PEOPLE] });
    const res = await getAs(w, INDEX);
    expect(res.status).toBe(200);
    const nav = navOf(res.text);
    expect(nav?.groups).toEqual([{ heading: "People", items: [{ label: "Organisation and units", href: "/admin?section=units", current: false }, { label: "People and roles", href: PEOPLE, current: false }, { label: "Roles", href: "/admin?section=roles", current: false }, { label: "Menu", href: "/admin?section=menu", current: false }] }]);
    expect(nav?.groups).toEqual(expectedNav([MANAGE_PEOPLE], BUILT));
    expect(calls(w.conduit)).toEqual(["GET /v1/me/rights", ...FRAME_READS]);
    // Planted: every section listed whatever the rights. The same comparison finds it.
    const everything = navGroups(SECTIONS.map((s) => s.right).concat(ADMINISTER_SYSTEM, "read_audit", "manage_models"), undefined);
    expect(everything.length).toBeGreaterThan(1);
    expect(everything.map((g) => g.label)).not.toEqual(["People"]);
  });

  it("AX2: a holder of the right to administer the system alone has no People link, and the two coming sections as words with no link", async () => {
    const w = await world({ rights: [ADMINISTER_SYSTEM] });
    const res = await getAs(w, INDEX);
    expect(res.status).toBe(200);
    const nav = navOf(res.text);
    expect(nav?.groups).toEqual(expectedNav([ADMINISTER_SYSTEM], BUILT));
    const policies = nav?.groups.find((g) => g.heading === "Policies");
    // The Grading scheme is built (slice AD3u), first in the group, as React orders it; the two coming sections follow as words.
    expect(policies?.items.map((i) => i.href)).toEqual(["/admin?section=grading-scheme", undefined, undefined]);
    expect(policies?.items.map((i) => i.label)).toEqual([
      "Grading scheme",
      "Approval rights Coming Who may approve each kind of decision, how many people can, and a warning where fewer than two can.",
      "Uploads Coming The largest picture an analyst may add, and the formats accepted.",
    ]);
    expect(focusable(res.text).some((s) => s.href === PEOPLE)).toBe(false);
    // 0.7.5 lane B2 (FC13): R101 retired Places and views (R27); Menu, in People, is the one source of truth.
    expect(nav?.groups.flatMap((g) => g.items.map((i) => i.label))).not.toContain("Places and views");
    expect(textOf(res.text)).not.toContain("It waits on a change to the service.");
    // Planted: a coming entry drawn as a link is found by the same reading.
    const planted = res.text.replace(/<li>Approval rights/, '<li><a href="/admin?section=approval-rights">Approval rights</a>');
    expect(navOf(planted)?.groups.find((g) => g.heading === "Policies")?.items[1]?.href).toBe("/admin?section=approval-rights");
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): Admin offered to nobody says it needs an administration right, where it was the 404 page.
  it("AX3: a person who holds none of the listed sections' rights is told Admin needs an administration right", async () => {
    const w = await world({ rights: ["create_case"] });
    const res = await getAs(w, INDEX);
    const nowhere = await getAs(w, NOWHERE);
    expect(res.status).toBe(403);
    expect(textOf(res.text)).toContain("Admin needs an administration right, such as Manage people or Administer system.");
    expect(res.text).not.toContain('class="admin-nav"');
    expect(calls(w.conduit)).toEqual(["GET /v1/me/rights"]);
    // Planted: an index drawn empty, saying there are no sections.
    const empty = { status: 200, text: nowhere.text.replace("That page could not be found.", "There are no sections for you.") };
    expect(notFoundProblems(empty, nowhere)).not.toEqual([]);
  });
});

// ------------------------------------------------------------------------------------------------ access control and addresses

describe("who may open a section, and which addresses are pages", () => {
  it("AX4: a person without the right who opens People by its address: the Conduit is asked and refuses, the right named, and nothing more is asked", async () => {
    const w = await world({ rights: [ADMINISTER_SYSTEM] });
    const res = await getAs(w, PEOPLE);
    expect(rightRefusalProblems(res, "manage_people")).toEqual([]);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/people"]);
  });

  // 0.7.5 batch 5 (slice A11; REQ-044, REQ-043), recorded as AX16: for a right's refusal this supersedes "the 404 page" in each section's rows.
  it("AX16: a section's refusal for want of a right is a 403 naming the right, what it lets a person do and how to ask, with no side navigation and nothing more asked; any other refusal is still the page of a path nothing serves", async () => {
    const w = await world({ rights: [ADMINISTER_SYSTEM] });
    const res = await getAs(w, PEOPLE);
    expect(rightRefusalProblems(res, "manage_people")).toEqual([]);
    const words = textOf(res.text);
    expect(words).toContain("That right lets a person: ");
    // This deployment names no help with accounts (`welcome.account_help`), so whom to ask is said.
    expect(words).toContain(REFUSED_WORDS.askWithout);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/people"]);
    // Another refusal, a person the list does not hold, names no right: the page of a path nothing serves.
    const holder = await world();
    expect(notFoundProblems(await getAs(holder, `${PEOPLE}&person=p-unknown`), await getAs(holder, NOWHERE))).toEqual([]);
  });

  it("AX5: with no sign-in, the index and a section are sent to sign-in, and nothing is asked", async () => {
    const w = await world();
    for (const path of [INDEX, PEOPLE]) {
      const res = await request(w.app).get(path);
      expect(res.status, path).toBe(302);
      expect(res.headers["location"]).toBe("/session/sign-in");
    }
    expect(w.conduit.calls).toEqual([]);
  });

  it("AX6: a section that is empty, given twice, not a plain listed id, or unknown is the 404 page, and nothing is asked", async () => {
    const w = await world();
    const nowhere = await getAs(w, NOWHERE);
    for (const query of ["section=", "section=people&section=people", "section=..", "section=People", "section=people%2Fx", "section=people/x", "section=nothing", "section[x]=people"]) {
      const res = await getAs(w, `${INDEX}?${query}`);
      expect(notFoundProblems(res, nowhere), query).toEqual([]);
    }
    expect(w.conduit.calls).toEqual([]);
  });

  it("AX7: a POST to People or to the index, with a valid anti-forgery token, is the 404 page and asks nothing", async () => {
    const w = await world();
    const nowhere = await getAs(w, NOWHERE);
    for (const path of [PEOPLE, INDEX]) {
      const sent = await request(w.app).post(path).set("Cookie", w.cookie).set("X-CSRF-Token", w.csrf).type("form").send({ _csrf: w.csrf });
      expect(notFoundProblems(sent, nowhere), path).toEqual([]);
    }
    expect(w.conduit.calls).toEqual([]);
  });

  it("AX8: the old address /admin/people is a path nothing serves, signed in or not, and asks nothing", async () => {
    const w = await world();
    expect(notFoundProblems(await getAs(w, "/admin/people"), await getAs(w, NOWHERE))).toEqual([]);
    const unsigned = await request(w.app).get("/admin/people");
    const unsignedNowhere = await request(w.app).get(NOWHERE);
    expect([unsigned.status, unsigned.headers["location"]]).toEqual([unsignedNowhere.status, unsignedNowhere.headers["location"]]);
    expect(w.conduit.calls).toEqual([]);
    expect(PAGES.some((p) => p.path === "/admin/people")).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------ a section in the frame

describe("People inside the side navigation", () => {
  it("AX9: People at its new address is drawn inside the side navigation, marked as the current page", async () => {
    const w = await world();
    const res = await getAs(w, PEOPLE);
    expect(res.status).toBe(200);
    expect(navOf(res.text)?.groups).toEqual(expectedNav([MANAGE_PEOPLE], BUILT, "people"));
    expect(mainOf(res.text)).toContain("People and their roles");
    expect(headings(mainOf(res.text))[0]).toEqual({ level: 1, text: "Admin: People" });
  });

  it("AX10: one render asks the people, then the roles, then the rights, once each and in that order", async () => {
    const w = await world();
    expect((await getAs(w, PEOPLE)).status).toBe(200);
    // Since slice AD3d the sign-in kind is read too, for whether the invite is offered (Keycloak only).
    // Slice AD3e3 reads the refused organisation arrivals after the rows (on Entra ID the guests' setting too).
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/people", "GET /v1/admin/roles", "GET /v1/admin/sign-in", "GET /v1/admin/people/rows", "GET /v1/admin/organisation-arrivals", "GET /v1/me/rights", ...FRAME_READS]);
  });

  it("AX11: rights that cannot be read: the index says so with no list (502); a section draws its content with the sentence in place of the side navigation", async () => {
    const failures: Partial<AdminConduitOptions>[] = [
      { rights_answer: { status: 503, body: {} } },
      { rights_no_answer: true },
      { rights_answer: { status: 200, body: { rights: "manage_people" } } },
      { rights_answer: { status: 200, body: { rights: [MANAGE_PEOPLE, 7] } } },
      { rights_answer: { status: 200, body: [] } },
    ];
    for (const failure of failures) {
      const w = await world(failure);
      const index = await getAs(w, INDEX);
      expect(index.status, JSON.stringify(failure)).toBe(502);
      expect(navOf(index.text)).toBeUndefined();
      expect(textOf(mainOf(index.text))).toContain(ADMIN_WORDS.navUnreadable);
      const section = await getAs(w, PEOPLE);
      expect(section.status, JSON.stringify(failure)).toBe(200);
      expect(navOf(section.text)).toBeUndefined();
      expect(textOf(mainOf(section.text))).toContain(ADMIN_WORDS.navUnreadable);
      expect(mainOf(section.text)).toContain("People and their roles");
    }
    // An ended session at the rights read: the index says to sign in again (401).
    const ended = await world({ rights_answer: { status: 401, body: { detail: "Not authenticated" } } });
    expect((await getAs(ended, INDEX)).status).toBe(401);
    // A disabled account's 401 is said as one on Admin too (slice SI2's rule, on the pages main moved into `admin/`; the frame
    // catch-up of 29 November 2026): the index's rights read, and each of People's reads, hand the Conduit's body to the words.
    const DISABLED = { status: 401, body: { detail: CONDUIT_DISABLED_DETAIL } };
    for (const [options, path] of [[{ rights_answer: DISABLED }, INDEX], [{ people_answer: DISABLED }, PEOPLE], [{ roles_answer: DISABLED }, PEOPLE]] as const) {
      const off = await getAs(await world(options), path);
      expect(off.status, JSON.stringify(options)).toBe(401);
      expect(textOf(mainOf(off.text)), JSON.stringify(options)).toContain(DISABLED_ACCOUNT_WORDS);
    }
  });

  it("AX12: the side navigation is labelled, a heading for each group, the React place's order whatever the file's line order, the current page marked", async () => {
    const w = await world({ rights: [MANAGE_PEOPLE, ADMINISTER_SYSTEM] });
    const res = await getAs(w, PEOPLE);
    const nav = navOf(res.text);
    expect(nav?.label).toBe("Admin sections");
    expect(nav?.groups).toEqual(expectedNav([MANAGE_PEOPLE, ADMINISTER_SYSTEM], BUILT, "people"));
    // Since slice AD3h, Datasets and Connections are the Data group's; System (Running, slice AD3n), then the coming sections and the
    // Grading scheme (Policies), then Demo packs (slice AD3w), the last group: the React place's order of groups.
    expect(nav?.groups.map((g) => g.heading)).toEqual(["People", "Data", "Running", "Policies", "Demo packs"]);
    // The order is each section's group and place: the table read backwards gives the same menu.
    const forwards = navGroups([MANAGE_PEOPLE, ADMINISTER_SYSTEM], "people");
    const backwards = navGroups([MANAGE_PEOPLE, ADMINISTER_SYSTEM], "people", [...SECTIONS].reverse());
    expect(backwards).toEqual(forwards);
    // Planted: the order taken from the file's lines (a section appended out of order lands last) is caught by the same comparison.
    // (Since slice AD3f1 Roles is a real section at place 2, so the plant is a section at place 3.)
    const appended = [...SECTIONS, { ...(SECTIONS[0] as (typeof SECTIONS)[number]), id: "later", label: "Later", order: 3 }];
    const inLineOrder = appended.map((s) => s.id);
    const drawn = navGroups([MANAGE_PEOPLE], undefined, [...appended].reverse()).flatMap((g) => g.items.map((i) => i.label));
    expect(drawn).toEqual(["Organisation and units", "People and roles", "Roles", "Later", "Menu"]);
    expect(inLineOrder.reverse()).not.toEqual(["people", "roles", "later"]);
  });

  it("AX13: one heading of the first level, no skipped level, no script, handler or inline style, links only", async () => {
    const w = await world({ rights: [MANAGE_PEOPLE, ADMINISTER_SYSTEM] });
    for (const path of [INDEX, PEOPLE]) {
      const res = await getAs(w, path);
      expect(pageProblems(res.text), path).toEqual([]);
    }
    const html = (await getAs(w, INDEX)).text;
    for (const [name, planted] of [
      ["a script", html.replace("</main>", "<script>x=1</script></main>")],
      ["a handler", html.replace(/<a /, '<a onclick="go()" ')],
      ["an inline style", html.replace(/<nav\b/, '<nav style="color:red"')],
      // The page's own first heading of the second level, inside the main landmark: the frame's banner holds one of its own above it.
      ["a skipped heading", html.replace(/(<main\b[\s\S]*?)<h2\b([^>]*)>([\s\S]*?)<\/h2>/, "$1<h3$2>$3</h3>")],
    ] as const) {
      expect(pageProblems(planted), name).not.toEqual([]);
    }
  });

  it("AX14: the stops are the skip link, the sign-out, each side-navigation link in order, then the section's own", async () => {
    const w = await world({ rights: [MANAGE_PEOPLE] });
    const index = await getAs(w, INDEX);
    expect(focusable(index.text).map((s) => s.href)).toEqual(["#main", "/", "/admin", "/account", undefined, undefined, undefined, "/admin?section=units", PEOPLE, "/admin?section=roles", "/admin?section=menu", "/", ...FOOTER_HREFS]);
    const people = await getAs(w, PEOPLE);
    expect(focusable(people.text).map((s) => s.text)).toEqual(["Skip to main content", "Home", "Admin", "Your account", "Sign out", "", "Search", "Organisation and units", "People and roles", "Roles", "Menu", "Invite a person", "Alex Example", "What each role and right lets a person do", "Back to Home", ...FOOTER_TEXTS]);
  });
});

// ------------------------------------------------------------------------------------------------ the fixture

describe("the fixture Conduit refuses what the real routes refuse", () => {
  it("AX15: no bearer and an unknown bearer are 401 everywhere, the rights read included; a DELETE on the rows path reaches the person's removal, as the real router sends it", async () => {
    const w = await world();
    const ask = async (path: string, init: RequestInit = {}): Promise<number> => (await fetch(`${w.conduit.url}${path}`, init)).status;
    for (const path of ["/v1/me/rights", "/v1/admin/people", "/v1/admin/roles", "/v1/admin/people/rows"]) {
      expect(await ask(path), path).toBe(401);
      expect(await ask(path, { headers: { authorization: `Bearer ${bearer()}` } }), path).toBe(401);
    }
    const as = { headers: { authorization: `Bearer ${w.token}` } };
    expect(await ask("/v1/me/rights", as)).toBe(200);
    expect(await ask("/v1/admin/people/rows", as)).toBe(200);
    // A DELETE on the rows path is not 405 in the real Conduit: Starlette prefers a later full match to an earlier method-only one, so it
    // reaches `DELETE /v1/admin/people/{user_id}` as a person called "rows" (catch-up of 29 November 2026, probed against the real router).
    // That route asks for the right first; on Keycloak a person it cannot find is 502 `identity_provider_refused`, "no such person".
    // The removal checks first that someone would still manage people (`leaves_no_people_manager`), so the world holds a manager.
    const managed = await world({ people: [account({ id: "p-alex", username: "alex.example", name: "Alex Example", roles: ["osprey-admin"] })] });
    const deleteRows = await fetch(`${managed.conduit.url}/v1/admin/people/rows`, { headers: { authorization: `Bearer ${managed.token}` }, method: "DELETE" });
    expect([deleteRows.status, await deleteRows.json()]).toEqual([502, { error: "identity_provider_refused", detail: "no such person" }]);
    const unprivileged = await world({ rights: [] });
    const asUnprivileged = await fetch(`${unprivileged.conduit.url}/v1/admin/people/rows`, { headers: { authorization: `Bearer ${unprivileged.token}` }, method: "DELETE" });
    expect(asUnprivileged.status).toBe(403);
    expect(await ask("/v1/admin/people/rows", { method: "DELETE" })).toBe(401);
    // A GET on a person's own address is a method that address does not serve (it serves DELETE), as the real router answers.
    expect(await ask("/v1/admin/people/p-0000-synthetic", as)).toBe(405);
    expect(await ask("/v1/me/rights", { ...as, method: "POST" })).toBe(405);
    // The rights read takes no right: a person with none still gets their (empty) list.
    const none = await world({ rights: [] });
    const answer = await fetch(`${none.conduit.url}/v1/me/rights`, { headers: { authorization: `Bearer ${none.token}` } });
    expect([answer.status, await answer.json()]).toEqual([200, { rights: [] }]);
  });
});
