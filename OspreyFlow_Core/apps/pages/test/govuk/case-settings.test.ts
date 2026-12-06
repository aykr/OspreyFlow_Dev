/**
 * A case's settings as GOV.UK pages, scripts off (slices GR1f1 and GR1f3, and the owner's ruling R90 of 5 December 2026; ADR-052
 * Amendment 13; ADR-152 decisions 1, 5, 6 and 12; FUNCTIONS row `cases-and-views`; scenario CS of `spec/08_ACCEPTANCE_SCENARIOS.md`,
 * rows CS62 to CS73). `tests/glass_trees/test_govuk_cases_scenario.py` holds the scenario and this file in step.
 *
 * R90: access is by unit and role, never one person at a time. The page names the case's unit and Author and says who can work it in
 * words; the Author holding `work_cases` changes its name and hands it over, each on a page of its own; there is no sharing to set up.
 *
 * The proof is the real service started for the GOV.UK tree and a fixture Conduit that refuses what the real routes refuse, in their order
 * (`casesConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the summary missing the unit or the Author, a Change or a Hand over offered to anyone but the Author holding work_cases -> CS62, CS63
 *  - a rename sending more than the name, an empty name sent, or the new name not said                                         -> CS64
 *  - a Hand over sending a body, a refusal said in the route's words or not said, the history not showing it                     -> CS65
 *  - an edit page or a write offered to anyone else, a post outside the anti-forgery check                                       -> CS66
 *  - a read made twice or out of order, a failure drawn as a page                                                               -> CS67
 *  - a field of AccessView neither drawn nor named as left out                                                                  -> CS68
 *  - a script, an account's id on a page                                                                                        -> CS69
 *  - a check that cannot fail, a fixture that grants what the route refuses                                                     -> CS73
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { LEVEL_WORDS, datasetLabel } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import type { IdentityProvider } from "../../server/identity.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { SETTINGS_CENSUS, SETTINGS_WORDS } from "../../server/views/caseSettingsWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { FRAME_READS } from "../support/frameRead.js";
import { bearer, textOf } from "../support/studioWorld.js";
import { accessOf, byRole, casesConduit } from "./casesConduit.js";
import type { Case, CasesConduit, CasesConduitOptions, Person, Reader } from "./casesConduit.js";
import { withoutCaseBar } from "../support/caseBar.js";

const PATH = "/cases";
const pageOf = (id: string): string => `${PATH}?case=${encodeURIComponent(id)}`;
const settingsOf = (id: string): string => `${pageOf(id)}&settings=1`;

// ------------------------------------------------------------------------------------------------ the world (synthetic throughout)

const conduits: CasesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const UNIT = "Intelligence unit, North";
const SHORT_ID = "enron-quay";

const CASES: Case[] = [
  {
    id: "c-harbour",
    name: "Wharf watch",
    created_at: "2026-08-01T09:05:00Z",
    created_by: "acct-author",
    owning_unit: UNIT,
    domains: ["fibo"],
    datasets: [{ id: SHORT_ID, name: "Quay ledger" }],
    brief: { priority: "", requirements: [] },
    access: {
      authors: ["acct-author"],
      names: { "acct-author": "Avery Author", "acct-alex": "Alex Analyst" },
      dashboards: ["dash-1"],
      history: [
        { changed_at: "2026-08-01T09:05:00Z", changed_by: "acct-author", action: "create", subject: "acct-author", level: "author" },
        { changed_at: "2026-08-03T09:05:00Z", changed_by: "acct-author", action: "hand_over", subject: "acct-old", level: "author" },
        { changed_at: "2026-08-04T09:05:00Z", changed_by: "acct-old", action: "rename", subject: "Wharf watch", level: null },
      ],
    },
  },
  { id: "c-elsewhere", name: "Elsewhere case", created_at: "2026-10-05T09:00:00Z", created_by: "acct-zed", owning_unit: "other-unit", domains: [], datasets: [], brief: { priority: "", requirements: [] } },
];

/** Every account id in the world: none may be on a page. */
const ACCOUNT_IDS = ["acct-author", "acct-old", "acct-zed", "dash-1"];

/** The directory: each person's account id apart from their name, as Keycloak's user id is apart from the name they sign in with (the
 *  access pages review M1: a page that sent what a person types would send no id the Conduit holds). */
