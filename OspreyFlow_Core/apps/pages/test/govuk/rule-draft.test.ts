/**
 * A new rule's frame by form, and its draft saved and reopened, on the GOV.UK rules page (slice RM2b1; ADR-146 decisions 3 and 8; ADR-133
 * decision 1; ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS row `alert-rules`; scenario RU's rows from RU39, written first).
 * `tests/glass_trees/test_govuk_rules_scenario.py` holds the scenario and this file in step.
 *
 * The Conduit is the golden Conduit over the draft routes' goldens (`tests/glass_trees/page_goldens/rule_draft_routes.py`: the datasets
 * offered, the teams, a draft saved, read and saved again, and every refusal, run in process; each read after a write answers what it left).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a save sending other than exactly the frame chosen, or the anti-forgery token in the body         -> RU39
 *  - a reopened draft's dataset offered for change, or a posted dataset sent                          -> RU40
 *  - a team's member count said only after saving                                                     -> RU41
 *  - a schedule with no hour, or a blank left empty, sent                                             -> RU42
 *  - a refusal drawn in the route's words, raw                                                        -> RU43
 *  - a dataset the route does not offer offered (rule 4)                                              -> RU44
 *  - a team the route does not send offered (rule 4)                                                  -> RU45
 *  - another case's draft, or one not there, drawn (rule 4)                                           -> RU46
 *  - a form drawn below an Author or without author_rules, or a refused save said in words raw (rule 4) -> RU47
 *  - a save without the anti-forgery token taken                                                      -> RU48
 *  - the keyboard's order, or a need for a script                                                     -> RU49
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { goldenConduit, goldenOf, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const ROUTE = "rule-draft-routes";
const CASE = "case-drafting";
const RULES = `/v1/investigations/${CASE}/rules`;
const DRAFTS = `${RULES}/drafts`;
const NEW = "rule-drafted-1";
const NEW_PAGE = `/rules?case=${CASE}&new=1`;
const draftPage = (id: string, tail = ""): string => `/rules?case=${CASE}&draft=${id}${tail}`;
/** The frame the page test chooses: the harbour dataset, a named team, every day at seven. */
const FRAME: Record<string, string> = {
  dataset: "ds-harbour", name: "Payments to new payees", subject: "Person", severity: "medium", team: "team:team-wing",
  runs: "schedule", on_hit: "load", scope: "this_case", every: "daily", hour: "7", weekday: "",
};
const FIRST = {
  name: "Payments to new payees",
  dataset_id: "ds-harbour",
  sentence: {
    subject: "Person", conditions: [], severity: "medium", team: "team", team_id: "team-wing", runs: "schedule", on_hit: "load",
    scope: "this_case", schedule: { every: "daily", hour: 7 },
  },
};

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
  post(path: string, form: Record<string, string>, csrf?: boolean): ReturnType<ReturnType<typeof request>["post"]>;
}

