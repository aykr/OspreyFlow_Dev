/**
 * The proposed link types as a page of the GOV.UK tree (slice IS2d; FUNCTIONS row `studio-model-proposals`, route
 * `/studio/model/proposals`; scenario MP, written from the React block `apps/workspace/src/linktypes/ModelProposals.tsx`).
 * `tests/glass_trees/test_govuk_model_proposals_scenario.py` holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a status drawn from `status` alone, a withheld proposal drawn as a card        -> MP1, MP2
 *  - a decision sent with anything but its basis and reason, a basis ticked for them -> MP3, MP4
 *  - a refusal said as "try again", or two refusals told apart                       -> MP6, MP7
 *  - a list, a count or a name shown to someone the Conduit refused                  -> MP9, MP10
 *  - a decision not checked for its anti-forgery token                               -> MP11
 *  - a read per proposal, a partial card                                              -> MP12, MP13
 *  - the links in changed on the Default tree                                         -> MP14
 * The fake Conduit refuses as the routes do, in their order (`test/support/modelProposalsConduit.ts`, rule 15).
 */
import { afterEach, describe, expect, it } from "vitest";

import { COMPOSITE_WORDS } from "../support/fakeConduit.js";
import { PROPOSER_WORDS } from "../support/modelProposalsConduit.js";
import type { FakeProposal } from "../support/modelProposalsConduit.js";
import { CASE_ID, DATASET, DATASET_NAME, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World, WorldOptions } from "../support/studioWorld.js";

const open: World[] = [];
async function make(me = person({ id: ME }), options: WorldOptions = {}, seeded: FakeProposal[] = PROPOSALS()): Promise<World> {
  const w = await world(me, [], { tree: "govuk", ...options });
  w.conduit.proposals.set(DATASET, seeded);
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const ME = "alice-1";
const PAGE = `/studio/model/proposals?case=${CASE_ID}`;
const REFUSED = "Deciding the proposed link types is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
const GONE = "That proposal is no longer there to decide.";

function PROPOSALS(): FakeProposal[] {
  return [
    { id: "p-works", name: "WORKS_WITH", label: "Works with", from_types: ["Person"], to_types: ["Organisation"], directed: true, proposed_by: "bob-2", proposed_at: "2026-11-20T09:00:00Z", reason: "Staff and their employer", status: "pending" },
    { id: "p-knows", name: "KNOWS_OF", label: null, from_types: ["Person"], to_types: ["Person"], directed: false, proposed_by: "carol-3", proposed_at: "2026-11-18T09:00:00Z", reason: "Named each other", status: "accepted", in_model: "draft", decided_by: "dave-4", decision_reason: "Seen in visits", basis: "probabilistic" },
    { id: "p-lost", name: "SHARES_CELL", label: "Shares a cell", from_types: ["Person"], to_types: ["Person"], directed: false, proposed_by: "carol-3", proposed_at: "2026-11-17T09:00:00Z", reason: "Same cell", status: "accepted", in_model: null, decided_by: "dave-4", decision_reason: "Wanted" },
    { id: "p-mine", name: "VISITED_BY", label: "Visited by", from_types: ["Person"], to_types: ["Person"], directed: true, proposed_by: ME, proposed_at: "2026-11-16T09:00:00Z", reason: "Visits", status: "pending" },
    { id: "p-secret", name: "COVERT_LINK", label: "Covert link", from_types: ["Person"], to_types: ["Vehicle"], directed: true, proposed_by: "eve-5", proposed_at: "2026-11-15T09:00:00Z", reason: "Above you", status: "pending", aboveClearance: true },
  ];
}

interface Card {
  html: string;
  title: string;
  tag: string | null;
  actions: { text: string; href: string }[];
  text: string;
}
function cardsOf(html: string): Card[] {
  return [...html.matchAll(/<div class="govuk-summary-card"[^>]*>([\s\S]*?)<!-- \/card -->/g)].map((m) => {
    const inner = m[0];
    return {
      html: inner,
      title: textOf(/<h3 class="govuk-summary-card__title">([\s\S]*?)<\/h3>/.exec(inner)?.[1] ?? ""),
      tag: /<strong class="govuk-tag[^"]*">([^<]*)<\/strong>/.exec(inner)?.[1] ?? null,
      actions: [...inner.matchAll(/<li class="govuk-summary-card__action"><a class="govuk-link" href="([^"]*)">([\s\S]*?)<\/a><\/li>/g)].map((a) => ({ href: (a[1] as string).replace(/&amp;/g, "&"), text: textOf(a[2] as string) })),
      text: textOf(inner),
    };
  });
}
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary" role="alert">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const decisions = (w: World) => w.conduit.calls.filter((c) => c.method === "POST" && /\/model\/proposals\/[^/]+\/(accept|decline)$/.test(c.path));
const lists = (w: World) => w.conduit.calls.filter((c) => c.method === "GET" && c.path.endsWith("/model/proposals"));
const decide = (w: World, fields: Record<string, string>, csrf?: string | false) => w.post("/studio/model/proposals", { case: CASE_ID, ...fields }, csrf);