const PEOPLE: Person[] = [
  { id: "acct-alex", name: "Alex Analyst", unit: UNIT, works_cases: true, enabled: true },
  { id: "acct-rae", name: "Rae Reader", unit: UNIT, works_cases: false, enabled: true },
  { id: "acct-fay", name: "Fay Far", unit: "Intelligence unit, South", works_cases: true, enabled: true },
  { id: "acct-gone", name: "Gil Gone", unit: UNIT, works_cases: true, enabled: false },
];

type Who = "author" | "editor" | "reader" | "authorNoWork";
const READERS: Record<Who, Omit<Reader, "token">> = {
  author: { unit: UNIT, rights: ["investigate", "work_cases"], levels: { "c-harbour": "author" }, account: "acct-author" },
  editor: { unit: UNIT, rights: ["investigate", "work_cases"], levels: { "c-harbour": "editor" }, account: "acct-zed" },
  reader: { unit: UNIT, rights: ["read_cases", "read_reports"], levels: { "c-harbour": "viewer" }, account: "acct-rae" },
  authorNoWork: { unit: UNIT, rights: ["investigate"], levels: { "c-harbour": "author" }, account: "acct-author" },
};

interface Session {
  cookie: string;
  csrf: string;
  token: string;
}

interface World {
  app: Express;
  conduit: CasesConduit;
  as(who: Who): Promise<Session>;
}

async function world(answers: Partial<Omit<CasesConduitOptions, "readers">> = {}, conduitUrl?: string, homes: Record<string, string> = {}): Promise<World> {
  const readers: Reader[] = [];
  const tokens = new Map<Who, string>();
  for (const who of Object.keys(READERS) as Who[]) {
    const token = bearer();
    tokens.set(who, token);
    readers.push({ token, ...READERS[who], levels: { ...READERS[who].levels } });
  }
  // Copies, so a write in one world changes nothing in another.
  const cases = CASES.map((c) => ({ ...c, home_of: homes[c.id], access: c.access ? { ...c.access, authors: [...c.access.authors], history: [...(c.access.history ?? [])] } : undefined }));
  const conduit = await casesConduit(byRole({ readers, cases, people: PEOPLE, ...answers }));
  conduits.push(conduit);
  let next = "";
  const provider: IdentityProvider = {
    async signIn() {
      return { subject: `sub-${next.slice(-6)}`, displayName: "Alex Example", accessToken: next, refreshToken: `refresh-${next}`, idpSessionExpiresAt: Date.now() + 10 * 3600 * 1000 };
    },
  };
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: provider,
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduitUrl ?? conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const as = async (who: Who): Promise<Session> => {
    next = tokens.get(who) as string;
    const res = await request(app).get("/session/sign-in");
    if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
    const cookie = cookieFrom(res);
    const home = await request(app).get("/").set("Cookie", cookie);
    conduit.calls.splice(0);
    return { cookie, csrf: csrfFromPage(home.text), token: next };
  };
  return { app, conduit, as };
}

