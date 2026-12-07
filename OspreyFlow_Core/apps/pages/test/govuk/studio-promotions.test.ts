/**
 * Analyst promotions on the GOV.UK tree (slice IS5d3a; FUNCTIONS row `studio-runs-promotions`, page `/studio/runs/promotions`; scenario
 * RP, written from the React screen `apps/workspace/src/ingest/runs/promotions.tsx`). `tests/glass_trees/test_govuk_studio_promotions_
 * scenario.py` holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - React's columns, words or status tags drifting; Review offered on one's own promotion                 -> RP1
 *  - what the route withholds from a non-Author drawn all the same; Details read for the list              -> RP2
 *  - a promotion above the reader's clearance told apart from none                                         -> RP3
 *  - Approve sending anything but `{"approve": true}`; the outcome in the address                          -> RP4
 *  - a blank reason sent for the Conduit to refuse                                                          -> RP5
 *  - a rejection's body                                                                                      -> RP6
 *  - Keep it waiting posting anything                                                                        -> RP7
 *  - the revert command built by the page for everyone                                                      -> RP8
 *  - a refused read or write drawn with what it refused; two refusals told apart                             -> RP9
 *  - a decision not checked for its anti-forgery token                                                       -> RP10
 * The fake Conduit refuses as the routes do, in their order (`./promotionsConduit.ts`, rule 15).
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { STATUS_WORDS, addsInWords } from "../../server/views/promotionsWords.js";
import { ALL_RIGHTS, CASE_ID, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { NOT_AN_AUTHOR_WORDS, OWN_WORDS, promotion, seedPromotions } from "./promotionsConduit.js";
import type { PromotionsSeed } from "./promotionsConduit.js";

/** The shared package, loaded when the test runs and named by a variable, as `test/server/studioShared.test.ts` loads it. */
interface Shared {
  addsInWords(p: { nodes: number; links: number }): string;
  STATUS_WORDS: Record<string, string>;
}
const SHARED = "@ospreyflow/glass-shared";
let shared: Shared;
beforeAll(async () => {
  shared = (await import(/* @vite-ignore */ SHARED)) as Shared;
});

const RIGHTS = [...ALL_RIGHTS, "review_promotions"];
const ITEMS = [
  { element_id: "e1", kind: "node", type: "Vehicle", label: "Blue van", marking: "OFFICIAL", source_note: "seen at the gate", grading: "B2", goes_in_as: null },
  { element_id: "e2", kind: "node", type: "Person", label: "Sam Example", marking: "OFFICIAL", source_note: null, grading: null, goes_in_as: "Visitor" },
];

