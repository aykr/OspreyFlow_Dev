/**
 * The rule editor's pages, step 1 (B6, RULE-ED; the owner's R113 of 6 December 2026; ADR-146 Amendment 9): up to five conditions on
 * any type the dataset's model declares, a count in a time window, Preview on the last 90 days within the rule's one dataset, Test,
 * Deploy by a holder of Deploy alert rules never the writer, and a draft that never runs. Through the kit: the real app, the recorded
 * Conduit (`test/recorded/rule-editor.json`, synthetic), scripts off. The walks are `keyboard/rule-editor.spec.ts` and
 * `scripts-off/rule-editor.spec.ts`.
 *
 * Which test fails if the invariant is broken (rules 12 and 15):
 *  - a condition not offered from the subject's own properties, or not saved with the rest of the draft as it was -> RE1
 *  - a test that does not fit its property, a value missing or malformed, or a count out of range, sent at all  -> RE2
 *  - the route's refusal of a condition not said at its field                                                    -> RE3
 *  - a removal taking more than its own condition or the count, or a sixth condition offered                    -> RE4
 *  - the preview over the case's data, not the rule's one dataset, or a count drawn as a bare number           -> RE5
 *  - the writer offered Deploy, or Deploy offered before Test                                                    -> RE6
 *  - another holder's Deploy not sent, or not said                                                               -> RE7
 *  - a draft said on the list or its page as anything but never running                                          -> RE8
 *  - a draft no one else can reach from the rule's own page, so no one can deploy it                              -> RE9
 *  - a private rule's owner sent to another holder (no one else can read it), or offered Deploy for a draft that
 *    would share it (FE13 (a))                                                                                      -> RE11
 *  - the page's word for a private rule drifting from the store's (`test/fixtures/private-rule-shapes.json`)     -> RE14
 *  - a refusal to share a private rule, at Deploy or at a save, drawn as anything but the route's words, or a save's
 *    typed frame lost (FE13 (b))                                                                                     -> RE12, RE13
 *  - a link not chosen from the subject's own link types, or sent with its blanks missing                         -> RL1, RL2
 *  - a screening list offered that the dataset may not read, or for a subject that is not screened               -> RL3
 *  - a link's removal taking anything else with it                                                               -> RL4
 *  - an area's corners sent malformed, too few or too many, or off the globe; its link type missing or not one to a
 *    Location (a hand-posted one: the page chooses a single place link already, RV4)                              -> RA1, RA2
 *  - a saved area lost when its page is opened again                                                               -> RA3
 *  - a pattern rule from someone else's pattern, or sent with its blanks missing; a pattern draft deployable by its
 *    writer or offered a sentence's Preview                                                                         -> RP1 to RP3
 *  - a pattern rule's page not saying it runs After each load is saved, or offering it a schedule (R117)            -> RP5
 *  - a pattern rule's severity not chosen, not sent, sent when not offered, or not said on its draft (S4)           -> RP6
 *  - a pattern rule's own page saying its cap in nodes, or that it runs anything but After each load is saved     -> RP7
 *  - a pattern rule's own page not saying its severity (the S4 review's S2)                                       -> RP8
 *  - a pattern rule's severity listed in another order than the prototype's High, Medium, Low (S3)                 -> RP9
 *  - the drawn pattern not shown on a pattern rule's new page or its draft (S3)                                -> RP10
 *  - Write a new rule saying no sentence before a save, or asking one of anything but the form's choices (S3)  -> RS5
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { ownerAlone, readDraftVersion, readHeldRule } from "../../server/views/ruleEditorWords.js";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { OpenedPage, Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { NOT_SHARED_BODY, privateRule, refusingToShare, swapped } from "./rulePrivateWorlds.js";

afterEach(closeAll);

const REC = "rule-editor";
const CASE = "case-b4";
const NEW = `/rules?case=${CASE}&new=1`;
const DRAFT = `/rules?case=${CASE}&draft=rule-ed-1`;
const R = `/v1/investigations/${CASE}/rules`;

const doc = (html: string): Document => new JSDOM(html).window.document;
/** The requests the page made with no body (Test and Deploy), as `"METHOD /path"`. */
const called = (page: OpenedPage, request: string): string[] => page.calls.filter((c) => c === request);
const sent = (page: OpenedPage, request: string): unknown[] => page.conduit.sent.filter((s) => s.request === request).map((s) => JSON.parse(s.body) as unknown);

/** The recording answering one request differently. */
function with_(changes: Record<string, unknown>, rec: Recording = recording(REC)): Recording {
  return { answers: [...Object.entries(changes).map(([request, body]) => ({ request, status: 200, body })), ...rec.answers.filter((a) => !(a.request in changes))] };
}
const DRAFT_BODY = recording(REC).answers.find((a) => a.request === `GET ${R}/rule-ed-1/draft`)?.body as Record<string, unknown>;
/** Another holder of Deploy alert rules, who did not write the draft. */
const DEPLOYER = { "GET /v1/me": { id: "sub-deployer", clearance: "OFFICIAL", org_unit: "unit-1", roles: ["rule_author"], receivable_handling_codes: [] } };
const TESTED = { [`GET ${R}/rule-ed-1/draft`]: { ...DRAFT_BODY, tested_at: "2026-12-06T10:00:00Z", tested_by: "sub-writer", tested_days: 30 } };

const CONDITION = `${DRAFT}&condition=new`;
const COUNT = `${DRAFT}&count=1`;
const SAVED_SENTENCE = (DRAFT_BODY["params"] as { sentence: Record<string, unknown> }).sentence;
/** The body of each draft save the page sent. */
const puts = (page: OpenedPage): { name: string; sentence: Record<string, unknown> }[] => sent(page, `PUT ${R}/rule-ed-1/draft`) as { name: string; sentence: Record<string, unknown> }[];
const words = (html: string, selector: string): string[] => Array.from(doc(html).querySelectorAll(selector)).map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim());
const buttonsOf = (html: string): string[] => words(html, "main button");
const ANOTHER_DEPLOYS = "You wrote this draft, so another holder of Deploy alert rules deploys it.";
const OWNER_DEPLOYS = "This rule is private: its alerts reach you alone, so you deploy it yourself.";
const OWNER_UNTESTED = "This rule is private, so you deploy it yourself once it is tested.";