const getAs = (w: World, s: Session, path: string) => request(w.app).get(path).set("Cookie", s.cookie);
function postAs(w: World, s: Session, pairs: [string, string][], token = true) {
  const all: [string, string][] = token ? [["_csrf", s.csrf], ...pairs] : pairs;
  return request(w.app).post(PATH).set("Cookie", s.cookie).type("form").send(new URLSearchParams(all).toString());
}
const calls = (c: CasesConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const writes = (c: CasesConduit): string[] => c.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.url} ${call.body}`);
/** One render's reads (R90): the case, the list, its datasets, its access, its history, then the rights. */
const FIVE = (id: string): string[] => [`GET /v1/investigations/${id}`, "GET /v1/investigations", `GET /v1/investigations/${id}/datasets`, `GET /v1/investigations/${id}/access`, `GET /v1/investigations/${id}/access/history`, "GET /v1/me/rights"];
const OFFERED = (id: string): string[] => [...FIVE(id), "GET /v1/datasets"];

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const tidy = (text: string): string => text.replace(/\s+/g, " ").replace(/ ([:,.])/g, "$1").trim();
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&rsaquo;|&#8250;/g, "›");

function mainOf(html: string): string {
  const found = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
const mainText = (html: string): string => tidy(unescape(textOf(mainOf(html))));

/** The summary list's rows, as "key: value [action]". */
/** The page's own second-level headings, in order (the frame's are outside its main). */
const headingsOf = (html: string): string[] => [...mainOf(html).matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => tidy(unescape(textOf(m[1] ?? ""))));
/** The words above the page's heading: the case's name. */
const captionOf = (html: string): string => tidy(unescape(textOf(/([\s\S]*?)<h1\b/.exec(mainOf(html))?.[1] ?? "")));
const summaryOf = (html: string): string[] =>
  [...mainOf(html).matchAll(/<div class="govuk-summary-list__row[^"]*">([\s\S]*?)<\/div>\s*(?=<div class="govuk-summary-list__row|<\/dl>)/g)].map((m) => {
    const row = m[1] as string;
    const key = tidy(unescape(textOf(/<dt class="govuk-summary-list__key">([\s\S]*?)<\/dt>/.exec(row)?.[1] ?? "")));
    const value = tidy(unescape(textOf(/<dd class="govuk-summary-list__value">([\s\S]*?)<\/dd>/.exec(row)?.[1] ?? "")));
    const action = /<a\b([^>]*)>([\s\S]*?)<\/a>/.exec(row);
    return action ? `${key}: ${value} [${tidy(unescape(textOf(action[2] as string)))} ${attr(action[1] as string, "href")?.replace(/&amp;/g, "&")}]` : `${key}: ${value}`;
  });

/** The history table's rows, each "when | who | what". */
const historyRows = (html: string): string[] => {
  const table = /<h2 id="history">[\s\S]*?<table\b[^>]*>([\s\S]*?)<\/table>/.exec(mainOf(html))?.[1] ?? "";
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? "";
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => tidy(unescape(textOf(c[1] as string)))).join(" | "));
};

/** No account id on the page: names, or "An account with no name on record", only. */
const idProblems = (html: string): string[] => ACCOUNT_IDS.filter((id) => mainOf(html).includes(id)).map((id) => `the page shows the account id ${id}`);

/** The R90 words: who can work the case, by unit and role, and nothing of sharing one person at a time. */
const whoProblems = (html: string, unit: string): string[] => {
  const found: string[] = [];
  if (!mainText(html).includes(tidy(SETTINGS_WORDS.who(unit)))) found.push("the page does not say who can work the case");
  if (!mainText(html).includes(SETTINGS_WORDS.narrower)) found.push("the page does not say how to keep work narrower");
  if (/Everyone in your unit|holds a level on this case|Who can open this case/.test(mainText(html))) found.push("the page still speaks of sharing");
  return found;
};

/** A refused Hand over: the error summary linked to the choice, the same sentence at it, the person chosen still chosen (none for one
 *  the page never offered). */
const chooseProblems = (html: string, sentence: string, chosen: string | undefined): string[] => {
  const found: string[] = [];
  const summary = /<div class="govuk-error-summary"[\s\S]*?<\/ul>/.exec(mainOf(html))?.[0] ?? "";
  if (!summary.includes(`href="#new-author"`) || !tidy(unescape(textOf(summary))).includes(sentence)) found.push(`the summary is ${JSON.stringify(tidy(textOf(summary)))}`);
  const checked = [...mainOf(html).matchAll(/<input\b[^>]*name="account"[^>]*>/g)].map((m) => m[0]).filter((i) => /\schecked\b/.test(i)).map((i) => attr(i, "value"));
  if (JSON.stringify(checked) !== JSON.stringify(chosen === undefined ? [] : [chosen])) found.push(`the choice holds ${JSON.stringify(checked)}`);
  if (!/govuk-error-message/.test(mainOf(html))) found.push("the choice says no error");
  return found;
};

/** The people the Hand over page offers, by the name each radio says. */
const offeredOf = (html: string): string[] =>
  [...mainOf(html).matchAll(/<input\b([^>]*)>\s*<label[^>]*>([\s\S]*?)<\/label>/g)]
    .filter((m) => attr(m[1] as string, "name") === "account")
    .map((m) => tidy(textOf(m[2] as string)));

/** A refused edit page: the error summary linked to the field, the same sentence at the field, the words typed kept. */
const editProblems = (html: string, sentence: string, field: string, typed: string): string[] => {
  const found: string[] = [];
  const summary = /<div class="govuk-error-summary"[\s\S]*?<\/ul>/.exec(mainOf(html))?.[0] ?? "";
  if (!summary.includes(`href="#${field}"`) || !tidy(unescape(textOf(summary))).includes(sentence)) found.push(`the summary is ${JSON.stringify(tidy(textOf(summary)))}`);
  const input = new RegExp(`<input\\b[^>]*id="${field}"[^>]*>`).exec(mainOf(html))?.[0] ?? "";
  if (attr(input, "value") !== typed) found.push(`the field holds ${JSON.stringify(attr(input, "value"))}, not ${JSON.stringify(typed)}`);
  if (!/govuk-error-message/.test(mainOf(html))) found.push("the field says no error");
  return found;
};

const scriptsOffProblems = (html: string): string[] => {
  const page = strip(html);
  const found: string[] = [];
  for (const s of page.matchAll(/<script\b([^>]*)>/g)) if (attr(s[1] as string, "type") !== "application/json") found.push("a script element");
  if (/\son[a-z]+\s*=/i.test(page)) found.push("an event-handler attribute");
  if (/\sstyle\s*=|<style\b/i.test(page)) found.push("an inline style");
  return found;
};

// ------------------------------------------------------------------------------------------------ the cases

describe("A case's settings on the GOV.UK tree (scenario CS, R90)", () => {
  it("CS62: to the case's Author holding work_cases: the name with Change, the dataset, the unit, the Author with Hand over, who can work it, and the history in words", async () => {
    const w = await world();
    const s = await w.as("author");
    const res = await getAs(w, s, settingsOf("c-harbour"));
    expect(res.status).toBe(200);
    expect(summaryOf(res.text)).toEqual([
      `Name: Wharf watch [Change name ${settingsOf("c-harbour")}&edit=name]`,
      `Reads dataset: ${datasetLabel(SHORT_ID, "Quay ledger")}`,
      `Unit: ${UNIT}`,
      `Author: Avery Author [Hand over the case ${settingsOf("c-harbour")}&edit=author]`,
    ]);
    // The prototype's screen: the case's name alone above the heading; then the summary, who can work it, and the history last.
    expect(captionOf(res.text)).toBe("Wharf watch");
    const h2 = headingsOf(res.text);
    expect(h2[0]).toBe("Who can work this case");
    expect(h2[h2.length - 1]).toBe("History");
    expect(h2).not.toContain("This case");
    expect(h2).not.toContain("Domain models");
    expect(mainText(res.text)).not.toContain("Your level");
    // The prototype's words, set as it sets them: the two role names in bold, the narrowing sentence an inset (the recheck's S3).
    expect(mainOf(res.text)).toContain("<strong>Analyst</strong>");
    expect(mainOf(res.text)).toContain("<strong>Reports viewer</strong>");
    expect(mainOf(res.text)).toMatch(new RegExp(`<div class="govuk-inset-text">\\s*${SETTINGS_WORDS.narrower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*</div>`));
    expect(whoProblems(res.text, UNIT)).toEqual([]);
    expect(historyRows(res.text)).toEqual([
      "1 August 2026 | Avery Author | Created the case",
      `3 August 2026 | Avery Author | Handed the case to ${SETTINGS_WORDS.noName}`,
      "4 August 2026 | An account with no name on record | Renamed the case to Wharf watch",
    ]);
    expect(idProblems(res.text)).toEqual([]);
    expect(calls(w.conduit)).toEqual([...OFFERED("c-harbour"), ...FRAME_READS]);
  });

  it("CS63: an Editor, a Reports viewer and an Author without work_cases see the same summary and words, with no Change, no Hand over and no change form", async () => {
    for (const who of ["editor", "reader", "authorNoWork"] as Who[]) {
      const w = await world();
      const s = await w.as(who);
      const res = await getAs(w, s, settingsOf("c-harbour"));
      expect(res.status, who).toBe(200);
      const rows = summaryOf(res.text);
      expect(rows, who).toEqual(["Name: Wharf watch", `Reads dataset: ${datasetLabel(SHORT_ID, "Quay ledger")}`, `Unit: ${UNIT}`, "Author: Avery Author"]);
      // With no change form, the page's own headings are the prototype's two that have landed (purpose and the case record come later).
      expect(headingsOf(res.text), who).toEqual(["Who can work this case", "History"]);
      expect(whoProblems(res.text, UNIT), who).toEqual([]);
      expect(mainOf(res.text), who).not.toMatch(/<form\b/);
      expect(calls(w.conduit), who).toEqual([...FIVE("c-harbour"), ...FRAME_READS]);
    }
  });

  it("CS64: Change the name: its page, one PATCH of exactly the name, a 303 and the new name said once; an empty name or a refusal is said, the words kept", async () => {
    const w = await world();
    const s = await w.as("author");
    const page = await getAs(w, s, `${settingsOf("c-harbour")}&edit=name`);
    expect(page.status).toBe(200);
    expect(mainText(page.text)).toContain(SETTINGS_WORDS.renameTitle);
    expect(mainText(page.text)).toContain(SETTINGS_WORDS.renameHint);
    w.conduit.calls.splice(0);
    const done = await postAs(w, s, [["action", "rename"], ["case", "c-harbour"], ["name", "  Quayside thefts  "]]);
    expect([done.status, done.headers["location"]]).toEqual([303, settingsOf("c-harbour")]);
    expect(writes(w.conduit)).toEqual(['PATCH /v1/investigations/c-harbour {"name":"Quayside thefts"}']);
    const after = await getAs(w, s, settingsOf("c-harbour"));
    expect(mainText(after.text)).toContain(SETTINGS_WORDS.nowCalled("Quayside thefts"));
    expect(summaryOf(after.text)[0]).toContain("Name: Quayside thefts");
    expect(mainText((await getAs(w, s, settingsOf("c-harbour"))).text)).not.toContain(SETTINGS_WORDS.nowCalled("Quayside thefts"));
    w.conduit.calls.splice(0);
    const blank = await postAs(w, s, [["action", "rename"], ["case", "c-harbour"], ["name", "   "]]);
    expect(blank.status).toBe(422);
    expect(editProblems(blank.text, SETTINGS_WORDS.enterName, "case-name", "   ")).toEqual([]);
    expect(writes(w.conduit)).toEqual([]);
    const editor = await w.as("editor");
    const refused = await postAs(w, editor, [["action", "rename"], ["case", "c-harbour"], ["name", "Mine now"]]);
    expect(refused.status).toBe(404);
  });

  it("CS65: Hand over: its page, one PUT naming the account and no body, a 303 and the new Author said once, in the summary and the history; each refusal said in the page's words", async () => {
    const w = await world();
    const s = await w.as("author");
    const page = await getAs(w, s, `${settingsOf("c-harbour")}&edit=author`);
    expect(page.status).toBe(200);
    expect(mainText(page.text)).toContain(SETTINGS_WORDS.handSays);
    expect(mainText(page.text)).toContain(SETTINGS_WORDS.newAuthorHint(UNIT));
    // The access pages review M1: the people who may be the Author are offered by name, each radio sending their account id; no one
    // else (a Reports viewer, another unit's Analyst, a disabled person) is offered, and nothing is typed.
    expect(offeredOf(page.text)).toEqual(["Alex Analyst"]);
    expect(page.text).toContain('value="acct-alex"');
    expect(page.text).not.toMatch(/<input\b[^>]*name="account"[^>]*type="text"/);
    // A forged id, and the name a person signs in with, are refused as the route refuses them.
    const refusals: [string, string, string | undefined][] = [
      ["acct-rae", SETTINGS_WORDS.cannotBeAuthor(UNIT), undefined],
      ["acct-fay", SETTINGS_WORDS.cannotBeAuthor(UNIT), undefined],
      ["acct-gone", SETTINGS_WORDS.cannotBeAuthor(UNIT), undefined],
      ["alex", SETTINGS_WORDS.cannotBeAuthor(UNIT), undefined],
      ["   ", SETTINGS_WORDS.enterAuthor, undefined],
    ];
    for (const [sent, sentence, chosen] of refusals) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, s, [["action", "hand"], ["case", "c-harbour"], ["account", sent]]);
      expect(chooseProblems(res.text, sentence, chosen), sent).toEqual([]);
      expect(res.text, sent).not.toContain("cannot_be_the_author");
      expect(res.text, sent).not.toContain("who can sign in</");
    }
    w.conduit.calls.splice(0);
    const done = await postAs(w, s, [["action", "hand"], ["case", "c-harbour"], ["account", "acct-alex"]]);
    expect([done.status, done.headers["location"]]).toEqual([303, settingsOf("c-harbour")]);
    expect(writes(w.conduit)).toEqual(["PUT /v1/investigations/c-harbour/author/acct-alex "]);
    const after = await getAs(w, s, settingsOf("c-harbour"));
    expect(mainText(after.text)).toContain(SETTINGS_WORDS.nowAuthor("Alex Analyst"));
    // The one handing over is an Editor now: the store answers so, and the page offers no Change or Hand over.
    expect(summaryOf(after.text)[3]).toBe(`Author: Alex Analyst`);
    // ADR-106: the access answer names only the accounts it carries (the Author, now Alex), so the one who handed over has no name here.
    expect(historyRows(after.text).at(-1)).toBe(`5 December 2026 | ${SETTINGS_WORDS.noName} | Handed the case to Alex Analyst`);
    // A home case is kept.
    const home = await world({}, undefined, { "c-harbour": "ds-home" });
    const hs = await home.as("author");
    const kept = await postAs(home, hs, [["action", "hand"], ["case", "c-harbour"], ["account", "acct-alex"]]);
    expect(chooseProblems(kept.text, SETTINGS_WORDS.homeCaseAuthor, "acct-alex")).toEqual([]);
  });

  it("CS66: the edit pages and the writes are offered to the Author holding work_cases alone; any other edit, or a case not theirs, is a page that is not there", async () => {
    const w = await world();
    for (const who of ["editor", "reader", "authorNoWork"] as Who[]) {
      const s = await w.as(who);
      for (const edit of ["name", "author"]) {
        const res = await getAs(w, s, `${settingsOf("c-harbour")}&edit=${edit}`);
        expect(res.status, `${who} ${edit}`).toBe(404);
      }
    }
    const s = await w.as("author");
    for (const path of [`${settingsOf("c-harbour")}&edit=unit`, `${settingsOf("c-harbour")}&edit=`, `${pageOf("c-harbour")}&edit=name`, `${settingsOf("c-elsewhere")}&edit=name`]) {
      expect((await getAs(w, s, path)).status, path).toBe(404);
    }
    // A post without the anti-forgery token sends nothing.
    w.conduit.calls.splice(0);
    const forged = await postAs(w, s, [["action", "hand"], ["case", "c-harbour"], ["account", "alex"]], false);
    expect(forged.status).toBe(403);
    expect(writes(w.conduit)).toEqual([]);
  });

  it("CS67: the reads are made once each, the case's first; a refusal of the case is the page that is not there, and any other failure could not be read", async () => {
    const w = await world();
    const s = await w.as("author");
    expect((await getAs(w, s, settingsOf("c-elsewhere"))).status).toBe(404);
    expect((await getAs(w, s, settingsOf("c-nothing"))).status).toBe(404);
    for (const answers of [{ access_answer: { status: 500, body: {} } }, { history_answer_access: { status: 200, body: [{ changed_at: "x" }] } }, { access_answer: { status: 200, body: { your_level: "author", unit: UNIT, authors: "acct-author", names: {}, dashboards: null } } }] as Partial<CasesConduitOptions>[]) {
      const broken = await world(answers);
      const bs = await broken.as("author");
      const res = await getAs(broken, bs, settingsOf("c-harbour"));
      expect(res.status, JSON.stringify(answers)).toBe(502);
      expect(mainText(res.text)).toContain(SETTINGS_WORDS.unreadable);
    }
  });

  it("CS68: every field of AccessView and AccessHistoryEntry is drawn or named as left out", async () => {
    expect([...SETTINGS_CENSUS.AccessView.drawn, ...SETTINGS_CENSUS.AccessView.left].sort()).toEqual(["authors", "dashboards", "names", "unit", "your_level"]);
    expect([...SETTINGS_CENSUS.AccessHistoryEntry.drawn, ...SETTINGS_CENSUS.AccessHistoryEntry.left].sort()).toEqual(["action", "changed_at", "changed_by", "level", "subject"]);
    const found = CASES[0] as Case;
    const base = accessOf(found, "author", { token: "t", unit: UNIT, rights: ["work_cases"], levels: {} });
    const drawn = async (access: Record<string, unknown>): Promise<string> => {
      const w = await world({ access_answer: { status: 200, body: access } });
      const s = await w.as("author");
      const res = await getAs(w, s, settingsOf("c-harbour"));
      expect(res.status, JSON.stringify(access)).toBe(200);
      return withoutNonce(mainOf(res.text)).replace(/name="_csrf" value="[^"]*"/g, "");
    };
    const was = await drawn(base);
    const changed: Record<string, unknown> = { unit: "another-unit", authors: ["acct-zed"], names: { "acct-author": "Avery Renamed" }, your_level: "editor", dashboards: ["dash-1"] };
    for (const [field, value] of Object.entries(changed)) {
      const moved = (await drawn({ ...base, [field]: value })) !== was;
      expect(moved, field).toBe((SETTINGS_CENSUS.AccessView.drawn as readonly string[]).includes(field));
    }
  });

  it("CS69: with scripts off each settings page is whole; no account id is shown anywhere", async () => {
    const w = await world();
    const s = await w.as("author");
    for (const path of [settingsOf("c-harbour"), `${settingsOf("c-harbour")}&edit=name`, `${settingsOf("c-harbour")}&edit=author`]) {
      const res = await getAs(w, s, path);
      expect(scriptsOffProblems(res.text), path).toEqual([]);
      expect(idProblems(res.text), path).toEqual([]);
    }
  });

  describe("CS73: each check shown red", () => {
    it("CS73: the checks fail for a planted fault", async () => {
      const w = await world();
      const s = await w.as("author");
      const res = await getAs(w, s, settingsOf("c-harbour"));
      expect(idProblems(res.text.replace("Avery Author", "acct-author"))).not.toEqual([]);
      expect(whoProblems(res.text.replace("every <strong>Reports viewer</strong> there", "nobody"), UNIT)).not.toEqual([]);
      expect(whoProblems(res.text.replace("</h1>", "</h1><p>Everyone in your unit: Viewer</p>"), UNIT)).not.toEqual([]);
      expect(scriptsOffProblems(res.text.replace("</h1>", "</h1><script>x()</script>"))).not.toEqual([]);
      const blank = await postAs(w, s, [["action", "rename"], ["case", "c-harbour"], ["name", " "]]);
      expect(editProblems(blank.text.replace('href="#case-name"', 'href="#x"'), SETTINGS_WORDS.enterName, "case-name", " ")).not.toEqual([]);
    });

    it("CS73: the fixture refuses a Hand over as the route does: work_cases, the Author level, the home case, who may be the Author", async () => {
      const w = await world({}, undefined, { "c-harbour": "ds-home" });
      const s = await w.as("author");
      const put = (token: string, account: string) => fetch(`${w.conduit.url}/v1/investigations/c-harbour/author/${account}`, { method: "PUT", headers: { Authorization: `Bearer ${token}` } });
      expect((await put(s.token, "acct-alex")).status).toBe(409);
      const plain = await world();
      const ps = await plain.as("author");
      const put2 = (token: string, account: string) => fetch(`${plain.conduit.url}/v1/investigations/c-harbour/author/${account}`, { method: "PUT", headers: { Authorization: `Bearer ${token}` } });
      expect((await put2(ps.token, "acct-rae")).status).toBe(409);
      const ed = await plain.as("editor");
      expect((await put2(ed.token, "acct-alex")).status).toBe(403);
      const nw = await plain.as("authorNoWork");
      expect((await put2(nw.token, "acct-alex")).status).toBe(403);
      // The name a person signs in with is no account id: refused, as the real route refuses it (the access pages review M1).
      expect((await put2(ps.token, "alex")).status).toBe(409);
      const listed = await fetch(`${plain.conduit.url}/v1/investigations/c-harbour/author-candidates`, { headers: { Authorization: `Bearer ${ps.token}` } });
      expect(await listed.json()).toEqual([{ id: "acct-alex", name: "Alex Analyst" }]);
      const notAuthor = await fetch(`${plain.conduit.url}/v1/investigations/c-harbour/author-candidates`, { headers: { Authorization: `Bearer ${ed.token}` } });
      expect(notAuthor.status).toBe(403);
      expect((await put2(ps.token, "acct-alex")).status).toBe(200);
    });
  });
});
