/**
 * Admin › Models: an engine's key set, rotated and removed on the GOV.UK tree (slice AD3p1; ADR-135 and its amendments; ADR-152 decisions
 * 5 and 12; scenario MO, rows MO9 to MO19, of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first; the owner's key rules: write-only, sent
 * once and never shown back, replace and remove and never reveal, audited without the key, only a holder of the right; and his O-A7 (a)).
 *
 * The new key path: one password field, never pre-filled, posted as a plain form; the form body read by the service's own 16 KB reader
 * and the anti-forgery check run first; the key sent once, as the Conduit's own JSON body `{"key": …}`, and kept nowhere. The proof is the
 * real service for the GOV.UK tree over a fixture Conduit that refuses what the real routes refuse and records every body it receives
 * (`adminModelsConduit.ts`), with a session store whose every write is kept for reading (a Valkey double) and every log line caught.
 * The key is synthetic and plainly fake (rule 9).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the engine page or its form drawn for a person the Conduit refuses, or for an engine it does not list               -> MO9
 *  - the key sent with anything but itself, in the address, twice, or the answer not a 303                              -> MO10
 *  - the key in a response, a header, a session record, a log line or any other call                                    -> MO11
 *  - a refusal's form drawn again holding the key, or its words not said                                                -> MO12
 *  - the gateway's 502 said as the 502 page, the key's loss not said                                                    -> MO13
 *  - the key removed on the first press, or with a body                                                                 -> MO14
 *  - an over-long key sent on, or echoed                                                                                -> MO15
 *  - the field holding a value, or a browser left to fill or keep it                                                    -> MO16
 *  - a write by a person without the right sent on, or told anything but the unknown path's page                        -> MO17
 *  - a write without the anti-forgery token carried out, or the key logged on the way                                   -> MO18
 *  - a form needing a script                                                                                            -> MO19
 */
