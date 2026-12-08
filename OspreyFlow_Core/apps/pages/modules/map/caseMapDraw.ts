// The case map's piece 4 (0.7.5 batch 7; R31; the owner's ruling of 3 December, item 4: "The boundary can be drawn on the map with the
// pointer. The typed form stays."): drawing a boundary on the map. Wired once by `case-map.page.ts` after the map's `load`.
//
// "Draw on the map" (a grey button in the map region, shown only once the map is drawn: with scripts off it would do nothing) starts
// drawing: each press on the map adds a corner, drawn as a point and joined to the one before by a broken line, and the live line says
// how many so far. A press is placed by MapLibre's own `unproject` of the press's point, so a turned or tilted map still puts the corner
// where the person pressed; never by arithmetic of this module's own. Drawing never needs a pointer (rule 13): starting puts the focus on
// the map, where the arrows move it and Space adds a corner at its centre (`getCenter`), as "Add a corner at the centre" does. Enter, a
// double press or "Finish" finishes; Esc or "Cancel" cancels; "Undo the last corner" removes one. Fewer than three different corners is
// said in words, and drawing goes on.
//
// Finishing writes the corners into batch 6's typed form ("latitude, longitude", one to a line, 6 decimal places) and sends that same GET
// form, so the server counts a drawn boundary exactly as a typed one (no second code path, no Conduit call: MB6). It also adds a drawn
// boundary's light fill under its line (`boundaryFillStyle`).
//
// WHAT IT REPORTS, on the container (`#map`), for the tests: `data-drawing` ("on" or "off"), `data-draw-corners` (how many so far) and
// `data-boundary-fill` ("on" once the fill is added). Text is set with `textContent`; no markup is written as a string; colours are tokens.
import type { GeoJSONSource, LayerSpecification, MapMouseEvent, SourceSpecification } from "maplibre-gl";

import { BOUNDARY_FILL_SOURCE_ID, BOUNDARY_LAYER_ID, boundaryFillStyle } from "./boundaryLayer.js";
import type { CaseMapContext } from "./caseMapContext.js";

export type Corner = { lng: number; lat: number };

export const DRAW_SOURCE = "case-map-draw";
export const DRAW_LINE_LAYER = "case-map-draw-line";
export const DRAW_POINTS_LAYER = "case-map-draw-points";
/** The places written: 6 decimal places is about 10 cm, plenty for a boundary. */
const PLACES = 6;
/** A double press's second press lands within this many pixels of its first: the same corner, not a new one. */
const SAME_PRESS_PX = 4;

const fixed = (value: number): string => value.toFixed(PLACES);

/** The corners as the typed form takes them: "latitude, longitude", one to a line. */
export function cornersText(corners: readonly Corner[]): string {
  return corners.map((c) => `${fixed(c.lat)}, ${fixed(c.lng)}`).join("\n");
}

/** How many different corners there are, at the precision written (the typed form's reader counts the same way). */
export function distinctCount(corners: readonly Corner[]): number {
  return new Set(corners.map((c) => `${fixed(c.lat)},${fixed(c.lng)}`)).size;
}

/** A module word with its count. */
export function said(template: string, n: number): string {
  return template.replace("{n}", String(n));
}

type Feature = { type: "Feature"; properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } };

/** The corners as points, and, from two corners on, the broken line joining them in order. */
export function drawData(corners: readonly Corner[]): { type: "FeatureCollection"; features: Feature[] } {
  const points: Feature[] = corners.map((c, i) => ({ type: "Feature", properties: { i }, geometry: { type: "Point", coordinates: [c.lng, c.lat] } }));
  const line: Feature[] = corners.length >= 2 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: corners.map((c) => [c.lng, c.lat]) } }] : [];
  return { type: "FeatureCollection", features: [...points, ...line] };
}

