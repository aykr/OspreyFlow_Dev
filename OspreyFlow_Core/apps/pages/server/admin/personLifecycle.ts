/**
 * Disabling a person with *Transfer to…*, enabling, removing, and naming an Author, on Admin › People (slice AD3e2; ADR-145 decision 6 and
 * Amendments 5 and 9; ADR-112 Amendment 3; scenario AP, rows AP38 to AP50). The People section (`people.ts`) hands these over:
 *
 *   GET   …&person=<id>&disable=plan      the plan: one *Transfer to…* per item (`GET /v1/admin/people/{id}/disable-plan`)
 *   GET   …&person=<id>&remove=confirm    the removal's words, *Remove the account* and *Keep it* (Keycloak, not a service account)
 *   POST  action=disable | enable | remove (person=<id>), action=author (case, account)
 *
 * Every read and write is as the person, behind the right to manage people; the Conduit decides (rules 3 and 4). Each page reads the list
 * first, so a person the list does not hold, or a reader the Conduit refuses, is the page of a path nothing serves and nothing is
 * written. A write is one call built here (the form is never passed on), then a `303` and a banner said once; a refusal is said in words
 * and nothing more is written. An identity provider's own failure text is never shown.
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { schemeOf } from "../views/adminInviteWords.js";
import {
  ADMIN_LIFECYCLE_WORDS,
  candidatesOf,
  lifecycleRefusalOf,
  planOf,
  planView,
  removalSentence,
  transfersOf,
} from "../views/adminLifecycleWords.js";
import type { Candidate } from "../views/adminLifecycleWords.js";
import { personIdOf, personOf } from "../views/adminPersonWords.js";
import type { Person } from "../views/adminPersonWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { SectionOutcome } from "./section.js";

const PEOPLE_HREF = "/admin?section=people";
const personHref = (id: string): string => `${PEOPLE_HREF}&person=${encodeURIComponent(id)}`;

function lifecyclePage(status: number, person: Person | undefined, view: Record<string, unknown>): SectionOutcome {
  const context = {
    title: person ? (view["kind"] === "remove" ? ADMIN_LIFECYCLE_WORDS.removeTitle(person.name) : ADMIN_LIFECYCLE_WORDS.disableTitle(person.name)) : "Admin: People",
    page: "admin-people",
    words: ADMIN_LIFECYCLE_WORDS,
    view,
    action: PEOPLE_HREF,
    personHref: person ? personHref(person.id) : PEOPLE_HREF,
    peopleHref: PEOPLE_HREF,
  };
  return { kind: "page", status, template: "admin/person-lifecycle", context, frame: false };
}
const ended = (body?: unknown): SectionOutcome => lifecyclePage(401, undefined, { kind: "ended", words: refusalWords(401, body, "") });
const notDone = (status = 502, person?: Person): SectionOutcome => lifecyclePage(status, person, { kind: "message", words: ADMIN_LIFECYCLE_WORDS.notDone });

/** The list, read as the person: the outcome that stops the page, or the row for `id` with the people who may be offered anything. */
async function listFor(conduit: Conduit, id: string): Promise<SectionOutcome | { person: Person; candidates: Candidate[] }> {
  const list = await ask(conduit, v1("admin", "people"));
  if (list === undefined) return notDone();
  if (list.status === 401) return ended(list.json);
  if (refused(list)) return { kind: "not-found" };
  if (list.status !== 200) return notDone();
  const person = personOf(list.json, id);
  const candidates = candidatesOf(list.json);
  if (person === undefined || candidates === undefined) return notDone();
  if (person === null) return { kind: "not-found" };
  return { person, candidates };
}
const stops = (r: unknown): r is SectionOutcome => typeof r === "object" && r !== null && "kind" in r;