import type { Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { ValkeySessionStore } from "../../server/sessionStore.js";
import type { ValkeyClient } from "../../server/sessionStore.js";
import { ADMIN_MODELS_WORDS } from "../../server/views/adminModelsWords.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { fieldOf } from "../batch5/support/read.js";
import { KEY_BODY_REFUSED, KEY_HAS_SPACES, KEY_LOST_502, MANAGE_MODELS, keylessSet, modelsConduit, refusedBy, viewBody } from "./adminModelsConduit.js";
import type { ModelsConduit, ModelsConduitOptions } from "./adminModelsConduit.js";

const SECTION = "/admin?section=models";
const ALPHA = `${SECTION}&engine=pr-alpha`;
const BETA = `${SECTION}&engine=pr-beta`;
const BEDROCK = `${SECTION}&engine=pr-bedrock`;
const SET_BETA = `${BETA}&action=key`;
const SET_ALPHA = `${ALPHA}&action=key`;
const REMOVE_ALPHA = `${ALPHA}&action=remove-key`;
const NOWHERE = "/nothing-is-served-here";
/** Synthetic and plainly fake: no provider issues a key of this shape. */
const KEY = "sk-test-0000-synthetic";

const conduits: ModelsConduit[] = [];
let consoled: string[] = [];
beforeEach(() => {
  consoled = [];
  for (const method of ["log", "error", "warn", "info", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void consoled.push(args.map(String).join(" ")));
  }
});
afterEach(async () => {
  vi.restoreAllMocks();
  while (conduits.length > 0) await conduits.pop()?.stop();
});

/** A Valkey double that keeps every value ever written, not only the last, so that a key held for one request is still found. */
function valkeyDouble(): ValkeyClient & { written: string[] } {
  const data = new Map<string, string>();
  const written: string[] = [];
  const client = {
    written,
    async set(key: string, value: string): Promise<"OK" | null> {
      written.push(`${key} ${value}`);
      data.set(key, value);
      return "OK";
    },
    async get(key: string): Promise<string | null> {
      return data.get(key) ?? null;
    },
    async expire(key: string): Promise<number> {
      return data.has(key) ? 1 : 0;
    },
    async del(...keys: string[]): Promise<number> {
      let n = 0;
      for (const key of keys) if (data.delete(key)) n += 1;
      return n;
    },
    async getdel(key: string): Promise<string | null> {
      const value = data.get(key) ?? null;
      data.delete(key);
      return value;
    },
  };
  return client as ValkeyClient & { written: string[] };
}

interface World {
  app: Express;
  conduit: ModelsConduit;
  cookie: string;
  csrf: string;
  valkey: ValkeyClient & { written: string[] };
  logged: string[];
  answers: { status: number; headers: Record<string, unknown>; text: string }[];
}

async function world(options: Partial<ModelsConduitOptions> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await modelsConduit({ readers: [{ token, rights: rights ?? [MANAGE_MODELS] }], ...rest });
  conduits.push(conduit);
  const valkey = valkeyDouble();
  const logged: string[] = [];
  const app = createApp({
    store: new ValkeySessionStore(valkey),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    log: (message: string) => void logged.push(message),
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text), valkey, logged, answers: [] };
}

const kept = <T extends { status: number; headers: Record<string, unknown>; text: string }>(w: World, res: T): T => {
  w.answers.push({ status: res.status, headers: res.headers, text: res.text ?? "" });
  return res;
};
const getAs = async (w: World, path: string) => kept(w, await request(w.app).get(path).set("Cookie", w.cookie));
const post = async (w: World, path: string, fields: Record<string, string>, csrf: string | null = w.csrf) =>
  kept(w, await request(w.app).post(path).set("Cookie", w.cookie).type("form").send(csrf === null ? fields : { _csrf: csrf, ...fields }));
const calls = (c: ModelsConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const writes = (c: ModelsConduit): string[] => c.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.url} ${call.body}`);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
const notFoundProblems = (a: { status: number; text: string }, b: { status: number; text: string }): string[] =>
  a.status === 404 && b.status === 404 && steady(a.text) === steady(b.text) ? [] : [`the answer (${a.status}) is not the page of a path nothing serves`];

/** Every form in the main landmark: its method, its action, its fields' names and its inputs' own tags. */
const formsOf = (html: string): { method: string; action: string; fields: string[]; inputs: string[] }[] =>
  [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map((f) => ({
    method: /method="([^"]*)"/.exec(f[1] as string)?.[1] ?? "",
    action: (/action="([^"]*)"/.exec(f[1] as string)?.[1] ?? "").replace(/&amp;/g, "&"),
    fields: [...(f[2] as string).matchAll(/\bname="([^"]*)"/g)].map((m) => m[1] as string),
    inputs: [...(f[2] as string).matchAll(/<input\b[^>]*>/g)].map((m) => m[0]),
  }));
const keyInput = (html: string): string | undefined => formsOf(html).flatMap((f) => f.inputs).find((i) => /\bname="key"/.test(i));

/**
 * Where the key was found, if anywhere but the one PUT's body: every answer the browser was given (body and headers), every session
 * record ever written, every log line (the service's and the console's), and every other call to the Conduit (address, headers, body).
 */
function keyFoundIn(w: World, key: string = KEY): string[] {
  const found: string[] = [];
  w.answers.forEach((a, i) => {
    if (a.text.includes(key)) found.push(`answer ${i}'s body`);
    if (JSON.stringify(a.headers).includes(key)) found.push(`answer ${i}'s headers`);
  });
  if (w.valkey.written.some((v) => v.includes(key))) found.push("a session record");
  if ([...w.logged, ...consoled].some((line) => line.includes(key))) found.push("a log line");
  const puts = w.conduit.calls.filter((c) => c.method === "PUT" && /\/key$/.test(c.url));
  w.conduit.calls.forEach((c, i) => {
    const isThePut = puts.length === 1 && c === puts[0];
    if (c.url.includes(key) || JSON.stringify(c.headers).includes(key)) found.push(`call ${i}'s address or headers`);
    if (!isThePut && c.body.includes(key)) found.push(`call ${i}'s body (${c.method} ${c.url})`);
  });
  if (puts.length > 1) found.push(`${puts.length} key writes`);
  return found;
}

