/**
 * Merge a drawn dataset, as a page of the GOV.UK tree (slice IS5d4; ADR-143 Amendment 2 decisions 6 and 7, Amendment 3 decision 2,
 * Amendment 7; ADR-152 decisions 6, 7 and 12; FUNCTIONS row `studio-runs-drawn-merge`; scenario DW). The route, and what it draws:
 *
 *   GET  /studio/runs/drawn-merge?case=<case>   the datasets this reader may merge the drawing into, as radios
 *   POST /studio/runs/drawn-merge               a step: `action` open (Map and match), map (read the matches again), dry-run or merge,
 *                                               with the target, each drawn type's choice and place, the matches ticked and the items
 *
 * In the Studio's frame with Runs as the open place; it names no place of its own (the Runs place links here for a drawn dataset). Every
 * read and write is made as the person and the Conduit authorises each (rules 3 and 4). **The rights check is the Conduit's, said here**:
 * the targets are the route's (datasets the reader is an Author of), each check the sheet says an item fails is said beside it and the
 * item is not offered, and the page leaves such an item out of every body even when one is posted; the route runs every check again.
 * The sheet is read again, as the person, at each step, so what is drawn and sent is what the route offers now. No match is ticked for
 * the person (rule 5: a chosen match is written as a proposed, `inferred` match for a person to confirm). Merge is offered only after a
 * dry run of the same choices: the session holds a digest of the dry run's body, never the form's word for it, and a merge whose body
 * is not the one that ran is refused with "Run the dry run again", nothing sent. An outcome is said once in a banner held in the session.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import {
  DRAWN_MERGE_WORDS,
  addsInWords,
  bodyKey,
  dryRunWords,
  itemLabel,
  matchLabel,
  matchValue,
  placeField,
  readDryRun,
  readSheet,
  readTargets,
  startingPlace,
  statusWords,
  typeField,
} from "./views/drawnMergeWords.js";
import type { DryRun, MergeBody, Sheet, Target, TypeChoice } from "./views/drawnMergeWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** The last dry run's body, as a digest, with what the banner says after the merge (slice IS5d4). */
    drawnMergeDry?: { caseId: string; datasetId: string; key: string; recordedAs: string };
    /** A merge just sent: the page says so once, at its next view for that case (slice IS5d4). */
    drawnMergeSaid?: { caseId: string; lines: string[] };
  }
}

const PATH = "/studio/runs/drawn-merge";
const MAX_ID_CHARS = 200;

type Action = "open" | "map" | "dry-run" | "merge";

interface SheetView {
  heading: string;
  target: string;
  rows: {
    header: string;
    field: string;
    id: string;
    label: string;
    options: { value: string; label: string; selected: boolean }[];
    caption: string | null;
    places: { field: string; id: string; label: string; options: { value: string; label: string; selected: boolean }[] }[];
    items: number;
  }[];
  matches: { id: string; value: string; label: string; checked: boolean }[];
  noMatch: string | null;
  moreMatches: boolean;
  items: { id: string; value: string; label: string; checked: boolean; why: string | null }[];
  checks: { key: string; words: string }[];
  recordedAs: string;
  dry: { words: string; leftOut: string[]; notCarried: string[] } | null;
  mergeLabel: string;
  mergeReady: boolean;
}

interface View {
  kind: "none" | "refused" | "unreadable" | "choose" | "sheet";
  problem: string | null;
  banner: string[] | null;
  intro: string;
  targets: { id: string; value: string; label: string; checked: boolean }[];
  noTarget: boolean;
  sheet: SheetView | null;
  cancel: string;
  action: string;
}

const pageHref = (caseId: string): string => `${PATH}?${new URLSearchParams({ case: caseId }).toString()}`;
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

function bare(frame: Frame, kind: View["kind"], problem: string | null = null): View {
  return { kind, problem, banner: null, intro: "", targets: [], noTarget: false, sheet: null, cancel: pageHref(frame.caseId ?? ""), action: PATH };
}

