/**
 * The words of the connection strength page and its strict reader (slice RM4a; ADR-139 decisions 1, 3 and 7 and Amendment 2; FUNCTIONS
 * row `connection-strength`; scenario CN). React's words (`apps/workspace/src/strength/StrengthPanel.tsx`): each influencer by its label,
 * its layer ("shipped", "this installation", "this case"), the link types it changes by their names, the change and its size in words,
 * and its trigger; "Switched off in this case"; "How strength is worked out in this case"; "As the installation chooses"; "This case's
 * influencers are saved." No id is drawn as text: an influencer's id is in its checkbox's value alone. Plain words, British English.
 */
import { SERVICE } from "../serviceName.js";
import { isList, isNumber, isObject, isText, oneOf, optional } from "./packTrendsWords.js";

type Fields = Record<string, unknown>;

export const LAYERS: Record<string, string> = { file: "shipped", installation: "this installation", case: "this case" };
export const COMPOSITIONS = [
  { value: "", label: "As the installation chooses" },
  { value: "standard", label: "Standard: the drawn strength, from 0 to 1" },
  { value: "client_parity", label: "Raw-sum parity: rarity plus boosts, unbounded" },
] as const;

export const STRENGTH_WORDS = {
  title: "Connection strength",
  lede: `How strong each link is drawn, and what changes it: the influencers in force in this case, from what ${SERVICE} ships, this installation's set and this case's own.`,
  inForce: "Influencers in force",
  caption: "The influencers in force in this case",
  columns: ["Influencer", "From", "Changes", "How", "When"],
  switchedOff: "Switched off in this case",
  noInfluencers: "No influencer is in force.",
  composition: (words: string, from: string): string => `Strength is worked out ${words}, as ${from} chooses.`,
  compositionWords: { standard: "as the drawn strength, from 0 to 1", client_parity: "as the raw sum of rarity and boosts (raw-sum parity)" } as Record<string, string>,
  rarity: (measure: string): string => `Shared-attribute rarity is measured as ${measure === "idf" ? "its inverse document frequency" : "a share of the records"}.`,
  caseSet: (version: number, by: string): string => `This case's own choices are version ${version}, set by ${by}.`,
  someone: "someone",
  change: (change: string, size: number): string =>
    change === "add" ? `adds a boost of ${size} before the curve`
    : change === "multiply" ? `multiplies the score by ${size}`
    : change === "floor" ? `at least this strong: ${size}`
    : "no stronger than its stored weight",
  direct: "on direct links",
  sharedValue: "a shared value",
  record: (type: string, property: string, values: string[]): string => `where a ${type} whose ${property} is ${values.join(", ")} evidences it`,
  dataset: (datasets: string[]): string => `where the link is in ${datasets.join(", ")}`,
  overrideTitle: "How strength is worked out in this case",
  switchOff: "Switch off in this case",
  compositionLegend: "How strength is worked out",
  why: "Why, in words",
  save: "Change",
  saved: "This case's influencers are saved.",
  addToCase: "Add an influencer to this case",
  level: "Only an Author of this case can change how strength is worked out in it.",
  needsRight: (right: string): string => `Connection strength needs the right to ${right}, which your account does not hold. Ask an administrator to give it to you.`,
  toGraph: "Open the case's live graph",
  refused: (label: string, reason: string): string => `${label}: ${reason}`,
  errorTitle: "There is a problem",
  whyTooLong: "Why, in words, is at most 500 characters",
  unreadable: "Connection strength could not be read just now. Nothing is shown. Try again in a few minutes.",
  back: "Back to Home",
} as const;

const isTrigger = (t: unknown): boolean =>
  t === null ||
  (isObject(t) && t["kind"] === "record" && isText(t["entity_type"]) && isText(t["property"]) && isList(t["values"]) && t["values"].every(isText)) ||
  (isObject(t) && t["kind"] === "dataset" && isList(t["datasets"]) && t["datasets"].every(isText));

