/**
 * Adding a type to the draft of a dataset's domain model (batch 1, slice 1; the design of 16 November, S9 and S11; gaps rows 8 and 9;
 * the owner's rulings R8 and R9 of 1 December 2026). Pure: the fields a person sent and the draft as the Conduit has it, in; the
 * extension to add, or what is wrong with each field, out. Nothing here is a call.
 *
 * An entity type's record is its name, its class (one of the five the ontology has), its identifiers and its rule for when two
 * records are the same (`schemas.dataset_model.ModelExtension`). The page refuses, at the field, what it can tell is wrong without
 * asking: a missing name or class, a name already in the draft, a matching field that is not one of the type's identifiers (the
 * store's own rule, `target_models._refuse_a_rule_a_reference_cannot_use`, which a brand-new type can only meet by an identifier).
 * Everything else is the Conduit's to refuse, in its words.
 */
import type { Extension, ModelVersion } from "./modelWords.js";

export const POLE_CLASSES = [
  { value: "person", text: "Person" },
  { value: "object", text: "Object" },
  { value: "location", text: "Location" },
  { value: "event", text: "Event" },
  { value: "organisation", text: "Organisation" },
] as const;

/** A type's name: a letter, then letters and digits (the shape every type in the ontology has; a store type name has no space). */
const TYPE_NAME = /^[A-Za-z][A-Za-z0-9]*$/;
const MAX_NAME = 80;

export const TYPE_WORDS = {
  entityHeading: "Add an entity type",
  entityIntro: "An entity type is a kind of thing the data holds, such as a vehicle or a prison. It is added to the draft; nothing that runs changes until the draft is made live.",
  name: "Name of the entity type",
  nameHint: "Letters and numbers only, starting with a letter. For example, Vehicle.",
  klass: "Class",
  klassHint: "Which kind of thing it is. This decides how it is shown.",
  identifiers: "Identifiers (optional)",
  identifiersHint: "The fields that identify one record, separated by commas. For example, registration, vin.",
  matchOn: "Find a record already held by (optional)",
  matchOnHint: "One of the identifiers. Leave it empty to make a new record for every row.",
  onMatch: "When a record is found",
  onMatchItems: [
    { value: "reference", text: "Use the record already held" },
    { value: "create", text: "Make a new record each time" },
  ],
  add: "Add the entity type",
  added: (name: string, version: number) => `${name} is added to the draft, version ${version}. Nothing that runs changes until the draft is made live.`,
  noName: "Enter the name of the entity type",
  badName: "The name must start with a letter and hold only letters and numbers, for example Vehicle",
  longName: `The name must be ${MAX_NAME} characters or fewer`,
  noClass: "Choose the class of the entity type",
  already: (name: string) => `${name} is already in the draft: choose another name`,
  unfindable: (identifiers: string[]) =>
    identifiers.length === 0
      ? "A record can only be found by one of its identifiers: give the type an identifier, or leave this empty"
      : `A record can only be found by one of its identifiers: name one of ${identifiers.join(", ")}, or leave this empty`,
} as const;

export const ENTITY_FIELDS = ["type_name", "pole_class", "identifiers", "match_on", "on_match"] as const;
export const LINK_FIELDS = ["link_name", "from_type", "to_type"] as const;

export const LINK_WORDS = {
  heading: "Add a link type",
  intro: "A link type is a kind of connection between two entity types, such as a vehicle registered to a person. It is added to the draft; nothing that runs changes until the draft is made live.",
  name: "Name of the link type",
  nameHint: "For example, Registered to. It is kept in capitals, joined by underscores: REGISTERED_TO.",
  from: "It goes from",
  to: "It goes to",
  add: "Add the link type",
  added: (key: string, from: string, to: string, version: number) =>
    `${key}, from ${from} to ${to}, is added to the draft, version ${version}. Nothing that runs changes until the draft is made live.`,
  noName: "Enter the name of the link type",
  badName: "The name must start with a letter, for example Registered to",
  noFrom: "Choose the entity type the link goes from",
  noTo: "Choose the entity type the link goes to",
  endsUnread: "The domain model's entity types could not be read just now, so only the draft's own are offered. Try again in a few minutes.",
} as const;

