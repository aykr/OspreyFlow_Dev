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
 * The Filter and the order (the 6 December prototype; the conductor's ruling of 6 December 2026, 11:07, built to decision 5 with no
 * amendment): the form's four values (`name`, `unit`, `role`, `status`) go to `GET /v1/admin/people` with `order=name`, and the Conduit's
 * identity adapter narrows and orders; the page draws what comes back. A role is chosen by its words, so with a Role filter the roles are
 * read first, to send its grant; a role no role is called, or a value sent twice, is the page of a path nothing serves and nothing is
 * asked. The Unit filter offers the organisation's units (`GET /v1/admin/units`), read after the arrivals; when they cannot be read it is
 * not offered.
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
 *
 * A person's page (AD3e1): `&person=<id>`, drawn from the list's own row for that id (no Conduit route reads one person), then the roles,
 * the sign-in kind, the giver's details, the scheme and the giver's rights, each once (the frame is handed the rights). Two forms post
 * here: `action=roles` (one `PUT …/{id}/roles`, the boxes ticked and the other grants kept) and `action=access` (one `PUT …/{id}/access`,
 * on Entra ID only the values the deployment sets). Each reads the list again first, so a person the list does not hold, or a reader the
 * Conduit refuses, is the page of a path nothing serves and nothing is written. Then a `303` back to the person's page, which says
 * "Saved." once. The giver's own page offers the same forms (the owner's O-A2 (a)): the Conduit decides.
 */
import { CASES_SECTION_HREF } from "../views/adminCasesWords.js";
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
import { ADMIN_LIFECYCLE_WORDS, candidatesOf, withoutAuthorOf } from "../views/adminLifecycleWords.js";
import { ADMIN_SIGN_IN_WORDS } from "../views/adminSignInWords.js";
import { ADMIN_PEOPLE_WORDS, catalogueOf, filterChoicesOf, filterQueryOf, grantOfWords, peopleFilterOf, peopleView } from "../views/adminPeopleWords.js";
import {
  ADMIN_PERSON_WORDS,
  accessFieldsOf,
  reachRowsOf,
  unitChoicesOf,
  accessMissing,
  accessToSend,
  accessView,
  personIdOf,
  personOf,
  personRefusalOf,
  presetShort,
  rolesToSend,
  rolesView,
} from "../views/adminPersonWords.js";
import type { AccessField, Person } from "../views/adminPersonWords.js";
import { refusalWords } from "../views/studioWords.js";
import { disablePlanGet, lifecyclePost, lifecycleSaid, removeGet } from "./personLifecycle.js";
import { listParts, resetGet, signInPost } from "./personSignIn.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** Where an invitation's email went: said once, by the People list's next view (slice AD3d). Never a code or a secret. */
    peopleSaid?: string;
    /** That a person's roles or access were saved: said once, by that person's page (slice AD3e1). Words and an id only. */
    personSaid?: { id: string; words: string };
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
const ended = (body?: unknown): SectionOutcome => page(401, { kind: "ended" }, false, { ended: refusalWords(401, body, "") });

