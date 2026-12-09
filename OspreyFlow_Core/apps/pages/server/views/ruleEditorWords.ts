/**
 * The rule editor's words and readers, step 1 (B6, RULE-ED; the owner's R113 of 6 December 2026; ADR-146 decision 3, Amendments 6 and
 * 9): the conditions on the rule's subject and a count in a time window, each added on its own page of the draft (GOV.UK's "add
 * another", REQ-006: closed choices as radios), said back in words; Preview on the last 90 days within the rule's one dataset; Test;
 * Deploy by a holder of Deploy alert rules, never the writer. The sentence is `RuleSentence` (`packages/schemas/sentences.py`): up to
 * five conditions (equals, one of, above, below, between two dates), and a `count` frequency on a dated link the subject has. Nothing
 * here is a call or an access rule: the routes refuse what they refuse, and their refusals of a blank are said at its field.
 * Plain words, British English.
 */
import { isList, isObject, isText } from "./packTrendsWords.js";

type Fields = Record<string, unknown>;

/** The most conditions a sentence takes (`RuleSentence.conditions`, max 5) and the most values "is one of" takes (`ONE_OF_MAX`). */
export const CONDITIONS_MAX = 5;
const ONE_OF_MAX = 20;

/** The tests a condition may make, each with the property types it fits (`rule_sentences.py`'s `fits`). */
export const TESTS = [
  { value: "equals", label: "is", fits: ["string", "enum", "integer", "float", "date", "datetime", "boolean"] },
  { value: "one_of", label: "is one of", fits: ["string", "enum"] },
  { value: "above", label: "is above", fits: ["integer", "float"] },
  { value: "below", label: "is below", fits: ["integer", "float"] },
  { value: "within_time", label: "is between two dates", fits: ["date", "datetime"] },
] as const;

const KIND_OF: Record<string, string> = { string: "text", enum: "one of a list", integer: "a number", float: "a number", date: "a date", datetime: "a date and time", boolean: "yes or no", "string[]": "a list of text" };

