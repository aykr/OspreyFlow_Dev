// The inspector on the live graph, the module's half (slice GG3d1; scenario IN; GG3d1 questions 3 to 9 (a)): the shared view model
// (`packages/glass-shared/src/inspector/inspectorView.ts`) drawn with `textContent` into the inspector's box, in the structure the
// server's template draws (`tree-govuk/inspector.njk`), so a reader sees the same words with scripts on and off.
//
// What it reads, each through the page service's `/v1` forwarder as the person (rules 3 and 4: the Conduit decides, nothing is
// filtered here): a selected link's history, its events a page at a time and its notes, once each when the link is selected; and who
// shares a selected item's contacts by one link type, only when that ask is pressed (question 5 (a)). **The latest selection wins**
// (decision 3): a new selection aborts the reads of the one before, and an answer that comes back for a selection no longer shown is
// dropped, never drawn over the new one. Nothing is kept between selections, so an answer is never served to another selection.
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
import type {
  ContactTypeLike,
  ContactsAsk,
  InspectorAction,
  InspectorAnswer,
  InspectorEventPage,
  InspectorItem,
  InspectorLinkDetails,
  InspectorNodeDetails,
  InspectorPlace,
  InspectorView,
} from "@ospreyflow/glass-shared";

/** The registry ids the inspector offers on the live page (rule 13), each proved in `test/govuk/keyboard/inspector.spec.ts`. */
export const OFFERED_INSPECTOR_ACTIONS = ["a-part-opens-and-folds-by-keyboard"] as const;
export const OFFERED_LINK_EVENTS_ACTIONS = ["events-list-newest-first-and-show-more-by-keyboard"] as const;

/** The ids of the two registries the live page does not offer, each with the part that will (I7a's table reads these). */
export const NOT_OFFERED_INSPECTOR_ACTIONS: Readonly<Record<string, string>> = {
  "opening-change-this-link-opens-the-form": "GG3d2",
  "a-menu-hand-over-opens-its-part": "GG3d2",
  // The ask is offered and proved by keys here (IK3); the id's second half, adding the pair to the graph, is GG2f's.
  "ask-who-shares-contacts-and-add-a-pair-by-keyboard": "GG2f1",
  "lower-a-links-handling-with-a-confirmation-by-keyboard": "GG3d2",
  "set-an-entitys-own-picture-by-keyboard": "GG4f1",
  "remove-an-entitys-own-picture-by-keyboard": "GG4f1",
  "score-a-neighbourhoods-risk-by-keyboard": "GG4h",
  "expand-a-node-from-the-inspector-by-keyboard": "GG2f1",
  "explain-a-links-strength-by-keyboard": "GG4i1",
  "read-a-links-raw-sum-under-rarity-plus-adds-by-keyboard": "GG4i1",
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
  | { kind: "link"; id: string; details: InspectorLinkDetails; source: Parameters<typeof eventsNoun>[1] }
  | { kind: "node"; id: string; details: InspectorNodeDetails };

export interface InspectorOptions {
  caseId: string;
  place: InspectorPlace;
  box: HTMLElement;
  fetcher?: Fetcher;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text !== undefined) made.textContent = text;
  return made;
};

/** Draws a view into the box, in the template's structure; each action a button that calls `act`. Each part keeps the open or folded
 * state the reader gave it while the same selection is shown. */
export function drawInspection(box: HTMLElement, view: InspectorView | null, act: (action: InspectorAction) => void, folded: ReadonlySet<string> = new Set()): void {
  const heading = el("p", "govuk-body inspector__heading", view ? view.heading : INSPECTOR_WORDS.nothing);
  heading.id = "inspector-heading";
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
  const parts = (view?.parts ?? []).map((part) => {
    const details = el("details", "govuk-details inspector__part");
    details.setAttribute("data-part", part.id);
    details.open = !folded.has(part.id);
    const summary = el("summary", "govuk-details__summary");
    summary.append(el("span", "govuk-details__summary-text", part.title));
    const body = el("div", "govuk-details__text");
    body.append(...part.says.map((line) => el("p", "govuk-body inspector__says", line)));
    if (part.facts.length > 0) {
      const dl = el("dl", "govuk-summary-list inspector__facts");
      for (const fact of part.facts) {
        const row = el("div", "govuk-summary-list__row");
        row.append(el("dt", "govuk-summary-list__key", fact.term), el("dd", "govuk-summary-list__value", fact.value));
        dl.append(row);
      }
      body.append(dl);
    }
    body.append(...items(part.items));
    for (const group of part.groups) {
      const g = el("div", "inspector__group");
      g.append(el("h3", "govuk-heading-s", group.title), ...group.says.map((line) => el("p", "govuk-body inspector__says", line)), ...items(group.items), ...actions(group.actions));
      body.append(g);
    }
    body.append(...actions(part.actions));
    details.append(summary, body);
    return details;
  });
  box.replaceChildren(heading, ...parts);
}

/** The inspector's state for one page: the selection shown, its answers, and the guard. */
export function attachInspector(options: InspectorOptions): { select(selected: Selected, types: readonly (ContactTypeLike & { label?: string | null })[]): void } {
  const { caseId, place, box } = options;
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
  const folded = new Set<string>();
  box.addEventListener("toggle", (event) => {
    const part = (event.target as HTMLElement | null)?.getAttribute?.("data-part");
    if (!part) return;
    if ((event.target as HTMLDetailsElement).open) folded.delete(part);
    else folded.add(part);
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
      });
    return nodeInspection({ place, nodeId: current.id, details: current.details, contactTypes: contactTypes(current.details.type, edgeTypes), types: edgeTypes, asks });
  };
  let drawn = "";
  const draw = (): void => {
    const focusedWords = focusAfter;
    const next = view();
    // A change to the store that leaves the panel's words as they were redraws nothing, so a reader's place in the panel is kept.
    const said = JSON.stringify(next);
    if (said === drawn && focusedWords === null) return;
    drawn = said;
    // Where the reader is in the panel, found again in the new drawing: the same part, the same kind of control, the same words.
    const at = box.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const was = at ? { part: at.closest("[data-part]")?.getAttribute("data-part") ?? "", tag: at.tagName, words: at.textContent ?? "" } : null;
    drawInspection(box, next, act, folded);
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
      // A new selection: the reads of the one before are aborted and their answers dropped; nothing of theirs is kept.
      shownKey = key;
      generation += 1;
      controller?.abort();
      controller = null;
      folded.clear();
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
