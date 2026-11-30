/**
 * Closing an alert on its GOV.UK page: a closing reason and why, the second person's Approve or Send back, and the proposer's Withdraw
 * (slice RM1d2; ADR-133 decision 7; ADR-146 decisions 6 and 7; rule 5; scenario AL's rows AL26 to AL33).
 * `tests/glass_trees/test_govuk_alert_scenario.py` holds the rows and these titles in step.
 *
 * The Conduit is the golden Conduit, and every answer is the real routes' own (`page_goldens/alert_work_route.py`, the `close` worlds): the
 * closer's and the approver's flows were run through the real disposition, approve-close and send-back routes over one store, so the page
 * read after a write is what the write left. A case that takes a flow's steps takes them in the flow's order.
 */
import { randomBytes } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";
import { CLOSING_REASONS } from "@ospreyflow/glass-shared";

import { PAGES } from "../../server/pageList.js";
import { WORK_WORDS } from "../../server/views/alertWorkWords.js";
import { build } from "../support/build.js";
import { goldenConduit, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit, Seen } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import type { Signed } from "../support/http.js";
import { providerFor, textOf } from "../support/studioWorld.js";

const ROUTES = ["alert-address-route", "alert-explain-route", "me-route", "alert-work-route"];

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.();
});

interface Person {
  signed: Signed;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
  post(form: Record<string, string>, csrf?: boolean): ReturnType<ReturnType<typeof request>["post"]>;
}

async function world(): Promise<{ conduit: GoldenConduit; as(reader: string): Promise<Person> }> {
  const conduit = await goldenConduit(ROUTES, Object.fromEntries(goldenReaders(ROUTES).map((r) => [r, `tok-${r}-${randomBytes(12).toString("hex")}`])));
  stops.push(() => conduit.stop());
  return {
    conduit,
    async as(reader) {
      const token = conduit.tokens[reader] as string;
      const built = build({
        pages: PAGES,
        tree: "govuk",
        identityProvider: providerFor(token, `sub-${token}`),
        forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 8 * 1024 * 1024, upstreamTimeoutSeconds: 5 },
        log: () => undefined,
      });
      const signed = await signIn(built.app);
      // The sign-in's own Home render (FRM1: HM1 and the frame) is not the page's: neither its calls nor its misses are a case's.
      conduit.calls.splice(0);
      conduit.misses.splice(0);
      const api = request(built.app);
      return {
        signed,
        get: (path) => api.get(path).set("Cookie", signed.cookie),
        post: (form, csrf = true) => api.post("/alerts").set("Cookie", signed.cookie).type("form").send(csrf ? { _csrf: signed.csrf, ...form } : form),
      };
    },
  };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const said = (html: string): string => textOf(mainOf(html)).replace(/\s+/g, " ");
const pageUrl = (id: string): string => `/alerts?alert=${encodeURIComponent(id)}`;
const actionsOf = (html: string): string[] => [...strip(html).matchAll(/<input type="hidden" name="action" value="([a-z-]+)">/g)].map((m) => m[1] as string);
const writes = (calls: Seen[]): string[] => calls.filter((c) => c.method !== "GET").map((c) => `${c.path.split("/").slice(-1)[0] ?? ""} ${JSON.stringify(c.json ?? null)}`);
const TRUE_MATCH = { disposition: "true_positive", reason: "Matched the bank's own record" };

