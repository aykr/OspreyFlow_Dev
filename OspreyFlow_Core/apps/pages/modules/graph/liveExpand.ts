// Expanding the case's live working set from the GOV.UK page, with no browser in it (slice GG2f1a; scenario GW27 to GW41;
// `spec/02_GLASS_FRONTEND.md` §3.1's expansion budget and "At the working set's cap", §3.1d's menu): the calls the module makes through the
// page service's `/v1` forwarder (`server/forward.ts`: same origin, the page's `X-CSRF-Token`, no credential; the forwarder adds the
// person's bearer on the server), what each answer is read as, the menu's entries, and the words. The page module wires these to the DOM
// (`liveExpandUi.ts`).
//
// What an expansion adds is drawn from the stream's frame, as every other reader's is: an answer's own `delta` is read only for whether it
// brought anything new, and is never applied (the store would otherwise see the same change twice). `clusters` is not read (GG4i's).
// The cap's sentence is the shared one (`capSentence`), the gate is the shared one (`gateExpansion`, 500), and so is every notice the
// workspace canvas says after an expansion (`describeEmptyExpansion`, `expansionLinksNotice`, `linksAmongNotice`).
import { capSentence, edgeTypesOfferedFor, linkTypeName, previewCountFrom } from "@ospreyflow/glass-shared";
import type { LimitExceeded, NamedType, PreviewCount } from "@ospreyflow/glass-shared";

const COUNT = new Intl.NumberFormat("en-GB");
const figure = (n: number): string => COUNT.format(n);

export const EXPAND_WORDS = {
  showLinksAmong: "Show links among the view",
  // The large expansion's prompt (`LargeExpansionPrompt.tsx`'s words).
  largeTitle: "Large expansion",
  expanding: (subject: string, relationship: string | null): string => `Expanding ${subject} by ${relationship === null ? "every relationship" : relationship.charAt(0).toLowerCase() + relationship.slice(1)}.`,
  wouldAdd: (n: PreviewCount): string => (n === "unavailable" ? "The size of this expansion could not be counted." : `This would add ${figure(n)} nodes, more than 500.`),
  addAll: (n: PreviewCount): string => (n === "unavailable" ? "Add all of them" : `Add all ${figure(n)}`),
  expandBy: (label: string, n: PreviewCount): string => `Expand by ${label} (${n === "unavailable" ? "count unavailable" : figure(n)})`,
  cancel: "Cancel",
  // The cap's refusal (`spec/02` §3.1 "At the working set's cap", word for word; `CapRefusalPrompt.tsx`).
  capTitle: "This expansion is too large",
  refused: (subject: string): string => `Expanding ${subject} was refused.`,
  nothingAdded: "Nothing has been added.",
  oneInstead: "Expand by one relationship instead",
  saveSmaller: "Save a smaller view…",
  batchSays: "Or run the whole expansion on the server as a batch job; its result opens as a saved view when it finishes.",
  batch: "Run as a batch job",
  batchName: "Name for the view (optional)",
  // The links among the view, past the cap: the same refusal.
  linksTitle: "Too many links to show",
  linksRefused: "Showing the links among the view was refused.",
  // An action's error.
  errorTitle: "Not done",
  failed: (status: number): string => `Expand failed (${status}). Try again.`,
  linksFailed: (status: number): string => `Showing the links failed (${status}). Try again.`,
  editorNeeded: "You need the Editor level on this case to change its graph.",
  // The R54 fixes' review (N2, REQ-044): the expansion's routes need the right to investigate; a reader without it is told so, never
  // that a count could not be counted or that the Editor level is needed.
  rightNeeded:
    "Expanding an item, or showing the links among the view, needs the right to investigate, which your account does not hold. Ask an administrator to give it to you.",
  gone: "This case is no longer there, so its graph cannot be changed.",
  close: "Close",
  // The menu (§3.1d).
  menuHeading: (type: string, name: string): string => `${type}: ${name}`,
  folded: (n: number): string => `${figure(n)} ${n === 1 ? "type" : "types"} with no links`,
  noTypes: "The link types could not be read, so this menu offers none. Enter on the item still expands it by every type.",
} as const;

