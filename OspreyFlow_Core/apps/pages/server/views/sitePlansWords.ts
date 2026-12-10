/**
 * The site plans page's words and the views it is drawn from (slice GG5e1; FUNCTIONS row `site-plans`; scenario MP49 to MP65). Nothing
 * here is a call or a right: a word, or a function from what was typed or answered to what the template draws.
 *
 * **The four points.** A plan is calibrated corner by corner, in `CORNERS`' order (top left, top right, bottom right, bottom left: the
 * order `ControlPointRecord`s are stored in, `services/api/sites.py`), so the order sent is the corners', never the order a reader
 * happened to click. Each step's pixel is read by `pixelOf`: typed number fields first, then the picture button's `pick.x`/`pick.y` (a
 * keyboard press on an image button sends 0, 0, so typed fields win). The map position is "latitude, longitude" (`whereOf`). After the
 * fourth, `formsASimpleQuadrilateral` (`glass-shared`, the workspace's own check, I11) must hold, or the page refuses in words: the
 * Conduit stores any four points.
 *
 * The page shows a site by its label, never its id: no site id is in the page's text (an id travels only in a form's hidden field or a
 * link's address). Plain words, British English.
 */
import { formsASimpleQuadrilateral, planBearing } from "@ospreyflow/glass-shared";

/** The page's own keyboard actions (rule 13), each proved by `test/govuk/keyboard/sites.spec.ts`. A list of the page service's own, not a
 * `glass-shared` registry: every registry there must be proved by a workspace keyboard spec, and the workspace has no route for these. */
export const SITE_PLAN_ACTIONS = [
  // B2 FE8 (the final prototype's `mapx`): Add a site's four steps, and Choose a map.
  "name-a-site-by-keyboard",
  "upload-a-site-plan-by-keyboard",
  "place-the-points-by-keyboard",
  "place-the-corners-for-me-by-keyboard",
  "check-the-fit-by-keyboard",
  "choose-the-points-again-by-keyboard",
  "save-the-site-by-keyboard",
  "choose-a-map-by-keyboard",
  "draw-the-grid-by-keyboard",
  // SITE-STEP2 (ADR-010 Amendment 3): step 2's page of a PDF, and step 4 of a plan placed from its own coordinates.
  "choose-a-pdf-page-by-keyboard",
  "save-a-site-placed-from-its-file-by-keyboard",
  // GG5e2: the map's turn and tilt.
  "turn-to-the-plan-by-keyboard",
  "north-up-by-keyboard",
  "turn-left-and-right-by-keyboard",
  "tilt-by-keyboard",
] as const;

export const CORNERS = ["top-left", "top-right", "bottom-right", "bottom-left"] as const;
export type Corner = (typeof CORNERS)[number];

/** The most rows and columns a grid may have, here (the route has no bound). */
export const GRID_MAX = 50;

