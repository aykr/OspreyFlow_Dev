/**
 * Review submitted data (FC11 step 4; R94; the final prototype's `review` screen; scenario RV), a Studio page of the GOV.UK tree at
 * `/studio/review-submitted?case=<case>[&dataset=<dataset>]` (the case opens the Studio's frame, `dataset` is the switch every Studio page
 * takes), on its own fixture Conduit (`reviewSubmittedConduit.ts`, which refuses as the three routes of Load data's queue refuse):
 *
 *  - RV1: one read of the queue, as the person, after the frame's; only the open dataset's rows, each said by its label and type, its case
 *    by name, who added it and who verified it with their comment; no identifier is printed; a row the reader may not read is not listed;
 *  - RV2: the rows grouped by case, one form for each (a merge takes one case), a new type first within its case;
 *  - RV3: a row the reader added or verified says so, a link says what it waits for, and neither has a box; any other has a box whose
 *    value is its id with the content token in a hidden field, and *Reject*;
 *  - RV4: the asking page for *Reject*: what is rejected, the reason's box with its hint, the item kept, *Reject* and *Cancel*; an item
 *    not in the queue is said in words, with a 404;
 *  - RV5: the reject post: the queue read, then one `POST /v1/submissions/{item}/reject` with the reason alone, then a 303 to the queue,
 *    which says the item is rejected once;
 *  - RV6: each refusal of a rejection in words with nothing done: no reason and one too long (the box kept), the adder's own, an item no
 *    longer there, the right, an ended session, no answer;
 *  - RV7: the dry run of the chosen items of one case: one `POST /v1/submissions/merge` with `confirm` false and the items and tokens as
 *    posted; a page saying nothing is merged yet, the counts, the new types with the model version, that a revert takes back the load and
 *    not the type, *Merge N into the dataset* with exactly those items and tokens, and *Back*;
 *  - RV8: the merge: the same items and tokens with `confirm` true, then a 303 and the outcome said once, naming the load as the view gives
 *    it; a merge that wrote no load says so;
 *  - RV9: nothing chosen, or an item with no token, said with nothing sent;
 *  - RV10: each refusal of a dry run or a merge in words with nothing done and the choices kept (the right, a missing item, changed since
 *    read, and each of the route's own codes);
 *  - RV11: a queue the Conduit fails to answer, does not answer or answers malformed is a 502 in words and never an empty list (rule 2); a
 *    merge with no answer is said as unconfirmed; an empty queue says so plainly; a reader without the right, and an ended session;
 *  - RV12: no tab, link or strip anywhere points at the page (the layout freeze), and a post without its anti-forgery token is refused
 *    with the Conduit never asked;
 *  - RV13: every page is whole in structure and accessible (the kit's `checkPage`);
 *  - RV14: a form of 400 items with their tokens, past the usual 32 KiB, is read whole (the page asks for a larger form);
 *  - RV15: the FUNCTIONS row closes with the page's path, which the GOV.UK route list holds once, at its end.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { batchFiles } from "../../server/gathered.js";
import { MAX_FORM_FIELDS, formFieldsOf, formLimitsOf } from "../../server/pages.js";
import { studioReviewSubmitted } from "../../server/reviewSubmitted.js";
import { checkPage } from "../kit/pageRules.js";
import { ALL_RIGHTS, CASE_ID, DATASET, DATASET_NAME, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { reviewSubmittedConduit, rowsHeld, seedReview } from "./reviewSubmittedConduit.js";
import type { QueueRow, ReviewSeed } from "./reviewSubmittedConduit.js";

const ME = "acct-tom";
const QUAY = "case-quay";
const OTHER = "case-other";
const OTHER_DATASET = "second-ds";
const PATH = "/studio/review-submitted";
const PAGE = `${PATH}?case=${CASE_ID}`;
const QUEUE = "/v1/submissions/queue";
const MERGE = "/v1/submissions/merge";
const RIGHTS = [...ALL_RIGHTS, "merge_submitted"];
const at = (clock: string): string => `2026-12-07T${clock}:00Z`;

const row = (over: Partial<QueueRow> & Pick<QueueRow, "item_id">): QueueRow => ({
  kind: "node", case_id: CASE_ID, case_name: "Wing review", dataset_id: DATASET, label: "SIM card 8812", type: "SIM card",
  added_by: "acct-priya", added_by_name: "Priya Shah", verified_by: "acct-alex", verified_by_name: "Alex Morgan",
  verified_comment: "Number matches the seizure log.", content: `token-${over.item_id}`, verified_at: at("10:00"), ...over,
});  // prettier-ignore

/** The queue as the route holds it, in the order it would send it ((verified_at, item_id): the new type is the last verified). */
const ROWS = (): QueueRow[] => [
  row({ item_id: "i-sim8812" }),
  row({ item_id: "i-quay", case_id: QUAY, case_name: "Quay watch", label: "Visit log 21 March", type: "Document", verified_comment: "Matches visit bookings.", verified_at: at("10:05") }),
  row({ item_id: "i-sim1930", label: "SIM card 1930", added_by: "acct-alex", added_by_name: "Alex Morgan", verified_by: "acct-priya", verified_by_name: "Priya Shah", verified_comment: "Official search record.", verified_at: at("10:10") }),
  row({ item_id: "i-mine", label: "SIM card 4407", added_by: ME, added_by_name: "Tom Reid", verified_at: at("10:15") }),
  row({ item_id: "i-vmine", label: "Seized handset", type: "Device", verified_by: ME, verified_by_name: "Tom Reid", verified_at: at("10:20") }),
  row({ item_id: "i-link", kind: "link", label: "07700 900418 Used in SIM card 8812", type: "Used in", waits_for: "SIM card 4407", verified_at: at("10:25") }),
  row({ item_id: "i-type", kind: "type_proposal", label: "USED_IN", type: "New type", verified_comment: "Seized SIMs need their own link to handsets.", verified_at: at("10:30") }),
  row({ item_id: "i-other", case_id: OTHER, case_name: "Other work", dataset_id: OTHER_DATASET, label: "Other dataset item", verified_at: at("10:35") }),
  row({ item_id: "i-hidden", label: "Source Hidden", marking: 1, verified_at: at("10:40") }),
]; // prettier-ignore

