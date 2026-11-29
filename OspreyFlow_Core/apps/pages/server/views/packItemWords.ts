/**
 * A pack's items as the Packs page reads and draws them (slice GR5a1; ADR-152 decisions 5, 6 and 10; FUNCTIONS row `reports-packs`;
 * scenario PK). One reader for a pack's items: a trend is read and drawn by trends shown together's own code
 * (`packTrendsWords.ts`'s `isItem` and `trendView`), imported here, never written again; this module adds the other kinds. Nothing here
 * is a call or a right.
 *
 * **It reads strictly** (the owner's ruling for GR3a, carried to every GOV.UK page): a body that lacks a field the generated types
 * (`packages/schemas/generated/PackDraft.ts`) mark required, or holds one of the wrong shape, is not a view (`undefined`), said as
 * "could not be read" (rule 2). Every field of `PackDraft`, `ReportPack`, `PackItem` and the snapshots is drawn or named in scenario PK
 * as left out (the census, `packs.test.ts` PK13): no id is drawn (rule 7). The adder of an item is not shown: the route sends
 * `added_by`, an id, and no name.
 *
 * The items are kept in the order sent (a `PackItem` "carries no position: the order of the list is the order"); nothing sorts them
 * or groups them by kind. What an alert says is the shared package's (`packages/glass-shared/src/reports/packText.ts`: `alertLine`, `alertStatusSentence`,
 * `alertMatchSentence`, `alertEntityWords`, `alertEvidence`), so the screens and the print document never say different things; a
 * match no person has confirmed is also tagged "Suggested" beside the shared sentence (rule 5).
 */
import { alertEntityWords, alertEvidence, alertLine, alertMatchSentence, alertStatusSentence, formatDay, formatNumber } from "@ospreyflow/glass-shared";

import { isDay, isItem, isList, isNumber, isObject, isReportPack, isText, oneOf, optional, trendView } from "./packTrendsWords.js";
import type { Fields, TrendView } from "./packTrendsWords.js";

/** The generated `AlertSnapshot`, as the shared words read it (the pages build declares it: `server/types/glassShared.d.ts`). */
type AlertSnapshot = Parameters<typeof alertLine>[0];

export const PACK_ITEM_WORDS = {
  marking: (marking: string): string => `Marking: ${marking}`,
  probability: (band: string): string => `Probability: ${band}`,
  rests: (supporting: number, contradicting: number): string =>
    `It rests on ${formatNumber(supporting)} supporting ${supporting === 1 ? "citation" : "citations"} and is contradicted by ${formatNumber(contradicting)}.`,
  written: (day: string): string => `Written on ${day}`,
  entity: (type: string): string => `Entity: ${type}`,
  note: "Note",
  assessment: "Assessment",
  alert: "Alert",
  inferred: "Suggested",
  hotlistEntry: (entry: string): string => `The hotlist entry it matched: ${entry}`,
  window: (from: string, to: string | undefined): string => (to === undefined ? `From ${from}` : `From ${from} to ${to}`),
  entities: "Entities it concerns",
  evidence: "Its evidence",
} as const;

export interface ItemView {
  kind: "trend" | "assessment" | "entity" | "note" | "alert";
  /** The item's id: never drawn (the Packs page's forms send it in a hidden field, as GR4b's do). */
  id: string;
  heading: string;
  /** What the item is called on its buttons ("Move 'name' up"): a trend's title, an entity's name, an assessment's statement, a note's
   * or an alert's words, cut at 80 characters; never an id. */
  name: string;
  marking: string;
  lines: string[];
  /** A tag beside the heading: an alert whose match no person confirmed. */
  tag: string | undefined;
  lists: { caption: string; entries: string[] }[];
  trend: TrendView | undefined;
}

export interface PackView {
  title: string;
  marking: string | undefined;
  withheld: boolean;
  items: ItemView[];
  /** Every item's id, in the order sent: never drawn. */
  ids: string[];
  /** The pack's versions, oldest first (slice GR5b). */
  versions: VersionView[];
}

/** One `PackVersionSummary` as the page draws it (slice GR5b): who by name as the route sends it, "someone" otherwise, never an id. */
export interface VersionView {
  number: number;
  publishedOn: string;
  by: string;
  live: boolean;
  withdrawnOn: string | undefined;
  withdrawnBy: string | undefined;
  reason: string | undefined;
}

const SOMEONE = "someone";

function isVersion(v: unknown): boolean {
  return (
    isObject(v) &&
    isNumber(v["version"]) &&
    isDay(v["published_at"]) &&
    isText(v["published_by"]) &&
    optional(v, "published_by_name", isText, true) &&
    optional(v, "withdrawn_at", isDay, true) &&
    optional(v, "withdrawn_by", isText, true) &&
    optional(v, "withdrawn_by_name", isText, true) &&
    optional(v, "withdrawal_reason", isText, true)
  );
}

