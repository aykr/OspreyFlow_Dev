/**
 * Load rules (the Checks step), as a page of the GOV.UK tree (slice CK1; ADR-133 decision 6, stage (d); ADR-152 decisions 6, 7 and 12;
 * FUNCTIONS row `studio-checks`; scenario CH). The route, and what it draws:
 *
 *   GET  /studio/load-rules?case=<case>                      the dataset's pipelines, each a link to its load rules
 *   GET  /studio/load-rules?case=<case>&pipeline=<id>        that pipeline's load rules: a table of the rules offered, ticked and held
 *   POST /studio/load-rules                                  the choice saved: `case`, `pipeline`, each `apply` ticked, each `hit-<rule>`
 *
 * In the Studio's frame with Pipelines as the open place. It is not the Pipelines place, which IS4a's page names (F1). Every read and
 * write is made as the person (`conduit.ts`) and the Conduit authorises each (rules 3 and 4): the right to edit pipelines, the case's
 * gate at the editor's level and the recipe's gate. A refusal by any of them is one sentence (`refusalWords`), with nothing of a rule.
 * A save reads the step again and sends React's `checksToSend` for it, exactly `{"checks": [...]}`: the ticked rules the step offers
 * and their hits, never the anti-forgery token, the case or a rule the step does not offer. Its outcome is said once in a banner held
 * in the session for the page's next view, never in the address. A step the page cannot read whole is said in words, never drawn in
 * part (rule 2). The rules are written by analysts in Monitoring; nothing here writes one.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import { mapRows } from "./views/datasetMapWords.js";
import { LOAD_RULES_WORDS, aboutRule, checksToSend, choiceOf, holdFixed, initialChoice, readChecks, runsWords } from "./views/loadRulesWords.js";
import type { ChecksView, Choice } from "./views/loadRulesWords.js";
import { refusalWords, whyNot } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** A choice just saved: the page says so once, at its next view of that pipeline (slice CK1). */
    loadRulesSaved?: { caseId: string; pipeline: string; words: string };
  }
}

const PATH = "/studio/load-rules";
const MAX_ID_CHARS = 200;
const SAVE_NEEDS = ["edit_pipelines"] as const;

interface RuleRow {
  id: string;
  name: string;
  about: string;
  words: string;
  runs: string;
  on: boolean;
  fixedOn: boolean;
  canHold: boolean;
  holdFixed: boolean;
  onHit: string;
}

interface PageView {
  kind: "none" | "pipelines" | "refused" | "unreadable" | "rules";
  problem: string | null;
  banner: string | null;
  pipelines: { name: string; href: string }[];
  pipelineId: string | null;
  pipelineName: string | null;
  notChosen: boolean;
  rows: RuleRow[];
  whySave: string | null;
  back: string;
}

const listHref = (caseId: string): string => `${PATH}?case=${encodeURIComponent(caseId)}`;
const pipelineHref = (caseId: string, pipeline: string): string => `${PATH}?${new URLSearchParams({ case: caseId, pipeline }).toString()}`;
const plainId = (value: string | undefined): string | null =>
  value !== undefined && value !== "" && value.length <= MAX_ID_CHARS && /^[A-Za-z0-9._:-]+$/.test(value) && !/^\.+$/.test(value) ? value : null;

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const refusedStatus = (reply: Reply | undefined): number | null =>
  reply?.status === 401 || reply?.status === 403 || reply?.status === 404 ? reply.status : null;

function bare(frame: Frame, kind: PageView["kind"], problem: string | null = null): PageView {
  return {
    kind,
    problem,
    banner: null,
    pipelines: [],
    pipelineId: null,
    pipelineName: null,
    notChosen: false,
    rows: [],
    whySave: null,
    back: listHref(frame.caseId ?? ""),
  };
}

function render(req: Request, res: Response, frame: Frame, view: PageView, status = 200): void {
  res.status(status).render("studio/load-rules", context(req, frame, { title: LOAD_RULES_WORDS.title, lv: view, lw: LOAD_RULES_WORDS }));
}

