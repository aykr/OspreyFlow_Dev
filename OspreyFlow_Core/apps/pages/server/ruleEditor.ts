/**
 * The rule editor on a draft, step 1 (B6, RULE-ED; the owner's R113 of 6 December 2026; ADR-146 decision 3, Amendments 6 and 9):
 *
 *   GET|POST /rules?case={case}&draft={rule}&condition=new   add a condition on the rule's subject (radios: REQ-006), saving the draft
 *   GET|POST /rules?case={case}&draft={rule}&count=1         set the count in a time window, on a dated link the subject has
 *   GET|POST /rules?case={case}&draft={rule}&link=1          choose the one link's kind (part 2), then on to its own page:
 *   GET|POST /rules?case={case}&draft={rule}&link={kind}     linked, within_steps, on_hotlist or on_screening_list
 *   POST     /rules?case={case}&draft={rule}  act=…           remove a condition or the count; Preview; Test; Deploy
 *
 * Every save is the draft's own route (`PUT …/rules/{id}/draft`) with the frame and everything else the draft holds as saved; a
 * condition or a count is never sent unless the page's own checks pass, and a route's refusal of a blank is said at its field. Preview
 * on the last 90 days (`POST …/rules/preview`) runs the saved draft within the rule's one dataset (Amendment 9); Test (`POST
 * …/rules/{id}/test`) over its last 30 days, as the person testing; Deploy (`POST …/rules/{id}/make-live`) is offered only to a holder of
 * Deploy alert rules who did not write the draft, once it is tested, and the route refuses the writer whatever the page draws.
 *
 * **Access control is the Conduit's.** Each read and write is the person's (`conduit.ts`); who wrote the draft is the route's
 * `proposed_by`, compared with the person's own id (`GET /v1/me`) only to say what is offered. A draft never runs: the route keeps it
 * off every run (`test_a_saved_draft_keeps_its_rule_files_and_never_runs`), and the page and the list say so.
 */
import type { Request, Response } from "express";

import { v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import { identifier } from "./plainName.js";
import { ask, draftHref, draw, drawDraft, notFound, open, readDraft, readForm, unreadable } from "./ruleDraft.js";
import type { Settings } from "./ruleDraft.js";
import { DRAFT_WORDS, SEVERITIES, bodyOf, keptOf, problemOf } from "./views/ruleDraftWords.js";
import { RIGHT_NEEDED_WORDS, rightRequired } from "./views/rightNeededWords.js";
import type { Offer } from "./views/ruleDraftWords.js";
import {
  CONDITIONS_MAX,
  EDITOR_WORDS,
  TESTS,
  conditionOf,
  conditionWords,
  countOf,
  countWords,
  datedLinksOf,
  linkKindsFor,
  linkOf,
  cornersText,
  linkTypesOf,
  linkWords,
  placeLinksOf,
  propertiesOf,
  ownerAlone,
  refusedAt,
} from "./views/ruleEditorWords.js";
import type { DraftVersion, HeldRule } from "./views/ruleEditorWords.js";
import { RULES_PATH as RULES_BASE, rulesHref } from "./views/rulesWords.js";
import { basemapOf } from "./views/caseMapWords.js";

/** The case map's drawing words, said of an area (`modules/map/caseMapDraw.ts` reads them, `{n}` the corners so far). */
const AREA_DRAW_WORDS = {
  drawing: "Press the map to add each corner ({n} so far). At least three.",
  tooFew: "An area needs at least three different corners. {n} so far: add more, or cancel.",
  tooMany: "An area can have at most 64 corners. Finish, or undo a corner.",
  undone: "The last corner is removed ({n} so far).",
  cancelled: "Drawing cancelled. The corners box is as it was.",
  finished: "The area has {n} corners, written into the corners box. Name it, choose its link, and set the link.",
  max: "64",
} as const;
import { readPatterns } from "./views/watchesWords.js";
import { refusalWords } from "./views/studioWords.js";

type Fields = Record<string, unknown>;
const W = EDITOR_WORDS;

const conditionsOf = (sentence: Fields): Fields[] => (Array.isArray(sentence["conditions"]) ? (sentence["conditions"] as Fields[]) : []);
const countOfSentence = (sentence: Fields): Fields | undefined => {
  const f = sentence["frequency"];
  return typeof f === "object" && f !== null && (f as Fields)["kind"] === "count" ? (f as Fields) : undefined;
};

/** The person's id alone (`GET /v1/me`), as `whoIs` reads it. */
const whoIsId = async (conduit: Conduit): Promise<string | undefined> => (await whoIs(conduit)).id;

/** The person's id and rights, as the editor uses them to say what is offered (never a gate). */
async function whoIs(conduit: Conduit): Promise<{ id: string | undefined; rights: ReadonlySet<string> }> {
  const [me, rights] = await Promise.all([ask(conduit, { path: v1("me") }), ask(conduit, { path: v1("me", "rights") })]);
  const id = me?.status === 200 && typeof (me.json as Fields | null)?.["id"] === "string" ? ((me.json as Fields)["id"] as string) : undefined;
  const list = rights?.status === 200 ? (rights.json as Fields | null)?.["rights"] : undefined;
  return { id, rights: new Set(Array.isArray(list) ? (list.filter((r) => typeof r === "string") as string[]) : []) };
}

/**
 * The rule as one sentence, the compile route's own words (it reads no store), for a draft or for Write a new rule's choices as they
 * stand (the S4 review's S3). A refusal is said as the right it needs, never as a passing fault (M2); `undefined` when the route could
 * not say it, which its caller says in words.
 */
export async function sentenceSaid(conduit: Conduit, caseId: string, sentence: Fields): Promise<string | undefined> {
  const compiled = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "rules", "sentence", "compile"), json: sentence });
  const right = compiled === undefined ? undefined : rightRequired(compiled.status, compiled.json);
  if (right !== undefined) return RIGHT_NEEDED_WORDS.happened(right, W.sentenceDoing);
  const said = compiled?.status === 200 ? (compiled.json as Fields | null)?.["words"] : undefined;
  return typeof said === "string" && said !== "" ? said : undefined;
}

