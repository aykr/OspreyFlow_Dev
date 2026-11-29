/**
 * *Ask to search* on the query builder page, the server half (slice GA1f, the part GG4i1's brief called GG4i1b, retired; ADR-129 decision
 * 2; ADR-135 Amendment 13 (a); ADR-152 decisions 1 and 5; scenario PQ's rows PQ24 to PQ37). The builder (`patterns.ts`) reads its frame,
 * checks what was typed and hands the question here; this sends it and says what came back. It merges after WS4b, through GG4i1.
 *
 *   POST /v1/investigations/{case}/patterns/ask    one call, of exactly `{"question": …}` (never the form, its anti-forgery token or
 *                                                  anything of the browser's; no selection, question 2 (a); no engine: the role's
 *                                                  default, as GA1b's question 4 (a))
 *
 * **It waits as the Ask page waits** (slice GA1b): the call has its own signal, the shared package's 16 minutes (`ASK_DEADLINE_MS`),
 * taken from the page's `askDeadline` seam (`app.locals["askDeadline"]`, a test's clock, or the runtime's timer), so `conduit.ts` sends it
 * with `node:http` and nothing of the page service's own cuts it sooner. The route's model call is the Ask page's (`ModelPort.extract`
 * through the routing: 900 seconds for the deployment's own model, 120 for a hosted engine), inside the 16 minutes and inside every front
 * proxy's bound (GA1b's report).
 *
 * **Nothing runs** (rule 5): this sends no count and no run. The proposal is read strictly (`proposalOf`) and handed back to be drawn into
 * the builder's own forms; the person counts and runs it with the builder's own buttons.
 *
 * What it answers, for the builder to draw: the proposal; the route's 403 (`right_required`, `ask_model`) as the words for the right; its
 * 404 (another unit's case, none held, none at all) as the page of a path nothing serves; its typed `could_not_express` (a 422) in the
 * page's words for the reason; a refusal of the model's side with the Conduit's own words (an engine refused, down or at its bound, a
 * limit reached) at the Conduit's status; any other 4xx as not sendable as it is (a 422); the call's own deadline (a 504); no answer, a
 * fault with no words, or a proposal the page cannot draw (a 502). A 401 is the session's end.
 */
import type { Request } from "express";

import { ConduitDeadline, ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import { ASK_DEADLINE_MS, conduitWords } from "./views/askWords.js";
import { ASK_WORDS, couldNotSaid, proposalOf } from "./views/patternsWords.js";
import type { Proposed } from "./views/patternsWords.js";

/** The ask's signal for a bound in milliseconds: the runtime's own timer, or a test's clock (GA1b's seam, the same key). */
type Deadline = (ms: number) => AbortSignal;
const realDeadline: Deadline = (ms) => AbortSignal.timeout(ms);

export type Asked =
  | { kind: "proposed"; proposed: Proposed }
  | { kind: "refused"; status: number; text: string; field: boolean }
  | { kind: "ended" }
  | { kind: "not-found" };

const refused = (status: number, text: string, field = false): Asked => ({ kind: "refused", status, text, field });

/** One `POST .../patterns/ask` of the question alone, waited for under its own deadline, and what came back. */
export async function askToSearch(req: Request, conduit: Conduit, caseId: string, question: string): Promise<Asked> {
  const deadline = (req.app.locals["askDeadline"] as Deadline | undefined) ?? realDeadline;
  let reply: Reply;
  try {
    reply = await conduit({ method: "POST", path: v1("investigations", caseId, "patterns", "ask"), json: { question }, deadline: deadline(ASK_DEADLINE_MS) });
  } catch (error) {
    if (error instanceof ConduitDeadline) return refused(504, ASK_WORDS.deadline);
    if (error instanceof ConduitUnreachable) return refused(502, ASK_WORDS.noProposal);
    throw error;
  }
  if (reply.status === 200) {
    const proposed = proposalOf(reply.json);
    return proposed === undefined ? refused(502, ASK_WORDS.undrawable) : { kind: "proposed", proposed };
  }
  if (reply.status === 401) return { kind: "ended" };
  // The case's gate: the one page of a path nothing serves, never the route's words.
  if (reply.status === 404) return { kind: "not-found" };
  // The route's one right; its level is Viewer, so a 403 is the right's.
  if (reply.status === 403) return refused(403, ASK_WORDS.needRight);
  const couldNot = reply.status === 422 ? couldNotSaid(reply.json) : undefined;
  if (couldNot !== undefined) return refused(422, couldNot, true);
  const words = conduitWords(reply.json);
  if (words !== undefined) return refused(reply.status, words, true);
  if (reply.status >= 400 && reply.status < 500) return refused(422, ASK_WORDS.notAsIs, true);
  return refused(502, ASK_WORDS.noProposal);
}
