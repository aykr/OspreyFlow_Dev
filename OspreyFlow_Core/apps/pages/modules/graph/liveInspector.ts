// The inspector on the live graph, the module's half (slice GG3d1; scenario IN; GG3d1 questions 3 to 9 (a)): the shared view model
// (`packages/glass-shared/src/inspector/inspectorView.ts`) drawn with `textContent` into the inspector's box, in the structure the
// server's template draws (`tree-govuk/inspector.njk`), so a reader sees the same words with scripts on and off.
//
// What it reads, each through the page service's `/v1` forwarder as the person (rules 3 and 4: the Conduit decides, nothing is
// filtered here): a selected link's history, its events a page at a time and its notes, once each when the link is selected; and who
// shares a selected item's contacts by one link type, only when that ask is pressed (question 5 (a)). **The latest selection wins**
// (decision 3): a new selection aborts the reads of the one before, and an answer that comes back for a selection no longer shown is
// dropped, never drawn over the new one. Nothing is kept between selections, so an answer is never served to another selection.
import { provenanceHref } from "../../server/views/itemProvenanceWords.js";
import { SELECTION_WORDS } from "./liveSelection.js";
import {
  CONTACTS_FIRST,
  INSPECTOR_WORDS,
  contactTypes,
  eventsNoun,
  inspectorAnswerOf,
  linkEventsOf,
  linkHistoryOf,
  linkInspection,
  linkNotesOf,
  nodeInspection,
  sharedContactsOf,
} from "@ospreyflow/glass-shared";
import { CHANGE_WORDS, initialDraft } from "@ospreyflow/glass-shared";
import { changeable, openChange } from "./liveLinkChange.js";
import type {
  ContactTypeLike,
  InspectorForm,
  ContactsAsk,
  InspectorAction,
  InspectorAnswer,
  InspectorEventPage,
  InspectorItem,
  InspectorLinkDetails,
  InspectorNodeDetails,
  InspectorPart,
  InspectorPlace,
  InspectorView,
} from "@ospreyflow/glass-shared";

/** The registry ids the inspector offers on the live page (rule 13), each proved in `test/govuk/keyboard/inspector.spec.ts`. */
export const OFFERED_INSPECTOR_ACTIONS = [
  "a-part-opens-and-folds-by-keyboard",
  "opening-change-this-link-opens-the-form",
  "lower-a-links-handling-with-a-confirmation-by-keyboard",
  "score-a-neighbourhoods-risk-by-keyboard",
  // FE4 (R97): the item's Expand and its Provenance, beside it.
  "expand-a-node-from-the-inspector-by-keyboard",
  "open-an-items-provenance-from-the-inspector-by-keyboard",
  // PV-GRAPH item 5: Links in this case, and the row's Relationships and Show on the map.
  "choose-a-linked-item-from-the-inspector-by-keyboard",
  "open-an-items-relationships-from-the-inspector-by-keyboard",
  "show-an-item-on-the-map-from-the-inspector-by-keyboard",
] as const;
export const OFFERED_LINK_EVENTS_ACTIONS = ["events-list-newest-first-and-show-more-by-keyboard"] as const;
/** GG3d2: a link's notes, as server forms the module also draws, and a link's change. */
export const OFFERED_LINK_NOTES_ACTIONS = ["ctrl-enter-adds-a-note", "add-note-button-by-keyboard", "edit-own-note-and-save-by-keyboard", "delete-own-note-by-keyboard-after-confirming", "cancel-a-delete-by-keyboard"] as const;
export const OFFERED_LINK_CHANGE_ACTIONS = ["enter-on-change-this-link-opens-the-form-at-the-type", "change-the-type-and-save-with-ctrl-enter", "save-needs-a-reason", "escape-closes-the-form-and-changes-nothing", "choose-what-stands-behind-the-link-before-saving"] as const;

