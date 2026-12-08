/**
 * The words of Reports › Reports, the report canvas (FS6, FC12; R99, R100; the final prototype's `reports` screen's Reports tab and its
 * `reportcanvas` screen), and the strict readers of its routes' answers (`services/api/report_canvas_service.py`'s `ReportSummary`,
 * `ReportView` and `BlockFigures`). Every parser answers `undefined` for a body that is not the route's, and the page then says it
 * could not be read (rule 2). The figures are the reader's own, as the route computed them: the page counts nothing.
 */
import { formatDay } from "@ospreyflow/glass-shared";

export const CANVAS_PATH = "/reports/canvas";

export const canvasHref = (caseId: string, extra = ""): string => `${CANVAS_PATH}?case=${encodeURIComponent(caseId)}${extra}`;
export const reportHref = (caseId: string, reportId: string, extra = ""): string => canvasHref(caseId, `&report=${encodeURIComponent(reportId)}${extra}`);

/** The views a block can take, in the prototype's words, by source. */
export const VIEW_CHOICES: Readonly<Record<"item" | "event", { value: string; text: string }[]>> = {
  event: [
    { value: "over_time", text: "Over time, by week" }, { value: "day_hour", text: "By day and hour" }, { value: "count", text: "Count" },
    { value: "table", text: "Table" }, { value: "map", text: "On the map" },
  ],
  item: [
    // No map for an item: the route refuses it (`VIEWS_OF["item"]`: a count, a table, a breakdown), so it is not offered (review S6).
    { value: "count", text: "Count" }, { value: "table", text: "Table" }, { value: "breakdown", text: "Breakdown by a property" },
  ],
};

export const CANVAS_WORDS = {
  title: "Reports built in this case",
  lede: "Charts and tables built from this case's data to help test a hypothesis. Open one to read it, or change it with Edit.",
  ledeViewer: "Charts and tables built from this case's data to help test a hypothesis.",
  reportHead: "Report",
  blocksHead: "Blocks",
  versionHead: "Version",
  lastHead: "Last changed",
  actionHead: "Action",
  publishedTag: "Published",
  notPublishedTag: "Not published",
  view: "View",
  edit: "Edit",
  noReports: "No report has been built in this case yet.",
  start: "Start a report",
  startTitle: "Start a report",
  titleLabel: "Report title",
  startButton: "Start the report",
  // one report
  line: (version: number, marking: string, published: boolean): string =>
    `Version ${version} · Marking ${marking}${published ? " · Published" : ""}`,
  events: (n: number): string => `${n} ${n === 1 ? "event" : "events"}`,
  items: (n: number): string => `${n} ${n === 1 ? "item" : "items"}`,
  withheld: "Some of these events are withheld: their source is above your clearance. They are not counted as zero.",
  periodHead: "Period",
  countHead: "Count",
  noBlocks: "This report has no blocks yet.",
  toList: "Back to the case's reports",
  // editing
  editing: "Editing",
  done: "Done",
  changeTitle: "Change the title",
  addHeading: "Add a block",
  source: "What it shows",
  sources: { event: "Kinds of event", item: "Kinds of item" } as Record<string, string>,
  kindLabel: "The kind, by its name",
  viewLabel: "Show",
  propertyLabel: "Property, for a breakdown",
  fromLabel: "From (YYYY-MM-DD)",
  toLabel: "To (YYYY-MM-DD)",
  addButton: "Add the block",
  moveUp: (title: string): string => `Move ${title} up`,
  moveDown: (title: string): string => `Move ${title} down`,
  remove: (title: string): string => `Remove ${title}`,
  tidy: "Tidy",
  publish: "Publish this version",
  saidTitle: "Done",
  said: {
    started: "The report is started.",
    titled: "The title is changed.",
    added: "The block is on the report.",
    moved: "The block is moved.",
    removed: "The block is removed.",
    tidied: "The blocks are laid out again.",
    published: "This version is published and frozen. Reports viewers can read it in Reports, Published.",
  },
  errorTitle: "There is a problem",
  titleMissing: "Give the report a title",
  kindMissing: "Say which kind the block shows",
  viewNotFor: (source: string): string => (source === "item" ? "Choose a view a kind of item can take" : "Choose a view a kind of event can take"),
  sourceItems: [{ value: "event", text: "Kinds of event" }, { value: "item", text: "Kinds of item" }],
  viewItems: [
    { value: "count", text: "Count" }, { value: "table", text: "Table" }, { value: "breakdown", text: "Breakdown by a property", hint: "Kinds of item only" },
    { value: "over_time", text: "Over time, by week", hint: "Kinds of event only" }, { value: "day_hour", text: "By day and hour", hint: "Kinds of event only" },
    { value: "map", text: "On the map", hint: "Kinds of event only" },
  ],
  // refusals
  rightDoing: "read this case's reports",
  changeDoing: "change this case's reports",
  cannotChange: "Only an editor of this case can change its reports.",
  unreadable: "The reports could not be read just now. Nothing is shown. Try again in a few minutes.",
  writeFailed: "The change could not be made just now. Nothing has changed. Try again in a few minutes.",
  ended: "Your session has ended. Sign in again.",
  back: "Back to Home",
} as const;

