/**
 * Admin › System, a section of the Admin page on the GOV.UK tree (slice AD3n; ADR-110 Amendment 1; ADR-135 decision 5; ADR-145 Amendment
 * 4 decision 7; ADR-152 decisions 5 and 12; scenario SY of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first; the owner's O-A6 (a)).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a heading of the React section missing, a key said other than Yes or No                                           -> SY1
 *  - the setting asked before the status's refusal, or the section half drawn                                         -> SY2, SY3
 *  - a component's own failure text shown (O-A6 (a))                                                                    -> SY4
 *  - the form passed on, or a value the route forbids sent                                                              -> SY5, SY6
 *  - a write by a person without the right told anything but the unknown path's page, or done without the token       -> SY7, SY8
 *  - a read asked twice, out of order, or a control that needs a script                                                -> SY9
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_SYSTEM_WORDS } from "../../server/views/adminSystemWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { ADMINISTER_SYSTEM, RAW_FAILURE, statusBody, systemConduit } from "./adminSystemConduit.js";
import type { SystemConduit, SystemConduitOptions } from "./adminSystemConduit.js";
import type * as Real from "@ospreyflow/glass-shared";
import type * as Stub from "../../server/types/glassShared.js";

// The compiled service is checked against `server/types/glassShared.d.ts`: each declaration this section uses, held to the package's own.
type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.OWNERS_MAY_BE, typeof Stub.OWNERS_MAY_BE>,
  Conforms<typeof Real.contractWords, typeof Stub.contractWords>,
  Conforms<typeof Real.convertedWords, typeof Stub.convertedWords>,
  Conforms<typeof Real.updateWords, typeof Stub.updateWords>,
  Conforms<Stub.EngineStatus, Parameters<typeof Real.contractWords>[0]>,
  Conforms<Parameters<typeof Real.contractWords>[0], Stub.EngineStatus>,
  Conforms<Stub.UpdateNotice, NonNullable<Parameters<typeof Real.updateWords>[1]>>,
] = [true, true, true, true, true, true, true];

const SECTION = "/admin?section=system";
const NOWHERE = "/nothing-is-served-here";

const conduits: SystemConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: SystemConduit;
  cookie: string;
  csrf: string;
}

async function world(options: Partial<SystemConduitOptions> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await systemConduit({ readers: [{ token, rights: rights ?? [ADMINISTER_SYSTEM] }], ...rest });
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
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const post = (w: World, fields: Record<string, string>) => request(w.app).post(SECTION).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, ...fields });
const calls = (c: SystemConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
const notFoundProblems = (a: { status: number; text: string }, b: { status: number; text: string }): string[] =>
  a.status === 404 && b.status === 404 && steady(a.text) === steady(b.text) ? [] : [`the answer (${a.status}) is not the page of a path nothing serves`];
const rowsOf = (html: string, caption: string): string[][] => {
  const table = [...mainOf(html).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)].find((t) => textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(t[1] as string)?.[1] ?? "") === caption);
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(table?.[1] ?? "")?.[1] ?? "";
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)));
};
/** O-A6 (a): a component's own failure text, anywhere in the page. */
const failureTextProblems = (html: string): string[] =>
  [RAW_FAILURE, "401 from the token endpoint"].filter((t) => html.includes(t)).map((t) => `the page shows a component's failure text: ${t}`);