/** The pipeline's name as the registry the frame read gives it, or null when the registry does not hold it. */
function nameOf(frame: Frame, pipeline: string): string | null {
  const found = frame.registry?.list?.find((p) => String(p.recipe_id) === pipeline);
  return found?.label && found.label.trim() !== "" ? found.label : null;
}

function rowsOf(view: ChecksView, choice: Choice): RuleRow[] {
  return view.available.map((rule) => ({
    id: rule.rule_id,
    name: rule.name,
    about: aboutRule(rule),
    words: rule.words,
    runs: runsWords(rule.trigger, rule.kind),
    on: choice[rule.rule_id]?.on ?? false,
    fixedOn: rule.always_applies,
    canHold: rule.can_hold,
    holdFixed: holdFixed(rule),
    onHit: choice[rule.rule_id]?.onHit ?? "alert",
  }));
}

/** The dataset's pipelines, from the registry the frame read: the same filter as the dataset map (DM7). */
function showPipelines(req: Request, res: Response, frame: Frame): void {
  if (frame.caseId === null) {
    render(req, res, frame, bare(frame, "none"));
    return;
  }
  if (frame.datasetId === null) {
    render(req, res, frame, bare(frame, "none", LOAD_RULES_WORDS.noDataset));
    return;
  }
  const registry = frame.registry;
  if (registry === null || registry.list === undefined) {
    const refused = registry !== null && registry.status >= 400 && registry.status < 500;
    render(
      req,
      res,
      frame,
      bare(frame, refused ? "refused" : "unreadable", refused ? refusalWords(registry.status, undefined, LOAD_RULES_WORDS.refusedWhat) : LOAD_RULES_WORDS.pipelinesUnreadable),
      refused ? registry.status : 502,
    );
    return;
  }
  const caseId = frame.caseId;
  render(req, res, frame, {
    ...bare(frame, "pipelines"),
    pipelines: mapRows(registry.list, frame.datasetId).map((row) => ({ name: row.name, href: pipelineHref(caseId, row.id) })),
  });
}

/**
 * Reads the pipeline's step once and draws it: the rules with the choice in force (or, after a refused save, the choice posted), the
 * banner of a save just made, a problem above them. A refused or unreadable step draws none of it.
 */
async function showRules(
  req: Request,
  res: Response,
  frame: Frame,
  pipeline: string | null,
  over: { problem?: string | null; posted?: { ticked: ReadonlySet<string>; hits: ReadonlyMap<string, string> }; status?: number; read?: Reply | undefined } = {},
): Promise<void> {
  if (frame.caseId === null || frame.conduit === undefined) {
    render(req, res, frame, bare(frame, "none"));
    return;
  }
  if (pipeline === null) {
    render(req, res, frame, bare(frame, "refused", refusalWords(404, undefined, LOAD_RULES_WORDS.refusedWhat)), 404);
    return;
  }
  const reply = over.read ?? (await ask(frame.conduit, { path: v1("investigations", frame.caseId, "ingest", "recipes", pipeline, "checks") }));
  const refused = refusedStatus(reply);
  if (refused !== null) {
    render(req, res, frame, bare(frame, "refused", refusalWords(refused, undefined, LOAD_RULES_WORDS.refusedWhat)), refused);
    return;
  }
  const view = reply?.status === 200 ? readChecks(reply.json) : undefined;
  if (view === undefined) {
    render(req, res, frame, bare(frame, "unreadable", LOAD_RULES_WORDS.unreadable), 502);
    return;
  }
  const held = req.session.loadRulesSaved;
  if (held !== undefined) delete req.session.loadRulesSaved;
  const banner = held !== undefined && held.caseId === frame.caseId && held.pipeline === pipeline ? held.words : null;
  const choice = over.posted === undefined ? initialChoice(view) : choiceOf(view, over.posted.ticked, over.posted.hits);
  render(
    req,
    res,
    frame,
    {
      ...bare(frame, "rules", over.problem ?? null),
      banner,
      pipelineId: pipeline,
      pipelineName: nameOf(frame, pipeline),
      notChosen: !view.chosen,
      rows: rowsOf(view, choice),
      whySave: whyNot(frame.rights, SAVE_NEEDS),
    },
    over.status ?? 200,
  );
}

