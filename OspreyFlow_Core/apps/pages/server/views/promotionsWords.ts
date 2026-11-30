/**
 * Analyst promotions' words and the plain logic they read from (slice IS5d3a; scenario RP), re-expressed from the React screen
 * (`apps/workspace/src/ingest/runs/promotions.tsx`) for the GOV.UK tree's page. Nothing here is a page or a call.
 *
 * `addsInWords` and `STATUS_WORDS` are the shared package's (`packages/glass-shared/src/boards/promotionsApi.ts`) written once more,
 * because the server's `NodeNext` build cannot import the shared package's extension-less source; `test/govuk/studio-promotions.test.ts`
 * (RP1) runs each against the shared one, so a copy that drifts is red. The page draws what the route sends this reader and nothing
 * else: the route decides who is named, which counts are given and who may review (rule 3).
 */

export type PromotionStatus = "awaiting_review" | "committed" | "rejected" | "reverted";

/** A promotion as `Promotion` serialises it: the fields the page draws. */
export interface PromotionRow {
  id: string;
  load_id: string;
  trigger: string;
  case_name: string;
  proposed_by_name: string;
  proposed_at: string;
  status: PromotionStatus;
  reviewed_by_name: string | null;
  reason: string | null;
  nodes: number;
  links: number;
  left_out: { item_id: string; label: string; why: string }[];
  revert_command: string | null;
  may_review: boolean;
  why_not: string | null;
}

export interface DetailItem {
  element_id: string;
  type: string;
  label: string;
  marking: string;
  source_note: string | null;
  grading: string | null;
  goes_in_as: string | null;
}

export interface Match {
  drawn_label: string;
  loaded_label: string;
  loaded_type: string;
  score: number;
}

/** The shared words for a promotion's status. */
export const STATUS_WORDS: Record<PromotionStatus, string> = {
  awaiting_review: "Waiting for review",
  committed: "Committed",
  rejected: "Rejected",
  reverted: "Reverted",
};

/** React's tag colour for each status (`promotions.tsx`'s `TAG`). */
export const STATUS_TAG: Record<PromotionStatus, string> = {
  awaiting_review: "govuk-tag--yellow",
  committed: "govuk-tag--green",
  rejected: "govuk-tag--red",
  reverted: "govuk-tag--grey",
};

/** What a promotion adds, in words: "2 items and 1 link" (the shared `addsInWords`). */
export function addsInWords(p: { nodes: number; links: number }): string {
  const items = `${p.nodes} item${p.nodes === 1 ? "" : "s"}`;
  return p.links ? `${items} and ${p.links} link${p.links === 1 ? "" : "s"}` : items;
}

/** A day as React's list says it ("27 Nov"), in UTC. */
export function proposedOn(iso: string): string {
  const when = new Date(iso);
  return Number.isNaN(when.getTime()) ? "" : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(when);
}

/** An item's line, as React's details draw it. */
export const itemInWords = (i: DetailItem): string =>
  `${i.type}${i.goes_in_as ? ` (goes in as a new ${i.goes_in_as})` : ""}, ${i.marking}${i.grading ? `, graded ${i.grading}` : ""}${i.source_note ? ` — ${i.source_note}` : ""}`;

export const matchInWords = (m: Match): string => `${m.drawn_label} and ${m.loaded_label} (${m.loaded_type}), ${Math.round(m.score * 100)}%`;

const STATUSES = new Set<string>(Object.keys(STATUS_WORDS));
const text = (v: unknown): string | null => (typeof v === "string" ? v : null);
const count = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

/** A promotion read whole, or `undefined`. */
export function readPromotion(value: unknown): PromotionRow | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const p = value as Record<string, unknown>;
  const nodes = count(p["nodes"]);
  const links = count(p["links"]);
  if (typeof p["id"] !== "string" || typeof p["load_id"] !== "string" || typeof p["status"] !== "string" || !STATUSES.has(p["status"]) || nodes === null || links === null) {
    return undefined;
  }
  const leftOut = Array.isArray(p["left_out"])
    ? (p["left_out"] as unknown[]).flatMap((l) => {
        const o = l as Record<string, unknown> | null;
        return o && typeof o["label"] === "string" && typeof o["why"] === "string" ? [{ item_id: String(o["item_id"] ?? ""), label: o["label"], why: o["why"] }] : [];
      })
    : [];
  return {
    id: p["id"],
    load_id: p["load_id"],
    trigger: text(p["trigger"]) ?? "promotion",
    case_name: text(p["case_name"]) ?? "",
    proposed_by_name: text(p["proposed_by_name"]) ?? "",
    proposed_at: text(p["proposed_at"]) ?? "",
    status: p["status"] as PromotionStatus,
    reviewed_by_name: text(p["reviewed_by_name"]),
    reason: text(p["reason"]),
    nodes,
    links,
    left_out: leftOut,
    revert_command: text(p["revert_command"]),
    may_review: p["may_review"] === true,
    why_not: text(p["why_not"]),
  };
}