/** A list of `PackVersionSummary`, strictly, in the order sent; `undefined` when one is not. */
export function versionsOf(list: unknown): VersionView[] | undefined {
  if (list === undefined) return [];
  if (!isList(list) || !list.every(isVersion)) return undefined;
  return (list as Fields[]).map((v) => {
    const withdrawn = isDay(v["withdrawn_at"]) ? (v["withdrawn_at"] as string) : undefined;
    return {
      number: v["version"] as number,
      publishedOn: formatDay(v["published_at"] as string),
      by: isText(v["published_by_name"]) ? (v["published_by_name"] as string) : SOMEONE,
      live: withdrawn === undefined,
      withdrawnOn: withdrawn === undefined ? undefined : formatDay(withdrawn),
      withdrawnBy: withdrawn === undefined ? undefined : isText(v["withdrawn_by_name"]) ? (v["withdrawn_by_name"] as string) : SOMEONE,
      reason: isText(v["withdrawal_reason"]) ? (v["withdrawal_reason"] as string) : undefined,
    };
  });
}

/** `GET …/packs/{pack_id}/history`'s `PackHistory` (slice GR5b): each earlier snapshot drawn as an item, with the day it was replaced,
 * the yes or no of withheld ones, and the versions; `undefined` when it is not one. */
export function readHistory(body: unknown): { items: (ItemView & { replacedOn: string | undefined })[]; withheld: boolean; versions: VersionView[] } | undefined {
  if (!isObject(body) || typeof body["withheld"] !== "boolean" || !isList(body["earlier_snapshots"])) return undefined;
  const read = itemsOf({ items: body["earlier_snapshots"] });
  const versions = versionsOf(body["versions"]);
  if (read === undefined || versions === undefined || body["versions"] === undefined) return undefined;
  const snapshots = body["earlier_snapshots"] as Fields[];
  return {
    items: read.items.map((item, i) => ({ ...item, replacedOn: isDay(snapshots[i]?.["replaced_at"]) ? formatDay(snapshots[i]?.["replaced_at"] as string) : undefined })),
    withheld: body["withheld"],
    versions,
  };
}

const SEVERITIES = oneOf("low", "medium", "high");
const ALERT_KINDS = oneOf("typology", "hotlist", "monitor", "analyst", "drawn_watch");
const STATUSES = oneOf("open", "claimed", "closing", "closed");
const OUTCOMES = oneOf("true_positive", "false_positive", "duplicate", "no_further_action", "referred");
const MATCHES = oneOf("inferred", "confirmed");
const texts = (value: unknown): boolean => isList(value) && value.every(isText);

function isAssessment(a: unknown): boolean {
  return (
    isObject(a) &&
    isText(a["judgement_id"]) &&
    isText(a["statement"]) &&
    isText(a["probability_band"]) &&
    optional(a, "supporting", texts) &&
    optional(a, "contradicting", texts) &&
    isText(a["author"]) &&
    isDay(a["created_at"])
  );
}

function isEntity(e: unknown): boolean {
  return isObject(e) && isText(e["node_id"]) && isText(e["entity_type"]) && isText(e["name"]) && isText(e["caption"]);
}

const isAlertEntity = (e: unknown): boolean =>
  isObject(e) && isText(e["node_id"]) && isText(e["entity_type"]) && isText(e["name"]) && optional(e, "list_entry_on", isText, true);
const isAlertLink = (l: unknown): boolean => isObject(l) && isText(l["edge_id"]) && isText(l["type"]) && isText(l["source_name"]) && isText(l["target_name"]);
const isAlertTransaction = (t: unknown): boolean =>
  isObject(t) && isDay(t["occurred_at"]) && optional(t, "amount", isNumber, true) && isText(t["source_name"]) && isText(t["target_name"]);
const isWindow = (w: unknown): boolean => isObject(w) && isDay(w["valid_from"]) && optional(w, "valid_to", isDay, true);

function isAlert(a: unknown): a is AlertSnapshot {
  return (
    isObject(a) &&
    isText(a["alert_id"]) &&
    ALERT_KINDS(a["kind"]) &&
    SEVERITIES(a["severity"]) &&
    isText(a["explanation"]) &&
    optional(a, "typology", isText, true) &&
    optional(a, "hotlist_entry", isText, true) &&
    optional(a, "window", isWindow, true) &&
    isDay(a["raised_at"]) &&
    optional(a, "entities", (v) => isList(v) && v.every(isAlertEntity)) &&
    optional(a, "links", (v) => isList(v) && v.every(isAlertLink)) &&
    optional(a, "transactions", (v) => isList(v) && v.every(isAlertTransaction)) &&
    STATUSES(a["status"]) &&
    optional(a, "outcome", OUTCOMES, true) &&
    optional(a, "reason", isText, true) &&
    MATCHES(a["match"]) &&
    optional(a, "node_ids", texts)
  );
}

