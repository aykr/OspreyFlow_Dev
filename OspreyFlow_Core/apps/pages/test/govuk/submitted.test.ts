/**
 * The Submitted data tab (FC11 step 3b; R94; the final prototype's `submitted` screen; scenario SD), on its own fixture Conduit
 * (`submittedConduit.ts`, which refuses as the routes refuse):
 *
 *  - SD1: the case's own read first (its gate), then the reader's list (their level), the case's submitted list, who they are and their
 *    rights, each once, as the person; each row says what the item is, its kind and type, who added it and when, and where it stands,
 *    with the hint text; no identifier is shown; a row the reader may not read is not listed (rule 3, the route's);
 *  - SD2: the rows by state (All, Added, Verified, Merged), each a link with its count; any other state is the page that is not there;
 *  - SD3: *Verify* is offered to a holder of `verify_submitted` at Editor or above on another person's Added item; on their own, "Another
 *    analyst verifies it"; without the right, the right is said once in words (REQ-044) and nothing offered; a Viewer is offered nothing;
 *  - SD4: the asking page (`&verify=<item>`): what is verified, the comment's box with its hint, the token kept, *Verify* and *Cancel*;
 *    an item not in the list is the page that is not there;
 *  - SD5: the post: one `POST …/submissions/{item}/verify` with the comment and the token as read, then a 303 to the list, which says
 *    the item is verified;
 *  - SD6: each refusal in the page's words, with nothing done: no comment and one too long (the box kept), changed since read, the
 *    reader's own, no longer Added, the right (named), a hidden or missing item (the page that is not there), an ended session;
 *  - SD7: a list that fails, is not answered, or is not the route's: could not be read (a 502), never an empty list (rule 2);
 *  - SD8: a verification's comment, a rejection's reason and a merge are said on their rows;
 *  - SD9: every page is whole in structure and accessible (the kit's `checkPage`).
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { SESSION_ENDED_WORDS } from "../../server/views/studioWords.js";
import { SUBMITTED_WORDS } from "../../server/views/submittedWords.js";
import { checkPage } from "../kit/pageRules.js";
import { withoutCaseBar } from "../support/caseBar.js";
import { testClock } from "../support/clock.js";
import { FRAME_PATHS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { submittedConduit } from "./submittedConduit.js";
import type { Call, SubmittedCase, SubmittedConduit, SubmittedConduitOptions, SubmittedReader, SubmittedRow } from "./submittedConduit.js";

const UNIT = "quay-unit";
const CASE = "c-quay";
const PATH = "/cases/submitted";
const ME = "acct-priya";

const row = (over: Partial<SubmittedRow> & Pick<SubmittedRow, "item_id">): SubmittedRow => ({
  kind: "node", state: "added", label: "SIM card 4407", type: "SIM card", added_by: "acct-alex", added_by_name: "Alex Morgan",
  added_at: "2026-12-07T09:52:00Z", content: `token-${over.item_id}`, ...over,
});  // prettier-ignore

const ROWS: SubmittedRow[] = [
  row({ item_id: "s-type", kind: "type_proposal", label: "USED_IN", type: "New type", state: "verified", verified_by: "acct-alex",
        verified_by_name: "Alex Morgan", verified_comment: "Seized SIMs need their own link to handsets." }),
  row({ item_id: "s-alex", label: "SIM card 1930" }),
  row({ item_id: "s-mine", label: "SIM card 4407", added_by: ME, added_by_name: "Priya Shah" }),
  row({ item_id: "s-link", kind: "link", label: "07700 900418 Used in SIM card 8812", type: "Used in", added_by: ME, added_by_name: "Priya Shah",
        rejected_by: "acct-tom", rejected_by_name: "Tom Reid", rejected_reason: "Already loaded from the prison register." }),
  row({ item_id: "s-merged", label: "Visit log 21 March", type: "Document", state: "merged", verified_by: "acct-alex", verified_by_name: "Alex Morgan",
        verified_comment: "Matches visit bookings.", merged_by: "acct-tom", merged_by_name: "Tom Reid", merged_at: "2026-12-03T10:00:00Z" }),
  row({ item_id: "s-hidden", label: "Source Hidden", marking: 1 }),
];  // prettier-ignore

const CASES: SubmittedCase[] = [{ id: CASE, name: "Fenwick Moor throw-overs", owning_unit: UNIT, rows: ROWS }];

const conduits: SubmittedConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: SubmittedConduit;
  cookie: string;
  csrf: string;
}

async function world(over: { rights?: string[]; level?: "viewer" | "editor" | "author"; ended?: boolean } & Partial<Omit<SubmittedConduitOptions, "readers" | "cases">> = {}): Promise<World> {
  const token = bearer();
  const { rights, level, ended, ...answers } = over;
  const reader: SubmittedReader = {
    // An ended session: the bearer the session holds is one the Conduit no longer knows, so each route answers its 401.
    token: ended ? `${token}-ended` : token, account: ME, unit: UNIT, rights: rights ?? ["investigate", "submit_data", "verify_submitted"],
    levels: { [CASE]: level ?? "editor" }, clearance: 0,
  };  // prettier-ignore
  const conduit = await submittedConduit({ readers: [reader], cases: structuredClone(CASES), ...answers });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: World, fields: [string, string][]) =>
  request(w.app).post(PATH).set("Cookie", w.cookie).type("form").send(new URLSearchParams([["_csrf", w.csrf], ...fields]).toString());
const reads = (calls: Call[]): string[] => calls.filter((c) => c.method === "GET").map((c) => c.url);
const writes = (calls: Call[]): Call[] => calls.filter((c) => c.method !== "GET");
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const mainOf = (html: string): string => /<main[^>]*>([\s\S]*?)<\/main>/.exec(withoutCaseBar(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const listOf = (query = ""): string => `${PATH}?case=${CASE}${query}`;
const PAGE_READS = [`/v1/investigations/${CASE}`, "/v1/investigations", `/v1/investigations/${CASE}/submissions`, "/v1/me", "/v1/me/rights"];
const verifyLink = (item: string): string => `${PATH}?case=${CASE}&amp;verify=${item}`;

describe("the Submitted data tab (FC11 step 3b; R94; scenario SD)", () => {
  it("SD1: reads the case first, then its list, the submitted list, who and the rights, once each; says each row and the hint; no identifier; a row the reader may not read is not listed", async () => {
    const w = await world();
    const page = await getAs(w, listOf());
    expect(page.status).toBe(200);
    expect(reads(w.conduit.calls)).toEqual([...PAGE_READS, ...FRAME_PATHS]);
    const text = mainText(page.text);
    expect(text).toContain(SUBMITTED_WORDS.hint);
    for (const said of ["SIM card 1930", "Item · SIM card", "Alex Morgan", "Added", "USED_IN", "New type", "Verified", "Link · Used in", "Merged"]) {
      expect(text, said).toContain(said);
    }
    expect(text).not.toContain("Source Hidden");
    for (const id of ["acct-alex", "acct-tom", ME, "s-alex", "token-s-alex", "ds-quay"]) expect(mainOf(page.text), id).not.toContain(`>${id}<`);
    expect(text).not.toMatch(/acct-|token-/);
  });

  it("SD2: the rows by state, each a link with its count; any other state is the page that is not there", async () => {
    const w = await world();
    const all = await getAs(w, listOf());
    for (const [state, n] of [["added", 3], ["verified", 1], ["merged", 1]] as const) {
      expect(mainOf(all.text)).toContain(`href="${PATH}?case=${CASE}&amp;state=${state}"`);
      expect(mainText(all.text)).toContain(SUBMITTED_WORDS.filter(state, n));
    }
    const verified = mainText((await getAs(w, listOf("&state=verified"))).text);
    expect(verified).toContain("USED_IN");
    expect(verified).not.toContain("SIM card 1930");
    for (const bad of ["&state=lost", "&state=added&state=merged", "&other=1"]) expect((await getAs(w, listOf(bad))).status, bad).toBe(404);
  });

  it("SD3: Verify to a holder of verify_submitted at Editor or above on another's Added item; their own says another verifies it; no right said once; a Viewer is offered nothing", async () => {
    const w = await world();
    const html = mainOf((await getAs(w, listOf())).text);
    expect(html).toContain(verifyLink("s-alex"));
    for (const item of ["s-mine", "s-link", "s-type", "s-merged"]) expect(html, item).not.toContain(verifyLink(item));
    expect(unescape(textOf(html))).toContain(SUBMITTED_WORDS.anotherVerifies);
    const unrighted = await world({ rights: ["investigate", "submit_data"] });
    const without = mainOf((await getAs(unrighted, listOf())).text);
    expect(without).not.toContain("verify=");
    expect(unescape(textOf(without)).split(SUBMITTED_WORDS.needsVerifyRight).length - 1).toBe(1);
    const viewer = await world({ level: "viewer" });
    expect(mainOf((await getAs(viewer, listOf())).text)).not.toContain("verify=");
  });

  it("SD4: the asking page: what is verified, the comment's box with its hint, the token kept, Verify and Cancel; an item not listed is the page that is not there", async () => {
    const w = await world();
    const ask = await getAs(w, listOf("&verify=s-alex"));
    expect(ask.status).toBe(200);
    const html = mainOf(ask.text);
    expect(mainText(ask.text)).toContain(SUBMITTED_WORDS.askHeading("SIM card 1930"));
    expect(mainText(ask.text)).toContain(SUBMITTED_WORDS.commentHint("Alex Morgan"));
    expect(html).toMatch(/<textarea[^>]*name="comment"/);
    expect(html).toContain('name="content" value="token-s-alex"');
    expect(html).toContain('name="item" value="s-alex"');
    expect(html).toContain(`href="${PATH}?case=${CASE}"`);
    await checkPage({ html: ask.text, url: listOf("&verify=s-alex") });
    for (const item of ["s-hidden", "no-such-item"]) expect((await getAs(w, listOf(`&verify=${item}`))).status, item).toBe(404);
  });

  it("SD5: the post: one verify with the comment and the token as read, then the list, which says it is verified", async () => {
    const w = await world();
    const done = await postAs(w, [["case", CASE], ["item", "s-alex"], ["comment", "Matches the search log."], ["content", "token-s-alex"]]);
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(`${PATH}?case=${CASE}&verified=s-alex`);
    const [sent] = writes(w.conduit.calls);
    expect(writes(w.conduit.calls)).toHaveLength(1);
    expect([sent?.method, sent?.url, JSON.parse(sent?.body ?? "{}")]).toEqual([
      "POST", `/v1/investigations/${CASE}/submissions/s-alex/verify`, { comment: "Matches the search log.", content: "token-s-alex" },
    ]);  // prettier-ignore
    const after = await getAs(w, done.headers["location"] as string);
    expect(mainText(after.text)).toContain(SUBMITTED_WORDS.verified("SIM card 1930"));
  });

  it("SD6: each refusal in the page's words, nothing done", async () => {
    const w = await world();
    const post = (item: string, comment: string, content = `token-${item}`) => postAs(w, [["case", CASE], ["item", item], ["comment", comment], ["content", content]]);
    const blank = await post("s-alex", "   ");
    expect(blank.status).toBe(422);
    expect(mainText(blank.text)).toContain(SUBMITTED_WORDS.commentRequired);
    expect(mainOf(blank.text)).toMatch(/<textarea[^>]*name="comment"/);
    const long = await post("s-alex", "x".repeat(2001));
    expect(long.status).toBe(422);
    expect(mainText(long.text)).toContain(SUBMITTED_WORDS.commentTooLong);
    const changed = await post("s-alex", "Checked", "token-old");
    expect([changed.status, mainText(changed.text).includes(SUBMITTED_WORDS.changed)]).toEqual([409, true]);
    const mine = await post("s-mine", "Checked");
    expect([mine.status, mainText(mine.text).includes(SUBMITTED_WORDS.ownItem)]).toEqual([409, true]);
    const gone = await post("s-merged", "Checked");
    expect([gone.status, mainText(gone.text).includes(SUBMITTED_WORDS.notWaiting)]).toEqual([409, true]);
    for (const item of ["s-hidden", "no-such-item"]) expect((await post(item, "Checked")).status, item).toBe(404);
    const unrighted = await world({ rights: ["investigate"] });
    const refused = await postAs(unrighted, [["case", CASE], ["item", "s-alex"], ["comment", "Checked"], ["content", "token-s-alex"]]);
    expect([refused.status, mainText(refused.text).includes(SUBMITTED_WORDS.needsVerifyRight)]).toEqual([403, true]);
    // A Viewer who posts Verify by hand: the route's Editor gate (a 403 with words, no code) is said as the level, in the page's words,
    // as the pack pages say it (the FC11 clearance's S1), never the page that is not there.
    const viewer = await world({ level: "viewer" });
    const below = await postAs(viewer, [["case", CASE], ["item", "s-alex"], ["comment", "Checked"], ["content", "token-s-alex"]]);
    expect([below.status, mainText(below.text).includes(SUBMITTED_WORDS.needsEditor)]).toEqual([403, true]);
    // Without the right to investigate, the verify route's own 403 `right_required` names that right: the 404 page, as the list's.
    const noInvestigateToVerify = await world({ rights: ["submit_data", "verify_submitted"] });
    const unseen = await postAs(noInvestigateToVerify, [["case", CASE], ["item", "s-alex"], ["comment", "Checked"], ["content", "token-s-alex"]]);
    expect(unseen.status).toBe(404);
    expect(mainText(unseen.text)).not.toContain(SUBMITTED_WORDS.needsVerifyRight);
    expect(w.conduit.options.cases[0]?.rows.find((r) => r.item_id === "s-alex")?.state).toBe("added");
    // An ended session (the Conduit's 401), on the list and on the post: the Studio's words to sign in again, as the other pages say it.
    const ended = await world({ ended: true });
    const endedList = await getAs(ended, listOf());
    expect([endedList.status, mainText(endedList.text).includes(SESSION_ENDED_WORDS)]).toEqual([401, true]);
    const endedPost = await postAs(ended, [["case", CASE], ["item", "s-alex"], ["comment", "Checked"], ["content", "token-s-alex"]]);
    expect([endedPost.status, mainText(endedPost.text).includes(SESSION_ENDED_WORDS)]).toEqual([401, true]);
    // A reader without the right to investigate: the list route's 403 `right_required` (as `_READS_BOARDS` answers, before the case is looked
    // for) is the 404 page, and no row is said.
    const noInvestigate = await world({ rights: ["submit_data", "verify_submitted"] });
    const hiddenList = await getAs(noInvestigate, listOf());
    expect(hiddenList.status).toBe(404);
    expect(mainText(hiddenList.text)).not.toContain("SIM card");
    expect(reads(noInvestigate.conduit.calls)).toContain(`/v1/investigations/${CASE}/submissions`);
    for (const fields of [[["case", CASE], ["item", "s-alex"]], [["case", CASE], ["item", "s-alex"], ["comment", "x"], ["content", "t"], ["extra", "1"]]] as [string, string][][]) {
      expect((await postAs(w, fields)).status).toBe(404);
    }
  });

  it("SD7: a list that fails, is not answered or is not the route's: could not be read, never an empty list (rule 2)", async () => {
    for (const over of [{ list_answer: { status: 500, body: "boom" } }, { no_answer: "list" as const }, { list_answer: { status: 200, body: [{ item_id: 1 }] } }]) {
      const w = await world(over);
      const page = await getAs(w, listOf());
      expect(page.status, JSON.stringify(over)).toBe(502);
      expect(mainText(page.text)).toContain(SUBMITTED_WORDS.unreadable);
      expect(mainText(page.text)).not.toContain(SUBMITTED_WORDS.none);
    }
  });

  it("SD8: a verification's comment, a rejection's reason and a merge are said on their rows", async () => {
    const w = await world();
    const text = mainText((await getAs(w, listOf())).text);
    expect(text).toContain(SUBMITTED_WORDS.verifiedBy("Alex Morgan", "Seized SIMs need their own link to handsets."));
    expect(text).toContain(SUBMITTED_WORDS.rejectedBy("Tom Reid", "Already loaded from the prison register."));
    expect(text).toContain(SUBMITTED_WORDS.mergedBy("Tom Reid"));
  });

  it("SD9: the list, a filtered list and the asking page are whole in structure and accessible", async () => {
    const w = await world();
    for (const path of [listOf(), listOf("&state=added"), listOf("&verified=s-alex")]) {
      const page = await getAs(w, path);
      await checkPage({ html: page.text, url: path });
    }
  });
});
