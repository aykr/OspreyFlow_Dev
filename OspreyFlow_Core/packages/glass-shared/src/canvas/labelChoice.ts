// Which property names a node of each type on screen (ADR-076), the plain half: the choice's form as it is kept, read back, applied to a
// node, and which of a type's properties may be chosen. Moved here from the workspace's `canvas/labelChoices.ts` (slice GG2h2; I11: one
// function for both trees), so the React canvas and the GOV.UK live graph page name a node by one rule. **The browser's own store stays in
// each tree** (the owner's slice-E answer 4 of 22 November 2026: the file holding the browser's choice stays, its plain function moves):
// this module never touches `localStorage`, and goes into the browser bundle as plain code.
import type { EntityTypeDef, Node } from "../../../schemas/generated";
import { asLabelText } from "./defaultLabel";

/** The key both trees keep the choice under, so a reader's choice carries between them where they share an origin. */
export const LABEL_CHOICES_KEY = "ospreyflow.node-labels";

/** Entity type name to the name of the property chosen for it. A type with no entry has no choice. */
export type LabelChoices = Readonly<Record<string, string>>;

/** The choices as kept (JSON text, or nothing): an object of non-empty strings; anything else reads as no choice at all. */
export function parseLabelChoices(raw: string | null): LabelChoices {
  if (raw === null) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    const entries = Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== "");
    return Object.fromEntries(entries);
  } catch {
    return {};
  }
}

/** `choices` with `entityType` named by `property`, or, with `null`, gone back to the default. */
export function withLabelChoice(choices: LabelChoices, entityType: string, property: string | null): LabelChoices {
  const next: Record<string, string> = { ...choices };
  if (property === null) delete next[entityType];
  else next[entityType] = property;
  return next;
}

/** The label chosen for this node's type, or `null` when none was chosen or this node has no value for the chosen property (so a node
 * is never left without a name). */
export function chosenLabelFrom(choices: LabelChoices, node: Pick<Node, "type" | "properties">): string | null {
  const property = choices[node.type];
  if (property === undefined) return null;
  return asLabelText((node.properties as Record<string, unknown> | undefined)?.[property]);
}

/** The properties a reader can choose from for a type: its identifiers, then its other properties, each once. A sensitive property is
 * never offered (a label is drawn on the canvas for anyone looking over a shoulder), nor a list. */
export function labelPropertiesFor(type: Pick<EntityTypeDef, "identifiers" | "properties">): string[] {
  const offered = (property: { sensitivity?: string | null; type: string } | undefined): boolean =>
    property === undefined || (property.sensitivity !== "high" && property.type !== "string[]");
  const declared = new Map((type.properties ?? []).map((p) => [p.name, p]));
  const names: string[] = [];
  for (const name of [...(type.identifiers ?? []), ...declared.keys()]) {
    if (!names.includes(name) && offered(declared.get(name))) names.push(name);
  }
  return names;
}
