/**
 * Who can sign in, on Admin › People (slice AD3e3; ADR-112 Amendment 3 (b), ADR-114 Amendment 33, ADR-148 Amendments 8 and 17; the
 * owner's O-A1 (a) and O-A3 (a) of 28 November 2026; scenario AP, rows AP51 to AP64). The People section (`people.ts`) hands these over:
 *
 *   GET   …&person=<id>&reset=confirm      the reset's words, *Reset sign-in* and *Keep it as it is* (Keycloak only)
 *   POST  action=reset (person)            one `POST /v1/admin/people/{id}/reset-sign-in`, no body
 *   POST  action=join-ask (subject, person) the join's words, *Join the accounts* and *Cancel* (from fresh reads)
 *   POST  action=join (subject, person)    one `POST …/{person}/organisation-link` with exactly `{"subject"}`
 *   POST  action=guests (admitted)         one `PUT /v1/admin/sign-in/guests` with exactly `{"admitted": <bool>}` (Entra ID only)
 *   POST  action=add (object_id)           one `POST /v1/admin/people/by-object-id` with exactly `{"object_id"}` (Entra ID only)
 *
 * The list's own parts (`listParts`): the refused organisation arrivals as a table, each with a *Join* form; on Entra ID the guests'
 * setting and the add by object id. Every read and write is as the person, behind the right to manage people; **the Conduit decides
 * every rule** (O-A3 (a): offered as React offers them, the Conduit's own checks deciding). Each write reads the sign-in kind first, so a
 * write the deployment's kind does not offer is the page of a path nothing serves, and nothing is sent. A refusal for the right, or a
 * person or an arrival the list does not hold, is the page of a path nothing serves; a refusal in words is said in the Conduit's words
 * for an administrator, never its code.
 *
 * **A one-time code (O-A1 (a))** answers the reset's `POST` with its own 200 page, which shows the code once. It is never put in the
 * session, the address, a redirect, a hidden field or a log line, and every page is sent `Cache-Control: no-store` (`headers.ts`). An
 * arrival's `subject` is never drawn: it travels only as a hidden field of the join's own two forms (rule 7).
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { deliveryOf } from "../views/adminInviteWords.js";
import { personIdOf, personOf } from "../views/adminPersonWords.js";
import type { Person } from "../views/adminPersonWords.js";
import { ADMIN_SIGN_IN_WORDS, OBJECT_ID, arrivalsOf, guestsOf, joinWords, refusalWords409 } from "../views/adminSignInWords.js";
import type { Arrival } from "../views/adminSignInWords.js";
import { utcStampOf } from "@ospreyflow/glass-shared";

import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { SectionOutcome } from "./section.js";

const PEOPLE_HREF = "/admin?section=people";
const personHref = (id: string): string => `${PEOPLE_HREF}&person=${encodeURIComponent(id)}`;

function signInPage(status: number, view: Record<string, unknown>, back: string): SectionOutcome {
  const context = { title: (view["title"] as string | undefined) ?? "Admin: People", page: "admin-people", words: ADMIN_SIGN_IN_WORDS, view, action: PEOPLE_HREF, backHref: back };
  return { kind: "page", status, template: "admin/person-sign-in", context, frame: false };
}
const ended = (body: unknown): SectionOutcome => signInPage(401, { kind: "message", words: refusalWords(401, body, "") }, PEOPLE_HREF);
const notDone = (status = 502, back = PEOPLE_HREF): SectionOutcome => signInPage(status, { kind: "message", words: ADMIN_SIGN_IN_WORDS.notDone }, back);

async function write(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** The sign-in kind, read as the person: `keycloak` or `entra`, or the outcome that stops the page. */
async function kindOf(conduit: Conduit): Promise<"keycloak" | "entra" | SectionOutcome> {
  const kind = await ask(conduit, v1("admin", "sign-in"));
  if (kind === undefined) return notDone();
  if (kind.status === 401) return ended(kind.json);
  if (refused(kind)) return { kind: "not-found" };
  const said = kind.status === 200 ? (kind.json as { kind?: unknown } | null)?.kind : undefined;
  return said === "keycloak" || said === "entra" ? said : notDone();
}
const stops = (r: unknown): r is SectionOutcome => typeof r === "object" && r !== null && "kind" in r;

/** The list's row for `id`, read as the person, or the outcome that stops the page. */
async function personFor(conduit: Conduit, id: string): Promise<SectionOutcome | { person: Person; list: unknown }> {
  const list = await ask(conduit, v1("admin", "people"));
  if (list === undefined) return notDone();
  if (list.status === 401) return ended(list.json);
  if (refused(list)) return { kind: "not-found" };
  if (list.status !== 200) return notDone();
  const person = personOf(list.json, id);
  if (person === undefined) return notDone();
  if (person === null) return { kind: "not-found" };
  return { person, list: list.json };
}

