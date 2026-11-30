// The live graph's *Labels* and value icons (slice GG2h2; `spec/02_GLASS_FRONTEND.md` §3.1b; ADR-076 and ADR-128 decision 4; scenario
// GW99 to GW108), with no DOM in it: the page module draws what these give, and the pages' Vitest suite runs them as they are
// (`test/govuk/live-labels.test.ts`).
//
// **Kept in this browser only.** The choice is a way of looking: it is kept under the workspace's own key and form
// (`LABEL_CHOICES_KEY`, the shared package's), never sent to the server and not part of the case. Where the browser refuses its storage
// (a private window, site data blocked), the choice lasts for this page only, and nothing fails.
//
// The pickers are for **the types now on this reader's canvas**, the stream's projection for them (rule 3), never every type the
// ontology names: a type only hidden material holds is never listed. The ontology (`GET /v1/ontology`, read as the person through the page
// service) gives each type's properties, their sensitivity and its `icon_by_value`; it is never asked for a type's items.
import { LABEL_CHOICES_KEY, describeIconForValue, describeValueIcon, labelPropertiesFor, parseLabelChoices, valueIconFor, withLabelChoice } from "@ospreyflow/glass-shared";
import type { IconByValueRule, LabelChoices } from "@ospreyflow/glass-shared";

/** The reader's own icon choices' key (the workspace's `canvas/iconChoices.ts`, ADR-079; GG2h1 gives the page its *Icons* menu). */
export const ICON_CHOICES_KEY = "ospreyflow.node-icons";

/** The words the module writes; the panel's heading, its sentence and its buttons are the server's (`views/liveGraphWords.ts`). */
export const LABEL_WORDS = {
  nameBy: (type: string): string => `Name each ${type} by`,
  default: "Default",
  noTypes: "There is nothing on the graph to name yet.",
} as const;

/** A property's name in words: `family_name` is "family name". */
export const propertyWords = (name: string): string => name.replaceAll("_", " ");

/** The parts of an ontology entity type these read. */
export interface EntityTypeLike {
  name: string;
  identifiers?: string[];
  properties?: { name: string; type: string; sensitivity?: string | null }[];
  icon_by_value?: IconByValueRule | null;
}

/** The browser storage these use: `localStorage`, or nothing where the page has none. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LabelStore {
  choices(): LabelChoices;
  set(entityType: string, property: string | null): void;
}

/** The choice, read from the browser's storage once and written back on each change; with storage refused, it lasts for this page only. */
export function labelStore(storage: () => StorageLike | undefined): LabelStore {
  let held: LabelChoices | null = null;
  const load = (): LabelChoices => {
    if (held === null) {
      try {
        held = parseLabelChoices(storage()?.getItem(LABEL_CHOICES_KEY) ?? null);
      } catch {
        held = {};
      }
    }
    return held;
  };
  return {
    choices: load,
    set(entityType, property) {
      held = withLabelChoice(load(), entityType, property);
      try {
        storage()?.setItem(LABEL_CHOICES_KEY, JSON.stringify(held));
      } catch {
        // Kept in memory for this page, which is the honest fallback.
      }
    },
  };
}

/** The types the reader's own icon choice covers (a drawing, none, or a picture: any entry takes over from a value icon). */
export function ownIconTypes(storage: () => StorageLike | undefined): Set<string> {
  try {
    const raw = storage()?.getItem(ICON_CHOICES_KEY) ?? null;
    const value: unknown = raw === null ? null : JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return new Set();
    return new Set(Object.entries(value).filter(([, entry]) => typeof entry === "object" && entry !== null && "kind" in entry).map(([type]) => type));
  } catch {
    return new Set();
  }
}

export interface Picker {
  type: string;
  /** *Default* first (value ""), then each property the type offers, by its words. */
  options: { value: string; label: string }[];
  chosen: string;
}

/** One picker for each type on the canvas, in the order of their names; a type the ontology does not describe offers *Default* alone. */
export function pickersOf(typesOnCanvas: Iterable<string>, ontology: readonly EntityTypeLike[], choices: LabelChoices): Picker[] {
  const byName = new Map(ontology.map((t) => [t.name, t]));
  return [...new Set(typesOnCanvas)]
    .sort((a, b) => a.localeCompare(b, "en-GB"))
    .map((type) => {
      const def = byName.get(type);
      const offered = def ? labelPropertiesFor({ identifiers: def.identifiers ?? [], properties: (def.properties ?? []) as never }) : [];
      const chosen = choices[type];
      return {
        type,
        options: [{ value: "", label: LABEL_WORDS.default }, ...offered.map((name) => ({ value: name, label: propertyWords(name) }))],
        chosen: chosen !== undefined && offered.includes(chosen) ? chosen : "",
      };
    });
}

export interface ItemLike {
  type: string;
  properties?: Record<string, unknown>;
}

/** The value icon an item is shown with, or `null`: none mapped, or the reader's own icon for the type comes first. */
export function valueIconShown(item: ItemLike, ontology: readonly EntityTypeLike[], own: ReadonlySet<string>): { glyph: string; value: string; property: string } | null {
  if (own.has(item.type)) return null;
  const rule = ontology.find((t) => t.name === item.type)?.icon_by_value ?? null;
  const given = valueIconFor(rule, item.properties);
  return given === null || rule === null ? null : { ...given, property: rule.property };
}

/** What the live region adds of a focused item's icon: "Flag (status late)"; nothing when it has none. */
export function iconSaid(item: ItemLike, ontology: readonly EntityTypeLike[], own: ReadonlySet<string>): string | null {
  const shown = valueIconShown(item, ontology, own);
  return shown === null ? null : describeIconForValue(shown.property, shown);
}

/** The legend's value-icon lines: one for each value shown on the canvas now, by type then value, each saying its icon and what it means. */
export function legendIconsOf(items: Iterable<ItemLike>, ontology: readonly EntityTypeLike[], own: ReadonlySet<string>): { glyph: string; says: string }[] {
  const lines = new Map<string, { glyph: string; says: string }>();
  for (const item of items) {
    const shown = valueIconShown(item, ontology, own);
    if (shown === null) continue;
    const key = `${item.type}\u0000${shown.value}`;
    if (!lines.has(key)) lines.set(key, { glyph: shown.glyph, says: describeValueIcon(item.type, shown.property, shown.value, shown.glyph) });
  }
  return [...lines.entries()].sort(([a], [b]) => a.localeCompare(b, "en-GB")).map(([, line]) => line);
}

/** The ontology's entity types from `GET /v1/ontology`'s answer; `[]` for anything else. */
export function entityTypesOf(body: unknown): EntityTypeLike[] {
  const types = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["entity_types"] : undefined;
  if (!Array.isArray(types)) return [];
  return types.filter((t): t is EntityTypeLike => typeof t === "object" && t !== null && typeof (t as Record<string, unknown>)["name"] === "string");
}
