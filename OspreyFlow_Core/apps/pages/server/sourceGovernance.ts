/**
 * A source's governance and its default marking, edited by form on the GOV.UK tree's Sources place (slice IS5b3; ADR-140 decision 7,
 * Amendments 4 and 19, SE2's marking rule; FUNCTIONS row `studio-sources`; scenario SN23 to SN32). Part of `studioSources.ts`'s page:
 *
 *   GET  /studio/sources?dataset=<dataset>&source=<id>&edit=governance        the governance form, filled as stored
 *   GET  /studio/sources?dataset=<dataset>&source=<id>&edit=default-marking   the default marking's radios
 *   POST /studio/sources   `action` governance or default-marking       the edit: `PATCH …/governance` or `PUT …/default-marking`
 *
 * Every read and write is made as the person and the Conduit authorises each (rules 3 and 4); the rights the words say are the route's,
 * all of them (the brief's question 2, (a)), and a post is sent whatever the page guesses. The markings offered are the handling
 * scheme's classifications at or below the reader's own clearance (`GET /v1/me`), with the one the source keeps, and the handling codes
 * the reader could read rows given (every open code, the restricted ones they receive) with the one it keeps (ADR-140 Amendment 28,
 * C-2237): this narrows what is
 * offered, never what is allowed (question 1, (a)); the route judges each, SE2's rule, and its `problems` are said as they come. Nothing is
 * sent that the form did not show: a governance edit is exactly `SourceGovernanceInput`, a default marking exactly
 * `{"default_marking": …}`, null to clear it. A race (409 `source_changed`) is said, the form read again as stored, and what the person
 * entered listed beside it, never sent again by itself.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import { context } from "./studio.js";
import type { Frame } from "./studio.js";
import {
  GOVERNANCE_FIELDS,
  GOVERNANCE_WORDS,
  governanceBody,
  governanceFormFrom,
  governanceFormOf,
  missingOf,
  offeredMarkings,
} from "./views/sourceGovernanceWords.js";
import type { GovernanceForm } from "./views/sourceGovernanceWords.js";
import { readSource } from "./views/sourcePageWords.js";
import type { SourceDetail } from "./views/sourcePageWords.js";
import { SOURCES_WORDS } from "./views/studioSourcesWords.js";
import { refusalWords, whyNot } from "./views/studioWords.js";

export type EditWhat = "governance" | "default-marking";
const GOVERNANCE_NEEDS = ["edit_pipelines", "add_ingest_files"] as const;
const DEFAULT_NEEDS = ["publish_pipelines", "add_ingest_files", "edit_pipelines"] as const;

interface EditView {
  kind: "refused" | "unreadable" | "governance" | "default-marking";
  problem: string[] | null;
  sourceId: string;
  name: string;
  back: string;
  form: GovernanceForm | null;
  markings: { value: string; label: string; checked: boolean; id: string }[];
  codes: { value: string; label: string; selected: boolean }[];
  why: string | null;
  yours: string[];
  /** R125's markings leaf: the page's own title ("Load data · Markings and handling codes"), the source named under it; `null` for the edit page. */
  leafTitle?: string | null;
}

const sourceHref = (datasetId: string, sourceId: string): string => `/studio/sources?${new URLSearchParams({ dataset: datasetId, source: sourceId }).toString()}`;

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

function bare(frame: Frame, kind: EditView["kind"], sourceId: string, problem: string[] | null): EditView {
  return { kind, problem, sourceId, name: "", back: sourceHref(frame.datasetId ?? "", sourceId), form: null, markings: [], codes: [], why: null, yours: [] };
}

function render(req: Request, res: Response, frame: Frame, view: EditView, status = 200): void {
  res.status(status).render(
    "studio/source-edit",
    context(req, frame, { title: view.leafTitle ?? (view.kind === "default-marking" ? GOVERNANCE_WORDS.defaultTitle : GOVERNANCE_WORDS.governanceTitle), ev: view, gw: GOVERNANCE_WORDS }),
  );
}

interface Scheme {
  classification: string[];
  codes: [string, string][];
  /** The scheme's restricted codes: rows given one are read only by those who receive it (ADR-140 Amendment 28, C-2237). */
  restricted: string[];
}

function readScheme(value: unknown): Scheme | undefined {
  const s = value as { classification?: unknown; handling_codes?: unknown } | undefined;
  if (!s || !Array.isArray(s.classification) || !s.classification.every((c) => typeof c === "string")) return undefined;
  const codes = typeof s.handling_codes === "object" && s.handling_codes !== null ? Object.entries(s.handling_codes as Record<string, { label?: unknown; dissemination?: unknown }>) : [];
  return {
    classification: s.classification as string[],
    codes: codes.map(([code, h]) => [code, typeof h?.label === "string" ? h.label : code]),
    // A code whose dissemination is not said is taken as restricted: offered only to its receivers, so the offer fails closed.
    restricted: codes.filter(([, h]) => h?.dissemination !== "permitted" && h?.dissemination !== "conditional").map(([code]) => code),
  };
}

