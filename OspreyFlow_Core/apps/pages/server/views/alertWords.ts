/**
 * An alert's own page's words and the reader of what the Conduit sends it (slice RM1c; ADR-146 decision 6; FUNCTIONS row `alert-detail`;
 * scenario AL). Plain words, British English, the React explanation's own where it has them (`apps/workspace/src/alerts/AlertQueue.tsx`:
 * `alertTitle`, `audienceWords`, `markWords`, `statusSentence`, `WhatFiredIt`), so a reader meets the same sentence in either tree.
 *
 * **Names, never ids (rule 7).** A person is named by the name the Conduit sends (`assignee_name`, `close_proposed_by_name`) and is "a member"
 * where none is sent: React falls back to the id there, this page never does. An entity is named by its own name as the reader reads it
 * (`node_name` in the Conduit); a link by its type and both ends' names; a transaction by when, between whom and how much. The team an
 * alert is shared with is named by `team_name` alone. No id of a node, link, transaction, rule, run, team or person is put in a view; the
 * alert's own id is written once, by the page, inside its own links.
 *
 * **The reader is strict.** A body missing a field the route always sends, or holding one it never sends, makes the alert "could not be
 * read" (502), never a page with a guess in it.
 */
import { ALERT_PATH, QUEUE_PATH, isKind, kindWords, whenOf } from "./alertQueueWords.js";
import type { Kind } from "./alertQueueWords.js";

export const ALERT_WORDS = {
  title: "Alert",
  severity: "severity",
  severities: { high: "High", medium: "Medium", low: "Low" },
  audiences: {
    case: "The case team",
    sharedWith: "Shared with team",
    sharedWithOwners: "Shared with the owner's team",
    routedTo: "Team",
    routedOnly: "only",
    itsTeamOnly: "Its team only",
    owner: "Only its owner",
  },
  states: { open: "Open", claimed: "Claimed", closing: "Closing", closed: "Closed" },
  claimedBy: "Claimed by",
  aMember: "a member",
  you: "you",
  closingAs: "Closing as",
  proposedBy: "proposed by",
  waiting: "waiting for a second person to approve it",
  closedAs: "Closed as",
  suppressedUntil: "Suppressed until",
  raised: "Raised",
  team: "Team",
  summaryHeading: "What it found",
  firedHeading: "What fired it",
  hotlistEntry: "Your hotlist entry",
  keptAsWritten: "(kept as written)",
  reviewedBy: "reviewed by",
  row: "row",
  rows: "rows",
  records: "records",
  andMore: "and",
  moreFile: "more file",
  moreFiles: "more files",
  withheldSources: "read from data this case does not read",
  // Batch 9 (R52; the walkthrough v0.5's step 9): every item the alert matched, by name and type, and a way to see them on the graph.
  matchedHeading: "What matched",
  matchedCount: (n: number): string => `${COUNT.format(n)} ${n === 1 ? "item" : "items"}:`,
  show: "Show on the graph",
  showWill: (n: number): string =>
    `Show on the graph adds ${n === 1 ? "this item" : `these ${COUNT.format(n)} items`} to the case's graph, which everyone working on this case shares. Anything already on it stays as it is, and nothing is taken off.`,
  cancel: "Cancel",
  /** The live graph's message after the items are put on it, said once there (Ask's `answerShown`, `liveGraph.ts`). */
  put: (n: number): string => `What the alert matched: ${COUNT.format(n)} ${n === 1 ? "item" : "items"} put on the case's graph.`,
  notShown: (n: number): string => `${COUNT.format(n)} could not be shown.`,
  showNotKnown: {
    title: "The items may not have been put on the graph",
    message: "No answer came back from the server, so the alert's items may or may not have been put on the case's graph. Look at the live graph before you try again.",
  },
  tooMany: { title: "Too many for the graph", nothingAdded: "Nothing has been added." },
  linksHeading: "The links it cites",
  linkTo: "to",
  transactionsCaption: "The transactions this alert cites",
  transactionColumns: ["When", "From", "To", "Amount"],
  someone: "someone",
  seeTheTrend: "See the trend",
  backToQueue: "Back to the queue",
  back: "Back to Home",
  utc: "UTC",
  /** A missing alert and one the reader may not see are one page (ADR-146's test; rule 3): React's own sentence (`address.ts`). */
  noAlert: { title: "No alert here", message: "There is no alert at this address that you can see." },
  unreadable: { title: "The alert could not be read", message: "The alert could not be read. Nothing has changed. Try again in a few minutes." },
  unavailable: { title: "The alert is not available", message: "The alert cannot reach the service just now. Nothing has changed. Try again in a few minutes." },
} as const;