/** What the draft's page draws of the editor: its conditions and count in words, and which of Preview, Test and Deploy it offers. */
export async function editorParts(conduit: Conduit, caseId: string, ruleId: string, offer: Offer, version: DraftVersion, held: HeldRule): Promise<Fields> {
  const sentence = version.sentence;
  const subject = typeof sentence["subject"] === "string" ? sentence["subject"] : "";
  const conditions = conditionsOf(sentence).map((c, at) => ({ key: W.conditionKey(at + 1), words: conditionWords(c), at }));
  const count = countOfSentence(sentence);
  const relationship = typeof sentence["relationship"] === "object" && sentence["relationship"] !== null ? (sentence["relationship"] as Fields) : undefined;
  const who = await whoIs(conduit);
  const writer = who.id !== undefined && who.id === version.proposedBy;
  const mayDeploy = who.rights.has("deploy_rules");
  // FE13 (a), R208 (2): a private rule's owner makes it live alone while the draft keeps it private (no one else can read it); the
  // route still asks them Deploy alert rules and a tested draft.
  const alone = ownerAlone(held, version, who.id);
  const deploy = alone
    ? !mayDeploy ? { said: W.needsRight } : !version.tested ? { said: W.ownerUntested } : { offered: true, said: W.ownerDeploys }
    : writer ? { said: W.writer } : !mayDeploy ? { said: W.needsRight } : !version.tested ? { said: W.untested } : { offered: true };
  // The rule as one sentence: the compile route's own words (it reads no store); a sentence it cannot say is said so.
  const sentenceWords = version.patternId === undefined ? await sentenceSaid(conduit, caseId, sentence) : undefined;
  return {
    act: draftHref(caseId, ruleId),
    conditions,
    full: conditions.length >= CONDITIONS_MAX,
    addHref: `${draftHref(caseId, ruleId)}&condition=new`,
    count: count === undefined ? undefined : W.countKey,
    countWords: count === undefined ? undefined : countWords(count, offer.model, subject),
    countHref: `${draftHref(caseId, ruleId)}&count=1`,
    link: relationship === undefined ? undefined : W.linkKey,
    linkWords: relationship === undefined ? undefined : linkWords(relationship, offer.model, subject, offer.lists),
    linkHref: `${draftHref(caseId, ruleId)}&link=1`,
    tested: version.tested,
    deploy,
    sentence: version.patternId === undefined ? (sentenceWords ?? W.sentenceUnsaid) : undefined,
    // The S4 review's M3: the drawn pattern is the writer's own, which the query builder (at `investigate`) opens to no one else.
    showPattern: version.drawnPatternId === undefined || !writer || !who.rights.has("investigate") ? undefined : `/cases/patterns?case=${encodeURIComponent(caseId)}&pattern=${encodeURIComponent(version.drawnPatternId)}${version.patternVersion === undefined ? "" : `&version=${version.patternVersion}`}`,
  };
}

