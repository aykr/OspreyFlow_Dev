/**
 * Admin › Models, read-only, a section of the Admin page (slice AD3o; ADR-135 and its amendments; ADR-152 decisions 5 and 12; FUNCTIONS
 * row `admin`; scenario MO; the owner's key rules):
 *
 *   GET  /admin?section=models   what the installer declared, the engines (a key's state in words alone), the engines being checked,
 *                                each job's default, usage over the last 30 days and the history
 *
 * It reads as the person: `GET /v1/admin/models`, then `GET /v1/admin/models/usage` (the route's own period, the last 30 days), then
 * `GET /v1/admin/models/history`, each behind the right to manage models. A refusal of any is the page of a path nothing serves, with
 * nothing more asked. Usage the gateway cannot give (502 `model_usage_unavailable`) is a sentence in its place, and the rest is drawn; any
 * other failure, or a body the page cannot draw, is "could not be read" (502) with no part of the section (rule 2). This slice writes
 * nothing: a POST to it is the page of a path nothing serves. No key passes through it, and none is ever drawn.
 */
import type { Request } from "express";

import { v1 } from "../conduit.js";
import type { Reply } from "../conduit.js";
import { ADMIN_MODELS_WORDS, historyView, modelsView, usageView } from "../views/adminModelsWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  return { kind: "page", status, template: "admin/models", context: { title: ADMIN_MODELS_WORDS.title, page: "admin-models", words: ADMIN_MODELS_WORDS, view, ...extra }, frame };
}
const unreadable = (status = 502): SectionOutcome => page(status, { kind: "unreadable" }, false);
const ended = (): SectionOutcome => page(401, { kind: "ended" }, false, { ended: refusalWords(401, undefined, "") });

function judged(reply: Reply | undefined): SectionOutcome | Reply {
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  return reply;
}
const stops = (r: SectionOutcome | Reply): r is SectionOutcome => "kind" in r;

/** The usage route's own failure: the gateway could not give it. Its words are never shown. */
function usageUnavailable(reply: Reply): boolean {
  const detail = (reply.json as { detail?: unknown } | null | undefined)?.detail;
  return reply.status === 502 && typeof detail === "object" && detail !== null && (detail as Record<string, unknown>)["error"] === "model_usage_unavailable";
}

async function modelsGet(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  const view = judged(await ask(access.conduit, v1("admin", "models")));
  if (stops(view)) return view;
  if (view.status !== 200) return unreadable();
  const usage = judged(await ask(access.conduit, v1("admin", "models", "usage")));
  if (stops(usage)) return usage;
  if (usage.status !== 200 && !usageUnavailable(usage)) return unreadable();
  const history = judged(await ask(access.conduit, v1("admin", "models", "history")));
  if (stops(history)) return history;
  if (history.status !== 200) return unreadable();
  const drawn = modelsView(view.json);
  const used = usage.status === 200 ? usageView(usage.json) : null;
  const changes = historyView(history.json);
  if (drawn === undefined || used === undefined || changes === undefined) return unreadable();
  return page(200, { kind: "models", ...drawn, usage: used, history: changes }, true);
}

export const models: AdminSection = {
  id: "models",
  label: "Models",
  group: "Running",
  order: 3,
  right: "manage_models",
  get: modelsGet,
};