/** The ids of the two registries the live page does not offer, each with the part that will (I7a's table reads these). */
export const NOT_OFFERED_INSPECTOR_ACTIONS: Readonly<Record<string, string>> = {
  // The live page's link menu is GG2f1's: a hand-over from it into a part of the inspector is its own.
  "a-menu-hand-over-opens-its-part": "GG2f1",
  // The ask is offered and proved by keys here (IK3); the id's second half, adding the pair to the graph, is GG2f's.
  "ask-who-shares-contacts-and-add-a-pair-by-keyboard": "GG2f1",
  "set-an-entitys-own-picture-by-keyboard": "GG4f1",
  "remove-an-entitys-own-picture-by-keyboard": "GG4f1",
  "explain-a-links-strength-by-keyboard": "GG4i1",
  "read-a-links-raw-sum-under-rarity-plus-adds-by-keyboard": "GG4i1",
};
/** GG3d2: a note's edit is a page of its own (`&change-note=`), so Escape has no edit to cancel in place: no part offers it yet. */
export const NOT_OFFERED_LINK_NOTES_ACTIONS: Readonly<Record<string, string>> = {
  "escape-cancels-an-edit-and-returns-focus": "unowned",
};
export const NOT_OFFERED_LINK_CHANGE_ACTIONS: Readonly<Record<string, string>> = {
  // The live page's link menu is GG2f1's.
  "opened-by-the-link-menu-lands-on-the-type": "GG2f1",
  // *Define a new type…* (ADR-090) is IS2b1's, which is not yet a row of the line.
  "define-a-new-type-by-keyboard-and-it-is-chosen": "unowned",
};
export const NOT_OFFERED_LINK_EVENTS_ACTIONS: Readonly<Record<string, string>> = {
  "enter-on-an-email-opens-it-and-back-returns": "GG3d2",
  "extract-entities-by-keyboard-lists-the-findings": "GG3d2",
  "accept-a-finding-by-keyboard": "GG3d2",
  "read-full-screen-from-an-opened-email": "GG3d2",
  "put-the-emails-on-the-canvas-from-the-list": "GG2f1",
  "ask-the-model-to-extract-by-keyboard": "GG3d2",
  "reject-a-finding-by-keyboard": "GG3d2",
};

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** One GET through the forwarder, read as `inspectorAnswerOf` reads it; a network failure or an abort is unreadable. */
export async function readAnswer<T>(url: string, parse: (body: unknown) => T | undefined, signal: AbortSignal, fetcher: Fetcher = (u, i) => fetch(u, i)): Promise<InspectorAnswer<T>> {
  try {
    const answer = await fetcher(url, { credentials: "same-origin", headers: { Accept: "application/json" }, signal });
    const json = await answer.json().catch(() => undefined);
    return inspectorAnswerOf(answer.status, json, parse);
  } catch {
    return { kind: "unreadable" };
  }
}

const linkPath = (caseId: string, linkId: string, read: string): string => `/v1/investigations/${encodeURIComponent(caseId)}/links/${encodeURIComponent(linkId)}/${read}`;
export const eventsUrl = (caseId: string, linkId: string, offset: number): string => `${linkPath(caseId, linkId, "events")}?offset=${offset}&limit=50`;
export const contactsUrl = (caseId: string, nodeId: string, edgeType: string, limit: number): string =>
  `/v1/investigations/${encodeURIComponent(caseId)}/nodes/${encodeURIComponent(nodeId)}/shared-contacts?edge_type=${encodeURIComponent(edgeType)}&limit=${limit}`;

/** What the page tells the inspector about the selection, from its store. */
export type Selected =
  | { kind: "none" }
  | { kind: "link"; id: string; details: InspectorLinkDetails; source: Parameters<typeof eventsNoun>[1]; edge?: Parameters<typeof initialDraft>[0] & { id: string; provenance?: { drawn?: unknown } | null }; sourceType?: string; targetType?: string }
  | { kind: "node"; id: string; details: InspectorNodeDetails };

