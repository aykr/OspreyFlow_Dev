/**
 * Admin › Grading scheme, read-only, a section of the Admin page (slice AD3u; ADR-145 decision 12, "*Grading scheme* (read-only, with the
 * change command)"; ADR-143 decision 11 and Amendment 6; ADR-152 decisions 5 and 12; FUNCTIONS row `admin`; scenario GD):
 *
 *   GET  /admin?section=grading-scheme   the deployment's scheme, each part's grades in its order, and the change command as text
 *
 * It reads `GET /v1/grading-scheme` as the person. The route takes any signed-in person and no right ("the deployment's own reference
 * settings"), so the page draws what the Conduit serves and makes no rule of its own (ADR-152 decision 5); the side navigation offers the
 * section to a holder of the right to administer the system, as React's menu does. A refusal is the page of a path nothing serves; any
 * other failure, or a body the page cannot draw, is "could not be read" (502) with no table (rule 2). No write: the scheme is changed
 * on the server, and React's *Copy* needs a script, so the command is plain selectable text.
 */
import type { Request } from "express";

import { v1 } from "../conduit.js";
import type { Reply } from "../conduit.js";
import { ADMIN_GRADING_WORDS, gradingView } from "../views/adminGradingWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  return { kind: "page", status, template: "admin/grading-scheme", context: { title: ADMIN_GRADING_WORDS.title, page: "admin-grading-scheme", words: ADMIN_GRADING_WORDS, view, ...extra }, frame };
}

function judged(reply: Reply | undefined): SectionOutcome | Reply {
  if (reply === undefined) return page(502, { kind: "unreadable" }, false);
  if (reply.status === 401) return page(401, { kind: "ended" }, false, { ended: refusalWords(401, undefined, "") });
  if (refused(reply)) return { kind: "not-found" };
  if (reply.status !== 200) return page(502, { kind: "unreadable" }, false);
  return reply;
}

async function gradingGet(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  if ("failed" in access) return page(access.failed, { kind: "unreadable" }, false);
  const answer = judged(await ask(access.conduit, v1("grading-scheme")));
  if ("kind" in answer) return answer;
  const view = gradingView(answer.json);
  if (view === undefined) return page(502, { kind: "unreadable" }, false);
  return page(200, { kind: "scheme", ...view }, true);
}

export const gradingScheme: AdminSection = {
  id: "grading-scheme",
  label: "Grading scheme",
  group: "People and access",
  order: 3,
  right: "administer_system",
  get: gradingGet,
};
