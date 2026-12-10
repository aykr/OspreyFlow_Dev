/**
 * Batch 9 (0.7.5), part C: the pages' content under the Alert rules tree (R52, R53; the walkthrough v0.5's steps 2, 4, 5, 6 and 9),
 * through the kit, against recordings in the hotlist contract's shape (`test/recorded/b9-*.json`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the kit no longer keeps what a page sent, so a body cannot be checked                                     -> B9C0
 *  - the Hotlists view not the page with no part, or reading more than its hotlists                            -> B9C1
 *  - the add form's fields, its choices or its two buttons other than the design's                             -> B9C1
 *  - a hotlist's row without how it matches or where it looks                                                  -> B9C2
 *  - an add sending other than the contract's body (a default sent, a choice dropped)                          -> B9C3
 *  - Check what it matches saving anything, needing a script, or losing what was typed                         -> B9C4
 *  - an incomplete count said as a whole one (rule 2), or a cut list of values not said to be the first 20     -> B9C5
 *  - the Conduit's refusal of a value drawn raw, or not at the field                                           -> B9C6
 *  - a short Look in drawn as a select (REQ-006), or a Look in drawn with no kind to choose                    -> B9C7
 *  - Several items reading hotlists, or its form, its words or its way back other than a rule's                -> B9C8
 *  - an alert's What matched missing an item, naming the Alert itself, an item without its type, or an id        -> B9C9
 *  - Show on the graph writing on a GET, or sending other than exactly the matched items' ids                   -> B9C10
 *  - the graph's refusal or its limit drawn raw, or something added past the limit (rule 2)                    -> B9C11
 *  - Show on the graph offered to a reader who may not investigate, or for nothing to show                     -> B9C12
 *  - a rule's About not its types, a hotlist's not its Look in, or a guess where the read was refused         -> B9C13, B9C14
 *  - an About read made for a kind of row that is not there                                                    -> B9C15
 *  - the new rule's heading not the leaf's, or its subject not every declared kind, with its hint and count   -> B9C16
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { announced, checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";

afterEach(closeAll);

const HOTLISTS = "/watches?case=case-b9";
const SEVERAL = "/watches?case=case-b9&part=several";
const REC = "b9-hotlists";
const ADD = { identifier: "07700 900 4", match: "starts_with", look_in: "any", "review-day": "1", "review-month": "3", "review-year": "2027" };
const ALERT = "/alerts?alert=alert-b9-s1";
const ALERT_REC = "b9-alert";
const RULES = "/rules?case=case-b9";
const RULES_REC = "b9-rules";

function within<T>(html: string, run: (doc: Document) => T): T {
  const dom = new JSDOM(html);
  try {
    return run(dom.window.document);
  } finally {
    dom.window.close();
  }
}
const clean = (text: string | null | undefined): string => (text ?? "").replace(/\s+/g, " ").trim();

/** The recording with the answer to `request` replaced. */
function answering(request: string, status: number, body: unknown, name = REC): Recording {
  const rec = recording(name);
  return { ...rec, answers: [...rec.answers.filter((a) => a.request !== request), { request, status, body }] };
}

const tableOf = (html: string, caption: string): string[][] =>
  within(html, (doc) => {
    const table = Array.from(doc.querySelectorAll("main table")).find((t) => clean(t.querySelector("caption")?.textContent) === caption);
    if (!table) return [];
    const head = Array.from(table.querySelectorAll("thead th")).map((th) => clean(th.textContent));
    const rows = Array.from(table.querySelectorAll("tbody tr")).map((tr) =>
      Array.from(tr.querySelectorAll("th, td")).map((cell) => {
        const copy = cell.cloneNode(true) as Element;
        copy.querySelectorAll("form").forEach((f) => f.remove());
        return clean(copy.textContent);
      }),
    );
    return [head, ...rows];
  });