describe("the proposed link types on the GOV.UK tree (Scenario MP)", () => {
  it("MP1: the proposals are summary cards in the route's order, each with its words and its status tag, where an accepted one stands in the model", async () => {
    const w = await make();
    const res = await w.get(PAGE);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/<html lang="en-GB" class="govuk-template" data-tree="govuk">/);
    const cards = cardsOf(res.text);
    expect(cards.map((c) => [c.title, c.tag])).toEqual([
      ["Works with WORKS_WITH", "Proposed"],
      ["KNOWS_OF KNOWS_OF", "In the draft model"],
      ["Shares a cell SHARES_CELL", "Accepted, not in the model"],
      ["Visited by VISITED_BY", "Proposed"],
      ["A proposed link type above your clearance", null],
    ]);
    const works = cards[0] as Card;
    expect(works.text).toContain("What it means: “Staff and their employer”");
    expect(works.text).toContain("Person to Organisation, one way. Proposed by bob-2 on 2026-11-20.");
    expect(cards[1]?.text).toContain("Person and Person, either way.");
    expect(cards[1]?.text).toContain("Decided by dave-4: “Seen in visits”");
    expect(works.actions.map((a) => a.text)).toEqual(["Add Works with to the draft model…", "Decline Works with…"]);
    // Accepted and in the draft: nothing to decide. Accepted and lost from the model: added again, never declined.
    expect(cards[1]?.actions).toEqual([]);
    expect(cards[2]?.actions.map((a) => a.text)).toEqual(["Add Shares a cell to the draft model again…"]);
    // The heading counts those still to decide: three (the withheld one is not this reader's to decide).
    expect(res.text).toContain('<h2 class="govuk-heading-m" id="proposals-heading">Proposed link types (3 to decide)</h2>');
    // Model is the open place.
    expect(res.text).toMatch(/<a class="govuk-link" href="\/studio\/model\?case=case-harbour" aria-current="page">1 Model<\/a>/);
  });

  it("MP2: a proposal above the reader's clearance is one line and its reason, with nothing of it in the page or an attribute, and no action", async () => {
    const w = await make();
    const res = await w.get(PAGE);
    const secret = cardsOf(res.text)[4] as Card;
    expect(secret.title).toBe("A proposed link type above your clearance");
    expect(secret.text).toBe(
      "A proposed link type above your clearance It was proposed in a case marked above your clearance, so its words are not shown and a data engineer of the dataset cleared for it decides it.",
    );
    expect(secret.actions).toEqual([]);
    for (const word of ["COVERT_LINK", "Covert link", "Vehicle", "eve-5", "Above you", "p-secret", "2026-11-15"]) expect(res.text).not.toContain(word);
  });

  it("MP3: adding to the draft model is a form: a basis and a reason, none chosen; the Conduit is sent exactly the two, and a banner says what was done", async () => {
    const w = await make();
    const form = await w.get(`${PAGE}&proposal=p-works&decide=accept`);
    expect(form.status).toBe(200);
    const card = cardsOf(form.text)[0] as Card;
    expect(card.html).toMatch(/<form method="post" action="\/studio\/model\/proposals" novalidate>/);
    expect(card.html).toContain('<input type="hidden" name="proposal" value="p-works">');
    expect(card.html).toContain('<input type="hidden" name="decide" value="accept">');
    expect(card.html).toContain('<label class="govuk-label" for="decision-reason">Why? (required)</label>');
    expect(card.html).toContain('<legend class="govuk-fieldset__legend govuk-fieldset__legend--s">What stands behind its links? (required)</legend>');
    expect(card.html).toContain('<label class="govuk-label govuk-radios__label" for="decision-basis-direct">Direct: a loader backs its links, from now on (links drawn before stay probabilistic)</label>');
    expect(card.html).toContain('<label class="govuk-label govuk-radios__label" for="decision-basis-probabilistic">Probabilistic: declared by an analyst, or statistically derived</label>');
    expect(card.html).not.toMatch(/name="basis"[^>]*checked/);
    expect(card.html).toContain(`<a class="govuk-link" href="/studio/model/proposals?case=${CASE_ID}#proposal-p-works">Cancel</a>`);
    // Opening the form sent nothing.
    expect(decisions(w)).toEqual([]);
    const done = await decide(w, { proposal: "p-works", decide: "accept", basis: "direct", reason: "  Payroll shows it  " });
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(PAGE);
    expect(decisions(w).map((c) => [c.path, JSON.parse(c.body)])).toEqual([
      [`/v1/datasets/${DATASET}/model/proposals/p-works/accept`, { basis: "direct", reason: "Payroll shows it" }],
    ]);
    expect(decisions(w)[0]?.headers["authorization"]).toBe(`Bearer ${w.me.token}`);
    const after = await w.get(PAGE);
    expect(after.text).toMatch(/<div class="govuk-notification-banner govuk-notification-banner--success" role="alert"/);
    expect(textOf(after.text)).toContain("Works with added to the draft model: its links can be promoted once that version is made live.");
    expect(cardsOf(after.text)[0]?.tag).toBe("In the draft model");
    // The banner is said once, from the session: never from the address.
    expect(textOf((await w.get(PAGE)).text)).not.toContain("added to the draft model: its links");
    expect(textOf((await w.get(`${PAGE}&done=accept&proposal=p-works`)).text)).not.toContain("added to the draft model: its links");
  });

  it("MP4: no basis, or no reason, is said in the screen's words in an error summary, with what was typed kept, and nothing is sent", async () => {
    const w = await make();
    const noBasis = await decide(w, { proposal: "p-works", decide: "accept", reason: "Typed reason" });
    expect(noBasis.status).toBe(422);
    expect(summaryOf(noBasis.text)).toContain("Say what stands behind its links: Direct or Probabilistic.");
    expect(noBasis.text).toContain('<a href="#decision-basis-direct">Say what stands behind its links: Direct or Probabilistic.</a>');
    expect(noBasis.text).toMatch(/<textarea class="govuk-textarea" id="decision-reason" name="reason" rows="3">Typed reason<\/textarea>/);
    const noReason = await decide(w, { proposal: "p-works", decide: "accept", basis: "probabilistic", reason: "   " });
    expect(noReason.status).toBe(422);
    expect(summaryOf(noReason.text)).toContain("Say why: a reason is required.");
    expect(noReason.text).toMatch(/<input class="govuk-radios__input" id="decision-basis-probabilistic" name="basis" type="radio" value="probabilistic" checked>/);
    const declineNoReason = await decide(w, { proposal: "p-works", decide: "decline", reason: "" });
    expect(summaryOf(declineNoReason.text)).toContain("Say why: a reason is required.");
    expect(decisions(w)).toEqual([]);
  });

  it("MP5: declining is a form with a reason; the Conduit is sent exactly the reason, and the banner says it was declined", async () => {
    const w = await make();
    const form = await w.get(`${PAGE}&proposal=p-works&decide=decline`);
    expect(cardsOf(form.text)[0]?.html).not.toContain('name="basis"');
    const done = await decide(w, { proposal: "p-works", decide: "decline", reason: "Not a link of ours", basis: "direct" });
    expect(done.status).toBe(303);
    expect(decisions(w).map((c) => [c.path, JSON.parse(c.body)])).toEqual([[`/v1/datasets/${DATASET}/model/proposals/p-works/decline`, { reason: "Not a link of ours" }]]);
    expect(textOf((await w.get(PAGE)).text)).toContain("Works with declined: its links stay in their case and are never promoted.");
  });

  it("MP6: a decision the store refuses is said in its words, never as a fault to try again, and nothing is written", async () => {
    const w = await make();
    const own = await decide(w, { proposal: "p-mine", decide: "accept", basis: "direct", reason: "Mine" });
    expect(own.status).toBe(422);
    expect(summaryOf(own.text)).toContain(PROPOSER_WORDS);
    expect(textOf(own.text)).not.toMatch(/try again/i);
    expect(w.conduit.proposals.get(DATASET)?.find((p) => p.id === "p-mine")?.status).toBe("pending");
    const already = await decide(w, { proposal: "p-knows", decide: "decline", reason: "Late" });
    expect(summaryOf(already.text)).toContain("This proposal is already accepted.");
    // No form is left open after a refusal.
    expect(own.text).not.toContain('name="decide"');
  });

  it("MP7: a proposal decided meanwhile and one of another unit get the one sentence", async () => {
    const seeded = [...PROPOSALS(), { id: "p-other", name: "OTHER", from_types: ["Person"], to_types: ["Person"], directed: true, proposed_by: "zed", reason: "x", otherUnit: true } as FakeProposal];
    const w = await make(person({ id: ME }), {}, seeded);
    const other = await decide(w, { proposal: "p-other", decide: "decline", reason: "No" });
    const none = await decide(w, { proposal: "p-nothing", decide: "decline", reason: "No" });
    expect(summaryOf(other.text)).toBe(`There is a problem ${GONE}`);
    expect(summaryOf(none.text)).toBe(summaryOf(other.text));
    expect(other.status).toBe(none.status);
    // A form asked for a proposal the list does not offer says the same and opens nothing.
    const asked = await w.get(`${PAGE}&proposal=p-other&decide=accept`);
    expect(summaryOf(asked.text)).toBe(`There is a problem ${GONE}`);
    expect(asked.text).not.toContain('name="decide"');
  });

  it("MP8: a composite dataset's model is read-only: a decision is refused in the Conduit's words, and no form is offered after it", async () => {
    const w = await make(person({ id: ME, datasetKind: "composite" }));
    const res = await decide(w, { proposal: "p-works", decide: "accept", basis: "direct", reason: "Why" });
    expect(res.status).toBe(409);
    expect(summaryOf(res.text)).toContain(COMPOSITE_WORDS);
    expect(res.text).not.toContain('name="decide"');
    expect(cardsOf(res.text).every((c) => c.actions.length === 0)).toBe(true);
  });
});

