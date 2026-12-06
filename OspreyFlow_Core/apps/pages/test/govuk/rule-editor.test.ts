/**
 * The rule editor's pages, step 1 (B6, RULE-ED; the owner's R113 of 6 December 2026; ADR-146 Amendment 9): up to five conditions on
 * any type the dataset's model declares, a count in a time window, Preview on the last 90 days within the rule's one dataset, Test,
 * Deploy by a holder of Deploy alert rules never the writer, and a draft that never runs. Through the kit: the real app, the recorded
 * Conduit (`test/recorded/rule-editor.json`, synthetic), scripts off. The walks are `keyboard/rule-editor.spec.ts` and
 * `scripts-off/rule-editor.spec.ts`.
 *
 * Which test fails if the invariant is broken (rules 12 and 15):
 *  - a condition or a count not sent as the sentence the route takes, or sent with a blank left empty           -> RE1
 *  - a property of another type, a test that does not fit its property, or a count out of range, sent at all    -> RE2
 *  - the route's refusal of a blank not said at that blank                                                       -> RE3
 *  - a draft reopened without its conditions and count                                                           -> RE4
 *  - the preview over the case's data, not the rule's one dataset, or a count drawn as a bare number           -> RE5
 *  - the writer offered Deploy, or Deploy offered before Test                                                    -> RE6
 *  - another holder's Deploy not sent, or not said                                                               -> RE7
 *  - a draft said on the list or its page as anything but never running                                          -> RE8
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { OpenedPage, Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";

afterEach(closeAll);

const REC = "rule-editor";
const CASE = "case-b4";
const NEW = `/rules?case=${CASE}&new=1`;
const DRAFT = `/rules?case=${CASE}&draft=rule-ed-1`;
const R = `/v1/investigations/${CASE}/rules`;

const doc = (html: string): Document => new JSDOM(html).window.document;
const sent = (page: OpenedPage, request: string): unknown[] => page.conduit.sent.filter((s) => s.request === request).map((s) => JSON.parse(s.body) as unknown);

/** The recording answering one request differently. */
function with_(changes: Record<string, unknown>, rec: Recording = recording(REC)): Recording {
  return { answers: [...Object.entries(changes).map(([request, body]) => ({ request, status: 200, body })), ...rec.answers.filter((a) => !(a.request in changes))] };
}
const DRAFT_BODY = recording(REC).answers.find((a) => a.request === `GET ${R}/rule-ed-1/draft`)?.body as Record<string, unknown>;
/** Another holder of Deploy alert rules, who did not write the draft. */
const DEPLOYER = { "GET /v1/me": { id: "sub-deployer", clearance: "OFFICIAL", org_unit: "unit-1", roles: ["rule_author"], receivable_handling_codes: [] } };
const TESTED = { [`GET ${R}/rule-ed-1/draft`]: { ...DRAFT_BODY, tested_at: "2026-12-06T10:00:00Z", tested_by: "sub-writer", tested_days: 30 } };

const FRAME = { name: "Okafor's calls", subject: "Person", severity: "high" };
const CONDITIONS = {
  "condition-1-property": "Person.family_name", "condition-1-test": "equals", "condition-1-value": "Okafor",
  "condition-2-property": "Person.date_of_birth", "condition-2-test": "within_time", "condition-2-value": "1980-01-01 to 1990-12-31",
  "count-link": "called", "count-at-least": "3", "count-days": "14",
};