const goldens: GoldenConduit[] = [];
afterEach(async () => {
  const misses = goldens.flatMap((g) => g.misses.map((seen) => `${seen.method} ${seen.url} ${seen.body}`));
  while (goldens.length > 0) await goldens.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

async function visit(reader = "draft-author"): Promise<Visit> {
  const conduit = await goldenConduit(ROUTE, Object.fromEntries(goldenReaders([ROUTE]).map((r) => [r, bearer()])));
  goldens.push(conduit);
  const app = appFor(conduit, conduit.tokens[reader] as string);
  const signed = await signIn(app);
  return {
    conduit,
    csrf: signed.csrf,
    get: (path) => request(app).get(path).set("Cookie", signed.cookie),
    post: (path, form, csrf = true) => request(app).post(path).set("Cookie", signed.cookie).type("form").send(csrf ? { _csrf: signed.csrf, ...form } : form),
  };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const sameFor = (csrf: string, html: string): string => html.split(csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
/** The values each radio group of the form offers, by its name. */
const choicesOf = (html: string, name: string): string[] =>
  [...mainOf(html).matchAll(new RegExp(`<input class="govuk-radios__input" id="[^"]*" name="${name}" type="radio" value="([^"]*)"`, "g"))].map((m) => unescaped(m[1] as string));
const checkedOf = (html: string, name: string): string | undefined =>
  (new RegExp(`name="${name}" type="radio" value="([^"]*)" checked`).exec(mainOf(html))?.[1] as string | undefined) ?? undefined;
/** What the pages wrote: not a GET, nor the compile read (a POST that reads no store, as `goldenConduit.ts`'s `PURE_POSTS` holds). */
const writesOf = (v: Visit): { method: string; url: string; json: unknown }[] =>
  v.conduit.calls.filter((c) => c.method !== "GET" && !c.url.endsWith("/rules/sentence/compile")).map((c) => ({ method: c.method, url: c.url, json: c.json }));

describe("a rule's frame and its draft on the GOV.UK rules page", () => {
  it("RU39: the dataset chosen first, the frame filled and saved: one save of exactly the frame chosen, then a 303 to the draft", async () => {
    const v = await visit();
    const first = await v.get(NEW_PAGE);
    expect(first.status).toBe(200);
    expect(words(first.text)).toContain("Which dataset does this rule watch?");
    expect(choicesOf(first.text, "dataset")).toEqual(["ds-harbour", "ds-harbour-two"]);
    const form = await v.get(`${NEW_PAGE}&dataset=ds-harbour`);
    expect(words(form.text)).toContain("Watches Harbour payments (synthetic), a dataset this case reads. A rule's dataset never changes.");
    expect(choicesOf(form.text, "subject")).toEqual(["Person", "Organisation", "Account"]);
    expect(writesOf(v)).toEqual([]);
    const saved = await v.post(NEW_PAGE, FRAME);
    expect(saved.status).toBe(303);
    expect(saved.headers["location"]).toBe(draftPage(NEW, "&done=saved"));
    expect(writesOf(v)).toEqual([{ method: "POST", url: DRAFTS, json: FIRST }]);
    // Rule 15: the anti-forgery token is the service's, never sent on.
    expect(JSON.stringify(writesOf(v))).not.toContain(v.csrf);
    const opened = await v.get(saved.headers["location"] as string);
    expect(words(opened.text)).toContain("is saved as a draft. A draft never runs."); // batch 4, REQ-027: the rule named, and where it is
  });

  it("RU40: a draft reopened is drawn as saved, its dataset fixed and never a choice; saved again, its severity changed, with the rule's own dataset", async () => {
    const v = await visit();
    await v.post(NEW_PAGE, FRAME);
    const opened = await v.get(draftPage(NEW));
    expect(opened.status).toBe(200);
    // Catch-up, 29 November 2026: a word in the address that names no message of the page's (an object's own key) draws nothing.
    for (const key of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      const junk = mainOf((await v.get(`${draftPage(NEW)}&problem=${key}&done=${key}`)).text);
      for (const bad of ["native code", "[object Object]", "function"]) expect(junk, `${key}: ${bad}`).not.toContain(bad);
    }
    expect(checkedOf(opened.text, "severity")).toBe("medium");
    expect(checkedOf(opened.text, "team")).toBe("team:team-wing");
    expect(choicesOf(opened.text, "dataset")).toEqual([]);
    expect(words(opened.text)).toContain("Watches Harbour payments (synthetic), a dataset this case reads. A rule's dataset never changes.");
    // A dataset posted by hand is not sent: the rule's own is.
    const again = await v.post(draftPage(NEW), { ...FRAME, dataset: "ds-harbour-two", severity: "high" });
    expect(again.headers["location"]).toBe(draftPage(NEW, "&done=saved"));
    expect(writesOf(v).at(-1)).toEqual({ method: "PUT", url: `${RULES}/${NEW}/draft`, json: { ...FIRST, sentence: { ...FIRST.sentence, severity: "high" } } });
    expect(checkedOf((await v.get(draftPage(NEW))).text, "severity")).toBe("high");
  });

  it("RU41: a named team says who will see its alerts, by its member count, before anything is saved", async () => {
    const v = await visit();
    const form = await v.get(`${NEW_PAGE}&dataset=ds-harbour`);
    const text = words(form.text);
    expect(text).toContain("Its alerts will appear in Alerts, seen by the 2 members of Wing team and the home case's Authors.");
    expect(text).toContain("Its alerts will appear in Alerts, seen by the 0 members of Desk team and the home case's Authors.");
    expect(choicesOf(form.text, "team")).toEqual(["case", "team:team-wing", "team:team-desk"]);
    expect(writesOf(v)).toEqual([]);
  });

  it("RU42: a schedule with no hour, a weekly one with no day, a hold after commit, or no name, is said in an error summary, and nothing is sent", async () => {
    const v = await visit();
    for (const [change, said] of [
      [{ hour: "" }, "Choose the hour it runs at"],
      [{ every: "weekly", weekday: "" }, "Choose the day of the week it runs on"],
      [{ runs: "post_commit", on_hit: "hold" }, "Only a rule that judges each load before it commits can hold its rows"],
      [{ name: "  " }, "Enter the rule's name"],
    ] as [Record<string, string>, string][]) {
      const res = await v.post(NEW_PAGE, { ...FRAME, ...change });
      expect(res.status, said).toBe(400);
      expect(mainOf(res.text), said).toContain('class="govuk-error-summary"');
      expect(words(res.text), said).toContain(said);
    }
    expect(writesOf(v)).toEqual([]);
  });

  it("RU43: each refusal of a save is the page's own sentence, matched on the route's answer", async () => {
    const v = await visit();
    for (const [change, problem, said] of [
      [{ team: "team:team-gone", runs: "post_commit", every: "", hour: "" }, "unknownTeam", "There is no such team any more: choose one of the teams listed."],
      [{ scope: "deployment", team: "case", runs: "post_commit", every: "", hour: "" }, "deployment", "A rule watches one dataset. A rule for the whole deployment cannot be saved here."],
    ] as [Record<string, string>, string, string][]) {
      const res = await v.post(NEW_PAGE, { ...FRAME, ...change });
      expect(res.headers["location"], problem).toBe(`${NEW_PAGE}&dataset=ds-harbour&problem=${problem}`);
      const page = await v.get(res.headers["location"] as string);
      expect(words(page.text), problem).toContain(said);
      for (const raw of ["unknown_team", "sentence_refused", "There is no such team: choose", "is converted per dataset"]) expect(page.text, raw).not.toContain(raw);
    }
    // The routes' own answers for the bodies the page never sends (their goldens): no dataset, a drawn one, a dataset changed.
    expect(goldenOf(ROUTE, "refused-required", "draft-author", "", DRAFTS).status).toBe(422);
    expect(goldenOf(ROUTE, "refused-drawn", "draft-author", "", DRAFTS).status).toBe(404);
    expect(goldenOf(ROUTE, "refused-fixed", "draft-author", "", `${RULES}/rule-seeded/draft`).status).toBe(409);
    // No dataset chosen: the unknown path's page, and nothing is sent.
    const bare = await v.post(NEW_PAGE, { ...FRAME, dataset: "" });
    expect(bare.status).toBe(404);
    // Catch-up, 29 November 2026: a dataset the route's offer did not hold (a drawn one, typed by hand) is the unknown path's page, and
    // the page sends nothing: never an id the person was not shown.
    const before = writesOf(v).length;
    const typed = await v.post(NEW_PAGE, { ...FRAME, dataset: "ds-drawn" });
    expect(typed.status).toBe(404);
    expect(sameFor(v.csrf, typed.text)).toBe(sameFor(v.csrf, (await v.get("/nothing-is-served-here")).text));
    expect(writesOf(v).slice(before)).toEqual([]);
  });

  it("RU44: access control, the datasets read: only the case's own sources and composites the route offers, never a drawn one or another case's", async () => {
    const v = await visit();
    const offered = choicesOf((await v.get(NEW_PAGE)).text, "dataset");
    expect(offered).toEqual(["ds-harbour", "ds-harbour-two"]);
    expect(offered).not.toContain("ds-drawn");
    expect(offered).not.toContain("ds-moorland");
    // A dataset the route does not offer, asked for by hand: the unknown path's page, no form.
    const res = await v.get(`${NEW_PAGE}&dataset=ds-moorland`);
    expect(res.status).toBe(404);
  });

  it("RU45: access control, the teams read: the teams offered are the route's alone; a reader it sends none is offered the case's team alone", async () => {
    const v = await visit();
    v.conduit.fault = { path: `/v1/investigations/${CASE}/alert-teams`, status: 200, body: [] };
    const form = await v.get(`${NEW_PAGE}&dataset=ds-harbour`);
    expect(choicesOf(form.text, "team")).toEqual(["case"]);
    expect(words(form.text)).not.toContain("Wing team");
  });

  it("RU46: access control, the draft read: another case's draft, or one that is not there, is the unknown path's page, and nothing more is asked", async () => {
    const v = await visit("draft-reader");
    const unknown = sameFor(v.csrf, (await v.get("/nothing-is-served-here")).text);
    for (const id of ["rule-elsewhere", "rule-none"]) {
      const before = v.conduit.calls.length;
      const res = await v.get(draftPage(id));
      expect(res.status, id).toBe(404);
      expect(sameFor(v.csrf, res.text), id).toBe(unknown);
      expect(res.text, id).not.toContain("Another case's rule");
      expect(v.conduit.calls.slice(before).map((c) => c.url), id).toEqual([RULES]);
    }
    // The route answers both alike when asked straight (their goldens).
    const straight = (id: string): unknown => {
      const g = goldenOf(ROUTE, "reading", "draft-reader", "", `${RULES}/${id}/draft`);
      return [g.status, g.body];
    };
    expect(straight("rule-elsewhere")).toEqual(straight("rule-none"));
  });

  it("RU47: access control, the writes: below an Author, or without author_rules, no form; posted by hand, the page's sentence, and nothing saved", async () => {
    for (const reader of ["draft-viewer", "draft-no-right"]) {
      const v = await visit(reader);
      const res = await v.get(NEW_PAGE);
      for (const leak of ["author access is needed", "right_required", "author_rules"]) expect(res.text, reader).not.toContain(leak);
      expect(res.text, reader).not.toContain('name="subject"');
      if (reader === "draft-viewer") {
        // The case's own level: the page of a path nothing serves (rule 3).
        expect(res.status, reader).toBe(404);
        expect(sameFor(v.csrf, res.text), reader).toBe(sameFor(v.csrf, (await v.get("/nothing-is-served-here")).text));
      } else {
        // Batch 4, REQ-044: the right, refused before the case, is named (the F1 look's finding 3).
        expect(res.status, reader).toBe(403);
        expect(words(res.text), reader).toContain("You need the right “Author rules” to write a rule.");
      }
      const posted = await v.post(NEW_PAGE, FRAME);
      expect(posted.status, reader).toBe(403);
      expect(words(posted.text), reader).toContain("Only an Author of this case who may write rules can save a rule.");
      for (const leak of ["author access is needed", "right_required"]) expect(posted.text, reader).not.toContain(leak);
    }
  });

  it("RU48: a save without the anti-forgery token is refused, and nothing is sent", async () => {
    const v = await visit();
    const res = await v.post(NEW_PAGE, FRAME, false);
    expect(res.status).toBe(403);
    expect(writesOf(v)).toEqual([]);
  });

  it("RU49: the keyboard's order and scripts off are walked by their own specs", () => {
    expect(read(PAGES_DIR, "test", "govuk", "keyboard", "rules.spec.ts")).toContain("RUK7");
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "rules.spec.ts")).toContain("RUO4");
  });
});