export const SITE_WORDS = {
  listTitle: "Site plans",
  listLede: "Pictures of a site, placed on the map by four points, with a grid whose cells are places in this case.",
  listUnavailable: "This service does not list a case's site plans yet. A site plan's page is reached from the address it was given when it was uploaded.",
  noSites: "This case has no site plan yet.",
  listFailed: "This case's site plans could not be read just now.",
  // A site plan's own page needs the right to investigate (its route's gate): which, and whom to ask (REQ-044; the sweep, B8S1).
  siteNeedsRight: (right: string): string => `You need the right “${right}” to open this site plan. Ask an administrator to give you the right, then try again.`,
  uploadHeading: "Upload a site plan",
  labelField: "Name",
  fileField: "Picture (PNG or JPEG)",
  uploadButton: "Upload",
  noLabel: "Give the site plan a name.",
  noFile: "Choose the picture to upload.",
  markingField: "Marking",
  noMarking: "Choose the site plan's marking.",
  markingTooHigh: "That marking is above your clearance or this case's highest marking, so the site plan was not uploaded. Nothing was saved.",
  markingAboveDeployment: "That marking is above the highest this deployment may hold, so the site plan was not uploaded. Nothing was saved.",
  markingsFailed:"A site plan cannot be uploaded just now: this deployment's markings could not be read.",
  onlyPicture: "Only a PNG or JPEG picture can be a site plan.",
  tooLarge: (bytes: number): string => `The picture is too large: a site plan is at most ${(bytes / (1024 * 1024)).toLocaleString("en-GB", { maximumFractionDigits: 2 })} MB.`,
  tooMany: "Upload one picture at a time.",
  // ADR-112 Amendment 11: Add site plans, not Edit graph, adds and pins a site plan.
  noRight: "You need the right “Add site plans” to add a site plan.",
  notEditor: "You may not change this case's site plans: it needs the case's Editor level.",
  uploadFailed: "The site plan could not be uploaded just now. Nothing was saved. Try again in a few minutes.",
  title: (label: string): string => `Site plan: ${label}`,
  /** A plan's alt names the site (the owner's condition for 0.7.5): with the file store hung it is all a person gets. */
  pictureAlt: (label: string): string => (label.trim() === "" ? "The plan of a site with no name, as uploaded" : `The site plan ${label}, as uploaded`),
  mapLabel: "The site plan over the map",
  gridLabel: "The site plan with its grid drawn over it",
  drawing: "Drawing the map…",
  mapFailed: "The map could not be drawn just now. The picture and its points are below.",
  cornerName: { "top-left": "Top left", "top-right": "Top right", "bottom-right": "Bottom right", "bottom-left": "Bottom left" } as Record<Corner, string>,
  pointsCaption: "The plan's four points",
  pointsHeaders: { corner: "Corner", across: "Across (pixels)", down: "Down (pixels)", where: "Where on the map" },
  notCalibrated: "This plan has no points yet, so it is not on the map.",
  pointsHeading: "Place the four points",
  pointStep: (n: number, corner: Corner): string => `Point ${n} of 4: the plan's ${SITE_WORDS.cornerName[corner].toLowerCase()} corner`,
  pickHint: "Find the corner on the picture above, then type its pixel below: across from the left, down from the top.",
  pixelX: "Across, in pixels from the left",
  pixelY: "Down, in pixels from the top",
  where: "Where it is on the map: latitude, longitude",
  whereHint: "For example 51.5072, -0.1276.",
  next: "Next point",
  save: "Save the four points",
  badPixel: (w: number, h: number): string => `The point must be on the picture: across from 0 to ${w}, down from 0 to ${h}.`,
  badWhere: "Give the map position as latitude, longitude, for example 51.5072, -0.1276.",
  crossed: "These four points cross over each other, so the plan would be drawn twisted. Place them again, corner by corner, starting at the top left.",
  pointsSaved: "The four points are saved. The plan is drawn over the map.",
  pointsRefused: "The points could not be saved for this plan: read the plan again.",
  gridHeading: "Draw the grid",
  rows: "Rows",
  cols: "Columns",
  draw: "Draw the grid",
  gridBounds: `Rows and columns are each a whole number from 1 to ${GRID_MAX}.`,
  gridDrawn: "The grid is drawn: its cells are places in this case.",
  needsPoints: "Place the four points before drawing a grid.",
  changeFailed: "The site plan could not be changed just now. Nothing was changed. Try again in a few minutes.",
  // GG5e2: the map's turn and tilt (spec/02 §3.5, rotation and pitch).
  turnGroup: "Turn and tilt the map",
  turnToPlan: "Turn to the plan",
  northUp: "North up",
  turnLeft: "Turn left 15°",
  turnRight: "Turn right 15°",
  tilt30: "Tilt 30°",
  tilt60: "Tilt 60°",
  flat: "Flat",
  mirrored: "This plan's points were placed in mirror order, so its top cannot be found: place them again.",
  badTurn: "That turn or tilt is not one the map can show, so the map is shown north up and flat.",
  toList: "Back to this case's site plans",
  toCase: "Back to this case",
  back: "Back to Home",
} as const;

/** A step's pixel: the typed fields when both are given, else the picture button's; `undefined` when neither is a number. */
export function pixelOf(fields: Readonly<Record<string, string>>): { px: number; py: number } | undefined {
  const number = (value: string | undefined): number | undefined => (value !== undefined && /^\d{1,5}(\.\d+)?$/.test(value.trim()) ? Number(value.trim()) : undefined);
  const typed = { px: number(fields["px"]), py: number(fields["py"]) };
  if (typed.px !== undefined && typed.py !== undefined) return { px: typed.px, py: typed.py };
  const picked = { px: number(fields["pick.x"]), py: number(fields["pick.y"]) };
  if (picked.px !== undefined && picked.py !== undefined) return { px: picked.px, py: picked.py };
  return undefined;
}

/** "latitude, longitude", each in range; `undefined` for anything else. */
export function whereOf(value: string | undefined): { lat: number; lon: number } | undefined {
  const match = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(value ?? "");
  if (!match) return undefined;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : undefined;
}

export interface PointRecord {
  px: number;
  py: number;
  lon: number;
  lat: number;
}

