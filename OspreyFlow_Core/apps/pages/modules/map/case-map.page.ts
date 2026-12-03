// The case map page's map (slice GG5b2; ADR-152 decisions 1, 3, 8 and 9; scenario MP's case-map rows), with the view's graph drawn
// over it (slice GG5f; scenario MP77 to MP91): a page entry of the map module, built into the production bundle by `apps/pages/scripts/assets.mjs`
// under the `map` folder's allowance (`maplibre-gl`, `sigma` and `@sigma/layer-maplibre`, by package name), and loaded by
// `tree-govuk/case-map.njk` alone.
//
// It reads the places, the links among them (by place index), the basemap's local source, the worker's address and its words from the
// page's data block, and asks the Conduit for nothing about them: the server read them once for the render. Before it draws, it checks
// the browser has WebGL 2 (both libraries need it; without it the page says so in the map's place, and the tables stay whole), then
// reads the archive's first 127 bytes by range through the `/v1` forwarder, as the workspace's preflight does
// (`apps/workspace/src/map/basemapAvailability.ts`): a 404 is a basemap not built, said in the page's own words (never the route's
// detail, which names a server path), and the header gives the archive's own centre for a view with no place.
//
// THE GRAPH OVER THE MAP (GG5f; the owner's (a) to its question 1: the graph replaces GG5b's circles). Sigma 4 draws the places as
// nodes and the links between two places as edges, and `@sigma/layer-maplibre` 4.0.1 binds MapLibre beneath it, in the same
// projection: the layer makes the map itself (non-interactive: Sigma's camera moves both), from the style this module gives it (the
// basemap alone, so the package's default style address is never asked for, I3). Sigma is given `MAP_SIGMA_SETTINGS`, the one set
// (I11), in `options.settings`, where Sigma 4 reads them. WS4b's two lessons are kept: a node's size is the screen's, unscaled by the
// layer's tiny camera ratio, and Sigma draws once more after the map's `load`, since the layer follows Sigma's camera only from then.
// Each node is coloured by its type's token and each link by `--border-strong`, read from the page's own stylesheet.
//
// The camera is placed at the map's `load`, as GG5b2's was: a chosen place (GG5d1) at its zoom, otherwise the places' box fitted with
// GG5b2's padding, otherwise the archive's own centre; MapLibre's own `cameraForBounds` works out where, and Sigma's camera is set to
// it. The map stays north up and flat (the layer locks pitch and Sigma's rotation; the map's own turning handlers are disabled too).
//
// WHAT IT REPORTS. The container (`#map`) carries `data-map-state` (GG5b1's `watchReady`: `ready` at the map's first `idle` after its
// `load`). Once Sigma has drawn a frame after the map's `load` and the map has gone idle after it (so it has followed Sigma), the
// container says `data-map-idle` and `data-graph-offset` (the largest distance, in pixels, between a node where Sigma's camera puts it
// and MapLibre's projection of its place, read from the two cameras as they stand, with no frame drawn first); then, inside the next
// Sigma frame: `data-graph-nodes` and `data-graph-links` (what Sigma holds), `data-drawn-places` (the nodes Sigma drew inside the map),
// `data-node-size` (a node's size on the screen), `data-sigma-settings` (read back from the live renderer), `data-node-colour` and
// `data-link-colour` (what Sigma resolved for the first of each) and `data-place-colours` (the pixel Sigma painted at the first place);
// then `data-sigma-drawn`, and `data-graph-state="ready"` only once both marks hold. After each later move, once the camera has stopped
// and the map is idle, the offset, the size and the count are measured again. `data-zoom`, `data-centre`, `data-bearing` and
// `data-pitch` follow the map's own moves. A test reads these, never a timer.
//
// BY KEYBOARD (rule 13). The map's canvas is a stop. On it, `]` and `[` step to the next and the previous place, centre the map on it
// and say its name in the live line (`#case-map-place`); the arrows move the map and `+` and `-` zoom it; Shift with an arrow does not
// turn or tilt it. The zoom buttons zoom it.
//
// A failure keeps the tables and says why in place of the map; it never leaves a blank map. No inline style attribute and no markup
// written as a string (decision 3): text is set with `textContent`, and the one CSSOM write of this module is `setMapHeight`, the named
// helper (Sigma and the layer place their own layers by CSSOM, as MapLibre does).
import { MAP_SIGMA_SETTINGS } from "@ospreyflow/glass-shared";
import bindMaplibreLayer, { latlngToGraph } from "@sigma/layer-maplibre";
import Graph from "graphology";
import { LngLat } from "maplibre-gl";
import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import Sigma from "sigma";

