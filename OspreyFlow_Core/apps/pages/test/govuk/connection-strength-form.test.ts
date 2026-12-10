/**
 * An influencer written by form on the GOV.UK connection strength page (slice RM4b2; ADR-139 decisions 1 and 3 and Amendment 2; rule 8;
 * ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS row `connection-strength`; scenario CN's rows from CN22, written first). The form comes in
 * steps with no script, every blank a closed choice from the ontology, a dataset the reader reads, a number, or a value of the record's
 * property: never an expression. Its state is carried in the address and hidden fields, and the page keeps nothing between requests (Q1
 * (a)). `tests/glass_trees/test_govuk_strength_scenario.py` holds the scenario and this file in step.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the steps' choices not the ontology's, or the set in force dropped from a new version                  -> CN22
 *  - a case's switch-offs, composition or own added influencers dropped when one is added                   -> CN23
 *  - a size, a value count or a link-type count out of bounds sent rather than said                         -> CN24
 *  - a size asked of "No stronger than its stored weight", or one other than 0 sent                          -> CN25
 *  - a refused influencer said raw, or not against its row                                                   -> CN26
 *  - a version already waiting said other than in the page's words                                          -> CN27
 *  - a type the reader's ontology lacks offered, or taken when posted by hand (rule 4)                       -> CN28
 *  - a dataset the reader does not read offered, or taken when posted by hand (rule 4)                       -> CN29
 *  - a non-holder's proposal or a non-Author's addition, posted by hand, taken or answered other than so     -> CN30
 *  - a free-text field other than the label, a trigger value, the words for the approver and a size (rule 8) -> CN31
 *  - an addition without the anti-forgery token taken                                                        -> CN32
 *  - the row without its route                                                                               -> CN33
 *  - the keyboard's order, or a need for a script                                                            -> CN34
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

const ROUTE = "strength-routes";
const PAGE = "/connection-strength?case=case-strength";
const OLD_PAGE = "/connection-strength?case=case-strength-old";
const NOWHERE = "/nothing-is-served-here";

function appFor(conduit: { url: string }, token: string): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 8192, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: () => undefined,
  });
}

type Form = Record<string, string | string[]>;

interface Visit {
  conduit: GoldenConduit;
  csrf: string;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
  post(form: Form, csrf?: boolean, page?: string): ReturnType<ReturnType<typeof request>["post"]>;
}

const goldens: GoldenConduit[] = [];
afterEach(async () => {
  // R223 (P2): the frame reads the person's case list once to name the case in Where you are; a golden of one route holds no such answer, and
  // the frame says nothing of a case it cannot name (`places.ts`), so that one read is no page's miss.
  const misses = goldens.flatMap((g) => g.misses.map((seen) => `${seen.method} ${seen.url} ${seen.body}`)).filter((miss) => miss !== "GET /v1/investigations ");
  while (goldens.length > 0) await goldens.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

async function visit(reader: string): Promise<Visit> {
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
    post: (form, csrf = true, page = PAGE) =>
      request(app).post(page).set("Cookie", signed.cookie).type("form").send(new URLSearchParams(Object.entries(csrf ? { _csrf: signed.csrf, ...form } : form).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]))).toString()),
  };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const sameFor = (html: string, csrf: string): string => withoutNonce(html.split(csrf).join("CSRF"));
/** The values offered under one field name: each checkbox's or radio's `value`. */
const offered = (html: string, name: string): string[] =>
  [...mainOf(html).matchAll(new RegExp(`<input class="govuk-(?:checkboxes|radios)__input"[^>]*name="${name}"[^>]*value="([^"]*)"`, "g"))].map((m) => unescaped(m[1] as string));
/** Every field a person types into on the page: its name. */
const typed = (html: string): string[] => [
  ...[...mainOf(html).matchAll(/<input\b(?![^>]*type="(?:hidden|checkbox|radio)")[^>]*name="([^"]+)"/g)].map((m) => m[1] as string),
  ...[...mainOf(html).matchAll(/<textarea\b[^>]*name="([^"]+)"/g)].map((m) => m[1] as string),
  ...[...mainOf(html).matchAll(/<select\b[^>]*name="([^"]+)"/g)].map((m) => `select:${m[1] as string}`),
];
const writesOf = (v: Visit): { method: string; url: string; json: unknown }[] =>
  v.conduit.calls.filter((c) => c.method !== "GET").map((c) => ({ method: c.method, url: c.url, json: c.json }));
const step = (page: string, fields: Record<string, string | string[]>): string =>
  `${page}&${new URLSearchParams(Object.entries(fields).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]))).toString()}`;