describe("the rule editor's conditions and count, one at a time on a draft (R113, parts 1 and 3)", () => {
  it("RE1: the draft lists its conditions and count in words; Add a condition offers the subject's own properties and saves the draft with it", async () => {
    const page = await openPage(DRAFT, { recording: REC });
    expect(page.status).toBe(200);
    // Each value cell holds the condition in words and then its own remove form (the pack's summary list takes no form in its actions
    // cell), so the words are the cell's first text.
    const said = Array.from(doc(page.html).querySelectorAll("#conditions .govuk-summary-list__value")).map((e) => (e.firstChild?.textContent ?? "").trim());
    expect(said).toEqual(["family name is Okafor", "date of birth is between 1 January 1980 and 31 December 1990"]);
    expect(page.text).toContain("Called a Phone 3 or more times in 14 days");
    await checkPage(page);
    const adding = await follow(page, "Add a condition");
    expect(adding.url).toBe(CONDITION);
    // Only the properties the dataset's model declares for the rule's subject (a Person), as radios.
    expect(Array.from(doc(adding.html).querySelectorAll("input[name=property]")).map((i) => i.getAttribute("value"))).toEqual(["family_name", "date_of_birth", "height_cm", "wing"]);
    await checkPage(adding);
    const added = await submit(adding, { button: "Add the condition" }, { property: "wing", test: "one_of", value: "A, F" });
    expect(added.url).toBe(`${DRAFT}&done=saved`);
    const [body] = puts(added);
    expect(body?.sentence["conditions"]).toEqual([...(SAVED_SENTENCE["conditions"] as unknown[]), { op: "one_of", property: "wing", values: ["A", "F"] }]);
    // Everything else as saved: the frame, the count.
    expect(body?.sentence["frequency"]).toEqual(SAVED_SENTENCE["frequency"]);
    expect([body?.name, body?.sentence["subject"], body?.sentence["severity"]]).toEqual(["Okafor's calls", "Person", "high"]);
  }, 20_000); // two whole-page checks: more than the default 5 s when the files run side by side

  it("RE2: a test that does not fit, a value missing or malformed, or a count out of range is said at its field and nothing is sent", async () => {
    const adding = await openPage(CONDITION, { recording: REC });
    for (const [fields, field] of [
      [{ property: "family_name", test: "above", value: "3" }, "test"],
      [{ property: "height_cm", test: "above", value: "tall" }, "value"],
      [{ property: "family_name", test: "equals", value: "" }, "value"],
      [{ property: "wing", test: "one_of", value: "A" }, "value"],
      [{ property: "date_of_birth", test: "within_time", value: "1980 to 1990" }, "value"],
      [{ test: "equals", value: "Okafor" }, "property"],
    ] as [Record<string, string>, string][]) {
      const wrong = await submit(adding, { button: "Add the condition" }, fields);
      expect(wrong.status, JSON.stringify(fields)).toBe(400);
      expect(doc(wrong.html).querySelector(`.govuk-error-summary a[href="#${field}"]`), JSON.stringify(fields)).not.toBeNull();
      expect(doc(wrong.html).getElementById(`${field}-error`), JSON.stringify(fields)).not.toBeNull();
      expect(puts(wrong), JSON.stringify(fields)).toEqual([]);
    }
    const counting = await openPage(COUNT, { recording: REC });
    // Only the dated links that touch the subject can be counted.
    expect(Array.from(doc(counting.html).querySelectorAll("input[name=link]")).map((i) => i.getAttribute("value"))).toEqual(["called", "present_at"]);
    for (const [fields, field] of [
      [{ link: "called", at_least: "1", days: "14" }, "at_least"],
      [{ link: "called", at_least: "3", days: "400" }, "days"],
    ] as [Record<string, string>, string][]) {
      const wrong = await submit(counting, { button: "Set the count" }, fields);
      expect(wrong.status, field).toBe(400);
      expect(doc(wrong.html).getElementById(`${field}-error`), field).not.toBeNull();
      expect(puts(wrong), field).toEqual([]);
    }
  });

  it("RE3: the route's refusal of the condition is said at its field, in its words, the condition page keeping what was typed", async () => {
    const refusal = { error: "sentence_refused", blank: "conditions[2]", reason: "sensitive", detail: "Person.wing is marked sensitivity: high, so a rule cannot test it" };
    const rec: Recording = { answers: [{ request: `PUT ${R}/rule-ed-1/draft`, status: 422, body: refusal }, ...recording(REC).answers.filter((a) => a.request !== `PUT ${R}/rule-ed-1/draft`)] };
    const adding = await openPage(CONDITION, { recording: rec });
    const refused = await submit(adding, { button: "Add the condition" }, { property: "wing", test: "equals", value: "A" });
    expect(refused.status).toBe(400);
    expect(doc(refused.html).getElementById("property-error")?.textContent).toContain("so a rule cannot test it");
    expect((doc(refused.html).querySelector("input[name=value]") as HTMLInputElement | null)?.value).toBe("A");
  });

  it("RE4: a condition and the count are removed by their own buttons, the rest saved as it was; five conditions offer no sixth", async () => {
    const page = await openPage(DRAFT, { recording: REC });
    const removed = await submit(page, { button: "Remove the condition: family name is Okafor" }, {});
    expect(puts(removed)[0]?.sentence["conditions"]).toEqual([(SAVED_SENTENCE["conditions"] as unknown[])[1]]);
    expect(puts(removed)[0]?.sentence["frequency"]).toEqual(SAVED_SENTENCE["frequency"]);
    const again = await openPage(DRAFT, { recording: REC });
    const uncounted = await submit(again, { button: "Remove the count" }, {});
    expect(puts(uncounted)[0]?.sentence["frequency"]).toBeNull();
    const five = Array.from({ length: 5 }, (_, i) => ({ op: "equals", property: "family_name", value: `Name ${i}` }));
    const full = await openPage(DRAFT, { recording: with_({ [`GET ${R}/rule-ed-1/draft`]: { ...DRAFT_BODY, params: { typology: "sentence", sentence: { ...SAVED_SENTENCE, conditions: five } } } }) });
    expect(words(full.html, "main a")).not.toContain("Add a condition");
    expect(full.text).toContain("A rule has at most five conditions.");
  });
});

