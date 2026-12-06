// The inspector on the GOV.UK live graph, as words (slice GG3d1; scenario IN; ADR-152 decision 3): one pure view model of the parts a
// selected item or link shows, built from the store's item or link (when the caller has the store) and the Conduit's answers to the
// four id reads, drawn by the page's module with `textContent` and by the server's template from the same function, so the two never
// drift (GG3d1 question 3 (a)). It reads nothing and draws nothing itself.
//
// What it says, and what it never says (rule 7): no graph id, no account id (`changed_by`, a note's `author`), no `author_name` (the
// ruling of 26 November 2026: who made a change or a note is left out for 0.7.0, GG3d1 question 7 (a)), no event's `source_id`,
// `target_id`, `edge_id` or `load_id`, and no count the route did not send (rule 2: every cut is said with the route's own total).
//
// The four reads (`services/api/app.py`), each Viewer-gated on the case and each answering a link the reader may not see as one that
// does not exist (`link_not_found`, 404): a link's history, its events a page at a time, its notes, and who shares a node's contacts.
import { namedLabel } from "../canvas/defaultLabel";
import { linkTypeName } from "../canvas/linkLabel";
import type { NamedType } from "../canvas/linkLabel";
import { describeChange } from "./describeChange";
import { intervalText } from "./intervalText";
import type { LinkChangeRecord, LinkHistory, LinkSnapshot } from "./linkChangeApi";
import { nounWords } from "./linkEventsApi";
import type { EventsNoun } from "./linkEventsApi";
import { isInternalReference, propertyLabel } from "./propertyNames";
import { CHANGE_WORDS, NOTE_WORDS } from "./inspectorWrite";

const COUNT = new Intl.NumberFormat("en-GB");
const n = (value: number): string => COUNT.format(value);

/** The events route's own page and ceiling (`list_link_events_route`: 50 by default, at most 200). */
export const INSPECTOR_EVENTS_PAGE = 50;
export const INSPECTOR_EVENTS_MAX = 200;
/** Shared contacts' first ask and its ceiling (`shared_contacts_route`: 10 by default, at most `EXPLORE_MAX_PAGE`, 50). */
export const CONTACTS_FIRST = 10;
export const CONTACTS_MAX = 50;
export const CONTACTS_STEP = 10;

/** Every word the inspector says, in one place: the server's template and the module both say these and nothing else. */
export const INSPECTOR_WORDS = {
  panel: "Inspector",
  nothing: "Select an item or a link on the graph to see it here.",
  details: "Details",
  history: "History",
  notes: "Notes",
  contacts: "Who shares its contacts",
  // PV-GRAPH item 5 (the final prototype's graph screen): "Links in this case (n)", each "Link type: name", the name a way to that item.
  links: (count: number): string => `Links in this case (${n(count)})`,
  linkTo: (typeName: string): string => `${typeName}:`,
  showIn: (name: string): string => `Show ${name} in the Inspector`,
  linksListed: (shown: number, total: number): string => `The first ${n(shown)} of ${n(total)} are listed; every one is on the graph.`,
  name: "Name",
  // The row of links under the lead row: the item on the map, its relationships (Find connections from it) and its neighbourhood risk.
  showOnMap: "Show on the map",
  relationships: "Relationships",
  leftOutTitle: "Left out for now",
  linkHeading: "The selected link",
  itemHeading: "The selected item",
  leftOut: "Left out of this panel for now: a link's strength explained, judgements and an item's own picture.",
  // GG3d3: an item's neighbourhood risk, a page of its own, linked for a holder of `trace_ownership`.
  risk: "Neighbourhood risk",
  riskSays: "Its score from the case's alerts near it, on a page of its own.",
  riskName: (name: string | undefined): string => (name ? "Neighbourhood risk of " + name : "Neighbourhood risk of the item you chose"),
  riskUnread: "Whether you may see its neighbourhood risk could not be read.",
  type: "Type",
  marking: "Marking",
  // 0.7.5 group 4, GRAPH (d; the design-gap table's row 8): an item's provenance and source, in the Matrix's plain words (REQ-058).
  provenance: "Provenance",
  source: "Source",
  firstSeen: "First seen",
  lastConfirmed: "Last confirmed",
  readFrom: "Read from",
  sourceRecords: (count: number): string => (count === 0 ? "No source record" : count === 1 ? "1 source record" : `${n(count)} source records`),
  sourcesWithheld: "Not shown: it comes from a dataset this case does not read",
  from: "From",
  to: "To",
  dates: "Dates",
  noName: (type: string): string => `A ${type} with no name`,
  linkDetailsElsewhere: "This link's details are on the live graph.",
  itemDetailsElsewhere: "This item's details and links are on the live graph.",
  contactsElsewhere: "Who shares this item's contacts is asked on the live graph, one link type at a time.",
  notInGraph: "This link is not in the case's graph.",
  unreadable: (part: string): string => `${part} could not be read.`,
  waiting: "Reading…",
  noChanges: "This link has not been changed.",
  truncated: "Older changes are not listed.",
  changeAt: (when: string, reason: string): string => `${when}: ${reason}`,
  noEvents: (noun: string): string => `No ${noun} are recorded behind this link.`,
  eventsRange: (title: string, from: number, to: number, total: number): string => `${title} ${n(from)} to ${n(to)} of ${n(total)}`,
  newer: "Newer",
  older: "Older",
  read: "Read",
  readThe: (one: string, subject: string): string => `Read the ${one}: ${subject}`,
  noSubject: "(no subject)",
  noNotes: "There are no notes on this link.",
  yours: "yours",
  edited: (when: string): string => `edited ${when}`,
  noContactTypes: "This item's type has no link type to share contacts by.",
  askContacts: (typeName: string): string => `Ask who shares contacts by ${typeName}`,
  contactsBy: (typeName: string): string => `By ${typeName}`,
  nobodyShares: "Nobody shares at least two of its contacts.",
  allShown: (total: number): string => `${n(total)} ${total === 1 ? "shares" : "share"} at least two contacts; all are shown.`,
  mostShown: (total: number, shown: number): string => `${n(total)} share at least two contacts; the ${n(shown)} most are shown.`,
  maxShown: (shown: number, total: number): string => `The ${n(shown)} most are shown of ${n(total)}.`,
  showMore: "Show more",
  shares: (count: number): string => `shares ${n(count)} ${count === 1 ? "contact" : "contacts"}`,
  linkCount: (typeName: string, count: number): string => `${typeName}: ${n(count)}`,
  noLinks: "It has no links in the case's graph.",
} as const;

