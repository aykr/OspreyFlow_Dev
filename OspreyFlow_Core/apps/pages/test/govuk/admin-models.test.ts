/**
 * Admin › Models, read-only, a section of the Admin page on the GOV.UK tree (slice AD3o; ADR-135 and its amendments; ADR-152 decisions 5
 * and 12; scenario MO of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first; the owner's key rules: never reveal).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a key's state said by its identifier, or a key drawn                                                              -> MO1, MO4
 *  - usage or history asked after the view's refusal, or a section half drawn after a later refusal                    -> MO2, MO3
 *  - usage's failure drawn as the whole page failing, or its words shown                                               -> MO5
 *  - who made a change, set a key or checked an engine named                                                           -> MO6
 *  - a control in the main landmark, a stop out of order                                                               -> MO7, MO8
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_MODELS_WORDS } from "../../server/views/adminModelsWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { MANAGE_MODELS, USAGE_FAILURE, historyBody, modelsConduit, usageBody, viewBody } from "./adminModelsConduit.js";
import type { ModelsConduit, ModelsConduitOptions } from "./adminModelsConduit.js";
import type * as Real from "@ospreyflow/glass-shared";
import type * as Stub from "../../server/types/glassShared.js";

type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.KEY_WORDS, typeof Stub.KEY_WORDS>,
  Conforms<typeof Real.JOB_WORDS, typeof Stub.JOB_WORDS>,
  Conforms<typeof Real.limitsInWords, typeof Stub.limitsInWords>,
] = [true, true, true];

const SECTION = "/admin?section=models";
const NOWHERE = "/nothing-is-served-here";
const PLANTED_KEY = "sk-test-0000-synthetic";

const conduits: ModelsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: ModelsConduit;
  cookie: string;
}

async function world(options: Partial<ModelsConduitOptions> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await modelsConduit({ readers: [{ token, rights: rights ?? [MANAGE_MODELS] }], ...rest });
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
const calls = (c: ModelsConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
const notFoundProblems = (a: { status: number; text: string }, b: { status: number; text: string }): string[] =>
  a.status === 404 && b.status === 404 && steady(a.text) === steady(b.text) ? [] : [`the answer (${a.status}) is not the page of a path nothing serves`];
function rowsOf(html: string, caption: string): string[][] {
  const table = [...mainOf(html).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)].find((t) => textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(t[1] as string)?.[1] ?? "") === caption);
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(table?.[1] ?? "")?.[1] ?? "";
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)));
}
/** The people the page must never name: who set a key, who made a change, who checked an engine. */
const PEOPLE = ["Keyholder Synthetic", "Editor Synthetic", "Checker Synthetic"];
const peopleProblems = (html: string): string[] => PEOPLE.filter((p) => html.includes(p)).map((p) => `the page names ${p}`);

