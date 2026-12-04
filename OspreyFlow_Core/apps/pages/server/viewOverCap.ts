/**
 * *Save a smaller view*, the case past the cap made workable on the GOV.UK pages (slice GG2f3; scenario GV29 to GV37 and GW109 to GW111):
 * the form's server half, which the saved view page answers on its own path (`POST /cases/views`, `savedView.ts`), and the ontology read
 * its form is filled from. The live page's over-cap form and a saved view's 409 page post here alike.
 *
 *   POST /cases/views   _csrf, case, kind (the cap's kind: nodes, edges or pairs), back (`graph`, or `view:<id>`), name, type (each
 *                       chosen type, repeated), from-day, from-month, from-year, to-day, to-month, to-year
 *
 * What it does, as the workspace's dialog does (`ViewOverCapDialog.tsx`): the two checks first (nothing chosen; a window alone against a
 * cap of items), with nothing sent; then one `POST …/views` with the filter in the route's own names (`viewBody`, the shared package's:
 * `entity_types`, `valid_from` at the day's start, `valid_to` at its end); then one `GET …/views/{view}`. A view that opens with items is a
 * 303 to its page. One still past the cap, holding nothing, or that cannot be opened is deleted (`DELETE …/views/{view}`, its creator's),
 * and the form says so and whether it was removed: a view that cannot help is not kept.
 *
 * Every call is made as the person (rules 3 and 4): the Conduit authorises the save (`investigate`, the case's Viewer gate), the open and
 * the delete; this page checks no level of its own. The types offered are the ontology's (`GET /v1/ontology`), the deployment's types,
 * never read from the case's contents, which could name a type only hidden material holds. A refusal to save is said in the page's words
 * and no `DELETE` is sent for a view never made. On a refusal the form comes again and the error summary takes the focus.
 */
import type { Request, Response } from "express";

import { viewBody } from "@ospreyflow/glass-shared";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { caseGraphHref } from "./views/casesWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { SAVED_VIEW_WORDS, limitView, savedViewHref } from "./views/savedViewWords.js";
import { OVER_CAP_WORDS, readSmaller } from "./views/viewOverCapWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const KINDS = ["nodes", "edges", "pairs"] as const;
const liveHref = (caseId: string): string => `/cases/graph?case=${encodeURIComponent(caseId)}`;

export async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** The ontology's entity types by name, in its order, read as the person; `undefined` when they cannot be read. */
export async function ontologyTypes(conduit: Conduit): Promise<string[] | undefined> {
  const reply = await ask(conduit, { path: v1("ontology") });
  if (reply?.status !== 200 || typeof reply.json !== "object" || reply.json === null) return undefined;
  const types = (reply.json as Record<string, unknown>)["entity_types"];
  if (!Array.isArray(types)) return undefined;
  return types.flatMap((t) => (typeof t === "object" && t !== null && typeof (t as Record<string, unknown>)["name"] === "string" && (t as Record<string, unknown>)["hidden"] !== true ? [(t as Record<string, unknown>)["name"] as string] : []));
}

export interface SmallerForm {
  caseId: string;
  kind: string;
  back: string;
  backHref: string;
  backWords: string;
  name: string;
  /** The ontology's types, each with whether it is ticked; `undefined` when they could not be read. */
  types: { name: string; checked: boolean; id: string }[] | undefined;
  from: [string, string, string];
  to: [string, string, string];
  /** *Try again*: the saved view's own address, which the route counts again. */
  tryAgain: string;
  error?: string;
}

/** The form's fields for the template: the ontology's types, what was typed kept. */
export function smallerForm(caseId: string, kind: string, back: string, types: string[] | undefined, kept: Partial<Pick<SmallerForm, "name" | "from" | "to">> & { ticked?: string[]; error?: string } = {}): SmallerForm {
  const viewId = back.startsWith("view:") ? back.slice(5) : undefined;
  const backHref = viewId !== undefined ? savedViewHref(caseId, viewId) : liveHref(caseId);
  return {
    caseId,
    kind,
    back,
    backHref,
    backWords: viewId !== undefined ? OVER_CAP_WORDS.backToView : OVER_CAP_WORDS.backToGraph,
    name: kept.name ?? OVER_CAP_WORDS.defaultName("this case"),
    types: types?.map((name, i) => ({ name, checked: (kept.ticked ?? []).includes(name), id: `smaller-type-${i}` })),
    from: kept.from ?? ["", "", ""],
    to: kept.to ?? ["", "", ""],
    tryAgain: backHref,
    ...(kept.error !== undefined ? { error: kept.error } : {}),
  };
}

