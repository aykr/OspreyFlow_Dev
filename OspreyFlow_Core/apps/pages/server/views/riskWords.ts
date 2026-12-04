/**
 * A node's neighbourhood risk, the page's words and its strict reader (slice GG3d3; scenario IN, rows IN34 to IN45; ADR-109 phase E).
 * The rule is said from the answer's own figures (`max_hops`, `decay`, `window_days`, `as_of`), never from constants, and the
 * contributions are drawn by name, distance, weight and their alerts' summaries: **never `node_id` or `alert_ids`** (rule 7). The figure
 * is the reader's own, worked out as they read the graph (rule 3), and the page says so.
 */

export const RISK_WORDS = {
  title: "Neighbourhood risk",
  of: (name: string | undefined): string => (name ? `Of the item you chose: ${name}.` : "Of the item you chose."),
  score: (score: number): string => `Score: ${figure(score)}`,
  rule: (hops: number, decay: number, days: number, asOf: string): string =>
    `Alerts in this case within ${hops} ${hops === 1 ? "link" : "links"} of it, each counted at ${figure(decay)} of its weight for every link away, raised in the last ${days} ${days === 1 ? "day" : "days"}, as at ${dayWords(asOf)}.`,
  yours: "Worked out from what you can see in this case. Others may see a different figure.",
  noAlerts: "No alerts in this case near it.",
  caption: "What it is counted from",
  entity: "Entity",
  away: "Links away",
  contribution: "Contribution",
  alerts: "Its alerts",
  tooLarge: (detail: string): string => `Not scored: ${detail.trim().replace(/\.$/, "")}.`,
  tooLargeTitle: "Neighbourhood risk not scored",
  needsRight: "You need the right to trace ownership to see a neighbourhood's risk.",
  // The find (the case's suggest) needs the right to investigate (the sweep, B8S1).
  needsInvestigate: "Finding an item needs the right to investigate, which your account does not hold. Ask an administrator to give it to you.",
  unreadable: "The neighbourhood risk could not be read just now. Try again in a few minutes.",
  back: "Back to the case's live graph",
  again: "Score again",
  // Batch 2 (0.7.5): the page with a case alone finds the item first (the F1 look: it was a 404 with a case alone).
  findLede: "Find the item whose neighbourhood risk you want to see: type part of its name, or a number or other identifier it holds.",
  findLabel: "Name or identifier",
  find: "Find the item",
  tooShort: "Enter at least 2 characters to find an item",
  chooseCaption: "Choose the item",
  noMatch: (typed: string): string => `No item in this case matches "${typed}". Check the spelling, or type less of the name.`,
  more: "More items match than are shown. Type more of the name to narrow them.",
  needsRightTodo: "Ask an administrator to give you the right to trace ownership. You can still use the case's live graph.",
  match: (label: string, type: string): string => `${label} (${type})`,
} as const;

/** The risk page's address, as the inspector's (`packages/glass-shared/src/inspector/inspectorView.ts`, `riskHref`) makes it: the name
 * the linking page showed rides along, and is said there as "the item you chose" alone. */
export const riskLink = (caseId: string, nodeId: string, name: string): { href: string; words: string; name: string } => ({
  href: "/cases/risk?case=" + encodeURIComponent(caseId) + "&node=" + encodeURIComponent(nodeId) + "&name=" + encodeURIComponent(name),
  words: RISK_WORDS.title,
  name: RISK_WORDS.title + " of " + name,
});

const COUNT = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });
const figure = (n: number): string => COUNT.format(n);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function dayWords(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[(m as number) - 1]} ${y}`;
}

export interface RiskRow {
  name: string;
  hops: number;
  contribution: string;
  summaries: string;
}

export interface RiskRead {
  score: string;
  rule: string;
  rows: RiskRow[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === "string");

/** `NeighbourhoodRisk` (`packages/schemas/domain.py`), every required field present and of its type, or nothing: a field missing is
 * never read as 0. */
export function riskReadOf(body: unknown): RiskRead | undefined {
  if (!isObject(body) || typeof body["node_id"] !== "string" || !isNumber(body["score"]) || !isCount(body["max_hops"]) || !isNumber(body["decay"]) || !isCount(body["window_days"]) || !isDay(body["as_of"])) return undefined;
  if (!Array.isArray(body["contributions"])) return undefined;
  const rows: RiskRow[] = [];
  for (const c of body["contributions"] as unknown[]) {
    if (!isObject(c) || typeof c["node_id"] !== "string" || typeof c["name"] !== "string" || !isCount(c["hops"]) || !isNumber(c["contribution"])) return undefined;
    if (c["alert_ids"] !== undefined && !isTexts(c["alert_ids"])) return undefined;
    if (c["summaries"] !== undefined && !isTexts(c["summaries"])) return undefined;
    rows.push({ name: c["name"], hops: c["hops"], contribution: figure(c["contribution"]), summaries: ((c["summaries"] as string[] | undefined) ?? []).join("; ") });
  }
  return { score: RISK_WORDS.score(body["score"]), rule: RISK_WORDS.rule(body["max_hops"], body["decay"], body["window_days"], body["as_of"]), rows };
}