export type Said = keyof typeof CANVAS_WORDS.said;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export interface ReportRow {
  id: string;
  title: string;
  blocks: number;
  version: number;
  published: boolean;
  by: string;
  day: string;
}

/** `ReportList`, strictly. */
export function reportsOf(body: unknown): ReportRow[] | undefined {
  if (!isObj(body) || !Array.isArray(body["reports"])) return undefined;
  const out: ReportRow[] = [];
  for (const r of body["reports"] as unknown[]) {
    if (!isObj(r) || !str(r["id"]) || !str(r["title"]) || !num(r["blocks"]) || !num(r["version"]) || typeof r["published"] !== "boolean" || !str(r["last_at"])) return undefined;
    out.push({ id: r["id"], title: r["title"], blocks: r["blocks"], version: r["version"], published: r["published"],
      by: str(r["last_by_name"]) ? r["last_by_name"] : "someone", day: formatDay(r["last_at"]) });
  }
  return out;
}

export interface BlockView {
  id: string;
  title: string;
  source: string;
  total: string | undefined;
  points: { label: string; value: string }[];
  rows: string[][];
  withheld: boolean;
  note: string | undefined;
  /** "The first 20 of N", said beside a table that draws fewer rows than it holds (rule 2; the F2/C4 review's S7). */
  cut: string | undefined;
  /** Its place on the grid, which Move up and Move down change. */
  place: { x: number; y: number; w: number; h: number };
}

export interface ReportRead {
  id: string;
  title: string;
  version: number;
  latest: number;
  line: string;
  blocks: BlockView[];
}

/** `ReportView`, strictly, its blocks in their order on the grid (top to bottom, then left to right). */
export function reportOf(body: unknown): ReportRead | undefined {
  if (!isObj(body) || !str(body["id"]) || !str(body["title"]) || !num(body["version"]) || !num(body["latest_version"]) || !str(body["marking"]))
    return undefined;
  if (!Array.isArray(body["blocks"]) || !Array.isArray(body["published"])) return undefined;
  const blocks: BlockView[] = [];
  for (const f of body["blocks"] as unknown[]) {
    if (!isObj(f) || !isObj(f["block"]) || !str(f["title"]) || typeof f["withheld"] !== "boolean") return undefined;
    const b = f["block"];
    if (!str(b["id"]) || !str(b["source"]) || !num(b["x"]) || !num(b["y"]) || !num(b["w"]) || !num(b["h"])) return undefined;
    const points = Array.isArray(f["points"]) ? (f["points"] as unknown[]).filter((p): p is Obj => isObj(p) && str(p["label"]) && num(p["value"])) : [];
    const rows = Array.isArray(f["rows"]) ? (f["rows"] as unknown[]).filter((r): r is string[] => Array.isArray(r) && r.every(str)) : [];
    const total = num(f["total"]) ? (b["source"] === "item" ? CANVAS_WORDS.items(f["total"]) : CANVAS_WORDS.events(f["total"])) : undefined;
    blocks.push({ id: b["id"], title: f["title"], source: b["source"], total, withheld: f["withheld"], note: str(f["note"]) ? f["note"] : undefined,
      cut: str(f["cut"]) ? f["cut"] : undefined,
      points: points.map((p) => ({ label: p["label"] as string, value: String(p["value"]) })), rows, place: { x: b["x"], y: b["y"], w: b["w"], h: b["h"] } });
  }
  blocks.sort((a, z) => a.place.y - z.place.y || a.place.x - z.place.x);
  const published = (body["published"] as unknown[]).filter(num);
  return {
    id: body["id"], title: body["title"], version: body["version"], latest: body["latest_version"],
    line: CANVAS_WORDS.line(body["version"], body["marking"], published.includes(body["version"])),
    blocks,
  };
}