/** A promotion's details read whole, or `undefined`. */
export function readDetails(value: unknown): { promotion: PromotionRow; items: DetailItem[]; withheld: boolean; matches: Match[] } | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const d = value as Record<string, unknown>;
  const promotion = readPromotion(d["promotion"]);
  if (promotion === undefined || !Array.isArray(d["items"])) return undefined;
  const items: DetailItem[] = [];
  for (const raw of d["items"] as unknown[]) {
    const i = raw as Record<string, unknown> | null;
    if (!i || typeof i["label"] !== "string" || typeof i["type"] !== "string" || typeof i["marking"] !== "string") return undefined;
    items.push({
      element_id: String(i["element_id"] ?? ""),
      type: i["type"],
      label: i["label"],
      marking: i["marking"],
      source_note: text(i["source_note"]),
      grading: text(i["grading"]),
      goes_in_as: text(i["goes_in_as"]),
    });
  }
  const matches: Match[] = Array.isArray(d["matches"])
    ? (d["matches"] as unknown[]).flatMap((raw) => {
        const m = raw as Record<string, unknown> | null;
        return m && typeof m["drawn_label"] === "string" && typeof m["loaded_label"] === "string" && typeof m["score"] === "number"
          ? [{ drawn_label: m["drawn_label"], loaded_label: m["loaded_label"], loaded_type: String(m["loaded_type"] ?? ""), score: m["score"] }]
          : [];
      })
    : [];
  return { promotion, items, withheld: d["withheld"] === true, matches };
}

/** The route's own words for a promotion refused by its code (`PromotionRefused`'s `detail`), or null for any other answer. */
export function promotionRefusalOf(json: unknown): string | null {
  const said = json as { error?: unknown; detail?: unknown } | undefined;
  return typeof said?.error === "string" && said.error !== "promotion_not_found" && typeof said.detail === "string" && said.detail.trim() !== "" ? said.detail : null;
}

export const isNotFound = (json: unknown): boolean => (json as { error?: unknown } | undefined)?.error === "promotion_not_found";

export const PROMOTIONS_WORDS = {
  title: "Ingest Studio · Analyst promotions",
  heading: "Analyst promotions",
  intro:
    "Drawn items promoted from a case's board into this dataset, each as one load. Under Second person reviews, one of the dataset's Authors who may review promotions approves or rejects it here; never the person who sent it.",
  noneYet: "No analyst promotion into this dataset yet.",
  noDataset: "This case loads into no dataset, so it has no analyst promotions.",
  needRight: "You need Review promotions to see the analyst promotions into this dataset: they are reviewed by the dataset's Authors who hold it.",
  readWhat: "Reading the analyst promotions",
  unreadable: "The analyst promotions could not be read. Try again in a few minutes.",
  columns: ["Load", "What it adds", "Who", "Case", "Status"],
  actions: "Actions",
  layerMerge: " · a removed case's layer",
  review: "Review",
  details: "Details",
  forLoad: (load: string) => ` load ${load}`,
  by: (name: string) => ` by ${name}`,
  because: (reason: string) => ` — ${reason}`,
  revertLabel: "Revert it, from OspreyFlow_Core, with the Conduit stopped:",
  back: "Back to the analyst promotions",
  backToRuns: "Back to the runs",
  detailsHeading: (load: string, adds: string, caseName: string) => `Load ${load}: ${adds} from ${caseName}`,
  withheld: "Some of its items are not shown to you, so you may not approve it.",
  matches: "Proposed as the same, for a person to confirm later",
  leftOut: "Left out, and why",
  approve: "Approve and commit",
  rejectWithAReason: "Reject with a reason",
  reasonLabel: "Why it is rejected",
  reject: "Reject",
  keepWaiting: "Keep it waiting",
  noReason: "Say why it is rejected: the analyst sees the reason on their board.",
  tooLong: "Say why in at most 2,000 characters.",
  approved: (load: string) => `Approved and committed: load ${load}.`,
  rejected: (load: string) => `Rejected: load ${load}.`,
  gone: "That promotion is no longer there to review.",
  decideWhat: "Deciding this promotion",
  decideFailed: "Deciding",
  detailsUnreadable: "The promotion could not be read. Try again in a few minutes.",
  notUnderstood: "That request was not understood.",
  bannerTitle: "Success",
  // A removed case's layer (slice IS5d3b), React's words where it has them.
  layersHeading: "Removed cases' layers",
  layersIntro:
    "What analysts drew in a case that has been removed, kept read-only. As one of this dataset's Authors you may merge it into the dataset, as a promotion, or delete it. Nothing deletes a layer on its own.",
  layerCase: "Case",
  layerItems: "Items",
  itemsCount: (n: number) => `${n} item${n === 1 ? "" : "s"}`,
  mergeLayer: "Merge into the dataset",
  fromCase: (name: string) => ` from ${name}`,
  deleteAsk: "Delete…",
  deleteAskHidden: (name: string) => ` ${name}'s layer`,
  deleteConfirm: (would: string) => `${would} Delete it? Its items are withdrawn and kept in the audit.`,
  deleteLayer: "Delete the layer",
  keepIt: "Keep it",
  layerSheetHeading: (caseName: string, dataset: string) => `Merge ${caseName}'s layer into ${dataset}`,
  grantCaption: "Opening this sheet let you read this one layer, for this merge alone; it is recorded in the audit and ends when the merge closes.",
  layerMergeButton: (policy: string) => (policy === "author_promotes" ? "Merge" : "Send for review"),
  cancel: "Cancel",
  nothingTicked: "Tick at least one item to go.",
  mergedFrom: (caseName: string, status: string) => `Merged from ${caseName}: ${status}.`,
  cancelled: "The merge was cancelled: nothing was merged, and the layer is closed to you again.",
  deletedSaid: (name: string, words: string) => `${name}: ${words}`,
  askFirst: "Ask to delete it first: Delete… shows what deleting the layer would do.",
  layerWhat: "Changing this layer",
  layerFailed: "Changing the layer",
  whatGoes: "What goes",
  passed: "Passed",
  notPassed: "Not passed",
} as const;