describe("Preview, Test and Deploy on a draft (R113, parts 6, 7 and 8)", () => {
  it("RE5: Preview on the last 90 days runs the draft within its one dataset and says the count in words, never a bare number", async () => {
    const page = await openPage(DRAFT, { recording: REC });
    const previewed = await submit(page, { button: "Preview on the last 90 days" }, {});
    expect(previewed.status).toBe(200);
    const [body] = sent(previewed, `POST ${R}/preview`) as { dataset_id: string; sentence: { subject: string } }[];
    expect(body?.dataset_id).toBe("ds-b4");
    expect(body?.sentence.subject).toBe("Person");
    expect(previewed.text).toContain("Over the last 90 days, in Harbour calls, this rule would have raised 3 alerts.");
    await checkPage(previewed);
  });

  it("RE6: the writer may test their draft but is never offered Deploy; Deploy is never offered before Test", async () => {
    const page = await openPage(DRAFT, { recording: REC });
    const buttons = Array.from(doc(page.html).querySelectorAll("main button")).map((b) => (b.textContent ?? "").trim());
    expect(buttons).toContain("Test over the last 30 days");
    expect(buttons).not.toContain("Deploy the rule");
    expect(page.text).toContain("You wrote this draft, so another holder of Deploy alert rules deploys it.");
    const tested = await submit(page, { button: "Test over the last 30 days" }, {});
    expect(tested.status).toBe(200);
    expect(called(tested, `POST ${R}/rule-ed-1/test`)).toHaveLength(1);
    expect(tested.text).toContain("Over the last 30 days it would have raised 1 alert.");
    const another = await openPage(DRAFT, { recording: with_(DEPLOYER) });
    expect(Array.from(doc(another.html).querySelectorAll("main button")).map((b) => (b.textContent ?? "").trim())).not.toContain("Deploy the rule");
    expect(another.text).toContain("It can be deployed once it is tested.");
  });

  it("RE7: another holder of Deploy alert rules deploys a tested draft, and the page says it is live", async () => {
    const page = await openPage(DRAFT, { recording: with_({ ...DEPLOYER, ...TESTED }) });
    const deployed = await submit(page, { button: "Deploy the rule" }, {});
    expect(called(deployed, `POST ${R}/rule-ed-1/make-live`)).toHaveLength(1);
    expect(deployed.text).toContain("“Okafor's calls” is deployed. It now runs");
    // A holder without Deploy alert rules is offered no Deploy.
    const noRight = await openPage(DRAFT, { recording: with_({ ...DEPLOYER, ...TESTED, "GET /v1/me/rights": { rights: ["author_rules", "read_alert_queue", "triage_alerts"] } }) });
    expect(Array.from(doc(noRight.html).querySelectorAll("main button")).map((b) => (b.textContent ?? "").trim())).not.toContain("Deploy the rule");
  });

  it("RE9: a rule's own page leads to its draft, where it is previewed, tested and deployed", async () => {
    const page = await openPage(`/rules?case=${CASE}&rule=rule-ed-1`, { recording: REC });
    expect(page.status).toBe(200);
    const link = Array.from(doc(page.html).querySelectorAll("main a")).find((a) => (a.textContent ?? "").trim() === "Open the draft: preview, test and deploy");
    expect(link?.getAttribute("href")).toBe(DRAFT);
  });

  it("RE10: the dataset choice never says making the rule live waits for a second person (ADR-146 Amendment 9; the review's M2)", async () => {
    const offers = recording(REC).answers.find((a) => a.request === `GET ${R}/datasets`)?.body as Record<string, unknown>[];
    const two = [{ ...offers[0], second_person: true }, { ...offers[0], id: "ds-b4-radio", name: "Harbour radio log", second_person: true }];
    const page = await openPage(`/rules?case=${CASE}&new=1`, { recording: with_({ [`GET ${R}/datasets`]: two }) });
    expect(page.text).toContain("Which dataset does this rule watch?");
    expect(page.text).not.toContain("waits for a second person");
  });

  // FE13 (a), after R208 (2): the store lets a private rule's owner make it live alone while the draft keeps it private, and no one else
  // can read the rule, so "another holder deploys it" sent its owner nowhere.
  it("RE11 (FE13 (a)): a private rule's owner, who wrote its draft, is told they deploy it themselves, and does once it is tested", async () => {
    const untested = await openPage(DRAFT, { recording: privateRule("sentence") });
    expect(buttonsOf(untested.html)).not.toContain("Deploy the rule");
    expect(untested.text).toContain(OWNER_UNTESTED);
    expect(untested.text).not.toContain(ANOTHER_DEPLOYS);
    // Private by its sentence, and by its just_me column (a rule live before S1 holding the case's sentence): the owner deploys.
    for (const shape of ["sentence", "column"] as const) {
      const page = await openPage(DRAFT, { recording: privateRule(shape, { tested: true }) });
      expect(buttonsOf(page.html), shape).toContain("Deploy the rule");
      expect(page.text, shape).toContain(OWNER_DEPLOYS);
      expect(page.text, shape).not.toContain(ANOTHER_DEPLOYS);
      const deployed = await submit(page, { button: "Deploy the rule" }, {});
      expect(called(deployed, `POST ${R}/rule-ed-1/make-live`), shape).toHaveLength(1);
      expect(deployed.text, shape).toContain("“Okafor's calls” is deployed. It now runs, and its alerts reach you alone.");
      expect(deployed.text, shape).not.toContain("reach the case's queue");
    }
    // The route still asks Deploy alert rules of the owner: without it, the right is named and nothing is offered.
    const noRight = await openPage(DRAFT, { recording: swapped([{ request: "GET /v1/me/rights", status: 200, body: { rights: ["author_rules", "read_alert_queue", "triage_alerts"] } }], privateRule("sentence", { tested: true })) });
    expect(buttonsOf(noRight.html)).not.toContain("Deploy the rule");
    expect(noRight.text).toContain("Deploying a rule needs the right Deploy alert rules.");
    // A draft that would share the rule (saved before S1): never the owner's alone, so the writer is offered no Deploy, as the store holds.
    const widening = await openPage(DRAFT, { recording: privateRule("sentence", { draftScope: "this_case", tested: true }) });
    expect(buttonsOf(widening.html)).not.toContain("Deploy the rule");
    expect(widening.text).toContain(ANOTHER_DEPLOYS);
    // A shared rule's writer is still sent to another holder (RE6's world, tested).
    const shared = await openPage(DRAFT, { recording: with_(TESTED) });
    expect(buttonsOf(shared.html)).not.toContain("Deploy the rule");
    expect(shared.text).toContain(ANOTHER_DEPLOYS);
  });

  it("RE14 (FE13, rule 12): the page's owner-alone word agrees with the store's table of private rules, row for row", () => {
    // One checked-in table both sides read: the store's kept_just_for_its_owner is held to it by
    // `the build repository's tests/services/api/test_private_rule_shapes.py`; here the page's, through its own readers of the rules list and draft.
    const table = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "private-rule-shapes.json"), "utf8")) as {
      rules: Record<string, { just_me: boolean; params: unknown; private: boolean }>;
      drafts: Record<string, { params: Record<string, unknown> }>;
      private_after: Record<string, Record<string, boolean>>;
    };
    const differ: string[] = [];
    let alone = 0;
    for (const [ruleName, rule] of Object.entries(table.rules)) {
      const held = readHeldRule({ id: "r-t", owner_id: "owner-t", just_me: rule.just_me, params: rule.params });
      for (const [draftName, draft] of Object.entries(table.drafts)) {
        const version = readDraftVersion({ name: "t", proposed_by: "owner-t", params: draft.params });
        if (version === undefined) throw new Error(`the draft "${draftName}" is not read as a draft`);
        const expected = rule.private && table.private_after[ruleName]?.[draftName] === true;
        if (ownerAlone(held, version, "owner-t") !== expected) differ.push(`${ruleName} / ${draftName}: expected ${expected}`);
        // Never for anyone but its owner, nor for a reader the page could not name.
        if (ownerAlone(held, version, "someone-else") || ownerAlone(held, version, undefined)) differ.push(`${ruleName} / ${draftName}: not the owner`);
        if (expected) alone += 1;
      }
    }
    expect(differ).toEqual([]);
    // Of something: some pairs are the owner's alone, some are not.
    expect(alone).toBeGreaterThan(0);
    expect(alone).toBeLessThan(Object.keys(table.rules).length * Object.keys(table.drafts).length);
  });

  it("RE12 (FE13 (b)): Deploy refused as sharing a private rule says the route's words, never that the rule changed", async () => {
    const page = await openPage(DRAFT, { recording: refusingToShare(privateRule("sentence", { tested: true })) });
    const refused = await submit(page, { button: "Deploy the rule" }, {});
    expect(refused.status).toBe(409);
    expect(refused.text).toContain(NOT_SHARED_BODY.message);
    expect(refused.text).not.toContain("it changed, or is no longer a tested draft");
  });

  it("RE13 (FE13 (b), S1): a save that would share a private rule says the route's words and keeps what was typed; an editor's save says them too", async () => {
    const page = await openPage(DRAFT, { recording: refusingToShare(privateRule("sentence")) });
    const typed = "Okafor's calls, for the case";
    const refused = await submit(page, { button: "Save as a draft" }, { name: typed, scope: "this_case" });
    expect(refused.status).toBe(409);
    expect(refused.text).toContain(NOT_SHARED_BODY.message);
    expect(refused.text).not.toContain("Page not found");
    expect(puts(refused).at(-1)?.sentence["scope"]).toBe("this_case");
    // The reader's input kept: the name as typed and the scope chosen, on the draft's own page with its editor.
    const form = doc(refused.html);
    expect((form.querySelector("input[name=name]") as HTMLInputElement | null)?.value).toBe(typed);
    expect((form.querySelector("input[name=scope]:checked") as HTMLInputElement | null)?.value).toBe("this_case");
    expect(buttonsOf(refused.html)).toContain("Test over the last 30 days");
    // The editor's own saves keep the draft's sentence; one refused as sharing (a draft saved before S1) says the same words.
    const uncounted = await submit(page, { button: "Remove the count" }, {});
    expect(uncounted.text).toContain(NOT_SHARED_BODY.message);
    expect(uncounted.text).not.toContain("This rule cannot be changed now");
  });

  it("RE8: a draft is said never to run, on its page and on the list of every alert rule", async () => {
    const page = await openPage(DRAFT, { recording: REC });
    expect(page.text).toContain("A draft never runs.");
    const list = await openPage(`/rules?case=${CASE}`, {
      recording: with_({ [`GET /v1/investigations/${CASE}/alert-sources`]: { sources: [{ id: "rule-ed-1", rule_id: "rule-ed-1", name: "Okafor's calls", source: "rule", kind: "rule", maker: "sub-writer", owner: "sub-writer", state: "draft", severity: "high", suppressed: [], alerts_30_days: 0 }] } }),
    });
    expect(list.text).toContain("Draft: never runs");
  });
});

