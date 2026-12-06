/**
 * The Admin page, a page of the GOV.UK tree (slice AD3c; ADR-145 decisions 5 and 13; ADR-152 decisions 1, 5, 7 and 12; FUNCTIONS row
 * `admin`; scenario AX):
 *
 *   GET   /admin                 the index: a GOV.UK side navigation of the sections the person's rights give
 *   GET   /admin?section=<id>    that section's page, inside the same side navigation
 *   POST  /admin?section=<id>    that section's write, where it has one
 *
 * One page with the section in its query, as the cases page holds its case (the owner's ruling of 26 November 2026, `cases.ts`): a
 * tree holds one page per row of FUNCTIONS.yaml, and Admin is one row. Each section is a module listed in `sections.ts`.
 *
 * What it asks, and in what order (the drafts' shared convention 2):
 *  - a `section` that is not exactly one plain id of a listed section is the page of a path nothing serves, and nothing is asked;
 *  - a section's own reads come first and decide: a refusal is the page of a path nothing serves, and nothing more is asked;
 *  - then, for a page the person may read, `GET /v1/me/rights` once, for the side navigation. It is an offer, never the control
 *    (ADR-145: "hiding is never the control"; `my_rights_route`: "Not a gate"). If it cannot be read, the section is drawn with a
 *    sentence in its place;
 *  - the index asks the rights alone. A person offered nothing gets the page of a path nothing serves; rights that cannot be read are
 *    said, with no list (a 502), and never a partial one (rule 2).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "../accessToken.js";
import { conduitFor, conduitWhenAsked, v1 } from "../conduit.js";
import type { Conduit } from "../conduit.js";
import type { ForwardSettings } from "../config.js";
import type { PageModule } from "../pages.js";
import { rightName, rightSays } from "@ospreyflow/glass-shared";
import { ADMIN_GROUPS, ADMIN_WORDS, REFUSED_WORDS } from "../views/adminWords.js";
import { NOT_FOUND } from "../views/notFoundWords.js";
import { refusalWords } from "../views/studioWords.js";
import { COMING } from "./coming.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, ComingSection, SectionOutcome } from "./section.js";
import { SECTIONS } from "./sections.js";
import { summaryOf } from "./summaries.js";
import { formKind } from "../csrf.js";
import { drainBody } from "../upload.js";

/** The anti-forgery check's own words (`csrf.ts`), for a multipart form sent to a section that reads none. */
const UNCHECKED = "This request could not be checked, so it was not carried out. Go back, reload the page and try again.";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const SECTION_ID = /^[a-z]+(?:-[a-z]+)*$/;

/** Two sections with one id, or a section and a coming one, would make one address two pages: refused when the service starts. */
function checkSections(sections: readonly AdminSection[], coming: readonly ComingSection[]): void {
  const seen = new Set<string>();
  for (const s of [...sections, ...coming]) {
    if (!SECTION_ID.test(s.id)) throw new Error(`the Admin section id ${JSON.stringify(s.id)} is not lower-case words joined by "-"`);
    if (seen.has(s.id)) throw new Error(`two Admin sections claim the id ${JSON.stringify(s.id)}: a section is one entry`);
    seen.add(s.id);
  }
}
checkSections(SECTIONS, COMING);

