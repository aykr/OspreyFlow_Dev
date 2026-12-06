/**
 * The Trends page's words and its strict readers (slice GR4d1; ADR-113 decision 1; ADR-126 decision 6; FUNCTIONS row `reports-trends`;
 * scenario TB). React's words where they exist (`apps/workspace/src/reports/TrendsTab.tsx`): "Saved trends", "No trends are saved in this
 * case yet.", "Cite in a dossier" (FC7, R98, in place of Add to pack), "Delete", and the words for a case with no dossier. One trend is
 * drawn by trends shown together's own code (`packTrendsWords.ts`'s `trendView`): a plain SVG chart and the table of the same figures.
 * No id is drawn as text: a trend's id is in its link and its forms' hidden fields alone (rule 7). Plain words, British English.
 *
 * **It reads strictly**: a saved trend lacking a field the generated `TrendDefinition` marks required, or figures lacking one of
 * `TrendFigures`', is "could not be read" (rule 2), never a guess.
 */
import { isFigures, isList, isObject, isText, trendView } from "./packTrendsWords.js";
import type { Fields, TrendView } from "./packTrendsWords.js";

export const TRENDS_WORDS = {
  title: "Trends",
  saved: "Saved trends",
  noTrends: "No trends are saved in this case yet.",
  // 0.7.5 batch 4: REQ-040's next step, and REQ-044's words for a right not held.
  buildOne: "Build a trend",
  rightDoing: "see and build this case's trends",
  addDoing: "cite a trend in a dossier",
  outsideTag: "Uses link types outside this case's domain models",
  outside: "This trend uses a link type outside the case's domain models as they stand now. It still runs.",
  limit: (title: string, kind: string, wouldBe: number, cap: number): string =>
    kind === "series"
      ? `${title} would draw ${wouldBe} series, more than the ${cap} a trend can show, so nothing is drawn.`
      : `${title} would draw ${wouldBe} periods, more than the ${cap} a trend can show, so nothing is drawn.`,
  limitHow: "Choose a shorter period, monthly intervals or fewer series when it is built again.",
  delete: "Delete",
  confirmDelete: (title: string): string => `Delete the trend ${title}? Packs that hold it keep the figures they were given.`,
  yesDelete: "Yes, delete it",
  cancel: "Cancel",
  deleted: "The trend is deleted.",
  citeHeading: "Cite in a dossier",
  citeButton: "Cite in the dossier",
  dossier: "Dossier",
  side: "For or against",
  sideFor: "For the hypothesis",
  sideAgainst: "Against the hypothesis",
  noDossier: "Start a dossier in this case's Dossiers to cite this trend in it.",
  noDossierLink: "Dossiers",
  levelDelete: "Only an editor of this case can delete a trend.",
  levelAdd: "Only an editor of this case can cite a trend in a dossier.",
  toList: "All saved trends",
  errorTitle: "There is a problem",
  unreadable: "The trends could not be read just now. Nothing is shown. Try again in a few minutes.",
  back: "Back to Home",
} as const;

export interface SavedTrend {
  id: string;
  title: string;
  outside: boolean;
}

const TREND_FIELDS = ["id", "investigation_id", "created_by", "created_at", "updated_at", "title"] as const;

/** `GET …/trends`'s `TrendDefinition` list, strictly; `undefined` when it is not one. */
export function readSaved(body: unknown): SavedTrend[] | undefined {
  if (!isList(body)) return undefined;
  const out: SavedTrend[] = [];
  for (const t of body) {
    if (!isObject(t) || TREND_FIELDS.some((f) => !isText(t[f]))) return undefined;
    if (t["outside_case_domains"] !== undefined && typeof t["outside_case_domains"] !== "boolean") return undefined;
    out.push({ id: t["id"] as string, title: t["title"] as string, outside: t["outside_case_domains"] === true });
  }
  return out;
}

/** `GET …/trends/{id}/figures`'s `TrendFigures`, strictly, drawn as trends shown together draws one; `undefined` when it is not one. */
export function readFigures(id: string, body: unknown): TrendView | undefined {
  if (!isFigures(body)) return undefined;
  const marking = isText((body as Fields)["marking"]) ? ((body as Fields)["marking"] as string) : "";
  return trendView(id, body, marking);
}

/** The 409 `TrendLimitExceededBody`, strictly; `undefined` when it is not one. */
export function readLimit(body: unknown): { kind: string; cap: number; wouldBe: number } | undefined {
  if (!isObject(body) || body["error"] !== "limit_exceeded" || !isText(body["cap_kind"])) return undefined;
  if (typeof body["cap"] !== "number" || typeof body["would_be"] !== "number") return undefined;
  return { kind: body["cap_kind"], cap: body["cap"], wouldBe: body["would_be"] };
}