describe("the rule's one link, on its own pages (R113, part 2)", () => {
  const LINK = `${DRAFT}&link=1`;
  /** The draft with `sentence` changed. */
  const drafted = (sentence: Record<string, unknown>): Recording =>
    with_({ [`GET ${R}/rule-ed-1/draft`]: { ...DRAFT_BODY, params: { typology: "sentence", sentence: { ...SAVED_SENTENCE, ...sentence } } } });

  it("RL1: a draft with no link offers one; its kind is chosen first, then a link type the subject has; the draft saved with it", async () => {
    const page = await openPage(DRAFT, { recording: REC });
    expect(page.text).toContain("No link: the item alone is enough.");
    const kinds = await follow(page, "Add a link");
    expect(kinds.url).toBe(LINK);
    expect(Array.from(doc(kinds.html).querySelectorAll("input[name=kind]")).map((i) => i.getAttribute("value"))).toEqual(["linked", "at_location", "within_steps", "on_hotlist", "on_screening_list"]);
    await checkPage(kinds);
    const linked = await submit(kinds, { button: "Continue" }, { kind: "linked" });
    expect(linked.url).toBe(`${DRAFT}&link=linked`);
    expect(Array.from(doc(linked.html).querySelectorAll("input[name=link_type]")).map((i) => i.getAttribute("value"))).toEqual(["called", "owns", "present_at"]);
    await checkPage(linked);
    const set = await submit(linked, { button: "Set the link" }, { link_type: "owns" });
    expect(set.url).toBe(`${DRAFT}&done=saved`);
    const [body] = puts(set);
    expect(body?.sentence["relationship"]).toEqual({ kind: "linked", link_type: "owns" });
    expect(body?.sentence["conditions"]).toEqual(SAVED_SENTENCE["conditions"]);
  }, 20_000);

  it("RL2: within a number of steps of a kind of item: both said at their fields when missing, and sent when chosen", async () => {
    const steps = await openPage(`${DRAFT}&link=within_steps`, { recording: REC });
    const wrong = await submit(steps, { button: "Set the link" }, {});
    expect(wrong.status).toBe(400);
    for (const field of ["other_type", "steps"]) expect(doc(wrong.html).getElementById(`${field}-error`), field).not.toBeNull();
    expect(puts(wrong)).toEqual([]);
    const set = await submit(steps, { button: "Set the link" }, { other_type: "Phone", steps: "2" });
    expect(puts(set)[0]?.sentence["relationship"]).toEqual({ kind: "within_steps", steps: 2, other_type: "Phone" });
  });

  it("RL3: a screening list is chosen from the dataset's own screening lists only, and offered only for a person or an organisation", async () => {
    const screening = await openPage(`${DRAFT}&link=on_screening_list`, { recording: REC });
    expect(Array.from(doc(screening.html).querySelectorAll("input[name=list_id]")).map((i) => i.getAttribute("value"))).toEqual(["list-watch"]);
    const set = await submit(screening, { button: "Set the link" }, { list_id: "list-watch" });
    expect(puts(set)[0]?.sentence["relationship"]).toEqual({ kind: "on_screening_list", list_id: "list-watch" });
    const phone = await openPage(LINK, { recording: drafted({ subject: "Phone", conditions: [], frequency: null }) });
    expect(Array.from(doc(phone.html).querySelectorAll("input[name=kind]")).map((i) => i.getAttribute("value"))).not.toContain("on_screening_list");
    expect((await openPage(`${DRAFT}&link=on_screening_list`, { recording: drafted({ subject: "Phone", conditions: [], frequency: null }) })).status).toBe(404);
  });

  it("RL4: a hotlist link is set with nothing more to choose; a draft's link is said in words and removed by its own button", async () => {
    const hotlist = await openPage(`${DRAFT}&link=on_hotlist`, { recording: REC });
    const set = await submit(hotlist, { button: "Set the link" }, {});
    expect(puts(set)[0]?.sentence["relationship"]).toEqual({ kind: "on_hotlist" });
    const page = await openPage(DRAFT, { recording: drafted({ relationship: { kind: "linked", link_type: "owns" } }) });
    expect(page.text).toContain("Owns a Phone");
    const removed = await submit(page, { button: "Remove the link" }, {});
    expect(puts(removed)[0]?.sentence["relationship"]).toBeNull();
    expect(puts(removed)[0]?.sentence["conditions"]).toEqual(SAVED_SENTENCE["conditions"]);
  });
});