/** Saves the draft with `changes` to what it holds (its conditions or count), its frame as saved. */
async function save(conduit: Conduit, caseId: string, ruleId: string, datasetId: string, draft: { frame: Parameters<typeof bodyOf>[0]; version: DraftVersion }, changes: Fields) {
  const body = bodyOf(draft.frame, datasetId, { ...keptOf(draft.version.sentence), ...changes });
  return ask(conduit, { method: "PUT", path: v1("investigations", caseId, "rules", ruleId, "draft"), json: body });
}

interface Opened {
  settings: Settings;
  conduit: Conduit;
  ruleId: string;
  draft: NonNullable<Awaited<ReturnType<typeof readDraft>>>;
  offer: Offer;
  subject: string;
}

/** The draft and its dataset's offer, or `undefined` once the page's own answer is sent. */
async function opened(req: Request, res: Response, caseId: string): Promise<Opened | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const ruleId = identifier(req.query["draft"]);
  if (ruleId === undefined) return void notFound(res);
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return undefined;
  const draft = await readDraft(conduit, caseId, ruleId, res, settings);
  if (draft === undefined) return undefined;
  const form = await readForm(conduit, caseId, res, settings);
  if (form === undefined) return undefined;
  const offer = form.offers.find((o) => o.id === draft.datasetId);
  if (offer === undefined) return void notFound(res);
  return { settings, conduit, ruleId, draft, offer, subject: draft.frame.subject };
}

const field = (req: Request, name: string): string => {
  const value = typeof req.body === "object" && req.body !== null ? (req.body as Fields)[name] : undefined;
  return typeof value === "string" ? value : "";
};

/** After a save: back to the draft, saved; a refusal of a blank said at `at`'s field on the page drawn again; else the page's answers. */
async function afterSave(res: Response, o: Opened, caseId: string, sent: Awaited<ReturnType<typeof ask>>, redraw: (errors: Record<string, string>) => void): Promise<void> {
  if (sent === undefined || sent.status >= 500) return unreadable(res, o.settings, DRAFT_WORDS.notSaved);
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (sent.status === 200) return void res.redirect(303, `${draftHref(caseId, o.ruleId)}&done=saved`);
  if (sent.status === 403) return draw(res, 403, { kind: "refused", message: DRAFT_WORDS.level, back: rulesHref(caseId) });
  const refused = sent.status === 422 ? refusedAt(sent.json) : undefined;
  if (refused !== undefined && refused.field !== "") return redraw({ [refused.field]: refused.words });
  if (sent.status === 409) return void res.redirect(303, `${draftHref(caseId, o.ruleId)}&problem=${problemOf(409, sent.json) === "privateShared" ? "privateShared" : "changeRefused"}`);
  if (sent.status >= 400 && sent.status < 500) return notFound(res);
  return unreadable(res, o.settings, DRAFT_WORDS.notSaved);
}