function render(req: Request, res: Response, frame: Frame, view: View, status = 200): void {
  res.status(status).render("studio/drawn-merge", context(req, frame, { title: DRAWN_MERGE_WORDS.title, mv: view, mw: DRAWN_MERGE_WORDS }));
}

/** The route's own words for a refusal it names by code, or null. */
function routeWords(reply: Reply | undefined): string | null {
  const said = reply?.json as { error?: unknown; detail?: unknown } | undefined;
  if (typeof said?.error !== "string") return null;
  if (said.error === "item_not_found") return DRAWN_MERGE_WORDS.itemGone;
  return typeof said.detail === "string" && said.detail.trim() !== "" ? said.detail : null;
}

/** A refusal by the right or the dataset's gate (no code of the route's own): one sentence; null for any other answer. */
function gateRefusal(reply: Reply | undefined): { words: string; status: number } | null {
  if (reply === undefined || reply.status < 400 || reply.status >= 500 || routeWords(reply) !== null) return null;
  if (reply.status === 401 || reply.status === 403 || reply.status === 404) return { words: refusalWords(reply.status, undefined, DRAWN_MERGE_WORDS.readWhat), status: reply.status };
  return null;
}

/** Every value the form sent for a field: a group of tick boxes sends one for each. */
function valuesOf(req: Request, name: string): string[] {
  const value: unknown = (req.body as Record<string, unknown> | undefined)?.[name];
  if (typeof value === "string") return [value];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}
const oneOf = (req: Request, name: string): string | undefined => valuesOf(req, name)[0];

/** The choices as posted, read against the sheet the route answers now: only what it offers is kept. */
function choicesOf(req: Request, sheet: Sheet, opening: boolean): { mapping: TypeChoice[]; items: Set<string>; matches: Set<string> } {
  const mapping = sheet.mapping.map((row): TypeChoice => {
    const posted = opening ? undefined : oneOf(req, typeField(row));
    const to = posted === undefined ? row.target_type : posted === "" ? null : posted;
    const into = sheet.target_types.find((t) => t.kind === row.kind && t.name === to);
    const retyped = to !== null && to !== row.drawn_type;
    return {
      kind: row.kind,
      drawn_type: row.drawn_type,
      target_type: to,
      properties: retyped
        ? row.drawn_properties.map((prop) => {
            const place = opening ? undefined : oneOf(req, placeField(row, prop));
            const kept = place === undefined ? startingPlace(prop, into) : place === "" ? null : into?.properties.includes(place) ? place : startingPlace(prop, into);
            return { drawn_property: prop, target_property: kept };
          })
        : [],
    };
  });
  const allowed = new Set(sheet.items.filter((i) => i.problems.length === 0).map((i) => i.item_id));
  // Ticked as the sheet opens: every item that may go (the shared `startingTicks`); after, what was ticked and may go.
  const items = new Set(opening ? allowed : valuesOf(req, "item").filter((id) => allowed.has(id)));
  const offered = new Set(sheet.matches.map(matchValue));
  const matches = new Set(opening ? [] : valuesOf(req, "match").filter((m) => offered.has(m)));
  return { mapping, items, matches };
}

function bodyOf(sheet: Sheet, choices: ReturnType<typeof choicesOf>): MergeBody {
  return {
    target_dataset_id: sheet.target_dataset_id,
    // In the sheet's order, so the body says the items as the sheet does.
    item_ids: sheet.items.filter((i) => choices.items.has(i.item_id)).map((i) => i.item_id),
    matches: sheet.matches.filter((m) => choices.matches.has(matchValue(m))).map((m) => ({ drawn: m.drawn, loaded: m.loaded })),
    mapping: choices.mapping,
  };
}