/** The installation's set in force in the world "propose" (version 2), as the history read sends it. */
const IN_FORCE = { id: "inst-cash", label: "Paid in cash", trigger: null, link_types: ["PAID"], change: "multiply", size: 1.5, enabled: true, note: null };
const CARD = {
  id: "paid-in-cash-or-by-card",
  label: "Paid in cash or by card",
  trigger: { kind: "record", entity_type: "Payment", property: "method", values: ["cash", "card"] },
  link_types: ["PAID", "KNOWS"],
  change: "add",
  size: 0.4,
  enabled: true,
};
const CARD_FORM = { add: "set", label: CARD.label, when: "record", type: "Payment", property: "method", values: ["cash", "card"], types: ["PAID", "KNOWS"], change: "add" };

describe("an influencer written by form on the GOV.UK connection strength page", () => {
  it("CN22: step by step from the ontology's closed choices, then one proposal holding the set in force and exactly this one", async () => {
    const v = await visit("set-proposer");
    const page = await v.get(PAGE);
    expect(mainOf(page.text)).toContain(`href="${PAGE.replace(/&/g, "&amp;")}&amp;add=set"`);
    const first = await v.get(`${PAGE}&add=set`);
    expect(first.status).toBe(200);
    expect(offered(first.text, "when")).toEqual(["record", "dataset", "always"]);
    expect(words(first.text)).toContain("Label in the legend");
    const kinds = await v.get(step(PAGE, { add: "set", label: CARD.label, when: "record" }));
    expect(offered(kinds.text, "type")).toEqual(["Person", "Payment", "Vehicle"]);
    const properties = await v.get(step(PAGE, { add: "set", label: CARD.label, when: "record", type: "Payment" }));
    expect(offered(properties.text, "property")).toEqual(["method", "amount"]);
    const detail = await v.get(step(PAGE, { add: "set", label: CARD.label, when: "record", type: "Payment", property: "method" }));
    expect(offered(detail.text, "values")).toEqual(["cash", "card", "transfer"]);
    expect(offered(detail.text, "types")).toEqual(["PAID", "KNOWS", "CALLED", "SHARED_VALUE"]);
    expect(offered(detail.text, "change")).toEqual(["add", "multiply", "floor", "exclude"]);
    expect(words(detail.text)).toContain("A pair linked through a shared value");
    const last = await v.get(step(PAGE, CARD_FORM));
    expect(words(last.text)).toContain("The new version");
    expect(words(last.text)).toContain("Paid in cash: multiplies the score by 1.5 on PAID");
    expect(writesOf(v)).toEqual([]);
    const res = await v.post({ action: "add", ...CARD_FORM, size: "0.4", composition: "", rarity: "", words: "Card payments weigh more" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`${PAGE}&done=proposed`);
    expect(writesOf(v)).toEqual([
      { method: "POST", url: "/v1/strength-influencers", json: { influencers: [IN_FORCE, CARD], composition: null, rarity_measure: null, words: "Card payments weigh more" } },
    ]);
    const after = await v.get(res.headers["location"] as string);
    expect(words(after.text)).toContain("Proposed. It changes nothing until a second person who holds the right approves it.");
    expect(words(after.text)).toContain("Version 3: waiting for a second person.");
  });

  it("CN23: the same added to the case by its Author: one PUT with it in added, and the switch-offs, composition and words as read", async () => {
    const v = await visit("strength-adder");
    const page = await v.get(PAGE);
    expect(mainOf(page.text)).toContain(`href="${PAGE.replace(/&/g, "&amp;")}&amp;add=case"`);
    const last = await v.get(step(PAGE, { ...CARD_FORM, add: "case" }));
    expect(typed(last.text)).toEqual(["size"]);
    const res = await v.post({ action: "add", ...CARD_FORM, add: "case", size: "0.4" });
    expect(res.headers["location"]).toBe(`${PAGE}&done=saved`);
    const floor = { id: "case-floor", label: "Known associates", trigger: null, link_types: ["KNOWS"], change: "floor", size: 0.6, enabled: true, note: null };
    expect(writesOf(v)).toEqual([
      {
        method: "PUT",
        url: "/v1/investigations/case-strength/strength-influencers",
        json: { added: [floor, CARD], switched_off: ["shipped-calls"], composition: "client_parity", words: "Calls mislead here" },
      },
    ]);
    expect(words((await v.get(res.headers["location"] as string)).text)).toContain("This case's influencers are saved.");
  });

  it("CN24: a boost of 3, a multiplier of 0, a floor of 1.2, 21 values and 31 link types are each said in the error summary, and nothing is sent", async () => {
    const v = await visit("set-proposer");
    const cases: [Form, string][] = [
      [{ ...CARD_FORM, size: "3" }, "A boost before the curve is above 0 and at most 2"],
      [{ ...CARD_FORM, change: "multiply", size: "0" }, "A multiplier is from 0.1 to 5"],
      [{ ...CARD_FORM, change: "floor", size: "1.2" }, "At least this strong is a strength above 0 and at most 1"],
      [{ ...CARD_FORM, size: "a lot" }, "Enter the size as a number"],
      [{ ...CARD_FORM, type: "Person", property: "name", values: Array.from({ length: 21 }, (_, n) => `Name ${n}`).join("\n") }, "At most 20 values trigger one influencer"],
      [{ ...CARD_FORM, types: Array.from({ length: 31 }, (_, n) => `TYPE_${n}`) }, "At most 30 link types for one influencer"],
    ];
    for (const [form, said] of cases) {
      const res = await v.post({ action: "add", ...form, composition: "", rarity: "", words: "" });
      expect(res.status, said).toBe(400);
      expect(mainOf(res.text), said).toContain('class="govuk-error-summary"');
      expect(words(res.text), said).toContain(said);
    }
    // At the detail step too, before the last.
    const many = await v.get(step(PAGE, { ...CARD_FORM, types: Array.from({ length: 31 }, (_, n) => `TYPE_${n}`) }));
    expect(many.status).toBe(400);
    expect(words(many.text)).toContain("At most 30 link types for one influencer");
    expect(writesOf(v)).toEqual([]);
  });

  it("CN25: \"No stronger than its stored weight\" asks no size, and sends 0", async () => {
    const v = await visit("set-proposer-3");
    const exclude = { add: "set", label: "Calls in the harbour extract", when: "dataset", datasets: ["harbour-extract"], types: ["CALLED"], change: "exclude" };
    const last = await v.get(step(PAGE, exclude));
    expect(typed(last.text)).not.toContain("size");
    const res = await v.post({ action: "add", ...exclude, composition: "", rarity: "", words: "" });
    expect(res.headers["location"]).toBe(`${PAGE}&done=proposed`);
    const sent = writesOf(v)[0]?.json as { influencers: Record<string, unknown>[] };
    expect(sent.influencers.at(-1)).toEqual({
      id: "calls-in-the-harbour-extract",
      label: "Calls in the harbour extract",
      trigger: { kind: "dataset", datasets: ["harbour-extract"] },
      link_types: ["CALLED"],
      change: "exclude",
      size: 0,
      enabled: true,
    });
  });

  it("CN26: an influencer the route refuses is said against its row, in the route's words, never raw", async () => {
    const v = await visit("strength-adder-old");
    const form = { ...CARD_FORM, add: "case" };
    const res = await v.post({ action: "add", ...form, size: "0.4" }, true, OLD_PAGE);
    expect(res.status).toBe(422);
    expect(words(res.text)).toContain("A link type since removed: “OLD_LINK” is not a link type this deployment declares");
    expect(mainOf(res.text)).toMatch(/<li class="strength__refused"[^>]*>[\s\S]*A link type since removed/);
    expect(res.text).not.toContain("influencer_refused");
  });

  it("CN27: a version already waiting is said in the page's words", async () => {
    const v = await visit("set-proposer-2");
    const res = await v.post({ action: "add", ...CARD_FORM, size: "0.4", composition: "", rarity: "", words: "" });
    expect(res.headers["location"]).toBe(`${PAGE}&problem=waiting`);
    expect(words((await v.get(res.headers["location"] as string)).text)).toContain("A version is already waiting for a second person: decide it first.");
  });

  it("CN28: access control, the ontology read: a type this reader's ontology lacks is not offered, and posted by hand is the unknown path's page", async () => {
    const v = await visit("set-narrow");
    const kinds = await v.get(step(PAGE, { add: "set", label: CARD.label, when: "record" }));
    expect(offered(kinds.text, "type")).toEqual(["Person", "Payment"]);
    // The plant's source: another reader's ontology, which does hold it.
    expect(JSON.stringify(goldenOf(ROUTE, "propose", "set-proposer", "", "/v1/ontology").body)).toContain("Vehicle");
    const nothing = await v.get(NOWHERE);
    const byHand = await v.get(step(PAGE, { add: "set", label: CARD.label, when: "record", type: "Vehicle" }));
    expect(byHand.status).toBe(404);
    expect(sameFor(byHand.text, v.csrf)).toBe(sameFor(nothing.text, v.csrf));
    const posted = await v.post({ action: "add", ...CARD_FORM, type: "Vehicle", property: "colour", values: "red", size: "0.4", composition: "", rarity: "", words: "" });
    expect(posted.status).toBe(404);
    expect(sameFor(posted.text, v.csrf)).toBe(sameFor(nothing.text, v.csrf));
    expect(writesOf(v)).toEqual([]);
  });

  it("CN29: access control, the datasets offered: only those of the reader's own cases, and another posted by hand is the unknown path's page", async () => {
    const v = await visit("set-proposer-3");
    const detail = await v.get(step(PAGE, { add: "set", label: "Calls", when: "dataset" }));
    expect(offered(detail.text, "datasets")).toEqual(["harbour-extract"]);
    expect(words(detail.text)).toContain("Harbour prison extract (synthetic)");
    expect(mainOf(detail.text)).not.toContain("ledger-extract");
    const nothing = await v.get(NOWHERE);
    const posted = await v.post({ action: "add", add: "set", label: "Calls", when: "dataset", datasets: ["ledger-extract"], types: ["CALLED"], change: "exclude", composition: "", rarity: "", words: "" });
    expect(posted.status).toBe(404);
    expect(sameFor(posted.text, v.csrf)).toBe(sameFor(nothing.text, v.csrf));
    expect(writesOf(v)).toEqual([]);
  });

  it("CN30: access control, the writes: a non-holder proposing by hand is the unknown path's page; a non-Author adding by hand is the level's sentence; nothing is saved", async () => {
    const engineer = await visit("strength-engineer");
    const nothing = await engineer.get(NOWHERE);
    const proposed = await engineer.post({ action: "add", ...CARD_FORM, size: "0.4", composition: "", rarity: "", words: "" });
    expect(proposed.status).toBe(404);
    expect(sameFor(proposed.text, engineer.csrf)).toBe(sameFor(nothing.text, engineer.csrf));
    expect(writesOf(engineer)).toEqual([]);
    const page = await engineer.get(PAGE);
    expect(mainOf(page.text)).not.toContain("add=set");
    const viewer = await visit("strength-viewer");
    const viewed = await viewer.get(PAGE);
    expect(mainOf(viewed.text)).not.toContain("add=case");
    const added = await viewer.post({ action: "add", ...CARD_FORM, add: "case", size: "0.4" });
    expect(added.status).toBe(403);
    expect(words(added.text)).toContain("Only an Author of this case can change how strength is worked out in it.");
    expect(writesOf(viewer)).toEqual([]);
  });

  it("CN31: rule 8: no step has a free-text field but the label, a trigger value, the words for the approver and a size", async () => {
    const v = await visit("set-proposer");
    const allowed = new Set(["label", "values", "words", "size"]);
    const pages = [
      `${PAGE}&add=set`,
      step(PAGE, { add: "set", label: CARD.label, when: "record" }),
      step(PAGE, { add: "set", label: CARD.label, when: "record", type: "Person" }),
      step(PAGE, { add: "set", label: CARD.label, when: "record", type: "Person", property: "name" }),
      step(PAGE, { add: "set", label: CARD.label, when: "record", type: "Payment", property: "method" }),
      step(PAGE, CARD_FORM),
      step(PAGE, { add: "set", label: CARD.label, when: "always" }),
    ];
    const seen = new Set<string>();
    for (const path of pages) {
      const res = await v.get(path);
      expect(res.status, path).toBe(200);
      for (const name of typed(res.text)) {
        expect(allowed.has(name), `${path}: ${name}`).toBe(true);
        seen.add(name);
      }
    }
    expect([...seen].sort()).toEqual(["label", "size", "values", "words"]);
  });

  it("CN32: an addition without the anti-forgery token is refused, and nothing is sent", async () => {
    const v = await visit("set-proposer");
    const res = await v.post({ action: "add", ...CARD_FORM, size: "0.4", composition: "", rarity: "", words: "" }, false);
    expect(res.status).toBe(403);
    expect(writesOf(v)).toEqual([]);
  });

  it("CN33: the row: connection-strength is routed at /connection-strength", () => {
    const row = /\n  - id: connection-strength\n((?:    .*\n)+)/.exec(read(PAGES_DIR, "FUNCTIONS.yaml"))?.[1] ?? "";
    expect(row).toContain('    route: "/connection-strength"\n');
  });

  it("CN34: the keyboard's order and scripts off are walked by their own specs", () => {
    expect(read(PAGES_DIR, "test", "govuk", "keyboard", "connection-strength.spec.ts")).toContain("CNK3");
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "connection-strength.spec.ts")).toContain("CNO3");
  });
});