import { BASEMAP_SOURCE, GLYPH_SOURCE, archiveCentre, basemapLayers, cameraOf } from "./caseMapLogic.js";
import { BOUNDARY_SOURCE_ID, boundaryStyle } from "./boundaryLayer.js";
import { HEAT_SOURCE_ID, heatStyle } from "./heatLayer.js";
import type { HeatCell } from "./heatLayer.js";
import { ERROR_VALUE, READY_ATTRIBUTE, READY_VALUE, prepareMap, watchReady } from "./index.js";

interface Place {
  name: string;
  type: string;
  lat: number;
  lng: number;
  colour: string;
}

interface PageData {
  page: string;
  basemap: string | null;
  worker: string;
  /** A chosen place's centre (slice GG5d1), or null. */
  centre: { lat: number; lng: number; zoom: number } | null;
  places: Place[];
  /** The links between two places, by their indices in `places` (slice GG5f). */
  links: { from: number; to: number }[];
  /** The heat layer's cells (0.7.5 batch 6, slice M3), when the page read them. */
  heat?: HeatCell[];
  /** A drawn boundary's ring, longitude and latitude pairs, closed (0.7.5 batch 6, slice M4). */
  boundary?: [number, number][];
  words: { mapLabel: string; drawing: string; basemapNotBuilt: string; noBasemap: string; mapFailed: string; noWebgl: string; mapShowsOne: string; mapShowsMany: string };
}

/** The graph's own readiness, on the same container (GG2a's attribute name). */
const GRAPH_ATTRIBUTE = "data-graph-state";
/** The map's height, the one CSSOM write this module makes (decision 3's named helper). */
const MAP_HEIGHT_PX = 480;
/** A node's size, in screen pixels (`itemSizesReference` is the screen's). */
const NODE_SIZE = 6;
const LINK_SIZE = 1.5;
/** GG5b2's fit: the places' box with this padding, never closer than this zoom. */
const FIT_PADDING = 48;
const FIT_MAX_ZOOM = 16;
/** How far an arrow moves the map, as a share of the view. */
const PAN_SHARE = 0.1;

function setMapHeight(element: HTMLElement, pixels: number): void {
  element.style.height = `${pixels}px`;
}

function pageData(): PageData | undefined {
  const block = document.getElementById("page-data");
  if (!block) return undefined;
  try {
    const data = JSON.parse(block.textContent ?? "") as PageData;
    if (data.page !== "case-map" || !Array.isArray(data.places) || typeof data.worker !== "string") return undefined;
    const placed = (i: unknown): boolean => Number.isInteger(i) && (i as number) >= 0 && (i as number) < data.places.length;
    if (!Array.isArray(data.links) || !data.links.every((l) => placed(l.from) && placed(l.to))) return undefined;
    return data;
  } catch {
    return undefined;
  }
}

/** A token's value from the page's own stylesheet (`packages/design/tokens.css`, bundled into `pages.css`). */
const tokens = new Map<string, string>();
function tokenValue(token: string): string {
  // Read once a token: a view of thousands of places asks for the same few, and each read asks the browser for the page's style.
  let value = tokens.get(token);
  if (value === undefined) {
    value = getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim();
    tokens.set(token, value);
  }
  return value;
}

/** Whether this browser can draw with WebGL 2, which MapLibre 6 and Sigma 4 both need. */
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

function shows(data: PageData, n: number): string {
  return n === 1 ? data.words.mapShowsOne : data.words.mapShowsMany.replace("{n}", n.toLocaleString("en-GB"));
}

/** The basemap alone: the places are Sigma's to draw. */
function styleOf(data: PageData, origin: string): StyleSpecification {
  // The heat layer (0.7.5 batch 6, slice M3) over the basemap, under Sigma's places, which draws on its own canvas above the map.
  const heat = heatStyle(data.heat, tokenValue);
  const boundary = boundaryStyle(data.boundary, tokenValue);
  return {
    version: 8,
    glyphs: origin + GLYPH_SOURCE.glyphs,
    sources: { [BASEMAP_SOURCE]: { type: "vector", url: `pmtiles://${origin}${data.basemap}` }, ...(heat ? { [HEAT_SOURCE_ID]: heat.source } : {}), ...(boundary ? { [BOUNDARY_SOURCE_ID]: boundary.source } : {}) } as StyleSpecification["sources"],
    layers: [...(basemapLayers(tokenValue, { labels: true }) as StyleSpecification["layers"]), ...(heat ? [heat.layer] : []), ...(boundary ? [boundary.layer] : [])] as StyleSpecification["layers"],
  };
}

