/**
 * The account page on the GOV.UK tree (slice SI1; FUNCTIONS row `sign-in-session`; scenario SG, SG1 to SG7): `GET /account` draws the
 * person's name, clearance, unit, the handling codes they may receive and their roles from one `GET /v1/me`, as the person.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a role said by its id, or the list not the route's                          -> SG1
 *  - the read not the person's, or the browser's headers passed on               -> SG2 (access control)
 *  - the page served before the session                                          -> SG3 (access control)
 *  - a partial list on a refusal or a body that is not the route's              -> SG4
 *  - the person's id (the identity provider's subject) drawn                     -> SG5
 *  - the header's link missing from a page, or not before the sign-out              -> SG6
 *  - a control needing a script                                                  -> SG7
 *
 * The fixture Conduit models the real `GET /v1/me` (`services/api/app.py`'s `me_route`, `MeResponse`): any signed-in person, no right;
 * no bearer, or one it does not know, is 401; another path is 404; another method 405 (rule 15: it refuses what the real one refuses).
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { accountPage } from "../../server/account.js";
import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ACCOUNT_WORDS, roleSaid } from "../../server/views/accountWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const SUBJECT = "sub-0000-synthetic-subject";

interface MeConduit {
  url: string;
  calls: { method: string; url: string; headers: IncomingHttpHeaders }[];
  stop(): Promise<void>;
}

async function meConduit(token: string, answer: () => { status: number; body: unknown } | "hang"): Promise<MeConduit> {
  const calls: MeConduit["calls"] = [];
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    calls.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers });
    const send = (status: number, body: unknown): void => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.url !== "/v1/me") return send(404, { detail: "Not Found" });
    if (req.method !== "GET") return send(405, { detail: "Method Not Allowed" });
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { detail: "Not authenticated" });
    const said = answer();
    if (said === "hang") return void req.socket.destroy();
    send(said.status, said.body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}`, calls, stop: () => new Promise((resolve) => server.close(() => resolve())) };
}

const ME = {
  id: SUBJECT,
  clearance: "OFFICIAL-SENSITIVE",
  org_unit: "unit-harbour",
  roles: ["analyst", "role:01J9ZX3K-synthetic"],
  receivable_handling_codes: ["P", "C"],
};

const conduits: MeConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: MeConduit;
  cookie: string;
  csrf: string;
}

async function world(answer: () => { status: number; body: unknown } | "hang" = () => ({ status: 200, body: ME }), tokenSeen?: string): Promise<World> {
  const token = bearer();
  const conduit = await meConduit(tokenSeen ?? token, answer);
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
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text) };
}

const get = (w: World, path = "/account") => request(w.app).get(path).set("Cookie", w.cookie);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? "";
const rowsOf = (html: string): [string, string][] =>
  // 0.7.5 batch 5: the pack's summary list puts white space between a row's key and its value.
  [...mainOf(html).matchAll(/<dt class="govuk-summary-list__key">([\s\S]*?)<\/dt>\s*<dd class="govuk-summary-list__value">([\s\S]*?)<\/dd>/g)].map((m) => [textOf(m[1] as string), textOf(m[2] as string)]);
function stops(html: string): string[] {
  return [...strip(html).matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/g)].filter((m) => m[1] !== "a" || /\shref=/.test(m[2] as string)).map((m) => `${m[1]}: ${textOf(m[3] ?? "")}`);
}

describe("the account page", () => {
  it("SG1: the summary list: name, clearance, unit, the codes and the roles, a custom role said as A custom role", async () => {
    const w = await world();
    const res = await get(w);
    expect(res.status).toBe(200);
    expect(rowsOf(res.text)).toEqual([
      ["Name", "Alex Example"],
      ["Clearance", "OFFICIAL-SENSITIVE"],
      ["Unit", "unit-harbour"],
      ["Handling codes you may receive", "P, C"],
      ["Roles", `${roleSaid("analyst")}, A custom role`],
    ]);
    expect(roleSaid("analyst")).not.toBe("analyst");
    expect(res.text).not.toContain("role:01J9ZX3K-synthetic");
    expect(res.text).not.toContain("01J9ZX3K");
    expect(accountPage).toMatchObject({ id: "sign-in-session", path: "/account", methods: ["GET"], trees: ["govuk"] });
    // Planted: a role said by its id.
    expect(roleSaid("role:abc")).toBe(ACCOUNT_WORDS.customRole);
    expect(roleSaid("not-a-role")).toBe(ACCOUNT_WORDS.otherRole);
  });

  it("SG2: access control: one GET /v1/me with the person's bearer, and nothing of the browser's", async () => {
    const w = await world();
    await get(w).set("Origin", "https://browser.example.test").set("Referer", "https://browser.example.test/x").set("X-CSRF-Token", w.csrf).set("X-Forwarded-For", "203.0.113.7");
    // The page's one read, then the frame's two (the places' rights, HM2; the marking scheme, SB2), each as the person.
    expect(w.conduit.calls.map((c) => `${c.method} ${c.url}`)).toEqual(["GET /v1/me", ...FRAME_READS]);
    const allowed = new Set(["authorization", "accept", "host", "connection", "user-agent", "accept-language", "accept-encoding", "sec-fetch-mode"]);
    for (const call of w.conduit.calls) {
      for (const header of Object.keys(call.headers)) expect(allowed.has(header), header).toBe(true);
      expect(call.headers["cookie"]).toBeUndefined();
    }
    // Planted: the fixture refuses a bearer it does not know, so a page that sent anyone else's would not draw the list.
    const other = await world(() => ({ status: 200, body: ME }), "a-bearer-of-someone-else");
    const refused = await get(other);
    expect(refused.status).toBe(401);
    expect(rowsOf(refused.text)).toEqual([]);
  });

  it("SG3: access control: unsigned, /account sends the request to sign-in and asks nothing", async () => {
    const w = await world();
    const res = await request(w.app).get("/account");
    expect(res.status).toBe(302);
    expect(res.headers["location"]).toBe("/session/sign-in");
    expect(textOf(res.text)).not.toContain("Clearance");
    expect(w.conduit.calls).toEqual([]);
  });

  it("SG4: a 401 is the session's words; a 5xx, an answer that never comes or a body without clearance is the could-not-be-read page, a 502", async () => {
    const ended = await get(await world(() => ({ status: 401, body: { detail: "Not authenticated" } })));
    expect(ended.status).toBe(401);
    expect(textOf(mainOf(ended.text))).toContain(ACCOUNT_WORDS.ended.message);
    expect(rowsOf(ended.text)).toEqual([]);
    for (const answer of [() => ({ status: 500, body: { detail: "boom" } }), () => ({ status: 200, body: { ...ME, clearance: undefined } }), () => "hang" as const]) {
      const res = await get(await world(answer));
      expect(res.status).toBe(502);
      expect(textOf(mainOf(res.text))).toContain(ACCOUNT_WORDS.unreadable.message);
      expect(rowsOf(res.text)).toEqual([]);
      expect(res.text).not.toContain("boom");
    }
  });

  it("SG5: the person's id, the identity provider's subject, is nowhere in the page", async () => {
    const res = await get(await world());
    expect(res.status).toBe(200);
    expect(res.text).not.toContain(SUBJECT);
  });

  it("SG6: every page's header links Your account, before the sign-out (the sketches' order, R79 point 1)", async () => {
    const w = await world();
    for (const path of ["/help", "/account", "/accessibility-statement"]) {
      const all = stops((await get(w, path)).text);
      const at = all.indexOf("button: Sign out");
      expect(at, path).toBeGreaterThan(-1);
      expect(all[at - 1], path).toBe("a: Your account");
    }
    const html = strip((await get(w, "/help")).text);
    expect(/<a class="govuk-service-navigation__link app-account__link" href="\/account">Your account<\/a>/.test(html)).toBe(true);
  });

  it("SG7: the page needs no script and holds no control of its own; it answers GET alone", async () => {
    const w = await world();
    const res = await get(w);
    expect(mainOf(res.text)).not.toMatch(/<script|<form|<button|<input|\son[a-z]+=/i);
    for (const method of ["post", "put", "patch", "delete"] as const) {
      const sent = await request(w.app)[method]("/account").set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf });
      expect(sent.status, method).toBe(404);
    }
  });
});
