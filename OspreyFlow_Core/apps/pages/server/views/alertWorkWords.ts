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
    unconfirmed: "The change could not be confirmed. Look at the alert again before you try again.",
  },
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