export interface NavItem {
  label: string;
  /** The section's id, for its card's line on the index (the 6 December prototype). */
  id?: string;
  /** The card's one line, a count or a state from the section's own route; none when it could not be read. */
  line?: string;
  href?: string;
  current?: boolean;
  coming?: string;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** The side navigation for a person with `rights`: their sections in ADR-145's order (group, then place), whatever the list's lines. */
export function navGroups(rights: readonly string[], current: string | undefined, sections: readonly AdminSection[] = SECTIONS): NavGroup[] {
  const offered = [...sections.filter((s) => s.offered !== false), ...COMING]
    .filter((s) => rights.includes(s.right))
    .sort((a, b) => ADMIN_GROUPS.indexOf(a.group) - ADMIN_GROUPS.indexOf(b.group) || a.order - b.order);
  const groups: NavGroup[] = [];
  for (const s of offered) {
    let group = groups.find((g) => g.label === s.group);
    if (!group) {
      group = { label: s.group, items: [] };
      groups.push(group);
    }
    group.items.push(
      "coming" in s ? { label: s.label, coming: s.coming } : { label: s.label, id: s.id, href: `/admin?section=${s.id}`, current: s.id === current },
    );
  }
  return groups;
}

type Rights = { rights: string[] } | { failed: "ended"; body: unknown } | { failed: "refused" | "unreadable" };

/** `GET /v1/me/rights`, as the person: the list, or why there is none. A body that is not a list of words is unreadable. */
async function readRights(conduit: Conduit): Promise<Rights> {
  const reply = await ask(conduit, v1("me", "rights"));
  if (reply === undefined) return { failed: "unreadable" };
  if (reply.status === 401) return { failed: "ended", body: reply.json };
  if (refused(reply)) return { failed: "refused" };
  if (reply.status !== 200) return { failed: "unreadable" };
  const rights = (reply.json as { rights?: unknown } | null | undefined)?.rights;
  if (typeof reply.json !== "object" || reply.json === null || Array.isArray(reply.json)) return { failed: "unreadable" };
  if (!Array.isArray(rights) || !rights.every((r): r is string => typeof r === "string")) return { failed: "unreadable" };
  return { rights };
}

/** The listed section the query names, `null` for a query that names none, or `undefined` for one that is no section. */
function sectionOf(req: Request): AdminSection | null | undefined {
  if (!Object.keys(req.query).some((key) => key === "section" || key.startsWith("section["))) return null;
  const value = req.query["section"];
  if (typeof value !== "string" || !SECTION_ID.test(value)) return undefined;
  return SECTIONS.find((s) => s.id === value);
}

async function accessFor(req: Request, options: { whenAsked?: boolean } = {}): Promise<Access> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return { failed: 503 };
  // An upload's section reads its form itself and checks its token first: its Conduit asks for the person's token only when first
  // called, after that check, so a forgery renews nothing (review M3).
  if (options.whenAsked === true) return { conduit: conduitWhenAsked(settings.forward, auth, settings.log) };
  try {
    return { conduit: await conduitFor(settings.forward, auth, settings.log) };
  } catch (error) {
    // The provider would not renew the token and the session is ended: the app answers with the sign-in redirect (`app.ts`).
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: admin: the person's access could not be prepared (502)");
    return { failed: 502 };
  }
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

/**
 * The right a Conduit answer refuses for want of (0.7.5 batch 5, slice A11): only the Conduit's own `right_required` refusal, a 403
 * whose detail names the right, as `require_right` words it (`services/api/app.py`). Any other refusal (an item the person may not see,
 * another unit's dataset) names nothing, and stays what the section makes of it.
 */
function rightRefused(reply: { status: number; json: unknown }): string | undefined {
  if (reply.status !== 403) return undefined;
  const detail = (reply.json as { detail?: unknown } | null | undefined)?.detail as { error?: unknown; right?: unknown } | undefined;
  return detail?.error === "right_required" && typeof detail.right === "string" && /^[a-z_]+$/.test(detail.right) ? detail.right : undefined;
}

/**
 * The person's door to the Conduit, watched for a `right_required` refusal: the right the Conduit's LAST answer refused, if it was one,
 * for a section that then answers "not found" (it stopped on that answer). A right refused earlier and passed over by the section names
 * nothing: an item's 404 after it stays the 404 page (the review of slice A11; RF8). It reads nothing of its own and changes no answer.
 */
export function watched(access: Access): { access: Access; refusedRight: () => string | undefined } {
  if (!("conduit" in access)) return { access, refusedRight: () => undefined };
  let right: string | undefined;
  const conduit: Conduit = async (call) => {
    const reply = await access.conduit(call);
    right = rightRefused(reply);
    return reply;
  };
  return { access: { conduit }, refusedRight: () => right };
}

/** The way to ask an administrator (REQ-043): the deployment's own help with accounts, when it names one. */
function accountHelp(req: Request): string | undefined {
  const help = (req.app.locals["welcome"] as { accountHelp?: unknown } | undefined)?.accountHelp;
  return typeof help === "string" ? help : undefined;
}

/** Admin refused for want of `right` at `place` (REQ-044): the right, what it lets a person do, how to ask. A 403, and nothing more asked. */
function refusedForRight(req: Request, res: Response, place: string, right: string): void {
  const help = accountHelp(req);
  res.status(403).render("admin/refused", {
    title: place,
    page: "admin",
    adminWords: ADMIN_WORDS,
    refusal: {
      happened: REFUSED_WORDS.needs(rightName(right), place),
      todo: help === undefined ? REFUSED_WORDS.askWithout : REFUSED_WORDS.askWith,
      next: help === undefined ? undefined : { text: REFUSED_WORDS.helpLink, href: help },
      lets: REFUSED_WORDS.lets(rightSays(right)),
      helpWords: REFUSED_WORDS.rightsHelp,
    },
  });
}

/** The index offered to nobody (REQ-044): Admin needs an administration right, and how to ask. A 403. */
function refusedIndex(req: Request, res: Response): void {
  const help = accountHelp(req);
  res.status(403).render("admin/refused", {
    title: ADMIN_WORDS.title,
    page: "admin",
    adminWords: ADMIN_WORDS,
    refusal: {
      happened: REFUSED_WORDS.index,
      todo: help === undefined ? REFUSED_WORDS.indexAskWithout : REFUSED_WORDS.indexAsk,
      next: help === undefined ? undefined : { text: REFUSED_WORDS.helpLink, href: help },
      helpWords: REFUSED_WORDS.rightsHelp,
    },
  });
}

const indexContext = (view: Record<string, unknown>, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  title: ADMIN_WORDS.title,
  page: "admin",
  adminWords: ADMIN_WORDS,
  view,
  ...extra,
});

