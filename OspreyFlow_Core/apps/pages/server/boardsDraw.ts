/**
 * Drawing on a board by form, the GOV.UK tree's boards page (slice GG4d; ADR-143 C7 and decisions 4 and 5; ADR-152 decisions 5, 6 and 12;
 * FUNCTIONS row `drawing-boards`; scenario BD32 onward). A scripts-off page has no drag, so these forms are the whole of drawing here, and
 * the keyboard route GG4e's module will name. Every proposal (a) of GG4d's draft:
 *
 *   GET  /cases/boards?case=<id>&board=<id>&add=item                the case's node types as links (the board's own `node_types`)
 *   GET  /cases/boards?case=<id>&board=<id>&add=item&type=<type>    the type's form, with its required properties (`GET /v1/ontology`)
 *   GET  /cases/boards?case=<id>&board=<id>&add=link                the link form (the board's `link_types`, its items as the ends)
 *   GET  …&add=link&source=<item>&target=<item>                     the same, both ends chosen (slice GG4e2: the board module's link
 *                                                                   handle and its keys hand over here; nothing is sent until the form is)
 *   GET  /cases/boards?case=<id>&board=<id>&change=<item id>        the change form of one of the reader's own items
 *   GET  /cases/boards?case=<id>&board=<id>&withdraw=<item id>      the page that asks before a withdrawal
 *   POST /cases/boards?case=<id>&board=<id>   action=add-item      `POST .../boards/{board_id}/items`
 *   POST /cases/boards?case=<id>&board=<id>   action=draw-link     `POST .../boards/{board_id}/links`
 *   POST /cases/boards?case=<id>&board=<id>   action=change        `PATCH .../board-items/{item_id}`, only what changed
 *   POST /cases/boards?case=<id>&board=<id>   action=withdraw      `POST .../board-items/{item_id}/withdraw`
 *
 * Drawing is offered only when the opened board says `may_draw`; a change and a withdrawal only for the reader's own item by the React
 * editor's rule (`views/boardsWords.ts`, `boardView`). The route decides every write all the same: this page checks no right or level of
 * its own and filters nothing after an answer (rules 3 and 4). Each write's body is built here from the form's named fields, so the
 * anti-forgery token, and any field the form was not given, never reaches the Conduit (each model is `extra="forbid"`). A write that is
 * taken is one call, then `303` to the board, whose next view says what was done once, from the session (never the address). A refusal is
 * the page's own sentence (`BOARDS_WORDS.refusals`) in the GOV.UK error summary above the form, drawn again from one read of the board (and
 * of the ontology, for an item) with the words typed kept; the write is never sent twice. No source document is offered and no source note
 * shown: the change form's note starts empty and keeps the item's own unless one is typed.
 */
import type { Request, Response } from "express";

import { v1 } from "./conduit.js";
import type { Call, Reply } from "./conduit.js";
import { keepUndo } from "./boardsArrange.js";
import { BOARDS_WORDS, addTypeHref, boardHref, boardsHref, cannotView, nextPlace, placeOf } from "./views/boardsWords.js";
import type { BoardView, DrawView, OwnItem, Position } from "./views/boardsWords.js";

declare module "express-session" {
  interface SessionData {
    /** What a drawing write did, for the board it was done on to say once at its next view (slice GG4d). */
    boardSaid?: { board: string; words: string; more?: string[]; list?: { label: string; why: string }[] };
    /** The withdrawals asked about and not yet made, board by board (a person may hold confirmation pages open on two items, or on two
     * boards): each item's name by its id, and the names of the links their reads showed. What the banner after each names. */
    withdrawing?: Record<string, { items: Record<string, string>; links: Record<string, string> }>;
  }
}

/** What the page and the board's own route answer, given by `boards.ts`. */
export interface DrawContext {
  req: Request;
  res: Response;
  caseId: string;
  boardId: string;
  ask: (call: Call) => Promise<Reply | undefined>;
  /** The board read and drawn as a view; `undefined` when the page has already answered (a 404, a 502, an ended session). */
  read: () => Promise<BoardView | undefined>;
  render: (title: string, view: unknown, status?: number) => void;
  notFound: () => void;
  unreadable: (status?: number) => void;
  ended: () => void;
}

export type Drawing = { kind: "add"; at?: Position } | { kind: "add-type"; type: string; at?: Position } | { kind: "link"; source?: string; target?: string } | { kind: "same-as" } | { kind: "change"; item: string } | { kind: "withdraw"; item: string };

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");

/** The drawing page a board's address asks for: `null` for none (the board itself, or GG4c's delete), `undefined` for an address that is
 * none of this page's (two pages' values at once, a value repeated or not plain, a `type` without `add=item`). */
