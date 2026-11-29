// What a node is called when nothing was chosen (ADR-076), moved here from the workspace's `canvas/labelChoices.ts` (slice GG2d, the
// owner's slice-E answer 1 of 22 November 2026: "the other plain files move when a slice needs them") so the workspace's Matrix and the
// saved view page's name a node by one rule. A plain function with no storage: the browser's own label choice (kept in
// `localStorage`) stays in the workspace's `labelChoices.ts`, which re-exports this.
import type { Node } from "../../../schemas/generated";
import { TYPOLOGY_LABELS } from "../alerts/names";

/** A property's value as a label: text that is not empty, or a number or flag written out; `null` for anything else. */
export function asLabelText(value: unknown): string | null {
  if (typeof value === "string") return value === "" ? null : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return null;
}

/** The identifiers a thing with no name is known by — a handset's IMEI, an account's number — tried
 * in this order before its id (a Device once read "01M4GBQ6YROZ…" in Verify's preview). */
export const IDENTIFYING = ["account_number", "imei", "imsi", "e164", "email", "handle", "org_ref", "registration"];

/** What a node is called by its own properties, or `null` when it has no name, title, value or identifier: a person by family name
 * and given names; a thing with a name or a title by it; else by its normalised value; else by an identifier. A rule's alert by
 * what its rule found. */
export function namedLabel(node: Node): string | null {
  const properties = (node.properties ?? {}) as Record<string, unknown>;
  // A rule's alert (ADR-109) has no name of its own: it is called by what its rule found.
  if (node.type === "Alert") {
    const typology = asLabelText(properties["typology"]);
    return typology !== null && TYPOLOGY_LABELS[typology] ? `${TYPOLOGY_LABELS[typology]} alert` : "Alert";
  }
  const family = asLabelText(properties["family_name"]);
  if (family !== null) {
    const given = asLabelText(properties["given_names"]);
    return given !== null ? `${family}, ${given}` : family;
  }
  return (
    asLabelText(properties["name"]) ??
    asLabelText(properties["title"]) ??
    asLabelText(properties["value_normalised"]) ??
    IDENTIFYING.map((key) => asLabelText(properties[key])).find((v) => v !== null) ??
    null
  );
}

/** What a node is called when nothing was chosen: its `namedLabel`, and only failing that by its id (the workspace's rule; a page of
 * the page service never shows an id, and says the type instead). */
export function defaultLabel(node: Node): string {
  return namedLabel(node) ?? node.id;
}
