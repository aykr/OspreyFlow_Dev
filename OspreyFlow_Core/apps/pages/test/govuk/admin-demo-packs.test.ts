/**
 * Admin › Demo packs, read-only, a section of the Admin page on the GOV.UK tree (slice AD3w; ADR-114 Amendment 5, "Show and explain";
 * ADR-145 decision 5; ADR-152 decisions 5 and 12; scenario DP of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). The page runs
 * nothing: each pack's command is the Conduit's, said as text. Every pack is synthetic (rule 9).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the command rebuilt by the page, or a pack dropped                                                                -> DP1
 *  - the cards drawn for a person the Conduit refuses                                                                  -> DP2
 *  - a pack flagged as real data not said so                                                                           -> DP3
 *  - a case id shown, or a case named that the reader cannot open                                                       -> DP4
 *  - a Copy or Add button                                                                                              -> DP5
 *  - a stop out of order, or a script                                                                                  -> DP6
 */
import { withService } from "../../server/serviceName.js";
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_DEMO_PACKS_WORDS } from "../../server/views/adminDemoPacksWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { ADMINISTER_SYSTEM, demoPacksConduit, packsBody } from "./adminDemoPacksConduit.js";
import type { Canned, DemoPacksConduit } from "./adminDemoPacksConduit.js";

const SECTION = "/admin?section=demo-packs";
const NOWHERE = "/nothing-is-served-here";

const conduits: DemoPacksConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: DemoPacksConduit;
  cookie: string;
}

async function world(options: { rights?: string[]; packs?: Canned } = {}): Promise<World> {
  const token = bearer();
  const conduit = await demoPacksConduit({ readers: [{ token, rights: options.rights ?? [ADMINISTER_SYSTEM] }], ...(options.packs ? { packs: options.packs } : {}) });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
const notFoundProblems = (a: { status: number; text: string }, b: { status: number; text: string }): string[] =>
  a.status === 404 && b.status === 404 && steady(a.text) === steady(b.text) ? [] : [`the answer (${a.status}) is not the page of a path nothing serves`];
const cardsOf = (html: string): string[] => [...mainOf(html).matchAll(/<section aria-label="[^"]*">([\s\S]*?)<\/section>/g)].map((m) => m[1] as string);

describe("Admin › Demo packs (the govuk tree)", () => {
  it("DP1: one card a pack, in React's words, each command exactly as the Conduit built it, and the download link", async () => {
    const w = await world();
    const res = await getAs(w, SECTION);
    expect(res.status).toBe(200);
    expect(w.conduit.calls).toEqual(["GET /v1/admin/demo-packs", "GET /v1/me/rights", ...FRAME_READS]);
    const cards = cardsOf(res.text);
    expect(cards.length).toBe(2);
    const codes = [...mainOf(res.text).matchAll(/<code>([\s\S]*?)<\/code>/g)].map((m) => textOf(m[1] as string));
    expect(codes).toEqual(packsBody().map((p) => p["command"]));
    const first = textOf(cards[0] ?? "");
    expect(first).toContain("Supplier orders (synthetic)");
    expect(first).toContain("Orders and deliveries between invented suppliers");
    expect(first).toContain("Licence: CC0-1.0");
    const second = textOf(cards[1] ?? "");
    expect(second).toContain("Licence: Synthetic-Licence-1 · Credit: Synthetic Archive");
    expect(cards[1]).toContain('href="https://archive.example.test/depot-mail"');
    expect(cards[1]).toContain('rel="noreferrer"');
    expect(second).toContain(ADMIN_DEMO_PACKS_WORDS.download("Depot", 12, true));
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right names the right, where it was the 404 page.
  it("DP2: a person without the right to administer the system: the list refused, the right named, nothing drawn", async () => {
    const w = await world({ rights: ["manage_models"] });
    expect(rightRefusalProblems(await getAs(w, SECTION), "administer_system")).toEqual([]);
    expect(w.conduit.calls).toEqual(["GET /v1/admin/demo-packs"]);
    expect(notFoundProblems(await getAs(await world(), `${SECTION}&pack=supplier-orders`), await getAs(w, NOWHERE))).toEqual([]);
  });

  it("DP3: a pack flagged as real data says so as a warning", async () => {
    const res = await getAs(await world(), SECTION);
    const cards = cardsOf(res.text);
    // 0.7.5 batch 5: the pack's warning component.
    expect(cards[1]).toMatch(/<div class="govuk-warning-text"[^>]*>/);
    expect(textOf(cards[1] ?? "")).toContain(ADMIN_DEMO_PACKS_WORDS.realData);
    expect(cards[0]).not.toContain("warning-text");
  });

  it("DP4: a loaded pack names its case and links to it; one not loaded, or in a case the reader cannot open, says so; no id shown", async () => {
    const res = await getAs(await world(), SECTION);
    const cards = cardsOf(res.text);
    expect(textOf(cards[0] ?? "")).toContain(ADMIN_DEMO_PACKS_WORDS.loaded("Supplier orders demo"));
    // Opening the case opens its graph (R54).
    expect(cards[0]).toContain('href="/cases/graph?case=case-supplier-orders"');
    expect(textOf(cards[0] ?? "")).not.toContain("case-supplier-orders");
    expect(textOf(cards[1] ?? "")).toContain(ADMIN_DEMO_PACKS_WORDS.notLoaded);
    expect(textOf(cards[1] ?? "")).not.toContain("Depot mail demo");
  });

  it("DP5: no form, no button and no control in the main landmark: the page runs nothing", async () => {
    const res = await getAs(await world(), SECTION);
    expect(mainOf(res.text)).not.toMatch(/<(form|input|button|select|textarea)\b/);
    expect(textOf(mainOf(res.text))).toContain(withService(ADMIN_DEMO_PACKS_WORDS.lede, "OspreyFlow"));
    for (const packs of [{ status: 500, body: {} }, { status: 200, body: [{ id: "x" }] }]) {
      const failed = await getAs(await world({ packs }), SECTION);
      expect(failed.status, JSON.stringify(packs)).toBe(502);
      expect(textOf(mainOf(failed.text))).toContain(ADMIN_DEMO_PACKS_WORDS.unreadable);
    }
  });

  it("DP6: no script but the data block, no handler, no inline style; a POST is the page of a path nothing serves", async () => {
    const w = await world();
    const res = await getAs(w, SECTION);
    expect(strip(res.text)).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
    const home = await request(w.app).get("/").set("Cookie", w.cookie);
    const csrf = /name="_csrf" value="([^"]+)"/.exec(home.text)?.[1] ?? "";
    const posted = await request(w.app).post(SECTION).set("Cookie", w.cookie).type("form").send({ _csrf: csrf });
    expect(notFoundProblems(posted, await getAs(w, NOWHERE))).toEqual([]);
  });
});