describe("a drawn area: present at a place inside it (R113, part 4)", () => {
  const AREA = `${DRAFT}&link=at_location`;
  const CORNERS = "54.9701, -1.6102\n54.9712, -1.6050\n54.9688, -1.6031\n54.9679, -1.6090";

  it("RA1: the area's link type is one the subject has to a Location; its corners are typed one to a line and sent as the area", async () => {
    const page = await openPage(AREA, { recording: REC });
    expect(page.status).toBe(200);
    expect(Array.from(doc(page.html).querySelectorAll("input[name=link_type]")).map((i) => i.getAttribute("value"))).toEqual(["present_at"]);
    await checkPage(page);
    const set = await submit(page, { button: "Set the link" }, { link_type: "present_at", area_name: "the perimeter road", corners: CORNERS });
    expect(set.url).toBe(`${DRAFT}&done=saved`);
    expect(puts(set)[0]?.sentence["relationship"]).toEqual({
      kind: "at_location",
      link_type: "present_at",
      area: {
        name: "the perimeter road",
        points: [
          { lat: 54.9701, lon: -1.6102 },
          { lat: 54.9712, lon: -1.605 },
          { lat: 54.9688, lon: -1.6031 },
          { lat: 54.9679, lon: -1.609 },
        ],
      },
    });
  });

  it("RA2: fewer than three corners, more than 64, a corner off the globe or not a pair, or no name is said at its field and nothing is sent", async () => {
    const page = await openPage(AREA, { recording: REC });
    for (const [fields, field] of [
      [{ link_type: "present_at", area_name: "x", corners: "54.97, -1.61\n54.98, -1.60" }, "corners"],
      [{ link_type: "present_at", area_name: "x", corners: Array.from({ length: 65 }, (_, i) => `54.${i}, -1.6`).join("\n") }, "corners"],
      [{ link_type: "present_at", area_name: "x", corners: "95, -1.61\n54.98, -1.60\n54.96, -1.62" }, "corners"],
      [{ link_type: "present_at", area_name: "x", corners: "54.97 -1.61\n54.98, -1.60\n54.96, -1.62" }, "corners"],
      [{ link_type: "present_at", area_name: "", corners: CORNERS }, "area_name"],
      // The re-check's M-R1: no link type sent (posted by hand: the page chooses the one), and a link that is not to a Location.
      [{ link_type: "", area_name: "x", corners: CORNERS }, "link_type"],
      [{ link_type: "owns", area_name: "x", corners: CORNERS }, "link_type"],
    ] as [Record<string, string>, string][]) {
      const wrong = await submit(page, { button: "Set the link" }, fields);
      expect(wrong.status, field).toBe(400);
      expect(doc(wrong.html).getElementById(`${field}-error`), field).not.toBeNull();
      expect(puts(wrong), field).toEqual([]);
    }
  });

  it("RA3: a saved area is said in words on the draft and drawn back into its page as typed", async () => {
    const area = { name: "the perimeter road", points: [{ lat: 54.9701, lon: -1.6102 }, { lat: 54.9712, lon: -1.605 }, { lat: 54.9688, lon: -1.6031 }] };
    const rec = with_({ [`GET ${R}/rule-ed-1/draft`]: { ...DRAFT_BODY, params: { typology: "sentence", sentence: { ...SAVED_SENTENCE, relationship: { kind: "at_location", link_type: "present_at", area } } } } });
    const page = await openPage(DRAFT, { recording: rec });
    expect(page.text).toContain("Present at a Location inside the perimeter road");
    const again = await openPage(AREA, { recording: rec });
    expect((doc(again.html).querySelector("textarea[name=corners]")?.textContent ?? "").trim()).toBe("54.9701, -1.6102\n54.9712, -1.605\n54.9688, -1.6031");
  });
});

