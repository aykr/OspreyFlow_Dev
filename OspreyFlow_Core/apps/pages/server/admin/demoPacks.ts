/**
 * Admin › Demo packs, read-only, a section of the Admin page (slice AD3w; ADR-114 Amendment 5, "Show and explain"; ADR-145 decision 5;
 * ADR-152 decisions 5 and 12; FUNCTIONS row `admin`; scenario DP):
 *
 *   GET  /admin?section=demo-packs   each pack, what it shows, its licence and credit, where it is loaded, and the command that adds it
 *
 * It reads `GET /v1/admin/demo-packs` as the person, behind the right to administer the system (the Conduit audits the read). A refusal
 * is the page of a path nothing serves; any other failure, or a body the page cannot draw, is "could not be read" (502) with no card
 * (rule 2). The page runs nothing: each command is the Conduit's, said as selectable text, with no Copy or Add button.
 */
import type { Request } from "express";

import { v1 } from "../conduit.js";
import type { Reply } from "../conduit.js";
import { ADMIN_DEMO_PACKS_WORDS, packsView } from "../views/adminDemoPacksWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  return { kind: "page", status, template: "admin/demo-packs", context: { title: ADMIN_DEMO_PACKS_WORDS.title, page: "admin-demo-packs", words: ADMIN_DEMO_PACKS_WORDS, view, ...extra }, frame };
}

function judged(reply: Reply | undefined): SectionOutcome | Reply {
  if (reply === undefined) return page(502, { kind: "unreadable" }, false);
  if (reply.status === 401) return page(401, { kind: "ended" }, false, { ended: refusalWords(401, undefined, "") });
  if (refused(reply)) return { kind: "not-found" };
  if (reply.status !== 200) return page(502, { kind: "unreadable" }, false);
  return reply;
}

async function demoPacksGet(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  if ("failed" in access) return page(access.failed, { kind: "unreadable" }, false);
  const answer = judged(await ask(access.conduit, v1("admin", "demo-packs")));
  if ("kind" in answer) return answer;
  const packs = packsView(answer.json);
  if (packs === undefined) return page(502, { kind: "unreadable" }, false);
  return page(200, { kind: "packs", packs }, true);
}

export const demoPacks: AdminSection = {
  id: "demo-packs",
  label: "Demo packs",
  group: "Demo packs",
  order: 1,
  right: "administer_system",
  get: demoPacksGet,
};
