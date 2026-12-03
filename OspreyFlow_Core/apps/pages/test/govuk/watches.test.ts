/**
 * Watches as a GOV.UK page: the reader's watched patterns, a saved pattern watched, and each watch's own schedule (slice RM3a; ADR-146
 * decision 4; ADR-036; ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS row `alert-watches`; scenario WH of `spec/08_ACCEPTANCE_SCENARIOS.md`,
 * written first). `tests/glass_trees/test_govuk_watches_scenario.py` holds the scenario and this file in step.
 *
 * The Conduit is the golden Conduit over the watches routes' goldens (`tests/glass_trees/page_goldens/watches_routes.py`: the monitors and
 * patterns reads, a watch made, a schedule set, and every refusal, run in process; each read after a write answers what it left).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a watch named by its pattern's id, or its schedule not in React's words                          -> WH1
 *  - a watch made with more than the pattern's id                                                     -> WH2
 *  - a schedule sent other than exactly its blanks                                                    -> WH3
 *  - another's watch's schedule set, or its refusal drawn raw                                         -> WH4
 *  - another reader's watch drawn (rule 4)                                                            -> WH5
 *  - another's pattern offered, or watched by hand (rule 4)                                           -> WH6
 *  - a refusal said in words, or other than the unknown path's page byte for byte (rule 4)           -> WH7
 *  - a drawn case's refusal drawn raw                                                                 -> WH8
 *  - a write without the anti-forgery token taken                                                     -> WH9
 *  - a field neither drawn nor named as left out                                                      -> WH10
 *  - the keyboard's order, or a need for a script                                                     -> WH11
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
import { FRAME_PATHS } from "../support/frameRead.js";
import { goldenConduit, goldenOf, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const ROUTE = "watches-routes";
const CASE = "case-watching";
const MONITORS = `/v1/investigations/${CASE}/monitors`;
const PATTERNS = `/v1/investigations/${CASE}/patterns`;
const PAGE = `/watches?case=${CASE}`;
// Batch 9 (R52): the watched patterns are Alert rules over several items, the page's `part=several`; its writes come back to it.
const SEVERAL = `${PAGE}&part=several`;

function appFor(conduit: { url: string }, token: string): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: (m: string) => void (process.env["WATCH_DEBUG"] ? console.error(m) : undefined),
  });
}

interface Visit {
  conduit: GoldenConduit;
  csrf: string;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
  post(form: Record<string, string>, csrf?: boolean, path?: string): ReturnType<ReturnType<typeof request>["post"]>;
}

const goldens: GoldenConduit[] = [];
afterEach(async () => {
  const misses = goldens.flatMap((g) => g.misses.map((seen) => `${seen.method} ${seen.url} ${seen.body}`));
  while (goldens.length > 0) await goldens.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

async function visit(reader = "watch-owner"): Promise<Visit> {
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
    post: (form, csrf = true, path = PAGE) => request(app).post(path).set("Cookie", signed.cookie).type("form").send(csrf ? { _csrf: signed.csrf, ...form } : form),
  };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const plain = (fragment: string): string => unescaped(textOf(fragment)).replace(/\s+/g, " ").trim();
const sameFor = (csrf: string, html: string): string => html.split(csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
// Batch 4 (0.7.5): the pack's table, found by its caption; its rows and body carry the pack's classes.
const bodyOf = (html: string, caption: string): string =>
  (new RegExp(`<caption\\b[^>]*>\\s*${caption}\\s*<\\/caption>[\\s\\S]*?<tbody\\b[^>]*>([\\s\\S]*?)<\\/tbody>`).exec(mainOf(html))?.[1] as string | undefined) ?? "";
const rowsOf = (html: string): string[][] =>
  [...bodyOf(html, "Your rules over several items").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) =>
    [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].slice(0, 3).map((c) => plain((c[1] as string).replace(/<form[\s\S]*?<\/form>/g, ""))),
  );
const radiosOf = (html: string, name: string): string[] =>
  [...mainOf(html).matchAll(new RegExp(`name="${name}" type="radio" value="([^"]*)"`, "g"))].map((m) => m[1] as string);
const writesOf = (v: Visit): { method: string; url: string; json: unknown }[] =>
  v.conduit.calls.filter((c) => c.method !== "GET").map((c) => ({ method: c.method, url: c.url, json: c.json }));

type Body = Record<string, unknown>;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
function fieldsOf(file: string, name: string): { field: string; required: boolean }[] {
  const text = read(CORE, "packages", "schemas", "generated", file);
  const found = new RegExp(`export interface ${name} \\{\\n([\\s\\S]*?)\\n\\}`).exec(text);
  if (!found) throw new Error(`${file} has no interface ${name}`);
  return [...(found[1] as string).matchAll(/^  ([a-z_0-9]+)(\??): /gm)].map((m) => ({ field: m[1] as string, required: m[2] !== "?" }));
}

/** The scenario's "Left out, by field name" sentence, held here too: `test_govuk_watches_scenario.py` holds them equal. */
const LEFT_OUT = ["Monitor.id", "Monitor.owner_id", "Monitor.status_detail", "Monitor.unreachable_in_a_row", "Monitor.created_at", "Monitor.dataset_id"];
const DRAWN: Record<string, (m: Body) => void> = {
  "Monitor.pattern_id": (m) => void (m["pattern_id"] = "pat-midnight-calls"),
  "Monitor.status": (m) => void ((m["status"] = "stopped"), (m["stopped_why"] = "It stopped: its pattern was deleted.")),
  "Monitor.stopped_why": (m) => void ((m["status"] = "stopped"), (m["stopped_why"] = "Another reason in words.")),
  "Monitor.status_note": (m) => void (m["status_note"] = "A note in words."),
  "Monitor.every": (m) => void (m["every"] = "never"),
  "Monitor.hour": (m) => void (m["hour"] = 11),
  "Monitor.weekday": (m) => void ((m["every"] = "weekly"), (m["weekday"] = 4)),
};