/** The closing reasons in the React queue's words: a copy of `CLOSING_REASONS` in `packages/glass-shared`, held to it by `alert.test.ts`. */
export const CLOSING_REASON_WORDS: Readonly<Record<string, string>> = {
  true_positive: "True match",
  false_positive: "False positive",
  duplicate: "Duplicate",
  no_further_action: "No further action",
  referred: "Referred",
};

const COUNT = new Intl.NumberFormat("en-GB");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SEVERITIES = ["high", "medium", "low"] as const;
const AUDIENCES = ["case", "team", "owner"] as const;
type State = keyof typeof ALERT_WORDS.states;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const textOrNull = (value: unknown): value is string | null => value === null || typeof value === "string";
const isState = (value: unknown): value is State => isText(value) && Object.hasOwn(ALERT_WORDS.states, value);

/** `1 December 2026` for a date (`YYYY-MM-DD`, or a time's date); undefined for text that is not one. */
function dayOf(value: unknown): string | undefined {
  if (!isText(value) || !/^\d{4}-\d{2}-\d{2}/.test(value)) return undefined;
  const at = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(at.getTime()) ? undefined : `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()] as string} ${at.getUTCFullYear()}`;
}

const amountWords = (value: unknown): string => (typeof value === "number" ? value.toLocaleString("en-GB", { maximumFractionDigits: 2 }) : "");

/** What the page draws: every field already words, and no id but the alert's own in its links. */
export interface AlertView {
  heading: string;
  line: string;
  summary: string;
  state: string;
  mark: string | undefined;
  raised: { words: string; iso: string };
  team: string | undefined;
  hotlist: string | undefined;
  firedOn: string[];
  concerns: string[];
  links: string[];
  transactions: { when: string; iso: string; from: string; to: string; amount: string }[];
  seeTheTrend: string | undefined;
  backToQueue: string;
  /** What the work forms are drawn by (RM1d1), never drawn as words: the state, whether the reader holds it, who may see it, and the lead. */
  work: { status: string; mine: boolean; proposedByMe: boolean; audience: string; severity: string; routedTeam: string | undefined; lead: boolean; assigneeName: string | null };
}

/** The address's answer (`AlertAtAddress`): the case the alert is worked in, a plain name; undefined when it is not the route's. */
export function caseOfAddress(body: unknown, plain: (value: unknown) => string | undefined): string | undefined {
  if (!isObject(body) || !isObject(body["explanation"])) return undefined;
  return plain(body["investigation_id"]);
}

function audienceWords(audience: (typeof AUDIENCES)[number], teamName: string | null, routed: boolean): string {
  const a = ALERT_WORDS.audiences;
  if (audience === "case") return a.case;
  if (routed) return teamName ? `${a.routedTo} ${teamName} ${a.routedOnly}` : a.itsTeamOnly;
  if (audience === "team") return teamName ? `${a.sharedWith} ${teamName}` : a.sharedWithOwners;
  return a.owner;
}

function stateSentence(alert: Record<string, unknown>, proposer: string | null, holder: string | null, meId: string | undefined): string | undefined {
  const status = alert["status"];
  if (!isState(status)) return undefined;
  const reason = alert["disposition"];
  const reasonWords = isText(reason) ? (CLOSING_REASON_WORDS[reason] ?? reason) : "";
  const why = isText(alert["disposition_reason"]) ? alert["disposition_reason"] : "";
  if (status === "closed") return reasonWords ? `${ALERT_WORDS.closedAs} ${reasonWords}: ${why}` : ALERT_WORDS.states.closed;
  if (status === "closing") {
    const mine = meId !== undefined && alert["close_proposed_by"] === meId;
    return `${ALERT_WORDS.closingAs} ${reasonWords} (${why}), ${ALERT_WORDS.proposedBy} ${mine ? ALERT_WORDS.you : (proposer ?? ALERT_WORDS.aMember)}: ${ALERT_WORDS.waiting}`;
  }
  if (status === "claimed") {
    const mine = meId !== undefined && alert["assignee"] === meId;
    return `${ALERT_WORDS.claimedBy} ${mine ? ALERT_WORDS.you : (holder ?? ALERT_WORDS.aMember)}`;
  }
  return ALERT_WORDS.states.open;
}