/** `GET|POST …&draft=…&condition=new`. */
export async function conditionPage(req: Request, res: Response, caseId: string): Promise<void> {
  if (req.query["condition"] !== "new") return notFound(res);
  const o = await opened(req, res, caseId);
  if (o === undefined) return;
  const properties = propertiesOf(o.offer.model, o.subject);
  const typed = { property: field(req, "property"), test: field(req, "test"), value: field(req, "value") };
  const full = conditionsOf(o.draft.version.sentence).length >= CONDITIONS_MAX;
  const page = (status: number, errors?: Record<string, string>): void =>
    draw(res, status, {
      kind: "condition",
      title: W.conditionTitle,
      lede: W.conditionLede(o.subject),
      action: `${draftHref(caseId, o.ruleId)}&condition=new`,
      back: draftHref(caseId, o.ruleId),
      full,
      nothing: properties.length === 0 ? W.noProperties(o.subject) : undefined,
      properties: properties.map((p) => ({ value: p.name, label: p.name.replace(/_/g, " "), checked: p.name === typed.property })),
      tests: TESTS.map((t) => ({ value: t.value, label: t.label, checked: t.value === typed.test })),
      value: typed.value,
      errors,
    });
  if (req.method !== "POST") return page(200);
  if (full) return page(400, { property: W.errors.full });
  const made = conditionOf(typed, o.subject, properties);
  if ("errors" in made) return page(400, made.errors);
  const sent = await save(o.conduit, caseId, o.ruleId, o.draft.datasetId, o.draft, { conditions: [...conditionsOf(o.draft.version.sentence), made.condition] });
  return afterSave(res, o, caseId, sent, (errors) => page(400, errors));
}

/** `GET|POST …&draft=…&count=1`. */
export async function countPage(req: Request, res: Response, caseId: string): Promise<void> {
  if (req.query["count"] !== "1") return notFound(res);
  const o = await opened(req, res, caseId);
  if (o === undefined) return;
  const links = datedLinksOf(o.offer.model, o.subject);
  const saved = countOfSentence(o.draft.version.sentence);
  const posted = req.method === "POST";
  const typed = posted
    ? { link: field(req, "link"), atLeast: field(req, "at_least"), days: field(req, "days") }
    : { link: typeof saved?.["link_type"] === "string" ? saved["link_type"] : "", atLeast: saved ? String(saved["at_least"]) : "", days: saved ? String(saved["within_days"]) : "" };
  const page = (status: number, errors?: Record<string, string>): void =>
    draw(res, status, {
      kind: "count",
      title: W.countTitle,
      lede: W.countLede(o.subject),
      action: `${draftHref(caseId, o.ruleId)}&count=1`,
      back: draftHref(caseId, o.ruleId),
      nothing: links.length === 0 ? W.noDatedLinks(o.subject) : undefined,
      links: links.map((l) => ({ value: l.name, label: l.label, checked: l.name === typed.link })),
      atLeast: typed.atLeast,
      days: typed.days,
      errors,
    });
  if (!posted) return page(200);
  const made = countOf(typed, links);
  if ("errors" in made) return page(400, made.errors);
  const sent = await save(o.conduit, caseId, o.ruleId, o.draft.datasetId, o.draft, { frequency: made.frequency });
  return afterSave(res, o, caseId, sent, (errors) => page(400, errors));
}

/** A saved pattern's name and its drawing in words, as the person's own patterns list holds it (`GET …/patterns`, the route's owner
 * filter); `undefined` when it cannot be read or is not theirs. With a pinned `version` (the M-R1 review's M1), that version alone
 * (`GET …/patterns/{id}?version=N`, the same owner filter): never the list's latest, which is not what Test and Deploy run. */
export async function patternName(conduit: Conduit, caseId: string, patternId: string, version?: number): Promise<{ name: string; drawn?: string } | undefined> {
  if (version !== undefined) {
    const read = await ask(conduit, { path: v1("investigations", caseId, "patterns", patternId), query: { version: String(version) } });
    const body = read?.status === 200 ? (read.json as Fields | null) : undefined;
    if (body?.["pattern_id"] !== patternId || body["version"] !== version || typeof body["name"] !== "string") return undefined;
    return { name: body["name"], drawn: drawingOf({ patterns: [body] }, patternId) };
  }
  const listed = await ask(conduit, { path: v1("investigations", caseId, "patterns") });
  const patterns = listed?.status === 200 ? readPatterns(listed.json) : undefined;
  const found = patterns?.find((p) => p.id === patternId);
  return found === undefined ? undefined : { name: found.name, drawn: drawingOf(listed?.json, patternId) };
}