const open: World[] = [];
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

async function make(over: Parameters<typeof person>[0] = {}, seed: Partial<ReviewSeed> = {}): Promise<World> {
  const me = person({
    id: ME,
    rights: RIGHTS,
    cases: [
      caseRow(),
      caseRow({ id: QUAY, name: "Quay watch" }),
      caseRow({ id: OTHER, name: "Other work", datasets: ["Second dataset (synthetic)"], dataset_ids: [OTHER_DATASET] }),
    ],
    ...over,
  });
  seedReview(me, { rows: ROWS(), author: true, live: 3, datasets: { [DATASET]: DATASET_NAME, [OTHER_DATASET]: "Second dataset (synthetic)" }, ...seed });
  const w = await world(me, [], { tree: "govuk", conduit: reviewSubmittedConduit });
  open.push(w);
  return w;
}

const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<\/main>/.exec(html)?.[1] ?? html;
const textIn = (html: string): string => textOf(placeOf(html));
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const reads = (w: World): string[] => w.conduit.calls.filter((c) => c.method === "GET").map((c) => c.path);
const writes = (w: World) => w.conduit.calls.filter((c) => c.method !== "GET");
const merges = (w: World) => writes(w).filter((c) => c.path === MERGE).map((c) => JSON.parse(c.body) as { case_id: string; items: { item_id: string; content: string }[]; confirm: boolean });
const states = (w: World): string[] => rowsHeld(w.me).map((r) => `${r.item_id}:${r.state ?? "verified"}`);
const untouched = (w: World): void => expect(states(w)).toEqual(ROWS().map((r) => `${r.item_id}:verified`));

/** A post of the merge form for one case: the items ticked, each with its content token (as the form's hidden fields send them). */
function step(w: World, action: string, items: string[], over: { from?: string; tokens?: Record<string, string>; csrf?: string | false; plus?: [string, string][] } = {}) {
  const pairs: [string, string][] = [["case", CASE_ID], ["from", over.from ?? CASE_ID], ["action", action]];
  for (const id of items) pairs.push(["item", id], [`content:${id}`, over.tokens?.[id] ?? `token-${id}`]);
  return w.postPairs(PATH, [...pairs, ...(over.plus ?? [])], over.csrf);
}
const rejectAsk = (id: string): string => `${PAGE}&reject=${id}`;
const rejectPost = (w: World, id: string, reason: string, csrf?: string | false) => w.postPairs(PATH, [["case", CASE_ID], ["action", "reject"], ["item", id], ["reason", reason]], csrf);
const unescapeHtml = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');