/** A removed case reading the dataset, as `RemovedCaseLayer` serialises it (counts only). */
export interface RemovedCase {
  investigation_id: string;
  name: string;
  items: number;
  mergeable: boolean;
  why_not: string | null;
}

export function readRemovedCases(value: unknown): RemovedCase[] | undefined {
  const r = value as { cases?: unknown } | undefined;
  if (!r || !Array.isArray(r.cases)) return undefined;
  const out: RemovedCase[] = [];
  for (const raw of r.cases as unknown[]) {
    const c = raw as Record<string, unknown> | null;
    if (!c || typeof c["investigation_id"] !== "string" || typeof c["name"] !== "string" || count(c["items"]) === null) return undefined;
    out.push({ investigation_id: c["investigation_id"], name: c["name"], items: count(c["items"]) as number, mergeable: c["mergeable"] === true, why_not: text(c["why_not"]) });
  }
  return out;
}

/** A layer's merge sheet, as `LayerMergeSheet` serialises it: what the grant lets the Author read of that one layer. */
export interface LayerSheet {
  grant_id: string;
  case_name: string;
  dataset_name: string;
  policy: string;
  items: { item_id: string; kind: string; type: string; label: string; marking: string; follows: boolean; problems: string[] }[];
  checks: { passed: boolean; words: string }[];
  recorded_as: string;
}

export function readLayerSheet(value: unknown): LayerSheet | undefined {
  const s = value as Record<string, unknown> | undefined;
  if (!s || typeof s["grant_id"] !== "string" || typeof s["case_name"] !== "string" || typeof s["dataset_name"] !== "string" || !Array.isArray(s["items"])) return undefined;
  const items: LayerSheet["items"] = [];
  for (const raw of s["items"] as unknown[]) {
    const i = raw as Record<string, unknown> | null;
    if (!i || typeof i["item_id"] !== "string" || typeof i["label"] !== "string") return undefined;
    const problems = Array.isArray(i["problems"]) && (i["problems"] as unknown[]).every((p) => typeof p === "string") ? (i["problems"] as string[]) : null;
    if (problems === null) return undefined;
    items.push({ item_id: i["item_id"], kind: text(i["kind"]) ?? "node", type: text(i["type"]) ?? "", label: i["label"], marking: text(i["marking"]) ?? "", follows: i["follows"] === true, problems });
  }
  const checks = (Array.isArray(s["checks"]) ? (s["checks"] as unknown[]) : []).flatMap((raw) => {
    const c = raw as Record<string, unknown> | null;
    return c && typeof c["words"] === "string" ? [{ passed: c["passed"] === true, words: c["words"] }] : [];
  });
  return { grant_id: s["grant_id"], case_name: s["case_name"], dataset_name: s["dataset_name"], policy: text(s["policy"]) ?? "author_promotes", items, checks, recorded_as: text(s["recorded_as"]) ?? "" };
}

const KIND_WORDS: Record<string, string> = { node: "Item", link: "Link", picture: "Picture", match: "Match decision" };
/** An item of the sheet as React's checklist labels it. */
export const layerItemLabel = (i: LayerSheet["items"][number]): string =>
  `${KIND_WORDS[i.kind] ?? i.kind}: ${i.label} (${i.type}, ${i.marking})${i.follows ? " — goes when its ends go" : ""}`;