describe("closing an alert on its page (the govuk tree)", () => {
  it("AL26: a medium alert: the reasons in the route's order with none chosen, the true match's words before the press, one POST, then the next alert", async () => {
    const w = await world();
    const p = await w.as("closer");
    const page = (await p.get(pageUrl("alert-words-2"))).text;
    const radios = [...strip(page).matchAll(/<input class="govuk-radios__input" id="reason-([a-z_]+)" name="disposition" type="radio" value="\1"([^>]*)>/g)];
    expect(radios.map((r) => r[1])).toEqual(Object.keys(CLOSING_REASONS));
    expect(radios.some((r) => / checked/.test(r[2] as string))).toBe(false);
    // Rule 5: what a true match does is said beside it, and tied to it, before the press.
    expect(page).toMatch(/id="reason-true_positive"[^>]*aria-describedby="reason-true_positive-hint"/);
    expect(said(page)).toContain(WORK_WORDS.trueMatchHint);
    expect(said(page)).toContain("Close the alert");
    const res = await p.post({ alert: "alert-words-2", action: "close", ...TRUE_MATCH });
    expect(writes(w.conduit.calls)).toEqual([`disposition ${JSON.stringify(TRUE_MATCH)}`]);
    // ADR-146 decision 6: the next open alert of the person's queue, as the route sent the queue after the close.
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe("/alerts?alert=alert-words-12&done=closedTrue&as=true_positive");
    expect(said((await p.get(res.headers["location"] as string)).text)).toContain("Closed as True match; what it found is now confirmed.");
  });

  it("AL27: a high alert the case shares is proposed; its proposer may not approve it, and withdraws it", async () => {
    const w = await world();
    const p = await w.as("closer");
    await p.get(pageUrl("alert-words-2"));
    await p.post({ alert: "alert-words-2", action: "close", ...TRUE_MATCH });
    const high = (await p.get(pageUrl("alert-words-12"))).text;
    expect(said(high)).toContain("Propose the close");
    const proposed = await p.post({ alert: "alert-words-12", action: "close", disposition: "false_positive", reason: "A different person of the same name" });
    expect(proposed.headers["location"]).toBe("/alerts?alert=alert-words-13&done=proposed&as=false_positive");
    expect(said((await p.get(proposed.headers["location"] as string)).text)).toContain("Close proposed as False positive; it waits for a second person to approve it.");
    const mine = (await p.get(pageUrl("alert-words-12"))).text;
    expect(said(mine)).toContain(WORK_WORDS.proposerSays);
    expect(said(mine)).toContain("proposed by you: waiting for a second person to approve it");
    expect(actionsOf(mine)).toEqual(["withdraw"]);
    // Approving one's own by hand: the route's 403 `own_change`, in the page's words.
    const own = await p.post({ alert: "alert-words-12", action: "approve" });
    expect(said((await p.get(own.headers["location"] as string)).text)).toContain(WORK_WORDS.problems.ownChange);
    const withdrawn = await p.post({ alert: "alert-words-12", action: "withdraw", reason: "I asked the wrong question" });
    const back = (await p.get(withdrawn.headers["location"] as string)).text;
    expect(said(back)).toContain(WORK_WORDS.done.withdrawn);
    expect(said(back)).toContain("Claimed by you");
    expect(writes(w.conduit.calls).slice(-2)).toEqual(["approve-close null", `send-back ${JSON.stringify({ reason: "I asked the wrong question" })}`]);
  });

  it("AL28: a high alert its owner alone may read is closed at once: there is no second reader", async () => {
    const w = await world();
    const p = await w.as("closer");
    const page = (await p.get(pageUrl("alert-words-13"))).text;
    expect(said(page)).toContain("Only its owner");
    expect(said(page)).toContain("Close the alert");
    expect(said(page)).not.toContain("Propose the close");
    const res = await p.post({ alert: "alert-words-13", action: "close", disposition: "false_positive", reason: "Not the number we hold" });
    expect(res.headers["location"]).toMatch(/^\/alerts\?alert=[A-Za-z0-9._-]+&done=closed&as=false_positive$/);
    expect(said((await p.get(res.headers["location"] as string)).text)).toContain("Closed as False positive; what it found stays a suggestion.");
  });

  it("AL29: no closing reason, or no words of why, is the error summary, and nothing is sent", async () => {
    const w = await world();
    const p = await w.as("closer");
    for (const form of [{ reason: "Why" } as Record<string, string>, { disposition: "true_positive" }, { disposition: "true_positive", reason: "   " }, { disposition: "a_reason_nobody_has", reason: "Why" }, { disposition: "duplicate", reason: "x".repeat(2001) }]) {
      const res = await p.post({ alert: "alert-words-2", action: "close", ...form });
      expect(res.headers["location"], JSON.stringify(form)).toBe("/alerts?alert=alert-words-2&problem=closeNeeds");
    }
    expect((await p.post({ alert: "alert-words-14", action: "send-back", reason: "" })).headers["location"]).toBe("/alerts?alert=alert-words-14&problem=sendBackNeeds");
    expect(w.conduit.calls).toEqual([]);
  });

  it("AL30: a second member decides: Approve (no body, then the next alert) and Send back with why", async () => {
    const w = await world();
    const p = await w.as("approver");
    const page = (await p.get(pageUrl("alert-words-7"))).text;
    expect(said(page)).toContain(WORK_WORDS.secondPersonLegend);
    expect(actionsOf(page)).toEqual(["approve", "send-back"]);
    const approved = await p.post({ alert: "alert-words-7", action: "approve" });
    expect(approved.headers["location"]).toBe("/alerts?alert=alert-words-12&done=approved");
    expect(said((await p.get(approved.headers["location"] as string)).text)).toContain(WORK_WORDS.done.approved);
    await p.get(pageUrl("alert-words-14"));
    const sent = await p.post({ alert: "alert-words-14", action: "send-back", reason: "Look at the second account first" });
    expect(said((await p.get(sent.headers["location"] as string)).text)).toContain(WORK_WORDS.done.sentBack);
    expect(writes(w.conduit.calls)).toEqual(["approve-close null", `send-back ${JSON.stringify({ reason: "Look at the second account first" })}`]);
  });

  it("AL31: a dataset alert closed by someone who is not an Author of its home case: the route's 403, in the page's words", async () => {
    const w = await world();
    const p = await w.as("closer");
    const res = await p.post({ alert: "alert-words-4", action: "close", disposition: "no_further_action", reason: "Nothing more to do" });
    expect(said((await p.get(res.headers["location"] as string)).text)).toContain(WORK_WORDS.problems.notHomeAuthor);
  });

  it("AL32: access control: an alert the reader may not see has no form and is the 404 page; a close of it posted by hand writes nothing; no token, no write", async () => {
    const w = await world();
    const p = await w.as("official-analyst");
    const hidden = await p.get(pageUrl("alert-wing-restricted"));
    expect(hidden.status).toBe(404);
    expect(actionsOf(hidden.text)).toEqual([]);
    // Catch-up, 29 November 2026: each refused close is the page's one refusal byte for byte (but for the token and the nonce), the
    // page this person is shown for that alert's address, which AL7 holds to a missing alert's.
    const sameFor = (html: string): string => html.split(p.signed.csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
    for (const alert of ["alert-wing-restricted", "alert-that-is-not-there"]) {
      const res = await p.post({ alert, action: "close", ...TRUE_MATCH });
      expect(res.status, alert).toBe(404);
      expect(sameFor(res.text), alert).toBe(sameFor((await p.get(pageUrl(alert))).text));
    }
    const q = await w.as("closer");
    expect((await q.post({ alert: "alert-words-2", action: "close", ...TRUE_MATCH }, false)).status).toBe(403);
    expect(writes(w.conduit.calls)).toEqual([]);
  });

  it("AL33: after a close with no open alert left in the queue, the 303 is to the queue", async () => {
    // Catch-up, 29 November 2026: the queue read after the close is the route's own (the harbour case's one alert, closed), never a
    // `fault`, which stands only for a Conduit that is not the route (RM1b's question 1 (a)).
    const w = await world();
    const p = await w.as("harbour-closer");
    await p.get(pageUrl("alert-harbour-1"));
    const res = await p.post({ alert: "alert-harbour-1", action: "close", ...TRUE_MATCH });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe("/alert-queue?case=case-harbour");
    expect(writes(w.conduit.calls)).toEqual([`disposition ${JSON.stringify(TRUE_MATCH)}`]);
    expect(w.conduit.calls.filter((c) => c.method === "GET").map((c) => c.path).slice(-1)).toEqual(["/v1/investigations/case-harbour/alert-queue"]);
  });
});
