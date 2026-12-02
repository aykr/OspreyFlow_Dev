/**
 * A session the Conduit has ended is said as one, on the alert queue (0.7.5 foundation, slice A3; the line's backlog row 75, SI2: "a
 * 401 is drawn as the 502 page in the alert figures and the queue"). The figures page already says it (`alertMonitoring.ts`); the queue
 * drew a 401 on the case list as "could not be read" (502) and a 401 on the queue as not found (404).
 *
 * Which test fails if it is broken: A3a (the case list's 401) and A3b (the queue's 401), each red before the fix.
 */
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "./page.js";
import type { Recording } from "./page.js";

afterEach(closeAll);

const ENDED = { detail: "Your session has ended. Sign in again." };
const withAnswer = (request: string, status: number, body: unknown): Recording => {
  const home = recording("home");
  return { ...home, answers: [{ request, status, body }, ...home.answers.filter((a) => a.request !== request)] };
};

describe("the alert queue, when the Conduit says the session has ended", () => {
  it("A3a: a 401 on the case list is the session's words, never the 502 page", async () => {
    const page = await openPage("/alert-queue", { recording: withAnswer("GET /v1/investigations", 401, ENDED) });
    expect(page.status).toBe(401);
    expect(page.text).toContain("Your session has ended");
    expect(page.text).toMatch(/Sign in again/);
  });

  it("A3b: a 401 on the queue is the session's words, never the not-found page", async () => {
    const rec = withAnswer("GET /v1/investigations/c-harbour/alert-queue", 401, ENDED);
    rec.answers.push({ request: "GET /v1/investigations", status: 200, body: [{ id: "c-harbour", name: "Harbour watch", level: "editor", created_at: "2026-11-20T09:00:00Z", created_by: "acct-1" }] });
    const page = await openPage("/alert-queue?case=c-harbour", { recording: { ...rec, answers: rec.answers.filter((a, i, all) => all.findIndex((b) => b.request === a.request) === i) } });
    expect(page.status).toBe(401);
    expect(page.text).toContain("Your session has ended");
  });
});