describe("watches on the GOV.UK tree", () => {
  it("WH1: each watch by its pattern's name, or a pattern the reader can no longer read, its schedule in React's words", async () => {
    const v = await visit();
    const res = await v.get(SEVERAL);
    expect(res.status).toBe(200);
    expect(mainOf(res.text)).toContain("<h1>Alert rules over several items</h1>"); // batch 9 (R52): the tree's leaf
    // Catch-up, 29 November 2026: a word in the address that names no message of the page's (an object's own key) draws nothing.
    for (const key of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      const junk = mainOf((await (await visit()).get(`${SEVERAL}&problem=${key}&done=${key}`)).text);
      for (const bad of ["native code", "[object Object]", "function"]) expect(junk, `${key}: ${bad}`).not.toContain(bad);
    }
    expect(rowsOf(res.text)).toEqual([
      ["Payments to new payees", "Daily at 06:00, and as data loads", "Active"],
      ["A pattern you can no longer read", "Only as data loads", "Active"],
    ]);
    for (const id of ["pat-new-payees", "pat-deleted", "m-payees", "analyst-watch-owner"]) expect(words(res.text), id).not.toContain(id);
    // Batch 9 (R52): Several items reads the watches and the patterns alone; the hotlists are the Hotlists part's.
    expect(v.conduit.calls.map((c) => c.url)).toEqual([MONITORS, PATTERNS, ...FRAME_PATHS]);
  });

  it("WH2: Save as a rule sends exactly the pattern's id, then a 303 says it is saved", async () => {
    const v = await visit();
    const page = await v.get(SEVERAL);
    expect(radiosOf(page.text, "pattern")).toEqual(["pat-new-payees", "pat-midnight-calls"]);
    const res = await v.post({ action: "watch", pattern: "pat-midnight-calls" });
    expect(res.headers["location"]).toBe(`${SEVERAL}&done=watched`);
    expect(writesOf(v)).toEqual([{ method: "POST", url: MONITORS, json: { pattern_id: "pat-midnight-calls" } }]);
    const after = await v.get(res.headers["location"] as string);
    expect(words(after.text)).toContain("Saved as a rule. It runs as data loads, and every day at 06:00.");
    expect(rowsOf(after.text).map((r) => r[0])).toContain("Calls after midnight");
  });

  it("WH3: a weekly schedule on Tuesday at 09:00 sends exactly those blanks; a daily one names no day", async () => {
    const v = await visit();
    await v.get(SEVERAL);
    await v.post({ action: "watch", pattern: "pat-midnight-calls" });
    await v.get(SEVERAL);
    const res = await v.post({ action: "schedule", monitor: "m-payees", every: "weekly", hour: "9", weekday: "2" });
    expect(res.headers["location"]).toBe(`${SEVERAL}&done=scheduled`);
    expect(writesOf(v).at(-1)).toEqual({ method: "PUT", url: `${MONITORS}/m-payees/schedule`, json: { every: "weekly", hour: 9, weekday: 2 } });
    const after = await v.get(res.headers["location"] as string);
    expect(rowsOf(after.text)[0]).toEqual(["Payments to new payees", "Weekly, and as data loads", "Active"]);
    // A weekly schedule with no day is said before anything is sent.
    const before = writesOf(v).length;
    const short = await v.post({ action: "schedule", monitor: "m-payees", every: "weekly", hour: "9", weekday: "" });
    expect(short.status).toBe(400);
    expect(words(short.text)).toContain("Choose the day of the week it runs on");
    expect(writesOf(v).length).toBe(before);
  });

  it("WH4: a schedule set by hand on another's watch is refused by the route, and said in the page's words", async () => {
    const v = await visit("watch-other");
    await v.get(SEVERAL);
    const res = await v.post({ action: "schedule", monitor: "m-payees", every: "weekly", hour: "9", weekday: "2" });
    expect(res.headers["location"]).toBe(`${SEVERAL}&problem=notYours`);
    const said = await v.get(res.headers["location"] as string);
    expect(words(said.text)).toContain("That rule is not one of yours, so its schedule was not set.");
    expect(said.text).not.toContain("monitor_not_found");
  });

  it("WH5: access control, the monitors read: each reader is drawn their own watches alone", async () => {
    const owner = rowsOf((await (await visit()).get(SEVERAL)).text).map((r) => r[0]);
    const other = rowsOf((await (await visit("watch-other")).get(SEVERAL)).text).map((r) => r[0]);
    expect(owner).not.toContain("Someone else's pattern");
    expect(other).toEqual(["Someone else's pattern"]);
  });

  it("WH6: access control, the patterns read: another's pattern is never offered; watched by hand, the route's refusal in the page's words", async () => {
    const v = await visit("watch-other");
    const page = await v.get(SEVERAL);
    expect(radiosOf(page.text, "pattern")).toEqual(["pat-theirs"]);
    await v.post({ action: "schedule", monitor: "m-payees", every: "weekly", hour: "9", weekday: "2" });
    const res = await v.post({ action: "watch", pattern: "pat-new-payees" });
    expect(res.headers["location"]).toBe(`${SEVERAL}&problem=noPattern`);
    expect(goldenOf(ROUTE, "watching", "watch-other", "", MONITORS).status).toBe(200);
  });

  it("WH7: access control: with no level on the case, or a case not there: the unknown path's page, byte for byte", async () => {
    // Batch 4 (0.7.5), REQ-044: without keep_watches or the place, the person is told what they lack (WH7b); before batch 4 those
    // two readers were in this list too.
    const pages: string[] = [];
    for (const [reader, path] of [["watch-outsider", SEVERAL], ["watch-outsider", "/watches?case=no-such-case&part=several"]] as [string, string][]) {
      const v = await visit(reader);
      const res = await v.get(path);
      expect(res.status, `${reader} ${path}`).toBe(404);
      for (const leak of ["right_required", "keep_watches", "investigation_not_found"]) expect(res.text).not.toContain(leak);
      expect(sameFor(v.csrf, res.text), reader).toBe(sameFor(v.csrf, (await v.get("/nothing-is-served-here")).text));
      pages.push(words(res.text));
    }
    expect(new Set(pages).size).toBe(1);
    expect(pages[0]).toContain(NOT_FOUND.message);
  });

  it("WH7b: access control: without keep_watches or the place, the person is told what they lack (REQ-044); refused before the case, so it says nothing of it (rule 3)", async () => {
    for (const reader of ["watch-no-right", "watch-no-place"]) {
      const v = await visit(reader);
      const res = await v.get(SEVERAL);
      expect(res.status, reader).toBe(403);
      expect(words(res.text), reader).toMatch(/Ask an administrator/);
      for (const leak of ["right_required", "keep_watches", "place_required", "investigation_not_found"]) expect(res.text, reader).not.toContain(leak);
    }
  });

  it("WH8: a drawn case refuses a watch in words, and nothing is watched", async () => {
    const v = await visit("watch-drawn");
    const res = await v.post({ action: "watch", pattern: "pat-drawn" }, true, "/watches?case=case-watching-drawn");
    expect(res.headers["location"]).toBe("/watches?case=case-watching-drawn&part=several&problem=drawn");
    expect(words((await v.get(res.headers["location"] as string)).text)).toContain("A pattern cannot be saved as a rule over a drawn dataset until its drawn items are judged.");
  });

  it("WH9: a write without the anti-forgery token is refused, and nothing is sent", async () => {
    const v = await visit();
    const res = await v.post({ action: "watch", pattern: "pat-midnight-calls" }, false);
    expect(res.status).toBe(403);
    expect(writesOf(v)).toEqual([]);
  });

  it("WH10: every field of Monitor is drawn or named as left out; a body missing a required field is \"could not be read\"", async () => {
    const found: string[] = [];
    const base = (): Body => clone(goldenOf(ROUTE, "watching", "watch-owner", "", MONITORS).body as Body);
    const page = async (body: Body): Promise<{ status: number; text: string }> => {
      const v = await visit();
      v.conduit.fault = { path: MONITORS, status: 200, body };
      const res = await v.get(SEVERAL);
      return { status: res.status, text: sameFor(v.csrf, mainOf(res.text)) };
    };
    for (const { field } of fieldsOf("Monitor.ts", "Monitor")) {
      const key = `Monitor.${field}`;
      if (LEFT_OUT.includes(key) === Boolean(DRAWN[key])) found.push(`${key} is ${DRAWN[key] ? "both drawn and left out" : "neither drawn nor left out"}`);
      const before = base();
      const after = clone(before);
      const target = (after["monitors"] as Body[])[0] as Body;
      if (DRAWN[key]) DRAWN[key](target);
      else target[field] = typeof target[field] === "string" ? `${target[field] as string}-changed` : "changed";
      const [a, b] = [await page(before), await page(after)];
      if (DRAWN[key] && a.text === b.text) found.push(`${key} is not drawn`);
      if (!DRAWN[key] && b.status === 200 && a.text !== b.text && field !== "id") found.push(`${key} is named as left out, but changing it changes the page`);
    }
    expect(found).toEqual([]);
    for (const { field, required } of fieldsOf("Monitor.ts", "Monitor")) {
      if (!required) continue;
      const body = base();
      delete ((body["monitors"] as Body[])[0] as Body)[field];
      expect((await page(body)).status, `Monitor.${field}`).toBe(502);
    }
  }, 300_000);

  it("WH11: the keyboard's order and scripts off are walked by their own specs", () => {
    expect(read(PAGES_DIR, "test", "govuk", "keyboard", "watches.spec.ts")).toContain("WHK1");
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "watches.spec.ts")).toContain("WHO1");
  });
});