// ------------------------------------------------------------------------------------------------ the answers, read strictly

/** One read's outcome, as both callers hold it. */
export type InspectorAnswer<T> =
  | { kind: "ok"; body: T }
  /** The one 404 `link_not_found`: a link the reader may not see, or one not in the case's working set. */
  | { kind: "not-found" }
  /** A 403 (no `INVESTIGATE`): the server draws the 404 page, the module says "could not be read". */
  | { kind: "refused" }
  | { kind: "unreadable" }
  | { kind: "waiting" };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isWhen = (value: unknown): value is string => typeof value === "string" && !Number.isNaN(Date.parse(value));
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** A route's answer: its body when the status is 200 and the body is the type, `not-found` for the one `link_not_found`. */
export function inspectorAnswerOf<T>(status: number, json: unknown, parse: (body: unknown) => T | undefined): InspectorAnswer<T> {
  if (status === 200) {
    const body = parse(json);
    return body === undefined ? { kind: "unreadable" } : { kind: "ok", body };
  }
  if (status === 404 && isObject(json) && json["error"] === "link_not_found") return { kind: "not-found" };
  if (status === 403) return { kind: "refused" };
  return { kind: "unreadable" };
}

function snapshotOf(value: unknown): LinkSnapshot | undefined {
  if (!isObject(value) || !isText(value["type"]) || !isObject(value["properties"]) || !isCount(value["occurrences"])) return undefined;
  const interval = value["interval"];
  if (interval !== null && !(isObject(interval) && isText(interval["valid_from"]) && (interval["valid_to"] === null || interval["valid_to"] === undefined || isText(interval["valid_to"])))) return undefined;
  const handling = value["handling"];
  if (handling !== undefined && handling !== null && !(isObject(handling) && isText(handling["classification"]))) return undefined;
  return value as unknown as LinkSnapshot;
}

/** `LinkHistoryResponse` (`services/api/link_changes.py`): every required field present and of its type, or nothing. */
export function linkHistoryOf(body: unknown): LinkHistory | undefined {
  if (!isObject(body) || !Array.isArray(body["changes"]) || typeof body["truncated"] !== "boolean") return undefined;
  const changes: LinkChangeRecord[] = [];
  for (const change of body["changes"] as unknown[]) {
    if (!isObject(change)) return undefined;
    for (const key of ["id", "investigation_id", "edge_id", "previous_edge_id", "changed_by", "reason"]) if (!isText(change[key])) return undefined;
    if (!isWhen(change["changed_at"]) || !snapshotOf(change["before"]) || !snapshotOf(change["after"])) return undefined;
    changes.push(change as unknown as LinkChangeRecord);
  }
  return { changes, truncated: body["truncated"] as boolean };
}

/** The part of an `EventRecord` the inspector reads. */
export interface InspectorEvent {
  event_id: string;
  edge_type: string;
  occurred_at: string;
  properties: Record<string, unknown>;
}

export interface InspectorEventPage {
  total: number;
  offset: number;
  limit: number;
  events: InspectorEvent[];
}

/** `LinkEventListResponse` (`services/api/link_events.py`): `total`, `offset`, `limit`, `events`, each event's required fields. */
export function linkEventsOf(body: unknown): InspectorEventPage | undefined {
  if (!isObject(body) || !isCount(body["total"]) || !isCount(body["offset"]) || !isCount(body["limit"]) || !Array.isArray(body["events"])) return undefined;
  const events: InspectorEvent[] = [];
  for (const event of body["events"] as unknown[]) {
    if (!isObject(event)) return undefined;
    for (const key of ["event_id", "edge_id", "edge_type", "source_id", "target_id", "investigation_scope"]) if (!isText(event[key])) return undefined;
    if (!isWhen(event["occurred_at"]) || !isObject(event["handling"])) return undefined;
    if (event["properties"] !== undefined && !isObject(event["properties"])) return undefined;
    events.push({ event_id: event["event_id"] as string, edge_type: event["edge_type"] as string, occurred_at: event["occurred_at"] as string, properties: (event["properties"] as Record<string, unknown> | undefined) ?? {} });
  }
  return { total: body["total"] as number, offset: body["offset"] as number, limit: body["limit"] as number, events };
}

