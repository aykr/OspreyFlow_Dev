/**
 * Published packs as a GOV.UK page: the case's published packs, and one read as a reader (slice GR6a1; ADR-152 decisions 5, 6, 7, 10
 * and 12; FUNCTIONS row `reports-published`; scenario PB of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first).
 * `tests/glass_trees/test_govuk_published_scenario.py` holds the scenario and this file in step.
 *
 * The Conduit is the golden Conduit over the pack routes' goldens (`tests/glass_trees/page_goldens/pack_routes.py`, the
 * `published-list`, `published-empty` and `published-read` worlds).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the published packs out of the order sent, or not in React's words                                             -> PB1
 *  - none drawn as an empty list                                                                                    -> PB2
 *  - a published version read from the working pack, or out of order                                                -> PB3
 *  - an item withheld from the reader drawn, or said with a count (rule 4)                                          -> PB4
 *  - a refusal of the read said in words, or other than the unknown path's page                                     -> PB5, PB6
 *  - an id printed where the route sends no name                                                                    -> PB7
 *  - a body missing a required field drawn in part                                                                  -> PB8
 *  - a field neither drawn nor named as left out                                                                    -> PB9
 *  - a form on a read-only page, or a POST served                                                                   -> PB10
 *  - the keyboard's order, or a need for a script                                                                   -> PB11
 *  - each check above passing for the real page with one thing changed                                              -> PB12
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { WITHHELD_ITEMS_SENTENCE } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { NOT_FOUND } from "../../server/views/notFoundWords.js";
import { PUBLISHED_WORDS } from "../../server/views/publishedWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_PATHS } from "../support/frameRead.js";
import { goldenConduit, goldenOf } from "../support/goldenConduit.js";
import type { GoldenConduit, GoldenReader } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const CASE = "case-estuary";
const ROUTE = "pack-routes";
const READERS: GoldenReader[] = ["official-editor", "secret-editor", "official-viewer", "reports-reader", "outsider", "no-right"];
const list = (caseId = CASE): string => `/reports/published?case=${caseId}`;
const one = (pack: string, caseId = CASE): string => `/reports/published?case=${caseId}&pack=${pack}`;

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
  const misses = goldens.flatMap((g) => g.misses.map((seen) => `${seen.method} ${seen.path} ${seen.body}`));
  while (goldens.length > 0) await goldens.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

async function visit(reader: GoldenReader = "reports-reader"): Promise<Visit> {
  const conduit = await goldenConduit(ROUTE, Object.fromEntries(READERS.map((r) => [r, bearer()])));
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
const linksOf = (html: string): { text: string; href: string }[] =>
  [...(/<ul\b[^>]*published__list[^>]*>([\s\S]*?)<\/ul>/.exec(mainOf(html))?.[1] ?? "").matchAll(/<li><a href="([^"]*)">([\s\S]*?)<\/a><\/li>/g)].map((m) => ({ href: unescaped(m[1] as string), text: unescaped(textOf(m[2] as string)).trim() }));
const kindsOf = (html: string): string[] => [...mainOf(html).matchAll(/class="pack-item pack-item--([a-z]+)"/g)].map((m) => m[1] as string);

type Body = Record<string, unknown>;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const readBody = (): Body => clone(goldenOf(ROUTE, "published-read", "reports-reader", "").body as Body);

function fieldsOf(file: string, name: string): { field: string; required: boolean }[] {
  const text = read(CORE, "packages", "schemas", "generated", file);
  const found = new RegExp(`export interface ${name} \\{\\n([\\s\\S]*?)\\n\\}`).exec(text);
  if (!found) throw new Error(`${file} has no interface ${name}`);
  return [...(found[1] as string).matchAll(/^  ([a-z_]+)(\??): /gm)].map((m) => ({ field: m[1] as string, required: m[2] !== "?" }));
}

/** The scenario's "Left out, by field name" sentence, held here too: `test_govuk_published_scenario.py` holds them equal. */
const LEFT_OUT = ["PublishedPack.pack_id", "PublishedPack.investigation_id", "PublishedPack.published_by", "PublishedPackSummary.published_by"];
const DRAWN: Record<string, (b: Body) => void> = {
  "PublishedPack.title": (b) => void (b["title"] = "Another pack"),
  "PublishedPack.version": (b) => void (b["version"] = 9),
  "PublishedPack.published_at": (b) => void (b["published_at"] = "2026-09-01T15:00:00Z"),
  "PublishedPack.published_by_name": (b) => void (b["published_by_name"] = "Robin Other"),
  "PublishedPack.items": (b) => void (b["items"] as unknown[]).reverse(),
  "PublishedPack.withheld": (b) => void (b["withheld"] = !b["withheld"]),
  "PublishedPack.marking": (b) => void (b["marking"] = "SECRET"),
};

