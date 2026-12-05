/**
 * Needs your attention on the GOV.UK Home (slice NY1; ADR-145 decision 11; FUNCTIONS row `needs-you`; scenario HO, HO10 to HO16): one
 * `GET /v1/me/needs-you` as the person, drawn whole in the React control's words (`NeedsYou.tsx`, `NEEDS_YOU_WORDS`), nothing when
 * every list is empty, and its failure said on its own with the rest of Home drawn.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a kind left out, or "more notices" not said when the total exceeds the listed  -> HO10
 *  - an empty heading or list when every list is empty                               -> HO11
 *  - the page filtering or adding to what the route sent for this reader             -> HO12 (access control)
 *  - proposals drawn for a reader the route sent none                                -> HO13 (access control)
 *  - Home turned into the 502 page by the read's failure                             -> HO14
 *  - a link to a page the tree does not serve                                        -> HO15
 *  - a row needing a script                                                          -> HO16
 *
 * The fixture models `GET /v1/me/needs-you` (`services/api/app.py`'s `me_needs_you`): it names no right, sends the reader's own alone
 * (here: what the test gives it for the one reader), and refuses a bearer it does not know (401); another path is 404.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { NEEDS_YOU_WORDS } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { HOME_WORDS, needsYouView } from "../../server/home.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const NEEDS = {
  promotions_overdue: [{ promotion_id: "prom-1", load_id: "load-1", dataset_id: "ds-1", raised_at: "2026-11-28T09:00:00Z", words: "A promotion of Harbour logs has waited 9 days for review." }],
  proposals: [
    { dataset_id: "ds-1", dataset_name: "Harbour logs", to_decide: 3 },
    { dataset_id: "ds-2", dataset_name: "Ferry manifests", to_decide: 0 },
  ],
  schedule_notices: [
    { notice_id: "n-1", recipe_id: "r-1", raised_at: "2026-11-28T08:00:00Z", words: "The nightly harbour load did not run: its source was not reachable." },
    { notice_id: "n-2", recipe_id: "r-2", raised_at: "2026-11-27T08:00:00Z", words: "The ferry load was refused: its file named no column the model holds." },
  ],
  schedule_notices_total: 5,
};
const EMPTY = { promotions_overdue: [], proposals: [], schedule_notices: [], schedule_notices_total: 0 };

interface Fixture {
  url: string;
  calls: string[];
  stop(): Promise<void>;
}

async function fixture(token: string, answer: () => { status: number; body: unknown }): Promise<Fixture> {
  const calls: string[] = [];
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://fixture").pathname;
    calls.push(`${req.method} ${path}`);
    const send = (status: number, body: unknown): void => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { detail: "Not authenticated" });
    if (path === "/v1/me/needs-you") {
      const said = answer();
      return send(said.status, said.body);
    }
    if (path === "/v1/me") return send(200, { id: "sub-ny1", clearance: "OFFICIAL", org_unit: "unit-1", roles: [], receivable_handling_codes: [] });
    if (path === "/v1/me/rights") return send(200, { rights: ["investigate"] });
    if (path === "/v1/investigations") return send(200, []);
    send(404, { detail: "Not Found" });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls, stop: () => new Promise((resolve) => server.close(() => resolve())) };
}

const fixtures: Fixture[] = [];
afterEach(async () => {
  while (fixtures.length > 0) await fixtures.pop()?.stop();
});

async function home(answer: () => { status: number; body: unknown }): Promise<{ html: string; status: number; conduit: Fixture; app: Express }> {
  const token = bearer();
  const conduit = await fixture(token, answer);
  fixtures.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const res = await request(app).get("/").set("Cookie", cookie);
  return { html: res.text, status: res.status, conduit, app };
}

/** The Needs you card: a tile of the tiles' grid whose heading is "Needs you" (R79 ruling 6: as the sketch draws Home, cards alone). */
const needsOf = (html: string): string | undefined =>
  [...html.matchAll(/<li class="app-tile"><section aria-labelledby="(tile-\d+)">([\s\S]*?)<\/section><\/li>/g)].find((m) => textOf(/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(m[2] as string)?.[1] ?? "") === HOME_WORDS.needsYou)?.[2];