/** The drawing's two layers: the broken line, then the corners over it. */
export function drawLayers(token: (name: string) => string): { id: string; type: string; source: string; filter?: unknown; paint: Record<string, unknown> }[] {
  return [
    { id: DRAW_LINE_LAYER, type: "line", source: DRAW_SOURCE, filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": token("border-strong"), "line-width": 2, "line-dasharray": [2, 2] } },
    {
      id: DRAW_POINTS_LAYER,
      type: "circle",
      source: DRAW_SOURCE,
      filter: ["==", ["geometry-type"], "Point"],
      paint: { "circle-radius": 6, "circle-color": token("border-strong"), "circle-stroke-color": token("surface-panel"), "circle-stroke-width": 2 },
    },
  ];
}

/** Where a drawing is written (RULE-ED part 4: a rule's area page writes its own corners box, and is sent by the person, not at once). The
 * case map's, by default. */
export interface DrawTarget {
  formId: string;
  fieldId: string;
  /** Whether finishing sends the form at once (the case map's boundary), or leaves it for the person to send (a rule's area). */
  submit: boolean;
}

const CASE_MAP_TARGET: DrawTarget = { formId: "case-map-boundary-form", fieldId: "case-map-boundary", submit: true };

export function wireDraw(context: CaseMapContext, target: DrawTarget = CASE_MAP_TARGET): void {
  const { map, data, region, container, said: line, token } = context;
  // A drawn boundary's light fill, under its line (batch 6 draws only the line).
  const fill = boundaryFillStyle(data.boundary, token);
  if (fill && map.getLayer(BOUNDARY_LAYER_ID)) {
    map.addSource(BOUNDARY_FILL_SOURCE_ID, fill.source as SourceSpecification);
    map.addLayer(fill.layer as LayerSpecification, BOUNDARY_LAYER_ID);
    container.setAttribute("data-boundary-fill", "on");
  }
  const part = data["draw"] as { words?: Record<string, string> } | undefined;
  const words = part?.words;
  // In the map's side panel since PV-MAP item 5, beside the map rather than inside its region (B4); the form and field are the drawing's
  // target's, the case map's boundary or the rule editor's area (RULE-ED part 4).
  const group = document.getElementById("case-map-draw");
  const controls = document.getElementById("case-map-draw-controls");
  const form = document.getElementById(target.formId);
  const field = document.getElementById(target.fieldId);
  if (!words || !group || !controls || !(form instanceof HTMLFormElement) || !(field instanceof HTMLTextAreaElement)) return;
  const button = (name: string): HTMLButtonElement | null => group.querySelector<HTMLButtonElement>(`button[data-draw="${name}"]`);
  const start = button("start");
  const max = Number(words["max"] ?? "50");

  map.addSource(DRAW_SOURCE, { type: "geojson", data: drawData([]) } as SourceSpecification);
  for (const layer of drawLayers(token)) map.addLayer(layer as LayerSpecification);
  const canvas = map.getCanvas();

  let drawing = false;
  let corners: Corner[] = [];
  const say = (text: string): void => {
    if (line) line.textContent = text;
  };
  const show = (): void => {
    (map.getSource(DRAW_SOURCE) as GeoJSONSource | undefined)?.setData(drawData(corners) as Parameters<GeoJSONSource["setData"]>[0]);
    container.setAttribute("data-draw-corners", String(corners.length));
  };
  const setDrawing = (on: boolean): void => {
    drawing = on;
    controls.hidden = !on;
    start?.setAttribute("aria-pressed", String(on));
    container.setAttribute("data-drawing", on ? "on" : "off");
    // A double press finishes the drawing, so it must not zoom the map while drawing.
    if (on) map.doubleClickZoom.disable();
    else map.doubleClickZoom.enable();
  };
  const add = (at: { lng: number; lat: number }): void => {
    if (corners.length >= max) return say(words["tooMany"] ?? "");
    corners.push({ lng: at.lng, lat: at.lat });
    show();
    say(said(words["drawing"] ?? "", corners.length));
  };
  const finish = (): void => {
    if (distinctCount(corners) < 3) return say(said(words["tooFew"] ?? "", corners.length));
    field.value = cornersText(corners);
    say(said(words["finished"] ?? "", corners.length));
    setDrawing(false);
    if (target.submit) form.requestSubmit();
    else field.focus();
  };
  const cancel = (): void => {
    corners = [];
    show();
    setDrawing(false);
    say(words["cancelled"] ?? "");
    start?.focus();
  };

  start?.addEventListener("click", () => {
    corners = [];
    show();
    setDrawing(true);
    say(said(words["drawing"] ?? "", 0));
    canvas.focus();
  });
  button("add-centre")?.addEventListener("click", () => {
    if (drawing) add(map.getCenter().wrap());
  });
  button("undo")?.addEventListener("click", () => {
    if (!drawing) return;
    corners.pop();
    show();
    say(said(words["undone"] ?? "", corners.length));
  });
  button("finish")?.addEventListener("click", () => {
    if (drawing) finish();
  });
  button("cancel")?.addEventListener("click", () => {
    if (drawing) cancel();
  });

  // A press on the map: MapLibre's own `unproject` of the press's point, right on a turned or tilted map.
  map.on("click", (event: MapMouseEvent) => {
    if (drawing) add(map.unproject(event.point).wrap());
  });
  // A double press: its two presses have each added a corner at the same spot, so the second is dropped, then the drawing finishes.
  map.on("dblclick", (event: MapMouseEvent) => {
    if (!drawing) return;
    event.preventDefault();
    const last = corners[corners.length - 1];
    const before = corners[corners.length - 2];
    if (last && before) {
      const a = map.project([last.lng, last.lat]);
      const b = map.project([before.lng, before.lat]);
      if (a.dist(b) <= SAME_PRESS_PX) corners.pop();
    }
    show();
    finish();
  });
  // On the focused map: Space adds a corner at the centre, Enter finishes, Esc cancels. The arrows stay MapLibre's own, to move the map.
  canvas.addEventListener("keydown", (event: KeyboardEvent) => {
    if (!drawing) return;
    if (event.key === " ") add(map.getCenter().wrap());
    else if (event.key === "Enter") finish();
    else if (event.key === "Escape") cancel();
    else return;
    event.preventDefault();
  });
  container.setAttribute("data-drawing", "off");
  container.setAttribute("data-draw-corners", "0");
  group.hidden = false;
}