export const EDITOR_WORDS = {
  neverRuns: "A draft never runs.",
  conditionsHeading: "Conditions on the item",
  noConditions: "No condition yet: the rule matches every item of its kind.",
  addCondition: "Add a condition",
  fiveAtMost: "A rule has at most five conditions.",
  removeCondition: "Remove",
  removeConditionHidden: (said: string): string => ` the condition: ${said}`,
  conditionKey: (n: number): string => `Condition ${n}`,
  countHeading: "How often",
  noCount: "No count: one match is enough.",
  setCount: "Set a count in a time window",
  changeCount: "Change the count",
  removeCount: "Remove",
  removeCountHidden: " the count",
  countKey: "Count",
  // The condition's page.
  conditionTitle: "Add a condition",
  conditionLede: (subject: string): string => `A condition on the ${subject} the rule watches.`,
  property: "Which property",
  test: "The test",
  value: "The value",
  valueHint: "For “is one of”, separate the values with commas. For “is between two dates”, two dates with “to” between them, for example 1980-01-01 to 1990-12-31.",
  addConditionButton: "Add the condition",
  noProperties: (subject: string): string => `The dataset's model declares no property of a ${subject} a rule can test.`,
  // The count's page.
  countTitle: "A count in a time window",
  countLede: (subject: string): string => `Raise the alert only when a ${subject} has a dated link this many times within a number of days.`,
  link: "Which dated link",
  atLeast: "At least how many times",
  atLeastHint: "A whole number from 2 to 1,000.",
  days: "Within how many days",
  daysHint: "A whole number from 1 to 366.",
  setCountButton: "Set the count",
  noDatedLinks: (subject: string): string => `The dataset's model has no dated link a ${subject} has, so there is nothing to count.`,
  backToDraft: "Back to the draft",
  errors: {
    property: (subject: string): string => `Choose a property of a ${subject}`,
    test: "Choose the test",
    misfit: (test: string, property: string, kind: string): string => `“${test}” does not fit ${property}, which is ${kind}`,
    value: "Enter the value",
    number: "Enter a number, for example 180",
    oneOf: `Enter from 2 to ${ONE_OF_MAX} values, separated by commas`,
    dates: "Enter two dates with “to” between them, the first not after the second, for example 1980-01-01 to 1990-12-31",
    choice: (values: readonly string[]): string => `Choose one of ${values.join(", ")}`,
    full: "A rule has at most five conditions. Remove one first.",
    link: "Choose the dated link to count",
    kind: "Choose what kind of link",
    linkType: "Choose the link type",
    otherType: "Choose the kind of item",
    steps: "Choose how many steps",
    list: "Choose the screening list",
    pattern: "Choose one of your saved patterns",
    patternName: "Enter the rule's name, in up to 120 characters",
    severity: "Choose a severity",
    dataset: "Choose the dataset this rule watches",
    areaName: "Name the area, in up to 80 characters",
    corners: "Enter from 3 to 64 corners, one to a line, each a latitude and a longitude with a comma between, for example 54.9701, -1.6102",
    atLeast: "Enter a whole number from 2 to 1,000",
    days: "Enter a whole number from 1 to 366",
  },
  // The link (part 2).
  linkHeading: "The link",
  noLink: "No link: the item alone is enough.",
  addLink: "Add a link",
  changeLink: "Change the link",
  removeLink: "Remove",
  removeLinkHidden: " the link",
  linkKey: "Link",
  linkTitle: "A link",
  linkLede: (subject: string): string => `What the ${subject} must be linked to, or be on. A rule has one link.`,
  kind: "What kind of link",
  continue: "Continue",
  linkTypeTitle: "Linked by a link type",
  linkType: "Which link type",
  stepsTitle: "Within a number of steps",
  otherType: "Of what kind of item",
  steps: "Within how many steps",
  hotlistTitle: "On a hotlist",
  hotlistLede: (subject: string): string => `The rule matches a ${subject} whose identifier is on one of your active hotlists.`,
  screeningTitle: "On a screening list",
  list: "Which screening list",
  noScreeningLists: "This dataset reads no screening list.",
  noLinkTypes: (subject: string): string => `The dataset's model has no link type a ${subject} has.`,
  setLink: "Set the link",
  /** The area's map (with scripts on): the case map's drawing, its words for an area. */
  mapLabel: "Map for drawing the area",
  /** The pages review's M5: the area page's own words when there is no map, each sending the person to the box. */
  mapWords: {
    noBasemap: "This service has no basemap to draw the area on. Type the corners in the box below.",
    basemapNotBuilt: "The basemap has not been built yet, so the area cannot be drawn on a map. Type the corners in the box below.",
    mapFailed: "The map could not be drawn just now. Type the corners in the box below.",
    noWebgl: "This browser cannot draw the map (it needs WebGL 2). Type the corners in the box below.",
  },
  mapDrawing: "Drawing the map…",
  mapKeys: "Move the map with the arrow keys; zoom with + and -.",
  drawGroup: "Draw the area on the map",
  drawStart: "Draw on the map",
  drawHint: "Press the map to add each corner. By keyboard, move the map with the arrow keys and press Space, or Add a corner at the centre, to add a corner at the map's centre. Enter or a double press finishes; Esc cancels.",
  drawAddCentre: "Add a corner at the centre",
  drawUndo: "Undo the last corner",
  drawFinish: "Finish",
  drawCancel: "Cancel",
  areaTitle: "Present at a place inside a drawn area",
  placeLink: "Which link puts it at a place",
  areaName: "The area's name",
  areaNameHint: "As the rule will say it, for example the perimeter road.",
  corners: "The area's corners",
  cornersHint: "One corner to a line, in order round the edge: a latitude and a longitude with a comma between, for example 54.9701, -1.6102. From 3 to 64 corners.",
  // The rule, as a sentence (the prototype's steps 2 and 3; the pages review's S4).
  sentenceHeading: "The rule, as a sentence",
  sentenceUnsaid: "The rule could not be put into one sentence just now. Its parts are listed below.",
  /** What a refusal of the sentence was stopping (`RIGHT_NEEDED_WORDS.happened`). */
  sentenceDoing: "see the rule as one sentence",
  showPattern: "Show the drawn pattern",
  // A rule over several items (part 5).
  patternTitle: "A rule over several items",
  patternLede: "Choose one of your saved patterns, drawn in the query builder. The rule raises an alert when the pattern matches.",
  pattern: "Which pattern",
  noPatterns: "You have no saved pattern yet.",
  drawPattern: "Draw a pattern in the query builder",
  patternName: "Rule name",
  patternNameHint: "Up to 120 characters. It names the rule and its alerts.",
  matches: (name: string): string => `Matches your saved pattern “${name}”`,
  /** A draft pinned at a version of its pattern (the M-R1 review's M1): the version tested and deployed, said with its name. */
  matchesAt: (name: string, version: number): string => `Matches your saved pattern “${name}”, version ${version}`,
  matchesUnnamed: "Matches one of your saved patterns",
  /** The pattern's drawing in words (the prototype's step 4; the S4 review's S3). */
  drawnPattern: (drawn: string): string => `The drawn pattern: ${drawn}`,
  /** Under Write a new rule's sentence: it is the choices as they stand (the S4 review's S3). */
  sentenceNewHint: "This is the rule with the choices below as they are now. Save it as a draft to see it with your own.",
  /** The owner's R117: a pattern rule runs after each load is saved, said in words; it has no schedule (ADR-146 Amendment 9). */
  patternRunsKey: "It runs",
  patternRuns: "After each load is saved",
  /** The pages review's S4: the prototype's Severity for a rule over several items, the rule frame's three. */
  severity: "Severity",
  patternTestNote: "Test shows what the pattern matches in this dataset now. A pattern has no preview over a period.",
  /** The pages review's M3: a pattern is matched against what is stored now. */
  patternTestButton: "Test the pattern now",
  patternMatches: (n: number): string => `It matches ${n} ${n === 1 ? "item" : "items"} now.`,
  newPatternRule: "Save a pattern as a rule",
  // Preview, Test and Deploy.
  actionsHeading: "Preview, test and deploy",
  previewButton: "Preview on the last 90 days",
  previewed: (n: number, dataset: string): string => `Over the last 90 days, in ${dataset}, this rule would have raised ${n} ${n === 1 ? "alert" : "alerts"}.`,
  previewFailed: "The preview could not be made just now. Nothing has changed. Try again in a few minutes.",
  previewTooMany: "The preview found more than can be counted at once, so no number is given. Narrow the rule with a condition and preview again.",
  testButton: "Test over the last 30 days",
  tested: (n: number): string => `Over the last 30 days it would have raised ${n} ${n === 1 ? "alert" : "alerts"}.`,
  testedBefore: "This draft is tested.",
  testFailed: "The test could not be run just now. Nothing has changed. Try again in a few minutes.",
  deployButton: "Deploy the rule",
  writer: "You wrote this draft, so another holder of Deploy alert rules deploys it.",
  needsRight: "Deploying a rule needs the right Deploy alert rules.",
  untested: "It can be deployed once it is tested.",
  /** FE13 (a), R208 (2): a private rule's owner makes it live alone while its draft keeps it private; no one else can read it. */
  ownerDeploys: "This rule is private: its alerts reach you alone, so you deploy it yourself.",
  ownerUntested: "This rule is private, so you deploy it yourself once it is tested.",
  deployedTitle: "Deployed",
  deployed: (name: string): string => `“${name}” is deployed. It now runs, and its alerts reach the case's queue.`,
  deployedPrivate: (name: string): string => `“${name}” is deployed. It now runs, and its alerts reach you alone.`,
  deployRefused: "This rule could not be deployed: it changed, or is no longer a tested draft. Open it again.",
  deployFailed: "The rule could not be deployed just now. Nothing has changed. Try again in a few minutes.",
  allRules: "All alert rules",
} as const;