function sheetView(sheet: Sheet, choices: ReturnType<typeof choicesOf>, dry: DryRun | null, mergeReady: boolean): SheetView {
  const w = DRAWN_MERGE_WORDS;
  return {
    heading: w.sheetHeading(sheet.drawn_name, sheet.target_name),
    target: sheet.target_dataset_id,
    rows: sheet.mapping.map((row, i) => {
      const chosen = choices.mapping[i] as TypeChoice;
      const word = row.kind === "node" ? "item" : "link";
      const into = sheet.target_types.find((t) => t.kind === row.kind && t.name === chosen.target_type);
      const retyped = chosen.target_type !== null && chosen.target_type !== row.drawn_type;
      const id = `drawn-merge-type-${i}`;
      return {
        header: `${row.drawn_type} (${word})`,
        field: typeField(row),
        id,
        label: w.typeLabel(row.drawn_type),
        options: [
          { value: "", label: w.leaveOut, selected: chosen.target_type === null },
          ...row.choices.map((c) => ({ value: c, label: c, selected: chosen.target_type === c })),
        ],
        caption:
          chosen.target_type === null
            ? (row.why_not ?? w.leftOutCaption(word))
            : retyped
              ? row.kind === "node"
                ? w.retypedNode(chosen.target_type)
                : w.retypedLink(chosen.target_type)
              : null,
        places: retyped
          ? chosen.properties.map((p) => ({
              field: placeField(row, p.drawn_property),
              id: `${id}-${p.drawn_property}`,
              label: w.placeLabel(p.drawn_property),
              options: [
                { value: "", label: w.notCarried, selected: p.target_property === null },
                ...(into?.properties ?? []).map((q) => ({ value: q, label: `${q}${into?.required.includes(q) ? w.required : ""}`, selected: p.target_property === q })),
              ],
            }))
          : [],
        items: row.items,
      };
    }),
    matches: sheet.matches.map((m, i) => ({ id: `drawn-merge-match-${i}`, value: matchValue(m), label: matchLabel(m), checked: choices.matches.has(matchValue(m)) })),
    noMatch: sheet.matches.length === 0 ? w.noMatch(sheet.target_name) : null,
    moreMatches: sheet.more_matches,
    items: sheet.items.map((it) => ({
      id: `drawn-merge-item-${it.item_id}`,
      value: it.item_id,
      label: itemLabel(it),
      checked: choices.items.has(it.item_id),
      why: it.problems.length > 0 ? w.cannotGo(it.problems) : null,
    })),
    checks: sheet.checks.map((c) => ({ key: c.passed ? w.passed : w.notPassed, words: c.words })),
    recordedAs: sheet.recorded_as,
    dry: dry === null ? null : { words: dryRunWords(dry, sheet.target_name), leftOut: dry.left_out.map((l) => `${l.label}: ${l.why}`), notCarried: dry.not_carried },
    mergeLabel: w.merge(sheet.policy),
    mergeReady,
  };
}

/** The targets, read as the person, drawn as the first step (with a problem, when a step refused). */
async function showTargets(req: Request, res: Response, frame: Frame, over: { problem?: string; status?: number; chosen?: string } = {}): Promise<void> {
  if (frame.caseId === null || frame.conduit === undefined) {
    render(req, res, frame, bare(frame, "none"));
    return;
  }
  if (frame.datasetId === null) {
    render(req, res, frame, bare(frame, "none"));
    return;
  }
  const held = req.session.drawnMergeSaid;
  if (held !== undefined) delete req.session.drawnMergeSaid;
  const banner = held !== undefined && held.caseId === frame.caseId ? held.lines : null;
  const reply = await ask(frame.conduit, { path: v1("datasets", frame.datasetId, "merge-targets") });
  const gate = gateRefusal(reply);
  if (gate !== null) {
    render(req, res, frame, { ...bare(frame, "refused", gate.words), banner }, gate.status);
    return;
  }
  const words = reply !== undefined && reply.status >= 400 && reply.status < 500 ? routeWords(reply) : null;
  if (words !== null) {
    // Not a drawn dataset (the route's `not_drawn`), and the like: its words.
    render(req, res, frame, { ...bare(frame, "refused", words), banner }, reply?.status ?? 409);
    return;
  }
  const targets = reply?.status === 200 ? readTargets(reply.json) : undefined;
  if (targets === undefined) {
    render(req, res, frame, { ...bare(frame, "unreadable", DRAWN_MERGE_WORDS.unreadable), banner }, 502);
    return;
  }
  render(
    req,
    res,
    frame,
    {
      ...bare(frame, "choose", over.problem ?? null),
      banner,
      intro: DRAWN_MERGE_WORDS.intro(targets.drawnName),
      targets: targets.targets.map((t: Target, i) => ({ id: `drawn-merge-target-${i}`, value: t.dataset_id, label: t.name, checked: t.dataset_id === over.chosen })),
      noTarget: targets.targets.length === 0,
    },
    over.status ?? 200,
  );
}

