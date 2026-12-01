// One entity's own picture (ADR-105): an image Document that `DEPICTS` it, held in the case as
// evidence. This keeps, for each node in view, the small picture the canvas draws inside it, made the
// way ADR-079 makes a type's picture (`thumbnailFromFile`), so only a raster data address that passes
// the strict check is ever drawn. The server decides which pictures the analyst may see; a node it
// does not answer for has none.
//
// The thumbnail step draws on a canvas, so it is the browser's: it is handed in (`bindEntityThumbnail`), by the
// workspace's own `canvas/entityPictures.ts`, which binds `thumbnailFromFile` (ADR-152 R2, PL4 slice D3e).

/** Makes the small picture a node is drawn with from a fetched picture's bytes: a data address, or a refusal. */
export type EntityThumbnail = (blob: Blob) => Promise<string>;

let makeThumbnail: EntityThumbnail | null = null;

/** Hands in the thumbnail step. Until it is, a fetched picture cannot be drawn and the node keeps its type's picture. */
export function bindEntityThumbnail(make: EntityThumbnail): void {
  makeThumbnail = make;
}

interface Held {
  documentId: string;
  dataUrl: string;
}

let pictures = new Map<string, Held>();
const listeners = new Set<() => void>();

function changed(): void {
  listeners.forEach((listener) => listener());
}

/** The picture drawn inside node `nodeId`, if it has one of its own. */
export function entityPictureFor(nodeId: string): string | undefined {
  return pictures.get(nodeId)?.dataUrl;
}

export function onEntityPicturesChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Forgets every picture, as when the case changes. */
export function forgetEntityPictures(): void {
  if (pictures.size === 0) return;
  pictures = new Map();
  changed();
}

/** For tests: holds `dataUrl` as node `nodeId`'s picture. */
export function setEntityPictureForTest(nodeId: string, dataUrl: string): void {
  pictures = new Map(pictures).set(nodeId, { documentId: `test:${nodeId}`, dataUrl });
  changed();
}

export interface PictureApi {
  apiBaseUrl: string;
  /** The person's bearer; empty where the page service holds it and adds it on the server (the GOV.UK tree's forwarder, GG2h1). */
  bearerToken: string;
  investigationId: string;
  /** The page's anti-forgery token, sent as `X-CSRF-Token` on a write or a `POST` read through the page service (GG2h1); none in the
   * workspace, whose nginx needs none. */
  csrfToken?: string;
}

/** The headers a call carries: the bearer where there is one, the anti-forgery token where the page has one, and `extra`. */
function headersOf(api: PictureApi, extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...(api.bearerToken === "" ? {} : { Authorization: `Bearer ${api.bearerToken}` }),
    ...(api.csrfToken === undefined ? {} : { "X-CSRF-Token": api.csrfToken }),
    ...extra,
  };
}

function caseUrl(api: PictureApi, rest: string): string {
  return `${api.apiBaseUrl}/v1/investigations/${encodeURIComponent(api.investigationId)}${rest}`;
}

function nodeUrl(api: PictureApi, nodeId: string): string {
  return caseUrl(api, `/nodes/${encodeURIComponent(nodeId)}/picture`);
}

async function thumbnailOf(api: PictureApi, nodeId: string): Promise<string> {
  const response = await fetch(nodeUrl(api, nodeId), { headers: headersOf(api) });
  if (!response.ok) throw new Error(`picture ${response.status}`);
  // The blob itself, not wrapped in a `File`: nothing reads a name, and a `File` built from a blob
  // of another realm is refused by some environments (jsdom 29 on Node 22), which left a fetched
  // picture undrawn.
  if (!makeThumbnail) throw new Error("no thumbnail step is bound");
  return makeThumbnail(await response.blob());
}

/** Asks which of `nodeIds` have a picture of their own and fetches any not already held; a node the
 * server no longer answers for loses its picture. A picture that cannot be fetched or drawn is left
 * out: the node shows its type's picture instead. */
export async function loadEntityPictures(api: PictureApi, nodeIds: readonly string[]): Promise<void> {
  if (nodeIds.length === 0) return;
  const response = await fetch(caseUrl(api, "/pictures"), {
    method: "POST",
    headers: headersOf(api, { "Content-Type": "application/json" }),
    body: JSON.stringify({ node_ids: nodeIds }),
  });
  if (!response.ok) return;
  const found = (await response.json()) as { node_id: string; document_id: string }[];
  const answered = new Map(found.map((p) => [p.node_id, p.document_id]));
  const next = new Map(pictures);
  let moved = false;
  for (const nodeId of nodeIds) {
    const documentId = answered.get(nodeId);
    const held = next.get(nodeId);
    if (documentId === undefined) {
      if (held) {
        next.delete(nodeId);
        moved = true;
      }
      continue;
    }
    if (held?.documentId === documentId) continue;
    try {
      next.set(nodeId, { documentId, dataUrl: await thumbnailOf(api, nodeId) });
      moved = true;
    } catch {
      if (held) {
        next.delete(nodeId);
        moved = true;
      }
    }
  }
  if (!moved) return;
  pictures = next;
  changed();
}

async function refusal(response: Response): Promise<string> {
  let body: { error?: string; detail?: string } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    // no body
  }
  if (response.status === 413) return "That picture is larger than the upload limit.";
  if (response.status === 403) return "Changing a picture needs Editor access to this case.";
  if (response.status === 415) return "That file is not a picture: png, jpeg, webp or gif.";
  if (body.error === "node_not_found") return "That entity is no longer in the view.";
  if (body.error === "picture_not_found") return "That entity has no picture of its own to remove.";
  return body.detail ?? `The picture was refused (${response.status}).`;
}

/** Sets `file` as node `nodeId`'s own picture, under `classification` and `legalBasis`. Resolves to
 * the deltas the server returned; rejects with a sentence for the analyst. */
export async function setEntityPicture(
  api: PictureApi,
  nodeId: string,
  file: File,
  classification: string,
  legalBasis: string,
): Promise<unknown[]> {
  const query = new URLSearchParams({ name: file.name, classification, legal_basis: legalBasis });
  let response: Response;
  try {
    response = await fetch(`${nodeUrl(api, nodeId)}?${query.toString()}`, {
      method: "PUT",
      headers: headersOf(api, { "Content-Type": "application/octet-stream" }),
      body: file,
    });
  } catch {
    throw new Error("The server could not be reached.");
  }
  if (!response.ok) throw new Error(await refusal(response));
  const result = (await response.json()) as { deltas: unknown[] };
  await loadEntityPictures(api, [nodeId]);
  return result.deltas;
}

/** Puts node `nodeId` back to its type's picture; its own is kept as evidence. */
export async function removeEntityPicture(api: PictureApi, nodeId: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(nodeUrl(api, nodeId), {
      method: "DELETE",
      headers: headersOf(api),
    });
  } catch {
    throw new Error("The server could not be reached.");
  }
  if (!response.ok) throw new Error(await refusal(response));
  if (pictures.has(nodeId)) {
    pictures = new Map(pictures);
    pictures.delete(nodeId);
    changed();
  }
  return response.json();
}