/** Reads the source, the scheme and the reader's clearance, as the person, and draws the edit's form. */
export async function showEdit(
  req: Request,
  res: Response,
  frame: Frame,
  sourceId: string,
  what: EditWhat,
  over: { problem?: string[]; status?: number; form?: GovernanceForm; chosen?: string | null; yours?: GovernanceForm; lede?: string; leafTitle?: string } = {},
): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const [sourceReply, schemeReply, meReply] = await Promise.all([
    ask(conduit, { path: v1("datasets", datasetId, "sources", sourceId) }),
    ask(conduit, { path: "/v1/handling-scheme" }),
    ask(conduit, { path: "/v1/me" }),
  ]);
  const refused = sourceReply?.status === 401 || sourceReply?.status === 403 || sourceReply?.status === 404 ? sourceReply.status : null;
  if (refused !== null) {
    render(req, res, frame, bare(frame, "refused", sourceId, [refusalWords(refused, undefined, SOURCES_WORDS.refusedWhat)]), refused);
    return;
  }
  const s: SourceDetail | undefined = sourceReply?.status === 200 ? readSource(sourceReply.json) : undefined;
  const scheme = schemeReply?.status === 200 ? readScheme(schemeReply.json) : undefined;
  if (s === undefined || scheme === undefined) {
    render(req, res, frame, bare(frame, "unreadable", sourceId, [s === undefined ? SOURCES_WORDS.unreadable : GOVERNANCE_WORDS.schemeUnreadable]), 502);
    return;
  }
  const clearance = meReply?.status === 200 && typeof (meReply.json as { clearance?: unknown })?.clearance === "string" ? ((meReply.json as { clearance: string }).clearance) : null;
  const current = typeof s.handling["classification"] === "string" ? (s.handling["classification"] as string) : null;
  // ADR-140 Amendment 28 (C-2237): the codes the reader could read rows given: every open code, the restricted ones they receive
  // (`GET /v1/me`), and the one the source keeps. The route judges the rows' unit as well; this narrows the offer, never what is allowed.
  const receivable = meReply?.status === 200 && Array.isArray((meReply.json as { receivable_handling_codes?: unknown })?.receivable_handling_codes)
    ? ((meReply.json as { receivable_handling_codes: unknown[] }).receivable_handling_codes.filter((c): c is string => typeof c === "string"))
    : [];
  const keptCode = typeof s.handling["handling_code"] === "string" ? (s.handling["handling_code"] as string) : null;
  const stored = governanceFormOf(s.handling, s.legal_basis, s.refresh as unknown as Record<string, unknown>);
  const base = { ...bare(frame, what, sourceId, over.problem ?? null), lede: over.lede ?? null, leafTitle: over.leafTitle ?? null, name: s.name, back: sourceHref(datasetId, sourceId), yours: over.yours === undefined ? [] : yoursOf(over.yours, stored) };
  if (what === "governance") {
    const form = over.form ?? stored;
    render(
      req,
      res,
      frame,
      {
        ...base,
        form,
        markings: offeredMarkings(scheme.classification, clearance, current).map((m) => ({ value: m, label: m, checked: m === form.classification, id: `governance-classification-${m.replace(/[^A-Za-z0-9-]/g, "-")}` })),
        codes: scheme.codes
          .filter(([code]) => !scheme.restricted.includes(code) || receivable.includes(code) || code === keptCode)
          .map(([code, label]) => ({ value: code, label: `${code}: ${label}`, selected: code === form.handling_code })),
        why: whyNot(frame.rights, GOVERNANCE_NEEDS),
      },
      over.status ?? 200,
    );
    return;
  }
  const chosen = over.chosen !== undefined ? over.chosen : s.default_marking;
  render(
    req,
    res,
    frame,
    {
      ...base,
      markings: [
        { value: "", label: GOVERNANCE_WORDS.noDefaultOption, checked: chosen === null || chosen === "", id: "default-marking-none" },
        ...offeredMarkings(scheme.classification, clearance, s.default_marking).map((m) => ({ value: m, label: m, checked: m === chosen, id: `default-marking-${m.replace(/[^A-Za-z0-9-]/g, "-")}` })),
      ],
      why: whyNot(frame.rights, DEFAULT_NEEDS),
    },
    over.status ?? 200,
  );
}