async function loadRulesGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, {
    path: PATH,
    place: "pipelines",
    caseId: one(req.query["case"]),
    ...(one(req.query["dataset"]) === undefined ? {} : { wantsDataset: one(req.query["dataset"]) as string }),
  });
  if (frame === "sent") return;
  const asked = req.query["pipeline"];
  if (asked === undefined) {
    showPipelines(req, res, frame);
    return;
  }
  await showRules(req, res, frame, plainId(one(asked)));
}

/** The form's fields: each one string, or every string of a field the form repeats (the ticked boxes). */
function formOf(req: Request): { one: (key: string) => string | undefined; all: (key: string) => string[]; keys: string[] } {
  const body: unknown = req.body;
  const fields = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const all = (key: string): string[] => {
    const value = fields[key];
    if (typeof value === "string") return [value];
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  };
  return { one: (key) => (typeof fields[key] === "string" ? fields[key] : undefined), all, keys: Object.keys(fields) };
}

async function loadRulesPost(req: Request, res: Response): Promise<void> {
  const form = formOf(req);
  const frame = await loadFrame(req, res, { path: PATH, place: "pipelines", caseId: form.one("case") });
  if (frame === "sent") return;
  const pipeline = plainId(form.one("pipeline"));
  if (frame.caseId === null || frame.conduit === undefined || pipeline === null) {
    await showRules(req, res, frame, pipeline);
    return;
  }
  const ticked = new Set(form.all("apply"));
  const hits = new Map<string, string>();
  for (const key of form.keys) if (key.startsWith("hit-")) hits.set(key.slice(4), form.one(key) ?? "");
  const posted = { ticked, hits };
  // The step is read again, so what is sent is against the rules it offers now, never a rule the form names that it does not.
  const path = v1("investigations", frame.caseId, "ingest", "recipes", pipeline, "checks");
  const read = await ask(frame.conduit, { path });
  const view = read?.status === 200 ? readChecks(read.json) : undefined;
  if (view === undefined) {
    await showRules(req, res, frame, pipeline, { read });
    return;
  }
  const reply = await ask(frame.conduit, { method: "PUT", path, json: { checks: checksToSend(view, choiceOf(view, ticked, hits)) } });
  if (reply?.status === 200) {
    const saved = readChecks(reply.json);
    req.session.loadRulesSaved = { caseId: frame.caseId, pipeline, words: LOAD_RULES_WORDS.saved(saved?.checks.length ?? 0) };
    res.redirect(303, pipelineHref(frame.caseId, pipeline));
    return;
  }
  const refused = refusedStatus(reply);
  if (refused !== null) {
    render(req, res, frame, bare(frame, "refused", refusalWords(refused, undefined, LOAD_RULES_WORDS.failedWhat)), refused);
    return;
  }
  const said = reply?.json as { detail?: unknown } | undefined;
  const inner = said?.detail as { error?: unknown; message?: unknown } | undefined;
  const words =
    // `checks_refused`: the store's words, in `message`.
    typeof inner === "object" && inner !== null && inner.error === "checks_refused" && typeof inner.message === "string"
      ? inner.message
      : reply !== undefined && reply.status >= 400 && reply.status < 500
        ? refusalWords(reply.status, reply.json, LOAD_RULES_WORDS.failedWhat)
        : refusalWords(502, undefined, LOAD_RULES_WORDS.failedWhat);
  // The page is drawn from the step read for this save, with what was ticked and chosen kept.
  await showRules(req, res, frame, pipeline, { problem: words, posted, status: reply === undefined || reply.status >= 500 ? 502 : reply.status, read });
}

export const loadRules: PageModule = {
  id: "studio-checks",
  path: "/studio/load-rules",
  methods: ["GET", "POST"],
  // The GOV.UK tree's alone (slice CK1; the Default twin is owed for 0.7.5). Opened with Pipelines as the open place, it names no place
  // of its own: the Pipelines place is IS4a's page.
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await loadRulesPost(req, res);
    else await loadRulesGet(req, res);
  },
};
