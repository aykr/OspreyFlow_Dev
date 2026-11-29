/**
 * The words of the connection strength page and its strict reader (slice RM4a; ADR-139 decisions 1, 3 and 7 and Amendment 2; FUNCTIONS
 * row `connection-strength`; scenario CN). React's words (`apps/workspace/src/strength/StrengthPanel.tsx`): each influencer by its label,
 * its layer ("shipped", "this installation", "this case"), the link types it changes by their names, the change and its size in words,
 * and its trigger; "Switched off in this case"; "How strength is worked out in this case"; "As the installation chooses"; "This case's
 * influencers are saved." No id is drawn as text: an influencer's id is in its checkbox's value alone. Plain words, British English.
 */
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
  lede: "How strong each link is drawn, and what changes it: the influencers in force in this case, from what OspreyFlow ships, this installation's set and this case's own.",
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
  level: "Only an Author of this case can change how strength is worked out in it.",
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
    STRENGTH_WORDS.composition(STRENGTH_WORDS.compositionWords[composition] as string, from === "shipped" ? "what OspreyFlow ships" : from),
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
