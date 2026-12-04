/**
 * Admin › Datasets, its words and strict readers (slice AD3h; ADR-136 decision 2; ADR-145 decision 8 and Amendment 4 decision 6;
 * scenario DS): every dataset as a table, and each dataset's own page with its egress and its promotion policy. The words are the React
 * Datasets screen's (`apps/workspace/src/admin/sections/Datasets.tsx`) where it has them. A dataset and an Author are said by their
 * names, never their ids (rule 7): an id travels in an address or a hidden field only.
 *
 * Another unit's dataset (SE4c; the owner's answer A-O-A4 (a) of 28 November 2026): the list is every dataset of the deployment, and
 * every route on one dataset answers another unit's exactly as it answers no dataset. The page draws that refusal in words, from the
 * name and unit the list already gave: it tells nothing the list did not.
 */
import { TEAM_WORDS } from "@ospreyflow/glass-shared";

export type Egress ="none" | "contracted" | "any";
export type Policy = "author_promotes" | "second_person_reviews";
export type Kind = "source" | "composite" | "drawn";

export const EGRESS: readonly { value: Egress; label: string }[] = [
  { value: "none", label: "none — never sent to a hosted engine" },
  { value: "contracted", label: "contracted — only to a provider under a privacy contract" },
  { value: "any", label: "any — to any enabled provider" },
];

export const POLICY: readonly { value: Policy; label: string }[] = [
  { value: "author_promotes", label: "Author promotes" },
  { value: "second_person_reviews", label: "Second person reviews" },
];

const KIND: Record<Kind, string> = { source: "Source", composite: "Composite", drawn: "Drawn" };

