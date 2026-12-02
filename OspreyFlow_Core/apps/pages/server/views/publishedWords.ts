/**
 * The words of the published packs page, and its strict readers (slice GR6a1; ADR-152 decisions 5, 6 and 10; FUNCTIONS row
 * `reports-published`; scenario PB). React's words (`apps/workspace/src/reports/PublishedTab.tsx`): "Published packs", each pack
 * "{title} · Version {n}, {date}", and "No pack has been published in this case yet." A version's items are read and drawn by
 * `packItemWords.ts`, the one reader the Packs page uses. Who published is named as the route sends the name, "someone" otherwise,
 * never the id. Nothing here is a call or a right. Plain words, British English.
 */
import { WITHHELD_ITEMS_SENTENCE, formatDay } from "@ospreyflow/glass-shared";

import { itemsOf } from "./packItemWords.js";
import type { ItemView } from "./packItemWords.js";
import { isDay, isList, isNumber, isObject, isText, optional } from "./packTrendsWords.js";
import type { Fields } from "./packTrendsWords.js";

export const PUBLISHED_WORDS = {
  title: "Published packs",
  lede: "Each pack's newest version that has not been withdrawn. A published version is frozen: what it holds does not change.",
  link: (title: string, version: number, day: string): string => `${title} · Version ${version}, ${day}`,
  noPublished: "No pack has been published in this case yet.",
  // 0.7.5 batch 4: REQ-040's next step, and REQ-044's words for a right not held.
  noPublishedNext: "Publish a pack from the case's packs",
  rightDoing: "read this case's published packs",
  toCase: "Back to the case",
  version: (version: number, day: string, by: string): string => `Version ${version}, published on ${day} by ${by}.`,
  marking: (marking: string): string => `Marking of this version: ${marking}`,
  withheld: WITHHELD_ITEMS_SENTENCE,
  noItems: "This version holds no item you may see.",
  toList: "All published packs of this case",
  back: "Back to Home",
  places: "Reports places",
  someone: "someone",
  unreadable: "The published packs could not be read just now. Nothing is shown. Try again in a few minutes.",
} as const;

/** GR6a2: Export PDF, in React's words (`ExportControl.tsx`), said for a page that needs no script. */
export const EXPORT_WORDS = {
  exportPdf: "Export PDF",
  ready: "The export is ready. Use your browser's Print to save it as a PDF.",
  noReload: "Do not reload this page: that would export the pack again.",
  cover: (by: string, day: string, level: string, entry: string): string => `Exported by ${by} on ${day}; handling level ${level}; OspreyFlow export ${entry}`,
  version: (version: number, day: string, by: string): string => `Version ${version}, published on ${day} by ${by}.`,
  needsOverride: "These items need a justification before they can be exported. Say why, and give the originator reference.",
  someoneMayOverride: "Someone who may override must export this pack.",
  justification: "Justification",
  originatorReference: "Originator reference",
  exportWithOverride: "Export with override",
  refused: "Nothing in this pack can be exported by you.",
  level: "Only an editor of this case can export a pack.",
  errorTitle: "There is a problem",
  exportDoing: "export a pack",
  overrideDoing: "export an item that asks its originator first",
  errors: {
    justification: "Say why it may be exported",
    justificationLong: "The justification is at most 2,000 characters",
    reference: "Give the originator reference",
    referenceLong: "The originator reference is at most 200 characters",
  },
} as const;