/** The part of a `LinkNote` the inspector reads: never `author` or `author_name`. */
export interface InspectorNote {
  /** Only ever in a form's field and a link's address (GG3d2), never drawn. */
  id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  mine: boolean;
}

/** `LinkNoteListResponse` (`packages/schemas/domain.py`): `notes`, each note's required fields. */
export function linkNotesOf(body: unknown): InspectorNote[] | undefined {
  if (!isObject(body) || !Array.isArray(body["notes"])) return undefined;
  const notes: InspectorNote[] = [];
  for (const note of body["notes"] as unknown[]) {
    if (!isObject(note)) return undefined;
    for (const key of ["id", "investigation_id", "edge_id", "author", "body"]) if (!isText(note[key])) return undefined;
    if (!isWhen(note["created_at"])) return undefined;
    const edited = note["edited_at"];
    if (edited !== undefined && edited !== null && !isWhen(edited)) return undefined;
    if (note["mine"] !== undefined && typeof note["mine"] !== "boolean") return undefined;
    notes.push({ body: note["body"] as string, created_at: note["created_at"] as string, edited_at: (edited as string | null | undefined) ?? null, mine: note["mine"] === true, id: note["id"] as string });
  }
  return notes;
}

/** The part of a shared contact the inspector reads: the other node, named, and how many contacts it shares. */
export interface InspectorContact {
  node: { type: string; properties: Record<string, unknown> };
  shared: number;
}

export interface InspectorContacts {
  contacts: InspectorContact[];
  total: number;
}

/** `SharedContacts` (`packages/schemas/explore.py`): `contacts` and `total`, each contact's `node` (its type) and `shared`. */
export function sharedContactsOf(body: unknown): InspectorContacts | undefined {
  if (!isObject(body) || !Array.isArray(body["contacts"]) || !isCount(body["total"])) return undefined;
  const contacts: InspectorContact[] = [];
  for (const contact of body["contacts"] as unknown[]) {
    if (!isObject(contact) || !isCount(contact["shared"]) || !isObject(contact["node"])) return undefined;
    const node = contact["node"];
    if (!isText(node["id"]) || !isText(node["type"]) || (node["properties"] !== undefined && !isObject(node["properties"]))) return undefined;
    contacts.push({ node: { type: node["type"], properties: (node["properties"] as Record<string, unknown> | undefined) ?? {} }, shared: contact["shared"] as number });
  }
  return { contacts, total: body["total"] as number };
}

/** The events' noun where the caller holds no source node to ask (`eventsNoun` reads its `endpoint_kind`): the server, which cannot
 * read a node by id. Read from the page itself: links of communication whose events carry a subject are emails, those with text but no
 * subject messages, anything else events. The module, which has the store, asks `eventsNoun` instead. */
export function eventsNounOfPage(page: InspectorEventPage): EventsNoun {
  const said = page.events.filter((e) => e.edge_type === "COMMUNICATED_WITH");
  if (said.length === 0 || said.length !== page.events.length) return "events";
  if (said.some((e) => typeof e.properties["subject"] === "string")) return "emails";
  return said.some((e) => typeof (e.properties["body"] ?? e.properties["text"]) === "string") ? "messages" : "events";
}

// ------------------------------------------------------------------------------------------------ the view model

export interface InspectorFact {
  term: string;
  value: string;
}

export interface InspectorItem {
  text: string;
  /** Lines under the item (a change's lines in words). */
  lines: string[];
  /** A link from the item (an email to GG3b's reader), with its words and its full name; `go`, an item of the graph the module selects
   * in place of following the address (PV-GRAPH item 5: a link's other end). */
  link?: { href: string; words: string; name: string; go?: string };
  /** More links from the item (a note's own *Change* and *Remove*, GG3d2). */
  links?: { href: string; words: string; name: string }[];
}

/** A server form of the panel (GG3d2's notes): posted to the live page's own path with the anti-forgery token, which each caller adds
 * itself (the server's template from the session, the module from the page's meta), and never carried here. */
export interface InspectorForm {
  id: "add-note" | "change-note" | "remove-note";
  title: string;
  /** Where it posts: the live page with `&link=`. */
  action: string;
  /** The page's own fields: the write it is, and the note it is of. */
  hidden: { name: string; value: string }[];
  textarea?: { name: string; id: string; label: string; hint: string; value: string };
  says: string[];
  /** A refusal said above the box, the text kept. */
  error?: string;
  submit: string;
  cancel?: { href: string; words: string };
}

/** An action of the panel: a button of the module, a link of the server's page, the same words either way. */
export interface InspectorAction {
  /** What the module does: page the events, or ask who shares contacts. */
  kind: "events" | "contacts" | "change-link";
  words: string;
  /** The server's address for the same (GG3d1 question 3 (a)): the live page with `&link=`/`&node=` and the ask. */
  href: string;
  /** The events' offset, or the contacts' link type and limit. */
  offset?: number;
  edgeType?: string;
  limit?: number;
}

export interface InspectorPart {
  id: "details" | "provenance" | "links" | "contacts" | "history" | "events" | "notes" | "risk" | "left-out";
  title: string;
  facts: InspectorFact[];
  says: string[];
  items: InspectorItem[];
  actions: InspectorAction[];
  /** Sub-parts (each shared-contacts ask by its link type). */
  groups: { title: string; says: string[]; items: InspectorItem[]; actions: InspectorAction[] }[];
  /** GG3d2: the notes' server forms. */
  forms: InspectorForm[];
}