function SEED(): PromotionsSeed {
  return {
    author: true,
    promotions: [
      promotion(),
      promotion({ id: "p-2", load_id: "promotion-own-2", proposed_by: "analyst-1", proposed_by_name: "Analyst One", may_review: false, why_not: OWN_WORDS, nodes: 1, links: 0 }),
      promotion({
        id: "p-3",
        load_id: "promotion-done-3",
        status: "committed",
        reviewed_by: "robin-1",
        reviewed_by_name: "Robin Reviewer",
        may_review: false,
        revert_command: "python -m scripts.revert_promotion promotion-done-3 --reverted-by <your username>",
      }),
      promotion({ id: "p-4", load_id: "promotion-no-4", status: "rejected", reviewed_by_name: "Robin Reviewer", reason: "Source note too thin", may_review: false, trigger: "layer_merge" }),
      promotion({ id: "p-other", load_id: "promotion-other-ds", dataset_id: "second-ds", dataset_name: "Second dataset" }),
    ],
    aboveClearance: [promotion({ id: "p-secret", load_id: "promotion-secret" })],
    details: { "p-1": { items: ITEMS, matches: [{ drawn: "e1", drawn_label: "Blue van", loaded: "n9", loaded_label: "Blue Transit van", loaded_type: "Vehicle", score: 0.87 }] } },
  };
}

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, seed: PromotionsSeed = SEED()): Promise<World> {
  const w = await world(person({ rights: RIGHTS, ...over }), [], { tree: "govuk" });
  seedPromotions(w.me, seed);
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const LIST = `/studio/runs/promotions?dataset=${DATASET}`;
const one = (id: string, extra = ""): string => `${LIST}&promotion=${id}${extra}`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const rowsOf = (html: string): string[][] =>
  [...(/<tbody[\s\S]*?<\/tbody>/.exec(placeOf(html))?.[0] ?? "").matchAll(/<tr class="govuk-table__row">([\s\S]*?)<\/tr>/g)].map((m) =>
    [...(m[1] as string).matchAll(/<td class="govuk-table__cell">([\s\S]*?)<\/td>/g)].map((c) => textOf(c[1] as string)),
  );
const decisions = (w: World) => w.conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/decision"));
const detailReads = (w: World) => w.conduit.calls.filter((c) => c.method === "GET" && /\/promotions\/[^/]+$/.test(c.path));
const decide = (w: World, id: string, action: string, reason?: string, csrf?: string | false) =>
  w.post("/studio/runs/promotions", { dataset: DATASET, promotion: id, action, ...(reason === undefined ? {} : { reason }) }, csrf);
const plain = (html: string, a: string, b: string): string =>
  html.replace(/nonce="[^"]*"/g, "").replace(/<meta name="csrf-token" content="[^"]*">/, "").replace(/name="_csrf" value="[^"]*"/g, "").split(a).join(b);

describe("Analyst promotions on the GOV.UK tree (Scenario RP)", () => {
  it("RP1: the promotions are a table with React's columns; one's own has the reason and Details, never Review", async () => {
    expect(STATUS_WORDS).toEqual(shared.STATUS_WORDS);
    for (const [nodes, links] of [[0, 0], [1, 0], [2, 1], [1, 2], [3, 3]] as const) expect(addsInWords({ nodes, links })).toBe(shared.addsInWords({ nodes, links }));

    const w = await make();
    const res = await w.get(LIST);
    expect(res.status).toBe(200);
    const p = placeOf(res.text);
    expect(p).toContain('<h2 class="govuk-heading-l">Analyst promotions</h2>');
    expect(textOf(p)).toContain("Drawn items promoted from a case's board into this dataset, each as one load.");
    const heads = [...p.matchAll(/<th scope="col" class="govuk-table__header">([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1] as string));
    expect(heads).toEqual(["Load", "What it adds", "Who", "Case", "Status", "Actions"]);
    const rows = rowsOf(res.text);
    expect(rows.map((r) => r.slice(0, 5))).toEqual([
      ["promotion-wing-1", "2 items and 1 link", "Alice Example, 27 Nov", "Harbour review", "Waiting for review"],
      ["promotion-own-2", "1 item", "Analyst One, 27 Nov", "Harbour review", "Waiting for review"],
      ["promotion-done-3", "2 items and 1 link", "Alice Example, 27 Nov", "Harbour review", "Committed by Robin Reviewer"],
      ["promotion-no-4 · a removed case's layer", "2 items and 1 link", "Alice Example, 27 Nov", "Harbour review", "Rejected by Robin Reviewer — Source note too thin"],
    ]);
    expect(p).toContain('<strong class="govuk-tag govuk-tag--yellow">Waiting for review</strong>');
    expect(p).toContain(`<a class="govuk-link" href="/studio/runs/promotions?dataset=${DATASET}&amp;promotion=p-1">Review<span class="govuk-visually-hidden"> load promotion-wing-1</span></a>`);
    expect(rows[1]?.[5]).toBe(`Details load promotion-own-2 ${OWN_WORDS}`);
    // Another dataset's promotion is not this dataset's.
    expect(p).not.toContain("promotion-other-ds");
    // The Runs place links here, and the frame has Runs open.
    expect(res.text).toContain('<strong class="app-side-nav__current" aria-current="page">Promotions from cases</strong>');
    expect(placeOf((await w.get(`/studio/runs?dataset=${DATASET}`)).text)).toContain(`<a class="govuk-link" href="/studio/runs/promotions?dataset=${DATASET}">Analyst promotions</a>`);
  });

  it("RP2: a non-Author reads what the route gives them, and Details is refused in its words; no item is read for the list", async () => {
    const seed = SEED();
    seed.author = false;
    seed.promotions = [promotion({ case_id: "", case_name: "a case reading this dataset", proposed_by: "", proposed_by_name: "An analyst of a case reading this dataset", may_review: false, why_not: "Only one of the dataset's Authors who may review promotions can decide this: you are not one of its Authors." })];
    const w = await make({}, seed);
    const res = await w.get(LIST);
    expect(rowsOf(res.text)[0]?.slice(2, 4)).toEqual(["An analyst of a case reading this dataset, 27 Nov", "a case reading this dataset"]);
    expect(textOf(placeOf(res.text))).toContain("you are not one of its Authors.");
    expect(detailReads(w)).toEqual([]);
    const details = await w.get(one("p-1"));
    expect(details.status).toBe(403);
    expect(textOf(placeOf(details.text))).toContain(NOT_AN_AUTHOR_WORDS);
    expect(details.text).not.toContain("Blue van");
    expect(details.text).not.toContain("Approve and commit");
  });

  it("RP3: a promotion above the reader's clearance is not listed, and its id is the same page as an unknown one", async () => {
    const w = await make();
    expect(placeOf((await w.get(LIST)).text)).not.toContain("promotion-secret");
    const secret = await w.get(one("p-secret"));
    const none = await w.get(one("p-none"));
    expect(secret.status).toBe(404);
    expect(textOf(placeOf(secret.text))).toBe("That promotion is no longer there to review.");
    expect(plain(secret.text, "p-secret", "p-none")).toBe(plain(none.text, "p-secret", "p-none"));
    // Another dataset's promotion, by its id, alike.
    const other = await w.get(one("p-other"));
    expect(plain(other.text, "p-other", "p-none")).toBe(plain(none.text, "p-secret", "p-none"));
  });

  it("RP4: Review shows the items; Approve and commit posts exactly {approve: true}, then 303 and React's banner", async () => {
    const w = await make();
    const details = await w.get(one("p-1"));
    expect(details.status).toBe(200);
    const p = placeOf(details.text);
    expect(p).toContain('<h2 class="govuk-heading-l">Load promotion-wing-1: 2 items and 1 link from Harbour review</h2>');
    const rows = [...p.matchAll(/<dt class="govuk-summary-list__key">([^<]*)<\/dt>\s*<dd class="govuk-summary-list__value">([^<]*)<\/dd>/g)].map((m) => [m[1], m[2]]);
    expect(rows).toEqual([
      ["Blue van", "Vehicle, OFFICIAL, graded B2 — seen at the gate"],
      ["Sam Example", "Person (goes in as a new Visitor), OFFICIAL"],
    ]);
    expect(textOf(p)).toContain("Proposed as the same, for a person to confirm later Blue van and Blue Transit van (Vehicle), 87%");
    expect(p).toMatch(/<button type="submit" class="govuk-button" name="action" value="approve">Approve and commit<\/button>/);
    const done = await decide(w, "p-1", "approve");
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(LIST);
    expect(decisions(w).map((c) => [c.path, JSON.parse(c.body)])).toEqual([[`/v1/datasets/${DATASET}/promotions/p-1/decision`, { approve: true }]]);
    expect(decisions(w)[0]?.headers["authorization"]).toBe(`Bearer ${w.me.token}`);
    const after = await w.get(LIST);
    expect(bannerOf(after.text)).toBe("Approved and committed: load promotion-wing-1.");
    expect(bannerOf((await w.get(LIST)).text)).toBe("");
    // A promotion some of whose items are withheld from the reader cannot be approved: React's words, and the button disabled.
    const withheld = SEED();
    withheld.details = { "p-1": { items: ITEMS.slice(0, 1), withheld: true } };
    const hw = await make({}, withheld);
    const hp = placeOf((await hw.get(one("p-1"))).text);
    expect(textOf(hp)).toContain("Some of its items are not shown to you, so you may not approve it.");
    expect(hp).toMatch(/value="approve" disabled aria-describedby="promotion-withheld">Approve and commit<\/button>/);
  });

  it("RP5: a rejection with no reason is said in React's words, and nothing is sent", async () => {
    const w = await make();
    const form = placeOf((await w.get(one("p-1", "&reject=yes"))).text);
    expect(form).toMatch(/<label class="govuk-label" for="promotion-reject-reason">Why it is rejected<\/label>/);
    for (const blank of ["", "   "]) {
      const res = await decide(w, "p-1", "reject", blank);
      expect(res.status).toBe(400);
      expect(summaryOf(res.text)).toBe("Say why it is rejected: the analyst sees the reason on their board.");
      expect(placeOf(res.text)).toContain('<textarea class="govuk-textarea govuk-textarea--error" id="promotion-reject-reason" name="reason" rows="4" aria-describedby="promotion-reject-reason-error">');
    }
    expect(decisions(w)).toEqual([]);
  });

  it("RP6: Reject with a reason posts {approve: false, reason}, then 303 and React's banner", async () => {
    const w = await make();
    const done = await decide(w, "p-1", "reject", "  Source note too thin  ");
    expect(done.status).toBe(303);
    expect(decisions(w).map((c) => JSON.parse(c.body))).toEqual([{ approve: false, reason: "Source note too thin" }]);
    expect(bannerOf((await w.get(LIST)).text)).toBe("Rejected: load promotion-wing-1.");
    // A reason longer than the route takes is said on the page, and nothing is sent.
    const long = await decide(w, "p-1", "reject", "x".repeat(2001));
    expect(long.status).toBe(400);
    expect(summaryOf(long.text)).toBe("Say why in at most 2,000 characters.");
    expect(decisions(w)).toHaveLength(1);
  });

  it("RP7: Keep it waiting is a link back to the promotion, and sends nothing", async () => {
    const w = await make();
    const form = placeOf((await w.get(one("p-1", "&reject=yes"))).text);
    expect(form).toContain(`<a class="govuk-link" href="/studio/runs/promotions?dataset=${DATASET}&amp;promotion=p-1">Keep it waiting</a>`);
    expect(form).toContain(`<a class="govuk-link" href="/studio/runs/promotions?dataset=${DATASET}">Back to the analyst promotions</a>`);
    expect(decisions(w)).toEqual([]);
    // Reject with a reason opens the form as a link, with no post.
    expect(placeOf((await w.get(one("p-1"))).text)).toContain(
      `<a href="/studio/runs/promotions?dataset=${DATASET}&amp;promotion=p-1&amp;reject=yes" role="button" draggable="false" class="govuk-button govuk-button--warning">Reject with a reason</a>`,
    );
  });

  it("RP8: the revert command is shown where the route sent one, to whoever may revert, and built for nobody", async () => {
    const w = await make({ rights: [...RIGHTS, "revert_loads"] });
    const rows = rowsOf((await w.get(LIST)).text);
    expect(rows[2]?.[5]).toContain("Revert it, from OspreyFlow_Core, with the Conduit stopped: python -m scripts.revert_promotion promotion-done-3 --reverted-by <your username>");
    for (const i of [0, 1, 3]) expect(rows[i]?.[5]).not.toContain("revert_promotion");
    // Without the right, none, even where the route sent one.
    const without = await make();
    expect((await without.get(LIST)).text).not.toContain("revert_promotion");
  });

  it("RP9: refused reads and writes are one sentence or the route's words; another dataset's and none alike", async () => {
    // Without the right to review promotions: React's words, no table.
    const noRight = await make({ rights: ALL_RIGHTS });
    const refused = await noRight.get(LIST);
    expect(textOf(placeOf(refused.text))).toContain("You need Review promotions to see the analyst promotions into this dataset: they are reviewed by the dataset's Authors who hold it.");
    expect(refused.text).not.toContain("govuk-table");
    expect(refused.text).not.toContain("Missing right");
    // A dataset the Conduit does not open for the person: one sentence.
    const denied = await make({ datasetsDenied: [DATASET] });
    const no = await denied.get(LIST);
    expect(textOf(placeOf(no.text))).toContain("Reading the analyst promotions is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    expect(no.text).not.toContain("promotion-wing-1");
    // Catch-up, 29 November 2026 (rule 4): a promotion's Details, read without the right and on a dataset not theirs, and a decision
    // forged on a dataset not theirs: each asked, refused, and one sentence with nothing of the promotion.
    for (const [w, words] of [
      [noRight, "Reading the analyst promotions is not available to you: it needs rights you do not hold, or the dataset is not one of yours."],
      [denied, "Reading the analyst promotions is not available to you: it needs rights you do not hold, or the dataset is not one of yours."],
    ] as const) {
      const page = await w.get(one("p-1"));
      expect([403, 404]).toContain(page.status);
      expect(textOf(placeOf(page.text))).toContain(words);
      expect(page.text).not.toContain("promotion-wing-1");
      expect(placeOf(page.text)).not.toContain("govuk-summary-list");
      expect(w.conduit.calls.some((c) => c.method === "GET" && c.path.endsWith("/promotions/p-1"))).toBe(true);
    }
    const forgedElsewhere = await decide(denied, "p-1", "approve");
    expect(decisions(denied)).toHaveLength(1);
    expect(forgedElsewhere.status).toBe(404);
    expect(textOf(placeOf(forgedElsewhere.text))).toBe("Deciding this promotion is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    // A decision forged by a non-Author: posted, refused, said in its words.
    const seed = SEED();
    seed.author = false;
    const nonAuthor = await make({}, seed);
    const forged = await decide(nonAuthor, "p-1", "approve");
    expect(decisions(nonAuthor)).toHaveLength(1);
    expect(forged.status).toBe(403);
    expect(textOf(placeOf(forged.text))).toContain(NOT_AN_AUTHOR_WORDS);
    // A decision on one's own promotion: posted, refused in its words.
    const w = await make();
    const own = await decide(w, "p-2", "approve");
    expect(own.status).toBe(403);
    expect(summaryOf(own.text)).toBe(OWN_WORDS);
    // A decision forged for another dataset's promotion, and for none: alike.
    const otherDs = await decide(w, "p-other", "approve");
    const nowhere = await decide(w, "p-none", "approve");
    for (const r of [otherDs, nowhere]) {
      expect(r.status).toBe(404);
      expect(textOf(placeOf(r.text))).toBe("That promotion is no longer there to review.");
    }
    expect(plain(otherDs.text, "p-other", "p-none")).toBe(plain(nowhere.text, "p-other", "p-none"));
    // One already decided: the route's words.
    const decided = await decide(w, "p-3", "approve");
    expect(decided.status).toBe(409);
    expect(summaryOf(decided.text)).toBe("This promotion has already been decided.");
    // Without the right, the decision is posted all the same and refused in one sentence.
    const forgedNoRight = await decide(noRight, "p-1", "approve");
    expect(decisions(noRight)).toHaveLength(1);
    expect(forgedNoRight.status).toBe(403);
    expect(textOf(placeOf(forgedNoRight.text))).toBe("Deciding this promotion is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    // A failing Conduit: nothing was changed.
    const failing = await make();
    failing.conduit.failing.add("/decision");
    const failed = await decide(failing, "p-1", "approve");
    expect(failed.status).toBe(502);
    expect(summaryOf(failed.text)).toBe("Deciding could not be carried out just now. Nothing was changed. Try again in a few minutes.");
  });

  it("RP10: a decision without its anti-forgery token is refused, and the Conduit is never asked", async () => {
    const w = await make();
    expect((await decide(w, "p-1", "approve", undefined, false)).status).toBe(403);
    expect((await decide(w, "p-1", "reject", "a reason", false)).status).toBe(403);
    expect(decisions(w)).toEqual([]);
  });
});