export const ADMIN_DATASETS_WORDS = {
  title: "Admin: Datasets",
  datasetTitle: (name: string): string => `Admin: ${name}`,
  intro:
    "Where each dataset's material may go when a model is asked. none: never to a hosted engine. contracted: only to a provider marked as under a privacy contract. any: to any enabled provider. Every dataset is none until you change it. Its handling code must still be one the deployment sends, and each change is recorded in the audit log.",
  caption: "Datasets",
  columns: ["Dataset", "Kind", "Unit", "Highest marking it may hold", "Egress", "Promotion of drawn items"],
  deploymentHighest: "The deployment's highest",
  compositePolicy: "Each member's own",
  noDatasets: "There is no dataset yet.",
  kind: (kind: Kind): string => KIND[kind],
  facts: (kind: string, unit: string, marking: string): string => `${kind}, held by ${unit}. Highest marking it may hold: ${marking}.`,
  // Egress
  egress: "Egress",
  egressLegend: (name: string): string => `Egress for ${name}`,
  saveEgress: "Save egress",
  egressSaved: (name: string, egress: string): string => `${name}: egress is now ${egress}.`,
  egressMissing: "Choose where its material may go",
  // Promotion of drawn items
  policy: "Promotion of drawn items",
  policySays:
    "How an analyst's drawn item becomes part of this dataset. Author promotes: the analyst's own promotion is enough. Second person reviews: one of the dataset's Authors who holds Review promotions approves it first, never the analyst who drew it.",
  policyLegend: (name: string): string => `Promotion policy for ${name}`,
  savePolicy: "Save promotion policy",
  policySaved: (name: string, label: string): string => `${name}: ${label}.`,
  policyMissing: "Choose how a drawn item is promoted",
  composite: "A composite holds none of its members' data, so nothing is promoted into it: each member has its own promotion policy.",
  noApprover: "No one can approve a promotion: none of its Authors holds Review promotions.",
  approvers: (names: string[]): string => `Can approve: ${names.join(", ")}.`,
  noName: "an account without a name",
  fewer: (name: string): string => `Fewer than two people can approve a promotion into ${name}: one absence stops every promotion.`,
  authorsUnread: "Its Authors could not be read just now, so who can approve a promotion is not shown. Try again in a few minutes.",
  // Who answers for it, and *Change owner…* (slice AD3i): React's words.
  authors: "Authors",
  authorsSays: TEAM_WORDS.authors,
  authorsList: (name: string): string => `Authors of ${name}`,
  canApprove: " · can approve promotions",
  team: (team: string): string => `Team: ${team}.`,
  notLive: "Not live yet: who answers for it is asked at its first Make live.",
  changeOwner: (name: string): string => `Change owner of ${name}`,
  ownersTitle: (name: string): string => `Admin: Change owner of ${name}`,
  ownersLegend: (name: string): string => `Who answers for ${name}?`,
  ownersLabel: (name: string): string => `New owners of ${name}: people's account ids, separated by commas`,
  ownersNote:
    "People only for now: teams arrive with teams themselves. A service account cannot answer for a dataset, and Admin › System says whether people, teams or both may. The change is recorded in the audit log.",
  saveOwners: "Save owners",
  cancel: "Cancel",
  ownersSaved: (name: string, owners: string[]): string => `${name}'s Authors are now ${owners.join(", ")}.`,
  ownersMissing: "Enter at least one account id",
  // The linked cases, a removed case's layer run dry, and its delete (slice AD3j): React's words.
  cases: "Linked cases",
  casesSays:
    "Every case reading this dataset, with its own layer as counts. You see the counts of cases you are not a member of, and never what their layers hold.",
  casesCaption: (name: string): string => `Cases linked to ${name}`,
  casesColumns: ["Case", "State", "Items", "Links", "Size", "Actions"],
  noCases: "No case reads this dataset.",
  open: "Open",
  removed: "Removed",
  homeCase: "Home case",
  through: (composite: string): string => `Through ${composite}`,
  mergeDry: (name: string): string => `Merge ${name} into the dataset (dry run)`,
  deleteDry: (name: string): string => `Delete ${name}'s layer (dry run)`,
  readThrough: (composite: string): string => `Read through ${composite}: deleted there, never merged`,
  compositeCase: "A composite case's layer cannot be merged: delete it, or leave it",
  // React says "A dry run writes nothing": true of data, but the route writes one audit entry, so these words say what is true.
  dryNote:
    "A dry run changes nothing in the dataset or the case. Pictures added before this deployment began recording sizes are not counted in a layer's size, and you see the counts only of what you may read yourself.",
  dryTitle: (action: "merge" | "delete", name: string): string => (action === "merge" ? `Admin: Merge ${name} into the dataset (dry run)` : `Admin: Delete ${name}'s layer (dry run)`),
  deleteNow: (name: string): string => `Delete ${name}'s layer now`,
  cannotUndo: "It cannot be undone.",
  deleted: (name: string, words: string): string => `${name}: ${words}`,
  casesUnread: "The cases that read this dataset could not be read just now. Try again in a few minutes.",
  backToDataset: (name: string): string => `Back to ${name}`,
  // Refusals and failures
  otherUnit: (name: string, unit: string): string =>
    `${name} is not one you can open here: only an administrator of ${unit}, the unit that holds it, may read its Authors or change its egress or promotion policy.`,
  nothingChanged: "Nothing was changed.",
  backToDatasets: "Back to Datasets",
  errorTitle: "There is a problem",
  unreadable: "The datasets could not be read just now. Try again in a few minutes.",
  notDone: "That could not be done just now. Nothing was changed. Try again in a few minutes.",
} as const;

export interface AdminDataset {
  id: string;
  name: string;
  unit: string;
  egress: Egress;
  marking: string | null;
  kind: Kind;
  policy: Policy;
}

const isString = (v: unknown): v is string => typeof v === "string";
const one = <T extends string>(v: unknown, of: readonly T[]): v is T => typeof v === "string" && (of as readonly string[]).includes(v);

/** One `AdminDataset`, strictly: a field missing or of another kind, and the row is unreadable (`undefined`). */
export function datasetOf(raw: unknown): AdminDataset | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const marking = r["highest_marking"] ?? null;
  const kind = r["kind"] ?? "source";
  const policy = r["promotion_policy"] ?? "author_promotes";
  if (!isString(r["id"]) || !isString(r["name"]) || !isString(r["owning_unit"])) return undefined;
  if (!one(r["egress"], ["none", "contracted", "any"] as const) || !one(kind, ["source", "composite", "drawn"] as const)) return undefined;
  if (!one(policy, ["author_promotes", "second_person_reviews"] as const) || (marking !== null && !isString(marking))) return undefined;
  return { id: r["id"], name: r["name"], unit: r["owning_unit"], egress: r["egress"], marking, kind, policy };
}