export interface InspectorOptions {
  caseId: string;
  place: InspectorPlace;
  box: HTMLElement;
  fetcher?: Fetcher;
  /** GG3d2: the page's anti-forgery token, for the note forms the module draws and the change it sends. */
  csrf?: string;
  /** GG3d2: where the change form opens, beside the box (a redraw of the box never touches it). */
  changeSlot?: HTMLElement | null;
  /** GG3d2: where a write's outcome is said. */
  said?: HTMLElement | null;
  /** GG3d2: the change is done; the page selects the new link once its replace delta is in the store. */
  relink?: (newId: string) => void;
  /** FE4 (R97): whether the item open may be expanded here, and expanding it, as the selection bar's Expand does. */
  expand?: { offered(nodeId: string): boolean; run(nodeId: string): void };
  /** PV-GRAPH item 5: the addresses of Show on the map and Relationships for the item open, which the page makes. */
  jumps?: (nodeId: string, details: InspectorNodeDetails) => { map?: string; relationships?: string };
  /** PV-GRAPH item 5: select an item named in Links in this case, as choosing it on the canvas does. */
  go?: (nodeId: string) => void;
}

/** FE4 (R97; the final prototype's graph screen): the item's Expand, green, and its Provenance, grey, beside it. FC4 (C-2135):
 * Provenance is the address of the item's Provenance page, a link styled as a secondary button. */
export interface InspectorLead {
  expand?: () => void;
  provenance?: string;
  /** PV-GRAPH item 5: a link's other end, named in Links in this case, selected on the graph in place of a new page. */
  go?: (nodeId: string) => void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text !== undefined) made.textContent = text;
  return made;
};

/** Draws a view into the box, in the template's structure; each action a button that calls `act`. Each fold keeps the open state the
 * reader gave it while the same selection is shown (closed at first). */