// ------------------------------------------------------------------------------------------------ the list's own parts

export interface SignInParts {
  arrivals: { name: string; lastRefused: string; attempts: number; subject: string }[] | null;
  people: { id: string; label: string }[];
  guests: { admitted: boolean } | null;
  addByObjectId: boolean;
  /** Each read that failed, in words (the list is still drawn). */
  unread: string[];
}

/** What the People list adds (each an offer: a read that cannot be made offers nothing, and the list is still drawn). */
export async function listParts(conduit: Conduit, kind: "keycloak" | "entra" | undefined, people: unknown): Promise<SignInParts | SectionOutcome> {
  const arrivalsReply = await ask(conduit, v1("admin", "organisation-arrivals"));
  if (arrivalsReply?.status === 401) return ended(arrivalsReply.json);
  if (arrivalsReply !== undefined && refused(arrivalsReply)) return { kind: "not-found" };
  const arrivals = arrivalsReply?.status === 200 ? arrivalsOf(arrivalsReply.json) : undefined;
  // A read that fails is said, never left out silently (rule 2): React's "could not be read".
  const unread: string[] = arrivals === undefined ? [ADMIN_SIGN_IN_WORDS.arrivalsUnread] : [];
  let guests: { admitted: boolean } | null = null;
  if (kind === "entra") {
    const reply = await ask(conduit, v1("admin", "sign-in", "guests"));
    if (reply?.status === 401) return ended(reply.json);
    if (reply !== undefined && reply.status === 403) return { kind: "not-found" };
    guests = reply?.status === 200 ? (guestsOf(reply.json) ?? null) : null;
    if (guests === null) unread.push(ADMIN_SIGN_IN_WORDS.guestsUnread);
  }
  const rows = Array.isArray(people) ? (people as Record<string, unknown>[]) : [];
  const choices = rows
    .filter((p) => typeof p["id"] === "string" && typeof p["username"] === "string" && p["system_account"] !== true)
    .map((p) => ({ id: p["id"] as string, label: typeof p["name"] === "string" && p["name"] !== "" && p["name"] !== p["username"] ? `${p["name"] as string} (${p["username"] as string})` : (p["username"] as string) }));
  return {
    arrivals: arrivals && arrivals.length > 0 ? arrivals.map((a) => ({ name: a.name || ADMIN_SIGN_IN_WORDS.noName, lastRefused: utcStampOf(a.lastRefused), attempts: a.attempts, subject: a.subject })) : null,
    people: choices,
    guests,
    addByObjectId: kind === "entra",
    unread,
  };
}

// ------------------------------------------------------------------------------------------------ the reset

export async function resetGet(conduit: Conduit, id: string): Promise<SectionOutcome> {
  const found = await personFor(conduit, id);
  if (stops(found)) return found;
  const kind = await kindOf(conduit);
  if (stops(kind)) return kind;
  // Keycloak alone: on Entra ID a sign-in is reset in Entra ID, and the page is a path nothing serves.
  if (kind !== "keycloak" || found.person.system_account) return { kind: "not-found" };
  return signInPage(200, { kind: "reset", title: ADMIN_SIGN_IN_WORDS.resetTitle(found.person.name), person: found.person }, personHref(id));
}

async function resetPost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const id = personIdOf(body["person"]);
  if (id === undefined) return { kind: "not-found" };
  const found = await personFor(conduit, id);
  if (stops(found)) return found;
  const kind = await kindOf(conduit);
  if (stops(kind)) return kind;
  if (kind !== "keycloak") return { kind: "not-found" };
  // No body: the route takes none, and nothing of the form goes on.
  const reply = await write(conduit, { method: "POST", path: v1("admin", "people", id, "reset-sign-in") });
  if (reply === undefined) return notDone(502, personHref(id));
  if (reply.status === 401) return ended(reply.json);
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    const delivered = deliveryOf(reply.json);
    if (delivered === undefined) return notDone(502, personHref(id));
    if (delivered.code === null) {
      req.session.personSaid = { id, words: ADMIN_SIGN_IN_WORDS.resetEmailed(delivered.email ?? delivered.who) };
      return { kind: "see-other", location: personHref(id) };
    }
    // O-A1 (a): the code is this answer's alone. Not in the session, the address, a redirect, a hidden field or a log line.
    return signInPage(200, { kind: "code", title: ADMIN_SIGN_IN_WORDS.codeTitle, words: ADMIN_SIGN_IN_WORDS.giveCode(delivered.who), code: delivered.code }, personHref(id));
  }
  const words = refusalWords409(reply.status, reply.json);
  return words === undefined ? notDone(502, personHref(id)) : signInPage(409, { kind: "message", words }, personHref(id));
}

// ------------------------------------------------------------------------------------------------ joining an arrival

