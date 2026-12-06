/**
 * Admin › Grading scheme, read-only, a section of the Admin page on the GOV.UK tree (slice AD3u; ADR-145 decision 12; ADR-143 decision 11
 * and Amendment 6; ADR-152 decisions 5 and 12; scenario GD of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - grades drawn in any order but the scheme's                                                                         -> GD1
 *  - the command not the exact text, or a button that needs a script drawn                                              -> GD2
 *  - the page making a rule the Conduit does not make, or the side navigation offering the section to a non-holder      -> GD3
 *  - the scheme asked or drawn before the session is checked                                                            -> GD4
 *  - a table drawn from a failed or partial read                                                                        -> GD5
 *  - a script or a handler                                                                                              -> GD6
 */
import { withService } from "../../server/serviceName.js";
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_GRADING_WORDS } from "../../server/views/adminGradingWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { ADMINISTER_SYSTEM, gradingConduit, schemeBody } from "./adminGradingConduit.js";
import type { Canned, GradingConduit } from "./adminGradingConduit.js";
import type * as Real from "@ospreyflow/glass-shared";
import type * as Stub from "../../server/types/glassShared.js";

type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [Conforms<typeof Real.GRADING_COMMAND, typeof Stub.GRADING_COMMAND>, Conforms<typeof Real.GRADING_PARTS, typeof Stub.GRADING_PARTS>] = [true, true];

const SECTION = "/admin?section=grading-scheme";
const NOWHERE = "/nothing-is-served-here";
const COMMAND = "ospreyflow grading change --to <scheme> --mapping <file> --dry-run";

const conduits: GradingConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: GradingConduit;
  cookie: string;
}

async function world(options: { rights?: string[]; scheme?: Canned; signIn?: boolean } = {}): Promise<World> {
  const token = bearer();
  const conduit = await gradingConduit({ readers: [{ token, rights: options.rights ?? [ADMINISTER_SYSTEM] }], ...(options.scheme ? { scheme: options.scheme } : {}) });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  let cookie = "";
  if (options.signIn !== false) {
    cookie = cookieFrom(await request(app).get("/session/sign-in"));
    await request(app).get("/").set("Cookie", cookie);
  }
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

describe("Admin › Grading scheme (the govuk tree)", () => {
  it("GD1: each part's grades in the order the scheme sends them, never sorted", async () => {
    const w = await world();
    const res = await getAs(w, SECTION);
    expect(res.status).toBe(200);
    expect(rowsOf(res.text)).toEqual([
      ["Source", "A, B, C, D, E"],
      ["Intelligence", "1, 2, 3, 4, 5"],
      ["Handling", "P, C, H, M, L"],
    ]);
    expect(textOf(mainOf(res.text))).toContain(withService(ADMIN_GRADING_WORDS.lede("5x5x5"), "OspreyFlow"));
    expect(w.conduit.calls).toEqual(["GET /v1/grading-scheme", "GET /v1/me/rights", ...FRAME_READS]);
  });

  it("GD2: the command is the exact text in a code element, with no button", async () => {
    const res = await getAs(await world(), SECTION);
    const main = mainOf(res.text);
    expect(textOf(/<code\b[^>]*>([\s\S]*?)<\/code>/.exec(main)?.[1] ?? "")).toBe(COMMAND);
    expect(main).not.toMatch(/<(form|input|button|select|textarea)\b/);
    expect(textOf(main)).toContain(withService(ADMIN_GRADING_WORDS.changeNote, "OspreyFlow"));
  });

  it("GD3: the Conduit serves the scheme to any signed-in person, and the page adds no rule; the side navigation offers it to a holder only", async () => {
    const other = await world({ rights: ["manage_geospatial"] });
    const res = await getAs(other, SECTION);
    expect(res.status).toBe(200);
    expect(rowsOf(res.text).length).toBe(3);
    expect(res.text).not.toContain('href="/admin?section=grading-scheme"');
    const holder = await getAs(await world(), SECTION);
    // The Admin frame (the 6 December prototype): the section's own page, its group's caption over its heading.
    expect(holder.text).toMatch(/<span class="govuk-caption-m">People and access<\/span>\s*<h1>Grading scheme<\/h1>/);
  });

  it("GD4: with no session, the sign-in redirect, and nothing is asked", async () => {
    const w = await world({ signIn: false });
    const res = await request(w.app).get(SECTION);
    expect(res.status).toBeGreaterThanOrEqual(300);
    expect(res.status).toBeLessThan(400);
    expect(w.conduit.calls).toEqual([]);
  });

  it("GD5: a failed read, or a body without a part, is the sentence and a 502, with no table", async () => {
    for (const scheme of [{ status: 500, body: {} }, { status: 200, body: { scheme: "5x5x5", source: ["A"], intelligence: ["1"] } }, { status: 200, body: schemeBody({ handling: "P" }) }]) {
      const res = await getAs(await world({ scheme }), SECTION);
      expect(res.status, JSON.stringify(scheme)).toBe(502);
      expect(textOf(mainOf(res.text))).toContain(ADMIN_GRADING_WORDS.unreadable);
      expect(mainOf(res.text)).not.toContain("<table");
    }
    // A refusal is the page of a path nothing serves; a query the section does not take, too.
    const r = await world({ scheme: { status: 403, body: {} } });
    expect(notFoundProblems(await getAs(r, SECTION), await getAs(r, NOWHERE))).toEqual([]);
    const w = await world();
    expect(notFoundProblems(await getAs(w, `${SECTION}&part=source`), await getAs(w, NOWHERE))).toEqual([]);
  });

  it("GD6: no script but the data block, no handler, no inline style; a POST is the page of a path nothing serves", async () => {
    const w = await world();
    const res = await getAs(w, SECTION);
    expect(strip(res.text)).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
    const home = await request(w.app).get("/").set("Cookie", w.cookie);
    const csrf = /name="_csrf" value="([^"]+)"/.exec(home.text)?.[1] ?? "";
    const posted = await request(w.app).post(SECTION).set("Cookie", w.cookie).type("form").send({ _csrf: csrf });
    expect(notFoundProblems(posted, await getAs(w, NOWHERE))).toEqual([]);
  });
});