export function drawingAsked(query: Request["query"]): Drawing | null | undefined {
  const { add, type, change, withdraw, source, target, x, y } = query;
  const asked = [add, change, withdraw, query["delete"]].filter((value) => value !== undefined).length;
  if (asked > 1) return undefined;
  // FE3 (R94): the place a double-click on the board chose, only with `add=item`, both given once, each a fraction of the board.
  let at: Position | undefined;
  if (x !== undefined || y !== undefined) {
    at = add === "item" && typeof x === "string" && typeof y === "string" ? placeOf(x, y) : undefined;
    if (at === undefined) return undefined;
    // Kept where a box is whole on the board (0.05 to 0.95), as the module's double-click and Arrange keep it (the FE3 review's S3).
    const whole = (n: number): number => Math.min(0.95, Math.max(0.05, n));
    at = { x: whole(at.x), y: whole(at.y) };
  }
  const placed = at === undefined ? {} : { at };
  // GG4e2: the link form's two ends, chosen by the board module; only with `add=link`, each once and plain.
  if ((source !== undefined || target !== undefined) && add !== "link") return undefined;
  for (const end of [source, target]) if (end !== undefined && !plain(end)) return undefined;
  if (add !== undefined) {
    if (add === "item") return type === undefined ? { kind: "add", ...placed } : plain(type) ? { kind: "add-type", type, ...placed } : undefined;
    // FC8 part 2: *Same as…*, two of the board's items (`POST …/boards/{board}/same-as`).
    if (add === "same-as") return type === undefined ? { kind: "same-as" } : undefined;
    if (add !== "link" || type !== undefined) return undefined;
    return { kind: "link", ...(typeof source === "string" ? { source } : {}), ...(typeof target === "string" ? { target } : {}) };
  }
  if (type !== undefined) return undefined;
  if (change !== undefined) return plain(change) ? { kind: "change", item: change } : undefined;
  if (withdraw !== undefined) return plain(withdraw) ? { kind: "withdraw", item: withdraw } : undefined;
  return null;
}

export const DRAW_ACTIONS: readonly string[] = ["add-item", "draw-link", "same-as", "change", "withdraw"];

// ------------------------------------------------------------------------------------------------ the ontology