describe("a rule over several items, from a saved pattern (R113, part 5)", () => {
  const NEW_PATTERN = `/rules?case=${CASE}&new=pattern`;
  const PATTERNS = {
    [`GET /v1/investigations/${CASE}/patterns`]: {
      patterns: [
        { id: "sp-1", pattern_id: "pat-ring", version: 2, name: "Phone ring round Wing F", owner_id: "sub-writer", created_at: "2026-12-01T09:00:00Z", definition: { nodes: [], edges: [] } },
      ],
    },
    [`POST ${R}/drafts/pattern`]: { id: "rule-ed-2" },
  };
  const PATTERN_DRAFT = {
    [`GET ${R}`]: [{ ...(recording(REC).answers.find((a) => a.request === `GET ${R}`)?.body as Record<string, unknown>[])[0], id: "rule-ed-2", name: "The ring" }],
    [`GET ${R}/rule-ed-2/draft`]: { ...DRAFT_BODY, rule_id: "rule-ed-2", name: "The ring", params: { typology: "pattern", pattern_id: "pat-ring", max_matches: 200 } },
  };
  const PATTERN_PAGE = `/rules?case=${CASE}&draft=rule-ed-2`;

  it("RP1: a rule is saved from one of the writer's own saved patterns, on the case's dataset, as a draft", async () => {
    const page = await openPage(NEW_PATTERN, { recording: with_({ ...PATTERNS, ...PATTERN_DRAFT }) });
    expect(page.status).toBe(200);
    expect(Array.from(doc(page.html).querySelectorAll("input[name=pattern_id]")).map((i) => i.getAttribute("value"))).toEqual(["pat-ring"]);
    expect(Array.from(doc(page.html).querySelectorAll("main a")).map((a) => a.getAttribute("href"))).toContain(`/cases/patterns?case=${CASE}`);
    await checkPage(page);
    const saved = await submit(page, { button: "Save as a draft" }, { name: "The ring", pattern_id: "pat-ring" });
    // The pages review's S4: Medium is chosen already, as the rule frame's severity is.
    expect(sent(saved, `POST ${R}/drafts/pattern`)).toEqual([{ name: "The ring", dataset_id: "ds-b4", pattern_id: "pat-ring", severity: "medium" }]);
    expect(saved.url).toBe(`${PATTERN_PAGE}&done=saved`);
    expect(saved.text).toContain("“The ring” is saved as a draft.");
  });

  it("RP2: a missing name or pattern is said at its field and nothing is sent; no saved pattern says where to draw one", async () => {
    const page = await openPage(NEW_PATTERN, { recording: with_(PATTERNS) });
    const wrong = await submit(page, { button: "Save as a draft" }, { name: "" });
    expect(wrong.status).toBe(400);
    for (const field of ["name", "pattern_id"]) expect(doc(wrong.html).getElementById(`${field}-error`), field).not.toBeNull();
    expect(sent(wrong, `POST ${R}/drafts/pattern`)).toEqual([]);
    const none = await openPage(NEW_PATTERN, { recording: with_({ ...PATTERNS, [`GET /v1/investigations/${CASE}/patterns`]: { patterns: [] } }) });
    expect(none.text).toContain("You have no saved pattern yet.");
  });

  it("RP4: Alert rules over several items leads to saving a pattern as a rule", async () => {
    const page = await openPage(`/watches?case=${CASE}&part=several`, { recording: with_({ ...PATTERNS, [`GET /v1/investigations/${CASE}/monitors`]: { monitors: [] } }) });
    expect(page.status).toBe(200);
    const link = Array.from(doc(page.html).querySelectorAll("main a")).find((a) => (a.textContent ?? "").trim() === "Save a pattern as a rule");
    expect(link?.getAttribute("href")).toBe(NEW_PATTERN);
  });

  it("RP3: a pattern draft's page names its pattern, never runs, is tested, and is deployed only by another holder", async () => {
    const page = await openPage(PATTERN_PAGE, { recording: with_({ ...PATTERNS, ...PATTERN_DRAFT }) });
    expect(page.status).toBe(200);
    expect(page.text).toContain("Matches your saved pattern “Phone ring round Wing F”");
    expect(page.text).toContain("A draft never runs.");
    const buttons = Array.from(doc(page.html).querySelectorAll("main button")).map((b) => (b.textContent ?? "").trim());
    expect(buttons).toContain("Test the pattern now"); // the pages review's M3: matched now, never over a period
    expect(buttons).not.toContain("Deploy the rule");
    expect(buttons).not.toContain("Preview on the last 90 days");
    const deployer = await openPage(PATTERN_PAGE, {
      recording: with_({ ...PATTERNS, ...PATTERN_DRAFT, ...DEPLOYER, [`GET ${R}/rule-ed-2/draft`]: { ...PATTERN_DRAFT[`GET ${R}/rule-ed-2/draft`], tested_at: "2026-12-06T10:00:00Z" } }),
    });
    expect(Array.from(doc(deployer.html).querySelectorAll("main button")).map((b) => (b.textContent ?? "").trim())).toContain("Deploy the rule");
  });

  it("RP6 (S4): a pattern rule's severity is chosen, Medium already, sent with it, and said on its draft; one not offered is said at its field", async () => {
    const page = await openPage(NEW_PATTERN, { recording: with_({ ...PATTERNS, ...PATTERN_DRAFT }) });
    const radios = Array.from(doc(page.html).querySelectorAll("input[name=severity]"));
    expect(radios.map((r) => [r.getAttribute("value"), r.hasAttribute("checked")])).toEqual([["high", false], ["medium", true], ["low", false]]);
    const legends = Array.from(doc(page.html).querySelectorAll("fieldset legend")).map((l) => (l.textContent ?? "").trim());
    expect(legends).toContain("Severity");
    await checkPage(page);
    const high = await submit(page, { button: "Save as a draft" }, { name: "The ring", pattern_id: "pat-ring", severity: "high" });
    expect(sent(high, `POST ${R}/drafts/pattern`)).toEqual([{ name: "The ring", dataset_id: "ds-b4", pattern_id: "pat-ring", severity: "high" }]);
    // A fresh page: the recorded Conduit's sends are the session's, the High save's among them.
    const fresh = await openPage(NEW_PATTERN, { recording: with_({ ...PATTERNS, ...PATTERN_DRAFT }) });
    const wrong = await submit(fresh, { button: "Save as a draft" }, { name: "The ring", pattern_id: "pat-ring", severity: "urgent" });
    expect(wrong.status).toBe(400);
    expect(doc(wrong.html).getElementById("severity-error")?.textContent).toContain("Choose a severity");
    expect(sent(wrong, `POST ${R}/drafts/pattern`)).toEqual([]);
    const rowsOf = (p: OpenedPage): string[][] =>
      Array.from(doc(p.html).querySelectorAll("main .govuk-summary-list__row")).map((r) => [(r.querySelector("dt")?.textContent ?? "").trim(), (r.querySelector("dd")?.textContent ?? "").trim()]);
    const draft = await openPage(PATTERN_PAGE, {
      recording: with_({ ...PATTERNS, ...PATTERN_DRAFT, [`GET ${R}/rule-ed-2/draft`]: { ...PATTERN_DRAFT[`GET ${R}/rule-ed-2/draft`], params: { typology: "pattern", pattern_id: "pat-ring", max_matches: 200, severity: "high" } } }),
    });
    expect(rowsOf(draft)).toContainEqual(["Severity", "High"]);
    // A draft saved before severity was kept reads Medium, as its alerts were raised.
    const before = await openPage(PATTERN_PAGE, { recording: with_({ ...PATTERNS, ...PATTERN_DRAFT }) });
    expect(rowsOf(before)).toContainEqual(["Severity", "Medium"]);
  });

  it("RP5 (R117): a pattern rule's new and draft pages say it runs After each load is saved, and offer no schedule", async () => {
    for (const [url, recorded] of [
      [NEW_PATTERN, with_(PATTERNS)],
      [PATTERN_PAGE, with_({ ...PATTERNS, ...PATTERN_DRAFT })],
    ] as const) {
      const page = await openPage(url, { recording: recorded });
      expect(page.status, url).toBe(200);
      const rows = Array.from(doc(page.html).querySelectorAll("main .govuk-summary-list__row")).map((r) => [
        (r.querySelector("dt")?.textContent ?? "").trim(),
        (r.querySelector("dd")?.textContent ?? "").trim(),
      ]);
      expect(rows, url).toContainEqual(["It runs", "After each load is saved"]);
      for (const field of ["runs", "every", "hour", "weekday"]) expect(doc(page.html).querySelector(`[name=${field}]`), `${url} ${field}`).toBeNull();
    }
  });

  it("RP7 (S-R1, R117): a pattern rule's own page says its cap in items, never nodes, and that it runs After each load is saved", async () => {
    const page = await openPage(`/rules?case=${CASE}&rule=rule-ed-2`, { recording: with_({ ...PATTERNS, ...PATTERN_DRAFT, [`GET ${R}`]: [{ ...(PATTERN_DRAFT[`GET ${R}`] as Record<string, unknown>[])[0], params: { typology: "pattern", pattern_id: "pat-ring", max_matches: 200 } }], [`GET ${R}/rule-ed-2/versions`]: [] }) });
    expect(page.status).toBe(200);
    // The rule's own page is a plain list of terms (`tree-govuk/rule.njk`), each `dt` followed by its `dd`.
    const rows = Array.from(doc(page.html).querySelectorAll("main dt")).map((dt) => [(dt.textContent ?? "").trim(), (dt.nextElementSibling?.textContent ?? "").replace(/\s+/g, " ").trim()]);
    // A rule saved before severity was kept reads medium, as its alerts were raised (S2).
    expect(rows).toContainEqual(["What it looks for", "matches of the drawn pattern (a pattern saved in the Query builder), up to 200 items: a medium-severity alert"]);
    expect(rows).toContainEqual(["When it runs", "After each load is saved"]);
    expect(page.text).not.toContain("nodes");
  });

  it("RP8 (the S4 review's S2): a deployed pattern rule's own page says its severity, as a sentence rule's does", async () => {
    const listed = { ...(PATTERN_DRAFT[`GET ${R}`] as Record<string, unknown>[])[0], status: "active", params: { typology: "pattern", pattern_id: "pat-ring", max_matches: 200, severity: "high" } };
    const page = await openPage(`/rules?case=${CASE}&rule=rule-ed-2`, { recording: with_({ ...PATTERNS, ...PATTERN_DRAFT, [`GET ${R}`]: [listed], [`GET ${R}/rule-ed-2/versions`]: [] }) });
    expect(page.status).toBe(200);
    const rows = Array.from(doc(page.html).querySelectorAll("main dt")).map((dt) => [(dt.textContent ?? "").trim(), (dt.nextElementSibling?.textContent ?? "").replace(/\s+/g, " ").trim()]);
    expect(rows).toContainEqual(["What it looks for", "matches of the drawn pattern (a pattern saved in the Query builder), up to 200 items: a high-severity alert"]);
  });

  it("RP9 (the S4 review's S3; the prototype's step 4): a pattern rule's severity is listed High, Medium, Low", async () => {
    const page = await openPage(NEW_PATTERN, { recording: with_(PATTERNS) });
    const labels = Array.from(doc(page.html).querySelectorAll("input[name=severity]")).map((i) => (doc(page.html).querySelector(`label[for="${i.id}"]`)?.textContent ?? "").trim());
    expect(labels).toEqual(["High", "Medium", "Low"]);
  });

  it("RP10 (the S4 review's S3; the prototype's step 4): the drawn pattern is shown in words on its new page and on its draft", async () => {
    const drawn = {
      nodes: [{ var: "a", entity_type: "Person" }, { var: "b", entity_type: "Phone" }, { var: "c", entity_type: "Person" }],
      edges: [{ edge_type: "CALLED", from_var: "a", to_var: "b" }, { edge_type: "USES", from_var: "c", to_var: "b" }],
    };
    const listed = { [`GET /v1/investigations/${CASE}/patterns`]: { patterns: [{ id: "sp-1", pattern_id: "pat-ring", version: 2, name: "Phone ring round Wing F", owner_id: "sub-writer", created_at: "2026-12-01T09:00:00Z", definition: drawn }] } };
    const words = "Person ─ called → Phone ← uses ─ Person";
    const page = await openPage(NEW_PATTERN, { recording: with_({ ...PATTERNS, ...listed }) });
    expect(page.text).toContain(words);
    const draft = await openPage(PATTERN_PAGE, { recording: with_({ ...PATTERNS, ...PATTERN_DRAFT, ...listed }) });
    expect(draft.status).toBe(200);
    expect(draft.text).toContain(`The drawn pattern: ${words}`);
  });

  it("RP11 (the M-R1 review's M1): a pinned draft names and draws the version it pinned, the one tested and deployed, never a later one", async () => {
    // The writer's list holds version 2, saved over the pattern after the draft pinned version 1.
    const later = { nodes: [{ var: "a", entity_type: "Person" }, { var: "b", entity_type: "Phone" }], edges: [{ edge_type: "CALLED", from_var: "a", to_var: "b" }] };
    const pinned = { nodes: [{ var: "a", entity_type: "Person" }, { var: "b", entity_type: "Vehicle" }], edges: [{ edge_type: "KEEPER_OF", from_var: "a", to_var: "b" }] };
    const listed = { [`GET /v1/investigations/${CASE}/patterns`]: { patterns: [{ id: "sp-2", pattern_id: "pat-ring", version: 2, name: "Phone ring round Wing F", owner_id: "sub-writer", created_at: "2026-12-02T09:00:00Z", definition: later }] } };
    // The route's answer at the pinned version (`GET …/patterns/{id}?version=1`: a `SavedPattern`).
    const atOne = { [`GET /v1/investigations/${CASE}/patterns/pat-ring?version=1`]: { id: "sp-1", pattern_id: "pat-ring", version: 1, name: "Keepers", owner_id: "sub-writer", created_at: "2026-12-01T09:00:00Z", definition: pinned, dataset_id: null } };
    const pinnedDraft = { [`GET ${R}/rule-ed-2/draft`]: { ...PATTERN_DRAFT[`GET ${R}/rule-ed-2/draft`], params: { typology: "pattern", pattern_id: "pat-ring", max_matches: 200, pattern_version: 1 } } };
    const page = await openPage(PATTERN_PAGE, { recording: with_({ ...PATTERNS, ...PATTERN_DRAFT, ...listed, ...atOne, ...pinnedDraft }) });
    expect(page.status).toBe(200);
    expect(page.text).toContain("Matches your saved pattern “Keepers”, version 1");
    expect(page.text).toContain("The drawn pattern: Person ─ keeper of → Vehicle");
    expect(page.text).not.toContain("called → Phone");
    // A reader the versioned read refuses (the route's owner filter: another's pattern is a missing one) is told no name and no drawing,
    // never the list's later version.
    const refused: Recording = {
      answers: [
        { request: `GET /v1/investigations/${CASE}/patterns/pat-ring?version=1`, status: 404, body: { detail: "Not Found" } },
        ...with_({ ...PATTERNS, ...PATTERN_DRAFT, ...listed, ...pinnedDraft }).answers,
      ],
    };
    const other = await openPage(PATTERN_PAGE, { recording: refused });
    expect(other.status).toBe(200);
    expect(other.text).toContain("Matches one of your saved patterns");
    expect(other.text).not.toContain("called → Phone");
    expect(other.text).not.toContain("Phone ring round Wing F");
  });
});