/** A link type's name as the store keeps a link (`REGISTERED_TO`): capitals, words joined by underscores. */
export function linkKey(name: string): string {
  return name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/** The link fields as sent, trimmed. */
export function typedLink(fields: Record<string, string>): Record<string, string> {
  return Object.fromEntries(LINK_FIELDS.map((f) => [f, (fields[f] ?? "").trim()]));
}

/** The entity types a link may go from and to: the deployment's and the draft's own in force, once each, in name order. */
export function linkEnds(deployment: readonly string[], draft: ModelVersion | null): string[] {
  const own = (draft?.extensions ?? []).filter((e) => e.kind === "entity_type" && (e.retired_in ?? null) === null).map((e) => e.name);
  return [...new Set([...deployment, ...own])].sort((a, b) => a.localeCompare(b));
}

/** The link type the person asked for, with its ends, added in the draft's own version; or each field's problem. */
export function linkExtension(typed: Record<string, string>, draft: ModelVersion): { extension: Extension } | { errors: FieldError[] } {
  const errors: FieldError[] = [];
  const name = typed["link_name"] ?? "";
  const key = linkKey(name);
  if (name === "") errors.push({ field: "link_name", text: LINK_WORDS.noName });
  else if (!/^[A-Z][A-Z0-9_]*$/.test(key) || key.length > MAX_NAME) errors.push({ field: "link_name", text: LINK_WORDS.badName });
  else if (draft.extensions.some((e) => e.name === key)) errors.push({ field: "link_name", text: TYPE_WORDS.already(key) });
  const from = typed["from_type"] ?? "";
  const to = typed["to_type"] ?? "";
  if (from === "") errors.push({ field: "from_type", text: LINK_WORDS.noFrom });
  if (to === "") errors.push({ field: "to_type", text: LINK_WORDS.noTo });
  if (errors.length > 0) return { errors };
  return {
    extension: {
      name: key,
      kind: "link_type",
      on_type: null,
      added_in: draft.version,
      retired_in: null,
      pole_class: null,
      identifiers: [],
      matching: null,
      value_type: null,
      indexed: false,
      from_type: from,
      to_type: to,
    } as Extension,
  };
}

export interface FieldError {
  field: string;
  text: string;
}

/** The form as drawn: what was typed (empty for a fresh form) and each field's own message. */
export interface TypeFormView {
  typed: Record<string, string>;
  errors: Record<string, string>;
  errorList: { text: string; href: string }[];
}

export const emptyTypeForm = (): TypeFormView => ({ typed: { on_match: "reference" }, errors: {}, errorList: [] });

export function typeFormView(typed: Record<string, string>, errors: FieldError[]): TypeFormView {
  return {
    typed,
    errors: Object.fromEntries(errors.map((e) => [e.field, e.text])),
    errorList: errors.map((e) => ({ text: e.text, href: `#${e.field}` })),
  };
}

/** The entity type fields as sent, trimmed, so a form drawn again holds what the person typed. */
export function typedEntity(fields: Record<string, string>): Record<string, string> {
  return Object.fromEntries(ENTITY_FIELDS.map((f) => [f, (fields[f] ?? "").trim()]));
}

const listOf = (text: string): string[] => [...new Set(text.split(",").map((s) => s.trim()).filter((s) => s !== ""))];

/** The extension the person asked for, added in the draft's own version; or each field's problem. */
export function entityExtension(typed: Record<string, string>, draft: ModelVersion): { extension: Extension } | { errors: FieldError[] } {
  const errors: FieldError[] = [];
  const name = typed["type_name"] ?? "";
  if (name === "") errors.push({ field: "type_name", text: TYPE_WORDS.noName });
  else if (name.length > MAX_NAME) errors.push({ field: "type_name", text: TYPE_WORDS.longName });
  else if (!TYPE_NAME.test(name)) errors.push({ field: "type_name", text: TYPE_WORDS.badName });
  else if (draft.extensions.some((e) => e.name === name)) errors.push({ field: "type_name", text: TYPE_WORDS.already(name) });
  const klass = typed["pole_class"] ?? "";
  if (!POLE_CLASSES.some((c) => c.value === klass)) errors.push({ field: "pole_class", text: TYPE_WORDS.noClass });
  const identifiers = listOf(typed["identifiers"] ?? "");
  const matchOn = typed["match_on"] ?? "";
  if (matchOn !== "" && !identifiers.includes(matchOn)) errors.push({ field: "match_on", text: TYPE_WORDS.unfindable(identifiers) });
  if (errors.length > 0) return { errors };
  const onMatch = typed["on_match"] === "create" ? "create" : "reference";
  return {
    extension: {
      name,
      kind: "entity_type",
      on_type: null,
      added_in: draft.version,
      retired_in: null,
      pole_class: klass,
      identifiers,
      matching: matchOn === "" ? null : { match_on: matchOn, on_match: onMatch },
      value_type: null,
      indexed: false,
    } as Extension,
  };
}