async function peopleList(req: Request, conduit: Conduit): Promise<SectionOutcome> {
  const filter = peopleFilterOf(req.query as Record<string, unknown>);
  if (filter === undefined) return { kind: "not-found" };
  // The people first: the Conduit's refusal decides before anything else is asked. A Role filter is the one exception: the roles say
  // which grant its words are, so they are read first, behind the same right.
  let roles: Reply | undefined;
  let grant = "";
  if (filter.role !== "") {
    roles = await ask(conduit, v1("admin", "roles"));
    if (roles === undefined) return unreadable();
    if (roles.status === 401) return ended(roles.json);
    if (refused(roles)) return { kind: "not-found" };
    const catalogue = roles.status === 200 ? catalogueOf(roles.json) : undefined;
    if (catalogue === undefined) return unreadable();
    const found = grantOfWords(filter.role, catalogue);
    if (found === undefined) return { kind: "not-found" };
    grant = found;
  }
  const people = await ask(conduit, v1("admin", "people"), filterQueryOf(filter, grant));
  if (people === undefined) return unreadable();
  if (people.status === 401) return ended(people.json);
  if (refused(people)) return { kind: "not-found" };
  if (people.status !== 200) return unreadable();
  if (roles === undefined) {
    roles = await ask(conduit, v1("admin", "roles"));
    if (roles === undefined) return unreadable();
    if (roles.status === 401) return ended(roles.json);
    if (refused(roles)) return { kind: "not-found" };
  }
  const view = roles.status === 200 ? peopleView(people.json, roles.json) : undefined;
  const catalogue = roles.status === 200 ? catalogueOf(roles.json) : undefined;
  if (view === undefined || catalogue === undefined) return unreadable();
  // Whether the invite is offered: Keycloak only. An offer, so a kind that cannot be read offers nothing and the list is drawn.
  const kind = await ask(conduit, v1("admin", "sign-in"));
  if (kind?.status === 401) return ended(kind.json);
  if (kind !== undefined && refused(kind)) return { kind: "not-found" };
  const invite = kind?.status === 200 && (kind.json as { kind?: unknown } | null)?.kind === "keycloak" ? { href: INVITE_HREF, words: ADMIN_INVITE_WORDS.link } : undefined;
  // The cases of the administrator's own unit with no Author (slice AD3e2): an offer above the table; rows that cannot be read offer none.
  const rows = await ask(conduit, v1("admin", "people", "rows"));
  if (rows?.status === 401) return ended(rows.json);
  if (rows !== undefined && refused(rows)) return { kind: "not-found" };
  const cases = rows?.status === 200 ? withoutAuthorOf(rows.json) : undefined;
  const choices = candidatesOf(people.json) ?? [];
  const noAuthor = cases !== undefined && cases.length > 0 ? { sentence: ADMIN_LIFECYCLE_WORDS.noAuthor(cases.length), cases, choices, href: CASES_SECTION_HREF } : undefined;
  // Who can sign in (slice AD3e3): the refused organisation arrivals, and on Entra ID the guests' setting and the add by object id.
  const signInKind = kind?.status === 200 ? (kind.json as { kind?: unknown } | null)?.kind : undefined;
  const signIn = await listParts(conduit, signInKind === "keycloak" || signInKind === "entra" ? signInKind : undefined, people.json);
  if ("kind" in signIn) return signIn;
  // The Filter's Unit choices: the organisation's units (R89's list); an offer, so a list that cannot be read offers no Unit filter.
  const unitsReply = await ask(conduit, v1("admin", "units"));
  if (unitsReply?.status === 401) return ended(unitsReply.json);
  const unitChoices = unitsReply?.status === 200 ? unitChoicesOf(unitsReply.json, filter.unit) : undefined;
  const filters = { ...filterChoicesOf(filter, catalogue, unitChoices?.map((u) => u.value)), asked: filter.name !== "" || filter.unit !== "" || filter.role !== "" || filter.status !== "" };
  const said = req.session.peopleSaid ?? lifecycleSaid(req, PEOPLE_HREF);
  if (req.session.peopleSaid !== undefined) delete req.session.peopleSaid;
  return page(200, view, true, { invite, said, noAuthor, signIn, signInWords: ADMIN_SIGN_IN_WORDS, lifecycleWords: ADMIN_LIFECYCLE_WORDS, action: PEOPLE_HREF, filters });
}

// ------------------------------------------------------------------------------------------------ the invite (slice AD3d)

function invitePage(status: number, view: Record<string, unknown>, frame: boolean, rights?: readonly string[]): SectionOutcome {
  const context = { title: view["kind"] === "code" ? ADMIN_INVITE_WORDS.codeTitle : ADMIN_INVITE_WORDS.title, page: "admin-people", words: ADMIN_INVITE_WORDS, view, peopleHref: PEOPLE_HREF };
  return { kind: "page", status, template: "admin/people-invite", context, frame, ...(rights === undefined ? {} : { rights }) };
}

type Offer = { inviter: { clearance: string; codes: string[] }; scheme: { levels: string[]; codes: string[] }; catalogue: NonNullable<ReturnType<typeof offerCatalogueOf>>; giver: string[] };