export interface PropertyOffer {
  name: string;
  type: string;
  values?: string[];
}

export interface TypeOffer {
  name: string;
  properties: PropertyOffer[];
}

export interface LinkOffer {
  name: string;
  label: string;
  from: string[];
  to: string[];
  temporal: boolean;
}

/** The model a rule's dataset offers (`RuleDatasetOffer.ontology`), its types with their properties and its links. */
export interface ModelOffer {
  types: TypeOffer[];
  links: LinkOffer[];
}

const texts = (value: unknown): value is string[] => isList(value) && value.every(isText);

/** The model in an offer's `ontology`; a property or link that is not whole is left out of what can be chosen, never guessed. */
export function readModel(ontology: unknown): ModelOffer {
  const o = isObject(ontology) ? ontology : {};
  const types = (isList(o["entity_types"]) ? o["entity_types"] : []).filter(isObject).filter((t) => isText(t["name"]));
  const links = (isList(o["edge_types"]) ? o["edge_types"] : []).filter(isObject);
  return {
    types: types.map((t) => ({
      name: t["name"] as string,
      properties: (isList(t["properties"]) ? t["properties"] : [])
        .filter(isObject)
        .filter((p) => isText(p["name"]) && isText(p["type"]) && p["sensitivity"] !== "high")
        .map((p) => ({ name: p["name"] as string, type: p["type"] as string, ...(texts(p["values"]) ? { values: p["values"] } : {}) })),
    })),
    links: links
      .filter((l) => isText(l["name"]) && texts(l["from"]) && texts(l["to"]))
      .map((l) => ({ name: l["name"] as string, label: isText(l["label"]) && l["label"] !== "" ? l["label"] : (l["name"] as string).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), from: l["from"] as string[], to: l["to"] as string[], temporal: l["temporal"] === true })),
  };
}