async function index(req: Request, res: Response): Promise<void> {
  const access = await accessFor(req);
  if ("failed" in access) return void res.status(access.failed).render("admin/index", indexContext({ kind: "unreadable" }));
  const rights = await readRights(access.conduit);
  if ("failed" in rights) {
    if (rights.failed === "refused") return notFound(res);
    if (rights.failed === "ended") {
      return void res.status(401).render("admin/index", indexContext({ kind: "ended" }, { ended: refusalWords(401, rights.body, "") }));
    }
    return void res.status(502).render("admin/index", indexContext({ kind: "unreadable" }));
  }
  const groups = navGroups(rights.rights, undefined);
  // 0.7.5 batch 5 (slice A11; REQ-044): a person offered no section is told Admin needs an administration right, never "not found".
  if (groups.length === 0) return refusedIndex(req, res);
  // Each offered section's one line, asked side by side, as the person (the 6 December prototype's cards).
  const items = groups.flatMap((g) => g.items).filter((i) => i.id !== undefined);
  const lines = await Promise.all(items.map((i) => summaryOf(access.conduit, i.id as string).catch(() => undefined)));
  items.forEach((item, n) => {
    const line = lines[n];
    if (line !== undefined) item.line = line;
  });
  res.render("admin/index", indexContext({ kind: "index" }, { nav: { kind: "sections", groups } }));
}

async function draw(res: Response, outcome: SectionOutcome, access: Access, current: string): Promise<void> {
  if (outcome.kind === "not-found") return notFound(res);
  if (outcome.kind === "see-other") return void res.redirect(303, outcome.location);
  // The person's rights, for a section that offers a form only to the holders of a route's rights (an offer, never the control:
  // the route refuses all the same). Read once, unless the section read them itself (the invite form, slice AD3d): they are not
  // asked a second time. None when they could not be read. (The section list they once drew is the index's alone now.)
  let rights: readonly string[] | undefined = outcome.rights;
  if (outcome.frame && rights === undefined && "conduit" in access) {
    const read = await readRights(access.conduit);
    if ("rights" in read) rights = read.rights;
  }
  // "Where you are: Admin › <section>": the section's own name, the last crumb after the place (the 6 December prototype).
  const whereHere = SECTIONS.find((s) => s.id === current)?.label;
  res.status(outcome.status).render(outcome.template, { ...outcome.context, adminWords: ADMIN_WORDS, rights: rights ?? [], adminFrame: frameOf(outcome, current), whereHere });
}