/** The four reads the form is drawn from, after the sign-in kind: an outcome that stops the page, or what the form offers from. */
async function offerFor(conduit: Conduit, readRoles = true, rolesReply?: Reply): Promise<SectionOutcome | Offer> {
  const replies = [] as (Reply | undefined)[];
  for (const path of [v1("me"), v1("handling-scheme"), v1("admin", "roles"), v1("me", "rights")]) {
    // The person's page has read the roles already (it needs their names): they are not asked a second time.
    const reply = path === v1("admin", "roles") && !readRoles ? rolesReply : await ask(conduit, path);
    if (reply?.status === 401) return ended(reply.json);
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
async function formPage(conduit: Conduit, status: number, offer: Offer, kept: Answers | undefined, errors: FieldError[]): Promise<SectionOutcome> {
  // R89: the unit is chosen from the organisation's list; a list that cannot be read draws no form to send.
  const units = await ask(conduit, v1("admin", "units"));
  if (units?.status === 401) return ended(units.json);
  const unitChoices = units?.status === 200 ? unitChoicesOf(units.json, kept?.org_unit ?? "") : undefined;
  if (unitChoices === undefined) return invitePage(502, { kind: "unread", unread: [ADMIN_INVITE_WORDS.unitsUnread] }, false);
  const form = inviteFormView(offer.inviter, offer.scheme, offer.catalogue, offer.giver, kept);
  if (form === undefined) return invitePage(status === 200 ? 200 : status, { kind: "none", words: ADMIN_INVITE_WORDS.cannotGiveAny(offer.inviter.clearance) }, true, offer.giver);
  const errorOn = Object.fromEntries(errors.map((e) => [e.field, e.words]));
  return invitePage(status, { kind: "form", ...form, kept: kept ?? null, unitChoices, errors, errorOn, action: PEOPLE_HREF }, true, offer.giver);
}

async function inviteForm(conduit: Conduit): Promise<SectionOutcome> {
  // The sign-in kind first, behind the same right: the Conduit's refusal decides, and a deployment that does not invite has no form.
  const kind = await ask(conduit, v1("admin", "sign-in"));
  if (kind === undefined) return unreadable();
  if (kind.status === 401) return ended(kind.json);
  if (refused(kind)) return { kind: "not-found" };
  if (kind.status !== 200) return unreadable();
  if ((kind.json as { kind?: unknown } | null)?.kind !== "keycloak") return { kind: "not-found" };
  const offer = await offerFor(conduit);
  if (stopsOffer(offer)) return offer;
  return formPage(conduit, 200, offer, undefined, []);
}

// ------------------------------------------------------------------------------------------------ a person's page (slice AD3e1)

function personOutcome(status: number, person: Person | undefined, view: Record<string, unknown>, frame: boolean, rights?: readonly string[]): SectionOutcome {
  const context = {
    title: person ? ADMIN_PERSON_WORDS.title(person.name) : ADMIN_PEOPLE_WORDS.title,
    page: "admin-people",
    words: ADMIN_PERSON_WORDS,
    view,
    peopleHref: PEOPLE_HREF,
    action: PEOPLE_HREF,
  };
  return { kind: "page", status, template: "admin/person", context, frame, ...(rights === undefined ? {} : { rights }) };
}
const personUnreadable = (status = 502): SectionOutcome => personOutcome(status, undefined, { kind: "unreadable" }, false);

/** The list's row for `id`, read as the person: the outcome that stops the page (a refusal, an id the list does not hold), or the row. */
async function personFor(conduit: Conduit, id: string): Promise<SectionOutcome | Person> {
  const list = await ask(conduit, v1("admin", "people"));
  if (list === undefined) return personUnreadable();
  if (list.status === 401) return ended(list.json);
  if (refused(list)) return { kind: "not-found" };
  if (list.status !== 200) return personUnreadable();
  const person = personOf(list.json, id);
  if (person === undefined) return personUnreadable();
  if (person === null) return { kind: "not-found" };
  return person;
}
const stopsPerson = (p: SectionOutcome | Person): p is SectionOutcome => "kind" in p;

interface Kept {
  roles?: string[];
  preset?: boolean;
  access?: { clearance: string; org_unit: string; codes: string[] };
  errors?: FieldError[];
  form?: "roles" | "access";
  said?: string;
}

/** A person's page: the roles, the sign-in kind and the offer's four reads after the row, then both forms with anything kept. */
async function personPage(conduit: Conduit, person: Person, status: number, kept: Kept): Promise<SectionOutcome> {
  const roles = await ask(conduit, v1("admin", "roles"));
  if (roles?.status === 401) return ended(roles.json);
  if (roles !== undefined && refused(roles)) return { kind: "not-found" };
  const kind = await ask(conduit, v1("admin", "sign-in"));
  if (kind?.status === 401) return ended(kind.json);
  if (kind !== undefined && refused(kind)) return { kind: "not-found" };
  const offer = await offerFor(conduit, false, roles);
  if (stopsOffer(offer)) return offer;
  if (roles?.status !== 200 || kind?.status !== 200) return personUnreadable();
  const fields = accessFieldsOf(kind.json);
  const rolesForm = rolesView(person, roles.json, offer, kept.roles, kept.preset === true);
  if (fields === undefined || rolesForm === undefined) return personUnreadable();
  const accessForm = accessView(person, offer, fields, kept.access);
  // R89: the unit is chosen from the organisation's list (`GET /v1/admin/units`); a list that cannot be read draws no form to send.
  const unitsReply = await ask(conduit, v1("admin", "units"));
  if (unitsReply?.status === 401) return ended(unitsReply.json);
  const unitChoices = unitsReply?.status === 200 ? unitChoicesOf(unitsReply.json, accessForm?.unit ?? "") : undefined;
  if (accessForm !== undefined && fields.includes("org_unit") && unitChoices === undefined) return personUnreadable();
  const offList = accessForm !== undefined && accessForm.unit !== "" && unitChoices !== undefined && !unitChoices.some((u) => u.checked) ? accessForm.unit : null;
  // R90's "What <name> can reach", in place of any list of cases: an offer, said as unread when it cannot be read.
  const reachReply = await ask(conduit, v1("admin", "people", person.id, "reach"));
  if (reachReply?.status === 401) return ended(reachReply.json);
  const reach = reachReply?.status === 200 ? reachRowsOf(reachReply.json) : undefined;
  // The route's 404: a person not of this administrator's unit (the access pages review S2), said so, not as unread.
  const reachNotYours = reachReply?.status === 404;
  // What the page offers besides the forms (slice AD3e2): *Disable…* or *Enable*, and *Remove…* on Keycloak for anyone but a service account.
  const here = `${PEOPLE_HREF}&person=${encodeURIComponent(person.id)}`;
  const lifecycle = {
    words: ADMIN_LIFECYCLE_WORDS,
    disableHref: person.enabled ? `${here}&disable=plan` : null,
    enable: !person.enabled,
    removeHref: !person.system_account && (kind.json as { kind?: unknown } | null)?.kind === "keycloak" ? `${here}&remove=confirm` : null,
    // Slice AD3e3: a new way in, on Keycloak only (on Entra ID a sign-in is reset in Entra ID).
    resetHref: !person.system_account && (kind.json as { kind?: unknown } | null)?.kind === "keycloak" ? `${here}&reset=confirm` : null,
    resetWords: ADMIN_SIGN_IN_WORDS.resetLink,
  };
  const errors = kept.errors ?? [];
  const errorOn = Object.fromEntries(errors.map((e) => [e.field, e.words]));
  return personOutcome(
    status,
    person,
    { kind: "person", person, rolesForm, accessForm, unitChoices: unitChoices ?? [], offList, reach: reach ?? null, reachNotYours, lifecycle, errors, errorOn, form: kept.form ?? null, said: kept.said ?? null },
    true,
    offer.giver,
  );
}

async function personGet(req: Request, conduit: Conduit, id: string): Promise<SectionOutcome> {
  const person = await personFor(conduit, id);
  if (stopsPerson(person)) return person;
  const said = req.session.personSaid;
  if (said !== undefined) delete req.session.personSaid;
  const lifecycle = lifecycleSaid(req, `${PEOPLE_HREF}&person=${encodeURIComponent(id)}`);
  return personPage(conduit, person, 200, said?.id === id ? { said: said.words } : lifecycle !== undefined ? { said: lifecycle } : {});
}

async function put(conduit: Conduit, path: string, json: unknown): Promise<Reply | undefined> {
  try {
    return await conduit({ method: "PUT", path, json });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** A roles or access save's answer: a 303 and "Saved.", the page again with the refusal, or the outcome that stops the page. */
async function saved(req: Request, conduit: Conduit, person: Person, reply: Reply | undefined, kept: Kept): Promise<SectionOutcome> {
  if (reply === undefined) return personOutcome(502, person, { kind: "message", words: ADMIN_PERSON_WORDS.notDone }, false);
  if (reply.status === 401) return ended(reply.json);
  if (reply.status === 200) {
    req.session.personSaid = { id: person.id, words: ADMIN_PERSON_WORDS.saved };
    return { kind: "see-other", location: `${PEOPLE_HREF}&person=${encodeURIComponent(person.id)}` };
  }
  const errors = personRefusalOf(reply.status, reply.json);
  if (errors === undefined) {
    if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
    return personOutcome(502, person, { kind: "message", words: ADMIN_PERSON_WORDS.notDone }, false);
  }
  return personPage(conduit, person, reply.status, { ...kept, errors });
}

async function rolesPost(req: Request, conduit: Conduit, body: Record<string, unknown>, id: string): Promise<SectionOutcome> {
  const person = await personFor(conduit, id);
  if (stopsPerson(person)) return person;
  const roles = await ask(conduit, v1("admin", "roles"));
  if (roles?.status === 401) return ended(roles.json);
  if (roles !== undefined && refused(roles)) return { kind: "not-found" };
  if (roles?.status !== 200) return personUnreadable();
  const tickedRoles = ticked(body, "roles");
  const send = rolesToSend(person, roles.json, tickedRoles);
  if (send === undefined) return { kind: "not-found" };
  const preset = body["super_user"] === "1";
  const kept: Kept = { roles: tickedRoles, preset, form: "roles" };
  if (presetShort(preset, tickedRoles)) return personPage(conduit, person, 422, { ...kept, errors: [{ field: "roles", words: ADMIN_PERSON_WORDS.presetShort }] });
  return saved(req, conduit, person, await put(conduit, v1("admin", "people", id, "roles"), { roles: send }), kept);
}

async function accessPost(req: Request, conduit: Conduit, body: Record<string, unknown>, id: string): Promise<SectionOutcome> {
  const person = await personFor(conduit, id);
  if (stopsPerson(person)) return person;
  const kind = await ask(conduit, v1("admin", "sign-in"));
  if (kind?.status === 401) return ended(kind.json);
  if (kind !== undefined && refused(kind)) return { kind: "not-found" };
  if (kind?.status !== 200) return personUnreadable();
  const fields: AccessField[] | undefined = accessFieldsOf(kind.json);
  if (fields === undefined) return personUnreadable();
  // No field the deployment sets: there is no access form, so a post to it is no write of this page.
  if (fields.length === 0) return { kind: "not-found" };
  const answers = { clearance: one(body, "clearance"), org_unit: one(body, "org_unit"), codes: ticked(body, "receivable_handling_codes") };
  const kept: Kept = { access: answers, form: "access" };
  const missing = accessMissing(fields, answers);
  if (missing.length > 0) return personPage(conduit, person, 422, { ...kept, errors: missing });
  return saved(req, conduit, person, await put(conduit, v1("admin", "people", id, "access"), accessToSend(fields, answers)), kept);
}

async function peopleGet(req: Request, access: Access): Promise<SectionOutcome> {
  const invite = req.query["invite"];
  const disable = req.query["disable"];
  const remove = req.query["remove"];
  const reset = req.query["reset"];
  const personAsked = Object.keys(req.query).some((k) => k === "person" || k.startsWith("person["));
  if (invite !== undefined && invite !== "1") return { kind: "not-found" };
  if ((disable !== undefined && disable !== "plan") || (remove !== undefined && remove !== "confirm") || (disable !== undefined && remove !== undefined)) return { kind: "not-found" };
  const personId = personAsked ? personIdOf(req.query["person"]) : undefined;
  if (personAsked && (personId === undefined || invite !== undefined)) return { kind: "not-found" };
  if ((disable !== undefined || remove !== undefined || reset !== undefined) && personId === undefined) return { kind: "not-found" };
  if (reset !== undefined && (reset !== "confirm" || disable !== undefined || remove !== undefined)) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  if (personId !== undefined && disable !== undefined) return disablePlanGet(access.conduit, personId);
  if (personId !== undefined && remove !== undefined) return removeGet(access.conduit, personId);
  if (personId !== undefined && reset !== undefined) return resetGet(access.conduit, personId);
  if (personId !== undefined) return personGet(req, access.conduit, personId);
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
  if (body["action"] === "roles" || body["action"] === "access") {
    const id = personIdOf(body["person"]);
    if (id === undefined) return { kind: "not-found" };
    if ("failed" in access) return personOutcome(access.failed, undefined, { kind: "message", words: ADMIN_PERSON_WORDS.notDone }, false);
    return body["action"] === "roles" ? rolesPost(req, access.conduit, body, id) : accessPost(req, access.conduit, body, id);
  }
  if (body["action"] === "disable" || body["action"] === "enable" || body["action"] === "remove") {
    if ("failed" in access) return personOutcome(access.failed, undefined, { kind: "message", words: ADMIN_PERSON_WORDS.notDone }, false);
    return lifecyclePost(req, access.conduit, body);
  }
  if (["reset", "join-ask", "join", "guests", "add"].includes(String(body["action"]))) {
    if ("failed" in access) return personOutcome(access.failed, undefined, { kind: "message", words: ADMIN_PERSON_WORDS.notDone }, false);
    return signInPost(req, access.conduit, body) ?? { kind: "not-found" };
  }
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
    return stopsOffer(offer) ? offer : formPage(access.conduit, 422, offer, kept, missing);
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
  if (reply.status === 401) return ended(reply.json);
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
  return stopsOffer(offer) ? offer : formPage(access.conduit, reply.status, offer, kept, errors);
}

export const people: AdminSection = {
  id: "people",
  label: "People",
  group: "People and access",
  order: 1,
  right: "manage_people",
  get: peopleGet,
  post: peoplePost,
};