function firedOnWords(item: unknown): string | undefined {
  if (!isObject(item) || !isText(item["label"]) || !isText(item["type"]) || !Array.isArray(item["files"])) return undefined;
  const head = `${item["label"]} (${item["type"]})`;
  if (item["sources_withheld"] === true) return `${head}: ${ALERT_WORDS.withheldSources}`;
  const files: string[] = [];
  for (const file of item["files"]) {
    if (!isObject(file) || !isText(file["name"])) return undefined;
    const row = file["row"];
    if (typeof row === "number") files.push(`${file["name"]}, ${ALERT_WORDS.row} ${row + 1}`);
    else {
      const rows = typeof file["rows"] === "number" ? `, ${file["rows"]} ${ALERT_WORDS.rows}` : "";
      const records = typeof file["records"] === "number" ? `, ${file["records"]} ${ALERT_WORDS.records}` : "";
      files.push(`${file["name"]}${rows}${records}`);
    }
  }
  const more = typeof item["more_files"] === "number" && item["more_files"] > 0 ? item["more_files"] : 0;
  const tail = more ? `; ${ALERT_WORDS.andMore} ${more} ${more === 1 ? ALERT_WORDS.moreFile : ALERT_WORDS.moreFiles}` : "";
  return files.length > 0 ? `${head}: ${files.join("; ")}${tail}` : head;
}

/** The entity's own name as the reader reads it, as the Conduit names it in a summary (`node_name`). */
function nodeName(node: Record<string, unknown>): string {
  const properties = isObject(node["properties"]) ? node["properties"] : {};
  for (const key of ["name", "display_name", "family_name", "title", "label"]) {
    const value = properties[key];
    if (isText(value) && value.trim()) {
      return key === "family_name" && isText(properties["given_names"]) ? `${properties["given_names"]} ${value}` : value;
    }
  }
  return isText(node["type"]) ? node["type"] : ALERT_WORDS.someone;
}