async function conduitAs(req: Request): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return undefined;
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: save a smaller view: the person's access could not be prepared (502)");
    return undefined;
  }
}

/** A form's fields: each one string, but `type`, which is the ticked boxes (one string for one box, a list for several). */
function fieldsOf(req: Request): { one: Record<string, string>; types: string[] } | undefined {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null) return undefined;
  const one: Record<string, string> = {};
  let types: string[] = [];
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (key === "type") {
      const list = Array.isArray(value) ? value : [value];
      if (!list.every((v): v is string => typeof v === "string")) return undefined;
      types = list;
    } else if (typeof value === "string") {
      if (key !== "_csrf") one[key] = value;
    } else return undefined;
  }
  return { one, types };
}

export async function viewOverCapPost(req: Request, res: Response): Promise<void> {
  const notFound = (): void => void res.status(404).render("error", { ...NOT_FOUND });
  const fields = fieldsOf(req);
  const caseId = fields?.one["case"];
  const kind = fields?.one["kind"];
  const back = fields?.one["back"] ?? "";
  if (!fields || !plain(caseId) || !KINDS.some((k) => k === kind) || !(back === "graph" || (back.startsWith("view:") && plain(back.slice(5))))) return notFound();
  const conduit = await conduitAs(req);
  const page = (status: number, form: SmallerForm): void =>
    void res.status(status).render("saved-view", { title: OVER_CAP_WORDS.formTitle, page: "saved-view", words: SAVED_VIEW_WORDS, overCap: OVER_CAP_WORDS, view: { kind: "smaller", form, toCase: caseGraphHref(caseId) } });
  if (conduit === undefined) return page(502, smallerForm(caseId, kind as string, back, undefined, { error: OVER_CAP_WORDS.notSaved }));
  const one = fields.one;
  const from: [string, string, string] = [one["from-day"] ?? "", one["from-month"] ?? "", one["from-year"] ?? ""];
  const to: [string, string, string] = [one["to-day"] ?? "", one["to-month"] ?? "", one["to-year"] ?? ""];
  const types = await ontologyTypes(conduit);
  const again = (status: number, error: string): void => page(status, smallerForm(caseId, kind as string, back, types, { name: one["name"] ?? "", ticked: fields.types, from, to, error }));
  const asked = readSmaller({ name: one["name"], types: fields.types, from, to }, kind as string, types);
  if ("refused" in asked) return again(422, asked.refused);
  // The filter in the route's own names, as the workspace sends it (`viewBody`).
  const json = viewBody({ name: asked.name, filter: { ...(asked.types.length > 0 ? { entityTypes: asked.types } : {}), ...(asked.from ? { validFrom: asked.from } : {}), ...(asked.to ? { validTo: asked.to } : {}) } });
  const saved = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "views"), json });
  if (saved?.status === 401) return void res.status(401).render("saved-view", { title: SAVED_VIEW_WORDS.unreadable, page: "saved-view", words: SAVED_VIEW_WORDS, view: { kind: "ended", toCase: caseGraphHref(caseId) }, ended: refusalWords(401, undefined, "") });
  if (saved?.status === 404) return notFound();
  if (saved?.status === 403) return again(403, OVER_CAP_WORDS.rightNeeded);
  const made = saved?.status === 201 && typeof saved.json === "object" && saved.json !== null ? (saved.json as Record<string, unknown>)["id"] : undefined;
  if (!plain(made)) return again(502, OVER_CAP_WORDS.notSaved);
  const opened = await ask(conduit, { path: v1("investigations", caseId, "views", made) });
  const nodes = opened?.status === 200 && typeof opened.json === "object" && opened.json !== null ? (opened.json as Record<string, unknown>)["nodes"] : undefined;
  if (Array.isArray(nodes) && nodes.length > 0) return void res.redirect(303, savedViewHref(caseId, made));
  // Not opened: the view just saved is removed, and what is said says whether it was (rule 2: never a claim the page has not checked).
  const removed = await ask(conduit, { method: "DELETE", path: v1("investigations", caseId, "views", made) });
  const kept = removed?.status === 204 || removed?.status === 200 ? OVER_CAP_WORDS.kept : OVER_CAP_WORDS.notRemoved(asked.name);
  const limit = opened?.status === 409 ? limitView(opened.json) : undefined;
  if (Array.isArray(nodes)) return again(422, OVER_CAP_WORDS.nothingMatched(kept));
  if (limit !== undefined) return again(409, OVER_CAP_WORDS.stillTooLarge(limit.says.replace(/ Nothing of this view is shown\.$/, ""), kept));
  return again(502, OVER_CAP_WORDS.notOpened(kept));
}
