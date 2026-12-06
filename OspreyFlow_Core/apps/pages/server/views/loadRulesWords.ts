/**
 * The load rules page's words and the plain logic they read from (slice CK1; scenario CH), re-expressed from the React screen
 * (`apps/workspace/src/ingest/checks/ChecksScreen.tsx`) for the GOV.UK tree's page. Nothing here is a page or a call: a word, or a
 * function from what the Conduit answered to words, so each is a test's to read.
 */

export type OnHit = "alert" | "hold";

/** A rule as `LoadCheckRule` (`packages/schemas/monitoring.py`) serialises it. */
export interface Rule {
  rule_id: string;
  name: string;
  /** Which kind of rule; absent from a Conduit before it was said, read as not a pattern. */
  kind?: string;
  words: string;
  scope: string;
  trigger: string;
  severity: string;
  status: string;
  can_hold: boolean;
  always_applies: boolean;
  authors_on_hit: OnHit;
}

export interface Check {
  rule_id: string;
  on_hit: OnHit;
}

/** The step as `LoadChecksView` serialises it: the fields the page reads. */
export interface ChecksView {
  chosen: boolean;
  checks: Check[];
  available: Rule[];
}

/** Each offered rule, attached or not, and what a hit does: the form's state. */
export type Choice = Record<string, { on: boolean; onHit: OnHit }>;

export const LOAD_RULES_WORDS = {
  title: "Load data · Load rules",
  heading: "Load rules",
  intro:
    "Choose which rules judge this pipeline's loads and what a hit does here. Rules are written by analysts in Monitoring; here you attach them. A rule for the whole deployment applies to every pipeline.",
  notChosen: " Nothing has been chosen yet, so every rule of the case judges these loads.",
  noRules: "No rule of this case or the deployment judges loads yet.",
  caption: "Rules this pipeline may be checked by",
  columns: ["Apply", "Rule", "Runs", "A hit here"],
  apply: (name: string) => `Apply ${name}`,
  hitOf: (name: string) => `A hit of ${name}`,
  hits: [
    { value: "alert", text: "loads with an alert" },
    { value: "hold", text: "holds the rows for review" },
  ] as { value: OnHit; text: string }[],
  afterCommit: "loads with an alert (it runs after commit)",
  deployment: "Whole deployment · applies to every pipeline",
  thisCase: "This case",
  severity: (s: string) => ` · ${s} severity`,
  pending: " · waiting for a second person's approval: it does not run yet",
  save: "Save the load rules",
  saved: (n: number) => `Saved: ${n} rule(s) attached to this pipeline. Run Test to see the alerts its sample would raise.`,
  // The Test it names (slice IS5g1).
  testLink: "Test this pipeline",
  bannerTitle: "Success",
  choose: "Choose a pipeline to see which rules judge its loads.",
  noPipelines: "No pipeline loads into this dataset yet.",
  pipelinesUnreadable: "The pipelines could not be read. Try again in a few minutes.",
  unreadable: "The load rules could not be read. Try again in a few minutes.",
  refusedWhat: "Reading the load rules",
  failedWhat: "Saving the load rules",
  back: "Back to the pipelines",
  noDataset: "This case loads into no dataset, so it has no pipelines.",
} as const;

const RUNS_WORDS: Record<string, string> = { pre_commit: "before each load commits", post_commit: "after each load commits" };
/** When a rule runs, in words; a pattern rule after each load is saved (R117, ADR-146 Amendment 9; the S4 review's S1). */
export const runsWords = (trigger: string, kind?: string): string => (kind === "pattern" ? "after each load is saved" : (RUNS_WORDS[trigger] ?? trigger));

/** The rule's scope, severity and status in words, as the screen says them under its name. */
export function aboutRule(rule: Rule): string {
  return `${rule.scope === "deployment" ? LOAD_RULES_WORDS.deployment : LOAD_RULES_WORDS.thisCase}${LOAD_RULES_WORDS.severity(rule.severity)}${
    rule.status === "pending" ? LOAD_RULES_WORDS.pending : ""
  }`;
}

/** Whether a rule's hit is fixed at a hold: a whole-deployment rule its author set to hold. */
export const holdFixed = (rule: Rule): boolean => rule.always_applies && rule.authors_on_hit === "hold";

/** The choice the page starts from (React's `initialChoice`): before anyone chooses, every rule is in force. */
export function initialChoice(view: ChecksView): Choice {
  const chosen = new Map(view.checks.map((c) => [c.rule_id, c.on_hit]));
  return Object.fromEntries(
    view.available.map((rule) => [
      rule.rule_id,
      { on: rule.always_applies || (view.chosen ? chosen.has(rule.rule_id) : true), onHit: chosen.get(rule.rule_id) ?? rule.authors_on_hit },
    ]),
  );
}

/**
 * The choice a posted form makes, against the rules the step offers: a rule is on when it always applies or its box was ticked, and
 * its hit is the radio posted, a hold only where one may be chosen. Anything the form names that the step does not offer is dropped.
 */
export function choiceOf(view: ChecksView, ticked: ReadonlySet<string>, hits: ReadonlyMap<string, string>): Choice {
  return Object.fromEntries(
    view.available.map((rule) => [
      rule.rule_id,
      { on: rule.always_applies || ticked.has(rule.rule_id), onHit: holdFixed(rule) ? "hold" : hits.get(rule.rule_id) === "hold" ? "hold" : "alert" },
    ]),
  );
}

/**
 * What is sent (React's `checksToSend`): the attached rules and what a hit does; a whole-deployment rule only when a hit is to hold
 * here (it applies to every pipeline whatever is sent); a rule that cannot hold always as an alert.
 */
export function checksToSend(view: ChecksView, choice: Choice): Check[] {
  return view.available
    .filter((rule) => choice[rule.rule_id]?.on)
    .filter((rule) => !rule.always_applies || choice[rule.rule_id]?.onHit === "hold")
    .map((rule) => ({ rule_id: rule.rule_id, on_hit: rule.can_hold ? (choice[rule.rule_id]?.onHit ?? "alert") : "alert" }));
}

const isHit = (value: unknown): value is OnHit => value === "alert" || value === "hold";

/** The step whole, or `undefined`: `chosen`, each check's two fields and each rule's ten, of their kinds. */
export function readChecks(value: unknown): ChecksView | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const v = value as Record<string, unknown>;
  if (typeof v["chosen"] !== "boolean" || !Array.isArray(v["checks"]) || !Array.isArray(v["available"])) return undefined;
  const checks: Check[] = [];
  for (const item of v["checks"] as unknown[]) {
    const c = item as Record<string, unknown> | null;
    if (typeof c !== "object" || c === null || typeof c["rule_id"] !== "string" || !isHit(c["on_hit"])) return undefined;
    checks.push({ rule_id: c["rule_id"], on_hit: c["on_hit"] });
  }
  const available: Rule[] = [];
  for (const item of v["available"] as unknown[]) {
    const r = item as Record<string, unknown> | null;
    if (typeof r !== "object" || r === null) return undefined;
    for (const key of ["rule_id", "name", "words", "scope", "trigger", "severity", "status"]) if (typeof r[key] !== "string") return undefined;
    if (typeof r["can_hold"] !== "boolean" || typeof r["always_applies"] !== "boolean" || !isHit(r["authors_on_hit"])) return undefined;
    available.push(r as unknown as Rule);
  }
  return { chosen: v["chosen"], checks, available };
}
