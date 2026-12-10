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
import { openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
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
  // GOV.UK's back link: its address and its class in either order.
  const back = /<a\b(?=[^>]*class="govuk-back-link")[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(main);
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

interface Card {
  label: string;
  href: string | undefined;
  coming: string | undefined;
}
type Cards = { heading: string; cards: Card[] }[];

/** The Admin index's cards (the 6 December prototype), as the page draws them: each group's heading and its cards, a card's name, its
 * link (none for a section still coming) and a coming section's words; `undefined` when the page draws no cards. */
function cardsOf(html: string): Cards | undefined {
  const main = mainOf(html);
  if (!main.includes('class="app-cards"')) return undefined;
  const groups: Cards = [];
  for (const part of main.split(/(?=<h2\b)/).slice(1)) {
    const heading = textOf(/<h2\b[^>]*>([\s\S]*?)<\/h2>/.exec(part)?.[1] ?? "");
    const cards = [...part.matchAll(/<div class="app-card">([\s\S]*?)<\/div>/g)].map((c) => {
      const title = /<h3 class="app-card__title">([\s\S]*?)<\/h3>/.exec(c[1] as string)?.[1] ?? "";
      const a = /<a\b([^>]*)>([\s\S]*?)<\/a>/.exec(title);
      // A coming section's line opens with the word Coming in bold; any other line is the card's summary (AX20), not a coming one.
      const said = /<p class="app-card__line">([\s\S]*?)<\/p>/.exec(c[1] as string)?.[1];
      const line = said !== undefined && said.includes("<strong>") ? said : undefined;
      return {
        label: textOf(a ? (a[2] as string) : title),
        href: a ? attr(a[1] as string, "href")?.replace(/&amp;/g, "&") : undefined,
        coming: line === undefined ? undefined : textOf(line),
      };
    });
    groups.push({ heading, cards });
  }
  return groups;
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
  // People's Filter (the 6 December prototype) is a GET form that writes nothing: the one control a section's own page may hold here.
  if (/<(form|button|input|select|textarea)\b/.test(mainOf(page).replace(/<form\b(?=[^>]*method="get")(?=[^>]*action="\/admin")[^>]*>[\s\S]*?<\/form>/, ""))) found.push("the main landmark holds a control or a form");
  return found;
}

/** The unknown path's page, byte for byte but for the token and the nonce. */
const notFoundProblems = (refused: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  refused.status === 404 && unknown.status === 404 && steady(refused.text) === steady(unknown.text) ? [] : [`the answer (${refused.status}) is not the page of a path nothing serves`];

/** What the side navigation of a person with `rights` must offer, read from the React place's own list (`sections.json`). */
/** The 6 December prototype's Admin index (`PROTOTYPE_FINAL_2026-12-06.html`, its `GROUPS`): the four groups, in order, and each
 * group's sections in order, by the names the prototype gives them. The two sections still coming (`server/admin/coming.ts`), which
 * the prototype does not draw, close Running the service. A section is offered to a holder of its own right alone. */
const PROTOTYPE_GROUPS: [string, [string, string][]][] = [
  ["People and access", [["units", "Organisation and units"], ["people", "People"], ["roles", "Roles and rights"], ["grading-scheme", "Grading scheme"]]],
  ["Data", [["datasets", "Datasets"], ["cases", "Cases"], ["connections", "Connections"], ["models", "Models"], ["maps", "Maps"], ["demo-packs", "Demo packs"]]],
  ["What people see", [["menu", "Menu"], ["dashboards", "Dashboards"], ["themes", "Themes"]]],
  ["Running the service", [["system", "System"], ["operations", "Operations"], ["audit", "Audit"], ["approval-rights", "Approval rights"], ["uploads", "Uploads"]]],
];
const COMING_WORDS: Record<string, string> = {
  "approval-rights": "Who may approve each kind of decision, how many people can, and a warning where fewer than two can.",
  uploads: "The largest picture an analyst may add, and the formats accepted.",
};
const RIGHT_OF: Record<string, string> = {
  units: MANAGE_PEOPLE, people: MANAGE_PEOPLE, roles: MANAGE_PEOPLE, menu: MANAGE_PEOPLE, "grading-scheme": ADMINISTER_SYSTEM,
  datasets: ADMINISTER_SYSTEM, cases: ADMINISTER_SYSTEM, connections: ADMINISTER_SYSTEM, models: "manage_models", maps: "manage_geospatial",
  "demo-packs": ADMINISTER_SYSTEM, dashboards: "manage_dashboards", themes: ADMINISTER_SYSTEM, system: ADMINISTER_SYSTEM,
  operations: "operate_schedules", audit: "read_audit", "approval-rights": ADMINISTER_SYSTEM, uploads: ADMINISTER_SYSTEM,
};
function expectedCards(rights: string[]): Cards {
  return PROTOTYPE_GROUPS.map(([heading, sections]) => ({
    heading,
    cards: sections
      .filter(([id]) => rights.includes(RIGHT_OF[id] as string))
      .map(([id, label]) => ({ label, href: COMING_WORDS[id] === undefined ? `/admin?section=${id}` : undefined, coming: COMING_WORDS[id] === undefined ? undefined : `${ADMIN_WORDS.coming} ${COMING_WORDS[id]}` })),
  })).filter((g) => g.cards.length > 0);
}

// ------------------------------------------------------------------------------------------------ the index

describe("the Admin index (the govuk tree)", () => {
  it("AX17: a section page is the prototype's frame: Where you are: Admin › its section, ‹ Admin first, its group as a small caption, its own one heading, and no section list (the 6 December prototype)", async () => {
    const w = await world();
    const html = (await getAs(w, PEOPLE)).text;
    const frame = adminFrameOf(html);
    expect(frame).toEqual({ back: { text: "Admin", href: "/admin" }, caption: "People and access", h1: "People", sectionList: false });
    // "Where you are: Admin › People", Admin a link to the index and the section the last crumb (the conductor's 07:21 order).
    const where = /<p class="app-context-bar__where">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "";
    expect(where).toMatch(/<a href="\/admin">Admin<\/a>/);
    expect(textOf(where).replace(/\s+/g, " ").trim()).toBe("Where you are: Admin › People");
    // The index itself is where the person is: Admin alone, not a link.
    const index = /<p class="app-context-bar__where">([\s\S]*?)<\/p>/.exec((await getAs(w, INDEX)).text)?.[1] ?? "";
    expect(textOf(index).replace(/\s+/g, " ").trim()).toBe("Where you are: Admin");
    expect(index).not.toContain("<a ");
  });

  it("AX18: every section this world serves has the same frame, its group's caption and its heading without \"Admin:\"", async () => {
    const w = await world({ rights: [MANAGE_PEOPLE, ADMINISTER_SYSTEM] });
    for (const [id, caption, h1] of [
      ["people", "People and access", "People"],
      ["roles", "People and access", "Roles and rights"],
      ["units", "People and access", "Organisation and units"],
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

  it("AX1: a holder of the right to manage people alone is offered People and access's sections and the Menu, and nothing else", async () => {
    const w = await world({ rights: [MANAGE_PEOPLE] });
    const res = await getAs(w, INDEX);
    expect(res.status).toBe(200);
    const cards = cardsOf(res.text);
    expect(cards).toEqual([
      { heading: "People and access", cards: [{ label: "Organisation and units", href: "/admin?section=units", coming: undefined }, { label: "People", href: PEOPLE, coming: undefined }, { label: "Roles and rights", href: "/admin?section=roles", coming: undefined }] },
      { heading: "What people see", cards: [{ label: "Menu", href: "/admin?section=menu", coming: undefined }] },
    ]);
    expect(cards).toEqual(expectedCards([MANAGE_PEOPLE]));
    // The rights first; then each offered section's own read for its card's line (AX20), side by side, so in any order; then the frame's.
    const asked = calls(w.conduit);
    expect(asked[0]).toBe("GET /v1/me/rights");
    expect(asked.slice(1, 5).sort()).toEqual(["GET /v1/admin/menu", "GET /v1/admin/people", "GET /v1/admin/roles", "GET /v1/admin/units"]);
    expect(asked.slice(5)).toEqual(FRAME_READS);
    // Planted: every section listed whatever the rights. The same comparison finds it.
    const everything = navGroups(SECTIONS.map((s) => s.right).concat(ADMINISTER_SYSTEM, "read_audit", "manage_models"), undefined);
    expect(everything.length).toBeGreaterThan(2);
    expect(everything.map((g) => g.label)).not.toEqual(["People and access", "What people see"]);
  });

  it("AX2: a holder of the right to administer the system alone has no People card, and the two coming sections as words with no link", async () => {
    const w = await world({ rights: [ADMINISTER_SYSTEM] });
    const res = await getAs(w, INDEX);
    expect(res.status).toBe(200);
    const cards = cardsOf(res.text);
    expect(cards).toEqual(expectedCards([ADMINISTER_SYSTEM]));
    const running = cards?.find((g) => g.heading === "Running the service");
    // System is built, first in the group; the two coming sections follow as words, each its one line.
    expect(running?.cards.map((c) => c.href)).toEqual(["/admin?section=system", undefined, undefined]);
    expect(running?.cards.map((c) => [c.label, c.coming])).toEqual([
      ["System", undefined],
      ["Approval rights", "Coming Who may approve each kind of decision, how many people can, and a warning where fewer than two can."],
      ["Uploads", "Coming The largest picture an analyst may add, and the formats accepted."],
    ]);
    expect(focusable(res.text).some((s) => s.href === PEOPLE)).toBe(false);
    // 0.7.5 lane B2 (FC13): R101 retired Places and views (R27); Menu is the one source of truth.
    expect(cards?.flatMap((g) => g.cards.map((c) => c.label))).not.toContain("Places and views");
    expect(textOf(res.text)).not.toContain("It waits on a change to the service.");
    // Planted: a coming entry drawn as a link is found by the same reading.
    const planted = res.text.replace('<h3 class="app-card__title">Approval rights', '<h3 class="app-card__title"><a href="/admin?section=approval-rights">Approval rights</a>');
    expect(planted).not.toBe(res.text);
    expect(cardsOf(planted)?.find((g) => g.heading === "Running the service")?.cards[1]?.href).toBe("/admin?section=approval-rights");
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
    const empty = { status: 200, text: nowhere.text.replace("If you typed the web address, check it is correct.", "There are no sections for you.") };
    expect(notFoundProblems(empty, nowhere)).not.toEqual([]);
  });
});

// ------------------------------------------------------------------------------------------------ access control and addresses

describe("who may open a section, and which addresses are pages", () => {
  it("AX4: a person without the right who opens People by its address: the Conduit is asked and refuses, the right named, and nothing more is asked", async () => {
    const w = await world({ rights: [ADMINISTER_SYSTEM] });
    const res = await getAs(w, PEOPLE);
    expect(rightRefusalProblems(res, "manage_people")).toEqual([]);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/people?order=name"]);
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
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/people?order=name"]);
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
  it("AX9: People at its own address is drawn in the Admin frame: ‹ Admin, its group's caption, its one heading, and no list of the sections", async () => {
    const w = await world();
    const res = await getAs(w, PEOPLE);
    expect(res.status).toBe(200);
    expect(adminFrameOf(res.text)).toEqual({ back: { text: "Admin", href: "/admin" }, caption: "People and access", h1: "People", sectionList: false });
    expect(cardsOf(res.text)).toBeUndefined();
    expect(mainOf(res.text)).toContain("People and their roles");
    expect(headings(mainOf(res.text))[0]).toEqual({ level: 1, text: "People" });
  });

  it("AX10: one render asks the people, then the roles, then the rights, once each and in that order", async () => {
    const w = await world();
    expect((await getAs(w, PEOPLE)).status).toBe(200);
    // Since slice AD3d the sign-in kind is read too, for whether the invite is offered (Keycloak only).
    // Slice AD3e3 reads the refused organisation arrivals after the rows (on Entra ID the guests' setting too).
    // The Filter (the 6 December prototype): the list in name order, and the organisation's units for its Unit choice, after the arrivals.
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/people?order=name", "GET /v1/admin/roles", "GET /v1/admin/sign-in", "GET /v1/admin/people/rows", "GET /v1/admin/organisation-arrivals", "GET /v1/admin/units", "GET /v1/me/rights", ...FRAME_READS]);
  });

  it("AX11: rights that cannot be read: the index says so with no cards (502); a section draws its frame and content, which list no sections", async () => {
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
      expect(cardsOf(index.text)).toBeUndefined();
      expect(textOf(mainOf(index.text))).toContain(ADMIN_WORDS.navUnreadable);
      const section = await getAs(w, PEOPLE);
      expect(section.status, JSON.stringify(failure)).toBe(200);
      expect(cardsOf(section.text)).toBeUndefined();
      // The frame needs no rights: the way back, the caption and the heading are the section's own.
      expect(adminFrameOf(section.text)).toEqual({ back: { text: "Admin", href: "/admin" }, caption: "People and access", h1: "People", sectionList: false });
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

  it("AX12: the index's cards: a heading for each group, the prototype's order of groups and sections whatever the file's line order", async () => {
    const w = await world({ rights: [MANAGE_PEOPLE, ADMINISTER_SYSTEM] });
    const res = await getAs(w, INDEX);
    const cards = cardsOf(res.text);
    expect(cards).toEqual(expectedCards([MANAGE_PEOPLE, ADMINISTER_SYSTEM]));
    expect(cards?.map((g) => g.heading)).toEqual(["People and access", "Data", "What people see", "Running the service"]);
    // The order is each section's group and place: the table read backwards gives the same index.
    const forwards = navGroups([MANAGE_PEOPLE, ADMINISTER_SYSTEM], undefined);
    const backwards = navGroups([MANAGE_PEOPLE, ADMINISTER_SYSTEM], undefined, [...SECTIONS].reverse());
    expect(backwards).toEqual(forwards);
    // Planted: the order taken from the file's lines (a section appended out of order lands last) is caught by the same comparison.
    const appended = [...SECTIONS, { ...(SECTIONS.find((x) => x.id === "people") as (typeof SECTIONS)[number]), id: "later", label: "Later", order: 2.5 }];
    const inLineOrder = appended.filter((x) => x.right === MANAGE_PEOPLE).map((x) => x.label);
    const drawn = navGroups([MANAGE_PEOPLE], undefined, [...appended].reverse()).flatMap((g) => g.items.map((i) => i.label));
    expect(drawn).toEqual(["Organisation and units", "People", "Roles and rights", "Later", "Menu"]);
    expect(inLineOrder.at(-1)).toBe("Later");
    expect(inLineOrder).not.toEqual(drawn);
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

  it("AX14: the stops are the skip link, the bar, then the index's cards in order; a section's the way back, then the section's own", async () => {
    const w = await world({ rights: [MANAGE_PEOPLE] });
    const index = await getAs(w, INDEX);
    expect(focusable(index.text).map((s) => s.href)).toEqual(["#main", "/", "/admin", "/cases", undefined, undefined, "/account", undefined, "/admin?section=units", PEOPLE, "/admin?section=roles", "/admin?section=menu", "/", ...FOOTER_HREFS]);
    const people = await getAs(w, PEOPLE);
    expect(focusable(people.text).map((s) => s.text)).toEqual(["Skip to main content", "Home", "Admin", "Search", "", "Search", "Your account", "Sign out", "Admin", "Admin", "Invite people", "", "", "", "", "", "", "Show", "Alex Example", "What each role and right lets a person do", "Back to Home", ...FOOTER_TEXTS]);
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

// ------------------------------------------------------------------------------------------------ the cards' lines (the 6 December prototype)

/** Every Admin section's recorded answers in one world (`test/recorded/admin-*.json`), and the three sections with no recording given here,
 * synthetic: Organisation and units, Cases and Menu. An administrator holding every administration right. */
function everySection(over: Record<string, { status: number; body?: unknown }> = {}): Recording {
  // Each section's own recording first: a recording answers the first request that matches, and People's also holds Roles' read.
  const names = ["roles", "datasets", "grading-scheme", "models", "maps", "demo-packs", "dashboards", "themes", "system", "operations", "audit", "connections", "people", "index"];
  const given = [
    { request: "GET /v1/admin/units", status: 200, body: { units: [{ name: "unit-north", people: 4, datasets: 2, cases: 3 }, { name: "unit-south", people: null, datasets: null, cases: null }], not_on_the_list: [] } },
    { request: "GET /v1/admin/cases", status: 200, body: [
      { id: "c-1", name: "Fenwick Moor throw-overs", unit: "unit-north", dataset: null, authors: [{ id: "p-1", name: "Priya Shah" }], no_author: false },
      { id: "c-2", name: "Quiet case", unit: "unit-north", dataset: null, authors: [], no_author: true },
    ] },
    { request: "GET /v1/admin/menu", status: 200, body: { rows: [], roles: [], order: ["glass", "rules", "ingest", "admin"] } },
    { request: "GET /v1/me/rights", status: 200, body: { rights: ["administer_system", "manage_people", "manage_dashboards", "operate_schedules", "manage_ontology", "manage_geospatial", "read_audit", "read_export_ledger", "manage_models"] } },
  ];
  const answers = [...given, ...names.flatMap((n) => recording(`admin-${n}`).answers)];
  const overridden = answers.map((a) => (over[a.request] ? { ...a, ...over[a.request] } : a));
  return { about: "Every Admin section's answers, for the index's cards.", answers: overridden };
}

/** Each card's title and its line, as the index draws them. */
const linesOf = (html: string): Record<string, string | undefined> =>
  Object.fromEntries(
    [...html.matchAll(/<div class="app-card">([\s\S]*?)<\/div>/g)].map((c) => [
      textOf(/<h3 class="app-card__title">([\s\S]*?)<\/h3>/.exec(c[1] as string)?.[1] ?? "").trim(),
      /<p class="app-card__line">([\s\S]*?)<\/p>/.exec(c[1] as string)?.[1] === undefined ? undefined : textOf(/<p class="app-card__line">([\s\S]*?)<\/p>/.exec(c[1] as string)?.[1] as string).replace(/\s+/g, " ").trim(),
    ]),
  );

describe("the index's cards, each with its one line", () => {
  it("AX20: each card's line is a count or a state read from its own section's route, as the person (the 6 December prototype)", async () => {
    const page = await openPage("/admin", { recording: everySection() });
    expect(page.status).toBe(200);
    expect(linesOf(page.html)).toEqual({
      "Organisation and units": "2 units",
      People: "3 people",
      "Roles and rights": "6 built-in roles · 1 custom",
      "Grading scheme": "The 5x5x5 scheme · 5 handling codes",
      Datasets: "3 datasets",
      Cases: "2 cases · 1 has no Author",
      Connections: "2 connections",
      Models: "4 engines",
      Maps: "3 base maps · 2 site plans",
      "Demo packs": "1 installed: Supplier orders (synthetic)",
      Menu: "4 places in the menu",
      Dashboards: "1 dashboard",
      Themes: "Supplier deliveries · beta",
      System: "1 of 3 services healthy",
      Operations: "1 schedule",
      Audit: "120 entries you may read",
      "Approval rights": "Coming Who may approve each kind of decision, how many people can, and a warning where fewer than two can.",
      Uploads: "Coming The largest picture an analyst may add, and the formats accepted.",
    });
  }, 60_000);

  it("AX21: a card's line is its route's answer to the person alone: a refused read (403, 404) or a failed one (5xx) is no line, never a count; the others stand (rules 3, 4 and 7)", async () => {
    const page = await openPage("/admin", {
      recording: everySection({
        "GET /v1/admin/people": { status: 403, body: { detail: { error: "right_required", right: "manage_people" } } },
        "GET /v1/admin/datasets": { status: 404, body: { detail: "not_found" } },
        "GET /v1/admin/audit": { status: 503, body: {} },
        "GET /v1/admin/audit?offset=0&limit=50": { status: 503, body: {} },
      }),
    });
    expect(page.status).toBe(200);
    const lines = linesOf(page.html);
    expect([lines["People"], lines["Datasets"], lines["Audit"]]).toEqual([undefined, undefined, undefined]);
    expect(lines["Roles and rights"]).toBe("6 built-in roles · 1 custom");
    // Every read the index made is a GET, made as the person (the recording answers no other bearer), of a route the section itself reads.
    expect(page.calls.every((c) => c.startsWith("GET "))).toBe(true);
    // Rule 4 for each line: each card's own route refused in turn, that card alone has no line.
    const OWN: [string, string][] = [
      ["GET /v1/admin/units", "Organisation and units"], ["GET /v1/admin/people", "People"], ["GET /v1/admin/roles", "Roles and rights"],
      ["GET /v1/grading-scheme", "Grading scheme"], ["GET /v1/admin/datasets", "Datasets"], ["GET /v1/admin/cases", "Cases"],
      ["GET /v1/admin/connections", "Connections"], ["GET /v1/admin/models", "Models"], ["GET /v1/admin/maps", "Maps"],
      ["GET /v1/admin/maps/site-plans", "Maps"], ["GET /v1/admin/demo-packs", "Demo packs"], ["GET /v1/admin/menu", "Menu"],
      ["GET /v1/admin/dashboards", "Dashboards"], ["GET /v1/appearance", "Themes"], ["GET /v1/admin/system", "System"],
      ["GET /v1/admin/schedules", "Operations"], ["GET /v1/admin/audit?offset=0&limit=50", "Audit"],
    ];
    for (const [request, card] of OWN) {
      // The refused read keeps its answer's own body: only the status says it was refused, so the line must go by the status alone.
      const refusedOne = await openPage("/admin", { recording: everySection({ [request]: { status: 403 } }) });
      const seen = linesOf(refusedOne.html);
      expect(seen[card], request).toBeUndefined();
      expect(Object.values(seen).filter((l) => l !== undefined).length, request).toBeGreaterThan(10);
    }
  }, 120_000);
});
