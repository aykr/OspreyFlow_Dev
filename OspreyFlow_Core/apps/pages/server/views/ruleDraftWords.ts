/**
 * The words of a rule's frame and its draft on the Rules and Monitoring page, the form's own checks, and the body it sends (slice RM2b1;
 * ADR-146 decisions 3 and 8; ADR-133 decision 1; FUNCTIONS row `alert-rules`; scenario RU from RU39). The sentence's frame as React's
 * builder writes it (`apps/workspace/src/alerts/SentenceBuilder.tsx`, `sentence.ts`): "When a <subject> …, raise a <severity> alert for
 * <team>, <runs>; for <scope>." Each blank is a closed choice (rule 8). The body is `SentenceRuleInput` (`packages/schemas/sentences.py`)
 * with only the blanks the frame sets: no condition yet (RM2b2 adds them). A refusal of a save is the page's own sentence, matched on the
 * route's code, never its words passed through. Plain words, British English.
 */
import { isList, isObject, isText, optional } from "./packTrendsWords.js";
import { readModel } from "./ruleEditorWords.js";
import { readLists } from "./ruleEditorWords.js";
import type { ListOffer, ModelOffer } from "./ruleEditorWords.js";

type Fields = Record<string, unknown>;

export const SEVERITIES = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
] as const;
export const RUNS = [
  { value: "post_commit", label: "After each load commits" },
  { value: "pre_commit", label: "Before each load commits" },
  { value: "schedule", label: "On a schedule" },
] as const;
export const ON_HIT = [
  { value: "load", label: "Load the rows, with the alert" },
  { value: "hold", label: "Hold the rows for a person to review" },
] as const;
/** The scopes a draft may be saved with: the route refuses the whole deployment at every save (`sentence_refused`). */
export const SCOPES = [
  { value: "this_case", label: "This case: its alerts reach the case's queue" },
  { value: "just_me", label: "Just me: its alerts reach me alone" },
] as const;
export const EVERY = [
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
] as const;
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export const DRAFT_WORDS = {
  // Batch 9 (R52): the Alert rules tree's "One kind of item" leaf, in the walkthrough v0.5's words (step 2).
  newTitle: "Write a new rule",
  chooseTitle: "Which dataset does this rule watch?",
  // ADR-146 Amendment 8 (R109): asked only when the case reads more than one, and offering only the case's own.
  chooseHint: "A rule watches one of this case's datasets, and its dataset never changes. Its conditions are offered from that dataset's model.",
  continue: "Continue",
  noDatasets: "This case has no dataset a rule can watch yet.",
  watches: (name: string): string => `Watches ${name}, a dataset this case reads. A rule's dataset never changes.`,
  draftTitle: (name: string): string => `Draft: ${name}`,
  name: "Rule name",
  nameHint: "Up to 120 characters. It names the rule and its alerts.",
  subject: "When a …",
  /** Batch 9 (R52): the subject is any kind of item the dataset's domain model declares, and how many it declares. */
  subjectHint: (n: number): string => `Any kind of item the domain model declares for this dataset: ${n} ${n === 1 ? "kind" : "kinds"}.`,
  severity: "… raise an alert of severity",
  team: "… for",
  caseTeam: "This case's team",
  teamReach: (count: number, team: string): string =>
    `Its alerts will appear in Alerts, seen by the ${count} member${count === 1 ? "" : "s"} of ${team} and the home case's Authors.`,
  runs: "It runs",
  onHit: "Before each load commits, a hit",
  scope: "Whose rule",
  scheduleLegend: "When a scheduled rule runs (Europe/London)",
  every: "How often",
  hour: "At",
  hourChoose: "Choose an hour",
  hourHint: "Europe/London time",
  weekday: "On",
  weekdayChoose: "Choose a day",
  save: "Save as a draft",
  saved: "Saved as a draft. A draft never runs.",
  /** Batch 4, REQ-027: what was made, and where to find it. */
  savedTitle: "Saved",
  savedAs: (name: string): string => `“${name}” is saved as a draft. A draft never runs.`,
  savedWhereBefore: "You will find it in",
  savedWhereLink: "All alert rules",
  savedWhereAfter: ", under its name, with every alert rule of this case.",
  scheduleHeading: "When a scheduled rule runs",
  back: "Back to all alert rules",
  errorTitle: "There is a problem",
  errors: {
    name: "Enter the rule's name",
    nameLong: "The rule's name is at most 120 characters",
    subject: "Choose what the rule watches",
    hour: "Choose the hour it runs at",
    weekday: "Choose the day of the week it runs on",
    hold: "Only a rule that judges each load before it commits can hold its rows",
  } as Record<string, string>,
  problems: {
    unknownTeam: "There is no such team any more: choose one of the teams listed.",
    deployment: "A rule watches one dataset. A rule for the whole deployment cannot be saved here.",
    datasetFixed: "A rule's dataset is chosen first and never changed.",
    changeRefused: "This rule cannot be changed now: it is retired, or waiting for a second person's approval.",
    invalid: "The rule could not be saved as written. Check each blank and save again.",
    // FE13 (b): S1's refusal, the route's own words (`services/api/app.py`'s `_private_rule_not_shared_handler`).
    privateShared: "A private rule can't be shared. Make a new rule for the case.",
  } as Record<string, string>,
  level: "Only an Author of this case who may write rules can save a rule.",
  unreadable: "The rule's form could not be read just now. Nothing has changed. Try again in a few minutes.",
  notSaved: "The rule could not be saved just now. Nothing has changed. Try again in a few minutes.",
} as const;

