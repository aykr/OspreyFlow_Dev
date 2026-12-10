/**
 * One rule's GOV.UK page, read-only, and *Changes*, the case's rule audit a page at a time (slice RM2a2; ADR-146 decisions 3, 5 and 6;
 * ADR-109 ruling 1; ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS row `alert-rules`; scenario RU's rows from RU14, written first).
 * `tests/glass_trees/test_govuk_rules_scenario.py` holds the scenario and this file in step.
 *
 * The Conduit is the golden Conduit over the rule routes' goldens (`tests/glass_trees/page_goldens/rule_routes.py`: the rules list, a rule's
 * versions, its schedule and runs, its standard files, the alert it was opened from, the reader's rights and the case's rule audit, run in
 * process for readers who see different things, and every refusal).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a rule's sentence or parameters printed raw, or its versions not by name                         -> RU14
 *  - a scheduled rule's runs not drawn, or "It has not run yet." not said                             -> RU15
 *  - a rule that runs as data loads asked for its runs, or the refusal's words drawn                  -> RU16
 *  - a download built by the page, not the route's file; or offered for a rule with none              -> RU17
 *  - an id not in the reader's list answered by a second read, or not the unknown path's page         -> RU18
 *  - the inset drawn for an alert another rule raised, or a hidden alert answered unlike a missing one -> RU19
 *  - the audit cut at a page with no way on, or its total not said                                    -> RU20
 *  - an entry withheld from one reader drawn or counted for them (rule 4)                             -> RU21
 *  - Changes offered or answered in words to a reader without the right or the level (rule 4)        -> RU22
 *  - a rule of a dataset the reader may not read drawn (rule 4)                                       -> RU23
 *  - a file sent to a reader the place is not offered to (rule 4)                                     -> RU24
 *  - a field neither drawn nor named as left out, a body the route did not send drawn, an id printed -> RU25
 *  - the keyboard's order, or a need for a script                                                     -> RU26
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
import { testClock } from "../support/clock.js";
import { checkPage } from "../kit/pageRules.js";
import { CASE_FRAME_PATHS, FRAME_PATHS } from "../support/frameRead.js";
import { goldenConduit, goldenOf, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const ROUTE = "rule-routes";
const CASE = "case-rulebook";
const RULES = `/v1/investigations/${CASE}/rules`;
const AUDIT = `${RULES}/audit`;
const ME = "/v1/me/rights";
const SENTENCE = "rulebook-sentence";
const SCHEDULED = "rulebook-scheduled";
const SCHEDULED_DRAFT = "rulebook-scheduled-draft";
const STRUCTURING = "rulebook-structuring";
const OUT_OF_REACH = "rulebook-moorland";
const rulePage = (rule: string, more = ""): string => `/rules?case=${CASE}&rule=${rule}${more}`;
const changesPage = (offset?: number): string => `/rules?case=${CASE}&changes=1${offset === undefined ? "" : `&offset=${offset}`}`;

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
}

const goldens: GoldenConduit[] = [];
afterEach(async () => {
  const misses = goldens.flatMap((g) => g.misses.map((seen) => `${seen.method} ${seen.url}`));
  while (goldens.length > 0) await goldens.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

async function visit(reader = "rule-author"): Promise<Visit> {
  const conduit = await goldenConduit(ROUTE, Object.fromEntries(goldenReaders([ROUTE]).map((r) => [r, bearer()])));
  goldens.push(conduit);
  const app = appFor(conduit, conduit.tokens[reader] as string);
  const signed = await signIn(app);
  // The sign-in's own Home render (FRM1: HM1 and the frame) is not the page's: neither its calls nor its misses are a case's.
  conduit.calls.splice(0);
  conduit.misses.splice(0);
  return { conduit, csrf: signed.csrf, get: (path) => request(app).get(path).set("Cookie", signed.cookie) };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const plain = (fragment: string): string => unescaped(textOf(fragment)).replace(/\s+/g, " ").trim();
const sameFor = (csrf: string, html: string): string => html.split(csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
/** Each link in the page's main part, as its words and its address. */
const linksOf = (html: string): { text: string; href: string }[] =>
  [...mainOf(html).matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ text: plain(m[2] as string), href: unescaped(m[1] as string) }));
