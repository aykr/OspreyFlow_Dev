/**
 * Admin › People, the first section of the Admin page (slice AD3a, moved into `/admin` by slice AD3c, the invite added by slice AD3d;
 * ADR-152 decisions 1, 4, 5, 6, 7 and 12; ADR-114 Amendment 5; ADR-145 Amendment 5; FUNCTIONS row `admin`; scenarios AP and AX):
 *
 *   GET   /admin?section=people            the people the Conduit lists, their roles in words and the state of each account
 *   GET   /admin?section=people&invite=1   the form to invite a person, on a Keycloak deployment only
 *   POST  /admin?section=people            action=invite: one `POST /v1/admin/people`, built here
 *
 * It reads through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the browser's.
 * The Conduit authorises each read and the write behind the right to manage people (rules 3 and 4); this section adds no access rule of
 * its own, checks no right, filters nothing after the answer and counts nothing (decision 5). The list reads `GET /v1/admin/people`,
 * then `GET /v1/admin/roles`, then `GET /v1/admin/sign-in` (whether the invite is offered: Keycloak only; on Entra ID people are added by
 * object id, a later slice's).
 *
 * Who may see it, and what it answers (the owner's ruling of 24 November 2026: "a non-viewer gets 404, the same as a missing thing"):
 *  - the Conduit refuses (any 4xx but a 401): the page of a path nothing serves, none of the Conduit's words, nothing more asked;
 *  - the Conduit's 401: the Studio's words, to sign in again (a 401);
 *  - the Conduit failing, not answering, or answering what the page cannot draw from: could not be read (a 502), no part of a table.
 *
 * The invite (AD3d). Its form reads the sign-in kind first (behind the same right: a refusal decides, and nothing more is asked), then
 * the inviter's own details (`GET /v1/me`), the scheme, the roles and the giver's rights, and offers by the shared rule alone. Its post
 * builds `InviteInput` field by field, so the anti-forgery token and anything else the form carries never reach the Conduit. An emailed
 * link is a `303` back to the list, which says once where the email went. **A one-time code is the owner's O-A1 (a): the post is
 * answered by its own 200 page, which shows the code once; it is never put in the session, the address, a redirect or a log line**, and
 * every page of this service is sent with `Cache-Control: no-store` (`headers.ts`). A refusal is the form again, the answers kept, in the
 * React screen's words; the Conduit's 403 for the right is the page of a path nothing serves.
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Conduit, Reply } from "../conduit.js";
import {
  ADMIN_INVITE_WORDS,
  deliveryOf,
  inviteFormView,
  inviterOf,
  missingAnswers,
  offerCatalogueOf,
  refusalOf,
  rightsOfBody,
  schemeOf,
  ticked,
  unreadSentences,
} from "../views/adminInviteWords.js";
import type { Answers, FieldError } from "../views/adminInviteWords.js";
import { ADMIN_PEOPLE_WORDS, peopleView } from "../views/adminPeopleWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** Where an invitation's email went: said once, by the People list's next view (slice AD3d). Never a code or a secret. */
    peopleSaid?: string;
  }
}

const PEOPLE_HREF = "/admin?section=people";
const INVITE_HREF = "/admin?section=people&invite=1";

/** What the section's own words are made of: the title and the words, and the view the template draws. */
function page(status: number, view: unknown, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  const context = { title: ADMIN_PEOPLE_WORDS.title, page: "admin-people", words: ADMIN_PEOPLE_WORDS, view, ...extra };
  return { kind: "page", status, template: "admin/people", context, frame };
}

const unreadable = (status = 502): SectionOutcome => page(status, { kind: "unreadable" }, false);
const ended = (): SectionOutcome => page(401, { kind: "ended" }, false, { ended: refusalWords(401, undefined, "") });

