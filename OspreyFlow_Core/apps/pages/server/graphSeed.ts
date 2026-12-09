/**
 * *Add to the case's graph* from a search hit, the search page's one write (slice GG2f1b; `spec/03` §3.2, `POST …/working-set/add-by-ids`;
 * ADR-152 decision 5; scenario GW126 to GW136 and SP18; GG2f1's questions 2 and 3, ruled (a)):
 *
 *   POST /cases/search?case=<id>&q=…[&…the search's own fields]     _csrf, node      one `POST …/working-set/add-by-ids`
 *
 * The form is a plain post on each hit, offered to a reader at Editor or above on the case (the search page reads the case list once for
 * the level, `search.ts`); its address is the search's own, so the way back is the search the reader was on. The body sent is built here,
 * **exactly** `{"node_ids": [<the hit's node>], "link_ids": []}`, never the form passed through: the route's model is a plain `BaseModel`,
 * which would drop `_csrf` silently rather than refuse it. A hand-made node is sent as given; the route reads each id for the reader
 * (rule 3) and counts what it could not add, never which.
 *
 * What it answers: the add taken, `303` back to the same search, its words and filters kept (REQ-069, 0.7.5: the add used to go to the
 * case's live graph, whose page has no way back to the results), where a message says once, before the results, what was added, by the
 * hit's own name, with a link that opens the case's graph (`/cases/graph?case=…`), whose page draws the node from the working set; with
 * `not_shown` above 0, the same `303` and a message that the hit could not be added, that nothing has changed and that there is nothing
 * to do (REQ-028). The message is kept in the session by the node and the outcome alone, and its words are made when the search is drawn
 * again, from that search's own answer: a node the answer does not name is "This result", and no id is ever drawn. The route's 403 (a Viewer, or no right to investigate), its words for it (a 403); its 404 (another unit's case, no level, none),
 * the page of a path nothing serves; the cap (409 `limit_exceeded`), a page in `spec/02`'s words with *Cancel* alone (R146: no smaller view);
 * any other 409, "It could not be added just now. Try again."; a 401, sign in again; anything else, could not be carried out (a 502). A
 * post that is not this form's (another field, an empty or dotted node) is the 404 page and nothing is asked.
 */
import { capSentence } from "@ospreyflow/glass-shared";
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { rightRequired, rightWords } from "./views/searchWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** What an add from a search hit did, for the search it came from to say once (slice GG2f1b; REQ-028 and REQ-069, 0.7.5): the
     * node the hit is named by, never drawn, and whether it was added. */
    searchSaid?: { address: string; node: string; added: boolean };
  }
}

export const SEED_WORDS = {
  add: "Add to the case's graph",
  addLabel: (name: string): string => `Add ${name} to the case's graph`,
  // REQ-028: what happened, by the hit's own name, and whether anything needs doing. Said once, before the results.
  addedTitle: "Added",
  added: (name: string): string => `${name} has been added to the case's graph.`,
  openGraph: "Open the case's graph",
  notAddedTitle: "Not added",
  notAdded: (name: string): string => `${name} could not be added to the case's graph. Nothing has changed, and there is nothing you need to do.`,
  /** The name of a hit the search's answer does not name (a hand-made post): never its id. */
  thisResult: "This result",
  // REQ-044: what is wanting, and whom to ask: a right is an administrator's to give, a level on the case its Author's.
  needsEditor: "You need the Editor level on this case to change its graph. Ask the case's Author to give it to you.",
  needsRight: (right: string): string => `You need ${rightWords(right)} to change the case's graph. Ask an administrator to give it to you.`,
  capTitle: "Too many for the case's graph",
  nothingAdded: "Nothing has been added.",
  cancel: "Cancel",
  otherConflict: "It could not be added just now. Try again.",
  failed: "It could not be added just now. Nothing has changed. Try again in a few minutes.",
  toSearch: "Back to the search",
} as const;

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");

/** The search's own address, which the form posts to and the way back returns to: the page's path and the query as it came. */
export const searchAddress = (req: Request): string => `/cases/search${req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : ""}`;

