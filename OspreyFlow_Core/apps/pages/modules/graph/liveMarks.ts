// The suppression mark and drawn items on the live graph, with no browser in it (slice GG2g4; scenario GW90 to GW98; `spec/02` §9.5;
// ADR-143 C15 as the owner's Q8 (a) narrows it, the amendment for his approval beside GG2g4's report). Every call goes through the page
// service's `/v1` forwarder with the page's anti-forgery token: the marks on this reader's canvas (`GET …/suppression-marks`), a mark with
// its trimmed reason and an unmark (`POST`/`DELETE …/nodes/{id}/suppression-mark`, `edit_graph` at Editor), and the person's rights
// (`GET /v1/me/rights`). A drawn item's board is linked only from its own `board_id`, which the stream sends to the item's author alone.
export const MARK_WORDS = {
  mark: "Mark for suppression (hides nothing yet)",
  unmark: "Remove suppression mark",
  title: "Mark this record for suppression (hides nothing yet)",
  reason: "Why should it be suppressed? (required, kept with the mark)",
  send: "Mark for suppression",
  cancel: "Cancel",
  marked: "Marked for suppression. Nothing is hidden yet.",
  unmarked: "The suppression mark was removed.",
  gone: "That item is no longer on the graph.",
  refused: "You cannot mark records for suppression in this case.",
  noReason: "Give a reason of 1 to 1,000 characters. Nothing was marked.",
  failed: (status: number): string => `The mark could not be saved (${status}). Try again.`,
  drawn: "Drawn on a board",
  editOnBoard: "Edit on board",
} as const;

export const MAX_REASON = 1_000;

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
const base = (caseId: string): string => `/v1/investigations/${encodeURIComponent(caseId)}`;

/** The reason as it is sent: trimmed; `null` while there are no words (the button stays off) or too many. */
export function reasonOf(typed: string): string | null {
  const trimmed = typed.trim();
  return trimmed === "" || trimmed.length > MAX_REASON ? null : trimmed;
}

/** The drawn assertion's board id, as this reader was sent it: empty for anyone but the item's author. */
export function boardOf(data: { provenance?: unknown } | undefined): string | null {
  const drawn = (data?.provenance as { drawn?: { board_id?: unknown } | null } | undefined)?.drawn;
  if (drawn === undefined || drawn === null) return null;
  return typeof drawn.board_id === "string" ? drawn.board_id : "";
}

export const boardHref = (caseId: string, boardId: string): string => `/cases/boards?case=${encodeURIComponent(caseId)}&board=${encodeURIComponent(boardId)}`;

export function markCalls(caseId: string, csrf: string, fetcher: Fetcher = (u, i) => fetch(u, i)) {
  const send = (method: string, path: string, body?: unknown): Promise<Response> =>
    fetcher(path, { method, credentials: "same-origin", headers: { Accept: "application/json", "X-CSRF-Token": csrf, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const said = (status: number): string => (status === 404 ? MARK_WORDS.gone : status === 403 ? MARK_WORDS.refused : status === 422 ? MARK_WORDS.noReason : MARK_WORDS.failed(status));
  return {
    /** The person's rights (`GET /v1/me/rights`), read once by the page for the mark, the picture and the manual same-as (GG2h3); none
     * when they cannot be read. */
    async rights(): Promise<string[]> {
      try {
        const answer = await send("GET", "/v1/me/rights");
        const body = answer.ok ? ((await answer.json()) as { rights?: unknown }) : {};
        return Array.isArray(body.rights) ? body.rights.filter((r): r is string => typeof r === "string") : [];
      } catch {
        return [];
      }
    },
    /** Whether the person holds `edit_graph`; false when it cannot be read. */
    async mayMark(): Promise<boolean> {
      try {
        const answer = await send("GET", "/v1/me/rights");
        const body = answer.ok ? ((await answer.json()) as { rights?: unknown }) : {};
        return Array.isArray(body.rights) && body.rights.includes("edit_graph");
      } catch {
        return false;
      }
    },
    /** The ids of the items marked on this reader's canvas; `null` when they cannot be read. */
    async marked(): Promise<Set<string> | null> {
      try {
        const answer = await send("GET", `${base(caseId)}/suppression-marks`);
        const body = answer.ok ? ((await answer.json()) as unknown) : undefined;
        if (!Array.isArray(body)) return null;
        return new Set(body.map((m: { node_id?: unknown }) => m.node_id).filter((id): id is string => typeof id === "string"));
      } catch {
        return null;
      }
    },
    async mark(nodeId: string, reason: string): Promise<string | null> {
      try {
        const answer = await send("POST", `${base(caseId)}/nodes/${encodeURIComponent(nodeId)}/suppression-mark`, { investigation_id: caseId, reason });
        return answer.ok ? null : said(answer.status);
      } catch {
        return MARK_WORDS.failed(0);
      }
    },
    async unmark(nodeId: string): Promise<string | null> {
      try {
        const answer = await send("DELETE", `${base(caseId)}/nodes/${encodeURIComponent(nodeId)}/suppression-mark`);
        return answer.ok ? null : said(answer.status);
      } catch {
        return MARK_WORDS.failed(0);
      }
    },
  };
}
