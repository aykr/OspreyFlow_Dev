/**
 * Admin › Models: an engine edited, and a new engine checked then added, on the GOV.UK tree (slice AD3p2; ADR-135 Amendments 2, 4 and
 * 14; ADR-152 decisions 5 and 12; scenario MO, rows MO20 to MO31, of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first; the owner's key
 * rules and his O-A7 (a); SE5's fault class: a key never goes to an address it was not entered for, so a changed address carries its own).
 *
 * The edit form is drawn from what the Conduit holds, never from what was typed; its key field is drawn always (scripts off cannot show it
 * on a change) and sent only when it is not empty. The add is React's two steps: *Check* sends the engine and its key once to
 * `POST /v1/admin/models/checks`, and its answer is the POST's own page, the check's id only in the *Add* and *Cancel* forms' hidden
 * fields; *Add* sends the check, never the key. The proof is the real service over the Models fixture, which refuses what the real
 * routes refuse and records every body (`adminModelsConduit.ts`, `adminModelsWorld.ts`). The key is synthetic and plainly fake.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the edit form drawn for a person the Conduit refuses, or for an engine it does not list                            -> MO20
 *  - an edit sending an empty key, or anything but the engine's own fields                                              -> MO21
 *  - a changed address and its key sent other than once together, or the key kept anywhere                             -> MO22
 *  - a refused edit drawn with what was typed, or the Conduit's words not said                                          -> MO23
 *  - a refused check printing a typed model name or the key, or offering Add                                            -> MO24
 *  - a passed check's id anywhere but the hidden fields, or the key in the result page                                  -> MO25
 *  - Add sending the key again, or anything but one bodiless POST                                                      -> MO26
 *  - a check past its 15 minutes said as the 502 page                                                                   -> MO27
 *  - Cancel by anything but one DELETE                                                                                  -> MO28
 *  - a write by a person without the right sent on, or told anything but the unknown path's page                       -> MO29
 *  - a write without the anti-forgery token carried out                                                                 -> MO30
 *  - a form needing a script                                                                                            -> MO31
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { ADMIN_MODELS_WORDS } from "../../server/views/adminModelsWords.js";
import { FRAME_READS } from "../support/frameRead.js";
import { textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { CHECK_PASSED, CHECK_TOO_OLD, movedWithNoKey, refusedBy, viewBody } from "./adminModelsConduit.js";
import type { Call, ModelsConduit } from "./adminModelsConduit.js";
import { KEY, NOWHERE, SECTION, calls, formsOf, getAs, inputNamed, keyFoundIn, mainOf, modelsWorld, notFoundProblems, postAs, strip, writes } from "./adminModelsWorld.js";

const BETA = `${SECTION}&engine=pr-beta`;
const EDIT_BETA = `${BETA}&edit=1`;
const EDIT_BEDROCK = `${SECTION}&engine=pr-bedrock&edit=1`;
const NEW = `${SECTION}&new=1`;
const NEW_EPSILON = `${NEW}&provider=pr_epsilon`;
const NEW_IAM = `${NEW}&provider=pr_iam`;
const ADD = `${SECTION}&action=add-check`;
const CANCEL = `${SECTION}&action=cancel-check`;
const TYPED_MODEL = "typed-model-name-synthetic";
const TYPED_LABEL = "Typed label synthetic";

const conduits: ModelsConduit[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  while (conduits.length > 0) await conduits.pop()?.stop();
});
const world = (options: Parameters<typeof modelsWorld>[1] = {}) => modelsWorld(conduits, options);

/** The two calls that may carry a key: an edit's PUT and a check's POST, each once. */
const carriesKey = (c: Call): boolean => (c.method === "PUT" && /^\/v1\/admin\/models\/engines\/[^/]+$/.test(c.url)) || (c.method === "POST" && c.url === "/v1/admin/models/checks");
const bodyOf = (w: Awaited<ReturnType<typeof world>>, method: string, url: string): unknown => JSON.parse(w.conduit.calls.find((c) => c.method === method && c.url === url)?.body ?? "null");