async function mergeGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, {
    path: PATH,
    place: "runs",
    caseId: one(req.query["case"]),
    ...(one(req.query["dataset"]) === undefined ? {} : { wantsDataset: one(req.query["dataset"]) as string }),
  });
  if (frame === "sent") return;
  await showTargets(req, res, frame);
}

async function mergePost(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, { path: PATH, place: "runs", caseId: oneOf(req, "case") });
  if (frame === "sent") return;
  const action = oneOf(req, "action") as Action | undefined;
  const target = plainId(oneOf(req, "target"));
  if (frame.caseId === null || frame.conduit === undefined || frame.datasetId === null) {
    await showTargets(req, res, frame);
    return;
  }
  if (action !== "open" && action !== "map" && action !== "dry-run" && action !== "merge") {
    await showTargets(req, res, frame, { problem: DRAWN_MERGE_WORDS.unreadable, status: 400 });
    return;
  }
  if (target === null) {
    await showTargets(req, res, frame, { problem: DRAWN_MERGE_WORDS.noTarget, status: 400 });
    return;
  }
  const caseId = frame.caseId;
  const datasetId = frame.datasetId;
  const conduit = frame.conduit;
  const opening = action === "open";
  const readSheetFor = (mapping: TypeChoice[] | null): Promise<Reply | undefined> =>
    ask(conduit, { path: v1("datasets", datasetId, "merge-sheet"), query: mapping === null ? { target } : { target, mapping: JSON.stringify(mapping) } });

  // The sheet as the route offers it now: with the mapping posted, which is read against a first read when it is not the opening.
  const first: Reply | undefined = await readSheetFor(null);
  let refusal = gateRefusal(first);
  if (refusal !== null) {
    render(req, res, frame, bare(frame, "refused", refusal.words), refusal.status);
    return;
  }
  let sheet = first?.status === 200 ? readSheet(first.json) : undefined;
  if (sheet === undefined) {
    const words = routeWords(first);
    if (words !== null) await showTargets(req, res, frame, { problem: words, status: first?.status ?? 409, chosen: target });
    else render(req, res, frame, bare(frame, "unreadable", DRAWN_MERGE_WORDS.unreadable), 502);
    return;
  }
  let choices = choicesOf(req, sheet, opening);
  let problem: string | null = null;
  let status = 200;
  if (!opening) {
    // Read again under the mapping as chosen, as React's Match does: the matches it offers are the ones the merge will take.
    const again = await readSheetFor(choices.mapping);
    refusal = gateRefusal(again);
    if (refusal !== null) {
      render(req, res, frame, bare(frame, "refused", refusal.words), refusal.status);
      return;
    }
    const remapped = again?.status === 200 ? readSheet(again.json) : undefined;
    if (remapped === undefined) {
      // The mapping refused (`not_a_mapping`, `not_a_type`, …): said on its step, the sheet as first read, the choices kept.
      problem = routeWords(again) ?? DRAWN_MERGE_WORDS.unreadable;
      status = again?.status ?? 502;
      render(req, res, frame, { ...bare(frame, "sheet", problem), sheet: sheetView(sheet, choices, null, false) }, status);
      return;
    }
    sheet = remapped;
    choices = choicesOf(req, sheet, false);
  }
  const body = bodyOf(sheet, choices);
  const key = bodyKey(body);
  const held = req.session.drawnMergeDry;
  const ranThese = held !== undefined && held.caseId === caseId && held.datasetId === datasetId && held.key === key;
  const draw = (dry: DryRun | null, ready: boolean, said: string | null, code: number): void =>
    render(req, res, frame, { ...bare(frame, "sheet", said), sheet: sheetView(sheet as Sheet, choices, dry, ready) }, code);

  if (action === "open" || action === "map") {
    draw(null, ranThese, problem, status);
    return;
  }
  if (body.item_ids.length === 0) {
    draw(null, false, DRAWN_MERGE_WORDS.nothingTicked, 400);
    return;
  }
  if (action === "dry-run") {
    const reply = await ask(conduit, { method: "POST", path: v1("datasets", datasetId, "merges", "dry-run"), json: body });
    const dry = reply?.status === 200 ? readDryRun(reply.json) : undefined;
    if (dry !== undefined) {
      req.session.drawnMergeDry = { caseId, datasetId, key, recordedAs: dry.recorded_as };
      draw(dry, true, null, 200);
      return;
    }
    await refused(req, res, frame, reply, (words, code) => draw(null, false, words, code), DRAWN_MERGE_WORDS.dryRun);
    return;
  }
  // Merge: only the body the dry run ran, never the form's word that it ran.
  if (!ranThese) {
    draw(null, false, DRAWN_MERGE_WORDS.runAgain, 409);
    return;
  }
  const reply = await ask(conduit, { method: "POST", path: v1("datasets", datasetId, "merges"), json: body });
  const sent = reply?.status === 201 ? (reply.json as { status?: unknown; nodes?: unknown; links?: unknown; load_id?: unknown } | undefined) : undefined;
  if (sent !== undefined && typeof sent.load_id === "string" && typeof sent.nodes === "number" && typeof sent.links === "number") {
    delete req.session.drawnMergeDry;
    req.session.drawnMergeSaid = {
      caseId,
      lines: [
        DRAWN_MERGE_WORDS.sent(statusWords(String(sent.status)), addsInWords({ nodes: sent.nodes, links: sent.links }), sent.load_id),
        (held as { recordedAs: string }).recordedAs,
        ...(body.matches.length > 0 ? [DRAWN_MERGE_WORDS.matchesKept] : []),
      ],
    };
    res.redirect(303, pageHref(caseId));
    return;
  }
  await refused(req, res, frame, reply, (words, code) => draw(null, ranThese, words, code), DRAWN_MERGE_WORDS.failed, true);
}