export function drawInspection(box: HTMLElement, view: InspectorView | null, act: (action: InspectorAction) => void, opened: ReadonlySet<string> = new Set(), csrf = "", lead: InspectorLead = {}): void {
  const heading = el("p", "govuk-body inspector__heading", view ? view.heading : INSPECTOR_WORDS.nothing);
  heading.id = "inspector-heading";
  const leadRow: HTMLElement[] = [];
  const jumpRow: HTMLElement[] = [];
  if (view && (lead.expand || lead.provenance)) {
    const p = el("p", "inspector__lead");
    const button = (kind: "expand" | "provenance", words: string, className: string, run: () => void): HTMLButtonElement => {
      const b = el("button", className, words);
      b.type = "button";
      b.setAttribute("data-inspector-lead", kind);
      b.addEventListener("click", run);
      return b;
    };
    if (lead.expand) p.append(button("expand", SELECTION_WORDS.expand, "govuk-button", lead.expand));
    if (lead.expand && lead.provenance) p.append(document.createTextNode(" "));
    if (lead.provenance) {
      const a = el("a", "govuk-button govuk-button--secondary", INSPECTOR_WORDS.provenance);
      a.href = lead.provenance;
      a.setAttribute("data-inspector-lead", "provenance");
      p.append(a);
    }
    leadRow.push(p);
  }
  // PV-GRAPH item 5: the item's marking beside its heading, and the row of links after Expand and Provenance, as the template draws them.
  // N3 (0.7.5): the heading and its marking on one line.
  const title = el("div", "inspector__title");
  title.append(heading);
  if (view?.marking) {
    const p = el("p", "inspector__marking");
    p.append(el("strong", "govuk-tag govuk-tag--grey", view.marking));
    title.append(p);
  }
  if (view?.jumps && view.jumps.length > 0) {
    const ul = el("ul", "govuk-list inspector__jumps");
    for (const jump of view.jumps) {
      const li = el("li");
      const a = el("a", "govuk-link", jump.words);
      a.href = jump.href;
      a.setAttribute("aria-label", jump.name);
      a.setAttribute("data-inspector-jump", jump.kind);
      li.append(a);
      ul.append(li);
    }
    jumpRow.push(ul);
  }
  const items = (list: readonly InspectorItem[]): HTMLElement[] => {
    if (list.length === 0) return [];
    const ul = el("ul", "govuk-list inspector__items");
    for (const item of list) {
      const li = el("li");
      li.append(el("span", "inspector__text", item.text), ...item.lines.map((line) => el("span", "inspector__line", line)));
      if (item.link) {
        const a = el("a", "govuk-link", item.link.words);
        a.href = item.link.href;
        a.setAttribute("aria-label", item.link.name);
        const go = item.link.go;
        if (go !== undefined) {
          a.setAttribute("data-inspector-go", "");
          if (lead.go) {
            const select = lead.go;
            a.addEventListener("click", (event) => {
              event.preventDefault();
              select(go);
            });
          }
        }
        li.append(document.createTextNode(" "), a);
      }
      for (const more of item.links ?? []) {
        const a = el("a", "govuk-link", more.words);
        a.href = more.href;
        a.setAttribute("aria-label", more.name);
        li.append(document.createTextNode(" "), a);
      }
      ul.append(li);
    }
    return [ul];
  };
  const actions = (list: readonly InspectorAction[]): HTMLElement[] => {
    if (list.length === 0) return [];
    const p = el("p", "inspector__actions");
    list.forEach((action, i) => {
      const button = el("button", "govuk-button govuk-button--secondary", action.words);
      button.type = "button";
      button.setAttribute("data-inspector-action", action.kind);
      button.addEventListener("click", () => act(action));
      if (i > 0) p.append(document.createTextNode(" "));
      p.append(button);
    });
    return [p];
  };
  // N3 (0.7.5): Details and Links in this case are always open (a plain list; a sub-heading over a list); every other part is a fold, closed
  // at first (open only where it holds a form, or where the reader opened it for this selection).
  const bodyOf = (part: InspectorPart): HTMLElement[] => {
    const out: HTMLElement[] = part.says.map((line) => el("p", "govuk-body inspector__says", line));
    if (part.facts.length > 0) {
      const dl = el("dl", "govuk-summary-list inspector__facts");
      for (const fact of part.facts) {
        const row = el("div", "govuk-summary-list__row");
        row.append(el("dt", "govuk-summary-list__key", fact.term), el("dd", "govuk-summary-list__value", fact.value));
        dl.append(row);
      }
      out.push(dl);
    }
    out.push(...items(part.items));
    for (const group of part.groups) {
      const g = el("div", "inspector__group");
      g.append(el("h3", "govuk-heading-s", group.title), ...group.says.map((line) => el("p", "govuk-body inspector__says", line)), ...items(group.items), ...actions(group.actions));
      out.push(g);
    }
    out.push(...actions(part.actions));
    // GG3d2: the notes' server forms, as the template draws them, with the page's token.
    for (const form of part.forms) out.push(noteForm(form, csrf));
    return out;
  };
  const isOpenPart = (part: InspectorPart): boolean => part.id === "details" || part.id === "links";
  const openParts = (view?.parts ?? []).filter(isOpenPart).map((part) => {
    const section = el("div", "inspector__part inspector__part--open");
    section.setAttribute("data-part", part.id);
    section.append(el("h3", part.id === "details" ? "govuk-heading-s inspector__part-title inspector__part-title--quiet" : "govuk-heading-s inspector__part-title", part.title));
    section.append(...bodyOf(part));
    return section;
  });
  const folds = (view?.parts ?? []).filter((part) => !isOpenPart(part)).map((part) => {
    const details = el("details", "govuk-details inspector__part");
    details.setAttribute("data-part", part.id);
    details.open = part.forms.length > 0 || opened.has(part.id);
    const summary = el("summary", "govuk-details__summary");
    summary.append(el("span", "govuk-details__summary-text", part.title));
    const body = el("div", "govuk-details__text");
    body.append(...bodyOf(part));
    details.append(summary, body);
    return details;
  });
  box.replaceChildren(...(view ? [title] : [heading]), ...openParts, ...leadRow, ...jumpRow, ...folds);
  // F07: marked while nothing is selected, so the side column gives the Inspector only the height of what it says.
  box.toggleAttribute("data-inspector-empty", view === null);
}

