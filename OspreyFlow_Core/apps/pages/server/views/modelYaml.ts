/**
 * A version of a dataset's domain model as YAML, for the Model step's Show YAML (batch 1, slice 6; the design of 16 November, S9;
 * gaps row 12). Pure: the version the page already read, in; the text, out. Read-only: nothing parses it back.
 *
 * Every string the model holds is written as a JSON string, which YAML reads as a double-quoted scalar, so a name cannot break out of
 * its quotes into a key of its own. A word from a closed list (a kind, a class, a matching mode, a value type, a state) is written
 * bare only when it is plain lower-case letters and underscores; anything else is quoted too. A field with nothing in it (null, an
 * empty list, false) is left out of an extension, as the store's own defaults.
 */
import type { Extension, ModelVersion } from "./modelWords.js";

const quoted = (value: string): string => JSON.stringify(value);
const word = (value: string): string => (/^[a-z_]+$/.test(value) ? value : quoted(value));

function extensionLines(e: Extension): string[] {
  const raw = e as unknown as Record<string, unknown>;
  const lines = [`  - name: ${quoted(e.name)}`, `    kind: ${word(e.kind)}`];
  const add = (key: string, text: string): void => void lines.push(`    ${key}: ${text}`);
  if (typeof raw["on_type"] === "string") add("on_type", quoted(raw["on_type"]));
  if (typeof raw["added_in"] === "number") add("added_in", String(raw["added_in"]));
  if (typeof raw["retired_in"] === "number") add("retired_in", String(raw["retired_in"]));
  if (typeof raw["pole_class"] === "string") add("pole_class", word(raw["pole_class"]));
  const identifiers = Array.isArray(raw["identifiers"]) ? (raw["identifiers"] as unknown[]).filter((i): i is string => typeof i === "string") : [];
  if (identifiers.length > 0) add("identifiers", `[${identifiers.map(quoted).join(", ")}]`);
  const matching = raw["matching"] as { match_on?: unknown; on_match?: unknown } | null | undefined;
  if (matching && typeof matching.match_on === "string") {
    add("matching", `{ match_on: ${quoted(matching.match_on)}, on_match: ${word(typeof matching.on_match === "string" ? matching.on_match : "reference")} }`);
  }
  if (typeof raw["value_type"] === "string") add("value_type", word(raw["value_type"]));
  if (raw["indexed"] === true) add("indexed", "true");
  if (typeof raw["from_type"] === "string") add("from_type", quoted(raw["from_type"]));
  if (typeof raw["to_type"] === "string") add("to_type", quoted(raw["to_type"]));
  return lines;
}

export function modelYaml(version: ModelVersion): string {
  const packs = Object.entries(version.packs);
  return [
    `version: ${version.version}`,
    `state: ${word(version.state)}`,
    ...(packs.length === 0 ? ["packs: {}"] : ["packs:", ...packs.map(([name, pinned]) => `  ${word(name)}: ${pinned}`)]),
    ...(version.extensions.length === 0 ? ["extensions: []"] : ["extensions:", ...version.extensions.flatMap(extensionLines)]),
    version.reference_lists.length === 0 ? "reference_lists: []" : `reference_lists: [${version.reference_lists.map(quoted).join(", ")}]`,
  ].join("\n");
}
