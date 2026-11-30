// Fetch wrappers for `POST /v1/investigations/{id}/links/{edge}/change` and `GET .../history`
// (`services/api/link_changes.py`, ADR-080). Same conventions as `linkNotesApi.ts`: Bearer auth,
// throw on a refusal with the server's own sentence and a `kind` the form words its message from.
// The shapes are written out here because they are not domain models (`schemas/generated` holds
// only those); they mirror `LinkChange`, `LinkChangeRequest` and `LinkChangeResult` in the server.
import type { Edge, Handling } from "../../../schemas/generated";
import type { DeltaReplaceEdge } from "../workingset/models";

export interface LinkChangeRecord {
  id: string;
  investigation_id: string;
  /** The link this change produced. */
  edge_id: string;
  /** The link it replaced. */
  previous_edge_id: string;
  changed_by: string;
  changed_at: string;
  reason: string;
  /** The type, properties, validity period and records behind the link, as they were … */
  before: LinkSnapshot;
  /** … and as they became. */
  after: LinkSnapshot;
}

export interface LinkSnapshot {
  type: string;
  properties: Record<string, unknown>;
  interval: { valid_from: string; valid_to: string | null } | null;
  occurrences: number;
  /** ADR-102: recorded on changes made since handling could be changed; absent on older ones. */
  handling?: Handling;
}

export interface LinkChangeInput {
  /** Required: why the link is being changed. */
  reason: string;
  type?: string;
  properties?: Record<string, unknown>;
  /** `null` clears the validity period; leaving the field out leaves it alone. */
  interval?: { valid_from: string; valid_to: string | null } | null;
  occurrences?: number;
  /** What stands behind the link (ADR-081 step B). Left out, the link keeps what stood behind it. */
  basis?: "direct" | "probabilistic";
  /** ADR-102: the link's handling. Left out, it is kept. */
  handling?: Handling;
  /** ADR-102: sent with a lower handling, which an Author must confirm. */
  confirm_lower?: boolean;
}

export interface LinkChangeResult {
  edge: Edge;
  delta: DeltaReplaceEdge;
  change: LinkChangeRecord;
}

export interface LinkHistory {
  changes: LinkChangeRecord[];
  truncated: boolean;
}

export type LinkChangeErrorKind =
  /** The link is not in this view, or the person may not see it — the server says one thing. */
  | "link_not_found"
  /** The reason is missing, or the ontology refuses the change. The message is the server's. */
  | "invalid"
  | "nothing_changed"
  /** A same-as or not-the-same link: confirmed or marked, not edited. */
  | "resolution_link"
  /** ADR-102: lowering a link's handling needs Author access. */
  | "lowering_needs_author"
  /** ADR-102: a lower handling was sent without the confirmation. */
  | "confirm_lower"
  /** ADR-143 C15: a link drawn on a board is changed there, by the person who drew it (a 409; slice GG3d2). */
  | "drawn_on_its_board"
  /** ADR-099 Amendment 15: a case reading a combined dataset cannot change it yet (a 409; slice GG3d2). */
  | "composite_read_only"
  | "forbidden"
  | "failed";

export class LinkChangeError extends Error {
  kind: LinkChangeErrorKind;
  constructor(kind: LinkChangeErrorKind, message: string) {
    super(message);
    this.name = "LinkChangeError";
    this.kind = kind;
  }
}

function linkUrl(apiBaseUrl: string, investigationId: string, edgeId: string, tail: string): string {
  return `${apiBaseUrl}/v1/investigations/${encodeURIComponent(investigationId)}/links/${encodeURIComponent(edgeId)}/${tail}`;
}

/** A refusal's kind and sentence, from the route's status and body: the pure half both the workspace's client and the GOV.UK
 * module read (slice GG3d2), so a 409 the service sends is never "failed". */
export function linkChangeRefusalOf(status: number, json: unknown): LinkChangeError {
  const body = (typeof json === "object" && json !== null ? json : {}) as { error?: string; detail?: unknown };
  const detail = typeof body.detail === "string" ? body.detail : undefined;
  if (body.error === "link_not_found") return new LinkChangeError("link_not_found", "link not found");
  if (body.error === "invalid_link_change") return new LinkChangeError("invalid", detail ?? "That change cannot be saved.");
  if (body.error === "nothing_changed") return new LinkChangeError("nothing_changed", detail ?? "Nothing about the link would change.");
  if (body.error === "resolution_link") return new LinkChangeError("resolution_link", detail ?? "Same-as links are not edited.");
  if (body.error === "lowering_needs_author") return new LinkChangeError("lowering_needs_author", "Lowering a link's handling needs Author access.");
  if (body.error === "confirm_lower_handling") return new LinkChangeError("confirm_lower", detail ?? "Confirm that you mean to lower the handling.");
  if (body.error === "drawn_on_its_board") return new LinkChangeError("drawn_on_its_board", detail ?? "This link was drawn on a board: change it there.");
  if (body.error === "composite_read_only") return new LinkChangeError("composite_read_only", detail ?? "This case reads a combined dataset, which cannot be changed yet.");
  if (status === 403) return new LinkChangeError("forbidden", "forbidden");
  return new LinkChangeError("failed", `request failed: ${status}`);
}

async function refusal(response: Response): Promise<LinkChangeError> {
  let body: unknown = {};
  try {
    body = await response.json();
  } catch {
    // A non-JSON error body falls through to the generic kinds.
  }
  return linkChangeRefusalOf(response.status, body);
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new LinkChangeError("failed", "The server could not be reached.");
  }
}

export async function changeLink(
  apiBaseUrl: string,
  bearerToken: string,
  investigationId: string,
  edgeId: string,
  input: LinkChangeInput,
): Promise<LinkChangeResult> {
  const response = await send(linkUrl(apiBaseUrl, investigationId, edgeId, "change"), {
    method: "POST",
    headers: { Authorization: `Bearer ${bearerToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw await refusal(response);
  return (await response.json()) as LinkChangeResult;
}

export async function fetchLinkHistory(
  apiBaseUrl: string,
  bearerToken: string,
  investigationId: string,
  edgeId: string,
): Promise<LinkHistory> {
  const response = await send(linkUrl(apiBaseUrl, investigationId, edgeId, "history"), {
    headers: { Authorization: `Bearer ${bearerToken}` },
  });
  if (!response.ok) throw await refusal(response);
  const body = (await response.json()) as Partial<LinkHistory> | null;
  // An answer that is not a history is a failure to load one, not an empty history.
  if (!body || !Array.isArray(body.changes)) {
    throw new LinkChangeError("failed", "The server's answer was not a history.");
  }
  return { changes: body.changes, truncated: body.truncated === true };
}