async function arrivalFor(conduit: Conduit, subject: string): Promise<SectionOutcome | Arrival> {
  const reply = await ask(conduit, v1("admin", "organisation-arrivals"));
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended(reply.json);
  if (refused(reply)) return { kind: "not-found" };
  const arrivals = reply.status === 200 ? arrivalsOf(reply.json) : undefined;
  if (arrivals === undefined) return notDone();
  return arrivals.find((a) => a.subject === subject) ?? { kind: "not-found" };
}

async function joinPost(req: Request, conduit: Conduit, body: Record<string, unknown>, confirmed: boolean): Promise<SectionOutcome> {
  const subject = typeof body["subject"] === "string" ? body["subject"] : "";
  if (subject === "" || subject.length > 255) return { kind: "not-found" };
  const personField = typeof body["person"] === "string" ? body["person"] : "";
  // The list first: a reader the Conduit refuses is the page of a path nothing serves, and the arrival is not asked.
  if (personField === "") {
    const list = await ask(conduit, v1("admin", "people"));
    if (list?.status === 401) return ended(list.json);
    if (list !== undefined && refused(list)) return { kind: "not-found" };
    return signInPage(422, { kind: "message", words: ADMIN_SIGN_IN_WORDS.joinChoose }, PEOPLE_HREF);
  }
  const id = personIdOf(personField);
  if (id === undefined) return { kind: "not-found" };
  const found = await personFor(conduit, id);
  if (stops(found)) return found;
  const arrival = await arrivalFor(conduit, subject);
  if (stops(arrival)) return arrival;
  if (!confirmed) {
    return signInPage(200, { kind: "join", title: ADMIN_SIGN_IN_WORDS.joinTitle, words: joinWords(arrival.name, found.person), subject, person: found.person }, PEOPLE_HREF);
  }
  // `OrganisationLinkInput`, exactly: the subject and nothing else of the form.
  const reply = await write(conduit, { method: "POST", path: v1("admin", "people", id, "organisation-link"), json: { subject } });
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended(reply.json);
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    req.session.peopleSaid = ADMIN_SIGN_IN_WORDS.joined(arrival.name || ADMIN_SIGN_IN_WORDS.noName, found.person.name);
    return { kind: "see-other", location: PEOPLE_HREF };
  }
  const words = refusalWords409(reply.status, reply.json);
  return words === undefined ? notDone() : signInPage(409, { kind: "message", words }, PEOPLE_HREF);
}

// ------------------------------------------------------------------------------------------------ guests and the add (Entra ID)

async function guestsPost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const kind = await kindOf(conduit);
  if (stops(kind)) return kind;
  if (kind !== "entra") return { kind: "not-found" };
  // A checkbox: ticked sends "yes", unticked sends nothing. `GuestSignInInput` is exactly `{"admitted": <bool>}`.
  const admitted = body["admitted"] === "yes";
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "sign-in", "guests"), json: { admitted } });
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended(reply.json);
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    req.session.peopleSaid = ADMIN_SIGN_IN_WORDS.saved;
    return { kind: "see-other", location: PEOPLE_HREF };
  }
  const words = refusalWords409(reply.status, reply.json);
  return words === undefined ? notDone() : signInPage(409, { kind: "message", words }, PEOPLE_HREF);
}

async function addPost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const objectId = typeof body["object_id"] === "string" ? body["object_id"].trim() : "";
  const kind = await kindOf(conduit);
  if (stops(kind)) return kind;
  // On Keycloak the add is not offered; a post by hand is the Conduit's to refuse (`not_entra`), said in its words.
  if (!OBJECT_ID.test(objectId)) return signInPage(422, { kind: "message", words: ADMIN_SIGN_IN_WORDS.objectIdWrong }, PEOPLE_HREF);
  const reply = await write(conduit, { method: "POST", path: v1("admin", "people", "by-object-id"), json: { object_id: objectId } });
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended(reply.json);
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 201) {
    const person = reply.json as { name?: unknown; username?: unknown } | null;
    const who = typeof person?.name === "string" && person.name !== "" ? person.name : typeof person?.username === "string" ? person.username : objectId;
    req.session.peopleSaid = ADMIN_SIGN_IN_WORDS.added(who);
    return { kind: "see-other", location: PEOPLE_HREF };
  }
  const words = refusalWords409(reply.status, reply.json);
  return words === undefined ? notDone() : signInPage(409, { kind: "message", words }, PEOPLE_HREF);
}

/** The section's posts for sign-in; `undefined` for an action that is not one of these. */
export function signInPost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> | undefined {
  switch (body["action"]) {
    case "reset":
      return resetPost(req, conduit, body);
    case "join-ask":
      return joinPost(req, conduit, body, false);
    case "join":
      return joinPost(req, conduit, body, true);
    case "guests":
      return guestsPost(req, conduit, body);
    case "add":
      return addPost(req, conduit, body);
    default:
      return undefined;
  }
}

export const SIGN_IN_ACTIONS = ["reset", "join-ask", "join", "guests", "add"] as const;
