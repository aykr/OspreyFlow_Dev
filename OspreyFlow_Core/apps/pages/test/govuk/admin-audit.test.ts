/**
 * Admin › Audit, read-only, a section of the Admin page on the GOV.UK tree (slice AD3v; ADR-145 decision 10; ADR-152 decisions 5 and 12;
 * scenario AU of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). Three records, filtered by a plain `GET` form and paged by links,
 * read as the person; every read is the Conduit's to decide and to audit. Synthetic throughout (rule 9).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a page of entries cut, or paged wrongly                                                                           -> AU1
 *  - the form drawn, or anything drawn, before the Conduit's refusal of the stream                                     -> AU2
 *  - the rule audit's plain-string 403 shown                                                                           -> AU3
 *  - the engines' history drawn without its right                                                                      -> AU4
 *  - the filters sent other than as React's query builds them ("To" the whole day)                                      -> AU5
 *  - the Conduit's 422 said as the 502 page                                                                            -> AU6
 *  - a withheld entry's words or its count drawn                                                                        -> AU7
 *  - the record's note dropped                                                                                         -> AU8
 *  - an entry's words drawn other than as React draws them                                                             -> AU9
 *  - an offset that is no number sent on                                                                               -> AU10
 *  - more than one read for a page                                                                                     -> AU11
 *  - a control needing a script                                                                                        -> AU12
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_AUDIT_WORDS } from "../../server/views/adminAuditWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { MANAGE_MODELS, READ_AUDIT, READ_RULE_AUDIT, STREAM_NOTE, auditConduit, streamEntries } from "./adminAuditConduit.js";
import type { AuditConduit, Canned, Reader } from "./adminAuditConduit.js";
import type * as Real from "@ospreyflow/glass-shared";
import type * as Stub from "../../server/types/glassShared.js";

type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.AUDIT_KINDS, typeof Stub.AUDIT_KINDS>,
  Conforms<typeof Real.AUDIT_RECORDS, typeof Stub.AUDIT_RECORDS>,
  Conforms<typeof Real.AUDIT_KIND_LABEL, typeof Stub.AUDIT_KIND_LABEL>,
  Conforms<typeof Real.actionWords, typeof Stub.actionWords>,
  Conforms<typeof Real.auditQueryOf, typeof Stub.auditQueryOf>,
] = [true, true, true, true, true];

const SECTION = "/admin?section=audit";
const NOWHERE = "/nothing-is-served-here";

const conduits: AuditConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: AuditConduit;
  cookie: string;
}

async function world(options: { reader?: Omit<Reader, "token">; answer?: Canned; stream?: Record<string, unknown>[] } = {}): Promise<World> {
  const token = bearer();
  const conduit = await auditConduit({ readers: [{ token, ...(options.reader ?? { rights: [READ_AUDIT] }) }], ...(options.answer ? { answer: options.answer } : {}), ...(options.stream ? { stream: options.stream } : {}) });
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
function rowsOf(html: string): string[][] {
  const table = /<table\b[^>]*>([\s\S]*?)<\/table>/.exec(mainOf(html))?.[1] ?? "";
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? "";
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)));
}
const linksOf = (html: string): Record<string, string> =>
  Object.fromEntries([...mainOf(html).matchAll(/<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [textOf(m[2] as string), (m[1] as string).replace(/&amp;/g, "&")]));
const asked = (c: AuditConduit): string[] => c.calls.filter((call) => call.startsWith("GET /v1/admin/audit"));

describe("Admin › Audit (the govuk tree)", () => {
  it("AU1: the stream is paged by 50, newest first, with the total; Newer and Older carry the filters; nothing is cut", async () => {
    const w = await world();
    const first = await getAs(w, SECTION);
    expect(first.status).toBe(200);
    expect(rowsOf(first.text).length).toBe(50);
    expect(textOf(mainOf(first.text))).toContain(ADMIN_AUDIT_WORDS.shown(1, 50, 120));
    expect(linksOf(first.text)[ADMIN_AUDIT_WORDS.newer]).toBeUndefined();
    expect(linksOf(first.text)[ADMIN_AUDIT_WORDS.older]).toBe(`${SECTION}&record=case_and_admin&offset=50`);
    const second = await getAs(w, `${SECTION}&record=case_and_admin&offset=50`);
    expect(textOf(mainOf(second.text))).toContain(ADMIN_AUDIT_WORDS.shown(51, 100, 120));
    expect(linksOf(second.text)[ADMIN_AUDIT_WORDS.newer]).toBe(`${SECTION}&record=case_and_admin&offset=0`);
    expect(linksOf(second.text)[ADMIN_AUDIT_WORDS.older]).toBe(`${SECTION}&record=case_and_admin&offset=100`);
    const third = await getAs(w, `${SECTION}&record=case_and_admin&offset=100`);
    expect(rowsOf(third.text).length).toBe(20);
    expect(textOf(mainOf(third.text))).toContain(ADMIN_AUDIT_WORDS.shown(101, 120, 120));
    expect(linksOf(third.text)[ADMIN_AUDIT_WORDS.older]).toBeUndefined();
    // A filter goes with the links.
    const filtered = await getAs(w, `${SECTION}&record=case_and_admin&kind=assertions`);
    expect(linksOf(filtered.text)[ADMIN_AUDIT_WORDS.newer]).toBeUndefined();
    const none = await getAs(await world({ stream: [] }), SECTION);
    expect(textOf(mainOf(none.text))).toContain(ADMIN_AUDIT_WORDS.noEntries);
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right names the right, where it was the 404 page.
  it("AU2: a person without the right to read the audit: the stream refused, the right named, nothing drawn, nothing more asked", async () => {
    const w = await world({ reader: { rights: ["administer_system"] } });
    expect(rightRefusalProblems(await getAs(w, SECTION), READ_AUDIT)).toEqual([]);
    expect(w.conduit.calls).toEqual(["GET /v1/admin/audit?offset=0&limit=50"]);
  });

  it("AU3: the rule audit for a reader without the administrator's role is the 404 page, never the Conduit's plain words", async () => {
    const w = await world({ reader: { rights: [READ_AUDIT, READ_RULE_AUDIT] } });
    const res = await getAs(w, `${SECTION}&record=rules&case=case-orders`);
    expect(notFoundProblems(res, await getAs(w, NOWHERE))).toEqual([]);
    expect(res.text).not.toContain("principal lacks required role");
    // With the role, the case's rule audit; a case the reader may not read is the 404 page too.
    const a = await world({ reader: { rights: [READ_AUDIT, READ_RULE_AUDIT], admin: true } });
    const served = await getAs(a, `${SECTION}&record=rules&case=case-orders`);
    expect(served.status).toBe(200);
    expect(rowsOf(served.text).length).toBeGreaterThan(0);
    expect(notFoundProblems(await getAs(a, `${SECTION}&record=rules&case=case-other`), await getAs(a, NOWHERE))).toEqual([]);
    // The rule audit with no case: said on the page, nothing asked (React's own words).
    a.conduit.calls.splice(0);
    const noCase = await getAs(a, `${SECTION}&record=rules`);
    expect(noCase.status).toBe(422);
    expect(textOf(mainOf(noCase.text))).toContain(ADMIN_AUDIT_WORDS.caseRequired);
    expect(asked(a.conduit)).toEqual([]);
  });

  it("AU4: the engines' history without the right to manage models names that right; with it, its note", async () => {
    const w = await world({ reader: { rights: [READ_AUDIT] } });
    expect(rightRefusalProblems(await getAs(w, `${SECTION}&record=models`), MANAGE_MODELS)).toEqual([]);
    const m = await world({ reader: { rights: [READ_AUDIT, MANAGE_MODELS] } });
    const res = await getAs(m, `${SECTION}&record=models`);
    expect(res.status).toBe(200);
    expect(textOf(mainOf(res.text))).toContain("Engines are the deployment's, so their history is not a unit's.");
  });

  it("AU5: the filters are sent as React's query builds them: From from midnight UTC, To the whole day, the person by name", async () => {
    const w = await world();
    await getAs(w, `${SECTION}&record=case_and_admin&kind=assertions&person=Ada%20Synthetic&case=case-orders&dataset=orders-synthetic&from=2026-11-01&to=2026-11-28&offset=0`);
    expect(asked(w.conduit)).toEqual([
      "GET /v1/admin/audit?kind=assertions&who=Ada+Synthetic&case=case-orders&dataset=orders-synthetic&since=2026-11-01T00%3A00%3A00.000Z&until=2026-11-29T00%3A00%3A00.000Z&offset=0&limit=50",
    ]);
    // The rule audit takes no kind or dataset; the engines' history takes no case either.
    const r = await world({ reader: { rights: [READ_AUDIT, MANAGE_MODELS] } });
    await getAs(r, `${SECTION}&record=models&kind=assertions&case=case-orders&dataset=orders-synthetic`);
    expect(asked(r.conduit)).toEqual(["GET /v1/admin/audit/models?offset=0&limit=50"]);
    // The form draws what was asked, and offers the people the page sent, by name.
    const form = await getAs(w, `${SECTION}&record=case_and_admin&person=Ben%20Synthetic`);
    // 0.7.5 batch 5: a short list of people is radios (REQ-006), the one asked for chosen.
    expect(mainOf(form.text)).toMatch(/<input[^>]*name="person"[^>]*value="Ben Synthetic"[^>]*checked/);
    expect(mainOf(form.text)).toMatch(/<form method="get" action="\/admin">/);
  });

  it("AU6: an unknown kind is the Conduit's 422 said on the kind field, never the 502 page", async () => {
    const w = await world();
    const res = await getAs(w, `${SECTION}&record=case_and_admin&kind=orders`);
    expect(res.status).toBe(422);
    expect(textOf(mainOf(res.text))).toContain("'orders' is not a kind of this record");
    expect(mainOf(res.text)).toContain('id="kind-error"');
    expect(textOf(mainOf(res.text))).not.toContain(ADMIN_AUDIT_WORDS.unreadable);
  });

  it("AU7: an entry whose words are withheld says so, and no count is drawn", async () => {
    const res = await getAs(await world(), SECTION);
    const rows = rowsOf(res.text);
    expect(rows[1]?.[5]).toBe("Withheld: your own read of this record would not show them");
    expect(rows[1]?.join(" ")).not.toContain("7");
  });

  it("AU8: the record's note is said above the table", async () => {
    const res = await getAs(await world(), SECTION);
    const main = mainOf(res.text);
    expect(textOf(main)).toContain(STREAM_NOTE);
    expect(main.indexOf(STREAM_NOTE)).toBeLessThan(main.indexOf("<table"));
  });

  it("AU9: each entry is drawn as React draws it: when, who, what in words, the kind in words, the case by name, its words", async () => {
    const res = await getAs(await world(), SECTION);
    const rows = rowsOf(res.text);
    expect(rows[0]).toEqual(["28 Nov 2026 12:00 UTC", "Ada Synthetic", "load orders", "Load or promotion", "—", "rows: 40; dataset: orders-synthetic"]);
    expect(rows[1]?.slice(1, 5)).toEqual(["Ben Synthetic", "assert supplier", "Analyst assertion", "Late deliveries (synthetic)"]);
    // A withheld entry's detail is never drawn, even if the Conduit were to send one.
    const planted = streamEntries();
    planted[1] = { ...planted[1], detail: { secret_note: "withheld-words-synthetic" } };
    const shown = await getAs(await world({ stream: planted }), SECTION);
    expect(shown.text).not.toContain("withheld-words-synthetic");
  });

  it("AU10: an offset that is no whole number, a record not of the three, or a filter given twice is the 404 page, nothing asked", async () => {
    const w = await world();
    for (const path of [`${SECTION}&offset=-1`, `${SECTION}&offset=ten`, `${SECTION}&offset=1.5`, `${SECTION}&record=everything`, `${SECTION}&kind=types&kind=datasets`, `${SECTION}&limit=500`]) {
      w.conduit.calls.splice(0);
      expect(notFoundProblems(await getAs(w, path), await getAs(w, NOWHERE)), path).toEqual([]);
      expect(asked(w.conduit), path).toEqual([]);
    }
    const bad = await getAs(w, `${SECTION}&from=2026-13-40`);
    expect(bad.status).toBe(422);
    expect(textOf(mainOf(bad.text))).toContain(ADMIN_AUDIT_WORDS.dateWrong);
  });

  it("AU11: one page is one read of the record, then the rights", async () => {
    const w = await world();
    await getAs(w, SECTION);
    expect(w.conduit.calls).toEqual(["GET /v1/admin/audit?offset=0&limit=50", "GET /v1/me/rights", ...FRAME_READS]);
  });

  it("AU12: the filters are a plain GET form with a submit button, and paging is links: no script, no handler, no inline style", async () => {
    const res = await getAs(await world(), SECTION);
    expect(strip(res.text)).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
    expect(mainOf(res.text)).toMatch(/<button type="submit"[^>]*>/);
    expect(mainOf(res.text)).not.toMatch(/method="post"/);
    expect(mainOf(res.text)).toContain('<input type="hidden" name="section" value="audit">');
  });
});