const touches = (link: LinkOffer, type: string): boolean => link.from.includes(type) || link.to.includes(type);

/** The dated links a subject has: the only ones a count may be made on (`rule_sentences.py`: `not_events`, `link_not_for_subject`). */
export const datedLinksOf = (model: ModelOffer, subject: string): LinkOffer[] => model.links.filter((l) => l.temporal && touches(l, subject));

export const propertiesOf = (model: ModelOffer, subject: string): PropertyOffer[] => model.types.find((t) => t.name === subject)?.properties ?? [];

const spoken = (name: string): string => name.replace(/_/g, " ");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** An ISO date or time as a day, in UTC: "1 January 1980". */
function day(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
const ymd = (iso: string): string => iso.slice(0, 10);

/** A saved condition, said: "family name is Okafor". */
export function conditionWords(c: Fields): string {
  const property = spoken(isText(c["property"]) ? c["property"] : "");
  switch (c["op"]) {
    case "equals":
      return `${property} is ${String(c["value"])}`;
    case "one_of":
      return `${property} is one of ${texts(c["values"]) ? c["values"].join(", ") : ""}`;
    case "above":
      return `${property} is above ${String(c["value"])}`;
    case "below":
      return `${property} is below ${String(c["value"])}`;
    case "within_time":
      return `${property} is between ${isText(c["start"]) ? day(c["start"]) : "any time"} and ${isText(c["end"]) ? day(c["end"]) : "any time"}`;
    case "within_area":
      return `${property} is inside ${isObject(c["area"]) && isText(c["area"]["name"]) ? c["area"]["name"] : "the drawn area"}`;
    default:
      return property;
  }
}

/** A saved count, said: "Called a Phone 3 or more times in 14 days". */
export function countWords(f: Fields, model: ModelOffer, subject: string): string {
  const link = model.links.find((l) => l.name === f["link_type"]);
  const label = link?.label ?? spoken(String(f["link_type"]));
  const other = link === undefined ? undefined : link.from.includes(subject) ? link.to[0] : link.from[0];
  return `${label}${other ? ` a ${other}` : ""} ${String(f["at_least"])} or more times in ${String(f["within_days"])} days`;
}

/** The kinds of link a rule may have, each with the words its choice is offered in. `at_location` needs a drawn area (part 4). */
export const LINK_KINDS = [
  { value: "linked", label: "Linked to another item by a link type" },
  { value: "at_location", label: "Present at a place inside a drawn area" },
  { value: "within_steps", label: "Within a number of steps of a kind of item" },
  { value: "on_hotlist", label: "On one of your hotlists" },
  { value: "on_screening_list", label: "On a screening list" },
] as const;

/** Only a person or an organisation is screened by name (`rule_sentences.py`: `not_screened`). */
const SCREENED = new Set(["Person", "Organisation"]);

export interface ListOffer {
  id: string;
  name: string;
  kind: string;
}

/** The link types that put a subject at a Location (`rule_sentences.py`: `at_location` needs both ends). */
export const placeLinksOf = (model: ModelOffer, subject: string): LinkOffer[] => model.links.filter((l) => touches(l, subject) && touches(l, "Location"));

/** The kinds offered for `subject` in `model`: a screening list for a person or an organisation only; a drawn area only where the
 * subject has a link to a Location. */
export const linkKindsFor = (subject: string, model?: ModelOffer): (typeof LINK_KINDS)[number][] =>
  LINK_KINDS.filter((k) => (k.value !== "on_screening_list" || SCREENED.has(subject)) && (k.value !== "at_location" || (model !== undefined && placeLinksOf(model, subject).length > 0)));

/** The most corners an area takes (`AREA_POINTS_MAX`). */
const AREA_POINTS_MAX = 64;

/** An area's corners as the page's box holds them: one "latitude, longitude" to a line. */
export const cornersText = (points: unknown): string =>
  (isList(points) ? points : []).filter(isObject).map((p) => `${String(p["lat"])}, ${String(p["lon"])}`).join("\n");

/** The corners typed, or `undefined` when any line is not a latitude and a longitude on the globe, or there are too few or many. */
function cornersOf(text: string): { lat: number; lon: number }[] | undefined {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== "");
  if (lines.length < 3 || lines.length > AREA_POINTS_MAX) return undefined;
  const points: { lat: number; lon: number }[] = [];
  for (const line of lines) {
    const m = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(line);
    if (m === null) return undefined;
    const lat = Number(m[1]);
    const lon = Number(m[2]);
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
    points.push({ lat, lon });
  }
  return points;
}