async function peopleList(req: Request, conduit: Conduit): Promise<SectionOutcome> {
  // The people first: the Conduit's refusal decides before anything else is asked.
  const people = await ask(conduit, v1("admin", "people"));
  if (people === undefined) return unreadable();
  if (people.status === 401) return ended();
  if (refused(people)) return { kind: "not-found" };
  if (people.status !== 200) return unreadable();
  const roles = await ask(conduit, v1("admin", "roles"));
  if (roles === undefined) return unreadable();
  if (roles.status === 401) return ended();
  if (refused(roles)) return { kind: "not-found" };
  const view = roles.status === 200 ? peopleView(people.json, roles.json) : undefined;
  if (view === undefined) return unreadable();
  // Whether the invite is offered: Keycloak only. An offer, so a kind that cannot be read offers nothing and the list is drawn.
  const kind = await ask(conduit, v1("admin", "sign-in"));
  if (kind?.status === 401) return ended();
  if (kind !== undefined && refused(kind)) return { kind: "not-found" };
  const invite = kind?.status === 200 && (kind.json as { kind?: unknown } | null)?.kind === "keycloak" ? { href: INVITE_HREF, words: ADMIN_INVITE_WORDS.link } : undefined;
  const said = req.session.peopleSaid;
  if (said !== undefined) delete req.session.peopleSaid;
  return page(200, view, true, { invite, said });
}

// ------------------------------------------------------------------------------------------------ the invite (slice AD3d)

function invitePage(status: number, view: Record<string, unknown>, frame: boolean, rights?: readonly string[]): SectionOutcome {
  const context = { title: view["kind"] === "code" ? ADMIN_INVITE_WORDS.codeTitle : ADMIN_INVITE_WORDS.title, page: "admin-people", words: ADMIN_INVITE_WORDS, view, peopleHref: PEOPLE_HREF };
  return { kind: "page", status, template: "admin/people-invite", context, frame, ...(rights === undefined ? {} : { rights }) };
}

type Offer = { inviter: { clearance: string; codes: string[] }; scheme: { levels: string[]; codes: string[] }; catalogue: NonNullable<ReturnType<typeof offerCatalogueOf>>; giver: string[] };

/** The four reads the form is drawn from, after the sign-in kind: an outcome that stops the page, or what the form offers from. */
async function offerFor(conduit: Conduit): Promise<SectionOutcome | Offer> {
  const replies = [] as (Reply | undefined)[];
  for (const path of [v1("me"), v1("handling-scheme"), v1("admin", "roles"), v1("me", "rights")]) {
    const reply = await ask(conduit, path);
    if (reply?.status === 401) return ended();
    if (reply !== undefined && refused(reply)) return { kind: "not-found" };
    replies.push(reply);
  }
  const ok = (r: Reply | undefined): unknown => (r?.status === 200 ? r.json : undefined);
  const inviter = inviterOf(ok(replies[0]));
  const scheme = schemeOf(ok(replies[1]));
  const catalogue = offerCatalogueOf(ok(replies[2]));
  const giver = rightsOfBody(ok(replies[3]));
  const unread = unreadSentences(inviter, scheme, catalogue, giver);
  if (unread.length > 0 || !inviter || !scheme || !catalogue || !giver) return invitePage(502, { kind: "unread", unread }, false);
  return { inviter, scheme, catalogue, giver };
}
const stopsOffer = (o: SectionOutcome | Offer): o is SectionOutcome => "kind" in o;

/** The form, drawn from the offer and the answers kept, with any errors on their fields. */
function formPage(status: number, offer: Offer, kept: Answers | undefined, errors: FieldError[]): SectionOutcome {
  const form = inviteFormView(offer.inviter, offer.scheme, offer.catalogue, offer.giver, kept);
  if (form === undefined) return invitePage(status === 200 ? 200 : status, { kind: "none", words: ADMIN_INVITE_WORDS.cannotGiveAny(offer.inviter.clearance) }, true, offer.giver);
  const errorOn = Object.fromEntries(errors.map((e) => [e.field, e.words]));
  return invitePage(status, { kind: "form", ...form, kept: kept ?? null, errors, errorOn, action: PEOPLE_HREF }, true, offer.giver);
}

