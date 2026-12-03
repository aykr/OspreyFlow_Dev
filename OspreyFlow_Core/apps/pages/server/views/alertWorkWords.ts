/**
 * Working an alert on its page: the words and the readers of the forms (slice RM1d1; ADR-133 stage (a); ADR-146 decision 8 and Amendment 1;
 * scenario AL's rows from AL16). Claim, Release, and Give to (a member of the case, or, by the team's lead, a member of the team), in the
 * React queue's words (`apps/workspace/src/alerts/AlertQueue.tsx`, about :483-488, :650-670, :719).
 *
 * **Presentation, not access** (the brief's question 1 (a); ADR-112: `/v1/me/rights` is "Not a gate"). A form is drawn for a holder of
 * `triage_alerts`, by the alert's state and holder as the route will judge them; the route decides, and every refusal is said here.
 *
 * **The Conduit's sentences are copied and matched, never passed through** (question 2 (a)): the four sentences of `assignment_refused`
 * (`services/api/alert_queue.py`, `assign`) are written below and matched exactly; one the page does not know is said as "This alert cannot be
 * given to that person.", so a changed route sentence fails a test instead of reaching a person.
 *
 * A person is offered by the name the Conduit sends, "a member" where none is sent; the radio's value is the person's own identifier, which
 * the route asks for, and is never drawn as words.
 */

export const WORK_WORDS = {
  claim: "Claim",
  release: "Release",
  giveToCase: "Give to (a member of the case)",
  giveToTeam: "Give to (a member of the team)",
  give: "Give",
  aMember: "a member",
  /** After the route said yes (a banner on the page read again). */
  done: {
    claim: "You have claimed this alert.",
    release: "Released for someone else.",
    given: "Given to",
    closedTrue: "Closed as True match; what it found is now confirmed.",
    closed: "Closed: what it found stays a suggestion.",
    proposed: "Close proposed; it waits for a second person to approve it.",
    approved: "Approved: the alert is closed.",
    sentBack: "Sent back to the member who proposed it.",
    withdrawn: "Withdrawn: the alert is yours again.",
    suppressed: "Suppressed.",
  },
  /** After the route said no, matched by the page (never the Conduit's own words passed through). */
  problems: {
    moved: "Someone else has acted on this alert. Here it is now.",
    level: "Only an editor of this case can work on its alerts.",
    notLead: "Only the team's lead, or its cover, gives one of the team's alerts to a member.",
    notTeamMember: "That person is not a member of the team who can work on this case's alerts.",
    notCaseMember: "That person is not a member of this case who can work on alerts.",
    audience: "An alert shared with a team, or its owner's alone, is claimed by someone who can see it; it cannot be given to another person.",
    refused: "This alert cannot be given to that person.",
    ownChange: "You proposed this close, so someone else must approve it.",
    notHomeAuthor: "Only an Author of the case this alert's dataset belongs to can close it.",
    closeNeeds: "To close it, choose a closing reason and say why, in words (at most 2,000 characters).",
    sendBackNeeds: "Say why, in words (at most 1,000 characters).",
    suppressNeeds: "Enter a real date as a day, a month and a year, and say why, in words (at most 2,000 characters).",
    notSuppressLead: "Only the team's lead, or its cover, suppresses one of its alerts.",
    suppressPast: "A suppression ends today or later.",
    suppressFar: "A suppression ends at most 90 days ahead.",
    suppressRefused: "This alert cannot be suppressed until that day.",
    notKnown: "The change could not be confirmed. Open the alert again to see where it stands.",
    // Batch 9 (R52): *Show on the graph* refused for the level (the add-by-list page's words).
    graphLevel: "You need the Editor level on this case to change its graph. Nothing was added.",
  },
  /** RM1d2: closing, the second person, and the proposer's withdrawal, in React's words (`AlertQueue.tsx`, about :505-585). */
  closeLegend: "Close this alert",
  closingReason: "Closing reason",
  trueMatchHint: "What it found will be confirmed.",
  closeWhy: "Why, in words: the reason for closing",
  closeButton: "Close the alert",
  proposeButton: "Propose the close",
  secondPersonLegend: "A second person decides this close",
  approve: "Approve",
  sendBackWhy: "Why send it back",
  sendBack: "Send back",
  proposerSays: "You proposed this close; another member with the right approves it. You may withdraw it.",
  withdrawWhy: "Why withdraw it",
  withdraw: "Withdraw the close",
  /** RM1e: *Suppress until…* (`AlertQueue.tsx`, about :676-691), the team's lead's alone. */
  suppressLegend: "Suppress until (at most 90 days ahead)",
  day: "Day",
  month: "Month",
  year: "Year",
  suppressWhy: "Why, in words: the reason for suppressing it",
  suppressButton: "Suppress until…",
  suppressedUntil: "Suppressed until",
  staysOpen: "It stays open.",
  bannerTitle: "Done",
  problemTitle: "There is a problem",
} as const;