/** One dataset the route offers, as the form uses it: its name, its subjects (the types of its model) and its approval policy. */
export interface Offer {
  id: string;
  name: string;
  secondPerson: boolean;
  subjects: string[];
  /** RULE-ED (R113): the dataset's model, its types' properties and its links, for the conditions and the count. */
  model: ModelOffer;
  /** RULE-ED part 2: the lists the dataset may read (`RuleDatasetOffer.lists`), for a screening link. */
  lists: ListOffer[];
}

/** `GET …/rules/datasets`'s `list[RuleDatasetOffer]`, strictly; `undefined` when it is not one. */
export function readOffers(body: unknown): Offer[] | undefined {
  if (!isList(body)) return undefined;
  const out: Offer[] = [];
  for (const o of body) {
    if (!isObject(o) || !isText(o["id"]) || !isText(o["name"]) || typeof o["second_person"] !== "boolean" || !isObject(o["ontology"])) return undefined;
    const types = o["ontology"]["entity_types"];
    if (!isList(types) || !types.every((t) => isObject(t) && isText(t["name"]))) return undefined;
    out.push({ id: o["id"], name: o["name"], secondPerson: o["second_person"], subjects: (types as Fields[]).map((t) => t["name"] as string), model: readModel(o["ontology"]), lists: readLists(o["lists"]) });
  }
  return out;
}

export interface TeamOffer {
  id: string;
  name: string;
  count: number;
}

/** `GET …/alert-teams`'s `list[AlertTeam]`, strictly, as names and member counts (a count of people, never of data). */
export function readTeams(body: unknown): TeamOffer[] | undefined {
  if (!isList(body)) return undefined;
  const out: TeamOffer[] = [];
  for (const t of body) {
    if (!isObject(t) || !isText(t["role_id"]) || !isText(t["display_name"]) || typeof t["member_count"] !== "number") return undefined;
    out.push({ id: t["role_id"], name: t["display_name"], count: t["member_count"] });
  }
  return out;
}

/** The frame as the form holds it. */
export interface Frame {
  name: string;
  subject: string;
  severity: string;
  team: string;
  runs: string;
  onHit: string;
  scope: string;
  every: string;
  hour: string;
  weekday: string;
}

export const EMPTY_FRAME: Frame = { name: "", subject: "", severity: "medium", team: "case", runs: "post_commit", onHit: "load", scope: "this_case", every: "daily", hour: "", weekday: "" };

/** A saved draft's frame, from the sentence its version holds; `undefined` when the draft is not one written as a sentence. */
export function frameOf(version: unknown): Frame | undefined {
  if (!isObject(version) || !isText(version["name"]) || !isObject(version["params"])) return undefined;
  const s = version["params"]["sentence"];
  if (!isObject(s) || !isText(s["subject"])) return undefined;
  const schedule = isObject(s["schedule"]) ? s["schedule"] : undefined;
  return {
    name: version["name"],
    subject: s["subject"],
    severity: isText(s["severity"]) ? s["severity"] : "medium",
    team: s["team"] === "team" && isText(s["team_id"]) ? `team:${s["team_id"]}` : "case",
    runs: isText(s["runs"]) ? s["runs"] : "post_commit",
    onHit: isText(s["on_hit"]) ? s["on_hit"] : "load",
    scope: isText(s["scope"]) ? s["scope"] : "this_case",
    every: schedule && isText(schedule["every"]) ? schedule["every"] : "daily",
    hour: schedule && typeof schedule["hour"] === "number" ? String(schedule["hour"]) : "",
    weekday: schedule && typeof schedule["weekday"] === "number" ? String(schedule["weekday"]) : "",
  };
}

const field = (body: unknown, name: string): string => {
  const value = isObject(body) ? body[name] : undefined;
  return isText(value) ? value : "";
};

