// The case map page's map (slice GG5b2; ADR-152 decisions 1, 3, 8 and 9; scenario MP's case-map rows), reworked in 0.7.5 batch 7 so the map
// library owns the camera (piece 2; R29, which reverses the ruling on slice GG5f that Sigma's graph layer replaces the map's own markers;
// R40): a page entry of the map module, built into the production bundle by `apps/pages/scripts/assets.mjs` under the `map` folder's
// allowance, and loaded by `views/case-map.njk` alone.
//
// It reads the places, the links among them and the places' own shapes (each by place index, never an id), the basemap's local source,
// the worker's address and its words from the page's data block, and asks the Conduit for nothing about them: the server read them once
// for the render. Before it draws, it checks the browser has WebGL 2 (without it the page says so in the map's place, and the tables stay
// whole), then reads the archive's first 127 bytes by range through the `/v1` forwarder: a 404 is a basemap not built, said in the page's
// own words (never the route's detail, which names a server path), and the header gives the archive's own centre for a view with no place.
//
// THE MAP. One MapLibre map, with its own handlers on: drag to move, scroll to zoom, the right button or Ctrl to turn and tilt, and its
// own keys (the arrows move, `+` and `-` zoom, Shift with an arrow turns or tilts). Over the restyled basemap (piece 1), the case's own
// layers (`caseLayers`): the places as symbols, each its type's shape in its type's colour; the links as lines; a place with a polygon as
// its shape, raised by its own height in 3D. The buttons do what the keys and the pointer do (dragging is never the only way): zoom in
// and out, turn left and right 15°, north up and flat, 3D (the buildings and the shapes raised, the map tilted to 60°) and fit to the
// places. On the focused map, `]` and `[` step to the next and the previous place, centre it and say its name in the live line.
//
// THE PARTS. Once the map has loaded, each part of the page that draws on it is given the map and the data block
// (`caseMapContext.ts`): the responsive map (piece 3), drawing a boundary (piece 4) and the trail (piece 5), each a file of its own.
//
// WHAT IT REPORTS, on the container (`#map`), read by the tests, never a timer: `data-map-state` (GG5b1's `watchReady`); after each move,
// `data-zoom`, `data-centre`, `data-bearing`, `data-pitch` and `data-3d`; once the map is idle after drawing, `data-drawn-places` (every
// place drawn, those inside a group included), `data-grouped-places` (batch 7, piece 3),
// `data-drawn-links`, `data-drawn-shapes` and `data-raised-shapes` (what MapLibre rendered of each layer, counted by place), then
// `data-layers-state="ready"`; and `data-key-lag-ms`, the time from a key on the map to the map's first move, the lag the page records.
//
// A failure keeps the tables and says why in place of the map; it never leaves a blank map. No inline style attribute and no markup
// written as a string (decision 3): text is set with `textContent`, and this module makes no CSSOM write of its own: the map's size and its
// least height are the stylesheet's (`packages/design/caseMap.css`, batch 7 piece 3) (MapLibre places its own layers by CSSOM).
import { Map as MapLibreMap } from "maplibre-gl";
import type { LngLatBoundsLike, MapGeoJSONFeature, StyleSpecification } from "maplibre-gl";

import { BASEMAP_SOURCE, BUILDINGS_3D_LAYER, BUILDINGS_FLAT_LAYER, GLYPH_SOURCE, archiveCentre, basemapLayers, boundsOf } from "./caseMapLogic.js";
import { BOUNDARY_SOURCE_ID, boundaryStyle } from "./boundaryLayer.js";
import { CLUSTERS_LAYER, LINKS_LAYER, PLACES_LAYER, SHAPES_3D_LAYER, SHAPES_LAYER, caseLayers, groupedPlaces, iconId, iconParts } from "./caseMapLayers.js";
import type { CaseMapContext, CaseMapData, CaseMapPart } from "./caseMapContext.js";
import { mountMapSideColumn } from "./map-side-column.js";
import { mountMapStrip } from "./caseMapStrip.js";
import { wireDraw } from "./caseMapDraw.js";
import { wireRespond } from "./caseMapRespond.js";
import { wireTrail } from "./caseMapTrail.js";
import { HEAT_SOURCE_ID, heatStyle } from "./heatLayer.js";
import { ERROR_VALUE, READY_ATTRIBUTE, READY_VALUE, prepareMap, watchReady } from "./index.js";

/** The parts drawn on the map once it has loaded, each a file of its own (batch 7, pieces 3 to 5). */
const PARTS: readonly CaseMapPart[] = [wireRespond, wireDraw, wireTrail];