/** A type as a sentence says it: `CALLED` is "called", `KEEPER_OF` "keeper of". */
const linkName = (type: string): string => type.replace(/_/g, " ").toLowerCase();

/**
 * A saved pattern's drawing in words (the prototype's step 4; the S4 review's S3): its items by type, and each link by its type and
 * direction, a chain followed as far as it goes, "Person ─ called → Phone ← uses ─ Person"; another part after a semicolon. An item
 * with no type is "anything". `undefined` when the list holds no definition for it.
 */
export function drawingOf(body: unknown, patternId: string): string | undefined {
  const list = (body as { patterns?: unknown } | null)?.patterns;
  if (!Array.isArray(list)) return undefined;
  const found = list.find((p) => (p as Fields)?.["pattern_id"] === patternId) as Fields | undefined;
  const definition = found?.["definition"] as { nodes?: unknown; edges?: unknown } | undefined;
  if (!Array.isArray(definition?.nodes) || !Array.isArray(definition?.edges) || definition.nodes.length === 0) return undefined;
  const typeOf = new Map((definition.nodes as Fields[]).map((n) => [String(n["var"]), typeof n["entity_type"] === "string" && n["entity_type"] !== "" ? n["entity_type"] : "anything"]));
  const name = (v: string): string => typeOf.get(v) ?? "anything";
  const parts: string[] = [];
  const shown = new Set<string>();
  let part = "";
  let last: string | undefined;
  for (const e of definition.edges as Fields[]) {
    const [from, to, type] = [String(e["from_var"]), String(e["to_var"]), linkName(String(e["edge_type"]))];
    if (last === from) {
      part += ` ─ ${type} → ${name(to)}`;
      last = to;
    } else if (last === to) {
      part += ` ← ${type} ─ ${name(from)}`;
      last = from;
    } else {
      if (part !== "") parts.push(part);
      part = `${name(from)} ─ ${type} → ${name(to)}`;
      last = to;
    }
    shown.add(from).add(to);
  }
  if (part !== "") parts.push(part);
  for (const v of typeOf.keys()) if (!shown.has(v)) parts.push(name(v));
  return parts.join("; ");
}