/** PV-GRAPH item 5: one link of the row under the item's heading, the same address with scripts on and off. */
export interface InspectorJump {
  kind: "map" | "relationships" | "risk";
  href: string;
  words: string;
  /** Its full name, for a screen reader. */
  name: string;
}

export interface InspectorView {
  heading: string;
  /** The item's marking, beside its heading (PV-GRAPH item 5). */
  marking?: string;
  /** The row of links under the heading: Show on the map, Relationships, Neighbourhood risk (PV-GRAPH item 5). */
  jumps?: InspectorJump[];
  parts: InspectorPart[];
}

const part = (id: InspectorPart["id"], title: string, fill: Partial<Omit<InspectorPart, "id" | "title">> = {}): InspectorPart => ({
  id,
  title,
  facts: fill.facts ?? [],
  says: fill.says ?? [],
  items: fill.items ?? [],
  actions: fill.actions ?? [],
  groups: fill.groups ?? [],
  forms: fill.forms ?? [],
});

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** A time as the panel says it, in UTC: "10 March 2026, 09:05 UTC". */
export function inspectorWhen(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const two = (v: number): string => String(v).padStart(2, "0");
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}, ${two(at.getUTCHours())}:${two(at.getUTCMinutes())} UTC`;
}

/** A property's value as the panel says it. */
function said(value: unknown): string {
  if (value === undefined || value === null || value === "") return "(none)";
  if (Array.isArray(value)) return value.map((v) => said(v)).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/** A node's properties as facts: by what a person reads, internal references left out (`propertyNames.ts`). */
export function propertyFacts(properties: Record<string, unknown>): InspectorFact[] {
  return Object.keys(properties)
    .filter((key) => !isInternalReference(key))
    .sort()
    .map((key) => ({ term: propertyLabel(key), value: said(properties[key]) }));
}

/** What a node is called in the panel: its default label, else "A Person with no name", never its id. */
export function inspectorName(node: { type: string; properties?: Record<string, unknown> }): string {
  return namedLabel({ type: node.type, properties: node.properties ?? {} } as never) ?? INSPECTOR_WORDS.noName(node.type);
}

/** Where the server's page shows this selection (GG3d1 question 3 (a)); the module's buttons carry the same address. */
export interface InspectorPlace {
  caseId: string;
  /** The live page's window, carried on every address the panel makes. */
  window?: { from: string; to: string };
}

const base = (place: InspectorPlace): string =>
  `/cases/graph?case=${encodeURIComponent(place.caseId)}${place.window ? `&from=${encodeURIComponent(place.window.from)}&to=${encodeURIComponent(place.window.to)}` : ""}`;
export const linkHref = (place: InspectorPlace, linkId: string, events?: number): string =>
  `${base(place)}&link=${encodeURIComponent(linkId)}${events !== undefined && events > 0 ? `&events=${events}` : ""}`;
export const nodeHref = (place: InspectorPlace, nodeId: string, contacts?: { edgeType: string; limit: number }): string =>
  `${base(place)}&node=${encodeURIComponent(nodeId)}${contacts ? `&contacts=${encodeURIComponent(contacts.edgeType)}${contacts.limit !== CONTACTS_FIRST ? `&limit=${contacts.limit}` : ""}` : ""}`;

/** GG3b's reader for an email's Document (`emailDocumentId`, `packages/glass-shared/src/reader/readerApi.ts`). */
export const readerHref = (caseId: string, eventId: string): string =>
  `/cases/document?case=${encodeURIComponent(caseId)}&document=${encodeURIComponent(`email:${eventId}`)}`;

function failed(answer: InspectorAnswer<unknown>, title: string): string[] | null {
  if (answer.kind === "not-found") return [INSPECTOR_WORDS.notInGraph];
  if (answer.kind === "refused" || answer.kind === "unreadable") return [INSPECTOR_WORDS.unreadable(title)];
  if (answer.kind === "waiting") return [INSPECTOR_WORDS.waiting];
  return null;
}

/** An event's subject: its own, a message's first words, or "(no subject)". */
function subjectOf(event: InspectorEvent): string {
  const subject = event.properties["subject"];
  if (typeof subject === "string" && subject.trim() !== "") return subject;
  const body = event.properties["body"] ?? event.properties["text"];
  if (typeof body === "string" && body.trim() !== "") {
    const words = body.trim().split(/\s+/);
    return words.length > 8 ? `${words.slice(0, 8).join(" ")}…` : words.join(" ");
  }
  return INSPECTOR_WORDS.noSubject;
}

/** A link the caller holds in its store: its type, ends and marking, and its own properties. */
export interface InspectorLinkDetails {
  type: string;
  from: string;
  to: string;
  classification?: string;
  interval?: { valid_from: string; valid_to?: string | null } | null;
  properties: Record<string, unknown>;
}

/** GG3d2: what the notes part may offer, and the state the address or a refusal gives it. */
export interface NotesWrite {
  /** An Editor or Author of the case who holds `edit_graph`. */
  may: boolean;
  /** `&change-note=<id>`: the change form of that note, where it is the reader's own. */
  editing?: string;
  /** A change refused after the post: the change form again with the text kept, whosever the note (the route decided). */
  editingKept?: boolean;
  /** `&remove-note=<id>`: the confirmation, where it is the reader's own. */
  removing?: string;
  /** The text kept after a refusal. */
  kept?: string;
  error?: string;
  /** The banner of the write just done, said once. */
  said?: string;
}

export interface LinkInspection {
  place: InspectorPlace;
  linkId: string;
  /** `undefined` on the server, which cannot read a link by id (GG3d1 question 4 (a)). */
  details?: InspectorLinkDetails;
  /** The link's events' noun (`eventsNoun`, from its source's `endpoint_kind`); "events" where the caller cannot tell. */
  noun: EventsNoun;
  types?: readonly NamedType[];
  history: InspectorAnswer<LinkHistory>;
  events: InspectorAnswer<InspectorEventPage>;
  notes: InspectorAnswer<InspectorNote[]>;
  /** GG3d2: whether the reader may write notes here, and the address's own note ask (`&change-note=`, `&remove-note=`), a refusal to
   * say with the text kept, and the banner of the write just done. Absent: no form (the reader may not write, or the caller does not
   * know). */
  notesWrite?: NotesWrite;
  /** GG3d2: the module offers *Change this link* (it alone knows the link's type, ends, marking and whether it was drawn). */
  changeOffered?: boolean;
}

/** The parts of a selected link: details, history, events and notes, and what is left out. */
export function linkInspection(input: LinkInspection): InspectorView {
  const { place, linkId, details } = input;
  const typeName = details ? linkTypeName(details.type, input.types ?? []) : "";
  const parts: InspectorPart[] = [];
  parts.push(
    details
      ? part("details", INSPECTOR_WORDS.details, {
          facts: [
            { term: INSPECTOR_WORDS.type, value: typeName },
            { term: INSPECTOR_WORDS.from, value: details.from },
            { term: INSPECTOR_WORDS.to, value: details.to },
            ...(details.classification ? [{ term: INSPECTOR_WORDS.marking, value: details.classification }] : []),
            ...(details.interval ? [{ term: INSPECTOR_WORDS.dates, value: intervalText(details.interval, { dateOnly: true }) }] : []),
            ...propertyFacts(details.properties),
          ],
          // GG3d2: the module's own form, which it alone can draw; the server never offers it.
          actions: input.changeOffered ? [{ kind: "change-link", words: CHANGE_WORDS.open, href: linkHref(place, linkId) }] : [],
        })
      : part("details", INSPECTOR_WORDS.details, { says: [INSPECTOR_WORDS.linkDetailsElsewhere] }),
  );

  // History: newest first, as the route sends it; when and why, and what changed in words; never who.
  const history = failed(input.history, INSPECTOR_WORDS.history);
  if (history) parts.push(part("history", INSPECTOR_WORDS.history, { says: history }));
  else if (input.history.kind === "ok") {
    const { changes, truncated } = input.history.body;
    parts.push(
      part("history", INSPECTOR_WORDS.history, {
        says: [...(changes.length === 0 ? [INSPECTOR_WORDS.noChanges] : []), ...(truncated ? [INSPECTOR_WORDS.truncated] : [])],
        items: changes.map((change) => ({ text: INSPECTOR_WORDS.changeAt(inspectorWhen(change.changed_at), change.reason), lines: describeChange(change) })),
      }),
    );
  }

  // Events: a page of 50, newest first, "Emails 1 to 50 of 312", Newer and Older, an email's Read to GG3b's reader.
  const words = nounWords(input.noun);
  const events = failed(input.events, words.title);
  if (events) parts.push(part("events", words.title, { says: events }));
  else if (input.events.kind === "ok") {
    const page = input.events.body;
    const shown = page.events.length;
    const actions: InspectorAction[] = [];
    if (page.offset > 0) {
      const to = Math.max(0, page.offset - INSPECTOR_EVENTS_PAGE);
      actions.push({ kind: "events", words: INSPECTOR_WORDS.newer, href: linkHref(place, linkId, to), offset: to });
    }
    if (page.offset + shown < page.total && shown > 0) {
      const to = page.offset + shown;
      actions.push({ kind: "events", words: INSPECTOR_WORDS.older, href: linkHref(place, linkId, to), offset: to });
    }
    parts.push(
      part("events", words.title, {
        says: page.total === 0 || shown === 0 ? [page.total === 0 ? INSPECTOR_WORDS.noEvents(input.noun) : INSPECTOR_WORDS.eventsRange(words.title, page.offset, page.offset, page.total)] : [INSPECTOR_WORDS.eventsRange(words.title, page.offset + 1, page.offset + shown, page.total)],
        items: page.events.map((event) => {
          const subject = subjectOf(event);
          return {
            text: `${subject}, ${inspectorWhen(event.occurred_at)}`,
            lines: [],
            ...(input.noun === "emails" ? { link: { href: readerHref(place.caseId, event.event_id), words: INSPECTOR_WORDS.read, name: INSPECTOR_WORDS.readThe(words.one, subject) } } : {}),
          };
        }),
        actions,
      }),
    );
  }

  // Notes: newest first; a note's time, "edited" with its time, and "yours" for the reader's own; no author.
  const notes = failed(input.notes, INSPECTOR_WORDS.notes);
  if (notes) parts.push(part("notes", INSPECTOR_WORDS.notes, { says: notes }));
  else if (input.notes.kind === "ok") {
    const list = input.notes.body;
    const write = input.notesWrite;
    const may = write?.may === true;
    const here = linkHref(place, linkId);
    // GG3d2: a note's own *Change* and *Remove* only where it is the reader's (`mine`), and only to a reader who may write here.
    const ownLinks = (note: InspectorNote) =>
      may && note.mine
        ? {
            links: [
              { href: `${here}&change-note=${encodeURIComponent(note.id)}`, words: NOTE_WORDS.change, name: NOTE_WORDS.changeName(note.body) },
              { href: `${here}&remove-note=${encodeURIComponent(note.id)}`, words: NOTE_WORDS.remove, name: NOTE_WORDS.removeName(note.body) },
            ],
          }
        : {};
    const box = (value: string) => ({ name: "body", id: "inspector-note-body", label: NOTE_WORDS.label, hint: NOTE_WORDS.hint, value });
    const editing = may && write?.editing !== undefined ? list.find((n) => n.id === write.editing && n.mine) : undefined;
    const removing = may && write?.removing !== undefined ? list.find((n) => n.id === write.removing && n.mine) : undefined;
    const error = write?.error === undefined ? {} : { error: write.error };
    const forms: InspectorForm[] = !may
      ? []
      : removing
        ? [{ id: "remove-note", title: NOTE_WORDS.removeTitle, action: here, hidden: [{ name: "action", value: "remove-note" }, { name: "note", value: removing.id }], says: [NOTE_WORDS.removeSays, removing.body], ...error, submit: NOTE_WORDS.removeYes, cancel: { href: here, words: NOTE_WORDS.cancel } }]
        : editing || write?.editingKept !== undefined
          ? [{ id: "change-note", title: NOTE_WORDS.changeTitle, action: here, hidden: [{ name: "action", value: "change-note" }, { name: "note", value: editing?.id ?? write?.editing ?? "" }], textarea: box(write?.kept ?? editing?.body ?? ""), says: [], ...error, submit: NOTE_WORDS.save, cancel: { href: here, words: NOTE_WORDS.cancel } }]
          : [{ id: "add-note", title: NOTE_WORDS.addTitle, action: here, hidden: [{ name: "action", value: "add-note" }], textarea: box(write?.kept ?? ""), says: [], ...error, submit: NOTE_WORDS.add }];
    parts.push(
      part("notes", INSPECTOR_WORDS.notes, {
        says: [...(write?.said ? [write.said] : []), ...(list.length === 0 ? [INSPECTOR_WORDS.noNotes] : [])],
        items: list.map((note) => ({
          text: note.body,
          lines: [[inspectorWhen(note.created_at), ...(note.edited_at ? [INSPECTOR_WORDS.edited(inspectorWhen(note.edited_at))] : []), ...(note.mine ? [INSPECTOR_WORDS.yours] : [])].join(", ")],
          ...ownLinks(note),
        })),
        forms,
      }),
    );
  }
  parts.push(part("left-out", INSPECTOR_WORDS.leftOutTitle, { says: [INSPECTOR_WORDS.leftOut] }));
  return { heading: details ? `${typeName}, from ${details.from} to ${details.to}` : INSPECTOR_WORDS.linkHeading, parts };
}

/** A node the caller holds in its store. */
export interface InspectorNodeDetails {
  type: string;
  classification?: string;
  properties: Record<string, unknown>;
  /** Its links in the working set, by type name. */
  links: Record<string, number>;
  /** PV-GRAPH item 5: each link's other end, by the link's type and the item's name (never its id as words: rule 7). Absent: only the
   * counts are known. */
  neighbours?: readonly InspectorNeighbour[];
  /** G4 GRAPH (d): its provenance as the stream sent it: the state, when first seen and last confirmed, and how many source records
   * (never which: rule 7), or that they are withheld (ADR-130 Amendment 2). Absent where the caller does not hold the item (the server). */
  provenance?: InspectorProvenance;
}

/** One link of the item, by the item at its other end. */
export interface InspectorNeighbour {
  id: string;
  linkType: string;
  /** Its name as the canvas labels it; empty where the canvas has none (the item's type then names it). */
  name: string;
  type?: string;
}

/** How many of an item's links the panel lists; the rest are said with the total (rule 2). */
export const INSPECTOR_LINKS_LISTED = 50;

export interface InspectorProvenance {
  state: string;
  firstSeen: string;
  lastConfirmed?: string | null;
  sources: number;
  withheld?: boolean;
}

/** Where an item or a link came from, in plain words (REQ-058), the Matrix's *Source* column's and the Inspector's alike; what a model
 * proposed still says so until a person confirms it (rule 5). */
export function provenancePlain(state: string): string {
  switch (state) {
    case "inferred":
      return "Inferred by a model, not yet confirmed";
    case "unresolved":
      return "Not yet matched";
    default:
      return "Recorded";
  }
}

const DAY_WORDS = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dayOf = (when: string): string | undefined => {
  const at = new Date(when);
  return Number.isNaN(at.getTime()) ? undefined : DAY_WORDS.format(at);
};

/** The Provenance part's facts: its source in words, when it was first seen and last confirmed, and how many records it was read from. */
function provenanceFacts(p: InspectorProvenance): InspectorFact[] {
  const first = dayOf(p.firstSeen);
  const confirmed = p.lastConfirmed ? dayOf(p.lastConfirmed) : undefined;
  return [
    { term: INSPECTOR_WORDS.source, value: provenancePlain(p.state) },
    ...(first ? [{ term: INSPECTOR_WORDS.firstSeen, value: first }] : []),
    ...(confirmed ? [{ term: INSPECTOR_WORDS.lastConfirmed, value: confirmed }] : []),
    { term: INSPECTOR_WORDS.readFrom, value: p.withheld === true ? INSPECTOR_WORDS.sourcesWithheld : INSPECTOR_WORDS.sourceRecords(p.sources) },
  ];
}

/** One shared-contacts ask: its link type, the limit asked, and the answer. */
export interface ContactsAsk {
  edgeType: string;
  limit: number;
  answer: InspectorAnswer<InspectorContacts>;
}

export interface NodeInspection {
  place: InspectorPlace;
  nodeId: string;
  /** `undefined` on the server, which cannot read a node by id. */
  details?: InspectorNodeDetails;
  /** The link types its type can start (`contactTypes`); `undefined` where the caller does not know its type. */
  contactTypes?: readonly NamedType[];
  types?: readonly NamedType[];
  /** The asks made so far, each by its link type. */
  asks: readonly ContactsAsk[];
  /** GG3d3: whether the reader holds `trace_ownership` (the link to the risk page), or that it could not be read. Absent: not asked. */
  risk?: { may: boolean } | { unread: true };
  /** PV-GRAPH item 5: the addresses of the row's first two links, which only the caller can make (the map's page and Find connections are
   * the page service's own). Absent: neither is offered. */
  jumps?: { map?: string; relationships?: string };
}

/** GG3d3: the risk page's address, with the name the panel showed (said there as "the item you chose", never trusted beyond it). */
export const riskHref = (caseId: string, nodeId: string, name?: string): string =>
  "/cases/risk?case=" + encodeURIComponent(caseId) + "&node=" + encodeURIComponent(nodeId) + (name ? "&name=" + encodeURIComponent(name) : "");

/** The parts of a selected item: details, its links by type, who shares its contacts, and what is left out. */
export function nodeInspection(input: NodeInspection): InspectorView {
  const { place, nodeId, details } = input;
  const parts: InspectorPart[] = [];
  const name = details ? inspectorName(details) : "";
  if (details) {
    // PV-GRAPH item 5: its name said as a fact (a person's is made of its parts, which stay), and its own `name` not said a second time.
    const named = namedLabel({ type: details.type, properties: details.properties } as never);
    const own = named === undefined || named === null ? details.properties : Object.fromEntries(Object.entries(details.properties).filter(([key]) => key !== "name"));
    parts.push(
      part("details", INSPECTOR_WORDS.details, {
        facts: [
          { term: INSPECTOR_WORDS.type, value: details.type },
          ...(named ? [{ term: INSPECTOR_WORDS.name, value: named }] : []),
          ...(details.classification ? [{ term: INSPECTOR_WORDS.marking, value: details.classification }] : []),
          ...propertyFacts(own),
          ...(details.provenance ? [{ term: INSPECTOR_WORDS.source, value: provenancePlain(details.provenance.state) }] : []),
        ],
      }),
    );
    if (details.provenance) parts.push(part("provenance", INSPECTOR_WORDS.provenance, { facts: provenanceFacts(details.provenance) }));
    const typeNames = input.types ?? [];
    const total = Object.values(details.links).reduce((sum, count) => sum + count, 0);
    if (details.neighbours) {
      // Each link by its type's name and its other end's, in that order; the first listed, the rest said with the total (rule 2).
      const listed = details.neighbours
        // An item the canvas cannot name is said by its type, never as a link with no words (the review's S1).
        .map((other) => ({ ...other, name: other.name.trim() !== "" ? other.name : INSPECTOR_WORDS.noName(other.type ?? "item"), typeName: linkTypeName(other.linkType, typeNames) }))
        .sort((a, b) => a.typeName.localeCompare(b.typeName) || a.name.localeCompare(b.name));
      const all = Math.max(total, listed.length);
      const shown = listed.slice(0, INSPECTOR_LINKS_LISTED);
      parts.push(
        part("links", INSPECTOR_WORDS.links(all), {
          says: all === 0 ? [INSPECTOR_WORDS.noLinks] : shown.length < all ? [INSPECTOR_WORDS.linksListed(shown.length, all)] : [],
          items: shown.map((other) => ({ text: INSPECTOR_WORDS.linkTo(other.typeName), lines: [], link: { href: nodeHref(place, other.id), words: other.name, name: INSPECTOR_WORDS.showIn(other.name), go: other.id } })),
        }),
      );
    } else {
      const byType = Object.entries(details.links).sort(([a], [b]) => a.localeCompare(b));
      parts.push(
        part("links", INSPECTOR_WORDS.links(total), {
          says: byType.length === 0 ? [INSPECTOR_WORDS.noLinks] : [],
          items: byType.map(([type, count]) => ({ text: INSPECTOR_WORDS.linkCount(linkTypeName(type, typeNames), count), lines: [] })),
        }),
      );
    }
  } else parts.push(part("details", INSPECTOR_WORDS.details, { says: [INSPECTOR_WORDS.itemDetailsElsewhere] }));

  // Who shares its contacts: one ask per link type its type can start, each read only when asked; every cut said with the total.
  const types = input.contactTypes ?? [];
  const asked = new Map(input.asks.map((ask) => [ask.edgeType, ask]));
  const listed = input.contactTypes === undefined ? [...asked.keys()].map((name) => ({ name })) : types;
  const groups = listed.map((type) => {
    const typeName = linkTypeName(type.name, input.types ?? types);
    const ask = asked.get(type.name);
    if (!ask) return { title: INSPECTOR_WORDS.contactsBy(typeName), says: [], items: [], actions: [{ kind: "contacts" as const, words: INSPECTOR_WORDS.askContacts(typeName), href: nodeHref(place, nodeId, { edgeType: type.name, limit: CONTACTS_FIRST }), edgeType: type.name, limit: CONTACTS_FIRST }] };
    const gone = failed(ask.answer as InspectorAnswer<unknown>, INSPECTOR_WORDS.contactsBy(typeName));
    if (gone || ask.answer.kind !== "ok") return { title: INSPECTOR_WORDS.contactsBy(typeName), says: gone ?? [], items: [], actions: [] };
    const { contacts, total } = ask.answer.body;
    const shown = contacts.length;
    const more = Math.min(CONTACTS_MAX, ask.limit + CONTACTS_STEP);
    const says = total === 0 ? [INSPECTOR_WORDS.nobodyShares] : shown >= total ? [INSPECTOR_WORDS.allShown(total)] : ask.limit >= CONTACTS_MAX ? [INSPECTOR_WORDS.mostShown(total, shown), INSPECTOR_WORDS.maxShown(shown, total)] : [INSPECTOR_WORDS.mostShown(total, shown)];
    return {
      title: INSPECTOR_WORDS.contactsBy(typeName),
      says,
      items: contacts.map((contact) => ({ text: `${inspectorName(contact.node)}, ${INSPECTOR_WORDS.shares(contact.shared)}`, lines: [] })),
      actions: shown < total && ask.limit < CONTACTS_MAX ? [{ kind: "contacts" as const, words: INSPECTOR_WORDS.showMore, href: nodeHref(place, nodeId, { edgeType: type.name, limit: more }), edgeType: type.name, limit: more }] : [],
    };
  });
  parts.push(
    part("contacts", INSPECTOR_WORDS.contacts, {
      says: input.contactTypes === undefined ? (groups.length === 0 ? [INSPECTOR_WORDS.contactsElsewhere] : []) : types.length === 0 ? [INSPECTOR_WORDS.noContactTypes] : [],
      groups,
    }),
  );
  // GG3d3: a reader whose rights could not be read is told so, and offered no link to the risk page.
  if (input.risk && "unread" in input.risk) parts.push(part("risk", INSPECTOR_WORDS.risk, { says: [INSPECTOR_WORDS.riskUnread] }));
  parts.push(part("left-out", INSPECTOR_WORDS.leftOutTitle, { says: [INSPECTOR_WORDS.leftOut] }));
  // PV-GRAPH item 5: the row under the heading; the risk page linked only for a reader the route would answer (`trace_ownership`).
  const shownName = details ? name : undefined;
  const jumps: InspectorJump[] = [
    ...(input.jumps?.map ? [{ kind: "map" as const, href: input.jumps.map, words: INSPECTOR_WORDS.showOnMap, name: shownName ? `${INSPECTOR_WORDS.showOnMap}: ${shownName}` : INSPECTOR_WORDS.showOnMap }] : []),
    ...(input.jumps?.relationships ? [{ kind: "relationships" as const, href: input.jumps.relationships, words: INSPECTOR_WORDS.relationships, name: shownName ? `${INSPECTOR_WORDS.relationships} of ${shownName}` : INSPECTOR_WORDS.relationships }] : []),
    ...(input.risk && "may" in input.risk && input.risk.may ? [{ kind: "risk" as const, href: riskHref(place.caseId, nodeId, shownName), words: INSPECTOR_WORDS.risk, name: INSPECTOR_WORDS.riskName(shownName) }] : []),
  ];
  return {
    heading: details ? `${details.type}: ${name}` : INSPECTOR_WORDS.itemHeading,
    ...(details?.classification ? { marking: details.classification } : {}),
    ...(jumps.length > 0 ? { jumps } : {}),
    parts,
  };
}

/** The panel with nothing selected. */
export function emptyInspection(): InspectorView {
  return { heading: INSPECTOR_WORDS.panel, parts: [] };
}

/** Every word the view holds, in reading order: the parity of the module's drawing and the server's (GG3d1 case 13). */
export function inspectionText(view: InspectorView): string[] {
  const out: string[] = [view.heading, ...(view.marking ? [view.marking] : []), ...(view.jumps ?? []).map((j) => j.words)];
  const item = (i: InspectorItem): string[] => [i.text, ...i.lines, ...(i.link ? [i.link.words] : []), ...(i.links ?? []).map((l) => l.words)];
  const form = (f: InspectorForm): string[] => [f.title, ...(f.error ? [f.error] : []), ...f.says, ...(f.textarea ? [f.textarea.label, f.textarea.hint] : []), f.submit, ...(f.cancel ? [f.cancel.words] : [])];
  for (const p of view.parts) {
    out.push(p.title, ...p.says, ...p.facts.flatMap((f) => [f.term, f.value]), ...p.items.flatMap(item), ...p.actions.map((a) => a.words));
    for (const g of p.groups) out.push(g.title, ...g.says, ...g.items.flatMap(item), ...g.actions.map((a) => a.words));
    out.push(...p.forms.flatMap(form));
  }
  return out;
}