/** The map's own readiness of its case layers, on the same container. */
const LAYERS_ATTRIBUTE = "data-layers-state";
/** GG5b2's fit: the places' box with this padding, never closer than this zoom. */
const FIT_PADDING = 48;
const FIT_MAX_ZOOM = 16;
/** A turn of the buttons, in degrees, as MapLibre's own Shift and arrow keys turn. */
const TURN_STEP = 15;
/** The tilt of 3D: MapLibre's own most is 60° by default (the sketch's 3D button tilts about 50°). */
const TILT_3D = 60;
/** An icon's size in CSS pixels, drawn at twice that for a sharp edge. */
const ICON_PX = 18;
const ICON_RATIO = 2;

const isPair = (p: unknown): boolean => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n));

function pageData(): CaseMapData | undefined {
  const block = document.getElementById("page-data");
  if (!block) return undefined;
  try {
    const data = JSON.parse(block.textContent ?? "") as CaseMapData;
    if (data.page !== "case-map" || !Array.isArray(data.places) || typeof data.worker !== "string") return undefined;
    const placed = (i: unknown): boolean => Number.isInteger(i) && (i as number) >= 0 && (i as number) < data.places.length;
    if (!Array.isArray(data.links) || !data.links.every((l) => placed(l.from) && placed(l.to))) return undefined;
    data.shapes = Array.isArray(data.shapes) ? data.shapes : [];
    if (!data.shapes.every((s) => placed(s.place) && Array.isArray(s.ring) && s.ring.length >= 4 && s.ring.every(isPair) && (s.height === null || typeof s.height === "number"))) return undefined;
    return data;
  } catch {
    return undefined;
  }
}

/** A token's value from the page's own stylesheet (`packages/design/tokens.css`, bundled into `pages.css`), read once a token, from the map
 * region itself: the map the person chose (B2 FE8, `data-basemap`) sets its own map tokens there. */
const tokens = new Map<string, string>();
function tokenValue(token: string): string {
  let value = tokens.get(token);
  if (value === undefined) {
    value = getComputedStyle(document.getElementById("case-map") ?? document.documentElement).getPropertyValue(`--${token}`).trim();
    tokens.set(token, value);
  }
  return value;
}