/** What the person entered that is not as stored now, in words, beside a form read again after a race. */
function yoursOf(form: GovernanceForm, stored: GovernanceForm): string[] {
  const w = GOVERNANCE_WORDS;
  const names: Record<string, string> = {
    classification: w.classification,
    handling_code: w.handlingCode,
    originator: w.originator,
    owning_unit: w.owningUnit,
    units: w.units,
    legal_basis: w.legalBasis,
  };
  return GOVERNANCE_FIELDS.filter((k) => names[k] !== undefined && form[k].trim() !== stored[k].trim()).map((k) => `${names[k] as string}: ${form[k]}`);
}

/** The edit posted: sent as the person whatever the page guesses, and its answer said. */
/** Where the form was posted from: the markings leaf's heading and lede (R125), kept on every answer drawn again. */
export interface EditLeaf {
  lede: string;
  leafTitle: string;
}

export async function editPost(req: Request, res: Response, frame: Frame, sourceId: string, what: EditWhat, fields: Record<string, string>, leaf: EditLeaf | null = null): Promise<void> {
  const asLeaf = leaf ?? {};
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const base = v1("datasets", datasetId, "sources", sourceId);
  const form = governanceFormFrom(fields);
  let reply: Reply | undefined;
  if (what === "governance") {
    const missing = missingOf(form, { codeRequired: false });
    if (missing.length > 0) {
      await showEdit(req, res, frame, sourceId, what, { ...asLeaf, problem: [GOVERNANCE_WORDS.stillToGive(missing)], status: 400, form });
      return;
    }
    // The source is read first, as the person, so a handling part the form does not show is sent back as stored.
    const now = await ask(conduit, { path: base });
    const stored = now?.status === 200 ? readSource(now.json) : undefined;
    if (stored === undefined) {
      const gate = now?.status === 401 || now?.status === 403 || now?.status === 404 ? now.status : null;
      if (gate !== null) render(req, res, frame, bare(frame, "refused", sourceId, [refusalWords(gate, undefined, GOVERNANCE_WORDS.changeWhat)]), gate);
      else await showEdit(req, res, frame, sourceId, what, { ...asLeaf, problem: [refusalWords(502, undefined, GOVERNANCE_WORDS.changeFailed)], status: 502, form });
      return;
    }
    reply = await ask(conduit, { method: "PATCH", path: `${base}/governance`, json: governanceBody(form, stored.handling) });
  } else {
    const chosen = (fields["default_marking"] ?? "").trim();
    reply = await ask(conduit, { method: "PUT", path: `${base}/default-marking`, json: { default_marking: chosen === "" ? null : chosen } });
  }
  const edited = reply?.status === 200 ? (reply.json as { source?: { version?: unknown }; needs_attention?: unknown } | undefined) : undefined;
  if (edited !== undefined && typeof edited.source?.version === "number") {
    const flagged = Array.isArray(edited.needs_attention) ? edited.needs_attention.filter((x): x is string => typeof x === "string") : [];
    req.session.sourceChanged = { datasetId, sourceId, words: GOVERNANCE_WORDS.saved(edited.source.version, flagged) };
    res.redirect(303, sourceHref(datasetId, sourceId));
    return;
  }
  const said = reply?.json as { error?: unknown; problems?: unknown; detail?: unknown } | undefined;
  const keep = what === "governance" ? { form } : { chosen: (fields["default_marking"] ?? "").trim() || null };
  if (reply?.status === 401 || reply?.status === 403 || (reply?.status === 404 && typeof said?.error !== "string")) {
    // The right, the dataset's gate, the role or the source: one sentence, and nothing of the source.
    render(req, res, frame, bare(frame, "refused", sourceId, [refusalWords(reply.status, undefined, GOVERNANCE_WORDS.changeWhat)]), reply.status);
    return;
  }
  if (reply?.status === 409 && said?.error === "source_changed") {
    // Read again as stored now; what the person entered is said beside it, never sent again by itself.
    await showEdit(req, res, frame, sourceId, what, { ...asLeaf, problem: [GOVERNANCE_WORDS.race], status: 409, ...(what === "governance" ? { yours: form } : {}) });
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    const problems = Array.isArray(said?.problems) && said.problems.every((p) => typeof p === "string") ? (said.problems as string[]) : null;
    const words = problems ?? [typeof said?.detail === "string" && said.detail.trim() !== "" ? said.detail : refusalWords(reply.status, reply.json, GOVERNANCE_WORDS.changeWhat)];
    await showEdit(req, res, frame, sourceId, what, { ...asLeaf, problem: words, status: reply.status, ...keep });
    return;
  }
  await showEdit(req, res, frame, sourceId, what, { ...asLeaf, problem: [refusalWords(502, undefined, GOVERNANCE_WORDS.changeFailed)], status: 502, ...keep });
}