describe("the area drawn on a map, with scripts on (R113, part 4)", () => {
  it("RA4: the area page carries the map region, hidden until the module shows it, and the deployment's own local basemap; none, no basemap", async () => {
    const page = await openPage(`${DRAFT}&link=at_location`, { recording: REC });
    const d = doc(page.html);
    expect(d.getElementById("case-map")?.hasAttribute("hidden")).toBe(true);
    const data = JSON.parse(d.getElementById("page-data")?.textContent ?? "{}") as { page?: string; basemap?: string | null };
    expect([data.page, data.basemap]).toEqual(["rule-area", "/v1/map/local-source/local"]);
    // The module itself is the walk's to prove (`keyboard/rule-area-map.spec.ts`): the kit builds no assets.
    await checkPage(page);
    const none = await openPage(`${DRAFT}&link=at_location`, { recording: with_({ "GET /v1/map/providers": { default: null, providers: [] } }) });
    expect((JSON.parse(doc(none.html).getElementById("page-data")?.textContent ?? "{}") as { basemap?: unknown }).basemap).toBeNull();
  });
});

describe("the pages review of 14:16 (ADR-146 Amendment 9)", () => {
  const PATTERN_PAGE = `/rules?case=${CASE}&draft=rule-ed-2`;
  const LISTED_RULE = (recording(REC).answers.find((a) => a.request === `GET ${R}`)?.body as Record<string, unknown>[])[0];
  const PATTERN_WORLD = {
    [`GET /v1/investigations/${CASE}/patterns`]: { patterns: [{ id: "sp-1", pattern_id: "pat-ring", version: 2, name: "Phone ring round Wing F", owner_id: "sub-writer", created_at: "2026-12-01T09:00:00Z", definition: { nodes: [], edges: [] } }] },
    [`GET ${R}`]: [{ ...LISTED_RULE, id: "rule-ed-2", name: "The ring" }],
    [`GET ${R}/rule-ed-2/draft`]: { ...DRAFT_BODY, rule_id: "rule-ed-2", name: "The ring", params: { typology: "pattern", pattern_id: "pat-ring", max_matches: 200 } },
    [`POST ${R}/rule-ed-2/test`]: { rule_id: "rule-ed-2", version: 2, days: null, would_raise: 1, words: "The drawn pattern “Phone ring round Wing F” matched 3 items: Vance, Ryan, Okafor" },
  };

  it("RV1 (M3): a pattern is tested now, in its own words, never over a period", async () => {
    const page = await openPage(PATTERN_PAGE, { recording: with_(PATTERN_WORLD) });
    const buttons = Array.from(doc(page.html).querySelectorAll("main button")).map((b) => (b.textContent ?? "").trim());
    expect(buttons).toContain("Test the pattern now");
    expect(buttons).not.toContain("Test over the last 30 days");
    const tested = await submit(page, { button: "Test the pattern now" }, {});
    expect(tested.text).toContain("The drawn pattern “Phone ring round Wing F” matched 3 items: Vance, Ryan, Okafor");
    expect(tested.text).not.toContain("Over the last 30 days");
  });

  it("RV2 (S3): a pattern over its cap is said in the refusal's own words, never as a breakdown to try again", async () => {
    const refusal = { error: "rule_change_refused", message: "More than 200 items match “Phone ring round Wing F”; not alerted on in part." };
    const rec: Recording = { answers: [{ request: `POST ${R}/rule-ed-2/test`, status: 409, body: refusal }, ...with_(PATTERN_WORLD).answers.filter((a) => a.request !== `POST ${R}/rule-ed-2/test`)] };
    const page = await openPage(PATTERN_PAGE, { recording: rec });
    const tested = await submit(page, { button: "Test the pattern now" }, {});
    expect(tested.status).toBe(409);
    expect(tested.text).toContain("not alerted on in part");
    expect(tested.text).not.toContain("Try again");
  });

  it("RV3 (M5): the area page's map says what to do without it, in its own words, never the case map's table", async () => {
    const page = await openPage(`${DRAFT}&link=at_location`, { recording: REC });
    const data = JSON.parse(doc(page.html).getElementById("page-data")?.textContent ?? "{}") as { words?: Record<string, string> };
    for (const key of ["noBasemap", "basemapNotBuilt", "mapFailed", "noWebgl"]) {
      expect(data.words?.[key], key).toMatch(/Type the corners in the box below\.$/);
      expect(data.words?.[key], key).not.toContain("table");
    }
  });

  it("RV4 (S8, S9): a single place link is chosen already; A draft never runs. is a body paragraph", async () => {
    const area = await openPage(`${DRAFT}&link=at_location`, { recording: REC });
    expect((doc(area.html).querySelector("input[name=link_type][value=present_at]") as HTMLInputElement | null)?.checked).toBe(true);
    const page = await openPage(DRAFT, { recording: REC });
    const said = Array.from(doc(page.html).querySelectorAll("main p")).find((p) => (p.textContent ?? "").trim() === "A draft never runs.");
    // A plain paragraph: the GOV.UK pack's plain type scale sets it at body size (the view names no design system's class).
    expect(said?.tagName).toBe("P");
    expect(said?.getAttribute("class")).toBeNull();
  });
});