/** The view's places and the links between them, as Sigma draws them: each node at its place (`lat`, `lng`, which the layer projects). */
function graphOf(data: PageData): Graph {
  const graph = new Graph({ multi: true, type: "undirected" });
  data.places.forEach((p, i) => {
    graph.addNode(`p${i}`, { lat: p.lat, lng: p.lng, x: 0, y: 0, size: NODE_SIZE, label: p.name, color: tokenValue(p.colour) });
  });
  const line = tokenValue("border-strong");
  data.links.forEach((l, i) => {
    graph.addEdgeWithKey(`l${i}`, `p${l.from}`, `p${l.to}`, { size: LINK_SIZE, color: line });
  });
  return graph;
}

/** A pixel of a canvas, read by drawing it on a 2D canvas inside the frame it was drawn in (a WebGL canvas is cleared once shown). */
function pixelAt(canvas: HTMLCanvasElement, x: number, y: number): string | undefined {
  const scale = canvas.width / Math.max(1, canvas.clientWidth);
  const copy = document.createElement("canvas");
  copy.width = 1;
  copy.height = 1;
  const context = copy.getContext("2d");
  if (!context) return undefined;
  context.drawImage(canvas, Math.round(x * scale), Math.round(y * scale), 1, 1, 0, 0, 1, 1);
  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data as unknown as [number, number, number, number];
  if (a === 0) return undefined;
  const two = (v: number): string => v.toString(16).padStart(2, "0");
  return "#" + two(r) + two(g) + two(b);
}

interface Drawn {
  renderer: Sigma;
  graph: Graph;
  map: MapLibreMap;
}

/** Sigma's camera set where MapLibre would put its own: GG5b2's camera (a chosen centre, the places' box, or the archive's centre). */
function placeCamera(drawn: Drawn, data: PageData, archive: { lng: number; lat: number; zoom: number } | undefined): void {
  const { renderer, map } = drawn;
  const camera = cameraOf(data.places, data.centre);
  let target: { lng: number; lat: number; zoom: number } | undefined;
  if (camera && "centre" in camera) target = camera.centre;
  else if (camera) {
    const fitted = map.cameraForBounds(camera.bounds, { padding: FIT_PADDING, maxZoom: FIT_MAX_ZOOM });
    if (fitted?.center !== undefined && fitted.zoom !== undefined) {
      const { lng, lat } = LngLat.convert(fitted.center);
      target = { lng, lat, zoom: fitted.zoom };
    }
  } else target = archive;
  if (!target) return;
  // The map is following Sigma's present camera, so the ratio a zoom needs is this one scaled by the zooms between them.
  const state = renderer.getCamera().getState();
  // The layer's own projection into Sigma's graph space, the one it places each node by.
  const at = latlngToGraph({ lat: target.lat, lng: target.lng });
  renderer.getCamera().setState({ x: at.x, y: at.y, ratio: state.ratio * 2 ** (map.getZoom() - target.zoom) });
}

/**
 * The largest distance, in pixels, between a node where Sigma's camera puts it and MapLibre's projection of its place, from the two
 * cameras as they stand: read at the map's `idle` without drawing a frame first, so a map that never followed Sigma is caught, not
 * healed by the measurement (WS4b's defect, MP77).
 */
function offsetOf(drawn: Drawn): number {
  const { renderer, graph, map } = drawn;
  let offset = 0;
  graph.forEachNode((_node, attrs) => {
    const sigmaAt = renderer.graphToViewport({ x: attrs["x"] as number, y: attrs["y"] as number });
    const mapAt = map.project([attrs["lng"] as number, attrs["lat"] as number]);
    offset = Math.max(offset, Math.hypot(sigmaAt.x - mapAt.x, sigmaAt.y - mapAt.y));
  });
  return offset;
}

/**
 * Everything else the module reports of what it drew: the offset again when `offset` is set, and the pixel Sigma painted at the first
 * place when `paint` is (read only inside a Sigma frame, where the canvas still holds what it drew).
 */