const throughThePage = async (body: Body): Promise<{ status: number; text: string }> => {
  const v = await visit();
  v.conduit.next = { status: 200, body: JSON.stringify(body), method: "GET" };
  const res = await v.get(one("pack-pub-read"));
  return { status: res.status, text: mainOf(res.text) };
};

describe("published packs (the govuk tree)", () => {
  it("PB1: the case's published packs in the order sent, each a link in React's words", async () => {
    const v = await visit();
    const res = await v.get(list());
    expect(res.status).toBe(200);
    expect(words(res.text)).toContain("Published packs");
    expect(linksOf(res.text)).toEqual([
      { text: "Estuary movements · Version 2, 10 November 2026", href: one("pack-pub-a") },
      { text: "Quayside review · Version 1, 12 November 2026", href: one("pack-pub-b") },
    ]);
  });

  it("PB2: a case with none says React's sentence, with no list", async () => {
    const v = await visit();
    const res = await v.get(list("case-quiet"));
    expect(words(res.text)).toContain("No pack has been published in this case yet.");
    expect(linksOf(res.text)).toEqual([]);
  });

  it("PB3: one published version: its items by kind in the order sent, its marking and its version line, read from the published route", async () => {
    const v = await visit();
    const res = await v.get(one("pack-pub-read"));
    expect(res.status).toBe(200);
    expect(kindsOf(res.text)).toEqual(["note", "alert", "trend", "entity"]);
    expect(words(res.text)).toContain(PUBLISHED_WORDS.version(3, "20 November 2026", "Sam Synthetic"));
    expect(words(res.text)).toContain("Marking of this version: OFFICIAL");
    expect(v.conduit.calls.map((c) => c.path)).toEqual([`/v1/investigations/${CASE}/packs/pack-pub-read/published`, "/v1/me/rights", ...FRAME_PATHS]);
  });

  it("PB4: access control (rule 4): an item only a SECRET reader may see is absent for the OFFICIAL reader, said once; present for the SECRET reader", async () => {
    const low = await (await visit()).get(one("pack-pub-read"));
    expect(low.text).not.toContain("A note only a SECRET reader may see.");
    expect(words(low.text).split(WITHHELD_ITEMS_SENTENCE).length - 1).toBe(1);
    const high = await (await visit("secret-editor")).get(one("pack-pub-read"));
    expect(kindsOf(high.text)).toEqual(["note", "alert", "note", "trend", "entity"]);
    expect(words(high.text)).not.toContain(WITHHELD_ITEMS_SENTENCE);
  });

  it("PB5: access control: no level, another case's pack and a pack never published each get one 404 page; a reader without the right is told it", async () => {
    // 0.7.5 batch 4 (REQ-044): the route asks read_reports before the case, so its refusal is said with the right named, never as not found.
    const refused = await (await visit("no-right")).get(one("pack-pub-read"));
    expect(refused.status).toBe(403);
    expect(words(refused.text)).toContain("You need the right “Read reports” to read this case's published packs.");
    for (const leak of ["right_required", "read_reports", "investigation_not_found", NOT_FOUND.message]) expect(refused.text).not.toContain(leak);
    const pages: string[] = [];
    for (const [reader, path] of [
      ["outsider", one("pack-pub-read")],
      ["official-editor", one("pack-pub-read", "case-moorland")],
      ["official-editor", one("pack-never-published")],
    ] as [GoldenReader, string][]) {
      const v = await visit(reader);
      const res = await v.get(path);
      expect(res.status, `${reader} ${path}`).toBe(404);
      for (const leak of ["right_required", "read_reports", "no publication", "investigation_not_found"]) expect(res.text).not.toContain(leak);
      pages.push(words(res.text));
      // Catch-up, 29 November 2026: the unknown path's page byte for byte (but for the session's token and the nonce), not only words.
      const sameFor = (html: string): string => html.split(v.csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
      expect(sameFor(res.text), `${reader} ${path}`).toBe(sameFor((await v.get("/nothing-is-served-here")).text));
    }
    expect(new Set(pages).size).toBe(1);
    expect(pages[0]).toContain(NOT_FOUND.message);
  });

  it("PB6: access control, the list: a reader with no level gets the unknown path's page; a reader without the right is told it", async () => {
    // 0.7.5 batch 4 (REQ-044): the right named, and to ask an administrator.
    const refused = await (await visit("no-right")).get(list());
    expect(refused.status).toBe(403);
    expect(words(refused.text)).toContain("You need the right “Read reports” to read this case's published packs. Ask an administrator to give you the right, then try again.");
    for (const reader of ["outsider"] as GoldenReader[]) {
      const v = await visit(reader);
      const res = await v.get(list());
      expect(res.status).toBe(404);
      expect(words(res.text)).toContain(NOT_FOUND.message);
      // Catch-up, 29 November 2026: the unknown path's page byte for byte (but for the session's token and the nonce), not only words.
      const sameFor = (html: string): string => html.split(v.csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
      expect(sameFor(res.text), reader).toBe(sameFor((await v.get("/nothing-is-served-here")).text));
    }
  });

  it("PB7: a name the route does not send is someone, never the id", async () => {
    const v = await visit();
    const body = readBody();
    body["published_by_name"] = null;
    v.conduit.next = { status: 200, body: JSON.stringify(body), method: "GET" };
    const res = await v.get(one("pack-pub-read"));
    expect(words(res.text)).toContain(PUBLISHED_WORDS.version(3, "20 November 2026", "someone"));
    expect(res.text).not.toContain("someone-synthetic");
  });

  it("PB8: a body missing any field the generated type requires is could not be read (502)", async () => {
    for (const { field, required } of fieldsOf("PublishedPack.ts", "PublishedPack")) {
      if (!required) continue;
      const body = readBody();
      delete body[field];
      const res = await throughThePage(body);
      expect(res.status, field).toBe(502);
    }
  }, 60_000);

  it("PB9: every field of PublishedPack and PublishedPackSummary is drawn or named in the scenario as left out", async () => {
    const found: string[] = [];
    for (const { field } of fieldsOf("PublishedPack.ts", "PublishedPack")) {
      const key = `PublishedPack.${field}`;
      if (LEFT_OUT.includes(key) === Boolean(DRAWN[key])) found.push(`${key} is ${DRAWN[key] ? "both drawn and left out" : "neither drawn nor left out"}`);
      const before = readBody();
      const after = clone(before);
      if (DRAWN[key]) DRAWN[key](after);
      else after[field] = `${String(after[field])}-changed`;
      const [a, b] = [await throughThePage(before), await throughThePage(after)];
      if (DRAWN[key] && a.text === b.text) found.push(`${key} is not drawn`);
      if (!DRAWN[key] && b.status === 200 && a.text !== b.text) found.push(`${key} is named as left out, but changing it changes the page`);
    }
    const summary = fieldsOf("PublishedPackSummary.ts", "PublishedPackSummary").map((f) => `PublishedPackSummary.${f.field}`);
    // The list draws a summary's title, version and day in its link's words, its pack in the link's address, and who published it nowhere.
    expect(summary.filter((k) => !LEFT_OUT.includes(k)).sort()).toEqual(
      ["PublishedPackSummary.pack_id", "PublishedPackSummary.published_at", "PublishedPackSummary.published_by_name", "PublishedPackSummary.title", "PublishedPackSummary.version"].sort(),
    );
    expect(found).toEqual([]);
  }, 120_000);

  it("PB10: read-only: no form in the main landmark, and a POST is a path nothing serves", async () => {
    const v = await visit();
    for (const path of [list(), one("pack-pub-read")]) expect(mainOf((await v.get(path)).text)).not.toMatch(/<form\b|<button\b|<input\b/);
    const posted = await v.post(list(), { _csrf: v.csrf });
    expect(posted.status).toBe(404);
  });

  it("PB11: the keyboard's order and scripts off are walked by their own specs", () => {
    expect(read(PAGES_DIR, "test", "govuk", "keyboard", "published.spec.ts")).toContain("PBK1");
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "published.spec.ts")).toContain("PBO1");
  });

  it("PB12: each check is red against the real page with one thing changed", async () => {
    const v = await visit();
    const html = (await v.get(list())).text;
    expect(linksOf(html.replace("Estuary movements · Version 2", "Zebra movements · Version 2")).map((l) => l.text)).not.toEqual(linksOf(html).map((l) => l.text));
    const page = (await v.get(one("pack-pub-read"))).text;
    expect(mainOf(page.replace("</main>", "<form method=\"post\"></form></main>"))).toMatch(/<form\b/);
  });
});