/** Where an add goes back to, what that way back is called, and how what it did is kept for the page there to say once: the
 * search's own by default; the live graph's empty state's *Put on graph* (R201) names the graph. One add, called by both. */
export interface SeedReturn {
  back: string;
  backText: string;
  remember: (node: string, added: boolean) => void;
}

export async function seedPost(req: Request, res: Response, caseId: string, to?: SeedReturn): Promise<void> {
  const notFound = (): void => void res.status(404).render("error", { ...NOT_FOUND });
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (Object.keys(body).some((key) => key !== "_csrf" && key !== "node")) return notFound();
  const node = body["node"];
  if (!plain(node)) return notFound();
  const back = to?.back ?? searchAddress(req);
  const backText = to?.backText ?? SEED_WORDS.toSearch;
  const said = (status: number, words: string, extra: Record<string, unknown> = {}): void =>
    void res.status(status).render("graph-seed", { title: SEED_WORDS.add, page: "graph-seed", words: SEED_WORDS, said: words, back, backText, ...extra });

  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return said(503, SEED_WORDS.failed);
  let reply;
  try {
    const conduit = await conduitFor(settings.forward, auth, settings.log);
    reply = await conduit({ method: "POST", path: v1("investigations", caseId, "working-set", "add-by-ids"), json: { node_ids: [node], link_ids: [] } });
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    if (!(error instanceof ConduitUnreachable)) settings.log("pages: search: the person's access could not be prepared (502)");
    return said(502, SEED_WORDS.failed);
  }
  if (reply.status === 401) return said(401, refusalWords(401, undefined, ""));
  if (reply.status === 404) return notFound();
  if (reply.status === 403) {
    const wanting = (reply.json as { detail?: { error?: unknown } } | undefined)?.detail?.error === "right_required";
    // The route needs the right to investigate (`require_right(Right.INVESTIGATE)`): that, when the refusal's own right cannot be read.
    return said(403, wanting ? SEED_WORDS.needsRight(rightRequired(reply.json) ?? "investigate") : SEED_WORDS.needsEditor);
  }
  if (reply.status === 409) {
    const refused = reply.json as { error?: unknown; cap?: unknown; would_be?: unknown; cap_kind?: unknown } | undefined;
    const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
    if (refused?.error === "limit_exceeded" && isCount(refused.cap) && isCount(refused.would_be)) {
      return said(409, capSentence({ cap: refused.cap, would_be: refused.would_be, ...(typeof refused.cap_kind === "string" ? { cap_kind: refused.cap_kind } : {}) }), {
        cap: { nothing: SEED_WORDS.nothingAdded },
      });
    }
    return said(409, SEED_WORDS.otherConflict);
  }
  const answer = reply.json as { not_shown?: unknown; outcome?: unknown } | undefined;
  if (reply.status !== 200 || typeof answer?.not_shown !== "number" || !Number.isInteger(answer.not_shown) || answer.not_shown < 0 || typeof answer.outcome !== "object" || answer.outcome === null) {
    return said(502, SEED_WORDS.failed);
  }
  if (to) to.remember(node, answer.not_shown === 0);
  else req.session.searchSaid = { address: back, node, added: answer.not_shown === 0 };
  res.redirect(303, back);
}

/** The address of the case's live graph, which the message after an add links to. */
export const graphHref = (caseId: string): string => `/cases/graph?case=${encodeURIComponent(caseId)}`;

/** What the search page says after an add from one of its hits (REQ-028), by the name its own answer gives the hit. */
export interface SeedSaid {
  added: boolean;
  title: string;
  words: string;
  /** The link that opens the case's graph, after an add that was taken. */
  graph: { text: string; href: string } | undefined;
}

export function seedSaid(said: { node: string; added: boolean }, caseId: string, rows: { node: string; name: string }[]): SeedSaid {
  const name = rows.find((row) => row.node === said.node)?.name ?? SEED_WORDS.thisResult;
  return said.added
    ? { added: true, title: SEED_WORDS.addedTitle, words: SEED_WORDS.added(name), graph: { text: SEED_WORDS.openGraph, href: graphHref(caseId) } }
    : { added: false, title: SEED_WORDS.notAddedTitle, words: SEED_WORDS.notAdded(name), graph: undefined };
}