function measure(drawn: Drawn, container: HTMLElement, offset: boolean, paint: boolean): void {
  const { renderer, graph, map } = drawn;
  const { width, height } = renderer.getDimensions();
  const stage = [...container.querySelectorAll<HTMLCanvasElement>(":scope > canvas")];
  let inside = 0;
  let painted: string | undefined;
  graph.forEachNode((node, attrs) => {
    const sigmaAt = renderer.graphToViewport({ x: attrs["x"] as number, y: attrs["y"] as number });
    const mapAt = map.project([attrs["lng"] as number, attrs["lat"] as number]);
    const shown = renderer.getNodeDisplayData(node)?.visibility !== "hidden" && sigmaAt.x >= 0 && sigmaAt.y >= 0 && sigmaAt.x <= width && sigmaAt.y <= height;
    if (shown) inside += 1;
    if (paint && shown && painted === undefined) {
      for (const canvas of stage) {
        painted = pixelAt(canvas, mapAt.x, mapAt.y);
        if (painted !== undefined) break;
      }
    }
  });
  const first = graph.order > 0 ? renderer.getNodeDisplayData(graph.nodes()[0] as string) : undefined;
  const firstLink = graph.size > 0 ? renderer.getEdgeDisplayData(graph.edges()[0] as string) : undefined;
  const ratio = renderer.getCamera().getState().ratio;
  container.setAttribute("data-graph-nodes", String(graph.order));
  container.setAttribute("data-graph-links", String(graph.size));
  container.setAttribute("data-drawn-places", String(inside));
  if (offset) container.setAttribute("data-graph-offset", offsetOf(drawn).toFixed(2));
  if (first) container.setAttribute("data-node-size", renderer.scaleSize(first.size, ratio).toFixed(2));
  container.setAttribute(
    "data-sigma-settings",
    JSON.stringify({
      itemSizesReference: renderer.getSetting("itemSizesReference"),
      labelRenderedSizeThreshold: renderer.getSetting("labelRenderedSizeThreshold"),
      zoomToSizeRatio: renderer.getSetting("zoomToSizeRatioFunction")(ratio),
    }),
  );
  if (first) container.setAttribute("data-node-colour", first.color);
  if (firstLink) container.setAttribute("data-link-colour", firstLink.color);
  if (painted !== undefined) container.setAttribute("data-place-colours", painted);
}

function record(container: HTMLElement, map: MapLibreMap): void {
  const centre = map.getCenter();
  container.setAttribute("data-zoom", map.getZoom().toFixed(3));
  container.setAttribute("data-centre", `${Number(centre.lng.toFixed(5))},${Number(centre.lat.toFixed(5))}`);
  // The map's own turn and tilt, after every move of it, whatever moved it: a map turned by anything is reported turned (MP87).
  container.setAttribute("data-bearing", String(map.getBearing()));
  container.setAttribute("data-pitch", String(map.getPitch()));
}

/** The buttons and keys: each moves Sigma's camera, which the layer's map follows. */
function wireKeys(region: HTMLElement, drawn: Drawn, data: PageData, words: { mapLabel: string }): void {
  const { renderer, graph, map } = drawn;
  const camera = renderer.getCamera();
  for (const button of region.querySelectorAll<HTMLButtonElement>("button[data-action]")) {
    button.addEventListener("click", () => {
      if (button.dataset["action"] === "zoom-in") void camera.zoomIn({ duration: 200 });
      else void camera.zoomOut({ duration: 200 });
    });
  }
  const said = document.getElementById("case-map-place");
  const canvas = map.getCanvas();
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", words.mapLabel);
  let at = -1;
  canvas.addEventListener("keydown", (event: KeyboardEvent) => {
    const state = camera.getState();
    const step = state.ratio * PAN_SHARE;
    if ((event.key === "]" || event.key === "[") && data.places.length > 0) {
      const n = data.places.length;
      at = event.key === "]" ? (at + 1) % n : (at - 1 + n) % n;
      const node = graph.getNodeAttributes(`p${at}`);
      void camera.animate({ x: node["x"] as number, y: node["y"] as number }, { duration: 200 });
      if (said) said.textContent = (data.places[at] as Place).name;
    } else if (event.shiftKey && event.key.startsWith("Arrow")) {
      // No turning and no tilting: the map stays north up and flat.
    } else if (event.key === "ArrowLeft") void camera.animate({ x: state.x - step }, { duration: 100 });
    else if (event.key === "ArrowRight") void camera.animate({ x: state.x + step }, { duration: 100 });
    else if (event.key === "ArrowUp") void camera.animate({ y: state.y + step }, { duration: 100 });
    else if (event.key === "ArrowDown") void camera.animate({ y: state.y - step }, { duration: 100 });
    else if (event.key === "+" || event.key === "=") void camera.zoomIn({ duration: 200 });
    else if (event.key === "-") void camera.zoomOut({ duration: 200 });
    else return;
    event.preventDefault();
  });
}