describe("the rule, as a sentence (the pages review's S4; the prototype's steps 2 and 3)", () => {
  it("RS1: the draft says the whole rule as one sentence, the route's own words, and offers its drawn pattern in the query builder", async () => {
    const page = await openPage(DRAFT, { recording: REC });
    expect(page.status).toBe(200);
    const d = doc(page.html);
    expect(Array.from(d.querySelectorAll("main h2")).map((h) => (h.textContent ?? "").trim())).toContain("The rule, as a sentence");
    expect(page.text).toContain("When a Person whose date of birth is between 1980-01-01 and 1990-12-31 and family name is Okafor, 3 or more times by “Called” within 14 day(s), raise a high-severity alert for the case team, after each load commits.");
    const [body] = sent(page, `POST ${R}/sentence/compile`) as { subject: string }[];
    expect(body?.subject).toBe("Person");
    const show = Array.from(d.querySelectorAll("main a")).find((a) => (a.textContent ?? "").trim() === "Show the drawn pattern");
    expect(show?.getAttribute("href")).toBe(`/cases/patterns?case=${CASE}&pattern=pat-ed-1`);
  });

  it("RS2: a sentence the route cannot say is left unsaid, in words, and the rest of the page is whole", async () => {
    const page = await openPage(DRAFT, { recording: with_({ [`POST ${R}/sentence/compile`]: undefined }) });
    expect(page.status).toBe(200);
    expect(page.text).toContain("The rule could not be put into one sentence just now.");
    expect(page.text).toContain("Conditions on the item");
  });

  it("RS3 (the S4 review's M2): a refusal of the sentence is said as the right it needs, never as a passing fault", async () => {
    // The route's own refusal's shape (`require_right`), for a reader it refuses.
    const refusal = { detail: { error: "right_required", right: "read_alert_queue" } };
    const rec: Recording = { answers: [{ request: `POST ${R}/sentence/compile`, status: 403, body: refusal }, ...recording(REC).answers.filter((a) => a.request !== `POST ${R}/sentence/compile`)] };
    const page = await openPage(DRAFT, { recording: rec });
    expect(page.status).toBe(200);
    expect(page.text).toContain("You need the right “Read alert queue” to see the rule as one sentence.");
    expect(page.text).not.toContain("just now");
    expect(page.text).toContain("Conditions on the item");
  });

  it("RS4 (the S4 review's M3): Show the drawn pattern is offered only to the draft's writer, and only where they may open the query builder", async () => {
    // The link's address, or `undefined` where it is not drawn (an address, so a failure prints plainly).
    const show = (page: OpenedPage): string | null | undefined => Array.from(doc(page.html).querySelectorAll("main a")).find((a) => (a.textContent ?? "").trim() === "Show the drawn pattern")?.getAttribute("href");
    // The deployer reads the draft before deploying it; the pattern is the writer's own, which the query builder opens to no one else.
    const deployer = await openPage(DRAFT, { recording: with_(DEPLOYER) });
    expect(deployer.status).toBe(200);
    expect(show(deployer)).toBeUndefined();
    // The writer without investigate (a Rule author by role alone): the query builder refuses them.
    const rights = recording(REC).answers.find((a) => a.request === "GET /v1/me/rights")?.body as { rights: string[] };
    const noInvestigate = await openPage(DRAFT, { recording: with_({ "GET /v1/me/rights": { rights: rights.rights.filter((r) => r !== "investigate") } }) });
    expect(show(noInvestigate)).toBeUndefined();
    // The writer who may open it is offered it (RS1).
    expect(show(await openPage(DRAFT, { recording: REC }))).toBe(`/cases/patterns?case=${CASE}&pattern=pat-ed-1`);
  });

  it("RS6 (the M-R1 review's M1): a pinned sentence draft's Show the drawn pattern opens the version it pinned, the one tested and deployed", async () => {
    const show = (page: OpenedPage): string | null | undefined => Array.from(doc(page.html).querySelectorAll("main a")).find((a) => (a.textContent ?? "").trim() === "Show the drawn pattern")?.getAttribute("href");
    const params = DRAFT_BODY["params"] as Record<string, unknown>;
    const page = await openPage(DRAFT, { recording: with_({ [`GET ${R}/rule-ed-1/draft`]: { ...DRAFT_BODY, params: { ...params, pattern_version: 3 } } }) });
    expect(page.status).toBe(200);
    expect(show(page)).toBe(`/cases/patterns?case=${CASE}&pattern=pat-ed-1&version=3`);
  });

  it("RS5 (the S4 review's S3; the prototype's step 2): Write a new rule says the rule as one sentence before any save, from the choices as they stand", async () => {
    // The route's answer for the new page's own sentence, recorded from a run of the route (`~/v075-scripts/b6/record_compile.py`).
    const words = "When a Person, raise a medium-severity alert for the case team, after each load commits.";
    const page = await openPage(NEW, { recording: with_({ [`POST ${R}/sentence/compile`]: { pattern: { nodes: [{ var: "subject", entity_type: "Person", node_id: null, where: {} }], edges: [], limit: 50000 }, words } }) });
    expect(page.status).toBe(200);
    const d = doc(page.html);
    expect(Array.from(d.querySelectorAll("main h2")).map((h) => (h.textContent ?? "").trim())).toContain("The rule, as a sentence");
    expect(page.text).toContain(words);
    // What was asked is the form's own choices, nothing saved: the first subject, Medium, the case team, after each load.
    expect(sent(page, `POST ${R}/sentence/compile`)).toEqual([{ conditions: [], subject: "Person", severity: "medium", team: "case", runs: "post_commit", on_hit: "load", scope: "this_case" }]);
    expect(called(page, `POST ${R}/drafts`)).toEqual([]);
    await checkPage(page);
  });
});