describe("the rule editor's conditions and count (R113, part 1 and 3)", () => {
  it("RE1: up to five conditions and a count are sent as the sentence the route takes, empty rows left out", async () => {
    const page = await openPage(NEW, { recording: REC });
    expect(page.status).toBe(200);
    const d = doc(page.html);
    for (let i = 1; i <= 5; i += 1) expect(d.querySelector(`select[name=condition-${i}-property]`), `row ${i}`).not.toBeNull();
    // Only the properties the dataset's model declares, each under its type.
    expect(Array.from(d.querySelectorAll("select[name=condition-1-property] optgroup")).map((g) => g.getAttribute("label"))).toEqual(["Person", "Phone"]);
    // Only dated links can be counted.
    expect(Array.from(d.querySelectorAll("select[name=count-link] option")).map((o) => o.getAttribute("value"))).toEqual(["", "called"]);
    await checkPage(page);
    const saved = await submit(page, { button: "Save as a draft" }, { ...FRAME, ...CONDITIONS });
    expect(saved.url).toBe(`${DRAFT}&done=saved`);
    const [body] = sent(saved, `POST ${R}/drafts`) as { dataset_id: string; sentence: Record<string, unknown> }[];
    expect(body?.dataset_id).toBe("ds-b4");
    expect(body?.sentence["conditions"]).toEqual([
      { op: "equals", property: "family_name", value: "Okafor" },
      { op: "within_time", property: "date_of_birth", start: "1980-01-01T00:00:00Z", end: "1990-12-31T23:59:59Z" },
    ]);
    expect(body?.sentence["frequency"]).toEqual({ kind: "count", link_type: "called", at_least: 3, within_days: 14 });
  });

  it("RE2: a property of another type, a test that does not fit, a value missing or a count out of range is said at its field and nothing is sent", async () => {
    const page = await openPage(NEW, { recording: REC });
    for (const [fields, field] of [
      [{ "condition-1-property": "Phone.number", "condition-1-test": "equals", "condition-1-value": "07700" }, "condition-1-property"],
      [{ "condition-1-property": "Person.family_name", "condition-1-test": "above", "condition-1-value": "3" }, "condition-1-test"],
      [{ "condition-1-property": "Person.height_cm", "condition-1-test": "above", "condition-1-value": "tall" }, "condition-1-value"],
      [{ "condition-1-property": "Person.family_name", "condition-1-test": "equals", "condition-1-value": "" }, "condition-1-value"],
      [{ "condition-1-property": "Person.wing", "condition-1-test": "one_of", "condition-1-value": "A" }, "condition-1-value"],
      [{ "count-link": "called", "count-at-least": "1", "count-days": "14" }, "count-at-least"],
      [{ "count-link": "called", "count-at-least": "3", "count-days": "400" }, "count-days"],
    ] as [Record<string, string>, string][]) {
      const wrong = await submit(page, { button: "Save as a draft" }, { ...FRAME, ...fields });
      expect(wrong.status, field).toBe(400);
      const d = doc(wrong.html);
      expect(d.querySelector(`.govuk-error-summary a[href="#${field}"]`), field).not.toBeNull();
      expect(d.getElementById(`${field}-error`), field).not.toBeNull();
      expect(sent(wrong, `POST ${R}/drafts`), field).toEqual([]);
    }
  });

  it("RE3: the route's refusal of one blank is said at that blank, in its words, and the form keeps what was typed", async () => {
    const refusal = { error: "sentence_refused", blank: "conditions[0]", reason: "sensitive", detail: "Person.family_name is marked sensitivity: high, so a rule cannot test it" };
    const rec: Recording = { answers: [{ request: `POST ${R}/drafts`, status: 422, body: refusal }, ...recording(REC).answers.filter((a) => a.request !== `POST ${R}/drafts`)] };
    const page = await openPage(NEW, { recording: rec });
    const refused = await submit(page, { button: "Save as a draft" }, { ...FRAME, ...CONDITIONS });
    expect(refused.status).toBe(400);
    expect(doc(refused.html).getElementById("condition-1-property-error")?.textContent).toContain("so a rule cannot test it");
    expect((doc(refused.html).querySelector("input[name=condition-1-value]") as HTMLInputElement | null)?.value).toBe("Okafor");
  });

  it("RE4: a draft reopened draws its conditions and its count as saved", async () => {
    const page = await openPage(DRAFT, { recording: REC });
    expect(page.status).toBe(200);
    const d = doc(page.html);
    expect((d.querySelector("select[name=condition-1-property] option[selected]") as HTMLOptionElement | null)?.value).toBe("Person.family_name");
    expect((d.querySelector("input[name=condition-2-value]") as HTMLInputElement | null)?.value).toBe("1980-01-01 to 1990-12-31");
    expect((d.querySelector("select[name=count-link] option[selected]") as HTMLOptionElement | null)?.value).toBe("called");
    expect((d.querySelector("input[name=count-at-least]") as HTMLInputElement | null)?.value).toBe("3");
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
    expect(sent(tested, `POST ${R}/rule-ed-1/test`)).toHaveLength(1);
    expect(tested.text).toContain("Over the last 30 days it would have raised 1 alert.");
    const another = await openPage(DRAFT, { recording: with_(DEPLOYER) });
    expect(Array.from(doc(another.html).querySelectorAll("main button")).map((b) => (b.textContent ?? "").trim())).not.toContain("Deploy the rule");
    expect(another.text).toContain("It can be deployed once it is tested.");
  });

  it("RE7: another holder of Deploy alert rules deploys a tested draft, and the page says it is live", async () => {
    const page = await openPage(DRAFT, { recording: with_({ ...DEPLOYER, ...TESTED }) });
    const deployed = await submit(page, { button: "Deploy the rule" }, {});
    expect(sent(deployed, `POST ${R}/rule-ed-1/make-live`)).toHaveLength(1);
    expect(deployed.text).toContain("“Okafor's calls” is deployed. It now runs");
    // A holder without Deploy alert rules is offered no Deploy.
    const noRight = await openPage(DRAFT, { recording: with_({ ...DEPLOYER, ...TESTED, "GET /v1/me/rights": { rights: ["author_rules", "read_alert_queue", "triage_alerts"] } }) });
    expect(Array.from(doc(noRight.html).querySelectorAll("main button")).map((b) => (b.textContent ?? "").trim())).not.toContain("Deploy the rule");
  });

  it("RE8: a draft is said never to run, on its page and on the list of every alert rule", async () => {
    const page = await openPage(DRAFT, { recording: REC });
    expect(page.text).toContain("A draft never runs.");
    const list = await openPage(`/rules?case=${CASE}`, {
      recording: with_({ [`GET /v1/investigations/${CASE}/alert-sources`]: { sources: [{ id: "rule-ed-1", name: "Okafor's calls", source: "rule", kind: "sentence", state: "draft", severity: "high", suppressed: [], alerts_30_days: 0 }] } }),
    });
    expect(list.text).toContain("Draft: never runs");
  });
});