const itemsOf = (html: string, name: string): string[] =>
  [...((new RegExp(`<(?:ol|ul) aria-label="${name}">([\\s\\S]*?)</(?:ol|ul)>`).exec(mainOf(html))?.[1] as string | undefined) ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map(
    (m) => plain(m[1] as string),
  );
const auditRows = (html: string): string[][] =>
  [...((/<tbody>([\s\S]*?)<\/tbody>/.exec(mainOf(html))?.[1] as string | undefined) ?? "").matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((row) =>
    [...(row[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => plain(cell[1] as string)),
  );

type Body = Record<string, unknown>;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const golden = (world: string, reader: string, path: string, query = ""): unknown => clone(goldenOf(ROUTE, world, reader, query, path).body);
const rulesBody = (): Body[] => golden("rule", "rule-author", RULES) as Body[];
const ruleIn = (list: Body[], id: string): Body => list.find((r) => r["id"] === id) as Body;

/** The page drawn over one read's body changed, every other read the golden's. */
async function through(path: string, body: unknown, page: string, reader = "rule-author"): Promise<{ status: number; text: string }> {
  const v = await visit(reader);
  v.conduit.fault = { path, status: 200, body };
  const res = await v.get(page);
  return { status: res.status, text: mainOf(res.text) };
}

async function unknownPage(v: Visit): Promise<string> {
  return sameFor(v.csrf, (await v.get("/nothing-is-served-here")).text);
}

function fieldsOf(file: string, name: string): { field: string; required: boolean }[] {
  const text = read(CORE, "packages", "schemas", "generated", file);
  const found = new RegExp(`export interface ${name} \\{\\n([\\s\\S]*?)\\n\\}`).exec(text);
  if (!found) throw new Error(`${file} has no interface ${name}`);
  return [...(found[1] as string).matchAll(/^  ([a-z_0-9]+)(\??): /gm)].map((m) => ({ field: m[1] as string, required: m[2] !== "?" }));
}

/** The scenario's "Left out of a rule's page, by field name" sentence, held here too: `test_govuk_rules_scenario.py` holds them equal. */
const LEFT_OUT = [
  "TypologyRule.id", "TypologyRule.investigation_id", "TypologyRule.owner_id", "TypologyRule.pending_by", "TypologyRule.pending_version",
  "TypologyRule.pending_make_live", "TypologyRule.pending_asked_by",
  "RuleVersion.rule_id", "RuleVersion.name", "RuleVersion.params", "RuleVersion.trigger", "RuleVersion.budget_ms", "RuleVersion.proposed_by",
  "RuleVersion.decided_by", "RuleVersion.decided_at", "RuleVersion.tested_at", "RuleVersion.tested_by", "RuleVersion.tested_days",
  "RuleVersion.would_raise",
  "RuleScheduleView.rule_id",
  "RuleRun.id", "RuleRun.rule_id", "RuleRun.rule_version", "RuleRun.ran_at", "RuleRun.run_as", "RuleRun.alerts",
  "RuleAuditEntry.principal_id", "RuleAuditEntry.result_cardinality",
];
/** How each drawn field is changed. */
const DRAWN: Record<string, (b: Body) => void> = {
  "TypologyRule.name": (r) => void (r["name"] = "Another rule's name"),
  "TypologyRule.params": (r) => void ((r["params"] as { sentence: Body }).sentence["severity"] = "low"),
  "TypologyRule.trigger": (r) => void (r["trigger"] = "pre_commit"),
  "TypologyRule.budget_ms": (r) => void ((r["trigger"] = "pre_commit"), (r["budget_ms"] = 9000)),
  "TypologyRule.just_me": (r) => void (r["just_me"] = true),
  "TypologyRule.status": (r) => void (r["status"] = "draft"),
  "TypologyRule.created_at": (r) => void (r["created_at"] = "2026-01-05T10:00:00Z"),
  "TypologyRule.retired_at": (r) => void ((r["status"] = "retired"), (r["retired_at"] = "2026-11-20T10:00:00Z")),
  "TypologyRule.dataset_id": (r) => void (r["dataset_id"] = "another-extract"),
  "TypologyRule.version": (r) => void (r["version"] = 7),
  "TypologyRule.pending_action": (r) => void ((r["pending_action"] = "retire"), (r["pending_by_name"] = "Chris Checker")),
  "TypologyRule.pending_by_name": (r) => void ((r["pending_action"] = "change"), (r["pending_by_name"] = "Pat Proposer")),
  "RuleVersion.version": (v) => void (v["version"] = 9),
  "RuleVersion.action": (v) => void (v["action"] = "retire"),
  "RuleVersion.proposed_at": (v) => void (v["proposed_at"] = "2026-01-05T10:00:00Z"),
  "RuleVersion.status": (v) => void (v["status"] = "rejected"),
  "RuleVersion.words": (v) => void (v["words"] = "Other words"),
  "RuleVersion.proposed_by_name": (v) => void (v["proposed_by_name"] = "Pat Proposer"),
  "RuleVersion.decided_by_name": (v) => void (v["decided_by_name"] = "Pat Decider"),
  "RuleScheduleView.schedule": (s) => void (s["schedule"] = "every Monday at 07:00 (Europe/London)"),
  "RuleScheduleView.state": (s) => void (s["state"] = "stopped"),
  "RuleScheduleView.words": (s) => void ((s["state"] = "stopped"), (s["words"] = "Stopped: its author retired it.")),
  "RuleScheduleView.next_run": (s) => void (s["next_run"] = "2026-11-25T06:00:00Z"),
  "RuleScheduleView.runs": (s) => void (s["runs"] as unknown[]).reverse(),
  "RuleRun.slot": (r) => void (r["slot"] = "2026-11-01T06:00:00Z"),
  "RuleRun.outcome": (r) => void (r["outcome"] = "missed"),
  "RuleRun.words": (r) => void (r["words"] = "Other words."),
  "RuleAuditPage.entries": (p) => void (p["entries"] as unknown[]).reverse(),
  "RuleAuditPage.total": (p) => void (p["total"] = 500),
  "RuleAuditEntry.recorded_at": (e) => void (e["recorded_at"] = "2026-01-05T10:00:00Z"),
  "RuleAuditEntry.principal_name": (e) => void (e["principal_name"] = "Pat Other"),
  "RuleAuditEntry.action": (e) => void (e["action"] = "rule_retired"),
  "RuleAuditEntry.detail": (e) => void (e["detail"] = { words: "Other words" }),
};

describe("one rule's page and Changes on the GOV.UK tree", () => {
  it("RU14: a sentence rule's sentence in words and its versions by name; a template's parameters in words; nothing printed raw", async () => {
    const v = await visit();
    const res = await v.get(rulePage(SENTENCE));
    expect(res.status).toBe(200);
    expect(mainOf(res.text)).toContain("<h1>Older people paying companies</h1>");
    const text = words(res.text);
    expect(text).toContain("When a Person whose age is above 70, is linked by PAID to an Organisation: a high-severity alert for the case team.");
    expect(text).toContain("Runs after each load commits");
    expect(text).toContain("Active, version 2");
    expect(text).toContain("harbour-extract");
    expect(itemsOf(res.text, "Versions of Older people paying companies")).toEqual([
      "Version 1: deployed by Robin Rulewright 2 November 2026, 09:00 UTC · applied",
      "Version 2: changed by Robin Rulewright 10 November 2026, 14:30 UTC · approved by Chris Checker — Raised the age from 65 to 70",
    ]);
    // Read from the rule the list sent: no sentence route is asked (it reads a drawn pattern, not a rule).
    expect(v.conduit.calls.map((c) => c.url)).toEqual([RULES, ME, "/v1/investigations", `${RULES}/${SENTENCE}/versions`, ...FRAME_PATHS]);
    const template = await v.get(rulePage(STRUCTURING));
    expect(words(template.text)).toContain("3+ movements each under 10,000, summing past it, within 7 day(s)");
    for (const raw of ["threshold", "minimum_count", "window_days", "typology", "{"]) expect(words(template.text), raw).not.toContain(raw);
    // Rule 15: the params printed raw are seen.
    expect(words(template.text).replace("3+ movements", '{"threshold": 10000}')).toContain("threshold");
  });

  it("RU15: a scheduled rule's schedule, next run and runs; a draft's words and \"It has not run yet.\"", async () => {
    const v = await visit();
    const res = await v.get(rulePage(SCHEDULED));
    const text = words(res.text);
    expect(text).toContain("Schedule and runs");
    expect(text).toContain("Runs every day at 06:00 (Europe/London)");
    expect(text).toContain("Next run 24 November 2026, 06:00 UTC.");
    expect(itemsOf(res.text, "Runs of Accounts checked each morning")).toEqual([
      "23 November 2026, 06:00 UTC: failed — Could not finish: the graph store did not answer in time.",
      "22 November 2026, 06:00 UTC: ran — Ran and raised 2 alerts.",
    ]);
    const draft = words((await v.get(rulePage(SCHEDULED_DRAFT))).text);
    expect(draft).toContain("A draft: it runs on this schedule once it is made live.");
    expect(draft).toContain("It has not run yet.");
    expect(draft).not.toContain("Next run");
  });

  it("RU16: a rule that runs as data loads has no runs section, its runs are never asked, and no refusal's words are drawn", async () => {
    const v = await visit();
    const res = await v.get(rulePage(SENTENCE));
    expect(words(res.text)).not.toContain("Schedule and runs");
    expect(words(res.text)).not.toContain("runs as data loads, not on a schedule");
    expect(v.conduit.calls.map((c) => c.url)).not.toContain(`${RULES}/${SENTENCE}/runs`);
  });

  it("RU17: Download as BPMN and as DMN are links whose file is the route's, as an attachment, with the sentence that it is recorded", async () => {
    const v = await visit();
    const res = await v.get(rulePage(SENTENCE));
    const links = linksOf(res.text);
    for (const kind of ["bpmn", "dmn"]) {
      expect(links).toContainEqual({ text: `Download as ${kind.toUpperCase()}`, href: rulePage(SENTENCE, `&export=${kind}`) });
    }
    expect(words(res.text)).toContain("Each download is recorded in the export ledger, with who downloaded it and when.");
    for (const kind of ["bpmn", "dmn"]) {
      const before = v.conduit.calls.length;
      const file = await v.get(rulePage(SENTENCE, `&export=${kind}`));
      expect(file.status, kind).toBe(200);
      expect(file.headers["content-type"]).toMatch(/^application\/xml/);
      expect(file.headers["content-disposition"]).toBe(`attachment; filename="older-people-paying-companies.${kind}"`);
      // The route's own file, byte for byte: the page builds nothing.
      expect(file.text).toBe(golden("rule", "rule-author", `${RULES}/${SENTENCE}/export.${kind}`));
      expect(v.conduit.calls.slice(before).map((c) => c.url)).toEqual([RULES, `${RULES}/${SENTENCE}/export.${kind}`]);
    }
    // A template rule has no files: no link, the reason in words, and a hand-made address is the unknown path's page with no file asked.
    const template = await v.get(rulePage(STRUCTURING));
    expect(linksOf(template.text).map((l) => l.text)).not.toContain("Download as BPMN");
    expect(words(template.text)).toContain("Only a rule written as a sentence, for one dataset, has BPMN and DMN files.");
    const before = v.conduit.calls.length;
    const refused = await v.get(rulePage(STRUCTURING, "&export=bpmn"));
    expect(refused.status).toBe(404);
    expect(sameFor(v.csrf, refused.text)).toBe(await unknownPage(v));
    expect(v.conduit.calls.slice(before).map((c) => c.url)).toEqual([RULES]);
    const other = await v.get(rulePage(SENTENCE, "&export=pdf"));
    expect(other.status).toBe(404);
  });

  it("RU18: an id not in the reader's list is the unknown path's page, and nothing more is asked", async () => {
    const v = await visit();
    for (const id of ["no-such-rule", "rulebook-sentence-2"]) {
      const before = v.conduit.calls.length;
      const res = await v.get(rulePage(id));
      expect(res.status, id).toBe(404);
      expect(sameFor(v.csrf, res.text), id).toBe(await unknownPage(v));
      expect(v.conduit.calls.slice(before).map((c) => c.url), id).toEqual([RULES]);
    }
    const before = v.conduit.calls.length;
    for (const path of [`/rules?case=${CASE}&rule=a%20b`, `/rules?case=${CASE}&rule=../x`]) {
      const res = await v.get(path);
      expect(res.status, path).toBe(404);
      expect(sameFor(v.csrf, res.text), path).toBe(await unknownPage(v));
    }
    expect(v.conduit.calls.length).toBe(before);
  });

  it("RU19: opened from an alert this rule raised, it says so with the way back; from any other alert, hidden or missing, the page is as without it", async () => {
    const v = await visit();
    const res = await v.get(rulePage(STRUCTURING, "&from=alert-rulebook-raised"));
    expect(words(res.text)).toContain("Opened from alert “Payments just under the limit from Jordan Reed”, which this rule raised.");
    const links = linksOf(res.text);
    expect(links).toContainEqual({ text: "← Back to the alert", href: "/alerts?alert=alert-rulebook-raised" });
    expect(links).toContainEqual({ text: "Show its alerts", href: `/alert-queue?case=${CASE}` });
    const plainPage = sameFor(v.csrf, (await v.get(rulePage(STRUCTURING))).text);
    for (const from of ["alert-rulebook-other", "alert-rulebook-hidden", "alert-rulebook-none"]) {
      const other = await v.get(rulePage(STRUCTURING, `&from=${from}`));
      expect(other.status, from).toBe(200);
      expect(sameFor(v.csrf, other.text), from).toBe(plainPage);
    }
    // Rule 15: the inset drawn is seen.
    expect(sameFor(v.csrf, res.text)).not.toBe(plainPage);
  });

  it("RU20: Changes, 340 entries, 100 at a time, with the total said and Show more to the next hundred", async () => {
    const v = await visit();
    const first = await v.get(changesPage());
    expect(first.status).toBe(200);
    expect(words(first.text)).toContain("Showing 1 to 100 of 340 entries.");
    const rows = auditRows(first.text);
    expect(rows).toHaveLength(100);
    expect(rows[0]).toEqual(["22 November 2026, 12:00 UTC", "Robin Rulewright", "Rule ran", "0 finding(s) · after commit"]);
    expect(rows[1]).toEqual(["22 November 2026, 11:59 UTC", "Robin Rulewright", "Rule deployed", "Older people paying companies"]);
    expect(rows[2]).toEqual(["22 November 2026, 11:58 UTC", "Robin Rulewright", "Rows held", "because the rule overran its budget · 2 row(s)"]);
    expect(linksOf(first.text)).toContainEqual({ text: "Show more", href: changesPage(100) });
    const second = await v.get(changesPage(100));
    expect(words(second.text)).toContain("Showing 101 to 200 of 340 entries.");
    const last = await v.get(changesPage(300));
    expect(words(last.text)).toContain("Showing 301 to 340 of 340 entries.");
    expect(auditRows(last.text)).toHaveLength(40);
    expect(linksOf(last.text).map((l) => l.text)).not.toContain("Show more");
    expect(v.conduit.calls.map((c) => c.url)).toEqual([AUDIT, ...CASE_FRAME_PATHS, `${AUDIT}?offset=100`, ...CASE_FRAME_PATHS, `${AUDIT}?offset=300`, ...CASE_FRAME_PATHS]);
  });

  it("RU21: access control, the audit read: an entry withheld from one reader is neither drawn nor counted for them", async () => {
    const official = await visit();
    const secret = await visit("rule-author-secret");
    expect(words((await official.get(changesPage())).text)).toContain("of 340 entries.");
    expect(words((await secret.get(changesPage())).text)).toContain("of 341 entries.");
    const theirs = words((await secret.get(changesPage(100))).text);
    const mine = words((await official.get(changesPage(100))).text);
    expect(theirs).toContain("Sasha Secret");
    expect(theirs).toContain("because a row the rule could not judge");
    expect(mine).not.toContain("Sasha Secret");
    expect(mine).not.toContain("a row the rule could not judge");
  });

  it("RU22: access control: Changes is offered only to a holder of read_rule_audit; asked by hand without the right or the level, the unknown path's page", async () => {
    const author = await visit();
    expect(linksOf((await author.get(rulePage(STRUCTURING))).text)).toContainEqual({ text: "Changes to this case's rules", href: changesPage() });
    for (const reader of ["rule-viewer", "rule-writer"]) {
      const v = await visit(reader);
      const rule = await v.get(rulePage(STRUCTURING));
      expect(rule.status, reader).toBe(200);
      expect(linksOf(rule.text).map((l) => l.text), reader).not.toContain("Changes to this case's rules");
      const before = v.conduit.calls.length;
      const res = await v.get(changesPage());
      for (const leak of ["author access is needed", "right_required", "read_rule_audit"]) expect(res.text, reader).not.toContain(leak);
      if (reader === "rule-viewer") {
        // The case's own level (the golden's "author access is needed"): the unknown path's page (rule 3).
        expect(res.status, reader).toBe(404);
        expect(sameFor(v.csrf, res.text), reader).toBe(await unknownPage(v));
      } else {
        // Batch 4 (0.7.5), REQ-044: the right, refused before the case (the golden's right_required), is named.
        expect(res.status, reader).toBe(403);
        expect(words(res.text), reader).toContain("to read the changes to rules.");
      }
      expect(v.conduit.calls.slice(before).map((c) => c.url), reader).toEqual([AUDIT]);
    }
  });

  it("RU23: access control, the rules read: a rule of a dataset the reader may not read is not in their list, so its page is the unknown path's", async () => {
    const v = await visit();
    const listed = rulesBody().map((r) => r["id"]);
    expect(listed).not.toContain(OUT_OF_REACH);
    const res = await v.get(rulePage(OUT_OF_REACH));
    expect(res.status).toBe(404);
    expect(sameFor(v.csrf, res.text)).toBe(await unknownPage(v));
    expect(res.text).not.toContain("A moorland rule");
    // The route refuses it alike when asked straight (the golden of that ask).
    expect(goldenOf(ROUTE, "refused", "rule-author", "", `${RULES}/${OUT_OF_REACH}/versions`).status).toBe(404);
    expect(v.conduit.calls.map((c) => c.url)).toEqual([RULES]);
  });

  it("RU24: access control, the place not offered: the rule page, a download and Changes say the place is not open to the person, and no file is sent", async () => {
    // Batch 4 (0.7.5), REQ-044: the place, refused before the case, is said; before batch 4 these were the unknown path's page.
    const v = await visit("rule-no-place");
    const said = new Set<string>();
    for (const path of [rulePage(SENTENCE), rulePage(SENTENCE, "&export=bpmn"), changesPage()]) {
      const before = v.conduit.calls.length;
      const res = await v.get(path);
      expect(res.status, path).toBe(403);
      expect(res.headers["content-disposition"], path).toBeUndefined();
      for (const leak of ["place_required", "read_alert_queue", "bpmn:definitions"]) expect(res.text, path).not.toContain(leak);
      expect(words(res.text), path).toContain("Rules and alerts is open to people with the right");
      said.add(words(res.text));
      expect(v.conduit.calls.slice(before).map((c) => c.url), path).toEqual([path.includes("changes") ? AUDIT : RULES]);
    }
  });

  it("RU25: every field of the rule, its versions, runs and audit is drawn or named as left out; a body the route would not send is \"could not be read\"; no id is printed", async () => {
    const found: string[] = [];
    const census = async (type: string, file: string, path: string, page: string, base: () => unknown, at: (b: unknown) => Body): Promise<void> => {
      for (const { field } of fieldsOf(file, type)) {
        const key = `${type}.${field}`;
        if (LEFT_OUT.includes(key) === Boolean(DRAWN[key])) found.push(`${key} is ${DRAWN[key] ? "both drawn and left out" : "neither drawn nor left out"}`);
        const before = base();
        const after = clone(before);
        const target = at(after);
        if (DRAWN[key]) DRAWN[key](target);
        else target[field] = typeof target[field] === "string" ? `${target[field] as string}-changed` : "changed";
        const [a, b] = [await through(path, before, page), await through(path, after, page)];
        if (DRAWN[key] && a.text === b.text) found.push(`${key} is not drawn`);
        if (!DRAWN[key] && b.status === 200 && a.text !== b.text) found.push(`${key} is named as left out, but changing it changes the page`);
      }
    };
    const versions = `${RULES}/${SENTENCE}/versions`;
    const runs = `${RULES}/${SCHEDULED}/runs`;
    await census("TypologyRule", "TypologyRule.ts", RULES, rulePage(SENTENCE), rulesBody, (b) => ruleIn(b as Body[], SENTENCE));
    await census("RuleVersion", "RuleVersion.ts", versions, rulePage(SENTENCE), () => golden("rule", "rule-author", versions), (b) => (b as Body[])[1] as Body);
    await census("RuleScheduleView", "RuleScheduleView.ts", runs, rulePage(SCHEDULED), () => golden("rule", "rule-author", runs), (b) => b as Body);
    await census("RuleRun", "RuleRun.ts", runs, rulePage(SCHEDULED), () => golden("rule", "rule-author", runs), (b) => ((b as Body)["runs"] as Body[])[0] as Body);
    const audit = (): unknown => golden("changes", "rule-author", AUDIT);
    await census("RuleAuditPage", "RuleAuditPage.ts", AUDIT, changesPage(), audit, (b) => b as Body);
    await census("RuleAuditEntry", "RuleAuditEntry.ts", AUDIT, changesPage(), audit, (b) => ((b as Body)["entries"] as Body[])[0] as Body);
    expect(found).toEqual([]);
    // Strictly read: a required field missing is the page's "could not be read" (502), never a part of a page.
    const missing: string[] = [];
    const strictly = async (type: string, file: string, path: string, page: string, base: () => unknown, at: (b: unknown) => Body): Promise<void> => {
      for (const { field, required } of fieldsOf(file, type)) {
        if (!required) continue;
        const body = base();
        delete at(body)[field];
        if ((await through(path, body, page)).status !== 502) missing.push(`${type}.${field}`);
      }
    };
    await strictly("TypologyRule", "TypologyRule.ts", RULES, rulePage(SENTENCE), rulesBody, (b) => ruleIn(b as Body[], SENTENCE));
    await strictly("RuleVersion", "RuleVersion.ts", versions, rulePage(SENTENCE), () => golden("rule", "rule-author", versions), (b) => (b as Body[])[0] as Body);
    await strictly("RuleScheduleView", "RuleScheduleView.ts", runs, rulePage(SCHEDULED), () => golden("rule", "rule-author", runs), (b) => b as Body);
    await strictly("RuleRun", "RuleRun.ts", runs, rulePage(SCHEDULED), () => golden("rule", "rule-author", runs), (b) => ((b as Body)["runs"] as Body[])[0] as Body);
    await strictly("RuleAuditPage", "RuleAuditPage.ts", AUDIT, changesPage(), audit, (b) => b as Body);
    await strictly("RuleAuditEntry", "RuleAuditEntry.ts", AUDIT, changesPage(), audit, (b) => ((b as Body)["entries"] as Body[])[0] as Body);
    expect(missing).toEqual([]);
    // No id is printed: not a rule's, a person's, a run's or the case's.
    const v = await visit();
    const shown = [
      words((await v.get(rulePage(SENTENCE))).text),
      words((await v.get(rulePage(SCHEDULED))).text),
      words((await v.get(changesPage())).text),
    ].join(" ");
    for (const id of [SENTENCE, SCHEDULED, "robin-rules", "checker-rules", "run-1", CASE]) expect(shown, id).not.toContain(id);
    // Rule 15: an id printed is seen.
    expect(`${shown} robin-rules`).toContain("robin-rules");
  }, 600_000);

  it("RU26: the keyboard's order and scripts off are walked by their own specs", () => {
    expect(read(PAGES_DIR, "test", "govuk", "keyboard", "rules.spec.ts")).toContain("RUK4");
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "rules.spec.ts")).toContain("RUO2");
  });

  it("the unknown path's page is the one the refusals are compared with", async () => {
    const v = await visit();
    expect(words((await v.get("/nothing-is-served-here")).text)).toContain(NOT_FOUND.message);
  });

  it("B4P2: batch 4 (0.7.5): a rule's page and the case's changes pass every every-page rule (the kit's checkPage)", async () => {
    const v = await visit();
    for (const path of [rulePage(STRUCTURING), changesPage()]) {
      const res = await v.get(path);
      expect(res.status, path).toBe(200);
      await checkPage({ html: res.text, url: path });
    }
  });
});