async function write(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** The plan's page, from fresh reads: the plan and the scheme (for who clears each item), after the list. */
async function planPage(conduit: Conduit, person: Person, candidates: Candidate[], status: number, chosen: Record<string, string>, errors: Record<string, string>, said?: string): Promise<SectionOutcome> {
  const plan = await ask(conduit, v1("admin", "people", person.id, "disable-plan"));
  if (plan?.status === 401) return ended(plan.json);
  if (plan !== undefined && plan.status === 409) {
    const words = lifecycleRefusalOf(409, plan.json);
    return words === undefined ? notDone(502, person) : lifecyclePage(409, person, { kind: "message", words });
  }
  if (plan !== undefined && refused(plan)) return { kind: "not-found" };
  const scheme = await ask(conduit, v1("handling-scheme"));
  if (scheme?.status === 401) return ended(scheme.json);
  const read = plan?.status === 200 ? planOf(plan.json) : undefined;
  const levels = scheme?.status === 200 ? schemeOf(scheme.json)?.levels : undefined;
  if (read === undefined || levels === undefined) return notDone(502, person);
  const view = planView(person, read, candidates, levels, chosen, errors);
  return lifecyclePage(status, person, { kind: "plan", person: { id: person.id, name: person.name }, plan: view, errors: Object.values(errors), said: said ?? null });
}

export async function disablePlanGet(conduit: Conduit, id: string): Promise<SectionOutcome> {
  const found = await listFor(conduit, id);
  if (stops(found)) return found;
  return planPage(conduit, found.person, found.candidates, 200, {}, {});
}

/** Removal is offered on Keycloak alone and never for a service account: elsewhere its address is the page of a path nothing serves. */
async function removable(conduit: Conduit, person: Person): Promise<SectionOutcome | true> {
  if (person.system_account) return { kind: "not-found" };
  const kind = await ask(conduit, v1("admin", "sign-in"));
  if (kind?.status === 401) return ended(kind.json);
  if (kind !== undefined && refused(kind)) return { kind: "not-found" };
  if (kind?.status !== 200) return notDone(502, person);
  return (kind.json as { kind?: unknown } | null)?.kind === "keycloak" ? true : { kind: "not-found" };
}

export async function removeGet(conduit: Conduit, id: string): Promise<SectionOutcome> {
  const found = await listFor(conduit, id);
  if (stops(found)) return found;
  const ok = await removable(conduit, found.person);
  if (ok !== true) return ok;
  return lifecyclePage(200, found.person, { kind: "remove", person: { id: found.person.id, name: found.person.name }, sentence: removalSentence(found.person) });
}

declare module "express-session" {
  interface SessionData {
    /** What a disable, an enable, a removal or a named Author did: said once by the next view of the page it went back to. */
    lifecycleSaid?: { at: string; words: string };
  }
}

/** The banner the page at `at` says once. */
export function lifecycleSaid(req: Request, at: string): string | undefined {
  const said = req.session.lifecycleSaid;
  if (said === undefined || said.at !== at) return undefined;
  delete req.session.lifecycleSaid;
  return said.words;
}
function done(req: Request, at: string, words: string): SectionOutcome {
  req.session.lifecycleSaid = { at, words };
  return { kind: "see-other", location: at };
}

export async function lifecyclePost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const action = body["action"];
  if (action === "author") return authorPost(req, conduit, body);
  const id = personIdOf(body["person"]);
  if (id === undefined) return { kind: "not-found" };
  const found = await listFor(conduit, id);
  if (stops(found)) return found;
  const { person, candidates } = found;
  if (action === "enable") {
    const reply = await write(conduit, { method: "POST", path: v1("admin", "people", id, "enable") });
    return answered(req, reply, person, personHref(id), ADMIN_LIFECYCLE_WORDS.enabled(person.name));
  }
  if (action === "remove") {
    const ok = await removable(conduit, person);
    if (ok !== true) return ok;
    const reply = await write(conduit, { method: "DELETE", path: v1("admin", "people", id) });
    return answered(req, reply, person, PEOPLE_HREF, ADMIN_LIFECYCLE_WORDS.removed(person.name));
  }
  // The disable: the plan read again, a recipient for every item asked on the page before anything is sent.
  const plan = await ask(conduit, v1("admin", "people", id, "disable-plan"));
  if (plan?.status === 401) return ended(plan.json);
  if (plan !== undefined && refused(plan) && plan.status !== 409) return { kind: "not-found" };
  const read = plan?.status === 200 ? planOf(plan.json) : undefined;
  if (read === undefined) return notDone(502, person);
  const { transfers, missing, chosen } = transfersOf(body, read.items);
  if (Object.keys(missing).length > 0) return planPage(conduit, person, candidates, 422, chosen, missing);
  const reply = await write(conduit, { method: "POST", path: v1("admin", "people", id, "disable"), json: { transfers } });
  if (reply === undefined) return notDone(502, person);
  if (reply.status === 401) return ended(reply.json);
  if (reply.status === 200) return done(req, personHref(id), ADMIN_LIFECYCLE_WORDS.disabled(person.name));
  const words = lifecycleRefusalOf(reply.status, reply.json, [person, ...candidates]);
  if (words === undefined) return reply.status === 403 || reply.status === 404 ? { kind: "not-found" } : notDone(502, person);
  // The refusal said, and the plan drawn again from a fresh read: what stands is the Conduit's to say.
  return planPage(conduit, person, candidates, reply.status, chosen, { "": words });
}