/**
 * A refused dry run or merge: one sentence for the right or the dataset; the route's words on the sheet for any refusal it names; a
 * merge the Conduit did not answer may have been sent, so it is said as unconfirmed, never as nothing changed.
 */
async function refused(
  req: Request,
  res: Response,
  frame: Frame,
  reply: Reply | undefined,
  onSheet: (words: string, code: number) => void,
  what: string,
  isMerge = false,
): Promise<void> {
  const gate = gateRefusal(reply);
  if (gate !== null) {
    render(req, res, frame, bare(frame, "refused", gate.words), gate.status);
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    const words = routeWords(reply);
    if ((reply.json as { error?: unknown } | undefined)?.error === "not_a_target") {
      await showTargets(req, res, frame, { problem: words ?? DRAWN_MERGE_WORDS.unreadable, status: reply.status });
      return;
    }
    onSheet(words ?? refusalWords(reply.status, reply.json, what), reply.status);
    return;
  }
  onSheet(isMerge ? DRAWN_MERGE_WORDS.mergeUnanswered : refusalWords(502, undefined, what), 502);
}

export const studioDrawnMerge: PageModule = {
  id: "studio-runs-drawn-merge",
  path: "/studio/runs/drawn-merge",
  methods: ["GET", "POST"],
  // The GOV.UK tree's alone (slice IS5d4; the Default twin is owed for 0.7.5). Opened with Runs as the open place, it names no place of
  // its own: the Runs place is IS5d1's page.
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await mergePost(req, res);
    else await mergeGet(req, res);
  },
};