describe("Admin › Models (the govuk tree)", () => {
  it("MO1: each key's state in the React section's words, never its identifier and never a key", async () => {
    const res = await getAs(await world(), SECTION);
    expect(res.status).toBe(200);
    // ADR-135 Amendment 18: the engines are the Subscriptions shelf; this service's own models are On this service's (MO43).
    const engines = rowsOf(res.text, "Subscriptions");
    expect(engines.map((r) => r[0])).toEqual(["Provider Alpha (pr-alpha)", "Provider Beta (pr-beta)", "Provider Gamma (pr-gamma)", "Bedrock London (pr-bedrock)"]);
    expect(engines.map((r) => r[3]?.split(" Set on ")[0])).toEqual(["Key set", "No key", "Key lost: enter it again", "IAM role: no key kept"]);
    expect(engines[0]?.[3]).toContain("Set on 20 Nov 2026");
    expect(engines[0]?.[4]).toBe("60 requests a minute; 2,000,000 tokens a month");
    // No key cell says a state by its identifier (the history's outcome is the Conduit's own word, and another column).
    for (const row of engines) expect(row[3]).not.toMatch(/^(?:set|none|lost|iam_role)\b/);
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("MO2: a person without the right: the view refused, the 404 page, usage and history not asked", async () => {
    const w = await world({ rights: ["administer_system"] });
    expect(rightRefusalProblems(await getAs(w, SECTION), "manage_models")).toEqual([]);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/models"]);
  });

  it("MO3: the usage or the history refused after the view: the 404 page, nothing of the section", async () => {
    for (const answers of [{ usage: { status: 403, body: {} } }, { history: { status: 403, body: {} } }]) {
      const w = await world({ answers });
      const res = await getAs(w, SECTION);
      expect(notFoundProblems(res, await getAs(w, NOWHERE)), JSON.stringify(answers)).toEqual([]);
      expect(res.text).not.toContain("Provider Alpha");
      // Nothing more is asked after a refusal (`server/admin/models.ts`: "nothing more asked"; catch-up, 29 November 2026).
      if ("usage" in answers) expect(calls(w.conduit).filter((c) => c.includes("/v1/admin/models/history") || c.includes("/v1/me/rights"))).toEqual([]);
    }
  });

  it("MO4: an engine is drawn from its named fields alone: a key planted in the answer is nowhere", async () => {
    const view = viewBody();
    const engines = (view["engines"] as Record<string, unknown>[]).map((e) => ({ ...e, key: PLANTED_KEY, provider: { ...(e["provider"] as object), api_key: PLANTED_KEY } }));
    const res = await getAs(await world({ view: { ...view, engines } }), SECTION);
    expect(res.status).toBe(200);
    expect(res.text).not.toContain(PLANTED_KEY);
    // "Nowhere" (the brief's MO4): not in the session store nor a log line either (catch-up, 29 November 2026).
    const token = bearer();
    const conduit = await modelsConduit({ readers: [{ token, rights: [MANAGE_MODELS] }], view: { ...view, engines } });
    conduits.push(conduit);
    const store = new MemorySessionStore({ clock: testClock() });
    const logged: string[] = [];
    const app = createApp({
      store,
      identityProvider: providerFor(token),
      sessionSecret: generateSecret(48),
      pages: PAGES,
      tree: "govuk",
      log: (message: string) => void logged.push(message),
      forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    });
    const cookie = cookieFrom(await request(app).get("/session/sign-in"));
    const drawn = await request(app).get(SECTION).set("Cookie", cookie);
    expect(drawn.status).toBe(200);
    expect(drawn.text).not.toContain(PLANTED_KEY);
    expect(JSON.stringify([...(store as unknown as { entries: Map<string, unknown> }).entries])).not.toContain(PLANTED_KEY);
    expect(logged.join("\n")).not.toContain(PLANTED_KEY);
  });

  it("MO4: the fixture itself sends no key: no field named as a key or secret, and no value shaped as one, in any body it serves", () => {
    // The brief's MO4: "the test asserts the fixture cannot send one" (catch-up, 29 November 2026). A key-like name is any field called a
    // key, an API key, a secret, a password or an access token; a key's state (`key_state`, `key_set_at`) and token counts are not.
    const KEYISH = /^(?:key|api_?key|secret|client_secret|password|access_token|refresh_token)$/i;
    const found = (value: unknown, path: string): string[] => {
      if (Array.isArray(value)) return value.flatMap((v, i) => found(v, `${path}[${i}]`));
      if (typeof value === "string") return /^sk-/.test(value) ? [`${path} looks like a key`] : [];
      if (typeof value !== "object" || value === null) return [];
      // A catalogue entry's `key: true|false` (AD3p2) says whether it signs in by a key: a yes or no, never a key.
      return Object.entries(value).flatMap(([k, v]) => [...(KEYISH.test(k) && typeof v !== "boolean" ? [`${path}.${k} is named as a key`] : []), ...found(v, `${path}.${k}`)]);
    };
    expect([...found(viewBody(), "view"), ...found(usageBody(), "usage"), ...found(historyBody(), "history")]).toEqual([]);
    // Planted: a key added to an engine's provider, and a value shaped as one, are both found.
    const planted = viewBody();
    (planted["engines"] as Record<string, unknown>[])[0] = { ...(planted["engines"] as Record<string, unknown>[])[0], provider: { api_key: "x" }, note: PLANTED_KEY };
    expect(found(planted, "view").length).toBe(2);
  });

  it("MO5: usage the gateway cannot give is a sentence in its place, never its words; the rest is drawn", async () => {
    const res = await getAs(await world({ answers: { usage: { status: 502, body: { detail: { error: "model_usage_unavailable", detail: USAGE_FAILURE } } } } }), SECTION);
    expect(res.status).toBe(200);
    expect(textOf(mainOf(res.text))).toContain(ADMIN_MODELS_WORDS.usageUnavailable);
    expect(res.text).not.toContain(USAGE_FAILURE);
    expect(rowsOf(res.text, "Subscriptions").length).toBe(4);
    // Usage served: the figures, the period, the total.
    const served = await getAs(await world(), SECTION);
    const usage = rowsOf(served.text, "Usage by engine and job, 2026-10-30 to 2026-11-28");
    expect(usage[0]).toEqual(["Provider Alpha", "Extraction from documents", "12", "1", "3,400", "1,200", "4,600"]);
  });

  it("MO6: the history says when, what, which engine and the outcome; never who", async () => {
    const res = await getAs(await world(), SECTION);
    const history = rowsOf(res.text, "Engines' history");
    expect(history.map((r) => r.slice(1))).toEqual([["key set", "pr-alpha", "set"], ["default changed", "", "saved"]]);
    expect(peopleProblems(res.text)).toEqual([]);
    expect(peopleProblems(res.text.replace("key set</td>", "key set</td><td>Keyholder Synthetic</td>"))).not.toEqual([]);
  });

  it("MO7: no control in the main landmark; the installer's declarations, each job's default and the engines being checked as words", async () => {
    const res = await getAs(await world(), SECTION);
    expect(mainOf(res.text)).not.toMatch(/<(form|input|button|select|textarea)\b/);
    const text = textOf(mainOf(res.text));
    expect(text).toContain("Case content may leave this deployment only with handling code OPEN");
    expect(text).toContain("Settings come from models file.");
    expect(text).toContain("Extraction from documents: Provider Alpha");
    // Each job's model (Amendment 18): a job with no local model says so.
    expect(text).toContain("Image description: none on this service");
    expect(rowsOf(res.text, "Being checked").map((r) => r[0])).toEqual(["Provider Delta (pr-delta) Passed its check; not offered to analysts until it is added."]);
    expect(peopleProblems(res.text)).toEqual([]);
    const local = await getAs(await world({ view: viewBody({ local_only: true }) }), SECTION);
    expect(textOf(mainOf(local.text))).toContain("This deployment is local only");
  });

  it("MO8: the reads are the view, the usage and the history, once each, then the rights; a failure is 502 with nothing drawn", async () => {
    const w = await world();
    const res = await getAs(w, SECTION);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/models", "GET /v1/admin/models/usage", "GET /v1/admin/models/history", "GET /v1/me/rights", ...FRAME_READS]);
    expect(strip(res.text)).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
    for (const answers of [{ view: { status: 500, body: {} } }, { view: { status: 200, body: { engines: "x" } } }, { history: { status: 200, body: { entries: [{ at: 1 }] } } }]) {
      const failed = await getAs(await world({ answers }), SECTION);
      expect(failed.status, JSON.stringify(answers)).toBe(502);
      expect(textOf(mainOf(failed.text))).toContain(ADMIN_MODELS_WORDS.unreadable);
    }
  });
});
