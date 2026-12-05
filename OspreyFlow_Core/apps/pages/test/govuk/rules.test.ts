/**
 * *What raises alerts* as a GOV.UK page: every rule of a case and every watch of the reader's, filtered by column over the rows sent, with
 * the alerts suppressed today beside each and the screening lists beneath, read-only (slice RM2a1; ADR-146 decision 5; ADR-152 decisions 5,
 * 6, 7 and 12; FUNCTIONS row `alert-rules`; scenario RU of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first).
 * `tests/glass_trees/test_govuk_rules_scenario.py` holds the scenario and this file in step.
 *
 * The Conduit is the golden Conduit over the rules routes' goldens (`tests/glass_trees/page_goldens/rules_routes.py`: the alert sources
 * and the screening lists, run in process for two readers who see different things, and every refusal).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the rows out of the order sent, or a cell not in React's words                                   -> RU1
 *  - a maker or owner printed by id, or a missing name not "someone"                                  -> RU2
 *  - a stopped watch without why                                                                      -> RU3
 *  - a filter sent to the Conduit, or matching other than the shown words                             -> RU4
 *  - a suppressed alert not beside its rule, not a link, or its id printed                            -> RU5
 *  - the lists not read-only, not in React's words, or a manage control drawn                         -> RU6
 *  - another reader's watch, a higher count or a list above the reader drawn (rule 4)                 -> RU7
 *  - a refusal said in words, or other than the unknown path's page byte for byte                     -> RU8, RU9
 *  - a body missing a required field drawn in part                                                    -> RU10
 *  - a field neither drawn nor named as left out, or `rule_id` printed                                -> RU11
 *  - the keyboard's order, or a need for a script                                                     -> RU12
 *  - an empty case not said                                                                           -> RU13
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { NOT_FOUND } from "../../server/views/notFoundWords.js";
import { RULES_WORDS } from "../../server/views/rulesWords.js";
import { testClock } from "../support/clock.js";
import { checkPage } from "../kit/pageRules.js";
import { FRAME_PATHS } from "../support/frameRead.js";
import { goldenConduit, goldenOf, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const ROUTE = "rules-routes";
const CASE = "case-rules";
const SOURCES = `/v1/investigations/${CASE}/alert-sources`;
const LISTS = "/v1/screening-lists";
// Batch 9 (R52): the About column's reads, made after the inventory's two, one for each kind of row the page holds.
const ABOUT = ["rules", "hotlists", "monitors", "patterns"].map((part) => `/v1/investigations/${CASE}/${part}`);
const page = (query = "", caseId = CASE): string => `/rules?case=${caseId}${query}`;
/** Batch 9: the screening lists are a view of their own, the tree's Screening lists leaf; the inventory no longer reads or draws them. */
const SCREENING = "&part=screening";

function appFor(conduit: { url: string }, token: string): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: () => undefined,
  });
}

interface Visit {
  conduit: GoldenConduit;
  csrf: string;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
  post(path: string, form: Record<string, string>): ReturnType<ReturnType<typeof request>["post"]>;
}