/** An earlier step's point, carried in the form as "px;py;lat;lon". */
export function carriedOf(value: string | undefined, width: number, height: number): PointRecord | undefined {
  const parts = (value ?? "").split(";");
  if (parts.length !== 4 || !parts.every((p) => /^-?\d{1,5}(\.\d+)?$/.test(p))) return undefined;
  const [px, py, lat, lon] = parts.map(Number) as [number, number, number, number];
  if (px > width || py > height || Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
  return { px, py, lon, lat };
}

/** The four points in the corners' order, if they form a plan that is not crossed. */
export function simplePlan(points: readonly PointRecord[]): boolean {
  return formsASimpleQuadrilateral(points.map(({ lon, lat }) => ({ lon, lat })));
}

/** A grid size field: a whole number from 1 to `GRID_MAX`, or `undefined`. */
export function gridSizeOf(value: string | undefined): number | undefined {
  if (value === undefined || !/^[1-9]\d?$/.test(value.trim())) return undefined;
  const n = Number(value.trim());
  return n <= GRID_MAX ? n : undefined;
}

export interface SiteRead {
  id: string;
  label: string;
  width: number;
  height: number;
  points: PointRecord[] | null;
  rows: number | null;
  cols: number | null;
  /** C-0137b: the held PDF's pages while its page is to choose (no picture yet); `null` once it is drawn. */
  pages: { page: number; title: string | null }[] | null;
}

/** `Site` (`services/api/sites.py`), read strictly for the case asked; `undefined` when it is not one. */
export function readSite(body: unknown, caseId: string): SiteRead | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const s = body as Record<string, unknown>;
  if (typeof s["id"] !== "string" || s["investigation_id"] !== caseId || typeof s["label"] !== "string") return undefined;
  const width = s["image_width_px"];
  const height = s["image_height_px"];
  // C-0137b: a site waiting for its plan's page has its pages and no picture yet (its size nought).
  let pages: SiteRead["pages"] = null;
  if (s["plan_pages"] !== null && s["plan_pages"] !== undefined) {
    const raw = s["plan_pages"];
    if (!Array.isArray(raw) || raw.length < 2) return undefined;
    pages = [];
    for (const p of raw as unknown[]) {
      const q = p as Record<string, unknown> | null;
      if (q === null || typeof q !== "object" || !Number.isInteger(q["page"]) || (q["title"] !== null && q["title"] !== undefined && typeof q["title"] !== "string")) return undefined;
      pages.push({ page: q["page"] as number, title: typeof q["title"] === "string" ? q["title"] : null });
    }
    return { id: s["id"], label: s["label"], width: 0, height: 0, points: null, rows: null, cols: null, pages };
  }
  if (typeof width !== "number" || typeof height !== "number" || width < 1 || height < 1) return undefined;
  let points: PointRecord[] | null = null;
  if (s["control_points"] !== null && s["control_points"] !== undefined) {
    const raw = s["control_points"];
    if (!Array.isArray(raw) || raw.length !== 4) return undefined;
    points = [];
    for (const p of raw as unknown[]) {
      const q = p as Record<string, unknown>;
      if (typeof q !== "object" || q === null || !["px", "py", "lon", "lat"].every((k) => typeof q[k] === "number")) return undefined;
      points.push({ px: q["px"] as number, py: q["py"] as number, lon: q["lon"] as number, lat: q["lat"] as number });
    }
  }
  const rows = s["grid_rows"] ?? null;
  const cols = s["grid_cols"] ?? null;
  if ((rows !== null && typeof rows !== "number") || (cols !== null && typeof cols !== "number")) return undefined;
  return { id: s["id"], label: s["label"], width, height, points, rows: rows as number | null, cols: cols as number | null, pages: null };
}

/** The grid's lines over the picture, in its own pixels (the bilinear map takes the picture's rectangle to the plan's four points, so
 * its grid is the picture's even one): `rows + 1` across and `cols + 1` down. */
export function gridLines(width: number, height: number, rows: number, cols: number): { x1: number; y1: number; x2: number; y2: number }[] {
  const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let r = 0; r <= rows; r += 1) lines.push({ x1: 0, y1: (height * r) / rows, x2: width, y2: (height * r) / rows });
  for (let c = 0; c <= cols; c += 1) lines.push({ x1: (width * c) / cols, y1: 0, x2: (width * c) / cols, y2: height });
  return lines;
}

/** The sentence of a plan's bearing, said with scripts off (GG5e2): "The top of this plan points 135° east of north." */
export function bearingSentence(bearing: number): string {
  if (bearing === 0) return "The top of this plan points north.";
  if (bearing === 180) return "The top of this plan points south.";
  return bearing < 180 ? `The top of this plan points ${bearing}° east of north.` : `The top of this plan points ${360 - bearing}° west of north.`;
}

/** The plan's bearing from its four points: `{ bearing }`, or "mirrored" for a plan placed in mirror order. */
export function bearingOf(points: readonly PointRecord[]): { bearing: number } | "mirrored" {
  return planBearing(points.map(({ lon, lat }) => ({ lon, lat }))) ?? "mirrored";
}

/** The address's `bearing` (0 to 359) and `pitch` (0 to 60), each a whole number; `undefined` when either is given and is not one. */
export function turnOf(bearing: unknown, pitch: unknown): { bearing: number; pitch: number } | undefined {
  const read = (value: unknown, most: number): number | undefined => {
    if (value === undefined) return 0;
    if (typeof value !== "string" || !/^\d{1,3}$/.test(value)) return undefined;
    const n = Number(value);
    return n <= most ? n : undefined;
  };
  const b = read(bearing, 359);
  const p = read(pitch, 60);
  return b === undefined || p === undefined ? undefined : { bearing: b, pitch: p };
}