describe("batch 9, part C: the pages' content", { timeout: 60_000 }, () => {
  it("B9C0: the kit keeps each body a page sends, by its request", async () => {
    const page = await openPage(HOTLISTS, { recording: REC });
    const added = await submit(page, { button: "Add to the hotlist" }, ADD);
    expect(added.conduit.sent.map((s) => s.request)).toEqual(["POST /v1/investigations/case-b9/hotlists"]);
    expect(JSON.parse(added.conduit.sent[0]?.body ?? "{}")).toHaveProperty("identifier", "07700 900 4");
  });

  it("B9C1: Hotlists is the page with no part: its heading, its one line, and the add form's fields, choices and two buttons", async () => {
    for (const address of [HOTLISTS, `${HOTLISTS}&part=hotlists`]) {
      const page = await openPage(address, { recording: REC });
      expect(page.status, address).toBe(200);
      // The Hotlists part reads the person's hotlists alone, then the frame's two reads.
      expect(page.calls, address).toEqual(["GET /v1/investigations/case-b9/hotlists", "GET /v1/me/rights", "GET /v1/investigations", "GET /v1/handling-scheme"]);
      const shape = within(page.html, (doc) => {
        const form = doc.querySelector("main form:has(#identifier)");
        return {
          h1: clean(doc.querySelector("main h1")?.textContent),
          lede: clean(doc.querySelector("main h1 ~ p")?.textContent),
          h2: Array.from(doc.querySelectorAll("main h2")).map((h) => clean(h.textContent)),
          value: clean(doc.querySelector("label[for='identifier']")?.textContent),
          valueHint: clean(doc.getElementById("identifier-hint")?.textContent),
          matchLegend: clean(form?.querySelector("fieldset:has(input[name='match']) > legend")?.textContent),
          match: Array.from(form?.querySelectorAll("input[name='match']") ?? []).map((i) => [(i as HTMLInputElement).value, clean(doc.querySelector(`label[for='${i.id}']`)?.textContent), (i as HTMLInputElement).checked]),
          lookIn: clean(doc.querySelector("label[for='look_in']")?.textContent),
          kinds: Array.from(form?.querySelectorAll("select[name='look_in'] option") ?? []).map((o) => [(o as HTMLOptionElement).value, clean(o.textContent)]),
          buttons: Array.from(form?.querySelectorAll("button") ?? []).map((b) => [clean(b.textContent), b.getAttribute("name"), b.getAttribute("value"), b.classList.contains("govuk-button--secondary")]),
          watched: doc.querySelectorAll("main input[name='pattern']").length,
        };
      });
      expect(shape).toEqual({
        h1: "Hotlists",
        lede: "A hotlist raises an alert when a value you are watching appears in the case's data.",
        h2: expect.arrayContaining(["Add a value to a hotlist"]) as unknown as string[],
        value: "Value",
        valueHint:
          "Exact and starts-with compare the value as the case stores it, so \"07700 900 418\" and \"+44 7700 900418\" are the same number. " +
          "Contains ignores case, spaces and dashes. A pattern runs on the value as the case stores it (a phone number as +447700900418), " +
          "case-sensitively unless it starts with (?i), at most 200 characters.",
        matchLegend: "How to match it",
        match: [
          ["exact", "Exactly this value", true],
          ["starts_with", "Starts with this value", false],
          ["contains", "Contains this value", false],
          ["pattern", "Matches a pattern (regular expression)", false],
        ],
        lookIn: "Look in",
        kinds: [
          ["any", "Any identifier"],
          ["Phone number", "Phone number"],
          ["Email address", "Email address"],
          ["Account", "Account"],
          ["Vehicle plate", "Vehicle plate"],
          ["Person", "Person"],
          ["Device", "Device"],
          ["Location", "Location"],
        ],
        buttons: [
          ["Check what it matches", "action", "check", true],
          ["Add to the hotlist", "action", "hotlist", false],
        ],
        watched: 0,
      });
      // The page's own name (the tree's words are part T's).
      expect(within(page.html, (doc) => doc.title), address).toMatch(/^Hotlists\b/);
      await checkPage(page);
    }
  });

  it("B9C2: the hotlists table: value, how it matches, where it looks, who sees it, its review date and its state", async () => {
    const page = await openPage(HOTLISTS, { recording: REC });
    expect(tableOf(page.html, "Your hotlists")).toEqual([
      ["Value", "Match", "Look in", "Who sees it", "Review date", "State"],
      ["07700 900 4", "Starts with", "Any identifier", "Alerts reach only you.", "1 March 2027", "Active"],
      ["ZZ26 QXA", "Exactly", "Vehicle plate", "Alerts reach you and your team.", "1 February 2027", "Active"],
    ]);
  });

  it("B9C3: Add to the hotlist sends the contract's body, a default left out and a choice kept; the new row is pointed out", async () => {
    const page = await openPage(HOTLISTS, { recording: REC });
    const added = await submit(page, { button: "Add to the hotlist" }, ADD);
    expect([added.status, added.url]).toEqual([200, `${HOTLISTS}&done=hotlist&added=hl-b9-1`]);
    expect(added.conduit.sent.map((s) => [s.request, JSON.parse(s.body)])).toEqual([
      ["POST /v1/investigations/case-b9/hotlists", { identifier: "07700 900 4", review_date: "2027-03-01", audience: "only_me", match: "starts_with" }],
    ]);
    expect(announced(added.html)).toContain("07700 900 4 is on your hotlists.");
    expect(tableOf(added.html, "Your hotlists")[1]?.[0]).toBe("07700 900 4 Just added");
    await checkPage(added);
    // Exactly, in one kind: the kind is sent, the default match is not.
    const again = await openPage(HOTLISTS, { recording: REC });
    const plate = await submit(again, { button: "Add to the hotlist" }, { ...ADD, identifier: "ZZ26 QXA", match: "exact", look_in: "Vehicle plate", audience: "team" });
    expect(plate.conduit.sent.map((s) => JSON.parse(s.body))).toEqual([{ identifier: "ZZ26 QXA", review_date: "2027-03-01", audience: "team", look_in: "Vehicle plate" }]);
  });

  it("B9C4: Check what it matches, scripts off: the form posted, nothing saved, the fields as typed, the count and the values to see", async () => {
    const page = await openPage(HOTLISTS, { recording: REC });
    const checked = await submit(page, { button: "Check what it matches" }, { ...ADD, "review-day": "", "review-month": "", "review-year": "" });
    expect([checked.status, checked.url]).toEqual([200, HOTLISTS]);
    expect(checked.conduit.sent.map((s) => [s.request, JSON.parse(s.body)])).toEqual([
      ["POST /v1/investigations/case-b9/hotlists/check", { identifier: "07700 900 4", match: "starts_with", look_in: "any" }],
    ]);
    expect(checked.calls.filter((c) => c === "POST /v1/investigations/case-b9/hotlists")).toEqual([]);
    const shown = within(checked.html, (doc) => ({
      typed: (doc.getElementById("identifier") as HTMLInputElement | null)?.value,
      match: (doc.querySelector("input[name='match']:checked") as HTMLInputElement | null)?.value,
      lookIn: (doc.querySelector("select[name='look_in'] option:checked") as HTMLOptionElement | null)?.value,
      inset: clean(doc.querySelector("main .govuk-inset-text")?.textContent),
      see: clean(doc.querySelector("main .govuk-inset-text details summary")?.textContent),
      values: Array.from(doc.querySelectorAll("main .govuk-inset-text details li")).map((li) => clean(li.textContent)),
    }));
    expect(shown).toEqual({
      typed: "07700 900 4",
      match: "starts_with",
      lookIn: "any",
      inset: expect.stringMatching(/^Would match 3 values in this case today\. Nothing has been added\. See them/) as unknown as string,
      see: "See them",
      values: ["+447700900401 (Phone number)", "+447700900418 (Phone number)", "+447700900452 (Phone number)"],
    });
    await checkPage(checked);
  });

  it("B9C5: a count the case was too large to finish is 'at least', with the advice to narrow Look in; more than 20 values says the first 20", async () => {
    const shown = Array.from({ length: 20 }, (_, i) => ({ value: `+4477009${String(i).padStart(5, "0")}`, kind: "Phone number" }));
    const rec = answering("POST /v1/investigations/case-b9/hotlists/check", 200, { values: 57, complete: false, limit: 100000, shown });
    const page = await openPage(HOTLISTS, { recording: rec });
    const checked = await submit(page, { button: "Check what it matches" }, { ...ADD, match: "contains" });
    const inset = within(checked.html, (doc) => ({
      words: clean(doc.querySelector("main .govuk-inset-text")?.textContent),
      values: doc.querySelectorAll("main .govuk-inset-text details li").length,
    }));
    expect(inset.words).toMatch(/^Would match at least 57 values in this case today\. The case holds more than 100,000 items to look through, so not all were counted: choose one kind in Look in to count them all\. Nothing has been added\./);
    expect(inset.words).toContain("The first 20 of them:");
    expect(inset.values).toBe(20);
    // Narrowed to one kind and still too many: said, with no advice to narrow what is narrowed.
    const narrowed = await submit(page, { button: "Check what it matches" }, { ...ADD, look_in: "Phone number" });
    const words = within(narrowed.html, (doc) => clean(doc.querySelector("main .govuk-inset-text")?.textContent));
    expect(words).toMatch(/^Would match at least 57 values in this case today\. The case holds more than 100,000 items of this kind to look through, so not all were counted\./);
    expect(words).not.toContain("choose one kind");
    await checkPage(narrowed);
  });

  it("B9C6: a value the service will not take is the pack's error summary and the field's own message, in the Conduit's words, on add and on check", async () => {
    // The batch builder's RE2 words (3 December): the page says the Conduit's own, as given.
    const refusal = {
      error: "hotlist_value_refused",
      detail: "The pattern uses look-behind (“(?<=”), which this service does not run. Patterns here run on RE2, an engine that never takes longer than the value is long.",
    };
    for (const [request, button] of [
      ["POST /v1/investigations/case-b9/hotlists", "Add to the hotlist"],
      ["POST /v1/investigations/case-b9/hotlists/check", "Check what it matches"],
    ] as const) {
      const page = await openPage(HOTLISTS, { recording: answering(request, 422, refusal) });
      const refused = await submit(page, { button }, { ...ADD, identifier: "(?<=07700)900", match: "pattern" });
      expect(refused.status, button).toBe(422);
      const said = within(refused.html, (doc) => ({
        summary: clean(doc.querySelector(".govuk-error-summary a[href='#identifier']")?.textContent),
        field: clean(doc.getElementById("identifier-error")?.textContent),
        typed: (doc.getElementById("identifier") as HTMLInputElement | null)?.value,
        match: (doc.querySelector("input[name='match']:checked") as HTMLInputElement | null)?.value,
      }));
      expect(said, button).toEqual({ summary: refusal.detail, field: `Error: ${refusal.detail}`, typed: "(?<=07700)900", match: "pattern" });
      expect(refused.html).not.toContain("hotlist_value_refused");
      await checkPage(refused);
    }
    // An empty value is said before anything is sent.
    const page = await openPage(HOTLISTS, { recording: REC });
    const empty = await submit(page, { button: "Check what it matches" }, { ...ADD, identifier: " " });
    expect(empty.status).toBe(400);
    expect(empty.conduit.sent).toEqual([]);
    expect(empty.html).toMatch(/<a href="#identifier">Enter the value<\/a>/);
  });

  it("B9C7: Look in is radios when it offers fewer than seven choices, and is not drawn when the service names no kind", async () => {
    const base = recording(REC);
    const read = base.answers.find((a) => a.request === "GET /v1/investigations/case-b9/hotlists")?.body as Record<string, unknown>;
    const few = answering("GET /v1/investigations/case-b9/hotlists", 200, { ...read, kinds: ["Phone number", "Vehicle plate"] });
    const page = await openPage(HOTLISTS, { recording: few });
    const radios = within(page.html, (doc) => ({
      select: doc.querySelectorAll("select[name='look_in']").length,
      legend: clean(doc.querySelector("fieldset:has(input[name='look_in']) > legend")?.textContent),
      choices: Array.from(doc.querySelectorAll("input[name='look_in']")).map((i) => [(i as HTMLInputElement).value, (i as HTMLInputElement).checked]),
    }));
    expect(radios).toEqual({ select: 0, legend: "Look in", choices: [["any", true], ["Phone number", false], ["Vehicle plate", false]] });
    await checkPage(page);
    const { kinds: _none, ...without } = read;
    const none = await openPage(HOTLISTS, { recording: answering("GET /v1/investigations/case-b9/hotlists", 200, without) });
    expect(none.status).toBe(200);
    expect(none.html).not.toMatch(/name="look_in"/);
    const added = await submit(none, { button: "Add to the hotlist" }, { identifier: "ZZ26 QXA", "review-day": "1", "review-month": "3", "review-year": "2027" });
    expect(added.conduit.sent.map((s) => JSON.parse(s.body))).toEqual([{ identifier: "ZZ26 QXA", review_date: "2027-03-01", audience: "only_me" }]);
  });

  it("B9C8: Several items: the rules over several items, drawn in the query builder and saved here as a rule, and nothing of hotlists", async () => {
    const page = await openPage(SEVERAL, { recording: REC });
    expect(page.status).toBe(200);
    expect(page.calls).toEqual(["GET /v1/investigations/case-b9/monitors", "GET /v1/investigations/case-b9/patterns", "GET /v1/me/rights", "GET /v1/investigations", "GET /v1/handling-scheme"]);
    const shape = within(page.html, (doc) => ({
      h1: clean(doc.querySelector("main h1")?.textContent),
      lede: clean(doc.querySelector("main h1 ~ p")?.textContent),
      builder: [clean(doc.querySelector("main a[href^='/cases/patterns']")?.textContent), doc.querySelector("main a[href^='/cases/patterns']")?.getAttribute("href")],
      h2: Array.from(doc.querySelectorAll("main h2")).map((h) => clean(h.textContent)),
      legend: clean(doc.querySelector("fieldset:has(input[name='pattern']) > legend")?.textContent),
      identifier: doc.querySelectorAll("#identifier").length,
    }));
    expect(shape).toEqual({
      h1: "Alert rules over several items",
      lede: "A rule over several items is drawn as a pattern: the items, their types and the links between them. Draw the pattern in the query builder, then save it here as a rule.",
      builder: ["Draw the pattern in the query builder", "/cases/patterns?case=case-b9"],
      h2: ["Your rules over several items", "Save a saved pattern as a rule"],
      legend: "Saved pattern",
      identifier: 0,
    });
    expect(tableOf(page.html, "Your rules over several items")).toEqual([
      ["Pattern", "When it runs", "State", "Schedule"],
      ["Keeper's vehicle at the wall after a call", "Daily at 06:00, and as data loads", "Active", ""],
    ]);
    await checkPage(page);
    const saved = await submit(page, { button: "Save as a rule" }, { pattern: "pat-b9-2" });
    expect([saved.status, saved.url]).toEqual([200, `${SEVERAL}&done=watched`]);
    expect(saved.conduit.sent.map((s) => [s.request, JSON.parse(s.body)])).toEqual([["POST /v1/investigations/case-b9/monitors", { pattern_id: "pat-b9-2" }]]);
    expect(announced(saved.html)).toContain("Saved as a rule.");
    await checkPage(saved);
  });

  it("B9C9: an alert's What matched lists every item it matched (not the Alert itself), each by name and type, with Show on the graph", async () => {
    const page = await openPage(ALERT, { recording: ALERT_REC });
    expect(page.status).toBe(200);
    const matched = within(page.html, (doc) => {
      const heading = Array.from(doc.querySelectorAll("main h2")).find((h) => clean(h.textContent) === "What matched");
      const section = heading?.parentElement;
      return {
        heading: heading !== undefined,
        count: clean(heading?.nextElementSibling?.textContent),
        items: Array.from(heading?.nextElementSibling?.nextElementSibling?.querySelectorAll("li") ?? []).map((li) => clean(li.textContent)),
        show: Array.from(section?.querySelectorAll("a") ?? []).filter((a) => clean(a.textContent) === "Show on the graph").map((a) => a.getAttribute("href")),
      };
    });
    expect(matched).toEqual({
      heading: true,
      count: "3 items:",
      items: ["07700 900418 (Phone number)", "Robin Third (Person)", "Handset seized in Wing F (Device)"],
      show: ["/alerts?alert=alert-b9-s1&show=graph#what-matched"],
    });
    // What it found is said as before; no item's id is drawn (rule 7).
    expect(page.text).toContain("A number found on a seized handset was called twice from a group member's account");
    for (const id of ["n-b9-phone", "n-b9-person", "n-b9-device", "n-b9-alert"]) expect(page.text).not.toContain(id);
    await checkPage(page);
  });

  it("B9C10: Show on the graph, scripts off: the link says what it would change and writes nothing; its button puts exactly those items on the case's graph", async () => {
    const page = await openPage(ALERT, { recording: ALERT_REC });
    const asked = await follow(page, "Show on the graph");
    expect([asked.status, asked.url]).toEqual([200, `${ALERT}&show=graph`]);
    expect(asked.text).toContain("Show on the graph adds these 3 items to the case's graph, which everyone working on this case shares. Anything already on it stays as it is, and nothing is taken off.");
    expect(asked.conduit.sent).toEqual([]);
    await checkPage(asked);
    const shown = await submit(asked, { button: "Show on the graph" }, {});
    expect([shown.status, shown.url]).toEqual([200, "/cases/graph?case=case-b9"]);
    // Show on the graph writes once, exactly the matched items; then the case's graph is drawn, and sends one body of its own:
    // batch 8's timeline strip, a read of the whole case by the day (`server/graphTimeline.ts`, from `liveGraph.ts`).
    expect(shown.conduit.sent.map((s) => [s.request, JSON.parse(s.body)])).toEqual([
      ["POST /v1/investigations/case-b9/working-set/add-by-ids", { node_ids: ["n-b9-phone", "n-b9-person", "n-b9-device"], link_ids: [] }],
      ["POST /v1/analytics/histogram", { filter: { investigation_scope: "case-b9" }, bucketing: "fixed_interval", interval_seconds: 86400 }],
    ]);
    expect(shown.text).toContain("What the alert matched: 3 items put on the case's graph.");
  });

  it("B9C11: Show on the graph refused for the level, or past the graph's limit: said in words, and nothing added", async () => {
    const level = await openPage(`${ALERT}&show=graph`, { recording: answering("POST /v1/investigations/case-b9/working-set/add-by-ids", 403, { detail: "Editor level required" }, ALERT_REC) });
    const refused = await submit(level, { button: "Show on the graph" }, {});
    expect(refused.url).toBe(`${ALERT}&problem=graphLevel`);
    expect(refused.text).toContain("You need the Editor level on this case to change its graph. Nothing was added.");
    await checkPage(refused);
    const cap = await openPage(`${ALERT}&show=graph`, { recording: answering("POST /v1/investigations/case-b9/working-set/add-by-ids", 409, { error: "limit_exceeded", cap: 2, would_be: 4 }, ALERT_REC) });
    const over = await submit(cap, { button: "Show on the graph" }, {});
    expect(over.status).toBe(409);
    expect(over.text).toContain("Nothing has been added.");
  });

  it("B9C12: no Show on the graph for a reader who may not investigate, nor for an alert that matched nothing but itself", async () => {
    const rec = recording(ALERT_REC);
    const noRight = answering("GET /v1/me/rights", 200, { rights: ["read_alert_queue"] }, ALERT_REC);
    const page = await openPage(ALERT, { recording: noRight });
    expect(page.text).toContain("What matched");
    expect(page.html).not.toMatch(/show=graph/);
    const explained = rec.answers.find((a) => a.request === "GET /v1/investigations/case-b9/alert-queue/alert-b9-s1")?.body as Record<string, unknown>;
    const alone = answering("GET /v1/investigations/case-b9/alert-queue/alert-b9-s1", 200, { ...explained, nodes: (explained["nodes"] as { type: string }[]).filter((n) => n.type === "Alert"), edges: [] }, ALERT_REC);
    const bare = await openPage(ALERT, { recording: alone });
    expect(bare.status).toBe(200);
    expect(bare.text).not.toContain("What matched");
    expect(bare.html).not.toMatch(/show=graph/);
  });

  it("B9C13: All alert rules' About column: a sentence rule's subject and its other type, a hotlist's Look in, a rule over several items' types", async () => {
    const page = await openPage(RULES, { recording: RULES_REC });
    expect(page.status).toBe(200);
    const about = within(page.html, (doc) => {
      const table = doc.querySelector("main table.rules__table");
      const head = Array.from(table?.querySelectorAll("thead th") ?? []).map((th) => clean(th.textContent));
      const at = head.indexOf("About");
      return {
        second: head[1],
        rows: Array.from(table?.querySelectorAll("tbody tr") ?? []).map((tr) => {
          const cells = Array.from(tr.children);
          const name = cells[0]?.querySelector("a") ?? cells[0];
          return [clean(name?.textContent), clean(cells[at]?.textContent)];
        }),
      };
    });
    expect(about).toEqual({
      second: "About",
      rows: [
        ["Visit bookings to a group member", "Person, Organisation"],
        ["Grey vehicle on the perimeter road", "Vehicle"],
        ["Payments just under the limit", "Not known"],
        ["Hotlist ZZ26 QXA", "Vehicle plate"],
        ["Hotlist 07700 900 4", "Any identifier"],
        ["Watched pattern Keeper's vehicle at the wall after a call", "Person, Phone number, Vehicle, Location"],
        ["Watched pattern", "Several items"],
      ],
    });
    // The About column's reads, each once, after the inventory's own and before the frame's (the screening lists are their own
    // view since part T, so the inventory no longer reads them).
    expect(page.calls).toEqual([
      "GET /v1/investigations/case-b9/alert-sources",
      "GET /v1/investigations/case-b9/rules",
      "GET /v1/investigations/case-b9/hotlists",
      "GET /v1/investigations/case-b9/monitors",
      "GET /v1/investigations/case-b9/patterns",
      "GET /v1/me/rights",
      "GET /v1/investigations",
      "GET /v1/handling-scheme",
    ]);
    for (const id of ["pat-b9-1", "mon-b9-1", "hl-b9-2", "rule-b9-visits"]) expect(page.text).not.toContain(id);
    await checkPage(page);
  });

  it("B9C14: an About read refused or failing leaves the page whole: the rules not known, a rule over several items 'Several items'", async () => {
    let rec = answering("GET /v1/investigations/case-b9/patterns", 403, { detail: { error: "right_required", right: "investigate" } }, RULES_REC);
    rec = { ...rec, answers: rec.answers.map((a) => (a.request === "GET /v1/investigations/case-b9/rules" ? { ...a, status: 500, body: { detail: "Internal Server Error" } } : a)) };
    const page = await openPage(RULES, { recording: rec });
    expect(page.status).toBe(200);
    const about = within(page.html, (doc) => Array.from(doc.querySelectorAll("main table.rules__table tbody tr")).map((tr) => clean(tr.children[1]?.textContent)));
    expect(about).toEqual(["Not known", "Not known", "Not known", "Vehicle plate", "Any identifier", "Several items", "Several items"]);
    await checkPage(page);
  });

  it("B9C15: a read is made only for a kind of row that is there", async () => {
    const rec = recording(RULES_REC);
    const sources = rec.answers.find((a) => a.request === "GET /v1/investigations/case-b9/alert-sources")?.body as { sources: { kind: string }[] };
    const onlyRules = answering("GET /v1/investigations/case-b9/alert-sources", 200, { sources: sources.sources.filter((s) => s.kind === "rule") }, RULES_REC);
    const page = await openPage(RULES, { recording: onlyRules });
    expect(page.calls.filter((c) => /\/(hotlists|monitors|patterns)$/.test(c))).toEqual([]);
    expect(page.calls).toContain("GET /v1/investigations/case-b9/rules");
  });

  it("B9C16: One kind of item: 'Write a new rule', and the subject any kind the domain model declares, as radios, with its hint and the count", async () => {
    const choose = await openPage("/rules?case=case-b9&new=1", { recording: "b9-rule-new" });
    expect(choose.status).toBe(200);
    expect(within(choose.html, (doc) => clean(doc.querySelector("main h1")?.textContent))).toBe("Write a new rule");
    await checkPage(choose);
    const page = await openPage("/rules?case=case-b9&new=1&dataset=ds-b9", { recording: "b9-rule-new" });
    expect(page.status).toBe(200);
    const subject = within(page.html, (doc) => {
      const group = doc.querySelector("fieldset:has(input[name='subject'])");
      return {
        h1: clean(doc.querySelector("main h1")?.textContent),
        legend: clean(group?.querySelector(":scope > legend")?.textContent),
        hint: clean(group?.querySelector(".govuk-hint")?.textContent),
        kinds: Array.from(group?.querySelectorAll("input[name='subject']") ?? []).map((i) => (i as HTMLInputElement).value),
        selects: doc.querySelectorAll("select[name='subject']").length,
      };
    });
    expect(subject).toEqual({
      h1: "Write a new rule",
      legend: "When a …",
      hint: "Any kind of item the domain model declares for this dataset: 9 kinds.",
      kinds: ["Vehicle", "Person", "Location", "Incident", "Phone number", "Document", "Device", "Visit", "Organisation"],
      selects: 0,
    });
    await checkPage(page);
  });
});