/** The explanation the case's route sent (`AlertExplanation`), as the page draws it; undefined when it is not the route's. */
export function alertView(body: unknown, caseId: string, alertId: string, meId?: string): AlertView | undefined {
  if (!isObject(body) || !isObject(body["alert"])) return undefined;
  const alert = body["alert"];
  const { summary, kind, severity, audience, nodes, edges, transactions } = body;
  const raised = whenOf(alert["created_at"]);
  if (!isText(summary) || !isKind(kind) || !isText(severity) || !(SEVERITIES as readonly string[]).includes(severity)) return undefined;
  if (!isText(audience) || !(AUDIENCES as readonly string[]).includes(audience) || raised === undefined) return undefined;
  if (!Array.isArray(nodes) || !Array.isArray(edges) || !Array.isArray(transactions)) return undefined;
  const proposer = body["close_proposed_by_name"] ?? null;
  const holder = body["assignee_name"] ?? null;
  const teamName = body["team_name"] ?? null;
  if (!textOrNull(proposer) || !textOrNull(holder) || !textOrNull(teamName) || typeof body["suppressed"] !== "boolean") return undefined;
  const typology = alert["typology"];
  const rule = alert["rule_id"];
  if (kind === "typology" && !textOrNull(typology)) return undefined;
  if (kind === "analyst" && !isText(rule)) return undefined;
  const state = stateSentence(alert, proposer, holder, meId);
  if (state === undefined) return undefined;
  const names = new Map<string, string>();
  const concerns: string[] = [];
  for (const node of nodes) {
    if (!isObject(node) || !isText(node["id"])) return undefined;
    names.set(node["id"], nodeName(node));
    if (node["type"] !== "Alert") concerns.push(`${nodeName(node)} (${isText(node["type"]) ? node["type"] : ""})`);
  }
  const name = (id: unknown): string => (isText(id) ? (names.get(id) ?? ALERT_WORDS.someone) : ALERT_WORDS.someone);
  const links: string[] = [];
  for (const edge of edges) {
    if (!isObject(edge) || !isText(edge["type"])) return undefined;
    links.push(`${edge["type"]}: ${name(edge["source"])} ${ALERT_WORDS.linkTo} ${name(edge["target"])}`);
  }
  const moved: AlertView["transactions"] = [];
  for (const t of transactions) {
    const at = isObject(t) ? whenOf(t["occurred_at"]) : undefined;
    if (!isObject(t) || at === undefined) return undefined;
    moved.push({ when: at.words, iso: at.iso, from: name(t["source_id"]), to: name(t["target_id"]), amount: amountWords(t["amount"]) });
  }
  const firedOn: string[] = [];
  for (const item of Array.isArray(body["fired_on"]) ? body["fired_on"] : []) {
    const words = firedOnWords(item);
    if (words === undefined) return undefined;
    firedOn.push(words);
  }
  const hotlist = isObject(body["hotlist"]) && isText(body["hotlist"]["identifier"]) ? body["hotlist"] : undefined;
  const reviewed = hotlist ? dayOf(hotlist["review_date"]) : undefined;
  const until = dayOf(alert["suppressed_until"]);
  const heading = kindWords(kind as Kind, typology, rule);
  const routed = isText(alert["routed_team"]);
  const severityWords = ALERT_WORDS.severities[severity as (typeof SEVERITIES)[number]];
  return {
    heading,
    line: `${heading} · ${severityWords} ${ALERT_WORDS.severity} · ${audienceWords(audience as (typeof AUDIENCES)[number], teamName, routed)}`,
    summary,
    state,
    mark: body["suppressed"] && until ? `${ALERT_WORDS.suppressedUntil} ${until}: ${isText(alert["suppress_reason"]) ? alert["suppress_reason"] : ""}` : undefined,
    raised,
    team: teamName ?? undefined,
    hotlist: hotlist && reviewed ? `${ALERT_WORDS.hotlistEntry} ${hotlist["identifier"] as string}${hotlist["kept_as_written"] === true ? ` ${ALERT_WORDS.keptAsWritten}` : ""}, ${ALERT_WORDS.reviewedBy} ${reviewed}` : undefined,
    firedOn,
    concerns,
    links,
    transactions: moved,
    // ADR-146 decision 6: the trend the alert belongs to, on the Reports page (GR3d gives it the alert's inset). Its group is the typology's
    // label (`typology:<typology>`), never a rule's id.
    seeTheTrend: kind === "typology" && isText(typology)
      ? `/reports?case=${encodeURIComponent(caseId)}&rule=${encodeURIComponent(`typology:${typology}`)}&weeks=12&from=${encodeURIComponent(alertId)}`
      : undefined,
    backToQueue: `${QUEUE_PATH}?case=${encodeURIComponent(caseId)}`,
    work: {
      status: alert["status"] as string,
      mine: meId !== undefined && alert["assignee"] === meId,
      proposedByMe: meId !== undefined && alert["close_proposed_by"] === meId,
      audience: audience as string,
      severity,
      routedTeam: routed ? (alert["routed_team"] as string) : undefined,
      lead: body["lead"] === true,
      assigneeName: holder,
    },
  };
}

/**
 * Batch 9 (R52): the ids of the items an alert matched (its `nodes`, not the Alert node itself), in the order sent, each once: what
 * *Show on the graph* puts on the case's graph. Read on the server from the person's own read of the explanation, never from a form,
 * and never drawn (rule 7). `undefined` when the body is not the route's.
 */
export function matchedIdsOf(body: unknown): string[] | undefined {
  if (!isObject(body) || !Array.isArray(body["nodes"])) return undefined;
  const ids: string[] = [];
  for (const node of body["nodes"]) {
    if (!isObject(node) || !isText(node["id"])) return undefined;
    if (node["type"] !== "Alert" && !ids.includes(node["id"])) ids.push(node["id"]);
  }
  return ids;
}

export { ALERT_PATH, QUEUE_PATH };