/** `list[AdminDataset]`, whole or not at all: one unreadable row and the list is unreadable (rule 2: never a partial list). */
export function datasetsOf(raw: unknown): AdminDataset[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const rows = raw.map(datasetOf);
  return rows.every((r): r is AdminDataset => r !== undefined) ? rows : undefined;
}

export interface Authors {
  hasHomeCase: boolean;
  people: { id: string; name: string | null; approves: boolean }[];
  team: string | null;
}

/** `AdminDatasetAuthors`, strictly. */
export function authorsOf(raw: unknown): Authors | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const people = r["people"] ?? [];
  const team = r["team"] ?? null;
  if (typeof r["has_home_case"] !== "boolean" || !Array.isArray(people) || (team !== null && !isString(team))) return undefined;
  const read = people.map((p: unknown) => {
    if (typeof p !== "object" || p === null) return undefined;
    const q = p as Record<string, unknown>;
    const name = q["name"] ?? null;
    if (!isString(q["id"]) || (name !== null && !isString(name)) || typeof (q["approves"] ?? false) !== "boolean") return undefined;
    return { id: q["id"], name, approves: (q["approves"] ?? false) as boolean };
  });
  if (!read.every((p) => p !== undefined)) return undefined;
  return { hasHomeCase: r["has_home_case"], people: read as Authors["people"], team };
}

export const authorName = (p: { name: string | null }): string => p.name ?? ADMIN_DATASETS_WORDS.noName;

export interface LinkedCase {
  id: string;
  name: string;
  state: "open" | "removed";
  homeCase: boolean;
  through: string | null;
  items: number;
  links: number;
  size: number;
}

const count = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** `AdminDatasetCases`, whole or not at all (rule 2): one unreadable case and the list is unreadable. */
export function casesOf(raw: unknown): LinkedCase[] | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const list = (raw as Record<string, unknown>)["cases"];
  if (!Array.isArray(list)) return undefined;
  const rows = list.map((c: unknown): LinkedCase | undefined => {
    if (typeof c !== "object" || c === null) return undefined;
    const r = c as Record<string, unknown>;
    const through = r["through"] ?? null;
    const home = r["home_case"] ?? false;
    if (!isString(r["investigation_id"]) || !isString(r["name"]) || !one(r["state"], ["open", "removed"] as const)) return undefined;
    if (typeof home !== "boolean" || (through !== null && !isString(through))) return undefined;
    if (!count(r["items"]) || !count(r["links"]) || !count(r["size_bytes"])) return undefined;
    return { id: r["investigation_id"], name: r["name"], state: r["state"], homeCase: home, through, items: r["items"], links: r["links"], size: r["size_bytes"] };
  });
  return rows.every((r): r is LinkedCase => r !== undefined) ? rows : undefined;
}

/** `LayerDryRun`, strictly: its counts and its `would`. */
export function dryRunOf(raw: unknown): { action: "merge" | "delete"; would: string; confirm: string | null } | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  if (!one(r["action"], ["merge", "delete"] as const) || !isString(r["would"]) || !count(r["items"]) || !count(r["links"]) || !count(r["size_bytes"])) return undefined;
  // The security batch's S8 (AD3j): a delete's dry run carries what the delete must name; a merge's none.
  const confirm = r["confirm"] === undefined ? null : isString(r["confirm"]) && /^[0-9a-f]{1,64}$/.test(r["confirm"]) ? r["confirm"] : undefined;
  if (confirm === undefined) return undefined;
  return { action: r["action"], would: r["would"], confirm };
}

/** `LayerDeleted`, strictly: its words. */
export function deletedOf(raw: unknown): string | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const words = (raw as Record<string, unknown>)["words"];
  return isString(words) && words.trim() !== "" ? words : undefined;
}

/** The Conduit's own words as a sentence: its first letter raised, a full stop if it has none. */
export function sentence(words: string): string {
  const w = words.trim();
  return `${w.charAt(0).toUpperCase()}${w.slice(1)}${/[.!?]$/.test(w) ? "" : "."}`;
}

/** React's field, read as React reads it: split at commas, each trimmed, the blanks dropped. */
export const accountsOf = (typed: string): string[] =>
  typed
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