/** The case's dossiers still working (`GET …/dossiers`), by id and hypothesis: those a trend can be cited in (FC7, R98). */
export function readDossiers(body: unknown): { id: string; title: string }[] | undefined {
  if (!isObject(body) || !Array.isArray(body["dossiers"])) return undefined;
  const out: { id: string; title: string }[] = [];
  for (const d of body["dossiers"] as unknown[]) {
    if (!isObject(d) || !isText(d["id"]) || !isText(d["hypothesis"]) || !isText(d["status"])) return undefined;
    if (d["status"] === "working") out.push({ id: d["id"], title: d["hypothesis"] });
  }
  return out;
}

/** The case's packs (`ReportPack` list), by id and title alone; `undefined` when it is not one. */
export function readPacks(body: unknown): { id: string; title: string }[] | undefined {
  if (!isList(body)) return undefined;
  const out: { id: string; title: string }[] = [];
  for (const p of body) {
    if (!isObject(p) || !isText(p["id"]) || !isText(p["title"])) return undefined;
    out.push({ id: p["id"], title: p["title"] });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ a trend built (slice GR4d2)

/** React's words where they exist (`TrendsTab.tsx`: "New trend", "What to count", "Preview", "Save trend"); every choice from the options. */
export const BUILD_WORDS = {
  newTrend: "New trend",
  whatToCount: "What to count",
  title: "Title",
  source: "What it counts",
  sources: [
    { value: "events", label: "Events" },
    { value: "alerts", label: "The case's alerts" },
  ],
  types: "Event types",
  next: "Next",
  how: "How to count it",
  measure: "Measure",
  measures: { count: "Count them", sum: "Add up a number" } as Record<string, string>,
  measureField: "The number to add up",
  interval: "Interval",
  intervals: [
    { value: "week", label: "Each week" },
    { value: "month", label: "Each month" },
  ],
  weeks: "Period, in weeks (1 to 104)",
  groupBy: "Split by",
  nothing: "Nothing",
  eventType: "Event type",
  filters: "Filters, up to five: only what holds this value",
  filterField: "field",
  filterValue: "value",
  filterName: "Filter",
  noField: "No filter",
  preview: "Preview",
  save: "Save trend",
  limitWay: "Choose a shorter period or fewer series.",
  refused: "This trend cannot be counted as it stands.",
  level: "Only an editor of this case can save a trend.",
  errors: {
    title: "Give the trend a title",
    titleLong: "The title is at most 120 characters",
    source: "Choose what it counts",
    types: "Choose at least one event type",
    typesMany: "At most 12 event types for one trend",
    weeks: "The period is a whole number of weeks from 1 to 104",
    measure: "Choose how to measure it",
    measureField: "Choose the number to add up",
    groupBy: "Choose how to split it",
    filtersMany: "At most five filters",
    filterField: "Choose each filter's field from the list",
    filterValue: "Give each filter a value",
    filterLong: "A filter's value is at most 200 characters",
  },
} as const;

export interface OptionField {
  name: string;
  kind: string;
}

export interface TrendOptionsView {
  eventTypes: { name: string; label: string; fields: OptionField[] }[];
  alertFields: OptionField[];
}

function readField(f: unknown): OptionField | undefined {
  if (!isObject(f) || !isText(f["name"]) || !isText(f["kind"])) return undefined;
  if (!(f["values"] === undefined || (isList(f["values"]) && f["values"].every(isText)))) return undefined;
  if (!(f["labels"] === undefined || (isList(f["labels"]) && f["labels"].every(isText)))) return undefined;
  return { name: f["name"], kind: f["kind"] };
}

/** `GET …/trends/options`' `TrendOptions`, strictly; `undefined` when it is not one. */
export function readOptions(body: unknown): TrendOptionsView | undefined {
  if (!isObject(body) || !isList(body["event_types"])) return undefined;
  const eventTypes: TrendOptionsView["eventTypes"] = [];
  for (const e of body["event_types"]) {
    if (!isObject(e) || !isText(e["name"]) || !isText(e["label"])) return undefined;
    const fields = isList(e["fields"]) ? e["fields"].map(readField) : [];
    if (fields.some((f) => f === undefined)) return undefined;
    eventTypes.push({ name: e["name"], label: e["label"], fields: fields as OptionField[] });
  }
  const alerts = isList(body["alert_fields"]) ? body["alert_fields"].map(readField) : [];
  if (alerts.some((f) => f === undefined)) return undefined;
  return { eventTypes, alertFields: alerts as OptionField[] };
}