/** The edit form's fields as posted when nothing is changed but what `over` changes. */
const betaForm = (over: Record<string, string> = {}): Record<string, string> => ({
  label: "Provider Beta",
  role_extraction: "pr-beta-model-synthetic",
  role_vision: "",
  role_transcription: "",
  api_base: "",
  key: "",
  privacy_contract: "yes",
  contract_reference: "",
  ...over,
});
const epsilonForm = (over: Record<string, string> = {}): Record<string, string> => ({
  label: "Provider Epsilon",
  api_base: "",
  role_extraction: "epsilon-model-synthetic",
  role_vision: "",
  key: KEY,
  contract_reference: "",
  ...over,
});

describe("Admin › Models, an engine edited and a new engine added (the govuk tree)", () => {
  it("MO20: the edit form reads the view first, as the person, and is drawn from what the Conduit holds", async () => {
    const w = await world();
    const res = await getAs(w, EDIT_BETA);
    expect(res.status).toBe(200);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/models", "GET /v1/me/rights", ...FRAME_READS]);
    const form = formsOf(res.text).find((f) => f.action === EDIT_BETA);
    expect(form?.method).toBe("post");
    expect(form?.fields).toEqual(["_csrf", "label", "role_extraction", "role_vision", "role_transcription", "api_base", "key", "privacy_contract", "contract_reference"]);
    expect(inputNamed(res.text, "label")).toContain('value="Provider Beta"');
    expect(inputNamed(res.text, "role_extraction")).toContain('value="pr-beta-model-synthetic"');
    const key = inputNamed(res.text, "key") ?? "";
    expect(key).toMatch(/\btype="password"/);
    expect(key).toMatch(/\bautocomplete="new-password"/);
    expect(key).not.toMatch(/\bvalue=/);
    expect(textOf(mainOf(res.text))).toContain(ADMIN_MODELS_WORDS.editKeyLabel);
    // An engine signed in by the IAM role has no key field and no address (Bedrock's is its region).
    const iam = await getAs(w, EDIT_BEDROCK);
    expect(iam.status).toBe(200);
    expect(inputNamed(iam.text, "key")).toBeUndefined();
    expect(inputNamed(iam.text, "api_base")).toBeUndefined();
    // The engine's page links to it.
    expect(mainOf((await getAs(w, BETA)).text)).toContain('href="/admin?section=models&amp;engine=pr-beta&amp;edit=1"');

    const refused = await world({ rights: ["administer_system"] });
    expect(rightRefusalProblems(await getAs(refused, EDIT_BETA), "manage_models")).toEqual([]);
    expect(calls(refused.conduit)).toEqual(["GET /v1/admin/models"]);
    for (const path of [`${SECTION}&engine=pr-unknown&edit=1`, `${BETA}&edit=yes`, `${BETA}&edit=1&action=key`]) {
      expect(notFoundProblems(await getAs(w, path), await getAs(w, NOWHERE)), path).toEqual([]);
    }
  });

  it("MO21: an edit without a new address is one PUT of the engine's own fields, no key, then a 303 and the banner", async () => {
    const w = await world();
    const sent = await postAs(w, EDIT_BETA, betaForm({ label: "Provider Beta Two" }));
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(BETA);
    expect(writes(w.conduit).length).toBe(1);
    expect(bodyOf(w, "PUT", "/v1/admin/models/engines/pr-beta")).toEqual({
      provider: { name: "pr-beta", label: "Provider Beta Two", roles: { extraction: "pr-beta-model-synthetic" }, api_base: null, privacy_contract: true, contract_reference: null },
    });
    expect(textOf(mainOf((await getAs(w, BETA)).text))).toContain(ADMIN_MODELS_WORDS.engineSaved("Provider Beta Two", false));
    // The kind is sent for an engine that is not a plain provider, as React sends it; the contract's reference only under a contract.
    const b = await world();
    expect((await postAs(b, EDIT_BEDROCK, { label: "Bedrock London", role_extraction: "pr-bedrock-model-synthetic", contract_reference: "DPA-1" })).status).toBe(303);
    expect(bodyOf(b, "PUT", "/v1/admin/models/engines/pr-bedrock")).toEqual({
      provider: { name: "pr-bedrock", label: "Bedrock London", roles: { extraction: "pr-bedrock-model-synthetic" }, api_base: null, privacy_contract: false, contract_reference: null, kind: "bedrock", auth: "iam_role" },
    });
  });

  it("MO22: a new address goes with its key, both in one PUT; the key is in no answer, session record, log line or other call", async () => {
    const w = await world();
    await getAs(w, EDIT_BETA);
    const sent = await postAs(w, EDIT_BETA, betaForm({ api_base: "https://beta-new.example.test/v1", key: KEY }));
    expect(sent.status).toBe(303);
    expect(writes(w.conduit).length).toBe(1);
    const body = bodyOf(w, "PUT", "/v1/admin/models/engines/pr-beta") as { provider: { api_base: string }; key: string };
    expect(body.provider.api_base).toBe("https://beta-new.example.test/v1");
    expect(body.key).toBe(KEY);
    await getAs(w, BETA);
    expect(textOf(mainOf(w.answers.at(-1)?.text ?? ""))).toContain(ADMIN_MODELS_WORDS.engineSaved("Provider Beta", true));
    expect(keyFoundIn(w, carriesKey)).toEqual([]);
    // A key typed for an engine signed in by the IAM role is refused on the page and never sent.
    const iam = await world();
    const toIam = await postAs(iam, EDIT_BEDROCK, { label: "Bedrock London", role_extraction: "pr-bedrock-model-synthetic", key: KEY });
    expect(toIam.status).toBe(409);
    expect(writes(iam.conduit)).toEqual([]);
    expect(keyFoundIn(iam, carriesKey)).toEqual([]);
  });

  it("MO23: a new address with no key is the Conduit's refusal in words; the form drawn again from what is held, never what was typed", async () => {
    const w = await world();
    const res = await postAs(w, EDIT_BETA, betaForm({ api_base: "https://beta-new.example.test/v1", label: TYPED_LABEL, role_extraction: TYPED_MODEL }));
    expect(res.status).toBe(422);
    expect(textOf(mainOf(res.text))).toContain(movedWithNoKey(TYPED_LABEL));
    for (const typed of [TYPED_MODEL, "beta-new.example.test"]) expect(res.text).not.toContain(typed);
    expect(inputNamed(res.text, "label")).toContain('value="Provider Beta"');
    expect(inputNamed(res.text, "key")).not.toMatch(/\bvalue=/);
    // A key that is refused (a space in it) is drawn nowhere either.
    const s = await world();
    const spaced = "sk-test 0000-synthetic";
    const refused = await postAs(s, EDIT_BETA, betaForm({ api_base: "https://beta-new.example.test/v1", key: spaced }));
    expect(refused.status).toBe(422);
    expect(keyFoundIn(s, carriesKey, spaced)).toEqual([]);
    // A field the Conduit names is said in its words, with nothing of what was sent.
    const a = await world();
    const bad = await postAs(a, EDIT_BETA, betaForm({ api_base: "http://plain.example.test", key: KEY }));
    expect(bad.status).toBe(422);
    expect(textOf(mainOf(bad.text))).toContain("The address must start https://");
    expect(bad.text).not.toContain("plain.example.test");
    expect(keyFoundIn(a, carriesKey)).toEqual([]);
  });

  it("MO24: a check refused says each model's fixed words, never a typed model name or the key, and offers no Add", async () => {
    const w = await world({ checkAnswer: { outcome: "model_not_offered", words: "Provider Epsilon does not offer this model by that name." } });
    const page = await getAs(w, NEW);
    expect(mainOf(page.text)).toContain('href="/admin?section=models&amp;new=1&amp;provider=pr_epsilon"');
    const form = await getAs(w, NEW_EPSILON);
    expect(formsOf(form.text).find((f) => f.action === NEW_EPSILON)?.fields).toEqual(["_csrf", "label", "api_base", "role_extraction", "role_vision", "key", "privacy_contract", "contract_reference"]);
    const res = await postAs(w, NEW_EPSILON, epsilonForm({ role_extraction: TYPED_MODEL }));
    expect(res.status).toBe(422);
    expect(textOf(mainOf(res.text))).toContain("Provider Epsilon does not offer this model by that name.");
    expect(res.text).not.toContain(TYPED_MODEL);
    expect(formsOf(res.text).some((f) => f.action === ADD)).toBe(false);
    expect(inputNamed(res.text, "key")).not.toMatch(/\bvalue=/);
    expect(keyFoundIn(w, carriesKey)).toEqual([]);
    // The Conduit's own refusal (no key given to a provider that signs in by one) is said in its words; nothing kept.
    const n = await world();
    const none = await postAs(n, NEW_EPSILON, epsilonForm({ key: "" }));
    expect(none.status).toBe(422);
    expect(textOf(mainOf(none.text))).toContain(ADMIN_MODELS_WORDS.keyEmpty);
    expect(writes(n.conduit)).toEqual([]);
    // A provider signed in by the IAM role: no key field; a key posted to it is refused on the page and never sent.
    const i = await world();
    expect(inputNamed((await getAs(i, NEW_IAM)).text, "key")).toBeUndefined();
    const iam = await postAs(i, NEW_IAM, { label: "Bedrock in London (synthetic)", role_extraction: "vendor.iam-model-synthetic", key: KEY });
    expect(iam.status).toBe(409);
    expect(writes(i.conduit)).toEqual([]);
    expect(keyFoundIn(i, carriesKey)).toEqual([]);
    // A deployment that is local only offers no engine to add.
    const l = await world({ view: viewBody({ local_only: true }) });
    const local = await getAs(l, NEW);
    expect(mainOf(local.text)).not.toContain("provider=pr_epsilon");
    expect(textOf(mainOf(local.text))).toContain("This deployment is local only");
  });

  it("MO25: a check passed is the POST's own page: the fixed words, Add and Cancel, the check's id only in their hidden fields", async () => {
    const w = await world();
    const res = await postAs(w, NEW_EPSILON, epsilonForm());
    expect(res.status).toBe(200);
    expect(writes(w.conduit).length).toBe(1);
    expect(bodyOf(w, "POST", "/v1/admin/models/checks")).toEqual({
      provider: { name: "pr_epsilon", label: "Provider Epsilon", roles: { extraction: "epsilon-model-synthetic" }, api_base: null, privacy_contract: false, contract_reference: null },
      key: KEY,
    });
    expect(textOf(mainOf(res.text))).toContain(CHECK_PASSED);
    const forms = formsOf(res.text);
    expect(forms.find((f) => f.action === ADD)?.fields).toEqual(["_csrf", "check"]);
    expect(forms.find((f) => f.action === CANCEL)?.fields).toEqual(["_csrf", "check"]);
    const id = "chk-held-1";
    const hidden = mainOf(res.text).match(new RegExp(`<input type="hidden" name="check" value="${id}">`, "g")) ?? [];
    expect(hidden.length).toBe(2);
    expect(mainOf(res.text).split(id).length - 1).toBe(2);
    expect(res.headers["location"]).toBeUndefined();
    expect(keyFoundIn(w, carriesKey)).toEqual([]);
    // The typed address of a provider with its own is sent only when one is typed (React's *Change*).
    const g = await world();
    expect((await postAs(g, NEW_EPSILON, epsilonForm({ api_base: "https://front.example.test/v1" }))).status).toBe(200);
    expect((bodyOf(g, "POST", "/v1/admin/models/checks") as { provider: { api_base: string } }).provider.api_base).toBe("https://front.example.test/v1");
  });

  it("MO26: Add is one POST with no body, then a 303 to the section and its banner; the key is never sent again", async () => {
    const w = await world();
    await postAs(w, NEW_EPSILON, epsilonForm());
    w.conduit.calls.splice(0);
    const added = await postAs(w, ADD, { check: "chk-held-1" });
    expect(added.status).toBe(303);
    expect(added.headers["location"]).toBe(SECTION);
    expect(writes(w.conduit)).toEqual(["POST /v1/admin/models/checks/chk-held-1/add "]);
    const section = await getAs(w, SECTION);
    expect(textOf(mainOf(section.text))).toContain(ADMIN_MODELS_WORDS.engineAdded("Provider Epsilon"));
    expect(textOf(mainOf(section.text))).toContain("Provider Epsilon (pr_epsilon)");
    expect(keyFoundIn(w, () => false)).toEqual([]);
  });

  it("MO27: Add after the check's 15 minutes is said in the Conduit's words, not the 502 page; a check not held is sent nothing", async () => {
    const w = await world({ addAnswer: refusedBy(410, CHECK_TOO_OLD) });
    await postAs(w, NEW_EPSILON, epsilonForm());
    const res = await postAs(w, ADD, { check: "chk-held-1" });
    expect(res.status).toBe(410);
    expect(textOf(mainOf(res.text))).toContain(CHECK_TOO_OLD);
    expect(textOf(mainOf(res.text))).not.toContain(ADMIN_MODELS_WORDS.unreadable);
    w.conduit.calls.splice(0);
    const gone = await postAs(w, ADD, { check: "chk-not-held" });
    expect(gone.status).toBe(410);
    expect(textOf(mainOf(gone.text))).toContain(ADMIN_MODELS_WORDS.checkGone);
    expect(writes(w.conduit)).toEqual([]);
    for (const check of ["../x", ""]) expect(notFoundProblems(await postAs(w, ADD, { check }), await getAs(w, NOWHERE)), check).toEqual([]);
  });

  it("MO28: Cancel is one DELETE of the check, then a 303 to the section and its banner", async () => {
    const w = await world();
    await postAs(w, NEW_EPSILON, epsilonForm());
    w.conduit.calls.splice(0);
    const cancelled = await postAs(w, CANCEL, { check: "chk-held-1" });
    expect(cancelled.status).toBe(303);
    expect(writes(w.conduit)).toEqual(["DELETE /v1/admin/models/checks/chk-held-1 "]);
    expect(textOf(mainOf((await getAs(w, SECTION)).text))).toContain(ADMIN_MODELS_WORDS.checkCancelled("Provider Epsilon"));
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("MO29: every write by a person without the right: the 404 page, nothing sent, the key nowhere", async () => {
    for (const [path, fields] of [
      [EDIT_BETA, betaForm({ api_base: "https://beta-new.example.test/v1", key: KEY })],
      [NEW_EPSILON, epsilonForm()],
      [ADD, { check: "chk-1" }],
      [CANCEL, { check: "chk-1" }],
    ] as const) {
      const w = await world({ rights: ["administer_system"] });
      // 0.7.5 batch 5 (slice A11; REQ-044): the right named, where it was the 404 page.
      expect(rightRefusalProblems(await postAs(w, path, fields), "manage_models"), path).toEqual([]);
      expect(writes(w.conduit), path).toEqual([]);
      expect(calls(w.conduit), path).toEqual(["GET /v1/admin/models"]);
      expect(keyFoundIn(w, carriesKey)).toEqual([]);
    }
    // The add pages are reads too (rule 4).
    const r = await world({ rights: ["administer_system"] });
    for (const path of [NEW, NEW_EPSILON]) expect(rightRefusalProblems(await getAs(r, path), "manage_models"), path).toEqual([]);
    const w = await world();
    for (const path of [`${NEW}&provider=pr_unknown`, `${NEW}&provider=pr_epsilon&provider=pr_iam`, `${SECTION}&new=yes`, ADD, CANCEL]) {
      expect(notFoundProblems(await getAs(w, path), await getAs(w, NOWHERE)), path).toEqual([]);
    }
  });

  it("MO30: no anti-forgery token: refused before the handler, nothing sent, the key in no log line", async () => {
    for (const [path, fields] of [
      [EDIT_BETA, betaForm({ api_base: "https://beta-new.example.test/v1", key: KEY })],
      [NEW_EPSILON, epsilonForm()],
      [ADD, { check: "chk-1" }],
    ] as const) {
      const w = await world();
      const res = await postAs(w, path, fields, null);
      expect(res.status, path).toBe(403);
      expect(w.conduit.calls).toEqual([]);
      expect(keyFoundIn(w, carriesKey)).toEqual([]);
    }
  });

  it("MO31: each step is a plain HTML form with a submit button: no script, no handler, no inline style", async () => {
    const w = await world();
    const pages = [await getAs(w, EDIT_BETA), await getAs(w, NEW), await getAs(w, NEW_EPSILON), await postAs(w, NEW_EPSILON, epsilonForm())];
    for (const res of pages) {
      expect(strip(res.text)).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
      for (const form of formsOf(res.text)) expect(form.method).toBe("post");
    }
    for (const res of [pages[0], pages[2], pages[3]]) expect(mainOf(res?.text ?? "")).toMatch(/<button type="submit"/);
  });
});