/** The link types a subject has, dated or not. */
export const linkTypesOf = (model: ModelOffer, subject: string): LinkOffer[] => model.links.filter((l) => touches(l, subject));

/** The lists in an offer (`RuleDatasetOffer.lists`); one that is not whole is left out. */
export function readLists(lists: unknown): ListOffer[] {
  return (isList(lists) ? lists : []).filter(isObject).filter((l) => isText(l["id"]) && isText(l["name"]) && isText(l["kind"])).map((l) => ({ id: l["id"] as string, name: l["name"] as string, kind: l["kind"] as string }));
}

const otherEnd = (link: LinkOffer, subject: string): string | undefined => (link.from.includes(subject) ? link.to[0] : link.from[0]);

/** A saved link, said: "Owns a Phone", "Within 2 steps of a Phone", "On one of your hotlists", "On the screening list …". */
export function linkWords(r: Fields, model: ModelOffer, subject: string, lists: ListOffer[]): string {
  switch (r["kind"]) {
    case "linked": {
      const link = model.links.find((l) => l.name === r["link_type"]);
      const other = isText(r["other_type"]) ? r["other_type"] : link === undefined ? undefined : otherEnd(link, subject);
      return `${link?.label ?? spoken(String(r["link_type"]))}${other ? ` a ${other}` : ""}`;
    }
    case "within_steps":
      return `Within ${String(r["steps"])} ${r["steps"] === 1 ? "step" : "steps"} of a ${String(r["other_type"])}`;
    case "on_hotlist":
      return "On one of your hotlists";
    case "on_screening_list": {
      const list = lists.find((l) => l.id === r["list_id"]);
      return list === undefined ? "On a screening list" : `On the screening list ${list.name}`;
    }
    case "at_location": {
      const link = model.links.find((l) => l.name === r["link_type"]);
      return `${link?.label ?? spoken(String(r["link_type"]))} a Location inside ${isObject(r["area"]) && isText(r["area"]["name"]) ? r["area"]["name"] : "the drawn area"}`;
    }
    default:
      return "A link";
  }
}

/** The link a detail page's fields say, or the errors at its fields. */
export function linkOf(kind: string, form: Record<string, string>, model: ModelOffer, subject: string, lists: ListOffer[]): { relationship: Fields } | { errors: Record<string, string> } {
  const W = EDITOR_WORDS.errors;
  if (kind === "linked") {
    return linkTypesOf(model, subject).some((l) => l.name === form["link_type"]) ? { relationship: { kind: "linked", link_type: form["link_type"] } } : { errors: { link_type: W.linkType } };
  }
  if (kind === "within_steps") {
    const errors: Record<string, string> = {};
    if (!model.types.some((t) => t.name === form["other_type"])) errors["other_type"] = W.otherType;
    if (!/^[1-4]$/.test(form["steps"] ?? "")) errors["steps"] = W.steps;
    return Object.keys(errors).length > 0 ? { errors } : { relationship: { kind: "within_steps", steps: Number(form["steps"]), other_type: form["other_type"] } };
  }
  if (kind === "on_hotlist") return { relationship: { kind: "on_hotlist" } };
  if (kind === "at_location") {
    const errors: Record<string, string> = {};
    if (!placeLinksOf(model, subject).some((l) => l.name === form["link_type"])) errors["link_type"] = W.linkType;
    const name = (form["area_name"] ?? "").trim();
    if (name === "" || name.length > 80) errors["area_name"] = W.areaName;
    const points = cornersOf(form["corners"] ?? "");
    if (points === undefined) errors["corners"] = W.corners;
    if (Object.keys(errors).length > 0 || points === undefined) return { errors };
    return { relationship: { kind: "at_location", link_type: form["link_type"], area: { name, points } } };
  }
  return lists.some((l) => l.kind === "screening" && l.id === form["list_id"]) ? { relationship: { kind: "on_screening_list", list_id: form["list_id"] } } : { errors: { list_id: W.list } };
}