describe("the proposed link types' access control (rules 3 and 4)", () => {
  it("MP9: without the right, for a dataset not theirs, and for one that does not exist, the list is one sentence and no card, count or name", async () => {
    const noRight = await make(person({ id: ME, rights: ["edit_target_model"], proposals: [{ dataset_id: DATASET, dataset_name: DATASET_NAME, to_decide: 4 }] }));
    const refused = await noRight.get(PAGE);
    expect(refused.status).toBe(403);
    expect(textOf(refused.text)).toContain(REFUSED);
    expect(cardsOf(refused.text)).toEqual([]);
    expect(refused.text).not.toContain("WORKS_WITH");
    expect(textOf(refused.text)).not.toMatch(/\d+ to decide|\b4 proposed/);
    expect(refused.text).not.toContain("right_required");
    const denied = await make(person({ id: ME, datasetsDenied: [DATASET] }));
    const theirs = await denied.get(PAGE);
    const ghost = await make(person({ id: ME, cases: [caseRow({ dataset_ids: ["no-such-ds"], datasets: [DATASET_NAME] })], datasetsDenied: ["no-such-ds"] }));
    const nowhere = await ghost.get(PAGE);
    for (const page of [theirs, nowhere]) {
      expect(page.status).toBe(404);
      expect(textOf(page.text)).toContain(REFUSED);
      expect(cardsOf(page.text)).toEqual([]);
    }
    // Byte for byte but for the nonce, the session's own token, and the id each case names for its dataset.
    const plain = (html: string): string =>
      html
        .replace(/nonce="[^"]*"/g, "")
        .replace(/<meta name="csrf-token" content="[^"]*">/, "")
        .replace(/name="_csrf" value="[^"]*"/g, "")
        .split("no-such-ds")
        .join("harbour-extract");
    expect(plain(theirs.text)).toBe(plain(nowhere.text));
  });

  it("MP10: every decision is posted, and the Conduit's refusal of a person without the right, or of another dataset, is the list's sentence and nothing else", async () => {
    // Their rights could not be read, so nothing is guessed: the post is made, and the Conduit refuses it.
    const noRight = await make(person({ id: ME, rights: ["edit_target_model"] }));
    noRight.conduit.failing.add("/me/rights");
    const forged = await decide(noRight, { proposal: "p-works", decide: "accept", basis: "direct", reason: "Forged" });
    expect(decisions(noRight)).toHaveLength(1);
    expect(forged.status).toBe(403);
    expect(textOf(forged.text)).toContain(REFUSED);
    expect(cardsOf(forged.text)).toEqual([]);
    expect(forged.text).not.toContain("WORKS_WITH");
    // A person who holds the rights, posting for a dataset none of their cases reads (the case they name loads into another).
    const elsewhere = await make(person({ id: ME, datasetsDenied: [DATASET] }));
    const res = await decide(elsewhere, { proposal: "p-works", decide: "decline", reason: "Forged" });
    expect(res.status).toBe(404);
    expect(textOf(res.text)).toContain(REFUSED);
    expect(elsewhere.conduit.proposals.get(DATASET)?.[0]?.status).toBe("pending");
  });

  it("MP11: a decision without its anti-forgery token is refused, and nothing is sent", async () => {
    const w = await make();
    expect((await decide(w, { proposal: "p-works", decide: "decline", reason: "No token" }, false)).status).toBe(403);
    expect((await decide(w, { proposal: "p-works", decide: "decline", reason: "Wrong token" }, "not-the-token")).status).toBe(403);
    expect(decisions(w)).toEqual([]);
    expect(w.conduit.calls).toEqual([]);
  });

  it("MP12: one view is one read of the list beside the frame's own reads, and every read is the person's", async () => {
    const w = await make();
    await w.get(PAGE);
    expect(lists(w)).toHaveLength(1);
    expect(w.conduit.calls.filter((c) => c.path.includes("/proposals/"))).toEqual([]);
    for (const call of w.conduit.calls) {
      expect(call.headers["authorization"], call.path).toBe(`Bearer ${w.me.token}`);
      expect(call.headers["cookie"]).toBeUndefined();
    }
    // A refused decision re-reads the list once.
    const before = lists(w).length;
    await decide(w, { proposal: "p-mine", decide: "accept", basis: "direct", reason: "Mine" });
    expect(lists(w).length - before).toBe(1);
  });

  it("MP13: a list missing a field a proposal must have, or a list that failed, is said in words, never drawn as a part of a card or as none", async () => {
    for (const field of ["id", "name", "from_types", "to_types", "directed", "proposed_by", "reason"]) {
      const broken = PROPOSALS().map((p) => ({ ...p })) as unknown as Record<string, unknown>[];
      delete broken[0]?.[field];
      const w = await make(person({ id: ME }), {}, broken as unknown as FakeProposal[]);
      const res = await w.get(PAGE);
      expect(res.status, field).toBe(502);
      expect(summaryOf(res.text), field).toContain("The proposed link types could not be read. Try again in a few minutes.");
      expect(cardsOf(res.text), field).toEqual([]);
      expect(textOf(res.text)).not.toContain("No link types have been proposed");
    }
    const w = await make();
    w.conduit.failing.add("/model/proposals");
    const failed = await w.get(PAGE);
    expect(failed.status).toBe(502);
    expect(cardsOf(failed.text)).toEqual([]);
    const empty = await make(person({ id: ME }), {}, []);
    expect(textOf((await empty.get(PAGE)).text)).toContain("No link types have been proposed for this dataset.");
  });

  it("MP14: on the GOV.UK tree the reminder and the Model page's link go to this page, on the same case; on the Default tree they still go to the workspace", async () => {
    const waiting = { proposals: [{ dataset_id: DATASET, dataset_name: DATASET_NAME, to_decide: 2 }] };
    const g = await make(person({ id: ME, ...waiting }));
    const frame = await g.get(`/studio?case=${CASE_ID}`);
    expect(frame.text).toMatch(new RegExp(`<a class="govuk-link" href="/studio/model/proposals\\?case=${CASE_ID}" aria-describedby="studio-proposals-tip">2 proposed link types wait for you on the Model tab\\.</a>`));
    const model = await g.get(`/studio/model?case=${CASE_ID}`);
    expect(model.text).toContain(`<a class="govuk-link" href="/studio/model/proposals?case=${CASE_ID}">`);
    expect(model.text).not.toContain("data-opens-model");
    const d = await make(person({ id: ME, ...waiting }), { tree: "default" });
    const defaultFrame = await d.get(`/studio?case=${CASE_ID}`);
    expect(defaultFrame.text).toContain(`href="/?investigation=${CASE_ID}&amp;from=case&amp;view=ingest" data-opens-model="${DATASET}" aria-describedby="studio-proposals-tip"`);
    expect((await d.get(PAGE)).status).toBe(404);
  });

  it("MP17: the words say domain model, never target model, and never call an accepted proposal live", async () => {
    const w = await make();
    const pages = [await w.get(PAGE), await w.get(`${PAGE}&proposal=p-works&decide=accept`)];
    await decide(w, { proposal: "p-works", decide: "accept", basis: "direct", reason: "Why" });
    pages.push(await w.get(PAGE));
    expect(textOf(pages[0]?.text ?? "")).toContain("Added to the draft model, a type is made live with the next model version");
    for (const page of pages) {
      expect(page.text).not.toMatch(/target\s+model/i);
      expect(textOf(page.text)).not.toMatch(/\bis live\b|\bwent live\b|\bnow live\b/i);
      expect(page.text).not.toMatch(/\brecipe/i);
      expect(page.text).not.toMatch(/\son[a-z]+\s*=/i);
      expect(page.text).not.toMatch(/\sstyle\s*=/i);
    }
  });
});