const goldens: GoldenConduit[] = [];
afterEach(async () => {
  const misses = goldens.flatMap((g) => g.misses.map((seen) => `${seen.method} ${seen.url}`));
  while (goldens.length > 0) await goldens.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

async function visit(reader = "rules-official"): Promise<Visit> {
  const conduit = await goldenConduit(ROUTE, Object.fromEntries(goldenReaders([ROUTE]).map((r) => [r, bearer()])));
  goldens.push(conduit);
  const app = appFor(conduit, conduit.tokens[reader] as string);
  const signed = await signIn(app);
  // The sign-in's own Home render (FRM1: HM1 and the frame) is not the page's: neither its calls nor its misses are a case's.
  conduit.calls.splice(0);
  conduit.misses.splice(0);
  return {
    conduit,
    csrf: signed.csrf,
    get: (path) => request(app).get(path).set("Cookie", signed.cookie),
    post: (path, form) => request(app).post(path).set("Cookie", signed.cookie).type("form").send(form),
  };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const plain = (fragment: string): string => unescaped(textOf(fragment)).replace(/\s+/g, " ").trim();
const tableOf = (html: string, name: string): string => (new RegExp(`<table class="table ${name}">([\\s\\S]*?)</table>`).exec(mainOf(html))?.[1] as string | undefined) ?? "";
/** Each body row of a table, as its cells' words (the row's header cell first). */
const rowsOf = (html: string, name = "rules__table"): string[][] =>
  [...((/<tbody>([\s\S]*?)<\/tbody>/.exec(tableOf(html, name))?.[1] as string | undefined) ?? "").matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((row) =>
    [...(row[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => plain(cell[1] as string)),
  );
const firstCells = (html: string): string[] =>
  [...((/<tbody>([\s\S]*?)<\/tbody>/.exec(tableOf(html, "rules__table"))?.[1] as string | undefined) ?? "").matchAll(/<th scope="row">([\s\S]*?)(?:<ul|<\/th>)/g)].map((m) => plain(m[1] as string));
const sameFor = (csrf: string, html: string): string => html.split(csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');

type Body = Record<string, unknown>;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const sourcesBody = (reader = "rules-official"): Body => clone(goldenOf(ROUTE, "rules", reader, "", SOURCES).body as Body);
const listsBody = (reader = "rules-secret"): Body => clone(goldenOf(ROUTE, "rules", reader, "", LISTS).body as Body);
const sourcesOf = (b: Body): Body[] => b["sources"] as Body[];
const listsOf = (b: Body): Body[] => b["lists"] as Body[];

/** The page drawn over one read's body changed, the other read the golden's, as the rules-secret reader (who sees every list). */
async function through(path: string, body: Body, reader = "rules-secret"): Promise<{ status: number; text: string }> {
  const v = await visit(reader);
  v.conduit.fault = { path, status: 200, body };
  // Batch 9: the lists' read is the screening view's alone.
  const res = await v.get(page(path === LISTS ? SCREENING : ""));
  return { status: res.status, text: mainOf(res.text) };
}

function fieldsOf(file: string, name: string): { field: string; required: boolean }[] {
  const text = read(CORE, "packages", "schemas", "generated", file);
  const found = new RegExp(`export interface ${name} \\{\\n([\\s\\S]*?)\\n\\}`).exec(text);
  if (!found) throw new Error(`${file} has no interface ${name}`);
  return [...(found[1] as string).matchAll(/^  ([a-z_0-9]+)(\??): /gm)].map((m) => ({ field: m[1] as string, required: m[2] !== "?" }));
}

/** The scenario's "Left out, by field name" sentence, held here too: `test_govuk_rules_scenario.py` holds them equal. */
const LEFT_OUT = [
  "AlertSource.rule_id", "AlertSource.kind", "AlertSource.maker", "AlertSource.owner", "SuppressedAlert.by",
  "ScreeningListStatus.location", "ScreeningListStatus.attempted_at", "ScreeningListStatus.schedule", "ScreeningListStatus.schedule_owner",
  "ScreeningListsOverview.can_manage",
];
/** How each drawn field is changed, on the first row (the structuring rule, with two suppressed alerts) or the first list. */
const DRAWN: Record<string, (row: Body) => void> = {
  "AlertSource.name": (r) => void (r["name"] = "Another rule"),
  // RM2a2: a rule's name links to its page, so its id is drawn, in that link's address alone.
  "AlertSource.id": (r) => void (r["id"] = "another-rule"),
  "AlertSource.source": (r) => void (r["source"] = "watch"),
  "AlertSource.maker_name": (r) => void (r["maker_name"] = "Robin Other"),
  "AlertSource.dataset_id": (r) => void (r["dataset_id"] = "moorland-extract"),
  "AlertSource.owner_name": (r) => void (r["owner_name"] = "Robin Other"),
  "AlertSource.state": (r) => void (r["state"] = "draft"),
  "AlertSource.stopped_why": (r) => void ((r["state"] = "stopped"), (r["stopped_why"] = "A reason in words.")),
  "AlertSource.expires_on": (r) => void (r["expires_on"] = "2027-03-01"),
  "AlertSource.last_fired_at": (r) => void (r["last_fired_at"] = "2026-09-01T09:00:00Z"),
  "AlertSource.alerts_30_days": (r) => void (r["alerts_30_days"] = 9),
  "AlertSource.not_of_interest": (r) => void (r["not_of_interest"] = 0.25),
  "AlertSource.suppressed": (r) => void (r["suppressed"] as unknown[]).reverse(),
  "SuppressedAlert.alert_id": (q) => void (q["alert_id"] = "alert-another"),
  "SuppressedAlert.until": (q) => void (q["until"] = "2027-01-05"),
  "SuppressedAlert.reason": (q) => void (q["reason"] = "Another reason"),
  "SuppressedAlert.by_name": (q) => void (q["by_name"] = "Robin Other"),
  "ScreeningListStatus.list_name": (l) => void (l["list_name"] = "Another list"),
  "ScreeningListStatus.source": (l) => void (l["source"] = "eu_consolidated"),
  "ScreeningListStatus.dataset": (l) => void ((l["synthetic"] = false), (l["dataset"] = "ofac_sdn")),
  "ScreeningListStatus.synthetic": (l) => void (l["synthetic"] = false),
  "ScreeningListStatus.licence": (l) => void (l["licence"] = "Another licence"),
  "ScreeningListStatus.licence_confirmed": (l) => void (l["licence_confirmed"] = false),
  "ScreeningListStatus.licence_note": (l) => void ((l["licence_confirmed"] = false), (l["licence_note"] = "a reason in words")),
  "ScreeningListStatus.closed_note": (l) => void (l["closed_note"] = "a closed list's words"),
  "ScreeningListStatus.version": (l) => void (l["version"] = "2026-12-01"),
  "ScreeningListStatus.entries": (l) => void (l["entries"] = 7),
  "ScreeningListStatus.updated_at": (l) => void (l["updated_at"] = "2026-09-01T06:00:00Z"),
  "ScreeningListStatus.failure": (l) => void (l["failure"] = "A failure in words."),
  "ScreeningListStatus.schedule_words": (l) => void (l["schedule_words"] = "every Monday at 07:00"),
  "ScreeningListStatus.next_refresh": (l) => void (l["next_refresh"] = "2026-12-07T07:00:00Z"),
  "ScreeningListsOverview.lists": (o) => void (o["lists"] as unknown[]).reverse(),
};

describe("what raises alerts (the govuk tree)", () => {
  it("RU1: two rules, a draft and a watch, in the order sent, each cell in React's words", async () => {
    const v = await visit();
    const res = await v.get(page());
    expect(res.status).toBe(200);
    expect(words(res.text)).toContain("All alert rules"); // batch 9: the inventory's heading
    expect(firstCells(res.text)).toEqual([
      "Payments just under the limit",
      "Money moved on within the hour",
      "Payments split across the team's accounts",
      "Hotlist 07700 900789",
      "Watched pattern",
    ]);
    const [structuring, draft, , hotlist] = rowsOf(res.text);
    // Batch 9 (R52): About second: a typology rule's types are not known; a hotlist made before Look in looks in any identifier.
    expect(structuring?.slice(1)).toEqual(["Not known", "Robin Rulewright", "Rule", "harbour-extract", "Robin Rulewright", "Live", "—", "21 November 2026", "2", "50%"]);
    expect(draft?.slice(1)).toEqual(["Not known", "someone", "Rule", "—", "someone", "Draft", "—", "Never", "0", "none closed"]);
    expect(hotlist?.slice(1)).toEqual(["Any identifier", "Olu Official", "Watch", "harbour-extract", "Olu Official", "Live", "1 February 2027", "15 November 2026", "1", "none closed"]);
    // The routed rule is a sentence on a Person; the stopped watch's pattern is gone, so it is "Several items".
    expect(rowsOf(res.text).map((r) => r[1])).toEqual(["Not known", "Not known", "Person", "Any identifier", "Several items"]);
    expect(words(res.text)).toContain(RULES_WORDS.shown(5, 5));
    // Batch 9: the inventory reads its sources and what each row is about; the lists are the screening view's.
    expect(v.conduit.calls.map((c) => c.url)).toEqual([SOURCES, ...ABOUT, ...FRAME_PATHS]);
    // Rule 15: the same page with its rows sorted by name is not the order sent.
    const sorted = [...firstCells(res.text)].sort();
    expect(sorted).not.toEqual(firstCells(res.text));
  });

  it("RU2: a maker and an owner by name, a team by its name, someone where none is sent, never the id", async () => {
    const v = await visit();
    const res = await v.get(page());
    const routed = rowsOf(res.text)[2];
    expect(routed?.[5]).toBe("Wing team");
    for (const id of ["robin-rules", "nameless-rules", "analyst-rules-official", "team-wing"]) expect(mainOf(res.text)).not.toContain(id);
    // Rule 15: the owner's id printed is found.
    const planted = mainOf(res.text).replace(">Wing team<", ">team-wing<");
    expect(planted).toContain("team-wing");
  });

  it("RU3: a stopped watch says why it is stopped, in the route's words", async () => {
    const v = await visit();
    const res = await v.get(page());
    const stopped = rowsOf(res.text)[4];
    expect(stopped?.[6]).toBe("Stopped Its owner can no longer sign in to the service.");
  });

  it("RU4: a filter on Maker keeps the rows whose shown maker holds the words, over what was sent; the route is asked once, with no filter", async () => {
    const v = await visit();
    const res = await v.get(page("&maker=rulewright"));
    expect(firstCells(res.text)).toEqual(["Payments just under the limit", "Payments split across the team's accounts"]);
    expect(words(res.text)).toContain(RULES_WORDS.shown(2, 5));
    // Batch 9: the inventory reads its sources and what each row is about; the lists are the screening view's.
    expect(v.conduit.calls.map((c) => c.url)).toEqual([SOURCES, ...ABOUT, ...FRAME_PATHS]);
    // "someone" is the shown word of an unnamed maker, so it is matched; an id never is.
    expect(firstCells((await v.get(page("&maker=someone"))).text)).toEqual(["Money moved on within the hour"]);
    expect(firstCells((await v.get(page("&maker=nameless"))).text)).toEqual([]);
    expect(words((await v.get(page("&maker=nameless"))).text)).toContain(RULES_WORDS.noneMatch);
    // Two filters at once, and each field keeps what was typed.
    const both = await v.get(page("&source=watch&state=stop"));
    expect(firstCells(both.text)).toEqual(["Watched pattern"]);
    expect(mainOf(both.text)).toContain('id="filter-state" name="state" type="text" value="stop"');
    expect(v.conduit.calls.every((c) => c.query.toString() === "")).toBe(true);
  });

  it("RU5: a rule's two suppressed alerts beside it, each a link to its alert, until when, by whom and why", async () => {
    const v = await visit();
    const res = await v.get(page());
    const cell = /<th scope="row">([\s\S]*?)<\/th>/.exec(tableOf(res.text, "rules__table"))?.[1] ?? "";
    const items = [...cell.matchAll(/<li><a href="([^"]*)">([^<]*)<\/a>([^<]*)<\/li>/g)].map((m) => ({ href: unescaped(m[1] as string), text: plain(`${m[2]}${m[3]}`) }));
    expect(items).toEqual([
      { href: "/alerts?alert=alert-rules-2", text: "One alert suppressed until 30 November 2026 by someone: A known payroll run" },
      { href: "/alerts?alert=alert-rules-1", text: "One alert suppressed until 1 December 2026 by Sam Example: Waiting for the bank's reply" },
    ]);
    // The alert's id is in the link's address alone, never in words.
    expect(words(res.text)).not.toContain("alert-rules-1");
    expect(words(res.text.replace(">One alert suppressed until 1 December 2026<", ">alert-rules-1<"))).toContain("alert-rules-1");
  });

  it("RU6: the screening lists, read-only, in React's columns and sentences, with no control to subscribe or refresh (batch 9: their own view)", async () => {
    const v = await visit();
    const res = await v.get(page(SCREENING));
    expect(words(res.text)).toContain(RULES_WORDS.listsTitle);
    expect(words(res.text)).toContain(RULES_WORDS.listsStudio);
    expect([...tableOf(res.text, "rules__lists").matchAll(/<th scope="col">([^<]*)<\/th>/g)].map((m) => m[1])).toEqual(RULES_WORDS.listColumns);
    expect(rowsOf(res.text, "rules__lists")).toEqual([
      ["Synthetic sanctions list OFAC SDN list (US Treasury) · synthetic Licence: Public domain (US government work)", "2026-11-20", "1,250", "20 November 2026",
        "Up to date with its last refresh.", "Refreshed every day at 06:00; next 24 November 2026"],
      ["Synthetic UN list UN Security Council consolidated list · synthetic Licence: Synthetic, made for OspreyFlow Synthetic lists only: no open licence was found for the UN consolidated list, and the UN's general terms allow personal, non-commercial use only.",
        "—", "0", "—", "Not yet read: it is refreshed in Load data's Sources.", "By hand only"],
    ]);
    // No form at all (batch 9: the inventory's filter is not on this view); nothing subscribes, refreshes or posts.
    expect([...mainOf(res.text).matchAll(/<form\b[^>]*>/g)].map((m) => m[0])).toEqual([]);
    expect([...mainOf(res.text).matchAll(/<button\b[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual([]);
    expect(mainOf(res.text)).not.toMatch(/method="post"/i);
    // No list at all: React's sentence (the route's own answer with its lists emptied: what a reader cleared for none is sent).
    const none = await through(LISTS, { ...listsBody(), lists: [] });
    expect(plain(none.text)).toContain(RULES_WORDS.noLists);
    expect(none.text).not.toContain("rules__lists");
    // Rule 15: a manage control drawn is seen.
    expect(mainOf(res.text).replace("</main>", "").concat('<form method="post">')).toMatch(/method="post"/);
  });

  it("RU7: access control (rule 4): the SECRET reader is not sent the OFFICIAL reader's watches; the OFFICIAL reader is not counted the alert, nor sent the list, only the SECRET reader may see", async () => {
    const official = (await (await visit("rules-official")).get(page())).text;
    const secret = (await (await visit("rules-secret")).get(page())).text;
    expect(firstCells(secret)).toEqual(["Payments just under the limit", "Money moved on within the hour", "Payments split across the team's accounts"]);
    expect(secret).not.toContain("07700 900789");
    // Batch 9: the About column is second, so the counts sit one column on.
    expect(rowsOf(official)[0]?.[9]).toBe("2");
    expect(rowsOf(secret)[0]?.[9]).toBe("3");
    expect(rowsOf(official)[0]?.[8]).toBe("21 November 2026");
    expect(rowsOf(secret)[0]?.[8]).toBe("22 November 2026");
    // Batch 9: the lists are the screening view's.
    const officialLists = (await (await visit("rules-official")).get(page(SCREENING))).text;
    const secretLists = (await (await visit("rules-secret")).get(page(SCREENING))).text;
    expect(officialLists).not.toContain("Restricted watch list (synthetic)");
    expect(secretLists).toContain("Restricted watch list (synthetic)");
    // Rule 15: one golden for both readers would draw the same page.
    expect(official).not.toBe(secret);
  });

  it("RU8: access control: no level and a case not there each get the unknown path's page, byte for byte", async () => {
    // Batch 4 (0.7.5), REQ-044: the place not offered and the right not held are said (RU8b); before batch 4 they were here.
    const pages: string[] = [];
    for (const [reader, path] of [
      ["rules-outsider", page()],
      ["rules-outsider", page("", "no-such-case")],
    ] as [string, string][]) {
      const v = await visit(reader);
      const res = await v.get(path);
      expect(res.status, `${reader} ${path}`).toBe(404);
      for (const leak of ["place_required", "right_required", "read_alert_queue", "investigation_not_found"]) expect(res.text).not.toContain(leak);
      expect(sameFor(v.csrf, res.text), `${reader} ${path}`).toBe(sameFor(v.csrf, (await v.get("/nothing-is-served-here")).text));
      pages.push(words(res.text));
      // Nothing else is asked once the first read is refused.
      expect(v.conduit.calls.map((c) => c.url)).toEqual([path.includes("no-such-case") ? "/v1/investigations/no-such-case/alert-sources" : SOURCES]);
    }
    expect(new Set(pages).size).toBe(1);
    expect(pages[0]).toContain(NOT_FOUND.message);
    // No case named, or one that is not a plain name: the same page, and nothing is asked.
    const v = await visit();
    for (const path of ["/rules", "/rules?case=a%20b", "/rules?case=../x"]) {
      const res = await v.get(path);
      expect(res.status, path).toBe(404);
      expect(sameFor(v.csrf, res.text), path).toBe(sameFor(v.csrf, (await v.get("/nothing-is-served-here")).text));
    }
    expect(v.conduit.calls).toEqual([]);
  });

  it("RU8b: access control: the place not offered and the right not held are said, and nothing else is asked (batch 4, REQ-044; refused before the case, rule 3)", async () => {
    for (const reader of ["rules-no-place", "rules-no-right"]) {
      const v = await visit(reader);
      const res = await v.get(page());
      expect(res.status, reader).toBe(403);
      expect(words(res.text), reader).toMatch(/Ask an administrator/);
      for (const leak of ["place_required", "right_required", "read_alert_queue", "investigation_not_found"]) expect(res.text, reader).not.toContain(leak);
      expect(v.conduit.calls.map((c) => c.url), reader).toEqual([SOURCES]);
    }
  });

  it("RU9: access control, the lists' read: refused while the inventory is not, the page draws no lists section and no inventory", async () => {
    // Batch 4 (0.7.5): the place's refusal is said (REQ-044); before batch 4 it was the unknown path's page.
    const v = await visit();
    v.conduit.fault = { path: LISTS, status: 403, body: { detail: { error: "place_required", place: "rules" } } };
    // Batch 9: the lists are read by the screening view alone.
    const res = await v.get(page(SCREENING));
    expect(res.status).toBe(403);
    expect(res.text).not.toContain(RULES_WORDS.listsTitle);
    expect(res.text).not.toContain(RULES_WORDS.caption);
  });

  it("RU10: a body missing any field its generated type requires is could not be read (502)", async () => {
    for (const { field, required } of fieldsOf("AlertSource.ts", "AlertSource")) {
      if (!required) continue;
      const body = sourcesBody("rules-secret");
      delete sourcesOf(body)[0]?.[field];
      expect((await through(SOURCES, body)).status, `AlertSource.${field}`).toBe(502);
    }
    for (const { field, required } of fieldsOf("SuppressedAlert.ts", "SuppressedAlert")) {
      if (!required) continue;
      const body = sourcesBody("rules-secret");
      delete ((sourcesOf(body)[0]?.["suppressed"] as Body[])[0] as Body)[field];
      expect((await through(SOURCES, body)).status, `SuppressedAlert.${field}`).toBe(502);
    }
    for (const { field, required } of fieldsOf("ScreeningListsOverview.ts", "ScreeningListStatus")) {
      if (!required) continue;
      const body = listsBody();
      delete listsOf(body)[0]?.[field];
      expect((await through(LISTS, body)).status, `ScreeningListStatus.${field}`).toBe(502);
    }
    expect((await through(SOURCES, {})).status).toBe(502);
    expect((await through(LISTS, { lists: "none" })).status).toBe(502);
    const unread = await through(SOURCES, {});
    expect(plain(unread.text)).toContain(RULES_WORDS.unreadable);
  }, 120_000);

  it("RU11: every field of AlertSource, SuppressedAlert and the lists' overview is drawn or named in the scenario as left out; rule_id is never printed", async () => {
    const found: string[] = [];
    const census = async (type: string, file: string, path: string, base: () => Body, at: (b: Body) => Body): Promise<void> => {
      for (const { field } of fieldsOf(file, type)) {
        const key = `${type}.${field}`;
        if (LEFT_OUT.includes(key) === Boolean(DRAWN[key])) found.push(`${key} is ${DRAWN[key] ? "both drawn and left out" : "neither drawn nor left out"}`);
        const before = base();
        const after = clone(before);
        const target = at(after);
        if (DRAWN[key]) DRAWN[key](target);
        else target[field] = typeof target[field] === "string" ? `${target[field] as string}-changed` : "changed";
        const [a, b] = [await through(path, before), await through(path, after)];
        if (DRAWN[key] && a.text === b.text) found.push(`${key} is not drawn`);
        if (!DRAWN[key] && b.status === 200 && a.text !== b.text) found.push(`${key} is named as left out, but changing it changes the page`);
      }
    };
    await census("AlertSource", "AlertSource.ts", SOURCES, () => sourcesBody("rules-secret"), (b) => sourcesOf(b)[0] as Body);
    await census("SuppressedAlert", "SuppressedAlert.ts", SOURCES, () => sourcesBody("rules-secret"), (b) => (sourcesOf(b)[0]?.["suppressed"] as Body[])[0] as Body);
    await census("ScreeningListStatus", "ScreeningListsOverview.ts", LISTS, () => listsBody(), (b) => listsOf(b)[0] as Body);
    await census("ScreeningListsOverview", "ScreeningListsOverview.ts", LISTS, () => listsBody(), (b) => b);
    expect(found).toEqual([]);
    const real = await (await visit()).get(page());
    expect(mainOf(real.text)).not.toContain("typology:");
    // Rule 15: `rule_id` printed is seen.
    expect(mainOf(real.text).replace("Payments just under the limit", "typology:structuring-rules")).toContain("typology:");
  }, 300_000);

  it("RU12: the keyboard's order and scripts off are walked by their own specs", () => {
    expect(read(PAGES_DIR, "test", "govuk", "keyboard", "rules.spec.ts")).toContain("RUK1");
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "rules.spec.ts")).toContain("RUO1");
  });

  it("RU13: a case nothing raises alerts in says so, with no table, and the lists still on their own view", async () => {
    const v = await visit("rules-secret");
    const res = await v.get(page("", "case-rules-empty"));
    expect(res.status).toBe(200);
    expect(words(res.text)).toContain(RULES_WORDS.noSources);
    expect(tableOf(res.text, "rules__table")).toBe("");
    expect(rowsOf((await v.get(page(SCREENING, "case-rules-empty"))).text, "rules__lists")).toHaveLength(3);
  });

  it("B4P1: batch 4 (0.7.5): what raises alerts, unfiltered and filtered to nothing, passes every every-page rule (the kit's checkPage)", async () => {
    const v = await visit();
    for (const path of [page(), page("&name=nothing-is-called-this")]) {
      const res = await v.get(path);
      expect(res.status, path).toBe(200);
      await checkPage({ html: res.text, url: path });
    }
  });
});