/** Its rows: the summary's lines, each with its link if it has one. */
const rowsOf = (html: string): [string, string | undefined][] =>
  [...(needsOf(html) ?? "").matchAll(/<p class="govuk-body" data-part="line">([\s\S]*?)<\/p>/g)].map((m) => [textOf(m[1] as string), /href="([^"]*)"/.exec(m[1] as string)?.[1]]);

describe("Needs your attention on Home", () => {
  it("HO10: the three kinds in React's words, the notices not listed said, in React's order", async () => {
    const { html, status } = await home(() => ({ status: 200, body: NEEDS }));
    expect(status).toBe(200);
    expect(textOf(needsOf(html) ?? "")).toContain(HOME_WORDS.needsYou);
    expect(rowsOf(html).map(([text]) => text)).toEqual([
      NEEDS.promotions_overdue[0]?.words,
      NEEDS.schedule_notices[0]?.words,
      NEEDS.schedule_notices[1]?.words,
      NEEDS_YOU_WORDS.moreNotices(3),
      NEEDS_YOU_WORDS.proposals(3, "Harbour logs"),
    ]);
    // Planted: the total equal to the listed, and the "more" row is gone (it is said only when there are more).
    expect(needsYouView({ ...NEEDS, schedule_notices_total: 2 }, new Set())?.items.map((i) => i.text)).not.toContain(NEEDS_YOU_WORDS.moreNotices(3));
  });

  it("HO11: every list empty draws nothing: no heading, no list", async () => {
    const { html } = await home(() => ({ status: 200, body: EMPTY }));
    expect(needsOf(html)).toBeUndefined();
    expect(html).not.toContain(HOME_WORDS.needsYou);
  });

  it("HO12: access control: what the route sent for this reader is drawn whole, and nothing is added", async () => {
    const { html, conduit } = await home(() => ({ status: 200, body: { ...EMPTY, schedule_notices: [NEEDS.schedule_notices[0]], schedule_notices_total: 1 } }));
    expect(rowsOf(html)).toEqual([[NEEDS.schedule_notices[0]?.words, undefined]]);
    expect(conduit.calls.filter((c) => c === "GET /v1/me/needs-you")).toHaveLength(1);
  });

  it("HO13: access control: a reader the route sends no proposals to sees none", async () => {
    const { html } = await home(() => ({ status: 200, body: { ...NEEDS, proposals: [] } }));
    expect(rowsOf(html).some(([text]) => /to decide in/.test(text))).toBe(false);
  });

  it("HO14: the read failing says so on its own, and the rest of Home is drawn", async () => {
    for (const answer of [() => ({ status: 500, body: { detail: "boom" } }), () => ({ status: 200, body: { proposals: "not a list" } })]) {
      const { html, status } = await home(answer);
      expect(status).toBe(200);
      expect(textOf(needsOf(html) ?? "")).toContain(HOME_WORDS.needsYouUnread);
      expect(html).toContain("<h1>Home</h1>");
      expect(html).not.toContain("boom");
    }
  });

  it("HO15: a row whose page the tree does not serve is words, not a link; served, it links", () => {
    const none = needsYouView(NEEDS, new Set());
    expect(none?.items.every((i) => i.href === null)).toBe(true);
    const both = needsYouView(NEEDS, new Set(["/admin", "/studio/model"]));
    expect(both?.items.filter((i) => i.href !== null).map((i) => i.href)).toEqual(["/admin?section=operations", "/studio/model?dataset=ds-1"]);
  });

  it("HO17: Needs you is a card in the tiles' grid, after the places' cards, its last link the whole list; no section of its own", async () => {
    const { html } = await home(() => ({ status: 200, body: NEEDS }));
    expect(html).not.toContain('<section aria-labelledby="needs-you">');
    const card = needsOf(html) ?? "";
    expect(card).toContain('data-part="summary"');
    expect(/<p class="govuk-body-s" data-part="guide"><a class="govuk-link" href="([^"]*)">([^<]*)<\/a><\/p>/.exec(card)?.slice(1)).toEqual(["/needs-you", HOME_WORDS.needsYouAll]);
    // The last tile of the grid.
    expect(html.slice(html.lastIndexOf('<li class="app-tile">'))).toContain(card);
  });

  it("HO16: the rows are plain list items and links: no control, no script", async () => {
    const { html } = await home(() => ({ status: 200, body: NEEDS }));
    expect(needsOf(html)).not.toMatch(/<script|<form|<button|\son[a-z]+=/i);
  });
});