export type Level = "viewer" | "editor" | "author";
export const canChange = (level: Level | undefined): boolean => level === "editor" || level === "author";

/** A link type as `GET /v1/ontology` gives it: its name, its ends and its label. */
export interface LinkType {
  name: string;
  from: string[];
  to: string[];
  label?: string | null;
  hidden?: boolean | null;
}

export interface Preview {
  /** How many items the expansion would add (the route's count is the size after it). */
  wouldAdd: PreviewCount;
  /** The asked type's links the reader may see (ADR-098 Amendment 8), the menu's figure. */
  linkCount: PreviewCount;
  wouldBreach: LimitExceeded | null;
  /** The route refused for want of the right to investigate (its 403 `right_required`): nothing was counted. */
  refusedRight?: true;
}

export type Written =
  | { kind: "done"; nodeIds: string[]; edgeIds: string[]; linksAmong: string | undefined; added: number }
  | { kind: "cap"; refused: LimitExceeded }
  | { kind: "editor" }
  | { kind: "right" }
  | { kind: "gone" }
  | { kind: "failed"; status: number };

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
/** A 403 for want of the right to investigate, as the Conduit's `require_right` answers it (`{"detail": {"error": "right_required"}}`). */
const wantsRight = (status: number, body: unknown): boolean => status === 403 && isObject(body) && isObject(body["detail"]) && body["detail"]["error"] === "right_required";
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** The cap's typed refusal (`LimitExceeded`), or `undefined` when the body is not one: a 409 that is not the cap's stays a failure. */
export function limitOf(body: unknown): LimitExceeded | undefined {
  if (!isObject(body) || body["error"] !== "limit_exceeded" || !isCount(body["cap"]) || !isCount(body["would_be"])) return undefined;
  return { error: "limit_exceeded", cap_kind: body["cap_kind"] === "nodes" ? "nodes" : "edges", cap: body["cap"], would_be: body["would_be"], options: ["save_as_view", "filter", "promote_to_batch"] };
}

/** The cap's sentence, then that nothing was added: the refusal's figure (`capSentence`, the one both front ends say). */
export const capSaid = (refused: LimitExceeded): string => capSentence(refused);

/** The request an expansion sends: the one item, depth 1, and the one type when one was chosen (no `edge_types` key for every type). */
export function requestOf(nodeId: string, type: string | null): { request: { node_ids: string[]; depth: 1; edge_types?: string[] } } {
  return { request: { node_ids: [nodeId], depth: 1, ...(type === null ? {} : { edge_types: [type] }) } };
}