describe("Admin › System (the govuk tree)", () => {
  it("SY1: each component, the models, the engines with a key said Yes or No, the version, the highest marking, the converted views", async () => {
    const res = await getAs(await world(), SECTION);
    expect(res.status).toBe(200);
    const text = textOf(mainOf(res.text));
    expect(text).toContain("Graph store: answered in 12 ms");
    expect(text).toContain("Case store: not answering");
    expect(text).toContain("Identity provider: The Conduit cannot act for people: run `ospreyflow repair-sign-in`");
    expect(rowsOf(res.text, "Models").map((r) => r[0])).toEqual(["extraction", "vision"]);
    expect(text).toContain("Anything that may not be sent runs on local-vision-synthetic.");
    const engines = rowsOf(res.text, "Engines");
    expect(engines.map((r) => r[3])).toEqual(["Yes", "No"]);
    expect(engines[1]?.[4]).toBe("Under contract (DPA-0000-synthetic)");
    expect(text).toContain("OspreyFlow v0.7.0");
    expect(text).toContain("OFFICIAL-SENSITIVE");
    expect(text).toContain("2 cases made from another became views, in 1 case of your unit.");
    expect(text).toContain("Pictures are sent to Provider Synthetic for reading.");
    // The key's column is the yes or no the route sends, and nothing else: a key-like field planted in the answer reaches nowhere.
    const planted = await getAs(await world({ status: statusBody({ engines: [{ ...((statusBody()["engines"] as Record<string, unknown>[])[1] as object), key: "sk-test-0000-synthetic" }] }) }), SECTION);
    expect(planted.text).not.toContain("sk-test-0000-synthetic");
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right names the right, where it was the 404 page.
  it("SY2: a person without the right: the status refused, the right named, and the setting not asked", async () => {
    const w = await world({ rights: ["manage_people"] });
    expect(rightRefusalProblems(await getAs(w, SECTION), ADMINISTER_SYSTEM)).toEqual([]);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/system"]);
  });

  it("SY3: the setting refused after the status: the 404 page, nothing of the section", async () => {
    const w = await world({ answers: { setting: { status: 403, body: {} } } });
    const res = await getAs(w, SECTION);
    expect(notFoundProblems(res, await getAs(w, NOWHERE))).toEqual([]);
    expect(res.text).not.toContain("Graph store");
  });

  it("SY4: a component's own failure text is nowhere on the page (O-A6 (a))", async () => {
    const res = await getAs(await world(), SECTION);
    expect(failureTextProblems(res.text)).toEqual([]);
    // Planted: the text drawn beside "not answering" is found by the same check.
    expect(failureTextProblems(res.text.replace("not answering", `not answering: ${RAW_FAILURE}`))).not.toEqual([]);
  });

  it("SY5: People only is one PUT of exactly the setting, then a 303 and a banner said once", async () => {
    const w = await world();
    const sent = await post(w, { action: "owners", owners_may_be: "people_only" });
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(SECTION);
    const writes = w.conduit.calls.filter((c) => c.method === "PUT");
    expect(writes.map((c) => `${c.url} ${c.body}`)).toEqual(['/v1/admin/settings/dataset-owners {"owners_may_be":"people_only"}']);
    const after = await getAs(w, SECTION);
    expect(textOf(mainOf(after.text))).toContain("Dataset owners may now be: people only.");
    expect(mainOf(after.text)).toMatch(/value="people_only" checked/);
    expect(textOf(mainOf((await getAs(w, SECTION)).text))).not.toContain("Dataset owners may now be");
  });

  it("SY6: a value not of the three is refused on the page and nothing is sent", async () => {
    const w = await world();
    for (const value of ["everyone", "", "PEOPLE_ONLY"]) {
      const sent = await post(w, { action: "owners", owners_may_be: value });
      expect(sent.status, value).toBe(422);
      expect(textOf(mainOf(sent.text))).toContain(ADMIN_SYSTEM_WORDS.ownersWrong);
    }
    expect(w.conduit.calls.filter((c) => c.method === "PUT")).toEqual([]);
    // The Conduit's own 422 (the brief: "A 422 in words") is the same words, never the 502 page (catch-up, 29 November 2026).
    const v = await world({ answers: { save: { status: 422, body: { detail: [{ type: "literal_error", loc: ["body", "owners_may_be"] }] } } } });
    const refused = await post(v, { action: "owners", owners_may_be: "people_only" });
    expect(refused.status).toBe(422);
    expect(textOf(mainOf(refused.text))).toContain(ADMIN_SYSTEM_WORDS.ownersWrong);
    expect(textOf(mainOf(refused.text))).not.toContain(ADMIN_SYSTEM_WORDS.notDone);
  });

  it("SY7: the write by a person without the right names the right", async () => {
    const w = await world({ rights: ["operate_schedules"] });
    expect(rightRefusalProblems(await post(w, { action: "owners", owners_may_be: "people_only" }), ADMINISTER_SYSTEM)).toEqual([]);
  });

  it("SY8: no anti-forgery token sends nothing; a post naming no write is the 404 page", async () => {
    const w = await world();
    const bare = await request(w.app).post(SECTION).set("Cookie", w.cookie).type("form").send({ action: "owners", owners_may_be: "people_only" });
    expect(bare.status).toBe(403);
    expect(notFoundProblems(await post(w, { action: "keys", owners_may_be: "people_only" }), await getAs(w, NOWHERE))).toEqual([]);
    expect(w.conduit.calls.filter((c) => c.method === "PUT")).toEqual([]);
  });

  it("SY9: one render reads the status, then the setting, then the rights; Ask again is a link; the form is plain", async () => {
    const w = await world();
    const res = await getAs(w, SECTION);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/system", "GET /v1/admin/settings/dataset-owners", "GET /v1/me/rights", ...FRAME_READS]);
    expect(mainOf(res.text)).toMatch(/<a href="\/admin\?section=system">Ask again<\/a>/);
    const forms = [...mainOf(res.text).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)];
    expect(forms.length).toBe(1);
    expect(forms[0]?.[1]).toMatch(/method="post" action="\/admin\?section=system"/);
    expect(forms[0]?.[2]).toMatch(/^\s*<input type="hidden" name="_csrf" value="[^"]+">/);
    expect(strip(res.text)).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
    // A failure: a 5xx or a body the page cannot draw says it could not be read (502), with no part of the section.
    for (const answers of [{ status: { status: 500, body: {} } }, { status: { status: 200, body: { components: "x" } } }, { setting: { status: 200, body: { owners_may_be: "anyone" } } }]) {
      const failed = await getAs(await world({ answers }), SECTION);
      expect(failed.status, JSON.stringify(answers)).toBe(502);
      expect(textOf(mainOf(failed.text))).toContain(ADMIN_SYSTEM_WORDS.unreadable);
    }
  });
});