function isInfluencer(i: unknown): i is Fields {
  return (
    isObject(i) &&
    isText(i["id"]) &&
    isText(i["label"]) &&
    optional(i, "trigger", isTrigger, true) &&
    isList(i["link_types"]) &&
    i["link_types"].every(isText) &&
    optional(i, "change", oneOf("add", "multiply", "floor", "exclude")) &&
    optional(i, "size", isNumber) &&
    optional(i, "enabled", (v) => typeof v === "boolean") &&
    optional(i, "note", isText, true)
  );
}

const isActive = (a: unknown): a is Fields =>
  isObject(a) && isInfluencer(a["influencer"]) && oneOf("file", "installation", "case")(a["layer"]) && optional(a, "version", isNumber, true);

const isOverride = (o: unknown): boolean =>
  isObject(o) &&
  optional(o, "added", (l) => isList(l) && l.every(isInfluencer)) &&
  optional(o, "switched_off", (l) => isList(l) && l.every(isText)) &&
  optional(o, "composition", oneOf("standard", "client_parity"), true) &&
  optional(o, "words", isText);

export interface InfluencerView {
  id: string;
  label: string;
  layer: string;
  layerKey: string;
  changes: string;
  how: string;
  when: string;
  note: string | undefined;
}

function triggerWords(t: unknown): string {
  if (!isObject(t)) return STRENGTH_WORDS.direct;
  if (t["kind"] === "dataset") return STRENGTH_WORDS.dataset((t["datasets"] as string[]) ?? []);
  return STRENGTH_WORDS.record(t["entity_type"] as string, String(t["property"]).replace(/_/g, " "), (t["values"] as string[]) ?? []);
}

/** `GET …/strength-influencers`'s `CaseInfluencers`, strictly, as the page draws it; `undefined` when it is not one. */
export function readStrength(body: unknown):
  | { influencers: InfluencerView[]; switchedOff: string[]; said: string[]; canOverride: boolean; override: Fields | null }
  | undefined {
  if (!isObject(body) || !isObject(body["legend"]) || typeof body["can_override"] !== "boolean") return undefined;
  if (!optional(body, "override", isOverride, true)) return undefined;
  const legend = body["legend"];
  if (!isList(legend["influencers"]) || !legend["influencers"].every(isActive) || !isList(legend["direct_link_types"]) || !isText(legend["rarity_note"])) return undefined;
  if (!optional(legend, "switched_off", (l) => isList(l) && l.every(isText)) || !optional(legend, "composition", oneOf("standard", "client_parity"))) return undefined;
  if (!optional(legend, "composition_layer", oneOf("file", "installation", "case")) || !optional(legend, "rarity_measure", oneOf("share", "idf"))) return undefined;
  if (!optional(legend, "case_version", isNumber, true) || !optional(legend, "case_set_by_name", isText, true)) return undefined;
  const influencers = (legend["influencers"] as Fields[]).map((a) => {
    const i = a["influencer"] as Fields;
    return {
      id: i["id"] as string,
      label: i["label"] as string,
      layerKey: a["layer"] as string,
      layer: LAYERS[a["layer"] as string] as string,
      changes: (i["link_types"] as string[]).map((t) => (t === "SHARED_VALUE" ? STRENGTH_WORDS.sharedValue : t)).join(", "),
      how: STRENGTH_WORDS.change(isText(i["change"]) ? i["change"] : "add", isNumber(i["size"]) ? i["size"] : 0),
      when: triggerWords(i["trigger"]),
      note: isText(i["note"]) ? i["note"] : undefined,
    };
  });
  const composition = isText(legend["composition"]) ? legend["composition"] : "standard";
  const from = LAYERS[isText(legend["composition_layer"]) ? legend["composition_layer"] : "file"] as string;
  const said = [
    STRENGTH_WORDS.composition(STRENGTH_WORDS.compositionWords[composition] as string, from === "shipped" ? `what ${SERVICE} ships` : from),
    STRENGTH_WORDS.rarity(isText(legend["rarity_measure"]) ? legend["rarity_measure"] : "share"),
    legend["rarity_note"] as string,
    ...(isNumber(legend["case_version"]) ? [STRENGTH_WORDS.caseSet(legend["case_version"], isText(legend["case_set_by_name"]) ? legend["case_set_by_name"] : STRENGTH_WORDS.someone)] : []),
  ];
  return {
    influencers,
    switchedOff: (legend["switched_off"] as string[] | undefined) ?? [],
    said,
    canOverride: body["can_override"],
    override: isObject(body["override"]) ? body["override"] : null,
  };
}