describe("Review submitted data (FC11 step 4; R94; scenario RV)", () => {
  it("RV1: one read of the queue after the frame's; the open dataset's rows only, each said with its case, its people and their comment; no identifier; a hidden row not listed", async () => {
    const w = await make();
    const page = await w.get(PAGE);
    expect(page.status).toBe(200);
    expect(reads(w).filter((p) => p === QUEUE)).toHaveLength(1);
    // After the frame's own reads of the cases, the rights and who they are, which the page needs first.
    for (const frame of ["/v1/investigations", "/v1/me/rights", "/v1/me"]) expect(reads(w).indexOf(frame), frame).toBeLessThan(reads(w).indexOf(QUEUE));
    const text = textIn(page.text);
    for (const said of ["Review submitted data", "SIM card 8812", "SIM card 1930", "Wing review", "Quay watch", "Priya Shah", "Alex Morgan", "Number matches the seizure log.", "Official search record.", "Visit log 21 March", "Matches visit bookings.", "USED_IN", "Item · SIM card", "Link · Used in", "New type"]) {
      expect(text, said).toContain(said);
    }
    for (const gone of ["Source Hidden", "Other dataset item"]) expect(text, gone).not.toContain(gone);
    expect(text).not.toMatch(/acct-|token-|i-sim|i-quay|i-link|i-type|case-|harbour-extract|second-ds/);
    // Rule 7 beyond the text: no label, title or aria text carries an identifier either.
    expect(placeOf(page.text).replace(/<input[^>]*type="hidden"[^>]*>/g, "").replace(/(href|value)="[^"]*"/g, "")).not.toMatch(/acct-|token-|i-sim|i-quay|case-quay|second-ds/);
  });

  it("RV2: grouped by case, one form for each; a new type first within its case; any other dataset's rows only through the switch", async () => {
    const w = await make();
    const html = placeOf((await w.get(PAGE)).text);
    const forms = [...html.matchAll(/<form method="post"[\s\S]*?<\/form>/g)].map((m) => m[0]);
    expect(forms).toHaveLength(2);
    const [wing, quay] = forms as [string, string];
    expect(wing).toContain('name="from" value="case-harbour"');
    expect(quay).toContain('name="from" value="case-quay"');
    const labels = (form: string): string[] => [...form.matchAll(/<th scope="row"[^>]*>\s*(?:<strong>)?([^<]+?)\s*(?:<\/strong>)?\s*<br>/g)].map((m) => unescapeHtml(m[1] as string).trim());
    expect(labels(wing)).toEqual(["USED_IN", "SIM card 8812", "SIM card 1930", "SIM card 4407", "Seized handset", "07700 900418 Used in SIM card 8812"]);
    expect(labels(quay)).toEqual(["Visit log 21 March"]);
    expect(html.indexOf("Wing review")).toBeLessThan(html.indexOf("Quay watch"));
    // The switch: another dataset's queue is the case that serves it, and only its rows.
    const sent = await w.get(`${PAGE}&dataset=${OTHER_DATASET}`);
    expect([sent.status, sent.headers["location"]]).toEqual([303, `${PATH}?case=${OTHER}`]);
    const other = textIn((await w.get(`${PATH}?case=${OTHER}`)).text);
    expect(other).toContain("Other dataset item");
    expect(other).not.toContain("SIM card 8812");
  });

  it("RV3: own and waiting rows say so and have no box; the rest have a box with the id as value and a hidden token, and Reject", async () => {
    const w = await make();
    const html = placeOf((await w.get(PAGE)).text);
    const rowFor = (label: string): string => html.split("<tr").find((r) => r.includes(`>${label}`)) ?? "";
    const choosable: [string, string][] = [["i-sim8812", "SIM card 8812"], ["i-sim1930", "SIM card 1930"], ["i-type", "USED_IN"], ["i-quay", "Visit log 21 March"]];
    for (const [id, label] of choosable) {
      const cell = rowFor(label);
      expect(cell, id).toContain(`name="item" type="checkbox" value="${id}"`);
      expect(cell, id).toContain(`<input type="hidden" name="content:${id}" value="token-${id}">`);
      expect(cell, id).toContain(`&amp;reject=${id}"`);
    }
    const text = unescapeHtml(textOf(html));
    expect(text.split("You added or verified it")).toHaveLength(3);
    expect(text).toContain("Waits for SIM card 4407 to be verified");
    for (const id of ["i-mine", "i-vmine", "i-link"]) {
      expect(html, id).not.toContain(`value="${id}"`);
      expect(html, id).not.toContain(`name="content:${id}"`);
      expect(html, id).not.toContain(`reject=${id}`);
    }
    // The content token is a hidden field and never words.
    expect(text).not.toContain("token-");
  });

  it("RV4: the asking page for Reject: what is rejected, the reason's box with its hint, the item kept, Reject and Cancel; an item not in the queue is said in words", async () => {
    const w = await make();
    const ask = await w.get(rejectAsk("i-sim8812"));
    expect(ask.status).toBe(200);
    const html = placeOf(ask.text);
    const text = textOf(html);
    expect(text).toContain("Reject SIM card 8812");
    expect(text).toContain("Why it can't be merged");
    expect(text).toContain("The analysts see this. Priya Shah sees it in the case.");
    expect(html).toMatch(/<textarea[^>]*name="reason"/);
    expect(html).toContain('name="item" value="i-sim8812"');
    expect(html).toContain('name="action" value="reject"');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>\s*Reject\s*<\/button>/);
    expect(html).toContain(`href="${PAGE}"`);
    expect(text).toContain("Cancel");
    expect(w.conduit.calls.filter((c) => c.path === QUEUE)).toHaveLength(1);
    for (const gone of ["i-hidden", "i-other", "no-such-item"]) {
      const res = await w.get(rejectAsk(gone));
      expect([res.status, textIn(res.text).includes("That item is not waiting to be reviewed.")], gone).toEqual([404, true]);
    }
    expect(writes(w)).toEqual([]);
  });

  it("RV5: the reject post: the queue read, one reject with the reason alone, then the queue, which says it once", async () => {
    const w = await make();
    const done = await rejectPost(w, "i-sim8812", "Already loaded from the prison register.");
    expect([done.status, done.headers["location"]]).toEqual([303, PAGE]);
    expect(writes(w)).toHaveLength(1);
    const [sent] = writes(w);
    expect([sent?.method, sent?.path, JSON.parse(sent?.body ?? "{}")]).toEqual(["POST", "/v1/submissions/i-sim8812/reject", { reason: "Already loaded from the prison register." }]);
    const index = (p: string): number => w.conduit.calls.findIndex((c) => c.path === p);
    expect(index(QUEUE)).toBeGreaterThanOrEqual(0);
    expect(index(QUEUE)).toBeLessThan(index("/v1/submissions/i-sim8812/reject"));
    const after = await w.get(PAGE);
    expect(bannerOf(after.text)).toBe("SIM card 8812 is rejected. Priya Shah sees your reason in the case.");
    expect(placeOf(after.text)).not.toContain('value="i-sim8812"');
    expect(bannerOf((await w.get(PAGE)).text)).toBe("");
    expect(states(w)).toContain("i-sim8812:added");
  });

  it("RV6: each refusal of a rejection in words, nothing done: no reason, one too long, the adder's own, one no longer there, the right, an ended session, no answer", async () => {
    const w = await make();
    const blank = await rejectPost(w, "i-sim8812", "   ");
    expect(blank.status).toBe(422);
    expect(summaryOf(blank.text)).toContain("Give a reason: the analysts see it");
    expect(placeOf(blank.text)).toMatch(/<textarea[^>]*name="reason"/);
    expect(textIn(blank.text)).toContain("Reject SIM card 8812");
    const long = await rejectPost(w, "i-sim8812", "x".repeat(2001));
    expect(long.status).toBe(422);
    expect(summaryOf(long.text)).toContain("Your reason must be 2,000 characters or fewer");
    expect(placeOf(long.text)).toContain("x".repeat(2001));
    const mine = await rejectPost(w, "i-mine", "Because");
    expect([mine.status, textIn(mine.text).includes("You added this item, so another person must decide whether to reject it.")]).toEqual([409, true]);
    // (another dataset's item is in the route's queue, and so is not missing to it: only the page's own list leaves it out)
    for (const gone of ["i-hidden", "no-such-item"]) {
      const res = await rejectPost(w, gone, "Because");
      expect([res.status, textIn(res.text).includes("That item is not waiting to be reviewed.")], gone).toEqual([404, true]);
    }
    untouched(w);
    const unrighted = await make({ rights: ALL_RIGHTS });
    const refused = await rejectPost(unrighted, "i-sim8812", "Because");
    expect([refused.status, textIn(refused.text).includes("needs the right to merge submitted data, which you do not hold")]).toEqual([403, true]);
    // An ended session: the frame's own reads say so (as every Studio page does), and nothing is sent; one ended after them, the route's
    // 401 on the post, says it with a 401.
    const ended = await make();
    ended.conduit.people.clear();
    const over = await rejectPost(ended, "i-sim8812", "Because");
    expect(textOf(over.text)).toContain("Sign in again");
    expect(writes(ended)).toEqual([]);
    const lapsed = await make();
    lapsed.conduit.planted.set("/v1/submissions/i-sim8812/reject", { status: 401, body: { detail: "Not authenticated" } });
    const gone = await rejectPost(lapsed, "i-sim8812", "Because");
    expect([gone.status, textIn(gone.text).includes("Sign in again")]).toEqual([401, true]);
    const silent = await make();
    silent.conduit.planted.set("/v1/submissions/i-sim8812/reject", "dropped");
    const none = await rejectPost(silent, "i-sim8812", "Because");
    expect(none.status).toBe(502);
    expect(textIn(none.text)).toContain("It may not have been rejected: read the queue again to see.");
    expect(textIn(none.text)).not.toContain("is rejected.");
  });

  it("RV7: the dry run: one merge call with confirm false and the items and tokens as posted; the counts, the new type with the model version, the revert, Merge N and Back", async () => {
    const w = await make();
    const dry = await step(w, "dry-run", ["i-type", "i-sim8812", "i-sim1930"]);
    expect(dry.status).toBe(200);
    expect(merges(w)).toEqual([{ case_id: CASE_ID, items: [{ item_id: "i-type", content: "token-i-type" }, { item_id: "i-sim8812", content: "token-i-sim8812" }, { item_id: "i-sim1930", content: "token-i-sim1930" }], confirm: false }]);
    const html = placeOf(dry.text);
    const text = textOf(html);
    expect(text).toContain("Dry run");
    expect(text).toContain("Nothing has been merged yet.");
    expect(text).toContain("Into " + DATASET_NAME);
    expect(text).toMatch(/New types USED_IN \(domain model version 3 to 4\)/);
    expect(text).toMatch(/Items 2/);
    expect(text).toMatch(/Links and same-as 0/);
    expect(text).toMatch(/Pictures 0/);
    expect(text).toContain("A revert takes back the load, not the type.");
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*name="action"[^>]*value="merge"[^>]*>\s*Merge 3 into the dataset\s*<\/button>/);
    for (const id of ["i-type", "i-sim8812", "i-sim1930"]) {
      expect(html, id).toContain(`<input type="hidden" name="item" value="${id}">`);
      expect(html, id).toContain(`<input type="hidden" name="content:${id}" value="token-${id}">`);
    }
    expect(html).toContain('name="from" value="case-harbour"');
    expect(html).toContain(`href="${PAGE}"`);
    expect(text).toContain("Back");
    expect(text).not.toMatch(/token-|i-sim|acct-/);
    untouched(w);
    // Without a new type, no model version and no revert words.
    const plain = await step(w, "dry-run", ["i-sim8812"]);
    expect(textIn(plain.text)).not.toContain("domain model version");
    expect(textIn(plain.text)).not.toContain("A revert takes back");
    expect(textIn(plain.text)).toMatch(/New types None/);
    // A link and a picture are counted as theirs, apart from the items.
    const mixed = await make({}, { rows: [...ROWS(), row({ item_id: "i-pic", kind: "picture", label: "Handset photo", type: "Picture" }), row({ item_id: "i-held", kind: "link", label: "Held", type: "Held" })] });
    const counted = await step(mixed, "dry-run", ["i-sim8812", "i-pic", "i-held"]);
    expect(textIn(counted.text)).toMatch(/Items 1 Links and same-as 1 Pictures 1/);
  });

  it("RV8: the merge: the same items and tokens with confirm true, a 303, and the outcome said once, naming the load; a merge that wrote none says so", async () => {
    const w = await make();
    const done = await step(w, "merge", ["i-type", "i-sim8812"]);
    expect([done.status, done.headers["location"]]).toEqual([303, PAGE]);
    expect(merges(w)).toEqual([{ case_id: CASE_ID, items: [{ item_id: "i-type", content: "token-i-type" }, { item_id: "i-sim8812", content: "token-i-sim8812" }], confirm: true }]);
    const after = await w.get(PAGE);
    expect(bannerOf(after.text)).toBe(`2 merged into ${DATASET_NAME} as load L-0457. The analysts see them as Merged; other cases now see them as part of the dataset.`);
    expect(placeOf(after.text)).not.toMatch(/value="i-(sim8812|type)"/);
    expect(bannerOf((await w.get(PAGE)).text)).toBe("");
    expect(states(w)).toEqual(expect.arrayContaining(["i-type:merged", "i-sim8812:merged", "i-sim1930:verified"]));
    const typeOnly = await make();
    await step(typeOnly, "merge", ["i-type"]);
    expect(bannerOf((await typeOnly.get(PAGE)).text)).toBe(`1 merged into ${DATASET_NAME}. No load was written.`);
  });

  it("RV9: nothing chosen, or an item with no token, is said and nothing is sent", async () => {
    const w = await make();
    for (const action of ["dry-run", "merge"]) {
      const none = await step(w, action, []);
      expect([none.status, summaryOf(none.text)].join(" "), action).toBe("400 Choose at least one item to merge");
    }
    const tokenless = await w.postPairs(PATH, [["case", CASE_ID], ["from", CASE_ID], ["action", "dry-run"], ["item", "i-sim8812"]]);
    expect([tokenless.status, summaryOf(tokenless.text)]).toEqual([400, "Choose at least one item to merge"]);
    // One ticked item with its token and one without (a hand-made post): the whole post is refused in words, never merged
    // without the one that came short (the FC11 clearance's S4; rule 2).
    const short = await w.postPairs(PATH, [["case", CASE_ID], ["from", CASE_ID], ["action", "merge"], ["item", "i-sim8812"], ["content:i-sim8812", "token-i-sim8812"], ["item", "i-vmine"]]);
    expect([short.status, summaryOf(short.text)]).toEqual([400, "That could not be understood. Choose again."]);
    const odd = await step(w, "weigh", ["i-sim8812"]);
    expect(odd.status).toBe(400);
    expect(writes(w)).toEqual([]);
  });

  it("RV10: each refusal of a dry run or a merge in words, nothing done, the choices kept", async () => {
    const own = ["You verified this item, so a third person must merge it."];
    const cases: { name: string; seed?: Partial<ReviewSeed>; rights?: string[]; items: string[]; from?: string; tokens?: Record<string, string>; status: number; said: string }[] = [
      { name: "the right", rights: ALL_RIGHTS, items: ["i-sim8812"], status: 403, said: "needs the right to merge submitted data, which you do not hold" },
      { name: "a hidden item", items: ["i-hidden"], status: 404, said: "That item is not waiting to be reviewed." },
      { name: "another case's item", items: ["i-quay"], status: 404, said: "That item is not waiting to be reviewed." },
      { name: "changed since read", items: ["i-sim8812"], tokens: { "i-sim8812": "token-old" }, status: 409, said: "An item has changed since you read the queue. Read it again before merging it." },
      { name: "own item", items: ["i-vmine"], status: 409, said: own[0] as string },
      { name: "not an author", seed: { author: false }, items: ["i-sim8812"], status: 403, said: "Only one of the dataset's Authors can merge into it." },
      { name: "no live model", seed: { live: null }, items: ["i-type"], status: 409, said: `${DATASET_NAME} has no live model yet: make its first version live on the Model tab before merging a new type into it.` },
      { name: "a draft open", seed: { draftOpen: true }, items: ["i-type"], status: 409, said: `${DATASET_NAME}'s model has a draft open: make it live or discard it on the Model tab first, so that this merge makes live only its own new types.` },
      { name: "a model right", rights: [...RIGHTS.filter((r) => r !== "edit_target_model")], items: ["i-type"], status: 403, said: "Merging a new type needs the right to make a version of the dataset's model live, which you do not hold." },
      { name: "a link waits for its type", seed: { rows: ROWS().map((r) => (r.item_id === "i-sim1930" ? { ...r, blocked: { status: 422, error: "type_waits", message: "SIM card 1930 waits for its new type, USED_IN, to be verified and merged with it: new types come first." } } : r)) }, items: ["i-sim1930"], status: 422, said: "SIM card 1930 waits for its new type, USED_IN, to be verified and merged with it: new types come first." },
      { name: "a link waits for its end", seed: { rows: ROWS().map((r) => (r.item_id === "i-sim1930" ? { ...r, blocked: { status: 422, error: "link_waits", message: "SIM card 1930 waits for SIM card 4407 to be verified and merged with it: a link goes only with both its ends." } } : r)) }, items: ["i-sim1930"], status: 422, said: "SIM card 1930 waits for SIM card 4407 to be verified and merged with it: a link goes only with both its ends." },
    ];
    for (const c of cases) {
      for (const action of ["dry-run", "merge"]) {
        const w = await make(c.rights === undefined ? {} : { rights: c.rights }, c.seed ?? {});
        const res = await step(w, action, c.items, c.tokens === undefined ? {} : { tokens: c.tokens });
        const where = `${c.name} (${action})`;
        expect(res.status, where).toBe(c.status);
        expect(textIn(res.text), where).toContain(c.said);
        if (c.status !== 403 || c.name !== "the right") expect(summaryOf(res.text), where).toContain(c.said);
        expect(merges(w).every((m) => m.confirm === (action === "merge")), where).toBe(true);
        expect(w.conduit.calls.filter((x) => x.path === MERGE), where).toHaveLength(1);
        expect(states(w).filter((s) => s.endsWith(":merged")), where).toEqual([]);
        // The queue is drawn again, with what was chosen kept.
        if (c.status !== 403 || c.name !== "the right") {
          for (const id of c.items.filter((i) => ["i-sim8812", "i-sim1930", "i-type"].includes(i))) {
            expect(placeOf(res.text), where).toMatch(new RegExp(`name="item" type="checkbox" value="${id}" checked`));
          }
        }
      }
    }
  });

  it("RV11: a queue that fails, is not answered or is malformed is a 502 in words, never an empty list; a merge not answered is unconfirmed; an empty queue says so; no right; an ended session", async () => {
    const malformed: { name: string; body: unknown }[] = [
      { name: "an id that is a number", body: [{ ...JSON.parse(JSON.stringify(ROWS()[0])), item_id: 1 }] },
      { name: "a row not verified", body: [{ item_id: "i-x", kind: "node", state: "added" }] },
      { name: "no list", body: { rows: [] } },
    ];
    for (const how of [{ status: 500, body: "boom" }, ...malformed.map((m) => ({ status: 200, body: m.body }))]) {
      const w = await make();
      w.conduit.planted.set(QUEUE, how);
      const page = await w.get(PAGE);
      expect(page.status, JSON.stringify(how)).toBe(502);
      expect(textIn(page.text)).toContain("The submitted data could not be read.");
      expect(textIn(page.text)).not.toContain("Nothing is waiting");
    }
    const silent = await make();
    silent.conduit.planted.set(QUEUE, "dropped");
    expect((await silent.get(PAGE)).status).toBe(502);
    // A merge with no answer may have happened.
    const lost = await make();
    lost.conduit.planted.set(MERGE, "dropped");
    const dry = await step(lost, "dry-run", ["i-sim8812"]);
    expect([dry.status, summaryOf(dry.text)]).toEqual([502, "The dry run could not be carried out just now. Nothing was changed."]);
    const sent = await step(lost, "merge", ["i-sim8812"]);
    expect(sent.status).toBe(502);
    expect(summaryOf(sent.text)).toContain("It may have been merged: read the queue and the loads again before trying again.");
    // So does an answer that is a failure, or is not the route's (a merge's body that is not a count, or a dry run's where a merge was asked).
    const failing = [{ status: 500, body: "boom" }, { status: 201, body: { dry_run: false, nodes: "many" } }, { status: 201, body: { dry_run: true, dataset_name: "X", nodes: 1, links: 0, pictures: 0, new_types: [] } }];
    for (const how of failing) {
      const odd = await make();
      odd.conduit.planted.set(MERGE, how);
      const merged = await step(odd, "merge", ["i-sim8812"]);
      expect([merged.status, summaryOf(merged.text).includes("It may have been merged")], JSON.stringify(how)).toEqual([502, true]);
      expect(bannerOf((await odd.get(PAGE)).text)).toBe("");
    }
    // An empty queue says so plainly; so does one with nothing in this dataset.
    const empty = await make({}, { rows: [] });
    expect(textIn((await empty.get(PAGE)).text)).toContain("Nothing is waiting. Verified data from the unit's cases appears here.");
    const elsewhere = await make({}, { rows: ROWS().filter((r) => r.dataset_id !== DATASET) });
    expect(textIn((await elsewhere.get(PAGE)).text)).toContain("Nothing is waiting.");
    // The right, and an ended session.
    const unrighted = await make({ rights: ALL_RIGHTS });
    const refused = await unrighted.get(PAGE);
    expect([refused.status, textIn(refused.text).includes("needs the right to merge submitted data, which you do not hold")]).toEqual([403, true]);
    expect(textIn(refused.text)).not.toContain("SIM card");
    // An ended session: the frame's reads say so, as every Studio page does, and the page says nothing of the queue; one that ends after
    // them, the queue's own 401, is said with a 401.
    const ended = await make();
    ended.conduit.people.clear();
    const over = await ended.get(PAGE);
    expect(textOf(over.text)).toContain("Sign in again");
    expect(textOf(over.text)).not.toContain("SIM card");
    expect(textOf(over.text)).not.toContain("Nothing is waiting");
    const lapsed = await make();
    lapsed.conduit.planted.set(QUEUE, { status: 401, body: { detail: "Not authenticated" } });
    const gone = await lapsed.get(PAGE);
    expect([gone.status, textIn(gone.text).includes("Sign in again")]).toEqual([401, true]);
  });

  it("RV12: no tab, link or strip points at the page; a post without its anti-forgery token is refused and the Conduit never asked", async () => {
    const w = await make();
    for (const path of ["/studio", `/studio?case=${CASE_ID}`, `/studio/runs?case=${CASE_ID}`, `/studio/releases?case=${CASE_ID}`, PAGE]) {
      const served = await w.get(path);
      if (path === PAGE) expect(served.status).toBe(200);
      const html = served.text;
      const frame = html.replace(/<div class="studio-place">[\s\S]*<\/div>\s*<\/main>/, "");
      // (the frame's switch is a form whose action is the open page's own path: not a link to it)
      expect(frame, path).not.toMatch(/href="[^"]*review-submitted/);
    }
    expect(w.conduit.calls.filter((c) => c.path.startsWith("/v1/submissions/") && c.method === "POST")).toEqual([]);
    for (const action of ["dry-run", "merge"]) expect((await step(w, action, ["i-sim8812"], { csrf: false })).status, action).toBe(403);
    expect((await rejectPost(w, "i-sim8812", "Because", false)).status).toBe(403);
    expect(writes(w)).toEqual([]);
  });

  it("RV13: the queue, the asking page, the dry run, a refusal and the outcome are whole in structure and accessible", async () => {
    const w = await make();
    const pages: [string, string][] = [
      [PAGE, (await w.get(PAGE)).text],
      [rejectAsk("i-sim8812"), (await w.get(rejectAsk("i-sim8812"))).text],
      ["dry run", (await step(w, "dry-run", ["i-type", "i-sim8812"])).text],
      ["refusal", (await step(w, "dry-run", ["i-vmine"])).text],
      ["blank reason", (await rejectPost(w, "i-sim8812", " ")).text],
    ];
    await step(w, "merge", ["i-sim8812"]);
    pages.push(["outcome", (await w.get(PAGE)).text]);
    for (const [url, html] of pages) {
      expect(textOf(html), url).toContain("Review submitted data");
      await checkPage({ html, url });
    }
  });

  it("RV14: a form of 400 items with their tokens (over the usual 32 KiB) is read whole: all are sent", async () => {
    const w = await make();
    const ids = Array.from({ length: 400 }, (_, i) => `i-bulk-${i}`);
    const res = await step(w, "dry-run", ids, { tokens: Object.fromEntries(ids.map((id) => [id, `token-${id}-${"x".repeat(40)}`])) });
    // The route answers an item it does not hold as missing: the post was read in full and reached it.
    expect(res.status).toBe(404);
    expect(merges(w)).toHaveLength(1);
    expect(merges(w)[0]?.items).toHaveLength(400);
  });

  it("RV16: 500 items are read and sent whole; more than 500 are refused in words naming 500, and the route is not asked (rule 2)", async () => {
    const w = await make();
    const many = (n: number): string[] => Array.from({ length: n }, (_, i) => `i-bulk-${i}`);
    const tokens = (ids: string[]): Record<string, string> => Object.fromEntries(ids.map((id) => [id, `token-${id}-${"x".repeat(40)}`]));
    const five = many(500);
    expect((await step(w, "dry-run", five, { tokens: tokens(five) })).status).toBe(404);
    expect(merges(w)[0]?.items).toHaveLength(500);
    // One past the route's limit is read (the page's own field limit leaves room) and said with its figure; nothing is cut.
    const over = many(501);
    const one = await step(w, "dry-run", over, { tokens: tokens(over) });
    expect(one.status).toBe(422);
    expect(textOf(one.text)).toContain("You can merge up to 500 items at once. You chose 501");
    expect(textOf(one.text)).toContain("Review submitted data");
    // Past what the form parser reads, by its fields or its bytes: the same limit said, a 413, never the bare "not understood".
    for (const n of [600, 3000]) {
      const ids = many(n);
      const res = await step(w, "dry-run", ids, { tokens: tokens(ids) });
      expect(res.status, String(n)).toBe(413);
      expect(textOf(res.text), String(n)).toContain("You can merge up to 500 items at once. You chose more than that");
      expect(textOf(res.text), String(n)).not.toContain("not understood");
    }
    expect(merges(w)).toHaveLength(1);
  });

  it("RV16: a page's field limit is held at start: a whole number, at most MAX_FORM_FIELDS, and only with formBytes", () => {
    expect(formFieldsOf([studioReviewSubmitted]).get(studioReviewSubmitted.path)).toBe(1018);
    expect(() => formLimitsOf([studioReviewSubmitted])).not.toThrow();
    expect(() => formLimitsOf([{ ...studioReviewSubmitted, formFields: MAX_FORM_FIELDS + 1 }])).toThrow(/at most 5000/);
    expect(() => formLimitsOf([{ ...studioReviewSubmitted, formFields: 1.5 }])).toThrow(/fields/);
    expect(() => formLimitsOf([{ ...studioReviewSubmitted, formBytes: undefined }])).toThrow(/only with formBytes/);
  });

  it("RV15: the row closes: studio-review-submitted's route is the page's path, which the GOV.UK route list holds once, at its end", () => {
    // The rows as the build gathers them: FUNCTIONS.yaml, then each batch's own file (this page's row is in functions.d/b3-fc11.yaml).
    const base = fileURLToPath(new URL("../../FUNCTIONS.yaml", import.meta.url));
    const functions = [base, ...batchFiles(fileURLToPath(new URL("../../functions.d/", import.meta.url)), [".yaml"])].map((f) => readFileSync(f, "utf8")).join("\n");
    const found = /\n  - id: studio-review-submitted\n(?:    [^\n]*\n)*?    route: "([^"]*)"/.exec(functions);
    expect(found?.[1]).toBe(PATH);
    const routes = readFileSync(new URL("../../tree-govuk/routes.yaml", import.meta.url), "utf8").split("\n").filter((l) => l.trim() !== "");
    expect(routes.filter((line) => line.trim() === `- ${PATH}`)).toHaveLength(1);
    expect(routes.at(-1)?.trim()).toBe(`- ${PATH}`);
  });
});