/**
 * The Admin frame of the 6 December prototype (the adviser's NOTE_ADMIN_FRAME): the way back ("‹ Admin", or "‹ <parent>" one level
 * down), a small caption naming the section's group (or, one level down, its parent's own caption), and the page's one heading (its
 * title, without "Admin: "). A section names a page one level down by `parent` in its context. Never a list of the sections.
 */
function frameOf(outcome: Extract<SectionOutcome, { kind: "page" }>, current: string): { back: { href: string; text: string }; caption: string; heading: string } {
  const section = SECTIONS.find((s) => s.id === current);
  const parent = outcome.context["parent"] as { label: string; href: string; caption?: string } | undefined;
  const title = typeof outcome.context["title"] === "string" ? (outcome.context["title"] as string) : (section?.label ?? ADMIN_WORDS.title);
  const heading = title.startsWith(`${ADMIN_WORDS.title}: `) ? title.slice(ADMIN_WORDS.title.length + 2) : title;
  if (parent !== undefined) return { back: { href: parent.href, text: parent.label }, caption: parent.caption ?? parent.label, heading };
  // A page one level down (a dataset, a role, a person, a form): its heading is not the section's own name. Its way back is the
  // section, its caption the section's name. A refused form's "Error: " is set aside first, so the section's own page stays itself.
  const own = heading.replace(/^Error: /, "");
  if (section !== undefined && own !== section.label) {
    return { back: { href: `/admin?section=${section.id}`, text: section.label }, caption: section.label, heading };
  }
  return { back: { href: "/admin", text: ADMIN_WORDS.backToIndex }, caption: section?.group ?? "", heading };
}

async function adminPage(req: Request, res: Response): Promise<void> {
  const section = sectionOf(req);
  if (section === undefined) return notFound(res);
  if (req.method === "POST") {
    if (section === null || !section.post) return notFound(res);
    // The anti-forgery check defers a multipart body of this page to the section's own reader (`upload: true` below): only a
    // section that reads one may have it. Any other is refused here, before its handler, exactly as an unchecked form is.
    if (formKind(req.headers["content-type"]) === "multipart" && section.upload !== true) {
      drainBody(req);
      return void res.status(403).render("error", { title: "Request not carried out", message: UNCHECKED });
    }
    const door = watched(await accessFor(req, { whenAsked: formKind(req.headers["content-type"]) === "multipart" }));
    const outcome = await section.post(req, door.access);
    const right = door.refusedRight();
    if (outcome.kind === "not-found" && right !== undefined) return refusedForRight(req, res, `${ADMIN_WORDS.title}: ${section.label}`, right);
    return draw(res, outcome, door.access, section.id);
  }
  if (section === null) return index(req, res);
  // 0.7.5 batch 5 (slice A11; REQ-044): a section the Conduit refused for want of a right says which right, and asks nothing more; a
  // section that is "not found" for any other reason (an item the person may not see) stays the page of a path nothing serves.
  const door = watched(await accessFor(req));
  const outcome = await section.get(req, door.access);
  const right = door.refusedRight();
  if (outcome.kind === "not-found" && right !== undefined) return refusedForRight(req, res, `${ADMIN_WORDS.title}: ${section.label}`, right);
  return draw(res, outcome, door.access, section.id);
}

export const admin: PageModule = {
  id: "admin",
  path: "/admin",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  // Admin › Themes' logo (slice AD4b): a section may take a file upload, read by its own `readUploadForm`, which checks the
  // anti-forgery token as the form's first part before any file is read (`csrf.ts` leaves a multipart body of this path to it).
  upload: true,
  handler: adminPage,
};