// ------------------------------------------------------------------------------------------------ the installation set (RM4b1)

export const SET_WORDS = {
  title: "This installation's influencers",
  lede: "A new version changes nothing until a second person who holds the right approves it. Every version is kept.",
  noneApproved: "No version approved yet: the shipped defaults are in force.",
  version: (n: number, status: string): string => `Version ${n}: ${status}.`,
  statuses: { pending: "waiting for a second person", in_force: "in force", approved: "approved, since replaced" } as Record<string, string>,
  sentBack: (by: string, words: string): string => `sent back by ${by}${words ? `: ${words}` : ""}`,
  proposed: (by: string, words: string): string => `Proposed by ${by}${words ? `: ${words}` : ""}.`,
  approvedBy: (by: string): string => `Approved by ${by}.`,
  influencer: (label: string, how: string, types: string): string => `${label}: ${how} on ${types}`,
  defaults: `What ${SERVICE} ships:`,
  you: "you",
  approve: "Approve",
  sendBack: "Send it back",
  why: "Why, in words",
  confirmApprove: (n: number): string => `Approve version ${n} of the installation's influencers?`,
  yesApprove: "Yes, approve it",
  done: {
    approved: "Approved. It is the set in force now.",
    sentBack: "Sent back, with your words. The set in force is unchanged.",
    proposed: "Proposed. It changes nothing until a second person who holds the right approves it.",
  } as Record<string, string>,
  problems: {
    waiting: "A version is already waiting for a second person: decide it first.",
    ownChange: "You proposed this version, so someone else must approve it.",
    notWaiting: "This version is no longer waiting: here is the set now.",
  } as Record<string, string>,
  whyNeeded: "Enter why it is sent back",
  addToSet: "Add an influencer to a new version",
} as const;

export interface VersionView {
  version: number;
  lines: string[];
  waiting: boolean;
  own: boolean;
}

export function influencerLine(i: Fields): string {
  const types = (isList(i["link_types"]) ? (i["link_types"] as string[]) : []).map((t) => (t === "SHARED_VALUE" ? STRENGTH_WORDS.sharedValue : t)).join(", ");
  return SET_WORDS.influencer(i["label"] as string, STRENGTH_WORDS.change(isText(i["change"]) ? i["change"] : "add", isNumber(i["size"]) ? i["size"] : 0), types);
}