/** `POST …/packs/{id}/export`'s `PackExport`, strictly, as the print page draws it; `undefined` when it is not one. */
export function readExport(body: unknown):
  | { title: string; cover: string; version: string; level: string; withheld: boolean; items: ItemView[]; markings: string[] }
  | undefined {
  if (!isObject(body) || !isObject(body["mark"]) || !isText(body["title"]) || !isNumber(body["version"]) || !isDay(body["published_at"])) return undefined;
  const mark = body["mark"];
  if (!isText(mark["handling_level"]) || !isDay(mark["exported_at"]) || !isText(mark["exported_by"]) || !optional(mark, "exported_by_name", isText, true)) return undefined;
  if (!isText(body["ledger_entry_id"]) || !isText(body["published_by"]) || !optional(body, "withheld", (v) => typeof v === "boolean", true)) return undefined;
  const items = itemsOf(body);
  if (items === undefined) return undefined;
  const by = isText(mark["exported_by_name"]) ? mark["exported_by_name"] : PUBLISHED_WORDS.someone;
  const publisher = isText(body["published_by_name"]) ? body["published_by_name"] : PUBLISHED_WORDS.someone;
  return {
    title: body["title"],
    cover: EXPORT_WORDS.cover(by, formatDay(mark["exported_at"]), mark["handling_level"], body["ledger_entry_id"]),
    version: EXPORT_WORDS.version(body["version"], formatDay(body["published_at"]), publisher),
    level: mark["handling_level"],
    withheld: body["withheld"] === true,
    items: items.items,
    markings: (body["items"] as Fields[]).map((i) => (isText(i["marking"]) ? i["marking"] : "")),
  };
}

/** The 422 `override_required`'s blocked items, by their labels as the route sent them; `undefined` when it is not one. */
export function readBlocked(body: unknown): string[] | undefined {
  if (!isObject(body) || body["error"] !== "override_required" || !isList(body["blocked"])) return undefined;
  const labels: string[] = [];
  for (const b of body["blocked"]) {
    if (!isObject(b) || !isText(b["label"])) return undefined;
    labels.push(b["label"]);
  }
  return labels;
}

export const publishedHref =(caseId: string, packId?: string): string =>
  `/reports/published?case=${encodeURIComponent(caseId)}${packId === undefined ? "" : `&pack=${encodeURIComponent(packId)}`}`;

const plainId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);

/** `GET …/published`'s list of `PublishedPackSummary`, strictly, in the order sent; `undefined` when it is not one. */
export function readPublishedList(caseId: string, body: unknown): { text: string; href: string }[] | undefined {
  const isSummary = (s: unknown): boolean =>
    isObject(s) && plainId(s["pack_id"]) && isText(s["title"]) && isNumber(s["version"]) && isDay(s["published_at"]) && isText(s["published_by"]) &&
    optional(s, "published_by_name", isText, true);
  if (!isList(body) || !body.every(isSummary)) return undefined;
  return (body as Record<string, unknown>[]).map((s) => ({
    text: PUBLISHED_WORDS.link(s["title"] as string, s["version"] as number, formatDay(s["published_at"] as string)),
    href: publishedHref(caseId, s["pack_id"] as string),
  }));
}

export interface PublishedView {
  title: string;
  line: string;
  marking: string | undefined;
  withheld: boolean;
  items: ItemView[];
}

/** `GET …/packs/{pack_id}/published`'s `PublishedPack`, strictly; `undefined` when it is not one (said as "could not be read"). */
export function readPublishedPack(body: unknown): PublishedView | undefined {
  if (
    !isObject(body) ||
    !isText(body["pack_id"]) ||
    !isText(body["investigation_id"]) ||
    !isText(body["title"]) ||
    !isNumber(body["version"]) ||
    !isDay(body["published_at"]) ||
    !isText(body["published_by"]) ||
    !optional(body, "published_by_name", isText, true) ||
    typeof body["withheld"] !== "boolean" ||
    !optional(body, "marking", isText, true)
  ) {
    return undefined;
  }
  const read = itemsOf(body);
  if (read === undefined) return undefined;
  const by = isText(body["published_by_name"]) ? body["published_by_name"] : PUBLISHED_WORDS.someone;
  return {
    title: body["title"],
    line: PUBLISHED_WORDS.version(body["version"], formatDay(body["published_at"]), by),
    marking: isText(body["marking"]) ? body["marking"] : undefined,
    withheld: body["withheld"],
    items: read.items,
  };
}