/** A note's server form, in the template's structure (`tree-govuk/inspector.njk`'s `inspectorForm`). */
function noteForm(f: InspectorForm, csrf: string): HTMLFormElement {
  const form = el("form", "inspector__form");
  form.method = "post";
  form.action = f.action;
  form.noValidate = true;
  form.setAttribute("data-inspector-form", f.id);
  const hidden = (name: string, value: string): HTMLInputElement => {
    const input = el("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    return input;
  };
  form.append(hidden("_csrf", csrf), ...f.hidden.map((h) => hidden(h.name, h.value)), el("h3", "govuk-heading-s", f.title));
  if (f.error) {
    const summary = el("div", "govuk-error-summary");
    summary.setAttribute("role", "alert");
    summary.append(el("p", "govuk-body govuk-error-summary__body", f.error));
    form.append(summary);
  }
  form.append(...f.says.map((line) => el("p", "govuk-body inspector__says", line)));
  if (f.textarea) {
    const group = el("div", f.error ? "govuk-form-group govuk-form-group--error" : "govuk-form-group");
    const label = el("label", "govuk-label", f.textarea.label);
    label.htmlFor = f.textarea.id;
    const hint = el("div", "govuk-hint", f.textarea.hint);
    hint.id = f.textarea.id + "-hint";
    const area = el("textarea", "govuk-textarea");
    area.id = f.textarea.id;
    area.name = f.textarea.name;
    area.rows = 4;
    area.setAttribute("aria-describedby", hint.id);
    area.value = f.textarea.value;
    group.append(label, hint, area);
    form.append(group);
  }
  const p = el("p");
  const submit = el("button", "govuk-button", f.submit);
  submit.type = "submit";
  p.append(submit);
  if (f.cancel) {
    const a = el("a", "govuk-link", f.cancel.words);
    a.href = f.cancel.href;
    p.append(document.createTextNode(" "), a);
  }
  form.append(p);
  return form;
}

/** GG3d2: whether the reader may write here, read once as the person: an Editor or Author of the case (the case list's `level`) holding
 * `edit_graph` (`GET /v1/me/rights`). A read that fails offers nothing; the route decides all the same. */
export async function readWriting(caseId: string, fetcher: Fetcher = (u, i) => fetch(u, i)): Promise<{ may: boolean; author: boolean; risk: { may: boolean } | { unread: true } }> {
  const json = async (url: string): Promise<unknown> => {
    try {
      const answer = await fetcher(url, { credentials: "same-origin", headers: { Accept: "application/json" } });
      return answer.ok ? await answer.json() : undefined;
    } catch {
      return undefined;
    }
  };
  const [listed, rights] = await Promise.all([json("/v1/investigations"), json("/v1/me/rights")]);
  const row = Array.isArray(listed) ? (listed as unknown[]).find((r) => typeof r === "object" && r !== null && (r as Record<string, unknown>)["id"] === caseId) : undefined;
  const level = (row as Record<string, unknown> | undefined)?.["level"];
  const held = (rights as { rights?: unknown } | undefined)?.rights;
  const may = (level === "editor" || level === "author") && Array.isArray(held) && held.includes("edit_graph");
  // GG3d3: the same read says whether the risk page may be linked (`trace_ownership`), or that it could not be told.
  return { may, author: may && level === "author", risk: Array.isArray(held) ? { may: held.includes("trace_ownership") } : { unread: true } };
}

/** The inspector's state for one page: the selection shown, its answers, and the guard. */
export function attachInspector(options: InspectorOptions): { select(selected: Selected, types: readonly (ContactTypeLike & { label?: string | null })[]): void } {
  const { caseId, place, box } = options;
  const csrf = options.csrf ?? "";
  // GG3d2: who may write, read once; the panel is drawn again when it is known.
  let writing: Awaited<ReturnType<typeof readWriting>> = { may: false, author: false, risk: { may: false } };
  void readWriting(caseId, options.fetcher).then((known) => {
    writing = known;
    // Until the reader selects something, what the server drew for the address stays.
    if (current.kind !== "none") draw();
  });
  let closeChange: (() => void) | null = null;
  // The change's sentence stays while the new link it made is selected, and goes with any other selection.
  let relinking = false;
  // Ctrl+Enter in a note's box sends its form (`ctrl-enter-adds-a-note`), whichever drew it: the server or this module.
  box.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement | null;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && target instanceof HTMLTextAreaElement && target.form?.hasAttribute("data-inspector-form")) {
      event.preventDefault();
      target.form.requestSubmit();
    }
  });
  let shownKey = "";
  let controller: AbortController | null = null;
  let generation = 0;
  let current: Selected = { kind: "none" };
  let edgeTypes: readonly (ContactTypeLike & { label?: string | null })[] = [];
  // The link's answers, or the item's asks, for the selection shown now and no other.
  let history: InspectorAnswer<never> | InspectorAnswer<unknown> = { kind: "waiting" };
  let events: InspectorAnswer<InspectorEventPage> = { kind: "waiting" };
  let notes: InspectorAnswer<unknown> = { kind: "waiting" };
  let asks: ContactsAsk[] = [];
  let focusAfter: string | null = null;
  const opened = new Set<string>();
  box.addEventListener("toggle", (event) => {
    const part = (event.target as HTMLElement | null)?.getAttribute?.("data-part");
    if (!part) return;
    if ((event.target as HTMLDetailsElement).open) opened.add(part);
    else opened.delete(part);
  }, true);

  const view = (): InspectorView | null => {
    if (current.kind === "none") return null;
    if (current.kind === "link")
      return linkInspection({
        place,
        linkId: current.id,
        details: current.details,
        noun: eventsNoun(current.details.type, current.source),
        types: edgeTypes,
        history: history as never,
        events,
        notes: notes as never,
        notesWrite: { may: writing.may },
        changeOffered: writing.may && current.edge !== undefined && changeable(current.edge),
      });
    const jumps = options.jumps?.(current.id, current.details);
    return nodeInspection({ place, nodeId: current.id, details: current.details, contactTypes: contactTypes(current.details.type, edgeTypes), types: edgeTypes, asks, risk: writing.risk, ...(jumps ? { jumps } : {}) });
  };
  /** FE4 (R97): the item's lead row: Expand where the page offers it, and Provenance (FC4, C-2135: its page) for every item. */
  const leadOf = (next: InspectorView | null): InspectorLead => {
    if (current.kind !== "node" || next === null) return {};
    const nodeId = current.id;
    return {
      ...(options.go ? { go: options.go } : {}),
      ...(options.expand?.offered(nodeId) ? { expand: () => options.expand?.run(nodeId) } : {}),
      provenance: provenanceHref(caseId, nodeId),
    };
  };
  let drawn = "";
  const draw = (): void => {
    const focusedWords = focusAfter;
    const next = view();
    // A change to the store that leaves the panel's words as they were redraws nothing, so a reader's place in the panel is kept.
    const said = JSON.stringify(next) + (current.kind === "node" && options.expand?.offered(current.id) ? "+expand" : "");
    if (said === drawn && focusedWords === null) return;
    drawn = said;
    // Where the reader is in the panel, found again in the new drawing: the same part, the same kind of control, the same words.
    const at = box.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const was = at ? { part: at.closest("[data-part]")?.getAttribute("data-part") ?? "", tag: at.tagName, words: at.textContent ?? "" } : null;
    drawInspection(box, next, act, opened, csrf, leadOf(next));
    if (was && focusedWords === null) {
      const within = was.part ? `[data-part="${was.part}"] ` : "";
      const same = Array.from(box.querySelectorAll<HTMLElement>(within + was.tag)).find((e) => e.textContent === was.words);
      (same ?? box.querySelector<HTMLElement>(within + "summary"))?.focus();
    }
    box.setAttribute("data-inspector-shown", current.kind === "none" ? "" : current.kind);
    if (focusedWords !== null) {
      focusAfter = null;
      const again = Array.from(box.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === focusedWords);
      (again ?? box.querySelector<HTMLElement>("summary"))?.focus();
    }
  };
  /** Reads for the selection shown when it was asked; an answer for another selection is dropped (the latest wins). */
  const read = <T,>(url: string, parse: (body: unknown) => T | undefined, take: (answer: InspectorAnswer<T>) => void): void => {
    const mine = generation;
    const signal = (controller ??= new AbortController()).signal;
    void readAnswer(url, parse, signal, options.fetcher).then((answer) => {
      if (mine !== generation) return;
      take(answer);
      draw();
    });
  };
  function act(action: InspectorAction): void {
    if (current.kind === "link" && action.kind === "change-link" && current.edge && options.changeSlot) {
      const shown = current;
      const edge = current.edge;
      void openChange({
        caseId,
        csrf,
        slot: options.changeSlot,
        edge,
        sourceType: shown.sourceType ?? "",
        targetType: shown.targetType ?? "",
        author: writing.author,
        opener: () => box.querySelector<HTMLElement>('button[data-inspector-action="change-link"]'),
        done: (newId) => {
          closeChange = null;
          if (options.said) options.said.textContent = CHANGE_WORDS.changed;
          relinking = true;
          options.relink?.(newId);
        },
        fetcher: options.fetcher,
      }).then((close) => void (closeChange = close));
      return;
    }
    if (current.kind === "link" && action.kind === "events" && action.offset !== undefined) {
      events = { kind: "waiting" };
      focusAfter = action.words;
      draw();
      read(eventsUrl(caseId, current.id, action.offset), linkEventsOf, (answer) => {
        events = answer;
        focusAfter = action.words;
      });
    }
    if (current.kind === "node" && action.kind === "contacts" && action.edgeType !== undefined) {
      const edgeType = action.edgeType;
      const limit = action.limit ?? CONTACTS_FIRST;
      asks = [...asks.filter((a) => a.edgeType !== edgeType), { edgeType, limit, answer: { kind: "waiting" } }];
      draw();
      const nodeId = current.id;
      read(contactsUrl(caseId, nodeId, edgeType, limit), sharedContactsOf, (answer) => {
        asks = asks.map((a) => (a.edgeType === edgeType ? { ...a, answer } : a));
      });
    }
  }
  return {
    select(selected, types) {
      edgeTypes = types;
      const key = selected.kind === "none" ? "" : `${selected.kind}:${selected.id}`;
      // Until the reader selects something, what the server drew for the address stays (GG3d1 question 3 (a)).
      if (key === "" && shownKey === "") return;
      current = selected;
      if (key === shownKey) return draw();
      // A new selection: the reads of the one before are aborted and their answers dropped; nothing of theirs is kept. An open change
      // form is of the link it was opened on, so it closes too.
      shownKey = key;
      if (closeChange) {
        options.changeSlot?.replaceChildren();
        closeChange = null;
      }
      if (!relinking && options.said) options.said.textContent = "";
      relinking = false;
      generation += 1;
      controller?.abort();
      controller = null;
      opened.clear();
      history = { kind: "waiting" };
      events = { kind: "waiting" };
      notes = { kind: "waiting" };
      asks = [];
      draw();
      if (selected.kind === "link") {
        read(linkPath(caseId, selected.id, "history"), linkHistoryOf, (answer) => void (history = answer));
        read(eventsUrl(caseId, selected.id, 0), linkEventsOf, (answer) => void (events = answer));
        read(linkPath(caseId, selected.id, "notes"), linkNotesOf, (answer) => void (notes = answer));
      }
    },
  };
}