export type Done = keyof typeof WORK_WORDS.done;
export type Problem = keyof typeof WORK_WORDS.problems;

/** The route's 422 sentence (`assignment_refused`), matched to the page's own words; an unknown one is `refused`. */
export function assignmentProblem(body: unknown): Problem {
  const detail = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["detail"] : undefined;
  const sentences: [Problem, string][] = [
    ["notLead", WORK_WORDS.problems.notLead],
    ["notTeamMember", WORK_WORDS.problems.notTeamMember],
    ["notCaseMember", WORK_WORDS.problems.notCaseMember],
    ["audience", WORK_WORDS.problems.audience],
  ];
  for (const [key, words] of sentences) if (detail === words) return key;
  return "refused";
}

export const isDone = (value: unknown): value is Done => typeof value === "string" && Object.hasOwn(WORK_WORDS.done, value);
export const isProblem = (value: unknown): value is Problem => typeof value === "string" && Object.hasOwn(WORK_WORDS.problems, value);

export interface Person {
  id: string;
  name: string;
}

/** The case's members the route offers (`AlertAssignee`), by name; undefined when the body is not the route's list. */
export function assigneesOf(body: unknown): Person[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const people: Person[] = [];
  for (const item of body) {
    if (typeof item !== "object" || item === null) return undefined;
    const { id, name } = item as Record<string, unknown>;
    if (typeof id !== "string" || (name !== null && typeof name !== "string")) return undefined;
    people.push({ id, name: typeof name === "string" && name !== "" ? name : WORK_WORDS.aMember });
  }
  return people;
}

/** The members of the team the reader leads (`AlertTeam` with `lead`), by name; undefined when the body is not the route's list. */
export function teamMembersOf(body: unknown, team: string): Person[] | undefined {
  if (!Array.isArray(body)) return undefined;
  for (const item of body) {
    if (typeof item !== "object" || item === null) return undefined;
    const t = item as Record<string, unknown>;
    if (t["role_id"] !== team || t["lead"] !== true) continue;
    if (!Array.isArray(t["members"])) return undefined;
    const names = typeof t["member_names"] === "object" && t["member_names"] !== null ? (t["member_names"] as Record<string, unknown>) : {};
    const people: Person[] = [];
    for (const id of t["members"]) {
      if (typeof id !== "string") return undefined;
      const name = names[id];
      people.push({ id, name: typeof name === "string" && name !== "" ? name : WORK_WORDS.aMember });
    }
    return people;
  }
  return [];
}

/** The route's 403 for a close (`close_refusal`: `own_change`, `not_the_home_cases_author`), matched; undefined for any other body. */
export function closeProblem(body: unknown): Problem | undefined {
  const detail = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["detail"] : undefined;
  const error = typeof detail === "object" && detail !== null ? (detail as Record<string, unknown>)["error"] : undefined;
  if (error === "own_change") return "ownChange";
  if (error === "not_the_home_cases_author") return "notHomeAuthor";
  return undefined;
}

/** Words of a form, stripped, of 1 to `most` characters: the route's own bounds (`AlertDispositionInput`, `RuleChangeRejection`). */
export function wordsOf(value: unknown, most: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const words = value.trim();
  return words.length >= 1 && words.length <= most ? words : undefined;
}

/** The route's 422 for a suppression (`suppress_refused`), matched to the page's own words; an unknown one is `suppressRefused`. */
export function suppressProblem(body: unknown): Problem {
  const detail = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["detail"] : undefined;
  const sentences: [Problem, string][] = [
    ["notSuppressLead", WORK_WORDS.problems.notSuppressLead],
    ["suppressPast", WORK_WORDS.problems.suppressPast],
    ["suppressFar", WORK_WORDS.problems.suppressFar],
  ];
  for (const [key, words] of sentences) if (detail === words) return key;
  return "suppressRefused";
}

/** A GOV.UK date input's three parts as `YYYY-MM-DD`, when they make a real date (the brief's question 1 (a): the window is the route's). */
export function dateOf(day: unknown, month: unknown, year: unknown): string | undefined {
  const parts = [day, month, year];
  if (!parts.every((p) => typeof p === "string" && /^\d+$/.test(p.trim()))) return undefined;
  const [d, m, y] = parts.map((p) => Number((p as string).trim())) as [number, number, number];
  if (String(y).length !== 4 || m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const at = new Date(Date.UTC(y, m - 1, d));
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return undefined;
  return at.toISOString().slice(0, 10);
}
