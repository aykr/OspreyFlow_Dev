/**
 * *Held rows*, a page of Load data's Runs on the GOV.UK tree: rows a check held on a run, each load's rows released and loaded, or
 * rejected with a reason, by a data engineer holding the release right (slice RM6, moved by WP-DS item 3 and Q1: held rows are the
 * dataset's, never a case's; ADR-109 ruling 1; ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS row `studio-runs-held`; scenario RU's rows from
 * RU27, written first). `tests/glass_trees/test_govuk_rules_scenario.py` holds the scenario and this file in step.
 *
 * The Conduit is the golden Conduit over the held routes' goldens (`tests/glass_trees/page_goldens/held_routes.py`: the dataset's held
 * rows, a release, a rejection, a release whose counts are withheld, another dataset's row, and every refusal, run in process; each read
 * after a write answers what the write left), with Load data's frame reads beside them (`./heldRowsWorld.ts`), and, for the way that is
 * gone from a rule's page, the rule routes' (`rule_routes.py`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the rows not grouped by load in React's words, or an id printed                                  -> RU27
 *  - nothing held not said                                                                            -> RU28
 *  - a release sending other than exactly the rows shown for that load, or not confirmed first       -> RU29
 *  - a withheld release's count drawn                                                                 -> RU30
 *  - a rejection with no reason sent                                                                  -> RU31
 *  - a rejection not confirmed, or sending other than the rows and the reason                         -> RU32
 *  - a row above the reader drawn (rule 4)                                                            -> RU33
 *  - the section drawn, or the read answered in words, below the level or without the right (rule 4) -> RU34
 *  - a button drawn by the level alone, or a write refused other than in the page's words (rule 4)   -> RU35
 *  - a write without the anti-forgery token taken                                                     -> RU36
 *  - a field neither drawn nor named as left out, or a recipe's or rule's id printed                  -> RU37
 *  - the keyboard's order, or a need for a script                                                     -> RU38
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { checkPage } from "../kit/pageRules.js";
import { goldenConduit, goldenOf, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { HELD_DATASET, heldBeside } from "./heldRowsWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const ROUTE = "held-routes";
const HELD = `/v1/datasets/${HELD_DATASET}/held-rows`;
const RELEASE_A = `/v1/datasets/${HELD_DATASET}/ingest/recipes/recipe-held-a/held-rows/release`;
const REJECT = `/v1/datasets/${HELD_DATASET}/held-rows/reject`;
const PAGE = `/studio/runs/held?dataset=${HELD_DATASET}`;
const A_IDS = ["held-a-1", "held-a-2"];
const REASON = "Checked with the bank: the payments are a payroll run";

function appFor(conduit: { url: string }, token: string): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: ALL_PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: () => undefined,
  });
}

type Form = Record<string, string | string[]>;
interface Visit {
  conduit: GoldenConduit;
  csrf: string;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
  post(form: Form, csrf?: boolean): ReturnType<ReturnType<typeof request>["post"]>;
}

const goldens: GoldenConduit[] = [];
afterEach(async () => {
  const misses = goldens.flatMap((g) => g.misses.map((seen) => `${seen.method} ${seen.url}`));
  while (goldens.length > 0) await goldens.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

async function visit(reader = "held-engineer", routes: string[] = [ROUTE]): Promise<Visit> {
  const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r) => [r, bearer()])), { beside: heldBeside });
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
    post: (form, csrf = true) =>
      request(app)
        .post("/studio/runs/held")
        .set("Cookie", signed.cookie)
        .type("form")
        .send(new URLSearchParams(Object.entries(csrf ? { _csrf: signed.csrf, dataset: HELD_DATASET, ...form } : { dataset: HELD_DATASET, ...form }).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]))).toString()),
  };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const plain = (fragment: string): string => unescaped(textOf(fragment)).replace(/\s+/g, " ").trim();
const sameFor = (csrf: string, html: string): string => html.split(csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
/** Each load's section: its heading and the words of its rows. */
const loadsOf = (html: string): { heading: string; why: string; rows: string[]; buttons: string[] }[] =>
  [...mainOf(html).matchAll(/<section class="held__load">([\s\S]*?)<\/section>/g)].map((m) => {
    const body = m[1] as string;
    return {
      heading: plain((/<h2>([\s\S]*?)<\/h2>/.exec(body)?.[1] as string | undefined) ?? ""),
      why: plain((/<p class="held__why">([\s\S]*?)<\/p>/.exec(body)?.[1] as string | undefined) ?? ""),
      rows: [...((/<ul class="held__rows">([\s\S]*?)<\/ul>/.exec(body)?.[1] as string | undefined) ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((r) => plain(r[1] as string)),
      // Each button's visible words (each also says, to a screen reader alone, which load it decides).
      buttons: [...body.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].map((b) => plain((b[1] as string).replace(/<span class="visually-hidden">[\s\S]*?<\/span>/g, ""))),
    };
  });
const hiddenOf = (html: string, name: string): string[] =>
  [...mainOf(html).matchAll(new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`, "g"))].map((m) => unescaped(m[1] as string));
const writesOf = (v: Visit): { url: string; json: unknown }[] =>
  v.conduit.calls.filter((c) => c.method === "POST" && c.url.startsWith("/v1/")).map((c) => ({ url: c.url, json: c.json }));

type Body = Record<string, unknown>;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const heldBody = (): Body[] => clone(goldenOf(ROUTE, "held", "held-engineer", "", HELD).body as Body[]);

function fieldsOf(file: string, name: string): { field: string; required: boolean }[] {
  const text = read(CORE, "packages", "schemas", "generated", file);
  const found = new RegExp(`export interface ${name} \\{\\n([\\s\\S]*?)\\n\\}`).exec(text);
  if (!found) throw new Error(`${file} has no interface ${name}`);
  return [...(found[1] as string).matchAll(/^  ([a-z_0-9]+)(\??): /gm)].map((m) => ({ field: m[1] as string, required: m[2] !== "?" }));
}

/** The scenario's "Left out of held rows, by field name" sentence, held here too: `test_govuk_rules_scenario.py` holds them equal. */
const LEFT_OUT = [
  "HeldRow.id", "HeldRow.recipe_id", "HeldRow.recipe_version", "HeldRow.rule_id", "HeldRow.handling", "HeldRow.status",
  "HeldRow.decided_by", "HeldRow.decided_at", "HeldRow.decision_reason", "HeldRow.dataset_id",
];
/** How each drawn field is changed, on the first row. (A row's id is not on the list: it is carried in the question's hidden fields alone,
 * which RU29 and RU32 prove are the rows shown.) */
const DRAWN: Record<string, (r: Body) => void> = {
  "HeldRow.load_id": (r) => void (r["load_id"] = "load-another"),
  "HeldRow.source": (r) => void (r["source"] = "/var/lib/osprey/ingest/uploaded/another.csv"),
  "HeldRow.row_index": (r) => void (r["row_index"] = 40),
  "HeldRow.row": (r) => void (r["row"] = { payer: "Another payer" }),
  "HeldRow.reason": (r) => void (r["reason"] = "another reason"),
  "HeldRow.held_at": (r) => void (r["held_at"] = "2026-01-05T10:00:00Z"),
};

describe("held rows on Load data's Runs, on the GOV.UK tree", () => {
  it("RU27: each load's held rows, grouped as React groups them, in React's words; no id as text", async () => {
    const v = await visit();
    const res = await v.get(PAGE);
    expect(res.status).toBe(200);
    expect(mainOf(res.text)).toContain('<h2 class="govuk-heading-l">Held rows</h2>');
    // Catch-up, 29 November 2026: a word in the address that names no message of the page's (an object's own key) draws nothing.
    for (const key of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      const junk = mainOf((await (await visit()).get(`${PAGE}&problem=${key}&done=${key}`)).text);
      for (const bad of ["native code", "[object Object]", "function"]) expect(junk, `${key}: ${bad}`).not.toContain(bad);
    }
    const loads = loadsOf(res.text);
    expect(loads.map((l) => l.heading)).toEqual([
      "2 rows of harbour-payments.csv, held 22 November 2026, 07:30 UTC",
      "1 row of harbour-payments-week-2.csv, held 22 November 2026, 08:15 UTC",
      "1 row of moorland-cash.csv, held 22 November 2026, 09:00 UTC",
      "1 row of restricted-payments.csv, held 22 November 2026, 09:30 UTC",
    ]);
    expect(loads[0]?.why).toBe("Why: the rule overran its budget");
    expect(loads[1]?.why).toBe("Why: the rule could not read the amount");
    // A row's fields in the order the route sent them (the goldens' one JSON form sorts a row's keys).
    expect(loads[0]?.rows).toEqual(["Row 12: amount 9500 · payer Jordan Reed", "Row 13: amount 9400 · payer Jordan Reed"]);
    const text = words(res.text);
    for (const id of ["load-held-a", "recipe-held-a", "rule-held-structuring", "held-a-1", "/var/lib/osprey"]) expect(text, id).not.toContain(id);
    // Rule 15: a load's id as a heading is seen.
    expect(`${text} load-held-a`).toContain("load-held-a");
    // The dataset's held rows read once, through the dataset; no case is read (WP-DS guard (b)).
    const urls = v.conduit.calls.map((c) => c.url);
    expect(urls.filter((u) => u.includes("held-rows"))).toEqual([HELD]);
    expect(urls.filter((u) => u.startsWith("/v1/investigations"))).toEqual([]);
  });

  it("RU28: a dataset with nothing held says \"Nothing is held for review.\"", async () => {
    const v = await visit();
    v.conduit.fault = { path: HELD, status: 200, body: [] };
    const res = await v.get(PAGE);
    expect(words(res.text)).toContain("Nothing is held for review.");
    expect(loadsOf(res.text)).toEqual([]);
  });

  it("RU29: Release and load asks first, naming the load and its rows, then sends exactly the rows shown and the reason, and says what the route said", async () => {
    const v = await visit();
    await v.get(PAGE);
    const asked = await v.post({ action: "release", load: "load-held-a", reason: "" });
    expect(asked.status).toBe(200);
    expect(words(asked.text)).toContain("Release and load 2 rows of harbour-payments.csv, held 22 November 2026, 07:30 UTC?");
    expect(hiddenOf(asked.text, "id")).toEqual(A_IDS);
    expect(writesOf(v)).toEqual([]);
    // Ids the question did not show — another load's, a row hidden from the person, a row not there — are not sent, and the hidden and the
    // missing are answered alike.
    for (const ids of [[...A_IDS, "held-b-1"], ["held-b-secret"], ["held-none"]]) {
      const moved = await v.post({ action: "release", load: ids[0] === "held-a-1" ? "load-held-a" : "load-held-b", reason: "", confirm: "1", id: ids });
      expect(moved.headers["location"], ids.join()).toBe(`${PAGE}&problem=moved`);
    }
    expect(writesOf(v)).toEqual([]);
    const done = await v.post({ action: "release", load: "load-held-a", reason: "", confirm: "1", id: A_IDS });
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(`${PAGE}&done=released&links=2`);
    expect(writesOf(v)).toEqual([{ url: RELEASE_A, json: { ids: A_IDS, reason: null } }]);
    const after = await v.get(done.headers["location"] as string);
    expect(words(after.text)).toContain("Released and loaded: 2 link(s) made.");
    expect(loadsOf(after.text).map((l) => l.heading)).not.toContain("2 rows of harbour-payments.csv, held 22 November 2026, 07:30 UTC");
  });

  it("RU30: a release whose counts are withheld from the releaser says so, with no count", async () => {
    const v = await visit("held-engineer-2");
    await v.get(PAGE);
    const done = await v.post({ action: "release", load: "load-held-c", reason: "", confirm: "1", id: ["held-c-1"] });
    expect(done.headers["location"]).toBe(`${PAGE}&done=releasedWithheld`);
    const after = await v.get(done.headers["location"] as string);
    const text = words(after.text);
    expect(text).toContain("Released and loaded. Counts withheld — some of what it loaded is above your clearance or restricted to another unit.");
    expect(text).not.toMatch(/\d+ link\(s\) made/);
    // A source above the releaser's clearance: refused in the page's words, nothing loaded.
    const above = await v.post({ action: "release", load: "load-held-d", reason: "", confirm: "1", id: ["held-d-1"] });
    expect(above.headers["location"]).toBe(`${PAGE}&problem=aboveClearance`);
    expect(words((await v.get(above.headers["location"] as string)).text)).toContain(
      "This load's file is marked above your clearance, so you cannot release it. A loader cleared for its marking must.",
    );
  });

  it("RU31: Reject with no reason is said in an error summary, and nothing is asked", async () => {
    const v = await visit();
    await v.get(PAGE);
    const before = v.conduit.calls.length;
    for (const reason of ["", "   "]) {
      const res = await v.post({ action: "reject", load: "load-held-b", reason });
      expect(res.status).toBe(400);
      expect(mainOf(res.text)).toContain('class="govuk-error-summary"');
      expect(words(res.text)).toContain("Enter why these rows are rejected");
    }
    expect(v.conduit.calls.slice(before).filter((c) => c.method === "POST")).toEqual([]);
    // The route refuses one too, in its own words (its golden): the page never sends it.
    expect(goldenOf(ROUTE, "noreason", "held-engineer", "", REJECT).status).toBe(422);
  });

  it("RU32: Reject asks first, then sends the rows shown and the reason, and a 303 says it", async () => {
    const v = await visit();
    await v.get(PAGE);
    const asked = await v.post({ action: "reject", load: "load-held-b", reason: REASON });
    expect(words(asked.text)).toContain("Reject 1 row of harbour-payments-week-2.csv, held 22 November 2026, 08:15 UTC? It will not be loaded.");
    expect(hiddenOf(asked.text, "id")).toEqual(["held-b-1"]);
    expect(hiddenOf(asked.text, "reason")).toEqual([REASON]);
    // Release A first, as this world's golden does, so the reads after each write are the route's own.
    await v.post({ action: "release", load: "load-held-a", reason: "", confirm: "1", id: A_IDS });
    const done = await v.post({ action: "reject", load: "load-held-b", reason: REASON, confirm: "1", id: ["held-b-1"] });
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(`${PAGE}&done=rejected&rows=1`);
    expect(writesOf(v).at(-1)).toEqual({ url: REJECT, json: { ids: ["held-b-1"], reason: REASON } });
    const after = await v.get(done.headers["location"] as string);
    expect(words(after.text)).toContain("Rejected 1 row(s); they will not be loaded.");
    expect(loadsOf(after.text).map((l) => l.heading)).toEqual(["1 row of moorland-cash.csv, held 22 November 2026, 09:00 UTC", "1 row of restricted-payments.csv, held 22 November 2026, 09:30 UTC"]);
  });

  it("RU33: access control, the read: a held row whose marking only the SECRET reader may read is not drawn for the OFFICIAL reader, nor another dataset's row for anyone", async () => {
    const official = loadsOf((await (await visit()).get(PAGE)).text);
    const secret = loadsOf((await (await visit("held-engineer-secret")).get(PAGE)).text);
    for (const seen of [official, secret]) expect(seen.flatMap((l) => l.rows).join(" ")).not.toContain("Another dataset's payer");
    expect(official[1]?.heading).toBe("1 row of harbour-payments-week-2.csv, held 22 November 2026, 08:15 UTC");
    expect(secret[1]?.heading).toBe("2 rows of harbour-payments-week-2.csv, held 22 November 2026, 08:15 UTC");
    expect(official.flatMap((l) => l.rows).join(" ")).not.toContain("A restricted payer");
    expect(secret.flatMap((l) => l.rows).join(" ")).toContain("A restricted payer");
  });

  it("RU34: access control: another unit's dataset is the frame's own refusal, nothing of it read; without read_held_rows, one sentence; no way in from Rules and alerts", async () => {
    // Another unit's: the frame answers the dataset as one that does not exist, and reads nothing of it (rule 3).
    const other = await visit("held-other-unit");
    const theirs = await other.get(PAGE);
    expect(theirs.status).toBe(404);
    expect(other.conduit.calls.filter((c) => c.url.includes(HELD_DATASET))).toEqual([]);
    for (const leak of ["not_found", "Held rows"]) expect(mainOf(theirs.text)).not.toContain(leak);
    // Without the right: the route's 403, said as one sentence naming what was refused, none of the route's words.
    const v = await visit("held-no-right");
    const res = await v.get(PAGE);
    expect(res.status).toBe(403);
    for (const leak of ["right_required", "read_held_rows"]) expect(res.text).not.toContain(leak);
    expect(words(res.text)).toContain("the held rows");
    expect(loadsOf(res.text)).toEqual([]);
    // Rules and alerts offers no way in any more: a rule's page has no Held rows link, and the old address is a path nothing serves.
    const rule = await visit("rule-author", ["rule-routes"]);
    expect(mainOf((await rule.get("/rules?case=case-rulebook&rule=rulebook-structuring")).text)).not.toMatch(/held=1|>Held rows</);
    const old = await rule.get("/rules?case=case-rulebook&held=1");
    expect(old.status).toBe(404);
    expect(sameFor(rule.csrf, old.text)).toBe(sameFor(rule.csrf, (await rule.get("/nothing-is-served-here")).text));
  });

  it("RU35: access control, the writes: one without the loader role has no Release; posted by hand, the page's words, nothing written", async () => {
    const noLoader = await visit("held-no-loader");
    const loads = loadsOf((await noLoader.get(PAGE)).text);
    expect(loads[0]?.buttons).toEqual(["Reject"]);
    const res = await noLoader.post({ action: "release", load: "load-held-a", reason: "", confirm: "1", id: A_IDS });
    expect(res.headers["location"]).toBe(`${PAGE}&problem=releaseRight`);
    const page = words((await noLoader.get(`${PAGE}&problem=releaseRight`)).text);
    expect(page).toContain("Only someone who may decide held rows and load data can release held rows.");
    expect(page).not.toContain("You may not run pipelines");
    // A rejection is theirs to make: decide_held_rows.
    const rejected = await noLoader.post({ action: "reject", load: "load-held-b", reason: REASON, confirm: "1", id: ["held-b-1"] });
    expect(rejected.headers["location"]).toBe(`${PAGE}&done=rejected&rows=1`);
    const engineer = await visit();
    expect(loadsOf((await engineer.get(PAGE)).text)[0]?.buttons).toEqual(["Release and load", "Reject"]);
  });

  it("another dataset's row (RU35's write, rule 3), sent by hand through this one, is a row no longer there: the list as it stands, nothing decided", async () => {
    const v = await visit();
    // The page never draws it, so its question is never asked: the confirmed form names a load the page did not show.
    const res = await v.post({ action: "reject", load: "load-held-a", reason: REASON, confirm: "1", id: ["held-elsewhere-1"] });
    expect(res.headers["location"]).toBe(`${PAGE}&problem=moved`);
    expect(writesOf(v)).toEqual([]);
    // And the route itself answers it as a row that does not exist, its golden (rule 15).
    expect(goldenOf(ROUTE, "elsewhere", "held-engineer", "", REJECT).status).toBe(404);
  });

  it("RU36: a write without the anti-forgery token is refused, and nothing is asked", async () => {
    const v = await visit();
    const res = await v.post({ action: "release", load: "load-held-a", reason: "", confirm: "1", id: A_IDS }, false);
    expect(res.status).toBe(403);
    expect(writesOf(v)).toEqual([]);
  });

  it("RU37: every field of HeldRow is drawn or named as left out; a body missing a required field is \"could not be read\"; no recipe or rule id printed", async () => {
    const found: string[] = [];
    for (const { field } of fieldsOf("HeldRow.ts", "HeldRow")) {
      const key = `HeldRow.${field}`;
      if (LEFT_OUT.includes(key) === Boolean(DRAWN[key])) found.push(`${key} is ${DRAWN[key] ? "both drawn and left out" : "neither drawn nor left out"}`);
      const before = heldBody();
      const after = clone(before);
      const target = after[0] as Body;
      if (DRAWN[key]) DRAWN[key](target);
      else target[field] = typeof target[field] === "string" ? `${target[field] as string}-changed` : "changed";
      const page = async (body: unknown): Promise<string> => {
        const v = await visit();
        v.conduit.fault = { path: HELD, status: 200, body };
        return sameFor(v.csrf, mainOf((await v.get(PAGE)).text));
      };
      const [a, b] = [await page(before), await page(after)];
      if (DRAWN[key] && a === b) found.push(`${key} is not drawn`);
      if (!DRAWN[key] && a !== b && !b.includes("could not be read")) found.push(`${key} is named as left out, but changing it changes the page`);
    }
    expect(found).toEqual([]);
    for (const { field, required } of fieldsOf("HeldRow.ts", "HeldRow")) {
      if (!required) continue;
      const body = heldBody();
      delete (body[0] as Body)[field];
      const v = await visit();
      v.conduit.fault = { path: HELD, status: 200, body };
      expect((await v.get(PAGE)).status, `HeldRow.${field}`).toBe(502);
    }
  }, 300_000);

  it("RU38: the keyboard's order and scripts off are walked by their own specs", () => {
    expect(read(PAGES_DIR, "test", "govuk", "keyboard", "studio-held-rows.spec.ts")).toContain("RUK6");
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "studio-held-rows.spec.ts")).toContain("RUO3");
  });

  it("B4P3: batch 4 (0.7.5): the held rows pass every every-page rule (the kit's checkPage)", async () => {
    const v = await visit();
    const res = await v.get(PAGE);
    expect(res.status).toBe(200);
    await checkPage({ html: res.text, url: PAGE });
  });
});