/** `GET /v1/strength-influencers`'s `InfluencerSetHistory`, strictly, as its versions and the shipped defaults; `undefined` when not one. */
export function readHistory(body: unknown, me: string | undefined): { versions: VersionView[]; defaults: string; noneApproved: boolean } | undefined {
  if (!isObject(body) || !isList(body["versions"]) || !isList(body["defaults"]) || !body["defaults"].every(isInfluencer)) return undefined;
  const versions: VersionView[] = [];
  const name = (n: unknown, id: unknown): string => (id === me ? SET_WORDS.you : isText(n) ? n : STRENGTH_WORDS.someone);
  for (const v of body["versions"]) {
    if (!isObject(v) || !isNumber(v["version"]) || !isList(v["influencers"]) || !v["influencers"].every(isInfluencer)) return undefined;
    if (!oneOf("pending", "approved", "sent_back")(v["status"]) || !isText(v["proposed_by"]) || !isText(v["proposed_at"])) return undefined;
    const status = v["status"] as string;
    const head =
      status === "sent_back" ? SET_WORDS.sentBack(name(v["decided_by_name"], v["decided_by"]), isText(v["decision_words"]) ? v["decision_words"] : "")
      : status === "pending" ? (SET_WORDS.statuses["pending"] as string)
      : v["in_force"] === true ? (SET_WORDS.statuses["in_force"] as string)
      : (SET_WORDS.statuses["approved"] as string);
    const lines = [
      SET_WORDS.version(v["version"], head),
      SET_WORDS.proposed(name(v["proposed_by_name"], v["proposed_by"]), isText(v["words"]) ? v["words"] : ""),
      ...(status === "approved" && isText(v["decided_by"]) ? [SET_WORDS.approvedBy(name(v["decided_by_name"], v["decided_by"]))] : []),
      ...(v["influencers"] as Fields[]).map(influencerLine),
    ];
    versions.push({ version: v["version"], lines, waiting: status === "pending", own: v["proposed_by"] === me });
  }
  const defaults = `${SET_WORDS.defaults} ${(body["defaults"] as Fields[]).map(influencerLine).join("; ")}.`;
  // Whether one is in force is the version's own field, never a match on words a person wrote (catch-up, 29 November 2026).
  return { versions, defaults, noneApproved: !(body["versions"] as Fields[]).some((v) => v["in_force"] === true) };
}

/** The approved version in force, as the history read sent it: its influencers whole, to be sent back as read (RM4b2). */
export function inForceOf(body: unknown): { influencers: Fields[]; composition: string; rarity: string } {
  const versions = isObject(body) && isList(body["versions"]) ? body["versions"] : [];
  const found = versions.find((v): v is Fields => isObject(v) && v["in_force"] === true);
  return {
    influencers: found && isList(found["influencers"]) ? (found["influencers"] as Fields[]) : [],
    composition: found && isText(found["composition"]) ? found["composition"] : "",
    rarity: found && isText(found["rarity_measure"]) ? found["rarity_measure"] : "",
  };
}

// ------------------------------------------------------------------------------------------------ an influencer written by form (RM4b2)

/** Every blank a closed choice from the ontology, a dataset the reader reads, a number, or a value of the record's property (rule 8). */
export const FORM_WORDS = {
  title: "Add an influencer",
  to: { set: "To a new version of this installation's influencers", case: "To this case's own influencers" } as Record<string, string>,
  label: "Label in the legend",
  labelHint: "Give it a label: the legend shows it.",
  when: "What triggers it",
  whens: [
    { value: "record", label: "A kind of record" },
    { value: "dataset", label: "Dataset it is in" },
    { value: "always", label: "Always: these are direct links" },
  ],
  type: "Kind of record",
  property: "Its property",
  values: "Values that trigger it",
  valuesTyped: "Values that trigger it, one on each line (at most 20)",
  datasets: "Datasets it is in",
  /** R109: the case's own influencer, on a case that reads one dataset. */
  onlyDataset: (name: string): string => `It applies to this case's dataset, ${name}.`,
  linkTypes: "Link types it changes",
  sharedValue: "A pair linked through a shared value",
  how: "How it changes the strength",
  changes: [
    { value: "add", label: "Add a boost before the curve" },
    { value: "multiply", label: "Multiply the score before the curve" },
    { value: "floor", label: "At least this strong" },
    { value: "exclude", label: "No stronger than its stored weight" },
  ],
  size: { add: "The boost (above 0, at most 2)", multiply: "The multiplier (from 0.1 to 5)", floor: "The least strength (above 0, at most 1)" } as Record<string, string>,
  newVersion: "The new version",
  newCase: "This case's own influencers, once it is added",
  adding: (label: string, types: string): string => `${label}: the one you are adding, on ${types}`,
  composition: "How strength is worked out",
  rarity: "How shared-attribute rarity is measured",
  rarities: [
    { value: "", label: "As the installation chooses" },
    { value: "share", label: "A share of the records" },
    { value: "idf", label: "Its inverse document frequency" },
  ],
  words: "Why, in words, for the approver",
  next: "Next",
  add: "Add this influencer",
  back: "Back to connection strength",
  errors: {
    label: "Give it a label: the legend shows it.",
    labelLong: "The label is at most 80 characters",
    when: "Choose what triggers it",
    type: "Choose a kind of record",
    property: "Choose its property",
    values: "Choose at least one value that triggers it.",
    valuesMany: "At most 20 values trigger one influencer",
    valuesTwice: "Each value is named once",
    datasets: "Choose the dataset whose links it changes.",
    datasetsMany: "At most 20 datasets trigger one influencer",
    types: "Choose at least one link type it changes.",
    typesMany: "At most 30 link types for one influencer",
    change: "Choose how it changes the strength",
    shared: "A pair linked through a shared value takes an added boost, triggered by a dataset or always.",
    sizeNumber: "Enter the size as a number",
    size: {
      add: "A boost before the curve is above 0 and at most 2",
      multiply: "A multiplier is from 0.1 to 5",
      floor: "At least this strong is a strength above 0 and at most 1",
    } as Record<string, string>,
    wordsLong: "Why, in words, is at most 500 characters",
  },
} as const;