/** The condition page's fields as posted. */
export interface ConditionForm {
  property: string;
  test: string;
  value: string;
}

/** The condition the form says, or the errors at its fields. */
export function conditionOf(form: ConditionForm, subject: string, properties: PropertyOffer[]): { condition: Fields } | { errors: Record<string, string> } {
  const W = EDITOR_WORDS.errors;
  const errors: Record<string, string> = {};
  const property = properties.find((p) => p.name === form.property);
  const test = TESTS.find((t) => t.value === form.test);
  if (property === undefined) errors["property"] = W.property(subject);
  if (test === undefined) errors["test"] = W.test;
  if (property === undefined || test === undefined) return { errors };
  if (!(test.fits as readonly string[]).includes(property.type)) return { errors: { test: W.misfit(test.label, spoken(property.name), KIND_OF[property.type] ?? property.type) } };
  const value = form.value.trim();
  if (value === "") return { errors: { value: W.value } };
  const listed = (v: string): boolean => property.values === undefined || property.values.includes(v);
  switch (test.value) {
    case "above":
    case "below": {
      if (!/^-?\d+(\.\d+)?$/.test(value)) return { errors: { value: W.number } };
      return { condition: { op: test.value, property: property.name, value: Number(value) } };
    }
    case "one_of": {
      const values = value.split(",").map((v) => v.trim()).filter((v) => v !== "");
      if (values.length < 2 || values.length > ONE_OF_MAX || values.some((v) => v.length > 200)) return { errors: { value: W.oneOf } };
      if (!values.every(listed)) return { errors: { value: W.choice(property.values ?? []) } };
      return { condition: { op: "one_of", property: property.name, values } };
    }
    case "within_time": {
      const m = /^(\d{4}-\d{2}-\d{2})\s+to\s+(\d{4}-\d{2}-\d{2})$/.exec(value);
      const real = (d: string): boolean => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
      if (m === null || !real(m[1] as string) || !real(m[2] as string) || (m[1] as string) > (m[2] as string)) return { errors: { value: W.dates } };
      return { condition: { op: "within_time", property: property.name, start: `${m[1]}T00:00:00Z`, end: `${m[2]}T23:59:59Z` } };
    }
    default: {
      if (value.length > 200) return { errors: { value: W.value } };
      if (!listed(value)) return { errors: { value: W.choice(property.values ?? []) } };
      return { condition: { op: "equals", property: property.name, value } };
    }
  }
}

/** A saved condition as the condition page's value field holds it (for a page drawn again). */
export function valueOf(c: Fields): string {
  if (c["op"] === "one_of") return texts(c["values"]) ? c["values"].join(", ") : "";
  if (c["op"] === "within_time") return `${isText(c["start"]) ? ymd(c["start"]) : ""} to ${isText(c["end"]) ? ymd(c["end"]) : ""}`;
  return c["value"] === undefined ? "" : String(c["value"]);
}

export interface CountForm {
  link: string;
  atLeast: string;
  days: string;
}

/** The count the form says, or the errors at its fields. */
export function countOf(form: CountForm, links: LinkOffer[]): { frequency: Fields } | { errors: Record<string, string> } {
  const W = EDITOR_WORDS.errors;
  const errors: Record<string, string> = {};
  if (!links.some((l) => l.name === form.link)) errors["link"] = W.link;
  const atLeast = /^\d{1,4}$/.test(form.atLeast.trim()) ? Number(form.atLeast.trim()) : NaN;
  if (!(atLeast >= 2 && atLeast <= 1000)) errors["at_least"] = W.atLeast;
  const days = /^\d{1,3}$/.test(form.days.trim()) ? Number(form.days.trim()) : NaN;
  if (!(days >= 1 && days <= 366)) errors["days"] = W.days;
  if (Object.keys(errors).length > 0) return { errors };
  return { frequency: { kind: "count", link_type: form.link, at_least: atLeast, within_days: days } };
}

