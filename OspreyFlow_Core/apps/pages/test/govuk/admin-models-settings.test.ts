/**
 * Admin › Models: each job's default engine, an engine's limits, removing an engine and testing its connection, on the GOV.UK tree
 * (slice AD3q; ADR-135 and its Amendments 3 and 14; ADR-152 decisions 5 and 12; scenario MO, rows MO32 to MO42, of
 * `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). **No key is typed or sent in this part**: the connection test uses the key the
 * gateway holds. Each write is a plain form on a page of its own, the anti-forgery check first, the view read first as the person, then
 * one call built here. The proof is the real service over the Models fixture, which refuses what `set_defaults`, `set_limits`,
 * `remove_engine` and `test` refuse and records every body (`adminModelsConduit.ts`, `adminModelsWorld.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the defaults or limits form drawn for a person the Conduit refuses                                                -> MO32
 *  - "local" sent as a default, or anything but the jobs' choices                                                      -> MO33
 *  - embeddings offered a default                                                                                     -> MO34
 *  - limits the route would refuse sent on, or said as the 502 page                                                   -> MO35
 *  - limits sent with anything but `{"limits": …}`                                                                     -> MO36
 *  - an engine removed on the first press                                                                             -> MO37
 *  - a test sending a body or a key, or its answer not said in words                                                  -> MO38
 *  - a refusal's raw detail shown                                                                                     -> MO39
 *  - a write by a person without the right sent on                                                                     -> MO40
 *  - a write without the anti-forgery token carried out                                                                 -> MO41
 *  - a control needing a script                                                                                       -> MO42
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { ADMIN_MODELS_WORDS } from "../../server/views/adminModelsWords.js";
import { FRAME_READS } from "../support/frameRead.js";
import { textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { TEST_CONNECTED, refusedBy } from "./adminModelsConduit.js";
import type { ModelsConduit } from "./adminModelsConduit.js";
import { NOWHERE, SECTION, calls, formsOf, getAs, inputNamed, mainOf, modelsWorld, notFoundProblems, postAs, strip, writes } from "./adminModelsWorld.js";

const DEFAULTS = `${SECTION}&defaults=1`;
const ALPHA = `${SECTION}&engine=pr-alpha`;
const BETA = `${SECTION}&engine=pr-beta`;
const LIMITS_ALPHA = `${ALPHA}&limits=1`;
const REMOVE_BETA = `${BETA}&action=remove-engine`;
const TEST_ALPHA = `${ALPHA}&action=test`;

const conduits: ModelsConduit[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  while (conduits.length > 0) await conduits.pop()?.stop();
});
const world = (options: Parameters<typeof modelsWorld>[1] = {}) => modelsWorld(conduits, options);
const bodyOf = (w: Awaited<ReturnType<typeof world>>, method: string, url: string): unknown => JSON.parse(w.conduit.calls.find((c) => c.method === method && c.url === url)?.body ?? "null");
const checkedRadio = (html: string, name: string): string | undefined => /value="([^"]*)"/.exec(formsOf(html).flatMap((f) => f.inputs).find((i) => i.includes(`name="${name}"`) && /\bchecked\b/.test(i)) ?? "")?.[1];

describe("Admin › Models, defaults, limits, removing and testing (the govuk tree)", () => {
  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("MO32: the defaults and limits forms read the view first, as the person; a refusal is the 404 page", async () => {
    const w = await world();
    for (const path of [DEFAULTS, LIMITS_ALPHA]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, path);
      expect(res.status, path).toBe(200);
      expect(calls(w.conduit), path).toEqual(["GET /v1/admin/models", "GET /v1/me/rights", ...FRAME_READS]);
      expect(formsOf(res.text).find((f) => f.action === path)?.method, path).toBe("post");
    }
    // The limits form holds the engine's own limits; the section and the engine's page link to the forms.
    const limits = await getAs(w, LIMITS_ALPHA);
    expect(inputNamed(limits.text, "requests_per_minute")).toContain('value="60"');
    expect(inputNamed(limits.text, "budget_tokens")).toContain('value="2000000"');
    expect(mainOf((await getAs(w, SECTION)).text)).toContain('href="/admin?section=models&amp;defaults=1"');
    const engine = mainOf((await getAs(w, ALPHA)).text);
    expect(engine).toContain('href="/admin?section=models&amp;engine=pr-alpha&amp;limits=1"');
    expect(engine).toContain('href="/admin?section=models&amp;engine=pr-alpha&amp;action=remove-engine"');
    const refused = await world({ rights: ["administer_system"] });
    for (const path of [DEFAULTS, LIMITS_ALPHA, `${ALPHA}&action=remove-engine`]) {
      refused.conduit.calls.splice(0);
      expect(rightRefusalProblems(await getAs(refused, path), "manage_models"), path).toEqual([]);
      expect(calls(refused.conduit), path).toEqual(["GET /v1/admin/models"]);
    }
    for (const path of [`${SECTION}&defaults=yes`, `${SECTION}&engine=pr-unknown&limits=1`, `${ALPHA}&limits=1&edit=1`, TEST_ALPHA]) {
      expect(notFoundProblems(await getAs(w, path), await getAs(w, NOWHERE)), path).toEqual([]);
    }
  });

  it("MO33: the defaults are one PUT of the non-local choices alone, then a 303 to the section and its banner", async () => {
    const w = await world();
    const form = await getAs(w, DEFAULTS);
    expect(checkedRadio(form.text, "default_extraction")).toBe("pr-alpha");
    expect(checkedRadio(form.text, "default_vision")).toBe("local");
    const sent = await postAs(w, DEFAULTS, { default_extraction: "pr-beta", default_vision: "local", default_transcription: "local" });
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(SECTION);
    expect(writes(w.conduit).length).toBe(1);
    expect(bodyOf(w, "PUT", "/v1/admin/models/defaults")).toEqual({ defaults: { extraction: "pr-beta" } });
    const section = await getAs(w, SECTION);
    expect(textOf(mainOf(section.text))).toContain(ADMIN_MODELS_WORDS.defaultsSaved);
    // Provider Beta has no key, so the router sends extraction here: Each job's model says so beside the setting (Amendment 18).
    expect(textOf(mainOf(section.text))).toContain(
      "Extraction from documents: local-extractor-synthetic on this service (set to Provider Beta, which has no key, so it runs here)",
    );
    // A choice the form did not offer (an engine that takes no such job, or none) is refused on the page, and nothing is sent.
    const r = await world();
    const bad = await postAs(r, DEFAULTS, { default_extraction: "pr-unknown", default_vision: "local", default_transcription: "local" });
    expect(bad.status).toBe(422);
    expect(textOf(mainOf(bad.text))).toContain(ADMIN_MODELS_WORDS.defaultsWrong);
    expect(writes(r.conduit)).toEqual([]);
  });

  it("MO34: embeddings are never offered a default, and one posted is never sent", async () => {
    const w = await world();
    const form = await getAs(w, DEFAULTS);
    expect(formsOf(form.text).find((f) => f.action === DEFAULTS)?.fields.filter((f) => f !== "_csrf")).toEqual(
      expect.arrayContaining(["default_extraction", "default_vision", "default_transcription"]),
    );
    expect(mainOf(form.text)).not.toContain("default_embedding");
    // Only engines that take a job are offered for it: Provider Alpha takes no vision.
    expect(formsOf(form.text).flatMap((f) => f.inputs).some((i) => i.includes('name="default_vision"') && i.includes('value="pr-alpha"'))).toBe(false);
    await postAs(w, DEFAULTS, { default_extraction: "local", default_vision: "local", default_transcription: "local", default_embedding: "pr-alpha" });
    expect(bodyOf(w, "PUT", "/v1/admin/models/defaults")).toEqual({ defaults: {} });
  });

  it("MO35: limits the route would refuse are refused on the page in words, and nothing is sent", async () => {
    for (const [fields, words] of [
      [{ requests_per_minute: "", tokens_per_minute: "", budget_tokens: "5000", budget_period: "" }, ADMIN_MODELS_WORDS.limitsTogether],
      [{ requests_per_minute: "", tokens_per_minute: "", budget_tokens: "", budget_period: "day" }, ADMIN_MODELS_WORDS.limitsTogether],
      [{ requests_per_minute: "1.5", tokens_per_minute: "", budget_tokens: "", budget_period: "" }, ADMIN_MODELS_WORDS.limitsWhole],
      [{ requests_per_minute: "0", tokens_per_minute: "", budget_tokens: "", budget_period: "" }, ADMIN_MODELS_WORDS.limitsWhole],
      [{ requests_per_minute: "1000001", tokens_per_minute: "", budget_tokens: "", budget_period: "" }, ADMIN_MODELS_WORDS.limitsWhole],
      [{ requests_per_minute: "", tokens_per_minute: "", budget_tokens: "", budget_period: "week" }, ADMIN_MODELS_WORDS.limitsWhole],
    ] as const) {
      const w = await world();
      const res = await postAs(w, LIMITS_ALPHA, fields);
      expect(res.status, JSON.stringify(fields)).toBe(422);
      expect(textOf(mainOf(res.text))).toContain(words);
      expect(textOf(mainOf(res.text))).not.toContain(ADMIN_MODELS_WORDS.unreadable);
      expect(writes(w.conduit)).toEqual([]);
    }
  });

  it("MO36: limits saved are one PUT of exactly {\"limits\": …}, then a 303 to the engine's page and its banner", async () => {
    const w = await world();
    const sent = await postAs(w, LIMITS_ALPHA, { requests_per_minute: "120", tokens_per_minute: "", budget_tokens: "3,000,000", budget_period: "day" });
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(ALPHA);
    expect(writes(w.conduit).length).toBe(1);
    expect(bodyOf(w, "PUT", "/v1/admin/models/engines/pr-alpha/limits")).toEqual({
      limits: { requests_per_minute: 120, tokens_per_minute: null, budget_tokens: 3000000, budget_period: "day" },
    });
    expect(textOf(mainOf((await getAs(w, ALPHA)).text))).toContain(ADMIN_MODELS_WORDS.limitsSaved("Provider Alpha"));
    // All blank is no limit at all.
    const n = await world();
    await postAs(n, LIMITS_ALPHA, { requests_per_minute: "", tokens_per_minute: "", budget_tokens: "", budget_period: "" });
    expect(bodyOf(n, "PUT", "/v1/admin/models/engines/pr-alpha/limits")).toEqual({ limits: { requests_per_minute: null, tokens_per_minute: null, budget_tokens: null, budget_period: null } });
  });

  it("MO37: removing an engine asks first, on a page of its own; the confirmed form is one DELETE, then a 303 to the section", async () => {
    const w = await world();
    const engine = await getAs(w, BETA);
    expect(formsOf(engine.text).some((f) => f.action.includes("remove-engine"))).toBe(false);
    w.conduit.calls.splice(0);
    const asked = await getAs(w, REMOVE_BETA);
    expect(asked.status).toBe(200);
    expect(writes(w.conduit)).toEqual([]);
    expect(textOf(mainOf(asked.text))).toContain(ADMIN_MODELS_WORDS.removeEngineTitle("Provider Beta"));
    expect(formsOf(asked.text).find((f) => f.action === REMOVE_BETA)?.fields).toEqual(["_csrf", "confirm"]);
    expect(notFoundProblems(await postAs(w, REMOVE_BETA, {}), await getAs(w, NOWHERE))).toEqual([]);
    expect(writes(w.conduit)).toEqual([]);
    const done = await postAs(w, REMOVE_BETA, { confirm: "yes" });
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(SECTION);
    expect(writes(w.conduit)).toEqual(["DELETE /v1/admin/models/engines/pr-beta "]);
    const section = await getAs(w, SECTION);
    expect(textOf(mainOf(section.text))).toContain(ADMIN_MODELS_WORDS.engineRemoved("Provider Beta"));
    expect(textOf(mainOf(section.text))).not.toContain("Provider Beta (pr-beta)");
  });

  it("MO38: a test is one POST with no body; its answer is the engine's page, Connected or Not connected and the Conduit's words", async () => {
    const w = await world();
    const res = await postAs(w, TEST_ALPHA, {});
    expect(res.status).toBe(200);
    expect(writes(w.conduit)).toEqual(["POST /v1/admin/models/engines/pr-alpha/test "]);
    const text = textOf(mainOf(res.text));
    expect(text).toContain(ADMIN_MODELS_WORDS.connected);
    expect(text).toContain(TEST_CONNECTED);
    expect(mainOf(res.text)).toMatch(/<strong class="govuk-tag[^"]*">\s*Connected\s*<\/strong>/);
    const b = await world();
    const none = await postAs(b, `${BETA}&action=test`, {});
    expect(none.status).toBe(200);
    expect(textOf(mainOf(none.text))).toContain(ADMIN_MODELS_WORDS.notConnected);
    expect(textOf(mainOf(none.text))).toContain("This engine has no key on this deployment. Enter one first.");
    // The engine's page offers the test as a form of one button.
    expect(formsOf((await getAs(w, ALPHA)).text).find((f) => f.action === TEST_ALPHA)?.fields).toEqual(["_csrf"]);
  });

  it("MO39: each refusal the Conduit makes is said in its words, never its raw detail, and never as the 502 page", async () => {
    // Removing the engine that is a job's default (`remove_engine`).
    const d = await world();
    const def = await postAs(d, `${ALPHA}&action=remove-engine`, { confirm: "yes" });
    expect(def.status).toBe(422);
    expect(textOf(mainOf(def.text))).toContain("pr-alpha is the default engine for extraction; choose another default first.");
    // A refusal of the defaults, the limits or the test in the Conduit's words; a detail that is not words is a fixed sentence.
    for (const [path, fields] of [
      [DEFAULTS, { default_extraction: "local", default_vision: "local", default_transcription: "local" }],
      [LIMITS_ALPHA, { requests_per_minute: "5", tokens_per_minute: "", budget_tokens: "", budget_period: "" }],
      [TEST_ALPHA, {}],
    ] as const) {
      const w = await world({ settingsAnswer: refusedBy(422, "Refused in the Conduit's own words.") });
      const res = await postAs(w, path, fields);
      expect(res.status, path).toBe(422);
      expect(textOf(mainOf(res.text)), path).toContain("Refused in the Conduit's own words.");
      const raw = await world({ settingsAnswer: { status: 422, body: { detail: [{ loc: ["body"], msg: "raw-validator-text", input: "x" }] } } });
      const shown = await postAs(raw, path, fields);
      expect(shown.text, path).not.toContain("raw-validator-text");
      expect(textOf(mainOf(shown.text)), path).toContain(ADMIN_MODELS_WORDS.settingsRefused);
    }
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("MO40: every write by a person without the right: the 404 page, nothing sent", async () => {
    for (const [path, fields] of [
      [DEFAULTS, { default_extraction: "local", default_vision: "local", default_transcription: "local" }],
      [LIMITS_ALPHA, { requests_per_minute: "5", tokens_per_minute: "", budget_tokens: "", budget_period: "" }],
      [REMOVE_BETA, { confirm: "yes" }],
      [TEST_ALPHA, {}],
    ] as const) {
      const w = await world({ rights: ["administer_system"] });
      expect(rightRefusalProblems(await postAs(w, path, fields), "manage_models"), path).toEqual([]);
      expect(writes(w.conduit), path).toEqual([]);
      expect(calls(w.conduit), path).toEqual(["GET /v1/admin/models"]);
    }
  });

  it("MO41: no anti-forgery token: refused before the handler, nothing sent", async () => {
    for (const path of [DEFAULTS, LIMITS_ALPHA, REMOVE_BETA, TEST_ALPHA]) {
      const w = await world();
      const res = await postAs(w, path, { confirm: "yes" }, null);
      expect(res.status, path).toBe(403);
      expect(w.conduit.calls, path).toEqual([]);
    }
  });

  it("MO42: each form is a plain HTML post with a submit button: no script, no handler, no inline style", async () => {
    const w = await world();
    for (const path of [DEFAULTS, LIMITS_ALPHA, REMOVE_BETA, ALPHA]) {
      const res = await getAs(w, path);
      expect(strip(res.text), path).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
      for (const form of formsOf(res.text)) expect(form.method, path).toBe("post");
      expect(mainOf(res.text), path).toMatch(/<button type="submit"/);
    }
  });
});