export interface OntologyChoices {
  types: { name: string; properties: { name: string; values: string[] | null }[] }[];
  links: { name: string; label: string }[];
}

/** `GET /v1/ontology`'s schema, strictly, as the form's closed choices; `undefined` when it is not one. */
export function readOntology(body: unknown): OntologyChoices | undefined {
  if (!isObject(body) || !isList(body["entity_types"]) || !isList(body["edge_types"])) return undefined;
  const types: OntologyChoices["types"] = [];
  for (const t of body["entity_types"]) {
    if (!isObject(t) || !isText(t["name"]) || !optional(t, "properties", isList)) return undefined;
    const properties: OntologyChoices["types"][number]["properties"] = [];
    for (const p of (t["properties"] as unknown[] | undefined) ?? []) {
      if (!isObject(p) || !isText(p["name"]) || !optional(p, "values", (l) => isList(l) && l.every(isText), true)) return undefined;
      properties.push({ name: p["name"], values: isList(p["values"]) && p["values"].length > 0 ? (p["values"] as string[]) : null });
    }
    types.push({ name: t["name"], properties });
  }
  const links: OntologyChoices["links"] = [];
  for (const e of body["edge_types"]) {
    if (!isObject(e) || !isText(e["name"]) || !optional(e, "label", isText, true) || !optional(e, "system", (v) => typeof v === "boolean")) return undefined;
    if (e["system"] === true) continue;
    links.push({ name: e["name"], label: isText(e["label"]) ? e["label"] : e["name"] });
  }
  return { types, links };
}

/** The datasets the reader's own cases read (`GET /v1/investigations`), each once, by id and name; `undefined` when it is not a listing. */
export function readDatasets(body: unknown): { id: string; name: string }[] | undefined {
  if (!isList(body)) return undefined;
  const seen = new Map<string, string>();
  for (const c of body) {
    if (!isObject(c) || !optional(c, "dataset_ids", (l) => isList(l) && l.every(isText)) || !optional(c, "datasets", (l) => isList(l) && l.every(isText))) return undefined;
    const names = (c["datasets"] as string[] | undefined) ?? [];
    ((c["dataset_ids"] as string[] | undefined) ?? []).forEach((id, n) => {
      if (!seen.has(id)) seen.set(id, names[n] ?? id);
    });
  }
  return [...seen].map(([id, name]) => ({ id, name }));
}

/** An influencer's id from its label, as React makes it (`StrengthPanel.tsx`'s `slug`), made distinct from those it joins. */
export function idFor(label: string, taken: readonly string[]): string {
  const stem = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "influencer";
  let id = stem;
  for (let n = 2; taken.includes(id); n += 1) id = [stem, String(n)].join("-");
  return id;
}