/** `GET|POST /rules?case=…&new=pattern`: a rule over several items, from one of the writer's own saved patterns (part 5). */
export async function patternNewPage(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  const form = await readForm(conduit, caseId, res, settings);
  if (form === undefined) return;
  const listed = await ask(conduit, { path: v1("investigations", caseId, "patterns") });
  if (listed?.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  const patterns = listed?.status === 200 ? readPatterns(listed.json) : undefined;
  if (patterns === undefined) return unreadable(res, settings);
  const posted = req.method === "POST";
  const typed = {
    name: posted ? field(req, "name").trim() : "",
    patternId: posted ? field(req, "pattern_id") : "",
    dataset: posted ? field(req, "dataset") : "",
    // The pages review's S4: Medium chosen already, as the rule frame's severity is.
    severity: posted ? field(req, "severity") : "medium",
  };
  // R109 (Amendment 8): the case's one dataset without asking; with several, only the case's own, as the route offers them.
  const only = form.offers.length === 1 ? form.offers[0] : undefined;
  const page = (status: number, errors?: Record<string, string>): void =>
    draw(res, status, {
      kind: "pattern-new",
      title: W.patternTitle,
      action: `${RULES_BASE}?case=${encodeURIComponent(caseId)}&new=pattern`,
      back: rulesHref(caseId),
      drawHref: `/cases/patterns?case=${encodeURIComponent(caseId)}`,
      name: typed.name,
      // The prototype's step 4: each pattern with its drawing in words (the S4 review's S3).
      patterns: patterns.map((p) => ({ value: p.id, label: p.name, hint: drawingOf(listed?.json, p.id), checked: p.id === typed.patternId })),
      // The prototype's step 4 lists severity High, Medium, Low (the S4 review's S3).
      severities: [...SEVERITIES].reverse().map((s) => ({ value: s.value, label: s.label, checked: s.value === typed.severity })),
      datasets: only === undefined ? form.offers.map((o) => ({ value: o.id, label: o.name, checked: o.id === typed.dataset })) : undefined,
      watches: only === undefined ? undefined : only.name,
      errors,
    });
  if (!posted) return page(200);
  const errors: Record<string, string> = {};
  if (typed.name === "" || typed.name.length > 120) errors["name"] = W.errors.patternName;
  if (!patterns.some((p) => p.id === typed.patternId)) errors["pattern_id"] = W.errors.pattern;
  if (!SEVERITIES.some((s) => s.value === typed.severity)) errors["severity"] = W.errors.severity;
  const dataset = only ?? form.offers.find((o) => o.id === typed.dataset);
  if (dataset === undefined) errors["dataset"] = W.errors.dataset;
  if (Object.keys(errors).length > 0 || dataset === undefined) return page(400, errors);
  const sent = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "rules", "drafts", "pattern"), json: { name: typed.name, dataset_id: dataset.id, pattern_id: typed.patternId, severity: typed.severity } });
  if (sent === undefined || sent.status >= 500) return unreadable(res, settings, DRAFT_WORDS.notSaved);
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (sent.status === 200 || sent.status === 201) {
    const id = identifier((sent.json as Fields | null)?.["id"]);
    if (id === undefined) return unreadable(res, settings, DRAFT_WORDS.notSaved);
    return void res.redirect(303, `${draftHref(caseId, id)}&done=saved`);
  }
  if (sent.status === 403) return draw(res, 403, { kind: "refused", message: DRAFT_WORDS.level, back: rulesHref(caseId) });
  if (sent.status === 404 && (sent.json as Fields | null)?.["error"] === "pattern_not_found") return page(400, { pattern_id: W.errors.pattern });
  if (sent.status >= 400 && sent.status < 500) return notFound(res);
  return unreadable(res, settings, DRAFT_WORDS.notSaved);
}