async function answered(req: Request, reply: Reply | undefined, person: Person, at: string, words: string): Promise<SectionOutcome> {
  if (reply === undefined) return notDone(502, person);
  if (reply.status === 401) return ended(reply.json);
  if (reply.status === 200) return done(req, at, words);
  const refusal = lifecycleRefusalOf(reply.status, reply.json);
  if (refusal !== undefined) return lifecyclePage(reply.status, person, { kind: "message", words: refusal });
  return reply.status === 403 || reply.status === 404 ? { kind: "not-found" } : notDone(502, person);
}

async function authorPost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const caseId = personIdOf(body["case"]);
  if (caseId === undefined) return { kind: "not-found" };
  const list = await ask(conduit, v1("admin", "people"));
  if (list?.status === 401) return ended(list.json);
  if (list !== undefined && refused(list)) return { kind: "not-found" };
  const rows = await ask(conduit, v1("admin", "people", "rows"));
  if (rows?.status === 401) return ended(rows.json);
  if (rows !== undefined && refused(rows)) return { kind: "not-found" };
  const candidates = list?.status === 200 ? candidatesOf(list.json) : undefined;
  const cases = rows?.status === 200 ? ((rows.json as { without_author?: { investigation_id?: unknown; name?: unknown }[] } | null)?.without_author ?? []) : undefined;
  if (candidates === undefined || cases === undefined) return notDone();
  const theCase = cases.find((c) => c.investigation_id === caseId);
  if (theCase === undefined || typeof theCase.name !== "string") return { kind: "not-found" };
  const account = personIdOf(body["account"]);
  if (account === undefined) return lifecyclePage(422, undefined, { kind: "message", words: ADMIN_LIFECYCLE_WORDS.chooseAuthor(theCase.name) });
  const who = candidates.find((c) => c.id === account);
  if (who === undefined) return { kind: "not-found" };
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "cases", caseId, "authors", account) });
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended(reply.json);
  if (reply.status === 204) return done(req, PEOPLE_HREF, ADMIN_LIFECYCLE_WORDS.authorNamed(who.name, theCase.name));
  const detail = (reply.json as { detail?: { error?: unknown; message?: unknown } } | null)?.detail;
  if (reply.status === 409 && detail?.error === "has_an_author") return lifecyclePage(409, undefined, { kind: "message", words: ADMIN_LIFECYCLE_WORDS.hasAnAuthor(theCase.name) });
  if (reply.status === 409 && typeof detail?.message === "string") return lifecyclePage(409, undefined, { kind: "message", words: detail.message });
  return reply.status === 403 || reply.status === 404 ? { kind: "not-found" } : notDone();
}