describe("Admin › Models, an engine's key (the govuk tree)", () => {
  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("MO9: the engine's page reads the view first, in the frame one level down with its own heading, as each sub-view; a person without the right, or an engine not in it, gets the 404 page", async () => {
    const w = await world();
    const res = await getAs(w, BETA);
    expect(res.status).toBe(200);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/models", "GET /v1/me/rights", ...FRAME_READS]);
    expect(textOf(mainOf(res.text))).toContain("Provider Beta");
    expect(keyInput(res.text)).toBeDefined();
    // The Admin frame one level down (the 6 December prototype; the conductor's 08:56 list): each sub-view its own heading, back to
    // Models, "Models" its caption; never "Models" again as its heading.
    const frameOf = (html: string): [string, string, string] => [
      textOf(/<a\b(?=[^>]*class="govuk-back-link")[^>]*>([\s\S]*?)<\/a>/.exec(mainOf(html))?.[1] ?? "").trim(),
      textOf(/<span class="govuk-caption-m">([\s\S]*?)<\/span>/.exec(mainOf(html))?.[1] ?? "").trim(),
      textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(mainOf(html))?.[1] ?? "").trim(),
    ];
    expect(frameOf(res.text)).toEqual(["Models", "Models", "Provider Beta"]);
    expect(frameOf((await getAs(w, REMOVE_ALPHA)).text)).toEqual(["Models", "Models", "Remove the key for Provider Alpha?"]);
    expect(frameOf((await getAs(w, `${BETA}&edit=1`)).text)).toEqual(["Models", "Models", "Edit Provider Beta"]);
    expect(frameOf((await getAs(w, `${ALPHA}&limits=1`)).text)).toEqual(["Models", "Models", "Limits for Provider Alpha"]);
    expect(frameOf((await getAs(w, `${SECTION}&defaults=1`)).text)).toEqual(["Models", "Models", "Each job's default engine"]);
    w.conduit.calls.splice(0);
    // The section's table links each engine to its page.
    const section = await getAs(w, SECTION);
    expect(mainOf(section.text)).toContain('href="/admin?section=models&amp;engine=pr-beta"');

    const refused = await world({ rights: ["administer_system"] });
    const page = await getAs(refused, BETA);
    expect(rightRefusalProblems(page, "manage_models")).toEqual([]);
    expect(calls(refused.conduit)).toEqual(["GET /v1/admin/models"]);
    // The removal's question is a read too (rule 4): refused the same way, with nothing more asked.
    refused.conduit.calls.splice(0);
    expect(rightRefusalProblems(await getAs(refused, REMOVE_ALPHA), "manage_models")).toEqual([]);
    expect(calls(refused.conduit)).toEqual(["GET /v1/admin/models"]);
    // `action=key` is only the address the form posts to: as a page it is no page.
    for (const path of [`${SECTION}&engine=pr-unknown`, `${SECTION}&engine=pr-beta&engine=pr-alpha`, `${SECTION}&engine=..%2Fpeople`, `${BETA}&action=other`, `${BETA}&extra=1`, SET_BETA, `${SECTION}&action=key`]) {
      expect(notFoundProblems(await getAs(w, path), await getAs(w, NOWHERE)), path).toEqual([]);
    }
  });

  it("MO10: setting a key is one PUT holding exactly {\"key\": …} and no query, then a 303 to the engine's page, which says so once", async () => {
    const w = await world();
    const sent = await post(w, SET_BETA, { key: KEY });
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(BETA);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/models/engines/pr-beta/key ${JSON.stringify({ key: KEY })}`]);
    const put = w.conduit.calls.find((c) => c.method === "PUT");
    expect(put?.headers["content-type"]).toBe("application/json");
    expect(put?.headers["cookie"]).toBeUndefined();
    const after = await getAs(w, BETA);
    expect(textOf(mainOf(after.text))).toContain(ADMIN_MODELS_WORDS.keySaid("set"));
    expect(textOf(mainOf(after.text))).toContain("Key set");
    expect(textOf(mainOf((await getAs(w, BETA)).text))).not.toContain(ADMIN_MODELS_WORDS.keySaid("set"));
    // An engine whose key is set is rotated, in those words.
    const r = await world();
    expect((await post(r, SET_ALPHA, { key: KEY })).status).toBe(303);
    expect(textOf(mainOf((await getAs(r, ALPHA)).text))).toContain(ADMIN_MODELS_WORDS.keySaid("rotated"));
  });

  it("MO11: the key never comes back: in no answer, header, session record, log line or other call", async () => {
    const w = await world();
    await getAs(w, BETA);
    await post(w, SET_BETA, { key: KEY });
    await getAs(w, BETA);
    await getAs(w, SECTION);
    expect(keyFoundIn(w)).toEqual([]);
    // The check can find it: a key planted in a session record, a log line and an answer is found in each.
    w.valkey.written.push(`pages-session:x {"said":"${KEY}"}`);
    w.logged.push(`pages: ${KEY}`);
    w.answers.push({ status: 200, headers: {}, text: KEY });
    expect(keyFoundIn(w)).toEqual(["answer 4's body", "a session record", "a log line"]);
  });

  it("MO12: a refusal is said in the Conduit's words, the field empty and the key nowhere on the page", async () => {
    const spaced = "sk-test 0000-synthetic";
    for (const [key, options, words, status] of [
      [spaced, {}, KEY_HAS_SPACES, 422],
      [KEY, { keyAnswer: refusedBy(409, keylessSet("pr-beta")) }, keylessSet("pr-beta"), 409],
    ] as const) {
      const w = await world(options);
      const res = await post(w, SET_BETA, { key });
      expect(res.status, words).toBe(status);
      expect(textOf(mainOf(res.text))).toContain(words);
      expect(keyInput(res.text)).toBeDefined();
      expect(keyInput(res.text)).not.toMatch(/\bvalue=/);
      expect(res.text).not.toContain(key);
      expect(keyFoundIn(w, key)).toEqual([]);
    }
    // The body refusal's fixed words, the Conduit's own.
    const b = await world({ keyAnswer: { status: 422, body: { detail: { error: "key_refused", detail: KEY_BODY_REFUSED } } } });
    expect(textOf(mainOf((await post(b, SET_BETA, { key: KEY })).text))).toContain(KEY_BODY_REFUSED);
    // Words that would echo the key are never drawn: the page says a fixed sentence instead.
    const e = await world({ keyAnswer: refusedBy(422, `refused ${KEY}`) });
    const echoed = await post(e, SET_BETA, { key: KEY });
    expect(echoed.text).not.toContain(KEY);
    expect(textOf(mainOf(echoed.text))).toContain(ADMIN_MODELS_WORDS.keyRefused);
    // An engine signed in by the IAM role: no key form, and a key posted to it is refused on the page and never sent.
    const iam = await world();
    expect(keyInput((await getAs(iam, BEDROCK)).text)).toBeUndefined();
    const toIam = await post(iam, `${BEDROCK}&action=key`, { key: KEY });
    expect(toIam.status).toBe(409);
    expect(writes(iam.conduit)).toEqual([]);
    expect(keyFoundIn(iam)).toEqual([]);
  });

  it("MO13: the gateway refusing the new key after the old was removed (502): its words, and the key said lost, not the 502 page", async () => {
    const w = await world({ keyAnswer: { ...refusedBy(502, KEY_LOST_502), lose: true } });
    const res = await post(w, SET_ALPHA, { key: KEY });
    expect(res.status).toBe(502);
    const text = textOf(mainOf(res.text));
    expect(text).toContain(KEY_LOST_502);
    expect(text).toContain("Key lost: enter it again");
    expect(keyInput(res.text)).toBeDefined();
    expect(keyFoundIn(w)).toEqual([]);
    // No answer at all (the connection dropped): not known whether it landed, said so; the engine read again; the key nowhere.
    const d = await world({ keyAnswer: { drop: true } });
    const dropped = await post(d, SET_BETA, { key: KEY });
    expect(dropped.status).toBe(502);
    expect(textOf(mainOf(dropped.text))).toContain(ADMIN_MODELS_WORDS.keyNotKnown);
    expect(writes(d.conduit).length).toBe(1);
    expect(keyFoundIn(d)).toEqual([]);
  });

  it("MO14: removing a key asks first, by a page of its own; the confirmed form is one DELETE with no body, then a 303", async () => {
    const w = await world();
    const engine = await getAs(w, ALPHA);
    // The engine's page has no form that removes: its Remove is a link to the question.
    expect(formsOf(engine.text).some((f) => f.action.includes("remove-key"))).toBe(false);
    expect(mainOf(engine.text)).toContain('href="/admin?section=models&amp;engine=pr-alpha&amp;action=remove-key"');
    w.conduit.calls.splice(0);
    const asked = await getAs(w, REMOVE_ALPHA);
    expect(asked.status).toBe(200);
    expect(writes(w.conduit)).toEqual([]);
    const form = formsOf(asked.text).find((f) => f.action === REMOVE_ALPHA);
    expect(form?.method).toBe("post");
    expect(form?.fields).toEqual(["_csrf", "confirm"]);
    // A post that does not carry the confirmation removes nothing.
    expect(notFoundProblems(await post(w, REMOVE_ALPHA, {}), await getAs(w, NOWHERE))).toEqual([]);
    expect(writes(w.conduit)).toEqual([]);
    const done = await post(w, REMOVE_ALPHA, { confirm: "yes" });
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(ALPHA);
    expect(writes(w.conduit)).toEqual(["DELETE /v1/admin/models/engines/pr-alpha/key "]);
    const after = await getAs(w, ALPHA);
    expect(textOf(mainOf(after.text))).toContain(ADMIN_MODELS_WORDS.keySaid("removed"));
    // An engine with no key, or signed in by the role, is asked nothing: there is nothing to remove.
    for (const path of [`${BETA}&action=remove-key`, `${BEDROCK}&action=remove-key`]) {
      expect(notFoundProblems(await getAs(w, path), await getAs(w, NOWHERE)), path).toEqual([]);
    }
  });

  it("MO15: a key over 4,096 characters, or an empty one, is refused on the page, nothing sent and nothing echoed", async () => {
    const long = `sk-test-${"0".repeat(4089)}`;
    expect([...long].length).toBe(4097);
    for (const [key, words] of [
      [long, ADMIN_MODELS_WORDS.keyTooLong],
      ["", ADMIN_MODELS_WORDS.keyEmpty],
    ] as const) {
      const w = await world();
      const res = await post(w, SET_BETA, { key });
      expect(res.status).toBe(422);
      expect(textOf(mainOf(res.text))).toContain(words);
      expect(writes(w.conduit)).toEqual([]);
      if (key !== "") expect(keyFoundIn(w, key)).toEqual([]);
      expect(keyInput(res.text)).not.toMatch(/\bvalue=/);
    }
    // The field given twice is no one key: refused on the page, nothing sent.
    const twice = await world();
    const two = kept(twice, await request(twice.app).post(SET_BETA).set("Cookie", twice.cookie).type("form").send(`_csrf=${encodeURIComponent(twice.csrf)}&key=${KEY}&key=${KEY}`));
    expect(two.status).toBe(422);
    expect(writes(twice.conduit)).toEqual([]);
    expect(keyFoundIn(twice)).toEqual([]);
    // 4,096 is the bound, and is sent.
    const w = await world();
    expect((await post(w, SET_BETA, { key: long.slice(1) })).status).toBe(303);
    expect(writes(w.conduit).length).toBe(1);
    // A body past the service's 32 KB reader (main's, since GW57) is refused before any handler: nothing sent, the key in no answer or log line.
    const huge = `sk-test-${"9".repeat(40_000)}`;
    const big = await world();
    const res = await post(big, SET_BETA, { key: huge });
    expect(res.status).toBe(413);
    expect(big.conduit.calls).toEqual([]);
    expect(keyFoundIn(big, huge)).toEqual([]);
  });

  it("MO16: the key field is a password field, never filled, kept from the browser and the password managers", async () => {
    for (const path of [BETA, ALPHA]) {
      const res = await getAs(await world(), path);
      const form = formsOf(res.text).find((f) => f.fields.includes("key"));
      expect(form?.method).toBe("post");
      expect(form?.action).toBe(`${path}&action=key`);
      expect(form?.fields).toEqual(["_csrf", "key"]);
      const input = keyInput(res.text) ?? "";
      expect(input).toMatch(/\btype="password"/);
      expect(input).toMatch(/\bautocomplete="new-password"/);
      expect(input).toMatch(/\bspellcheck="false"/);
      for (const optOut of ['data-1p-ignore="true"', 'data-lpignore="true"', 'data-bwignore="true"', 'data-form-type="other"']) expect(input).toContain(optOut);
      expect(input).not.toMatch(/\bvalue=/);
      // 0.7.5 batch 5: the label read as GOV.UK draws it (`test/batch5/support/read.ts`).
      const label = fieldOf(res.text, "key")?.label ?? "";
      expect(label).toBe(path === ALPHA ? "New key for Provider Alpha (not shown, never sent back)" : "Key for Provider Beta (not shown, never sent back)");
    }
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("MO17: a write by a person without the right: the 404 page, and the key sent nowhere", async () => {
    for (const [path, fields] of [
      [SET_BETA, { key: KEY }],
      [REMOVE_ALPHA, { confirm: "yes" }],
    ] as const) {
      const w = await world({ rights: ["administer_system"] });
      const res = await post(w, path, fields);
      // 0.7.5 batch 5 (slice A11; REQ-044): the right named, where it was the 404 page.
      expect(rightRefusalProblems(res, "manage_models"), path).toEqual([]);
      expect(writes(w.conduit)).toEqual([]);
      expect(calls(w.conduit)).toEqual(["GET /v1/admin/models"]);
      expect(keyFoundIn(w)).toEqual([]);
    }
    // An engine the view does not list: the 404 page, nothing sent.
    const w = await world();
    expect(notFoundProblems(await post(w, `${SECTION}&engine=pr-unknown&action=key`, { key: KEY }), await getAs(w, NOWHERE))).toEqual([]);
    expect(writes(w.conduit)).toEqual([]);
    // A post to the section itself, or with no action, is no write of this part.
    for (const path of [SECTION, BETA]) {
      expect(notFoundProblems(await post(w, path, { key: KEY }), await getAs(w, NOWHERE)), path).toEqual([]);
    }
    expect(writes(w.conduit)).toEqual([]);
    expect(keyFoundIn(w)).toEqual([]);
  });

  it("MO18: no anti-forgery token, or a wrong one: refused before the handler, the key sent nowhere and in no log line", async () => {
    for (const csrf of [null, "not-the-token"]) {
      const w = await world();
      const res = await post(w, SET_BETA, { key: KEY }, csrf);
      expect(res.status).toBe(403);
      expect(w.conduit.calls).toEqual([]);
      expect(keyFoundIn(w)).toEqual([]);
    }
  });

  it("MO19: each form is a plain HTML post with a submit button: no script, no handler, no inline style", async () => {
    const w = await world();
    for (const path of [ALPHA, BETA, REMOVE_ALPHA]) {
      const res = await getAs(w, path);
      expect(strip(res.text), path).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
      for (const form of formsOf(res.text)) expect(form.method, path).toBe("post");
      expect(mainOf(res.text), path).toMatch(/<button type="submit"/);
    }
  });
});