/** The frame posted, as typed (each blank a closed choice is checked against its list below). */
export function framePosted(body: unknown): Frame {
  return {
    name: field(body, "name").trim(),
    subject: field(body, "subject"),
    severity: field(body, "severity"),
    team: field(body, "team"),
    runs: field(body, "runs"),
    onHit: field(body, "on_hit"),
    scope: field(body, "scope"),
    every: field(body, "every"),
    hour: field(body, "hour"),
    weekday: field(body, "weekday"),
  };
}

const among = (value: string, list: readonly { value: string }[]): boolean => list.some((o) => o.value === value);

/**
 * The frame's own checks, before anything is sent: each blank the route would refuse is said beside it. `undefined` for a form the page
 * did not draw (a choice it does not offer). The deployment scope is let through to the route, which refuses it in its own words.
 */
export function frameErrors(frame: Frame, subjects: string[]): Record<string, string> | undefined {
  const plain = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,120}$/;
  if (!among(frame.severity, SEVERITIES) || !among(frame.runs, RUNS) || !among(frame.onHit, ON_HIT)) return undefined;
  if (!among(frame.scope, SCOPES) && frame.scope !== "deployment") return undefined;
  if (frame.team !== "case" && !(frame.team.startsWith("team:") && plain.test(frame.team.slice(5)))) return undefined;
  const errors: Record<string, string> = {};
  if (frame.name === "") errors["name"] = DRAFT_WORDS.errors["name"] as string;
  else if (frame.name.length > 120) errors["name"] = DRAFT_WORDS.errors["nameLong"] as string;
  if (!subjects.includes(frame.subject)) errors["subject"] = DRAFT_WORDS.errors["subject"] as string;
  if (frame.runs === "schedule") {
    if (!among(frame.every, EVERY)) return undefined;
    if (!/^(?:[0-9]|1[0-9]|2[0-3])$/.test(frame.hour)) errors["hour"] = DRAFT_WORDS.errors["hour"] as string;
    if (frame.every === "weekly" && !/^[1-7]$/.test(frame.weekday)) errors["weekday"] = DRAFT_WORDS.errors["weekday"] as string;
  }
  if (frame.onHit === "hold" && frame.runs !== "pre_commit") errors["on_hit"] = DRAFT_WORDS.errors["hold"] as string;
  return errors;
}

/** What a saved sentence holds beyond the frame's blanks (RULE-ED, R113): its conditions, link, count and strength, kept as saved when the
 * frame is saved again, and changed only on their own pages. */
export function keptOf(sentence: Fields | undefined): Fields {
  if (sentence === undefined) return {};
  const kept: Fields = {};
  // A blank saved empty (`null`) is left out, so a frame saved again sends what it sent before (the routes' goldens hold the body).
  for (const key of ["conditions", "relationship", "frequency", "strength"]) if (sentence[key] !== undefined && sentence[key] !== null) kept[key] = sentence[key];
  return kept;
}

/** `SentenceRuleInput`, with the blanks the frame sets and what the draft keeps (`keptOf`). */
export function bodyOf(frame: Frame, datasetId: string, kept: Fields = {}): Fields {
  const team = frame.team === "case" ? { team: "case" } : { team: "team", team_id: frame.team.slice(5) };
  const schedule =
    frame.runs === "schedule"
      ? { schedule: { every: frame.every, hour: Number(frame.hour), ...(frame.every === "weekly" ? { weekday: Number(frame.weekday) } : {}) } }
      : {};
  return {
    name: frame.name,
    dataset_id: datasetId,
    sentence: { conditions: [], ...kept, subject: frame.subject, severity: frame.severity, ...team, runs: frame.runs, on_hit: frame.onHit, scope: frame.scope, ...schedule },
  };
}

/** The page's own refusal code for a save the route refused; `undefined` for a refusal it does not say (the unknown path's page). */
export function problemOf(status: number, body: unknown): string | undefined {
  const detail = isObject(body) ? body["detail"] : undefined;
  const code = isObject(body) ? (body["code"] ?? body["error"]) : undefined;
  const inner = isObject(detail) ? detail["error"] : undefined;
  if (status === 409 && code === "unknown_team") return "unknownTeam";
  if (status === 409 && code === "rule_dataset_fixed") return "datasetFixed";
  if (status === 409 && code === "rule_change_refused") return "changeRefused";
  if (status === 409 && code === "private_rule_cannot_be_shared") return "privateShared";
  if (status === 422 && inner === "sentence_refused") return "deployment";
  if (status === 422 && optional(isObject(body) ? body : {}, "detail", isList)) return "invalid";
  return undefined;
}