/** The field a route's refusal of a blank is said at (`SentenceRefusal.blank`): a condition's at its property, the count's at its link. */
export function refusedAt(body: unknown): { field: string; words: string; blank: string } | undefined {
  if (!isObject(body) || body["error"] !== "sentence_refused" || !isText(body["blank"]) || !isText(body["detail"])) return undefined;
  const words = `${body["detail"].charAt(0).toUpperCase()}${body["detail"].slice(1)}`;
  if (body["blank"].startsWith("conditions[")) return { field: "property", words, blank: body["blank"] };
  if (body["blank"] === "frequency") return { field: "link", words, blank: body["blank"] };
  if (body["blank"] === "relationship") return { field: "relationship", words, blank: body["blank"] };
  return { field: "", words, blank: body["blank"] };
}

/** The draft version as the editor reads it (`RuleVersion`): who wrote it, whether this version is tested, its sentence. */
export interface DraftVersion {
  name: string;
  proposedBy: string;
  tested: boolean;
  sentence: Fields;
  /** Part 5: a rule over several items names its saved pattern, and holds no sentence. */
  patternId?: string;
  /** Its severity (S4): medium when the draft was saved before one was kept. */
  severity?: string;
  /** A sentence rule's drawn pattern, saved as its writer's at every save (its "advanced" view in the query builder). */
  drawnPatternId?: string;
  /** The version of the pattern the draft pinned when saved (ADR-146 Amendment 9, M-R1): the one Test and Deploy run, and so the
   * one the page describes (the M-R1 review's M1). Absent for a draft saved before pinning, until the next start pins it. */
  patternVersion?: number;
}

/** The rule a draft belongs to, as the rules list gives it: its owner, and its just_me column with its params, which say it private. */
export interface HeldRule {
  ownerId: string | undefined;
  justMe: boolean;
  params: unknown;
}

export function readHeldRule(row: Record<string, unknown>): HeldRule {
  return { ownerId: isText(row["owner_id"]) ? row["owner_id"] : undefined, justMe: row["just_me"] === true, params: row["params"] };
}

/** Private as the store says it (`typology_rules.kept_just_for_its_owner`): its just_me column, or a sentence scoped just_me. */
const keptPrivate = (justMe: boolean, sentence: unknown): boolean => justMe || (isObject(sentence) && sentence["scope"] === "just_me");

/**
 * FE13 (a): whether `reader` makes this draft live alone, as the store's Make live decides it (R208 (2)): the rule private now and
 * after its draft (the column is never cleared by a draft), and the reader its owner. Only what the page offers and says; the route
 * decides (rule 3).
 */
export function ownerAlone(rule: HeldRule, version: DraftVersion, reader: string | undefined): boolean {
  const now = keptPrivate(rule.justMe, isObject(rule.params) ? rule.params["sentence"] : undefined);
  const after = keptPrivate(rule.justMe, version.patternId === undefined ? version.sentence : undefined);
  return now && after && reader !== undefined && reader === rule.ownerId;
}

/** A pinned version as the route gives it: a whole number from 1. */
const versionOf = (value: unknown): { patternVersion: number } | Record<string, never> =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 ? { patternVersion: value } : {};

export function readDraftVersion(body: unknown): DraftVersion | undefined {
  if (isObject(body) && isText(body["name"]) && isObject(body["params"]) && body["params"]["typology"] === "pattern" && isText(body["params"]["pattern_id"])) {
    return { name: body["name"], proposedBy: isText(body["proposed_by"]) ? body["proposed_by"] : "", tested: isText(body["tested_at"]), sentence: {}, patternId: body["params"]["pattern_id"], severity: isText(body["params"]["severity"]) ? body["params"]["severity"] : "medium", ...versionOf(body["params"]["pattern_version"]) };
  }
  if (!isObject(body) || !isText(body["name"]) || !isObject(body["params"]) || !isObject(body["params"]["sentence"])) return undefined;
  return {
    name: body["name"],
    proposedBy: isText(body["proposed_by"]) ? body["proposed_by"] : "",
    tested: isText(body["tested_at"]),
    sentence: body["params"]["sentence"],
    ...(isText(body["params"]["pattern_id"]) ? { drawnPatternId: body["params"]["pattern_id"], ...versionOf(body["params"]["pattern_version"]) } : {}),
  };
}