/** Whether this browser can draw with WebGL 2, which MapLibre 6 needs. */
function webgl2Available(): boolean {
  try {
    return document.createElement("canvas").getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

type Preflight = { header: Uint8Array } | { failed: "not-built" | "failed" };

async function preflight(source: string): Promise<Preflight> {
  let response: Response;
  try {
    response = await fetch(source, { headers: { Range: "bytes=0-126" }, credentials: "same-origin" });
  } catch {
    return { failed: "failed" };
  }
  if (response.status === 404) return { failed: "not-built" };
  if (response.status !== 206 && response.status !== 200) return { failed: "failed" };
  try {
    return { header: new Uint8Array(await response.arrayBuffer()).subarray(0, 127) };
  } catch {
    return { failed: "failed" };
  }
}

function say(status: HTMLElement, words: string, alert: boolean): void {
  status.textContent = words;
  if (alert) status.setAttribute("role", "alert");
  else status.removeAttribute("role");
}

function shows(data: CaseMapData, n: number): string {
  return n === 1 ? (data.words["mapShowsOne"] ?? "") : (data.words["mapShowsMany"] ?? "").replace("{n}", n.toLocaleString("en-GB"));
}

/** The basemap, then the heat and the boundary (batch 6), then the case's own shapes, links and places on top. */
function styleOf(data: CaseMapData, origin: string): StyleSpecification {
  const heat = heatStyle(data.heat, tokenValue);
  const boundary = boundaryStyle(data.boundary, tokenValue);
  const own = caseLayers(tokenValue, data);
  return {
    version: 8,
    glyphs: origin + GLYPH_SOURCE.glyphs,
    sources: {
      [BASEMAP_SOURCE]: { type: "vector", url: `pmtiles://${origin}${data.basemap}` },
      ...(heat ? { [HEAT_SOURCE_ID]: heat.source } : {}),
      ...(boundary ? { [BOUNDARY_SOURCE_ID]: boundary.source } : {}),
      ...own.sources,
    } as StyleSpecification["sources"],
    layers: [...basemapLayers(tokenValue, { labels: true }), ...(heat ? [heat.layer] : []), ...(boundary ? [boundary.layer] : []), ...own.layers] as StyleSpecification["layers"],
  };
}

/** A place icon, the type's shape in its colour with an edge, drawn on a 2D canvas: never a picture fetched from anywhere. */
function drawIcon(shape: string, fill: string, edge: string): ImageData | undefined {
  const size = ICON_PX * ICON_RATIO;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) return undefined;
  const c = size / 2;
  const r = size / 2 - 4;
  g.beginPath();
  if (shape === "square") g.rect(c - r * 0.85, c - r * 0.85, r * 1.7, r * 1.7);
  else if (shape === "diamond") {
    g.moveTo(c, c - r);
    g.lineTo(c + r, c);
    g.lineTo(c, c + r);
    g.lineTo(c - r, c);
    g.closePath();
  } else if (shape === "triangle") {
    g.moveTo(c, c - r);
    g.lineTo(c + r, c + r * 0.8);
    g.lineTo(c - r, c + r * 0.8);
    g.closePath();
  } else if (shape === "hexagon") {
    for (let k = 0; k < 6; k += 1) {
      const a = (Math.PI / 3) * k + Math.PI / 6;
      if (k === 0) g.moveTo(c + r * Math.cos(a), c + r * Math.sin(a));
      else g.lineTo(c + r * Math.cos(a), c + r * Math.sin(a));
    }
    g.closePath();
  } else if (shape === "page") {
    g.moveTo(c - r * 0.7, c - r);
    g.lineTo(c + r * 0.3, c - r);
    g.lineTo(c + r * 0.7, c - r * 0.6);
    g.lineTo(c + r * 0.7, c + r);
    g.lineTo(c - r * 0.7, c + r);
    g.closePath();
  } else if (shape === "pin") {
    g.arc(c, c - r * 0.25, r * 0.7, Math.PI * 0.85, Math.PI * 0.15);
    g.lineTo(c, c + r);
    g.closePath();
  } else g.arc(c, c, r * 0.8, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = edge;
  g.stroke();
  return g.getImageData(0, 0, size, size);
}

/** The number of distinct places (by their `i`) MapLibre rendered in a layer. */
function renderedPlaces(map: MapLibreMap, layer: string): number {
  if (!map.getLayer(layer)) return 0;
  const seen = new Set<number>();
  for (const f of map.queryRenderedFeatures({ layers: [layer] }) as MapGeoJSONFeature[]) seen.add(Number(f.properties["i"]));
  return seen.size;
}

/** The colour MapLibre painted at a place, read inside the frame it was drawn in (a WebGL canvas is cleared once shown). */
function paintedAt(map: MapLibreMap, lng: number, lat: number): string | undefined {
  const canvas = map.getCanvas();
  const at = map.project([lng, lat]);
  const scale = canvas.width / Math.max(1, canvas.clientWidth);
  const copy = document.createElement("canvas");
  copy.width = 1;
  copy.height = 1;
  const g = copy.getContext("2d");
  if (!g) return undefined;
  g.drawImage(canvas, Math.round(at.x * scale), Math.round(at.y * scale), 1, 1, 0, 0, 1, 1);
  const [r, gr, b, a] = g.getImageData(0, 0, 1, 1).data as unknown as [number, number, number, number];
  if (a === 0) return undefined;
  const two = (v: number): string => v.toString(16).padStart(2, "0");
  return "#" + two(r) + two(gr) + two(b);
}

function record(container: HTMLElement, map: MapLibreMap): void {
  const centre = map.getCenter();
  container.setAttribute("data-zoom", map.getZoom().toFixed(3));
  container.setAttribute("data-centre", `${Number(centre.lng.toFixed(5))},${Number(centre.lat.toFixed(5))}`);
  container.setAttribute("data-bearing", map.getBearing().toFixed(1));
  container.setAttribute("data-pitch", map.getPitch().toFixed(1));
}

function measure(container: HTMLElement, map: MapLibreMap): void {
  // Every place drawn, those inside a group included (batch 7, piece 3); the grouped ones also on their own.
  const grouped = groupedPlaces(map.getLayer(CLUSTERS_LAYER) && map.getLayoutProperty(CLUSTERS_LAYER, "visibility") !== "none" ? (map.queryRenderedFeatures({ layers: [CLUSTERS_LAYER] }) as MapGeoJSONFeature[]) : []);
  container.setAttribute("data-drawn-places", String(renderedPlaces(map, PLACES_LAYER) + grouped));
  container.setAttribute("data-grouped-places", String(grouped));
  container.setAttribute("data-drawn-links", String(renderedPlaces(map, LINKS_LAYER)));
  container.setAttribute("data-drawn-shapes", String(renderedPlaces(map, SHAPES_LAYER)));
  container.setAttribute("data-raised-shapes", String(map.getLayoutProperty(SHAPES_3D_LAYER, "visibility") === "visible" ? renderedPlaces(map, SHAPES_3D_LAYER) : 0));
}

/** The box of every place and every point of every shape, or none. */
function boxOf(data: CaseMapData): LngLatBoundsLike | undefined {
  const points = [...data.places, ...data.shapes.flatMap((s) => s.ring.map(([lng, lat]) => ({ lat, lng })))];
  return boundsOf(points);
}

/** 3D on or off: the buildings and the shapes raised and the map tilted, or flat again. */
function setThreeD(map: MapLibreMap, container: HTMLElement, button: HTMLButtonElement | null, on: boolean): void {
  map.setLayoutProperty(BUILDINGS_3D_LAYER, "visibility", on ? "visible" : "none");
  map.setLayoutProperty(BUILDINGS_FLAT_LAYER, "visibility", on ? "none" : "visible");
  map.setLayoutProperty(SHAPES_3D_LAYER, "visibility", on ? "visible" : "none");
  container.setAttribute("data-3d", on ? "on" : "off");
  button?.setAttribute("aria-pressed", String(on));
}

function draw(region: HTMLElement, container: HTMLElement, status: HTMLElement, data: CaseMapData, style: StyleSpecification, archive: { lng: number; lat: number; zoom: number } | undefined): void {
  const map = new MapLibreMap({ container, style, attributionControl: false, maxPitch: TILT_3D });
  watchReady(container, map);
  const canvas = map.getCanvas();
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", data.words["mapLabel"] ?? "");
  // Each place icon, drawn before any tile is laid out (batch 7, piece 3): with the places source grouped, tiles laid out at the same
  // time asked for a missing icon together and only the first was given it, so places in the other tiles lost their icon. The event stays
  // for any icon not known here.
  const addIcon = (id: string): void => {
    const parts = iconParts(id);
    if (!parts || map.hasImage(id)) return;
    const image = drawIcon(parts.shape, tokenValue(parts.colour), tokenValue("map-place-edge"));
    if (image) map.addImage(id, image, { pixelRatio: ICON_RATIO });
  };
  for (const id of new Set(data.places.map((p) => iconId(p.shape, p.colour)))) addIcon(id);
  map.on("styleimagemissing", (event: { id: string }) => addIcon(event.id));
  const said = document.getElementById("case-map-place");
  const box = boxOf(data);
  const fit = (animate: boolean): void => {
    if (data.centre) map.jumpTo({ center: [data.centre.lng, data.centre.lat], zoom: data.centre.zoom });
    else if (box) map.fitBounds(box, { padding: FIT_PADDING, maxZoom: FIT_MAX_ZOOM, duration: animate ? 300 : 0 });
    else if (archive) map.jumpTo({ center: [archive.lng, archive.lat], zoom: archive.zoom });
  };
  const threeD = region.querySelector<HTMLButtonElement>('button[data-action="three-d"]');
  let on3d = false;
  // Where the buttons are taking the map: a second press during a move steps on from where the first is going, not from where the map
  // happens to be in the middle of it (two presses of Zoom in are two zooms).
  let goal: { zoom: number; bearing: number } | undefined;
  const goalOf = (): { zoom: number; bearing: number } => goal ?? { zoom: map.getZoom(), bearing: map.getBearing() };
  map.on("moveend", () => {
    if (!map.isMoving()) goal = undefined;
  });
  for (const button of region.querySelectorAll<HTMLButtonElement>("button[data-action]")) {
    button.addEventListener("click", () => {
      const action = button.dataset["action"];
      const at = goalOf();
      if (action === "zoom-in" || action === "zoom-out") {
        goal = { ...at, zoom: at.zoom + (action === "zoom-in" ? 1 : -1) };
        map.zoomTo(goal.zoom, { duration: 200 });
      } else if (action === "turn-left" || action === "turn-right") {
        goal = { ...at, bearing: at.bearing + (action === "turn-right" ? TURN_STEP : -TURN_STEP) };
        map.rotateTo(goal.bearing, { duration: 200 });
      }
      else if (action === "north-up") {
        on3d = false;
        setThreeD(map, container, threeD, false);
        map.easeTo({ bearing: 0, pitch: 0, duration: 300 });
      } else if (action === "three-d") {
        on3d = !on3d;
        setThreeD(map, container, threeD, on3d);
        map.easeTo({ pitch: on3d ? TILT_3D : 0, duration: 400 });
      } else if (action === "fit") fit(true);
    });
  }
  // `]` and `[` step from place to place; MapLibre's own keyboard handler does the arrows, `+`, `-` and Shift with an arrow.
  let at = -1;
  let keyAt = 0;
  canvas.addEventListener("keydown", () => (keyAt = performance.now()), { capture: true });
  canvas.addEventListener("keydown", (event: KeyboardEvent) => {
    if ((event.key !== "]" && event.key !== "[") || data.places.length === 0) return;
    const n = data.places.length;
    at = event.key === "]" ? (at + 1) % n : (at - 1 + n) % n;
    const place = data.places[at];
    if (!place) return;
    map.easeTo({ center: [place.lng, place.lat], duration: 200 });
    if (said) said.textContent = place.name;
    event.preventDefault();
  });
  map.on("move", () => {
    if (keyAt === 0) return;
    container.setAttribute("data-key-lag-ms", (performance.now() - keyAt).toFixed(1));
    keyAt = 0;
  });
  map.on("moveend", () => record(container, map));
  container.setAttribute("data-3d", "off");
  map.once("load", () => {
    // PV-MAP item 5 and its review's S2: the key and layers, in the side panel, are shown once there is a map for them to act on.
    const side = document.getElementById("case-map-side");
    if (side) side.hidden = false;
    fit(false);
    const context: CaseMapContext = { map, data, region, container, said, token: tokenValue, fit };
    for (const part of PARTS) part(context);
    map.once("idle", () => {
      record(container, map);
      measure(container, map);
      container.setAttribute(LAYERS_ATTRIBUTE, READY_VALUE);
      say(status, shows(data, data.places.length), false);
      // The colour painted at the first place, for the colour test (MP30), read inside the next frame.
      const first = data.places[0];
      if (first) {
        map.once("render", () => {
          const painted = paintedAt(map, first.lng, first.lat);
          if (painted) container.setAttribute("data-place-colours", painted);
        });
        map.triggerRepaint();
      }
      // Each later move is measured again once the map is idle, so a test reads what is drawn after a zoom, a turn or 3D.
      map.on("idle", () => measure(container, map));
    });
  });
  const watch = new MutationObserver(() => {
    if (container.getAttribute(READY_ATTRIBUTE) === ERROR_VALUE) {
      say(status, data.words["mapFailed"] ?? "", true);
      watch.disconnect();
    } else if (container.getAttribute(READY_ATTRIBUTE) === READY_VALUE) watch.disconnect();
  });
  watch.observe(container, { attributes: true, attributeFilter: [READY_ATTRIBUTE] });
}

async function start(): Promise<void> {
  // F04c: the date strip's drag across its bars, whether or not a map can be drawn.
  mountMapStrip();
  const data = pageData();
  const region = document.getElementById("case-map");
  const container = document.getElementById("map");
  const status = document.getElementById("case-map-status");
  if (!data || !region || !container || !status) return;
  // F04b (review): the map is shown, and the layout leaves the page's column for the two-column one, only once it is known drawable. Until
  // the preflight has answered, the map and its buttons stay hidden (the server draws them shown), so a basemap not built never shows a
  // full-width layout for a moment and then jumps back.
  const controls = region.querySelector<HTMLElement>(".case-map__controls");
  container.hidden = true;
  if (controls) controls.hidden = true;
  region.hidden = false;
  // PV-MAP review S2: where no map is drawn (no WebGL 2, no basemap, a basemap that cannot be read, a failure), the camera's buttons act
  // on nothing, so they go with the map; the key and layers are shown only once the map has loaded (`draw`).
  const noMap = (): void => {
    container.hidden = true;
    if (controls) controls.hidden = true;
  };
  if (!webgl2Available()) {
    noMap();
    say(status, data.words["noWebgl"] ?? "", true);
    return;
  }
  if (data.basemap === null) {
    noMap();
    say(status, data.words["noBasemap"] ?? "", true);
    return;
  }
  const checked = await preflight(data.basemap);
  if ("failed" in checked) {
    noMap();
    container.setAttribute(READY_ATTRIBUTE, checked.failed === "not-built" ? "not-built" : ERROR_VALUE);
    say(status, checked.failed === "not-built" ? (data.words["basemapNotBuilt"] ?? "") : (data.words["mapFailed"] ?? ""), true);
    return;
  }
  container.hidden = false;
  if (controls) controls.hidden = false;
  // 0.7.5 N2 (R243): the side column's Narrow and Hide, and Show over the map, once a map is drawn.
  mountMapSideColumn();
  try {
    const style = prepareMap(styleOf(data, window.location.origin), { workerUrl: data.worker }) as StyleSpecification;
    draw(region, container, status, data, style, archiveCentre(checked.header));
  } catch {
    noMap();
    say(status, data.words["mapFailed"] ?? "", true);
  }
}

void start();