/** `GET|POST …&draft=…&link=1` (the kind, then on to its page) and `…&link={kind}` (its fields, saving the draft with it). */
export async function linkPage(req: Request, res: Response, caseId: string): Promise<void> {
  const asked = req.query["link"];
  const o = await opened(req, res, caseId);
  if (o === undefined) return;
  const kinds = linkKindsFor(o.subject, o.offer.model);
  const back = draftHref(caseId, o.ruleId);
  if (asked === "1") {
    const chosen = field(req, "kind");
    const page = (status: number, errors?: Record<string, string>): void =>
      draw(res, status, { kind: "link", title: W.linkTitle, lede: W.linkLede(o.subject), action: `${back}&link=1`, back, kinds: kinds.map((k) => ({ ...k, checked: k.value === chosen })), errors });
    if (req.method !== "POST") return page(200);
    if (!kinds.some((k) => k.value === chosen)) return page(400, { kind: W.errors.kind });
    return void res.redirect(303, `${back}&link=${chosen}`);
  }
  const kind = kinds.find((k) => k.value === asked)?.value;
  if (kind === undefined) return notFound(res);
  // A page opened again shows the link as saved, where it is of this kind (an area's corners above all: they are typed).
  const saved = o.draft.version.sentence["relationship"] as Fields | null | undefined;
  const mine = req.method !== "POST" && saved?.["kind"] === kind ? saved : undefined;
  const area = (mine?.["area"] ?? {}) as Fields;
  const typed: Record<string, string> =
    mine !== undefined
      ? { link_type: String(mine["link_type"] ?? ""), other_type: String(mine["other_type"] ?? ""), steps: String(mine["steps"] ?? ""), list_id: String(mine["list_id"] ?? ""), area_name: String(area["name"] ?? ""), corners: cornersText(area["points"]) }
      : { link_type: field(req, "link_type"), other_type: field(req, "other_type"), steps: field(req, "steps"), list_id: field(req, "list_id"), area_name: field(req, "area_name"), corners: field(req, "corners") };
  // The pages review's S8: a single choice is chosen already (still a radio, REQ-006).
  const radios = (list: { value: string; label: string }[], name: string) => list.map((x) => ({ ...x, checked: x.value === typed[name] || (list.length === 1 && typed[name] === "") }));
  const links = kind === "at_location" ? placeLinksOf(o.offer.model, o.subject) : linkTypesOf(o.offer.model, o.subject);
  const screening = o.offer.lists.filter((l) => l.kind === "screening");
  const first: Record<string, string> = { linked: "link_type", at_location: "corners", within_steps: "other_type", on_hotlist: "", on_screening_list: "list_id" };
  let areaMap: Record<string, unknown> | undefined;
  const page = (status: number, errors?: Record<string, string>): void =>
    draw(res, status, {
      areaMap: areaMap === undefined ? undefined : JSON.stringify(areaMap).replace(/</g, "\\u003c"),
      kind: "link-detail",
      linkKind: kind,
      title: { linked: W.linkTypeTitle, at_location: W.areaTitle, within_steps: W.stepsTitle, on_hotlist: W.hotlistTitle, on_screening_list: W.screeningTitle }[kind],
      lede: kind === "on_hotlist" ? W.hotlistLede(o.subject) : W.linkLede(o.subject),
      action: `${back}&link=${kind}`,
      back,
      areaName: typed["area_name"],
      corners: typed["corners"],
      nothing: (kind === "linked" || kind === "at_location") && links.length === 0 ? W.noLinkTypes(o.subject) : kind === "on_screening_list" && screening.length === 0 ? W.noScreeningLists : undefined,
      linkTypes: radios(links.map((l) => ({ value: l.name, label: l.label })), "link_type"),
      otherTypes: radios(o.offer.model.types.map((t) => ({ value: t.name, label: t.name })), "other_type"),
      steps: radios(["1", "2", "3", "4"].map((n) => ({ value: n, label: n })), "steps"),
      lists: radios(screening.map((l) => ({ value: l.id, label: l.name })), "list_id"),
      errors,
    });
  if (req.method !== "POST" || kind === "at_location") {
    // With scripts on, the area is drawn on the deployment's own local basemap (the case map's); with scripts off, the box does it all.
    if (kind === "at_location") {
      const providers = await ask(o.conduit, { path: v1("map", "providers") });
      if (providers?.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
      areaMap = {
        page: "rule-area",
        basemap: providers?.status === 200 ? basemapOf(providers.json) : null,
        worker: (res.locals["assetIfBuilt"] as (name: string) => string)("modules/map/worker.js"),
        words: W.mapWords,
        draw: { words: AREA_DRAW_WORDS },
      };
    }
    if (req.method !== "POST") return page(200);
  }
  const made = linkOf(kind, typed, o.offer.model, o.subject, o.offer.lists);
  if ("errors" in made) return page(400, made.errors);
  const sent = await save(o.conduit, caseId, o.ruleId, o.draft.datasetId, o.draft, { relationship: made.relationship });
  // The route's refusal of the link is said at the page's first field (or above the button, for a hotlist).
  return afterSave(res, o, caseId, sent, (errors) => page(400, { [first[kind] || "relationship"]: Object.values(errors)[0] ?? "" }));
}

/** `POST …&draft=…` with `act`: remove a condition or the count, Preview, Test, Deploy. */
export async function editorAct(req: Request, res: Response, caseId: string): Promise<void> {
  const act = field(req, "act");
  const o = await opened(req, res, caseId);
  if (o === undefined) return;
  const sentence = o.draft.version.sentence;
  const removing = /^remove-condition-(\d)$/.exec(act);
  if (removing !== null) {
    const at = Number(removing[1]);
    const conditions = conditionsOf(sentence);
    if (at >= conditions.length) return notFound(res);
    const sent = await save(o.conduit, caseId, o.ruleId, o.draft.datasetId, o.draft, { conditions: conditions.filter((_, i) => i !== at) });
    return afterSave(res, o, caseId, sent, () => void res.redirect(303, draftHref(caseId, o.ruleId)));
  }
  if (act === "remove-link") {
    const sent = await save(o.conduit, caseId, o.ruleId, o.draft.datasetId, o.draft, { relationship: null });
    return afterSave(res, o, caseId, sent, () => void res.redirect(303, draftHref(caseId, o.ruleId)));
  }
  if (act === "remove-count") {
    const sent = await save(o.conduit, caseId, o.ruleId, o.draft.datasetId, o.draft, { frequency: null });
    return afterSave(res, o, caseId, sent, () => void res.redirect(303, draftHref(caseId, o.ruleId)));
  }
  if (act === "preview" && o.draft.version.patternId !== undefined) return notFound(res); // a pattern has no preview over a period
  if (act === "preview") {
    // Amendment 9: within the rule's one dataset, the saved draft's sentence.
    const sent = await ask(o.conduit, { method: "POST", path: v1("investigations", caseId, "rules", "preview"), json: { sentence, dataset_id: o.draft.datasetId } });
    if (sent?.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
    const n = sent?.status === 200 ? (sent.json as Fields | null)?.["would_raise"] : undefined;
    const tooMany = sent?.status === 422 && JSON.stringify(sent.json ?? "").includes("limit_exceeded");
    const refused = sent?.status === 422 ? refusedAt(sent.json) : undefined;
    const said = typeof n === "number" ? W.previewed(n, o.offer.name) : tooMany ? W.previewTooMany : refused !== undefined ? refused.words : W.previewFailed;
    return drawDraft(req, res, caseId, o.ruleId, typeof n === "number" ? 200 : 502, { result: said });
  }
  if (act === "test") {
    const sent = await ask(o.conduit, { method: "POST", path: v1("investigations", caseId, "rules", o.ruleId, "test") });
    if (sent?.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
    const answer = sent?.status === 200 ? (sent.json as Fields | null) : undefined;
    const n = answer?.["would_raise"];
    // The pages review's S3: a refusal in words (a pattern over its cap: never counted in part) is said as itself, never "try again".
    const refusal = sent?.status === 409 ? (sent.json as Fields | null)?.["message"] : undefined;
    if (typeof refusal === "string") return drawDraft(req, res, caseId, o.ruleId, 409, { result: refusal });
    if (typeof n !== "number") return drawDraft(req, res, caseId, o.ruleId, 502, { result: W.testFailed });
    // The pages review's M3: a pattern is matched now, so its result is the match's own words; a sentence's, over its 30 days.
    const words = answer?.["words"];
    const pattern = o.draft.version.patternId !== undefined;
    return drawDraft(req, res, caseId, o.ruleId, 200, { result: pattern ? (typeof words === "string" && words !== "" ? words : W.patternMatches(n)) : W.tested(n) });
  }
  if (act === "deploy") {
    const sent = await ask(o.conduit, { method: "POST", path: v1("investigations", caseId, "rules", o.ruleId, "make-live") });
    if (sent?.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
    if (sent?.status === 200) {
      // The live rule as the route answers it: private, its alerts are its owner's alone (FE13 (a)), never the case's queue.
      const alone = ownerAlone(o.draft.held, o.draft.version, await whoIsId(o.conduit));
      return draw(res, 200, { kind: "deployed", title: W.deployedTitle, said: alone ? W.deployedPrivate(o.draft.frame.name) : W.deployed(o.draft.frame.name), href: rulesHref(caseId) });
    }
    if (sent !== undefined && (sent.status === 409 || sent.status === 403)) {
      const error = (sent.json as Fields | null)?.["error"];
      const said = sent.status !== 409 ? W.deployRefused : error === "rule_writer_cannot_deploy" ? W.writer : error === "private_rule_cannot_be_shared" ? DRAFT_WORDS.problems["privateShared"] : W.deployRefused;
      return drawDraft(req, res, caseId, o.ruleId, sent.status, { result: said });
    }
    if (sent !== undefined && sent.status >= 400 && sent.status < 500) return notFound(res);
    return unreadable(res, o.settings, W.deployFailed);
  }
  return notFound(res);
}