/** The calls, each through the page's own origin with its anti-forgery token. */
export function expansionCalls(caseId: string, csrf: string, fetcher: Fetcher = (url, init) => fetch(url, init)) {
  const base = `/v1/investigations/${encodeURIComponent(caseId)}`;
  const post = (path: string, body: unknown): Promise<Response> =>
    fetcher(`${base}/${path}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(body) });
  const json = async (answer: Response): Promise<unknown> => {
    try {
      return await answer.json();
    } catch {
      return undefined;
    }
  };
  const written = async (answer: Response, read: (body: Json) => Written | undefined): Promise<Written> => {
    const body = await json(answer);
    if (answer.status === 409) {
      const refused = limitOf(body);
      return refused ? { kind: "cap", refused } : { kind: "failed", status: 409 };
    }
    if (wantsRight(answer.status, body)) return { kind: "right" };
    if (answer.status === 403) return { kind: "editor" };
    if (answer.status === 404) return { kind: "gone" };
    return (answer.ok && isObject(body) && read(body)) || { kind: "failed", status: answer.status };
  };
  return {
    /** The reader's level on the case, from the case list (as GR1a's page reads it); `undefined` when it cannot be read. */
    async level(): Promise<Level | undefined> {
      try {
        const answer = await fetcher("/v1/investigations", { credentials: "same-origin", headers: { Accept: "application/json" } });
        const body = answer.ok ? await json(answer) : undefined;
        const row = Array.isArray(body) ? body.find((r: unknown) => isObject(r) && r["id"] === caseId) : undefined;
        const level = isObject(row) ? row["level"] : undefined;
        return level === "viewer" || level === "editor" || level === "author" ? level : undefined;
      } catch {
        return undefined;
      }
    },
    /** The ontology's link types, the hidden ones left out; `undefined` when they cannot be read. */
    async linkTypes(): Promise<LinkType[] | undefined> {
      try {
        const answer = await fetcher("/v1/ontology", { credentials: "same-origin", headers: { Accept: "application/json" } });
        const body = answer.ok ? await json(answer) : undefined;
        const types = isObject(body) ? body["edge_types"] : undefined;
        if (!Array.isArray(types)) return undefined;
        return types.filter((t): t is LinkType => isObject(t) && typeof t["name"] === "string" && Array.isArray(t["from"]) && Array.isArray(t["to"]) && t["hidden"] !== true);
      } catch {
        return undefined;
      }
    },
    /** One `/expand/preview` (Viewer): a count that could not be read is `unavailable`, never 0. */
    async preview(nodeId: string, type: string | null, order: number): Promise<Preview> {
      const unread: Preview = { wouldAdd: "unavailable", linkCount: "unavailable", wouldBreach: null };
      try {
        const answer = await post("expand/preview", requestOf(nodeId, type));
        if (answer.status === 403 && wantsRight(403, await json(answer))) return { ...unread, refusedRight: true };
        const body = answer.ok ? await json(answer) : undefined;
        if (!isObject(body) || !isCount(body["candidate_node_count"])) return unread;
        return {
          wouldAdd: previewCountFrom({ ok: true, candidateNodeCount: body["candidate_node_count"] }, order),
          linkCount: isCount(body["link_count"]) ? body["link_count"] : "unavailable",
          wouldBreach: body["would_breach"] === null || body["would_breach"] === undefined ? null : (limitOf(body["would_breach"]) ?? null),
        };
      } catch {
        return unread;
      }
    },
    /** One `/expand` (Editor). */
    async expand(nodeId: string, type: string | null): Promise<Written> {
      try {
        return await written(await post("expand", requestOf(nodeId, type)), (body) => {
          const delta = body["delta"];
          if (!isObject(delta)) return undefined;
          const ids = (list: unknown): string[] => (Array.isArray(list) ? list.filter(isObject).map((item) => String(item["id"])) : []);
          const nodeIds = ids(delta["nodes"]);
          return { kind: "done", nodeIds, edgeIds: ids(delta["edges"]), linksAmong: typeof body["links_among"] === "string" ? body["links_among"] : undefined, added: nodeIds.length };
        });
      } catch {
        return { kind: "failed", status: 0 };
      }
    },
    /** One `/links-among` over these items, or every item in the view when `null` (Editor). */
    async linksAmong(nodeIds: string[] | null = null): Promise<Written> {
      try {
        return await written(await post("links-among", { node_ids: nodeIds }), (body) => (isCount(body["added"]) ? { kind: "done", nodeIds: [], edgeIds: [], linksAmong: undefined, added: body["added"] } : undefined));
      } catch {
        return { kind: "failed", status: 0 };
      }
    },
  };
}

export type ExpansionCalls = ReturnType<typeof expansionCalls>;

/** The link types offered on an item of `nodeType` (`edgeTypesOfferedFor`: either end, a wildcard end matching anything). */
export function offeredOn(types: readonly LinkType[], nodeType: string): LinkType[] {
  return edgeTypesOfferedFor(types as never, nodeType) as unknown as LinkType[];
}

export const labelOf = (type: string, types: readonly LinkType[]): string => linkTypeName(type, types as readonly NamedType[]);

export interface MenuEntry {
  type: string;
  says: string;
}

/** The menu's entries (§3.1d): each type with its figure, in the ontology's order; the types with none folded into one line. */
export function menuOf(types: readonly LinkType[], counts: Readonly<Record<string, PreviewCount>>): { shown: MenuEntry[]; folded: MenuEntry[] } {
  const entry = (t: LinkType): MenuEntry => ({ type: t.name, says: EXPAND_WORDS.expandBy(labelOf(t.name, types), counts[t.name] ?? "unavailable") });
  return { shown: types.filter((t) => counts[t.name] !== 0).map(entry), folded: types.filter((t) => counts[t.name] === 0).map(entry) };
}