function draw(region: HTMLElement, container: HTMLElement, status: HTMLElement, data: PageData, style: StyleSpecification, archive: { lng: number; lat: number; zoom: number } | undefined): void {
  const graph = graphOf(data);
  // The one set of settings (I11), where Sigma 4 reads them: `options.settings`.
  const renderer = new Sigma(graph, container, { settings: { ...MAP_SIGMA_SETTINGS } });
  const layer = bindMaplibreLayer(renderer, { mapOptions: { style, attributionControl: false } });
  const map = layer.map;
  // The layer leaves the map without input; should a later version give it some, it still never turns or tilts.
  map.dragRotate.disable();
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  watchReady(container, map);
  const drawn: Drawn = { renderer, graph, map };
  wireKeys(region, drawn, data, data.words);
  map.on("moveend", () => record(container, map));
  let mapIdle = false;
  let sigmaDrawn = false;
  const settle = (): void => {
    if (mapIdle && sigmaDrawn) container.setAttribute(GRAPH_ATTRIBUTE, READY_VALUE);
  };
  map.once("load", () => {
    // Each later move is measured again once the map has followed it and gone idle, so a test reads the size and the offset after
    // a zoom (MP78). Not on every Sigma frame: measured that way, a view of 2,000 places took 1.3 s from an arrow to the map's first
    // move, and a frame measured before the layer's sync lags the map by a frame (8.65 px mid-zoom).
    map.on("idle", () => {
      // The map can go idle between two frames of Sigma's camera animation, and after its last, before Sigma has drawn the camera's
      // final state (measured: 3.35 px, one run in twelve, MP78). So once the camera has stopped, the measure is taken inside Sigma's
      // next frame, in which the layer has made the map follow first; a frame that changes nothing moves the map no further.
      if (!sigmaDrawn || renderer.getCamera().isAnimating()) return;
      renderer.once("afterRender", () => measure(drawn, container, true, false));
      renderer.scheduleRender();
    });
    placeCamera(drawn, data, archive);
    // The map is idle only once it has followed Sigma: after Sigma's first frame since `load` (the layer syncs the map inside it), and
    // the map's own frame after that. Waiting on the map's `idle` alone reads it before Sigma has drawn (measured: 60 px, MP77).
    renderer.once("afterRender", () => {
      map.once("idle", idle);
      map.triggerRepaint();
    });
    // WS4b's fix: the layer follows Sigma's camera only after the map's `load`, so Sigma draws once more now.
    renderer.scheduleRender();
  });
  /** The map has followed Sigma and is idle: the offset read from the two cameras as they stand, then the rest inside a Sigma frame. */
  const idle = (): void => {
    mapIdle = true;
    container.setAttribute("data-map-idle", "true");
    record(container, map);
    container.setAttribute("data-graph-offset", offsetOf(drawn).toFixed(2));
    renderer.once("afterRender", () => {
      measure(drawn, container, false, true);
      sigmaDrawn = true;
      container.setAttribute("data-sigma-drawn", "true");
      say(status, shows(data, data.places.length), false);
      settle();
    });
    renderer.scheduleRender();
  };
  const watch = new MutationObserver(() => {
    if (container.getAttribute(READY_ATTRIBUTE) === ERROR_VALUE) {
      say(status, data.words.mapFailed, true);
      watch.disconnect();
    } else if (container.getAttribute(READY_ATTRIBUTE) === READY_VALUE) watch.disconnect();
  });
  watch.observe(container, { attributes: true, attributeFilter: [READY_ATTRIBUTE] });
}

async function start(): Promise<void> {
  const data = pageData();
  const region = document.getElementById("case-map");
  const container = document.getElementById("map");
  const status = document.getElementById("case-map-status");
  if (!data || !region || !container || !status) return;
  region.hidden = false;
  if (!webgl2Available()) {
    container.hidden = true;
    say(status, data.words.noWebgl, true);
    return;
  }
  if (data.basemap === null) {
    container.hidden = true;
    say(status, data.words.noBasemap, true);
    return;
  }
  const checked = await preflight(data.basemap);
  if ("failed" in checked) {
    container.hidden = true;
    container.setAttribute(READY_ATTRIBUTE, checked.failed === "not-built" ? "not-built" : ERROR_VALUE);
    say(status, checked.failed === "not-built" ? data.words.basemapNotBuilt : data.words.mapFailed, true);
    return;
  }
  setMapHeight(container, MAP_HEIGHT_PX);
  try {
    const style = prepareMap(styleOf(data, window.location.origin), { workerUrl: data.worker }) as StyleSpecification;
    draw(region, container, status, data, style, archiveCentre(checked.header));
  } catch {
    container.hidden = true;
    say(status, data.words.mapFailed, true);
  }
}

void start();