interface Property {
  name: string;
  values: string[] | undefined;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && (value as unknown[]).every((v) => typeof v === "string");

/** The required properties of `type` in `GET /v1/ontology`'s answer, as the React form takes them; `undefined` when it is not that answer. */
export function requiredOf(body: unknown, type: string): Property[] | undefined {
  if (!isObject(body) || !Array.isArray(body["entity_types"])) return undefined;
  let found: Property[] = [];
  for (const entity of body["entity_types"] as unknown[]) {
    if (!isObject(entity) || typeof entity["name"] !== "string" || !Array.isArray(entity["properties"])) return undefined;
    const props: Property[] = [];
    for (const p of entity["properties"] as unknown[]) {
      if (!isObject(p) || typeof p["name"] !== "string" || typeof p["type"] !== "string") return undefined;
      if (p["values"] !== undefined && p["values"] !== null && !isTexts(p["values"])) return undefined;
      if (p["required"] === true) props.push({ name: p["name"], values: p["type"] === "enum" && isTexts(p["values"]) ? p["values"] : undefined });
    }
    if (entity["name"] === type) found = props;
  }
  return found;
}

const inWords = (name: string): string => {
  const said = name.replaceAll("_", " ");
  return said.charAt(0).toUpperCase() + said.slice(1);
};

// ------------------------------------------------------------------------------------------------ the forms, as the template draws them

interface Option {
  value: string;
  text: string;
  selected: boolean;
}
export type Field =
  | { kind: "text"; id: string; name: string; label: string; value: string; error: string | undefined }
  | { kind: "textarea"; id: string; name: string; label: string; hint: string; value: string; error: string | undefined }
  | { kind: "select"; id: string; name: string; label: string; options: Option[]; error: string | undefined }
  | { kind: "radios"; id: string; name: string; legend: string; options: { id: string; value: string; checked: boolean }[]; error: string | undefined }
  | { kind: "grades"; legend: string; error: string | undefined; selects: { id: string; name: string; label: string; options: Option[] }[] };

export interface Problem {
  /** The field the problem is about: its id is the summary's link. */
  field: string;
  text: string;
}

export interface DrawForm {
  kind: "draw-form";
  title: string;
  /** A line under the heading (FC8 part 2: what *Same as…* does to each item). */
  hint?: string;
  action: string;
  hidden: { name: string; value: string }[];
  fields: Field[];
  button: string;
  back: string;
  errors: { href: string; text: string }[];
}

export type Kept = Record<string, string | undefined>;
const PARTS = ["source", "intelligence", "handling"] as const;

/** The assertion's fields (decision 4): what it is called, its marking, its grade and its source note, each with its own problem. */
export function assertedFields(prefix: string, draw: DrawView, kept: Kept, markings: string[], problems: Problem[], labelText: string, noteHint: string): Field[] {
  const grades = draw.grades;
  const said = (field: string): string | undefined => problems.find((p) => p.field === field)?.text;
  return [
    { kind: "text", id: `${prefix}-label`, name: "label", label: labelText, value: kept["label"] ?? "", error: said("label") },
    {
      kind: "radios",
      id: `${prefix}-marking`,
      name: "marking",
      legend: BOARDS_WORDS.markingLegend,
      options: markings.map((m, i) => ({ id: i === 0 ? `${prefix}-marking` : `${prefix}-marking-${i + 1}`, value: m, checked: kept["marking"] === m })),
      error: said("marking"),
    },
    {
      kind: "grades",
      legend: BOARDS_WORDS.gradingLegend(grades?.scheme ?? ""),
      error: said("grade"),
      selects: PARTS.map((part) => ({
        id: `${prefix}-grade-${part}`,
        name: `grade.${part}`,
        label: BOARDS_WORDS.gradeParts[part],
        options: [{ value: "", text: BOARDS_WORDS.chooseGrade, selected: (kept[`grade.${part}`] ?? "") === "" }, ...(grades?.[part] ?? []).map((g) => ({ value: g, text: g, selected: kept[`grade.${part}`] === g }))],
      })),
    },
    { kind: "textarea", id: `${prefix}-note`, name: "source_note", label: BOARDS_WORDS.noteLabel, hint: noteHint, value: kept["source_note"] ?? "", error: said("note") },
  ];
}

const errorsOf = (prefix: string, problems: Problem[]): { href: string; text: string }[] =>
  problems.map((p) => ({ href: `#${p.field.startsWith("#") ? p.field.slice(1) : `${prefix}-${p.field === "grade" ? "grade-source" : p.field.replace(".", "-")}`}`, text: p.text }));

/** An item's name missing or too long, said in the words its type takes (REQ-056: "Enter the person's name"), on the form of that type. */
const typedProblems = (problems: Problem[], type: string): Problem[] =>
  problems.map((p) => (p.field === "label" && p.text === BOARDS_WORDS.needsLabel ? { ...p, text: BOARDS_WORDS.needsTypedLabel(type) } : p));

function itemForm(ctx: DrawContext, draw: DrawView, type: string, required: Property[], kept: Kept, place: Position, problems: Problem[]): DrawForm {
  const said = (field: string): string | undefined => problems.find((p) => p.field === field)?.text;
  const [label, ...rest] = assertedFields("item", draw, kept, draw.markings, typedProblems(problems, type), BOARDS_WORDS.labelLabel(type), BOARDS_WORDS.noteHint);
  const properties: Field[] = required.map((p) =>
    p.values === undefined
      ? { kind: "text", id: `item-property-${p.name}`, name: `property.${p.name}`, label: inWords(p.name), value: kept[`property.${p.name}`] ?? "", error: said(`property.${p.name}`) }
      : {
          kind: "select",
          id: `item-property-${p.name}`,
          name: `property.${p.name}`,
          label: inWords(p.name),
          options: [{ value: "", text: BOARDS_WORDS.chooseGrade, selected: !kept[`property.${p.name}`] }, ...p.values.map((v) => ({ value: v, text: v, selected: kept[`property.${p.name}`] === v }))],
          error: said(`property.${p.name}`),
        },
  );
  return {
    kind: "draw-form",
    title: BOARDS_WORDS.newItemTitle(type),
    action: boardHref(ctx.caseId, ctx.boardId),
    hidden: [
      { name: "action", value: "add-item" },
      { name: "type", value: type },
      { name: "x", value: String(place.x) },
      { name: "y", value: String(place.y) },
      { name: "scheme", value: draw.grades?.scheme ?? "" },
      { name: "required", value: required.map((p) => p.name).join(",") },
    ],
    fields: [label as Field, ...properties, ...rest],
    button: BOARDS_WORDS.addButton,
    back: boardHref(ctx.caseId, ctx.boardId),
    errors: errorsOf("item", typedProblems(problems, type)),
  };
}

function linkForm(ctx: DrawContext, draw: DrawView, kept: Kept, problems: Problem[]): DrawForm {
  const said = (field: string): string | undefined => problems.find((p) => p.field === field)?.text;
  const end = (name: "source" | "target", label: string): Field => ({
    kind: "select",
    id: `link-${name}`,
    name,
    label,
    options: [{ value: "", text: BOARDS_WORDS.chooseGrade, selected: !kept[name] }, ...draw.ends.map((e) => ({ value: e.id, text: e.label, selected: kept[name] === e.id }))],
    error: said(name),
  });
  const [label, ...rest] = assertedFields("link", draw, kept, draw.markings, problems, BOARDS_WORDS.linkLabelLabel, BOARDS_WORDS.noteHint);
  return {
    kind: "draw-form",
    title: BOARDS_WORDS.linkTitle,
    action: boardHref(ctx.caseId, ctx.boardId),
    hidden: [{ name: "action", value: "draw-link" }, { name: "scheme", value: draw.grades?.scheme ?? "" }],
    fields: [
      { kind: "select", id: "link-type", name: "type", label: BOARDS_WORDS.linkTypeLabel, options: [{ value: "", text: BOARDS_WORDS.chooseGrade, selected: !kept["type"] }, ...draw.linkTypes.map((t) => ({ value: t, text: t, selected: kept["type"] === t }))], error: said("type") },
      // FC8 part 2: a new kind of link, the case's proposal, submitted for another person to check (R94).
      { kind: "text", id: "link-new_type_name", name: "new_type_name", label: BOARDS_WORDS.newTypeLabel, value: kept["new_type_name"] ?? "", error: said("new_type_name") },
      { kind: "textarea", id: "link-new_type_reason", name: "new_type_reason", label: BOARDS_WORDS.newTypeReasonLabel, hint: BOARDS_WORDS.newTypeReasonHint, value: kept["new_type_reason"] ?? "", error: said("new_type_reason") },
      end("source", BOARDS_WORDS.linkFromLabel),
      end("target", BOARDS_WORDS.linkToLabel),
      label as Field,
      ...rest,
    ],
    button: BOARDS_WORDS.linkButton,
    back: boardHref(ctx.caseId, ctx.boardId),
    errors: errorsOf("link", problems),
  };
}

/** *Same as…* (FC8 part 2; R94): two of the board's items, each id only in an option's value, submitted as the same. */
function sameAsForm(ctx: DrawContext, draw: DrawView, kept: Kept, problems: Problem[]): DrawForm {
  const said = (field: string): string | undefined => problems.find((p) => p.field === field)?.text;
  const one = (name: "a" | "b", label: string): Field => ({
    kind: "select",
    id: `same-as-${name}`,
    name,
    label,
    options: [{ value: "", text: BOARDS_WORDS.chooseGrade, selected: !kept[name] }, ...draw.ends.map((e) => ({ value: e.id, text: e.label, selected: kept[name] === e.id }))],
    error: said(name),
  });
  return {
    kind: "draw-form",
    title: BOARDS_WORDS.sameAsTitle,
    hint: BOARDS_WORDS.sameAsHint,
    action: boardHref(ctx.caseId, ctx.boardId),
    hidden: [{ name: "action", value: "same-as" }],
    fields: [one("a", BOARDS_WORDS.sameAsFirst), one("b", BOARDS_WORDS.sameAsSecond)],
    button: BOARDS_WORDS.sameAsButton,
    back: boardHref(ctx.caseId, ctx.boardId),
    errors: errorsOf("same-as", problems),
  };
}

function changeForm(ctx: DrawContext, draw: DrawView, own: OwnItem, kept: Kept, problems: Problem[]): DrawForm {
  // A marking is never lowered: only the board's markings at or above the item's own are offered (question 6 (a)). The board's list is
  // the scheme's order, lowest first, cut to the reader.
  const from = draw.markings.indexOf(own.marking);
  const markings = from === -1 ? [own.marking] : draw.markings.slice(from);
  return {
    kind: "draw-form",
    title: BOARDS_WORDS.changeTitle(own.label),
    action: boardHref(ctx.caseId, ctx.boardId),
    hidden: [
      { name: "action", value: "change" },
      { name: "item", value: own.itemId },
      { name: "scheme", value: draw.grades?.scheme ?? "" },
      { name: "was.label", value: own.label },
      { name: "was.marking", value: own.marking },
      ...PARTS.map((part) => ({ name: `was.${part}`, value: own.grading[part] })),
    ],
    fields: assertedFields("change", draw, kept, markings, typedProblems(problems, own.type), BOARDS_WORDS.labelLabel(own.type), BOARDS_WORDS.keepNoteHint),
    button: BOARDS_WORDS.changeButton,
    back: boardHref(ctx.caseId, ctx.boardId),
    errors: errorsOf("change", typedProblems(problems, own.type)),
  };
}

const ownKept = (own: OwnItem): Kept => ({ label: own.label, marking: own.marking, "grade.source": own.grading.source, "grade.intelligence": own.grading.intelligence, "grade.handling": own.grading.handling, source_note: "" });

// ------------------------------------------------------------------------------------------------ GET: the drawing pages

/** A drawing page of a board the page has read: offered only where the board says `may_draw`, and only for the reader's own item. */
export async function drawGet(ctx: DrawContext, view: BoardView, drawing: Drawing): Promise<void> {
  const draw = view.draw;
  if (draw === undefined) return ctx.notFound();
  const back = boardHref(ctx.caseId, ctx.boardId);
  if (drawing.kind === "add") {
    const where = drawing.at === undefined ? "" : `&x=${drawing.at.x}&y=${drawing.at.y}`;
    const types = draw.nodeTypes.map((type) => ({ text: type, href: `${addTypeHref(ctx.caseId, ctx.boardId, type)}${where}` }));
    return ctx.render(BOARDS_WORDS.chooseTypeTitle, { kind: "choose-type", types, back });
  }
  if (draw.grades === undefined) return ctx.unreadable();
  if (drawing.kind === "add-type") {
    if (!draw.nodeTypes.includes(drawing.type)) return ctx.notFound();
    const required = await requiredFor(ctx, drawing.type);
    if (required === undefined) return;
    const form = itemForm(ctx, draw, drawing.type, required, {}, drawing.at ?? nextPlace(draw.taken), []);
    return ctx.render(form.title, form);
  }
  if (drawing.kind === "link") {
    if (draw.linkHref === undefined) return ctx.notFound();
    // An end the board does not hold is left for the reader to choose, as if none were given.
    const onBoard = (id: string | undefined): id is string => id !== undefined && draw.ends.some((e) => e.id === id);
    const kept: Kept = { ...(onBoard(drawing.source) ? { source: drawing.source } : {}), ...(onBoard(drawing.target) ? { target: drawing.target } : {}) };
    const form = linkForm(ctx, draw, kept, []);
    return ctx.render(form.title, form);
  }
  if (drawing.kind === "same-as") {
    if (draw.sameAsHref === undefined) return ctx.notFound();
    const form = sameAsForm(ctx, draw, {}, []);
    return ctx.render(form.title, form);
  }
  const own = draw.mine.find((m) => m.itemId === drawing.item);
  if (own === undefined) return ctx.notFound();
  if (drawing.kind === "change") {
    const form = changeForm(ctx, draw, own, ownKept(own), []);
    return ctx.render(form.title, form);
  }
  // What the banner after it names: this item, and the links this read shows, by name, added to any already asked about on this board.
  // Another board's are left as they are.
  const board = `${ctx.caseId}\n${ctx.boardId}`;
  const before = ctx.req.session.withdrawing?.[board];
  ctx.req.session.withdrawing = {
    ...ctx.req.session.withdrawing,
    [board]: { items: { ...before?.items, [own.itemId]: own.label }, links: { ...before?.links, ...draw.linkNames } },
  };
  return ctx.render(BOARDS_WORDS.withdrawTitle(own.label), withdrawView(ctx, own, []));
}

function withdrawView(ctx: DrawContext, own: { itemId: string; label: string }, problems: Problem[]) {
  return {
    kind: "confirm-withdraw",
    title: BOARDS_WORDS.withdrawTitle(own.label),
    item: own.itemId,
    here: boardHref(ctx.caseId, ctx.boardId),
    errors: problems.map((p) => ({ href: "#withdraw-it", text: p.text })),
  };
}

/** The type's required properties, from one read of the ontology; `undefined` when the page has already answered that it cannot. */
async function requiredFor(ctx: DrawContext, type: string): Promise<Property[] | undefined> {
  const reply = await ctx.ask({ path: v1("ontology") });
  if (reply?.status === 401) {
    ctx.ended();
    return undefined;
  }
  const required = reply?.status === 200 ? requiredOf(reply.json, type) : undefined;
  if (required === undefined) ctx.unreadable();
  return required;
}

// ------------------------------------------------------------------------------------------------ POST: the writes

function field(body: unknown, name: string): string | undefined {
  if (!isObject(body)) return undefined;
  const value = body[name];
  return typeof value === "string" ? value : undefined;
}
const points = (text: string): number => [...text].length;

/** The problems with the assertion's fields that the page can see before sending (BD36); `change` checks only what was typed. */
function assertedProblems(kept: Kept, link: boolean, change: boolean): Problem[] {
  const found: Problem[] = [];
  const label = kept["label"] ?? "";
  if (!change || label !== kept["was.label"]) {
    if (label.trim() === "" || points(label) > 200) found.push({ field: "label", text: link ? BOARDS_WORDS.needsLinkLabel : BOARDS_WORDS.needsLabel });
  }
  if (!change && !kept["marking"]) found.push({ field: "marking", text: BOARDS_WORDS.needsMarking });
  if ((!change || PARTS.some((part) => kept[`grade.${part}`] !== undefined)) && PARTS.some((part) => !kept[`grade.${part}`])) found.push({ field: "grade", text: BOARDS_WORDS.needsGrade });
  const note = kept["source_note"] ?? "";
  if (!change && note.trim() === "") found.push({ field: "note", text: BOARDS_WORDS.needsNote });
  else if (points(note) > 2000) found.push({ field: "note", text: BOARDS_WORDS.noteTooLong });
  return found;
}

const gradeOf = (kept: Kept): { scheme: string; source: string; intelligence: string; handling: string } => ({
  scheme: kept["scheme"] ?? "",
  source: kept["grade.source"] ?? "",
  intelligence: kept["grade.intelligence"] ?? "",
  handling: kept["grade.handling"] ?? "",
});

/** `DrawnItemInput`, built from the form's named fields: nothing else of the form goes on. */
const itemBody = (kept: Kept, type: string, properties: Record<string, string>, place: Position) => ({
  type,
  label: kept["label"] ?? "",
  marking: kept["marking"] ?? "",
  grading: gradeOf(kept),
  source_note: kept["source_note"] ?? "",
  properties,
  x: place.x,
  y: place.y,
});

/** `DrawnLinkInput`, built from the form's named fields. */
const linkBody = (kept: Kept) => {
  // FC8 part 2: a new kind named is the link's type, and the route makes it the case's proposal (`new_type`).
  const newName = (kept["new_type_name"] ?? "").trim();
  return {
    type: newName !== "" ? newName : (kept["type"] ?? ""),
    source: kept["source"] ?? "",
    target: kept["target"] ?? "",
    label: kept["label"] ?? "",
    marking: kept["marking"] ?? "",
    grading: gradeOf(kept),
    source_note: kept["source_note"] ?? "",
    ...(newName !== "" ? { new_type: { name: newName, reason: (kept["new_type_reason"] ?? "").trim() } } : {}),
  };
};

/** The route's refusal (`{"error", "detail"}`, or FastAPI's list) as the page's own sentence and the field it is about. */
export function refusalOf(body: unknown): Problem {
  if (isObject(body) && typeof body["error"] === "string") {
    const code = body["error"];
    // FC8 part 2: a new kind's refusal is the proposal service's own words, written for the person (its name, its reason).
    if (code === "proposal_refused" && typeof body["detail"] === "string") return { field: "new_type_name", text: body["detail"] };
    const text = BOARDS_WORDS.refusals[code];
    if (text === undefined) return { field: "label", text: BOARDS_WORDS.refusedOther };
    const fieldOf: Record<string, string> = {
      not_a_marking: "marking",
      above_the_deployments_highest_marking: "marking",
      above_the_ceiling: "marking",
      above_your_clearance: "marking",
      marking_never_lowered: "marking",
      link_marking_kept: "marking",
      grading_scheme: "grade",
      no_source: "note",
      no_such_document: "note",
    };
    return { field: fieldOf[code] ?? "label", text };
  }
  if (isObject(body) && Array.isArray(body["detail"])) {
    const problems = body["detail"] as unknown[];
    const at = (loc: string[]): boolean => problems.some((p) => isObject(p) && JSON.stringify(p["loc"]) === JSON.stringify(loc));
    // A grade outside a built-in scheme never reaches the route: its request model refuses it first (`Grading._in_its_scheme`).
    if (at(["body", "grading"])) return { field: "grade", text: BOARDS_WORDS.refusals["grading_scheme"] as string };
    if (at(["body", "label"])) return { field: "label", text: BOARDS_WORDS.needsLabel };
    if (at(["body", "source_note"])) return { field: "note", text: BOARDS_WORDS.noteTooLong };
    if (problems.some((p) => isObject(p) && JSON.stringify(p["loc"]) === '["body"]' && typeof p["msg"] === "string" && p["msg"].includes("source note"))) return { field: "note", text: BOARDS_WORDS.needsNote };
  }
  return { field: "label", text: BOARDS_WORDS.refusedOther };
}

const codeOf = (body: unknown): unknown => (isObject(body) ? body["error"] : undefined);

/** What `Withdrawn` names (`nodes`, `links`, `pictures`, `watches_ended`), read strictly; `undefined` when it is not that. */
function withdrawnOf(body: unknown): { links: string[]; pictures: string[] } | undefined {
  if (!isObject(body) || !isTexts(body["nodes"]) || !isTexts(body["links"]) || !isTexts(body["pictures"])) return undefined;
  const ended = body["watches_ended"];
  if (typeof ended !== "number" || !Number.isInteger(ended) || ended < 0) return undefined;
  return { links: body["links"], pictures: body["pictures"] };
}

/** A withdrawal that was made is asked about no longer; a board with none still asked about keeps no names. */
function forgetAsked(req: Request, board: string, item: string): void {
  const asked = req.session.withdrawing?.[board];
  if (asked === undefined) return;
  delete asked.items[item];
  if (Object.keys(asked.items).length === 0) delete req.session.withdrawing?.[board];
}

/** A drawing write, from a form posted to the board's own address (`DRAW_ACTIONS`). */
export async function drawPost(ctx: DrawContext, action: string): Promise<void> {
  const body = ctx.req.body as unknown;
  const kept: Kept = {};
  for (const name of ["label", "marking", "grade.source", "grade.intelligence", "grade.handling", "source_note", "scheme", "type", "source", "target", "a", "b", "new_type_name", "new_type_reason", "was.label", "was.marking", "was.source", "was.intelligence", "was.handling"]) {
    const value = field(body, name);
    if (value !== undefined) kept[name] = value;
  }
  const properties: Record<string, string> = {};
  if (isObject(body)) for (const [name, value] of Object.entries(body)) if (name.startsWith("property.") && typeof value === "string" && value !== "") properties[name.slice(9)] = value;
  for (const [name, value] of Object.entries(properties)) kept[`property.${name}`] = value;
  const key = `${ctx.caseId}\n${ctx.boardId}`;
  const back = boardHref(ctx.caseId, ctx.boardId);
  /** The item being withdrawn, once the post names one: forgotten when its withdrawal is taken. */
  let withdrawn: string | undefined;

  let call: Call;
  let problems: Problem[];
  let redraw: (problems: Problem[], status: number) => Promise<void>;
  let said: (reply: Reply) => string;
  let wanted: number;
  if (action === "add-item") {
    const type = field(body, "type");
    const place = placeOf(field(body, "x"), field(body, "y"));
    if (!plain(type) || place === undefined) return ctx.notFound();
    problems = assertedProblems(kept, false, false);
    const required = (field(body, "required") ?? "").split(",").filter((name) => name !== "");
    const missing = required.filter((name) => !properties[name]);
    if (missing.length > 0) problems.push({ field: `property.${missing[0] as string}`, text: BOARDS_WORDS.needsProperty(type, missing) });
    call = { method: "POST", path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "items"), json: itemBody(kept, type, properties, place) };
    wanted = 201;
    said = () => BOARDS_WORDS.added(kept["label"] ?? "");
    redraw = async (found, status) => {
      const view = await ctx.read();
      if (view === undefined) return;
      if (view.draw === undefined || view.draw.grades === undefined) return view.draw === undefined ? ctx.notFound() : ctx.unreadable();
      // A type the board no longer offers is drawn with no property of its own: the refusal says why.
      const req = view.draw.nodeTypes.includes(type) ? await requiredFor(ctx, type) : [];
      if (req === undefined) return;
      const form = itemForm(ctx, view.draw, type, req, kept, place, found);
      ctx.render(`${BOARDS_WORDS.errorPrefix} ${form.title}`, form, status);
    };
  } else if (action === "draw-link") {
    problems = [];
    const newName = (kept["new_type_name"] ?? "").trim();
    if (newName !== "" && kept["type"]) problems.push({ field: "type", text: BOARDS_WORDS.typeOrNew });
    else if (newName !== "" && (kept["new_type_reason"] ?? "").trim() === "") problems.push({ field: "new_type_reason", text: BOARDS_WORDS.needsNewTypeReason });
    else if (newName === "" && !kept["type"]) problems.push({ field: "type", text: BOARDS_WORDS.needsLinkType });
    if (!plain(kept["source"]) || !plain(kept["target"])) problems.push({ field: "source", text: BOARDS_WORDS.needsEnds });
    else if (kept["source"] === kept["target"]) problems.push({ field: "target", text: BOARDS_WORDS.refusals["same_item"] as string });
    problems.push(...assertedProblems(kept, true, false));
    call = { method: "POST", path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "links"), json: linkBody(kept) };
    wanted = 201;
    said = () => BOARDS_WORDS.linked(kept["label"] ?? "");
    redraw = async (found, status) => {
      const view = await ctx.read();
      if (view === undefined) return;
      if (view.draw === undefined || view.draw.grades === undefined) return view.draw === undefined ? ctx.notFound() : ctx.unreadable();
      const form = linkForm(ctx, view.draw, kept, found.map((p) => (["label", "marking", "grade", "note", "type", "source", "target", "new_type_name", "new_type_reason"].includes(p.field) ? p : { ...p, field: "source" })));
      ctx.render(`${BOARDS_WORDS.errorPrefix} ${form.title}`, form, status);
    };
  } else if (action === "same-as") {
    problems = [];
    if (!plain(kept["a"]) || !plain(kept["b"])) problems.push({ field: "a", text: BOARDS_WORDS.needsSameAsItems });
    else if (kept["a"] === kept["b"]) problems.push({ field: "b", text: BOARDS_WORDS.sameAsTwice });
    call = { method: "POST", path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "same-as"), json: { a: kept["a"], b: kept["b"] } };
    wanted = 201;
    said = () => BOARDS_WORDS.sameAsSaid;
    redraw = async (found, status) => {
      const view = await ctx.read();
      if (view === undefined) return;
      if (view.draw === undefined || view.draw.sameAsHref === undefined) return ctx.notFound();
      const form = sameAsForm(ctx, view.draw, kept, found.map((p) => (["a", "b"].includes(p.field) ? p : { ...p, field: "a" })));
      ctx.render(`${BOARDS_WORDS.errorPrefix} ${form.title}`, form, status);
    };
  } else if (action === "change") {
    const item = field(body, "item");
    if (!plain(item)) return ctx.notFound();
    problems = assertedProblems(kept, false, true);
    // Only what changed goes (`DrawnItemEdit`: what is not given stays).
    const changed: Record<string, unknown> = {};
    if (kept["label"] !== undefined && kept["label"] !== kept["was.label"]) changed["label"] = kept["label"];
    if (kept["marking"] !== undefined && kept["marking"] !== "" && kept["marking"] !== kept["was.marking"]) changed["marking"] = kept["marking"];
    if (PARTS.some((part) => kept[`grade.${part}`] !== undefined && kept[`grade.${part}`] !== kept[`was.${part}`])) changed["grading"] = gradeOf(kept);
    if ((kept["source_note"] ?? "").trim() !== "") changed["source_note"] = kept["source_note"];
    if (problems.length === 0 && Object.keys(changed).length === 0) problems.push({ field: "label", text: BOARDS_WORDS.nothingChanged });
    call = { method: "PATCH", path: v1("investigations", ctx.caseId, "board-items", item), json: changed };
    wanted = 200;
    said = () => BOARDS_WORDS.changedSaid((changed["label"] as string | undefined) ?? kept["was.label"] ?? "");
    redraw = async (found, status) => {
      const view = await ctx.read();
      if (view === undefined) return;
      const own = view.draw?.mine.find((m) => m.itemId === item);
      if (view.draw === undefined || own === undefined) return ctx.notFound();
      if (view.draw.grades === undefined) return ctx.unreadable();
      const form = changeForm(ctx, view.draw, own, { ...ownKept(own), ...kept }, found);
      ctx.render(`${BOARDS_WORDS.errorPrefix} ${form.title}`, form, status);
    };
  } else {
    const item = field(body, "item");
    if (!plain(item)) return ctx.notFound();
    withdrawn = item;
    const asked = ctx.req.session.withdrawing?.[key];
    const label = asked?.items[item];
    // What was asked about this item, read now: a post with no confirmation of its own behind it names no link of another's.
    const known = asked !== undefined && label !== undefined ? { label, links: asked.links } : undefined;
    problems = [];
    call = { method: "POST", path: v1("investigations", ctx.caseId, "board-items", item, "withdraw") };
    wanted = 200;
    said = (reply) => {
      const label = known?.label ?? "The item";
      const gone = withdrawnOf(reply.json);
      // Read strictly: what the route names is said, every one (rule 2); an answer the page cannot read is said as such.
      if (gone === undefined) return `${label} withdrawn. What went with it could not be read just now: it is kept in the audit.`;
      const here = gone.links.flatMap((id) => (known?.links[id] !== undefined ? [known.links[id] as string] : []));
      return BOARDS_WORDS.withdrawnSaid(label, here, gone.links.length - here.length, gone.pictures.length > 0);
    };
    redraw = async (found, status) => {
      const view = await ctx.read();
      if (view === undefined) return;
      const own = view.draw?.mine.find((m) => m.itemId === item);
      if (own === undefined) return ctx.notFound();
      ctx.render(`${BOARDS_WORDS.errorPrefix} ${BOARDS_WORDS.withdrawTitle(own.label)}`, withdrawView(ctx, own, found), status);
    };
  }
  if (problems.length > 0) return redraw(problems, 422);

  const reply = await ctx.ask(call);
  if (reply === undefined) return ctx.unreadable();
  if (reply.status === 401) return ctx.ended();
  if (reply.status === 403) {
    // Someone else's board or item: told what they are told of one that is not there. The right or the level: the page's own words.
    const code = codeOf(reply.json);
    if (code === "not_the_boards_creator" || code === "not_your_item") return ctx.notFound();
    return ctx.render(BOARDS_WORDS.cannotDraw, cannotView(BOARDS_WORDS.cannotDraw, reply.json, boardsHref(ctx.caseId)), 403);
  }
  if (reply.status === 404) return ctx.notFound();
  if (reply.status === 409 || reply.status === 422) return redraw([refusalOf(reply.json)], reply.status);
  if (reply.status !== wanted) return ctx.unreadable();
  ctx.req.session.boardSaid = { board: key, words: said(reply) };
  // The owner's ruling (a) of 6 December: an Add is what Undo takes back next (its item, by the id the route made); any other write is
  // the last thing done, so an earlier Arrange or Add is no longer Undo's.
  const made = action === "add-item" && isObject(reply.json) ? reply.json["item_id"] : undefined;
  keepUndo(ctx, plain(made) ? { kind: "add", item: made, label: kept["label"] ?? "" } : undefined);
  if (withdrawn !== undefined) forgetAsked(ctx.req, key, withdrawn);
  ctx.res.redirect(303, back);
}
