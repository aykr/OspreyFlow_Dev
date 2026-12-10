// An entity's own picture on the live graph, with no DOM in it (slice GG2h1; ADR-105; scenario GW146 to GW159). The page module draws what
// these give, and the pages' Vitest suite runs them as they are (`test/govuk/live-pictures.test.ts`).
//
// **Setting one adds evidence.** A picture is an image Document that `DEPICTS` the item, added as any file is: a marking from the
// deployment's own scheme (`GET /v1/handling-scheme`, in its order) and a legal basis, which is required. It is sent as a browser's form
// upload through the page service's `/v1` forwarder, which reads the form's anti-forgery token as its first part, before any byte of the
// file, and translates the rest into the route's raw `PUT` (`server/formUpload.ts`): the fields to the query, the file part's name to
// `?name=`, the bytes raw. Nothing here checks a file's type or size: the route does, and its words are said as they come (an SVG is the
// route's 415). Removing one puts the item back to its type's drawing; the picture is kept in the case.
//
// **Reading them.** Which items on this reader's canvas have a picture they may see is the batch read (`POST …/pictures`), and each picture
// the file (`GET …/nodes/{id}/picture`), both through the shared package's `canvas/entityPictures.ts` with the page's token; an item whose
// picture is marked above the reader is answered as having none, so nothing on the page says one exists (rule 3).
import type { PictureApi } from "@ospreyflow/glass-shared";

export const PICTURE_WORDS = {
  menu: "Set picture…",
  has: "This item has a picture of its own.",
  none: "No picture of its own: it is drawn as its type.",
  /** The thumbnail's alt (the owner's condition for 0.7.5, 10 December 2026): it names the item, as the board's pictures do. */
  alt: (name: string): string => (name.trim() === "" ? "Picture of an item with no name" : `Picture of ${name}`),
  needFile: "Choose a picture file. Nothing was sent.",
  needBasis: "Give the legal basis for adding this picture. Nothing was sent.",
  sending: "Sending the picture…",
  set: "The picture was set. Any earlier one is kept in the case.",
  removed: "The picture was removed. It is kept in the case, and the item is drawn as its type again.",
  editor: "You need the Editor level on this case to change its pictures.",
  gone: "That item is no longer on the graph.",
  noPicture: "That item has no picture of its own to remove.",
  unreachable: "The service could not be reached. Nothing was changed. Try again.",
  failed: (status: number): string => `The picture could not be changed (${status}). Try again.`,
} as const;

/** The link a picture Document has to the item it shows (ADR-105). */
export const DEPICTS = "DEPICTS";

/** The shared picture store's address for this page (`canvas/entityPictures.ts`): the page's own origin, through the `/v1` forwarder, which
 * adds the person's credential on the server, so none is held here; the page's anti-forgery token on each `POST`. */
export function pictureApiFor(caseId: string, csrf: string): PictureApi {
  return { apiBaseUrl: "", bearerToken: "", investigationId: caseId, csrfToken: csrf };
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
const nodePath = (caseId: string, nodeId: string): string => `/v1/investigations/${encodeURIComponent(caseId)}/nodes/${encodeURIComponent(nodeId)}/picture`;

/** The entity types a picture may depict: `DEPICTS`'s `to` in `GET /v1/ontology`'s answer; none for anything else. */
export function depictableTypes(body: unknown): Set<string> {
  const types = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["edge_types"] : undefined;
  if (!Array.isArray(types)) return new Set();
  const depicts = types.find((t): t is { to?: unknown } => typeof t === "object" && t !== null && (t as Record<string, unknown>)["name"] === DEPICTS);
  return new Set(Array.isArray(depicts?.to) ? depicts.to.filter((name): name is string => typeof name === "string") : []);
}

/** What the page says of a refusal: the route's own words where it gives them (`detail` as a sentence), its level as the page words it. */
export function refusalSaid(status: number, body: unknown): string {
  const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  if (status === 403) return PICTURE_WORDS.editor;
  if (record["error"] === "node_not_found") return PICTURE_WORDS.gone;
  if (record["error"] === "picture_not_found") return PICTURE_WORDS.noPicture;
  const detail = record["detail"];
  if (typeof detail === "string" && detail.trim() !== "" && status !== 401) return detail;
  return PICTURE_WORDS.failed(status);
}

/** The legal basis as it is sent: trimmed; `null` while there are no words. */
export function legalBasisOf(typed: string): string | null {
  const trimmed = typed.trim();
  return trimmed === "" ? null : trimmed;
}

/** Each item's `DEPICTS` links on the store, as a signature: an item whose links change has its picture read again. */
export function depictionsOf(links: Iterable<{ id: string; type: string; target: string }>): Map<string, string> {
  const by = new Map<string, string[]>();
  for (const link of links) if (link.type === DEPICTS) (by.get(link.target) ?? by.set(link.target, []).get(link.target))?.push(link.id);
  return new Map([...by].map(([id, ids]) => [id, ids.sort().join(" ")]));
}

/** The items whose picture must be read again: new to the canvas, or whose `DEPICTS` links changed since `before`. */
export function picturesToRead(items: readonly string[], known: ReadonlySet<string>, before: ReadonlyMap<string, string>, now: ReadonlyMap<string, string>): string[] {
  return items.filter((id) => !known.has(id) || (before.get(id) ?? "") !== (now.get(id) ?? ""));
}

export function pictureCalls(caseId: string, csrf: string, fetcher: Fetcher = (u, i) => fetch(u, i)) {
  const said = async (answer: Response): Promise<string> => {
    let body: unknown = undefined;
    try {
      body = await answer.json();
    } catch {
      body = undefined;
    }
    return refusalSaid(answer.status, body);
  };
  return {
    /** The deployment's markings, lowest first; `["OFFICIAL"]` when the scheme cannot be read. */
    async markings(): Promise<string[]> {
      try {
        const answer = await fetcher("/v1/handling-scheme", { credentials: "same-origin", headers: { Accept: "application/json" } });
        const body = answer.ok ? ((await answer.json()) as { classification?: unknown }) : {};
        const order = Array.isArray(body.classification) ? body.classification.filter((c): c is string => typeof c === "string") : [];
        return order.length > 0 ? order : ["OFFICIAL"];
      } catch {
        return ["OFFICIAL"];
      }
    },
    /** Sets `file` as the item's own picture: one multipart form, its anti-forgery token first. `null`, or the refusal in words. */
    async set(nodeId: string, file: Blob & { name: string }, classification: string, legalBasis: string): Promise<string | null> {
      const form = new FormData();
      form.append("_csrf", csrf);
      form.append("classification", classification);
      form.append("legal_basis", legalBasis);
      form.append("file", file, file.name);
      try {
        const answer = await fetcher(nodePath(caseId, nodeId), { method: "POST", credentials: "same-origin", headers: { Accept: "application/json" }, body: form });
        return answer.ok ? null : await said(answer);
      } catch {
        return PICTURE_WORDS.unreachable;
      }
    },
    /** Puts the item back to its type's drawing; its picture is kept in the case. `null`, or the refusal in words. */
    async remove(nodeId: string): Promise<string | null> {
      try {
        const answer = await fetcher(nodePath(caseId, nodeId), { method: "DELETE", credentials: "same-origin", headers: { Accept: "application/json", "X-CSRF-Token": csrf } });
        return answer.ok ? null : await said(answer);
      } catch {
        return PICTURE_WORDS.unreachable;
      }
    },
  };
}
