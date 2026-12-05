/**
 * Admin › Cases, a section of the Admin page in the Data group (the owner's ruling R90 of 5 December 2026; ADR-052 Amendment 13; the
 * prototype's screen, wave 2f; Change Author moved here from People's "cases with no Author" offer):
 *
 *   GET   /admin?section=cases                  GET /v1/admin/cases: every case of the unit, its dataset, unit and Author, No Author flagged
 *   GET   /admin?section=cases&case=<id>        the same read, then GET /v1/admin/cases/{case}/author-candidates: the case's page with
 *                                               Change Author, the people who may be its Author as radios, each sending the account id
 *   POST  /admin?section=cases  action=author   PUT /v1/admin/cases/{case}/authors/{account}, then a 303 and a banner said once
 *
 * The routes are behind `administer_system` (`test_admin_cases_and_reach_route_store.py`, `test_case_author_routes_store.py`); a refusal
 * for want of it is the page of a path nothing serves. An administrator sees a case's name, dataset and Author, never what is in it.
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { ADMIN_CASES_WORDS as W, CASES_SECTION_HREF, adminCaseHref, adminCasesOf } from "../views/adminCasesWords.js";
import { authorCandidatesOf } from "../views/caseSettingsWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** What a Change Author did: said once, by the section's next view. Words only. */
    casesSaid?: string;
  }
}

const ROUTE = v1("admin", "cases");

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  return { kind: "page", status, template: "admin/cases", context: { title: W.title, page: "admin-cases", words: W, view, sectionHref: CASES_SECTION_HREF, ...extra }, frame };
}
const message = (status: number, words: string): SectionOutcome => page(status, { kind: "message", words }, false);
const ended = (): SectionOutcome => page(401, { kind: "ended" }, false, { ended: refusalWords(401, undefined, "") });

async function write(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function draw(req: Request, conduit: Conduit, caseId: string | undefined, over?: { status: number; problem: string; typed?: string }): Promise<SectionOutcome> {
  const reply = await ask(conduit, ROUTE);
  if (reply === undefined) return message(502, W.unreadable);
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  const rows = reply.status === 200 ? adminCasesOf(reply.json) : undefined;
  if (rows === undefined) return message(502, W.unreadable);
  const said = over === undefined ? req.session.casesSaid : undefined;
  if (said !== undefined) delete req.session.casesSaid;
  if (caseId === undefined) return page(200, { kind: "list", rows, said }, true);
  const row = rows.find((r) => r.id === caseId);
  if (row === undefined) return { kind: "not-found" };
  const problem = over?.problem === "cannot" ? W.cannot(row.unit) : over?.problem;
  // Change Author's choice (the access pages review M1): the people who may be the Author, by account id, from the route.
  const offered = await ask(conduit, v1("admin", "cases", caseId, "author-candidates"));
  if (offered === undefined) return message(502, W.unreadable);
  if (offered.status === 401) return ended();
  if (offered.status === 404) return { kind: "not-found" };
  const people = offered.status === 200 ? authorCandidatesOf(offered.json) : undefined;
  if (people === undefined) return message(502, W.unreadable);
  const candidates = people.map((p) => ({ value: p.id, text: p.name, checked: p.id === over?.typed }));
  return page(over?.status ?? 200, { kind: "case", row, candidates, typed: over?.typed ?? "", problem }, true, { title: over ? `${W.errorPrefix} ${row.name}` : row.name });
}

async function casesGet(req: Request, access: Access): Promise<SectionOutcome> {
  const caseId = req.query["case"];
  if (Object.keys(req.query).some((k) => k !== "section" && k !== "case")) return { kind: "not-found" };
  if (caseId !== undefined && (typeof caseId !== "string" || caseId === "" || caseId.includes("/"))) return { kind: "not-found" };
  if ("failed" in access) return message(access.failed, W.unreadable);
  return draw(req, access.conduit, caseId);
}

async function casesPost(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const body = req.body as Record<string, unknown> | undefined;
  const caseId = body?.["case"];
  if (body?.["action"] !== "author" || typeof caseId !== "string" || caseId === "" || caseId.includes("/")) return { kind: "not-found" };
  if ("failed" in access) return message(access.failed, W.notDone);
  const typed = body["account"];
  if (typed !== undefined && typeof typed !== "string") return { kind: "not-found" };
  const account = (typed ?? "").trim();
  if (account === "" || account.includes("/") || account === "." || account === "..") return draw(req, access.conduit, caseId, { status: 422, problem: W.choose, typed: typed ?? "" });
  // The case's name, for the banner: the list, read first, holds it (and a case not of the unit is not there).
  const list = await ask(access.conduit, ROUTE);
  if (list === undefined) return message(502, W.notDone);
  if (list.status === 401) return ended();
  if (refused(list)) return { kind: "not-found" };
  const row = list.status === 200 ? adminCasesOf(list.json)?.find((r) => r.id === caseId) : undefined;
  if (row === undefined) return { kind: "not-found" };
  // The chosen person's name, for the banner, from the same list the page offered.
  const listed = await ask(access.conduit, v1("admin", "cases", caseId, "author-candidates"));
  const named = listed?.status === 200 ? authorCandidatesOf(listed.json)?.find((p) => p.id === account)?.name : undefined;
  const reply = await write(access.conduit, { method: "PUT", path: v1("admin", "cases", caseId, "authors", account) });
  if (reply === undefined || reply.status >= 500) return message(502, W.notDone);
  if (reply.status === 401) return ended();
  if (reply.status === 204) {
    req.session.casesSaid = W.changed(named ?? account, row.name);
    return { kind: "see-other", location: CASES_SECTION_HREF };
  }
  const code = (reply.json as { detail?: { error?: unknown } } | null | undefined)?.detail?.error;
  if (reply.status === 409 && code === "cannot_be_the_author") return draw(req, access.conduit, caseId, { status: 409, problem: "cannot", typed: account });
  if (reply.status === 409 && code === "home_case_kept") return draw(req, access.conduit, caseId, { status: 409, problem: W.homeCase, typed: account });
  return { kind: "not-found" };
}

export const cases: AdminSection = {
  id: "cases",
  label: "Cases",
  group: "Data",
  order: 1.5,
  right: "administer_system",
  get: casesGet,
  post: casesPost,
};

export { adminCaseHref };