async function inviteForm(conduit: Conduit): Promise<SectionOutcome> {
  // The sign-in kind first, behind the same right: the Conduit's refusal decides, and a deployment that does not invite has no form.
  const kind = await ask(conduit, v1("admin", "sign-in"));
  if (kind === undefined) return unreadable();
  if (kind.status === 401) return ended();
  if (refused(kind)) return { kind: "not-found" };
  if (kind.status !== 200) return unreadable();
  if ((kind.json as { kind?: unknown } | null)?.kind !== "keycloak") return { kind: "not-found" };
  const offer = await offerFor(conduit);
  if (stopsOffer(offer)) return offer;
  return formPage(200, offer, undefined, []);
}

async function peopleGet(req: Request, access: Access): Promise<SectionOutcome> {
  const invite = req.query["invite"];
  if (invite !== undefined && invite !== "1") return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  return invite === "1" ? inviteForm(access.conduit) : peopleList(req, access.conduit);
}

/** A field of the form as one string, trimmed; a field sent twice or not at all is empty. */
function one(body: Record<string, unknown>, name: string): string {
  const value = body[name];
  return typeof value === "string" ? value.trim() : "";
}

async function call(conduit: Conduit, json: unknown): Promise<Reply | undefined> {
  try {
    return await conduit({ method: "POST", path: v1("admin", "people"), json });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function peoplePost(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const body = (typeof req.body === "object" && req.body !== null ? req.body : {}) as Record<string, unknown>;
  if (body["action"] !== "invite") return { kind: "not-found" };
  if ("failed" in access) return invitePage(access.failed, { kind: "message", words: ADMIN_INVITE_WORDS.notDone }, false);
  const kept: Answers = {
    username: one(body, "username"),
    first_name: one(body, "first_name"),
    last_name: one(body, "last_name"),
    email: one(body, "email"),
    clearance: one(body, "clearance"),
    org_unit: one(body, "org_unit"),
    codes: ticked(body, "receivable_handling_codes"),
    roles: ticked(body, "roles"),
  };
  // What the route requires, asked here first: an empty answer is refused on the page, and nothing is sent.
  const missing = missingAnswers(kept);
  if (missing.length > 0) {
    const offer = await offerFor(access.conduit);
    return stopsOffer(offer) ? offer : formPage(422, offer, kept, missing);
  }
  // `InviteInput`, field by field: nothing else of the form goes on.
  const json: Record<string, unknown> = {
    username: kept.username,
    first_name: kept.first_name,
    last_name: kept.last_name,
    ...(kept.email === "" ? {} : { email: kept.email }),
    clearance: kept.clearance,
    org_unit: kept.org_unit,
    receivable_handling_codes: kept.codes,
    roles: kept.roles,
  };
  const reply = await call(access.conduit, json);
  if (reply === undefined) return invitePage(502, { kind: "message", words: ADMIN_INVITE_WORDS.notDone }, false);
  if (reply.status === 401) return ended();
  if (reply.status === 201) {
    const delivered = deliveryOf(reply.json);
    if (delivered === undefined) return invitePage(502, { kind: "message", words: ADMIN_INVITE_WORDS.invitedUnread }, false);
    if (delivered.code === null) {
      req.session.peopleSaid = ADMIN_INVITE_WORDS.emailed(delivered.email ?? delivered.who);
      return { kind: "see-other", location: PEOPLE_HREF };
    }
    // O-A1 (a): the code is this answer's alone. Not in the session, the address or a log line.
    return invitePage(200, { kind: "code", words: ADMIN_INVITE_WORDS.giveCode(delivered.who), code: delivered.code }, false);
  }
  const errors = refusalOf(reply.status, reply.json);
  if (errors === undefined) {
    // The right refused, or a refusal the form does not say: the page of a path nothing serves for the first, else nothing changed.
    if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
    return invitePage(502, { kind: "message", words: ADMIN_INVITE_WORDS.notDone }, false);
  }
  const offer = await offerFor(access.conduit);
  return stopsOffer(offer) ? offer : formPage(reply.status, offer, kept, errors);
}

export const people: AdminSection = {
  id: "people",
  label: "People and roles",
  group: "People",
  order: 1,
  right: "manage_people",
  get: peopleGet,
  post: peoplePost,
};