/** An item of any kind, strictly: its own fields (trends shown together's `isItem`), and the snapshot its kind must carry. */
function isPackItem(item: unknown): item is Fields & { kind: ItemView["kind"]; marking: string; id: string } {
  if (!isItem(item)) return false;
  const kind = item["kind"];
  if (!optional(item, "assessment", isAssessment, true) || !optional(item, "entity", isEntity, true) || !optional(item, "alert", isAlert, true)) return false;
  if (kind === "assessment") return isObject(item["assessment"]);
  if (kind === "entity") return isObject(item["entity"]);
  if (kind === "alert") return isObject(item["alert"]);
  if (kind === "note") return isText(item["note"]);
  return true;
}

const cut = (said: string): string => (said.length > 80 ? `${said.slice(0, 80)}…` : said);

function itemView(item: Fields & { kind: ItemView["kind"]; marking: string; id: string }): ItemView {
  const view = drawnItem(item);
  const name = view.kind === "trend" || view.kind === "entity" ? view.heading : (view.lines[0] ?? view.heading);
  return { ...view, name: cut(name) };
}

function drawnItem(item: Fields & { kind: ItemView["kind"]; marking: string; id: string }): Omit<ItemView, "name"> {
  const base = { kind: item.kind, id: item.id, marking: PACK_ITEM_WORDS.marking(item.marking), tag: undefined, lists: [], trend: undefined };
  if (item.kind === "trend") {
    const trend = trendView(item.id, item["trend"] as Parameters<typeof trendView>[1], item.marking);
    return { ...base, heading: trend.title, lines: [], trend };
  }
  if (item.kind === "assessment") {
    const a = item["assessment"] as Fields;
    const supporting = (a["supporting"] as string[] | undefined) ?? [];
    const contradicting = (a["contradicting"] as string[] | undefined) ?? [];
    return {
      ...base,
      heading: PACK_ITEM_WORDS.assessment,
      lines: [a["statement"] as string, PACK_ITEM_WORDS.probability(a["probability_band"] as string), PACK_ITEM_WORDS.rests(supporting.length, contradicting.length), PACK_ITEM_WORDS.written(formatDay(a["created_at"] as string))],
    };
  }
  if (item.kind === "entity") {
    const e = item["entity"] as Fields;
    return { ...base, heading: e["name"] as string, lines: [PACK_ITEM_WORDS.entity(e["entity_type"] as string), e["caption"] as string] };
  }
  if (item.kind === "note") return { ...base, heading: PACK_ITEM_WORDS.note, lines: [item["note"] as string] };
  const alert = item["alert"] as AlertSnapshot;
  const window = alert.window ?? undefined;
  const lines = [
    alert.explanation,
    alertLine(alert),
    ...(window ? [PACK_ITEM_WORDS.window(formatDay(window.valid_from), window.valid_to ? formatDay(window.valid_to) : undefined)] : []),
    ...(alert.hotlist_entry ? [PACK_ITEM_WORDS.hotlistEntry(alert.hotlist_entry)] : []),
    alertStatusSentence(alert),
    alertMatchSentence(alert),
  ];
  const lists = [
    { caption: PACK_ITEM_WORDS.entities, entries: (alert.entities ?? []).map(alertEntityWords) },
    { caption: PACK_ITEM_WORDS.evidence, entries: alertEvidence(alert) },
  ].filter((l) => l.entries.length > 0);
  return { ...base, heading: PACK_ITEM_WORDS.alert, lines, tag: alert.match === "inferred" ? PACK_ITEM_WORDS.inferred : undefined, lists };
}

/** The items of a body (a draft's or a publication's), in the order sent, or `undefined` when one is not an item of its kind. */
export function itemsOf(body: Fields): { items: ItemView[]; ids: string[] } | undefined {
  const items = body["items"];
  if (!isList(items) || !items.every(isPackItem)) return undefined;
  return { items: items.map(itemView), ids: items.map((i) => i.id) };
}

/** `GET /v1/investigations/{id}/packs/{pack_id}`'s `PackDraft`, or `undefined` when it is not one (said as "could not be read"). */
export function readPackDraft(body: unknown): PackView | undefined {
  if (!isObject(body) || !isReportPack(body["pack"]) || typeof body["withheld"] !== "boolean" || !optional(body, "marking", isText, true)) return undefined;
  const read = itemsOf(body);
  if (read === undefined) return undefined;
  const versions = versionsOf(body["pack"]["versions"]);
  if (versions === undefined) return undefined;
  const marking = body["marking"];
  return { title: body["pack"]["title"] as string, marking: isText(marking) ? marking : undefined, withheld: body["withheld"], ...read, versions };
}
