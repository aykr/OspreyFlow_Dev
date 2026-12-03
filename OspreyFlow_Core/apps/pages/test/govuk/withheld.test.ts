/**
 * The withheld sentence on the GOV.UK tree (slice SB1; ADR-124 decision 5, invariant I21; scenario SB, SB10 to SB15): a built page
 * whose route sends a withheld yes or no for what the page draws says the shared sentence once, with no number, and nothing at all
 * otherwise; a page whose route sends no such flag never guesses one.
 *
 * **The built pages and the flags their routes send** (SB1's list, read from each page's own reader and the route's model):
 *  - `/packs/trends`: `PackDraft.withheld` and `PublishedPack.withheld` (`packages/schemas/packs.py`), the items of the pack withheld
 *    from the reader, which the page draws: `WITHHELD_ITEMS_SENTENCE`, by F2's macro (F2 made it the macro's first caller).
 *  - `/cases/boards` (a board): each node's and link's `Provenance.sources_withheld` (`packages/schemas/domain.py`), about its
 *    sources. The page draws no sources (`boardsWords.ts`: `sources` and `sources_withheld` are left), so it says nothing of them.
 *  - every other built page (Help, the statements, Admin's People, the alert monitoring figures (`ReportFigures`), the cases list and
 *    a case's page, the alert queue (entries withheld whole, no flag) and the document reader (`DocumentReaderView`)): no withheld
 *    flag is sent, so none of them says the sentence. The list is SB1's report's; this file names no route list of its own.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the flag read and dropped                                     -> SB10
 *  - an empty paragraph where the flag is false or absent          -> SB11
 *  - a count beside the flag printed                               -> SB12 (access control)
 *  - the sentence on the 404 page of a refused read                -> SB13 (access control)
 *  - a sentence on a page whose route sends no flag                -> SB14
 *  - a stop added, or a script needed                              -> SB15
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { WITHHELD_ITEMS_SENTENCE, WITHHELD_SENTENCE } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { draftBody, figures, packItem, packsConduit } from "./packsConduit.js";
import type { Canned, PacksConduit, StoredPack } from "./packsConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");
const CASE = "case-sb1";
const TREND = packItem({ id: "item-a", kind: "trend", trend_id: "trend-a", added_at: "2026-11-02T12:00:00Z", trend: figures({ title: "Quay meetings", points: [{ period_start: "2026-10-05T00:00:00Z", value: 3 }] }) });
const HIDDEN = packItem({ id: "item-b", kind: "trend", trend_id: "trend-b", added_at: "2026-11-02T13:00:00Z", trend: figures({ title: "Hidden crossings", points: [{ period_start: "2026-10-05T00:00:00Z", value: 9 }] }) });

const conduits: PacksConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  cookie: string;
  token: string;
  pack: StoredPack;
}

async function world(hidden: boolean, draft_answer?: (w: { pack: StoredPack; token: string }) => Canned): Promise<World> {
  const token = bearer();
  const pack: StoredPack = {
    id: "pack-sb1",
    case_id: CASE,
    title: "Quay movements",
    created_by: "someone-synthetic",
    created_at: "2026-11-01T09:00:00Z",
    updated_at: "2026-11-02T12:00:00Z",
    items: [{ item: TREND }, ...(hidden ? [{ item: HIDDEN, hiddenFrom: [token] }] : [])],
  };
  const conduit = await packsConduit({
    readers: [{ token, rights: ["record_assessment"], cases: { [CASE]: "viewer" } }],
    cases: [CASE],
    packs: [pack],
    ...(draft_answer ? { draft_answer: draft_answer({ pack, token }) } : {}),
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
  return { app, cookie: cookieFrom(res), token, pack };
}

const get = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const PACK = (packId = "pack-sb1"): string => `/packs/trends?case=${CASE}&pack=${packId}`;
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? "";
const said = (html: string, sentence: string): number => textOf(html).split(sentence).length - 1;
const SENTENCES = [WITHHELD_SENTENCE, WITHHELD_ITEMS_SENTENCE, "Some sources are withheld."];

describe("the withheld sentence", () => {
  it("SB10: a pack with an item withheld from the reader says the items' sentence once, with no number", async () => {
    const w = await world(true);
    const res = await get(w, PACK());
    expect(res.status).toBe(200);
    expect(said(res.text, WITHHELD_ITEMS_SENTENCE)).toBe(1);
    expect(mainOf(res.text)).not.toContain("Hidden crossings");
    expect(textOf(mainOf(res.text))).not.toMatch(/\b1 (item|trend)s? (is |are )?withheld|withheld: 1/i);
  });

  it("SB11: the flag false says nothing, and leaves no empty paragraph", async () => {
    const w = await world(false);
    const res = await get(w, PACK());
    expect(res.status).toBe(200);
    for (const sentence of SENTENCES) expect(said(res.text, sentence)).toBe(0);
    expect(mainOf(res.text)).not.toMatch(/<p\b[^>]*>\s*<\/p>/);
  });

  it("SB12: access control: a count planted beside the flag is printed nowhere", async () => {
    const w = await world(true, ({ pack, token }) => ({ status: 200, body: { ...draftBody(pack, token), withheld: true, withheld_count: 37 } }));
    const res = await get(w, PACK());
    expect(textOf(res.text)).not.toContain("37");
    expect(said(res.text, WITHHELD_ITEMS_SENTENCE)).toBeLessThanOrEqual(1);
  });

  it("SB13: access control: a refused read is the 404 page, with no sentence", async () => {
    const w = await world(true);
    const res = await get(w, PACK("pack-that-is-not-there"));
    expect(res.status).toBe(404);
    for (const sentence of SENTENCES) expect(said(res.text, sentence)).toBe(0);
    const unknown = await get(w, "/nothing-is-here");
    expect(mainOf(res.text)).toBe(mainOf(unknown.text));
  });

  it("SB14: a page whose route sends no flag never says a sentence: only the pages that read one call the macro", () => {
    // Which templates call the macro, against which page modules' readers read a `withheld` flag the page draws.
    // 0.7.5 batch 4: the pack-neutral pages (`views/`, where pack-trends.njk moved) are read as well as the tree's own.
    const tree = join(PAGES_DIR, "tree-govuk");
    const views = join(PAGES_DIR, "views");
    const callers = [tree, views].flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith(".njk") && /\{\{\s*withheld\(/.test(read(dir, f))));
    expect(callers).toEqual(["pack-trends.njk"]);
    // No template writes a withheld sentence of its own, outside the macro (the words are the shared package's alone).
    for (const dir of [tree, views]) {
      for (const f of readdirSync(dir).filter((n) => n.endsWith(".njk"))) {
        for (const sentence of SENTENCES) expect(read(dir, f), f).not.toContain(sentence);
      }
    }
    // The board page reads the provenance's `sources_withheld` and draws no sources, so it calls no sentence.
    expect(read(PAGES_DIR, "server", "views", "boardsWords.ts")).toMatch(/left: \[[^\]]*"sources_withheld"/);
    // Planted: a template saying the sentence without the route's flag is found by the same reading.
    // The boards page moved to views/ in 0.7.5 (batch 3, M6): the plant is made in its template there.
    const planted = read(PAGES_DIR, "views", "boards.njk").replace("{% block content %}", `{% block content %}<p>${WITHHELD_SENTENCE}</p>`);
    expect(planted).toContain(WITHHELD_SENTENCE);
  });

  it("SB15: the sentence is a paragraph: no stop, no script", async () => {
    const w = await world(true);
    const main = mainOf((await get(w, PACK())).text);
    const paragraph = new RegExp(`<p\\b[^>]*>\\s*${WITHHELD_ITEMS_SENTENCE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*</p>`).exec(main)?.[0] ?? "";
    expect(paragraph).not.toBe("");
    expect(paragraph).not.toMatch(/<a\b|<button\b|tabindex|<script|\son[a-z]+=/i);
  });
});
