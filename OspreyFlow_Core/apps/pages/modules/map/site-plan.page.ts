// The site plan's map (slice GG5e1; ADR-152 decisions 1, 3, 8 and 9; scenario MP58 and MP59): a page entry of the map module, built into
// the production bundle under the `map` folder's allowance, loaded by `tree-govuk/site-plans.njk` alone, for a plan with its four points.
//
// It draws the picture at its four points over the basemap: MapLibre's own `image` source, given the picture's address on the page's own
// origin (`/v1/investigations/{case}/sites/{site}/image`, read through the forwarder as the person, with the session's cookie): never a
// `blob:`, which the page service's policy would refuse (`img-src 'self' data:`), and never a fetch of its own. The four points are the
// source's corners in the stored order (top left, top right, bottom right, bottom left: MapLibre's own order for an image's
// coordinates). The grid's cells are drawn as lines from `computeGridCells` (`glass-shared`, the workspace's own arithmetic, I11).
// Colours are the tokens', read from the page's own stylesheet. GG5b1's `mountMap` marks `data-map-state`; once idle, the container says
// the corners it was given (`data-plan-corners`), the cells drawn (`data-grid-cells`) and whether the picture loaded (`data-plan-loaded`).
//
// TURN AND TILT (slice GG5e2; `spec/02` §3.5, rotation and pitch): Turn to the plan, North up, Turn left and right 15°, Tilt 30°, Tilt 60°
// and Flat, each a button the template draws. Each sets MapLibre's bearing or pitch; the page's address keeps the page's own values
// (`withTurn`: a bearing 0 to 359), and the container says the map's own, read back from it (`data-bearing`, −180 to 180, and
// `data-pitch`). A turn moves the camera alone: the picture's corners are its source's, never recomputed from the screen. MapLibre's own
// keys (Shift and the arrows) turn and tilt the focused map as well.
//
// ADD A SITE'S MAPS (0.7.5 group 4, task FE8; the final prototype's `mapx`), loaded by `maps-sites.njk` with scripts on. Step 3 (`site-pin`):
// the map beside the plan, centred on the points placed so far or on the archive's own centre; a click places the next point with no
// place on the map yet, writing its latitude and longitude into that point's field (the field a keyboard reader types), and the counts
// and a status line say so. The container says the points shown (`data-pins`) and, once idle, its centre (`data-centre`). Step 4
// (`site-check`): the site page's own drawing above, at the four corners the fit worked out from the three points.
//
// No inline style attribute and no markup written as a string (decision 3): the one CSSOM write is `setMapHeight`, the named helper.
import type { StyleSpecification } from "maplibre-gl";
import { computeGridCells } from "@ospreyflow/glass-shared";
import type { ControlQuad } from "@ospreyflow/glass-shared";

import { BASEMAP_SOURCE, archiveCentre, basemapLayers } from "./caseMapLogic.js";
import { ERROR_VALUE, READY_ATTRIBUTE, mountMap } from "./index.js";
import { TURN_STEP, withTurn, wrap360 } from "./siteTurn.js";
import type { Map as MapLibreMap } from "maplibre-gl";

interface PageData {
  page: "site-plan" | "site-check";
  basemap: string | null;
  worker: string;
  image: string;
  points: { px: number; py: number; lon: number; lat: number }[];
  rows: number | null;
  cols: number | null;
  /** The plan's own bearing, 0 to 359, or null for a mirrored plan (GG5e2). */
  plan: number | null;
  /** The turn the page's address asked for (GG5e2). */
  turn: { bearing: number; pitch: number };
  words: { mapLabel: string; mapFailed: string };
}

/** Step 3's map (B2 FE8): the points placed on the map so far, by number. */
interface PinData {
  page: "site-pin";
  basemap: string | null;
  worker: string;
  placed: { n: number; lat: number; lon: number }[];
  /** `placed` holds `{n}`, the point's number. */
  words: { mapLabel: string; mapFailed: string; placed: string; allPlaced: string };
}

/** Each page's region, map container and status line. */
const ELEMENTS = {
  "site-plan": { region: "site-plan-map", container: "site-map", status: "site-plan-status" },
  "site-check": { region: "site-check-map", container: "site-check-canvas", status: "site-check-status" },
  "site-pin": { region: "site-pin-map", container: "site-pin-canvas", status: "site-pin-status" },
} as const;

const MAP_HEIGHT_PX = 480;
/** Add a site's maps sit beside the plan, at about its height (B2 FE8). */
const STEP_MAP_HEIGHT_PX = 320;
/** The points a site is placed by (step 3), and how a place on the map is written into a point's field. */
const POINT_COUNT = 3;
const DECIMALS = 6;
const PIN_ZOOM = 15;
function setMapHeight(element: HTMLElement, pixels: number): void {
  element.style.height = `${pixels}px`;
}

function pageData(): PageData | PinData | undefined {
  const block = document.getElementById("page-data");
  if (!block) return undefined;
  try {
    const data = JSON.parse(block.textContent ?? "") as PageData | PinData;
    if (data.page === "site-pin") return Array.isArray(data.placed) ? data : undefined;
    return (data.page === "site-plan" || data.page === "site-check") && Array.isArray(data.points) && data.points.length === 4 ? data : undefined;
  } catch {
    return undefined;
  }
}

function tokenValue(token: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim();
}

async function basemapHeader(source: string): Promise<Uint8Array | undefined> {
  try {
    const response = await fetch(source, { headers: { Range: "bytes=0-126" }, credentials: "same-origin" });
    if (response.status !== 206 && response.status !== 200) return undefined;
    return new Uint8Array(await response.arrayBuffer()).subarray(0, 127);
  } catch {
    return undefined;
  }
}

function styleOf(data: PageData, origin: string, hasBasemap: boolean): StyleSpecification {
  const corners = data.points.map((p) => [p.lon, p.lat]) as [[number, number], [number, number], [number, number], [number, number]];
  const cells = data.rows && data.cols ? computeGridCells(data.points as unknown as ControlQuad, data.rows, data.cols) : [];
  const grid = {
    type: "FeatureCollection" as const,
    features: cells.map((cell) => ({
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: [...cell.corners, cell.corners[0]].map((c) => [c.lon, c.lat]) },
    })),
  };
  const layers = hasBasemap ? basemapLayers(tokenValue) : basemapLayers(tokenValue).slice(0, 1);
  return {
    version: 8,
    center: [(corners[0][0] + corners[2][0]) / 2, (corners[0][1] + corners[2][1]) / 2],
    zoom: 14,
    sources: {
      ...(hasBasemap ? { [BASEMAP_SOURCE]: { type: "vector", url: `pmtiles://${origin}${data.basemap}` } } : {}),
      plan: { type: "image", url: origin + data.image, coordinates: corners },
      grid: { type: "geojson", data: grid },
    },
    layers: [
      ...layers,
      { id: "site-plan-picture", type: "raster", source: "plan", paint: { "raster-opacity": 0.85 } },
      { id: "site-plan-grid", type: "line", source: "grid", paint: { "line-color": tokenValue("text-primary"), "line-width": 1 } },
    ] as StyleSpecification["layers"],
  } as StyleSpecification;
}

/** The turn and tilt buttons: each sets the map's bearing or pitch, and the address keeps the page's own values. */
function wireTurns(region: HTMLElement, container: HTMLElement, map: MapLibreMap, data: PageData): void {
  let bearing = data.turn.bearing;
  let pitch = data.turn.pitch;
  const record = (): void => {
    container.setAttribute("data-bearing", map.getBearing().toFixed(1));
    container.setAttribute("data-pitch", map.getPitch().toFixed(1));
    // The corners the image source holds now, after any turn: what it draws, never recomputed from the screen.
    const source = map.getSource("plan") as unknown as { coordinates?: number[][] } | undefined;
    if (source?.coordinates) container.setAttribute("data-plan-corners", source.coordinates.map(([lon, lat]) => `${lon},${lat}`).join(";"));
  };
  const apply = (): void => {
    map.jumpTo({ bearing, pitch });
    window.history.replaceState(null, "", withTurn(window.location.search, bearing, pitch));
    record();
  };
  map.on("moveend", record);
  map.on("idle", record);
  for (const button of region.querySelectorAll<HTMLButtonElement>("button[data-turn], button[data-tilt]")) {
    button.addEventListener("click", () => {
      const turn = button.dataset["turn"];
      const tilt = button.dataset["tilt"];
      if (turn === "plan" && data.plan !== null) bearing = data.plan;
      else if (turn === "north") bearing = 0;
      else if (turn === "left") bearing = wrap360(bearing - TURN_STEP);
      else if (turn === "right") bearing = wrap360(bearing + TURN_STEP);
      else if (tilt !== undefined) pitch = Number(tilt);
      apply();
    });
  }
}

// ------------------------------------------------------------------------------------------------ step 3: a click places a point

/** A point's field for its place on the map, `p<n>where`, in step 3's form. */
function whereField(n: number): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>(`#site-pin input[name="p${n}where"]`);
}

/** A field's place, read as the server reads it ("51.4416, -1.1612"); `undefined` for one that does not read as a place. */
function placeOf(text: string): { lat: number; lon: number } | undefined {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  if (!match) return undefined;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : undefined;
}

/** The points with a place on the map, read from the fields as they stand: what is typed is what is shown. */
function placedNow(): { n: number; lat: number; lon: number }[] {
  const placed: { n: number; lat: number; lon: number }[] = [];
  for (let n = 1; n <= POINT_COUNT; n += 1) {
    const at = placeOf(whereField(n)?.value ?? "");
    if (at) placed.push({ n, ...at });
  }
  return placed;
}

function pinsOf(placed: { n: number; lat: number; lon: number }[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: placed.map((p) => ({ type: "Feature", properties: { n: p.n }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })),
  };
}

function pinStyle(data: PinData, origin: string, hasBasemap: boolean): StyleSpecification {
  const layers = hasBasemap ? basemapLayers(tokenValue) : basemapLayers(tokenValue).slice(0, 1);
  return {
    version: 8,
    sources: {
      ...(hasBasemap ? { [BASEMAP_SOURCE]: { type: "vector", url: `pmtiles://${origin}${data.basemap}` } } : {}),
      pins: { type: "geojson", data: pinsOf(data.placed) },
    },
    layers: [
      ...layers,
      {
        id: "site-pin-points",
        type: "circle",
        source: "pins",
        paint: { "circle-radius": 7, "circle-color": tokenValue("ch-rose"), "circle-stroke-color": tokenValue("map-place-edge"), "circle-stroke-width": 2 },
      },
    ] as StyleSpecification["layers"],
  } as StyleSpecification;
}

/** The step's counts, as the server writes them, from the fields as they stand. */
function sayCounts(): void {
  const counts = document.getElementById("site-pin-counts");
  if (!counts) return;
  let onPlan = 0;
  for (let n = 1; n <= POINT_COUNT; n += 1) {
    const x = document.querySelector<HTMLInputElement>(`#site-pin input[name="p${n}x"]`)?.value.trim() ?? "";
    const y = document.querySelector<HTMLInputElement>(`#site-pin input[name="p${n}y"]`)?.value.trim() ?? "";
    if (x !== "" && y !== "") onPlan += 1;
  }
  counts.textContent = `${onPlan} of ${POINT_COUNT} on the plan, ${placedNow().length} of ${POINT_COUNT} on the map.`;
}

async function startPin(data: PinData): Promise<void> {
  const ids = ELEMENTS["site-pin"];
  const region = document.getElementById(ids.region);
  const container = document.getElementById(ids.container);
  const status = document.getElementById(ids.status);
  if (!region || !container || !status) return;
  region.hidden = false;
  setMapHeight(container, STEP_MAP_HEIGHT_PX);
  const header = data.basemap ? await basemapHeader(data.basemap) : undefined;
  try {
    const handle = mountMap(container, pinStyle(data, window.location.origin, header !== undefined), { workerUrl: data.worker });
    const map = handle.map;
    map.getCanvas().setAttribute("aria-label", data.words.mapLabel);
    const show = (): void => {
      const placed = placedNow();
      const source = map.getSource("pins") as unknown as { setData?: (d: GeoJSON.FeatureCollection) => void } | undefined;
      source?.setData?.(pinsOf(placed));
      container.setAttribute("data-pins", String(placed.length));
      sayCounts();
    };
    const recordCentre = (): void => {
      const centre = map.getCenter();
      container.setAttribute("data-centre", `${centre.lng.toFixed(DECIMALS)},${centre.lat.toFixed(DECIMALS)}`);
    };
    map.once("load", () => {
      // The points placed so far, else the archive's own centre: where the site is likely to be.
      if (data.placed.length > 0) {
        const lons = data.placed.map((p) => p.lon);
        const lats = data.placed.map((p) => p.lat);
        map.jumpTo({ center: [(Math.min(...lons) + Math.max(...lons)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2], zoom: PIN_ZOOM });
      } else {
        const archive = header ? archiveCentre(header) : undefined;
        if (archive) map.jumpTo({ center: [archive.lng, archive.lat], zoom: Math.max(archive.zoom, PIN_ZOOM) });
      }
      show();
    });
    map.on("idle", recordCentre);
    map.on("moveend", recordCentre);
    map.on("click", (event) => {
      let next = 0;
      for (let n = 1; n <= POINT_COUNT && next === 0; n += 1) if (placeOf(whereField(n)?.value ?? "") === undefined) next = n;
      if (next === 0) {
        status.textContent = data.words.allPlaced;
        return;
      }
      const field = whereField(next);
      if (!field) return;
      field.value = `${event.lngLat.lat.toFixed(DECIMALS)}, ${event.lngLat.lng.toFixed(DECIMALS)}`;
      status.textContent = data.words.placed.replace("{n}", String(next));
      show();
    });
    // What is typed is shown as well: a field changed by hand moves its point.
    for (let n = 1; n <= POINT_COUNT; n += 1) whereField(n)?.addEventListener("change", show);
    new MutationObserver(() => {
      if (container.getAttribute(READY_ATTRIBUTE) === ERROR_VALUE) {
        status.textContent = data.words.mapFailed;
        status.setAttribute("role", "alert");
      }
    }).observe(container, { attributes: true, attributeFilter: [READY_ATTRIBUTE] });
  } catch {
    status.textContent = data.words.mapFailed;
    status.setAttribute("role", "alert");
  }
}

// ------------------------------------------------------------------------------------------------ the plan over the map

async function start(): Promise<void> {
  const found = pageData();
  if (!found) return;
  if (found.page === "site-pin") return startPin(found);
  const data = found;
  const ids = ELEMENTS[data.page];
  const region = document.getElementById(ids.region);
  const container = document.getElementById(ids.container);
  const status = document.getElementById(ids.status);
  if (!region || !container || !status) return;
  region.hidden = false;
  setMapHeight(container, data.page === "site-check" ? STEP_MAP_HEIGHT_PX : MAP_HEIGHT_PX);
  const header = data.basemap ? await basemapHeader(data.basemap) : undefined;
  try {
    const handle = mountMap(container, styleOf(data, window.location.origin, header !== undefined), { workerUrl: data.worker });
    const map = handle.map;
    map.getCanvas().setAttribute("aria-label", data.words.mapLabel);
    wireTurns(region, container, map, data);
    map.once("load", () => {
      const lons = data.points.map((p) => p.lon);
      const lats = data.points.map((p) => p.lat);
      map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 32, duration: 0 });
      // The turn the address asked for (0 to 359, and a pitch), set once the box is fitted.
      if (data.turn.bearing !== 0 || data.turn.pitch !== 0) map.jumpTo({ bearing: data.turn.bearing, pitch: data.turn.pitch });
      map.once("idle", () => {
        // The corners the image source holds, read back from the map: what it draws, not what the page meant to give it.
        const source = map.getSource("plan") as unknown as { coordinates?: number[][] } | undefined;
        container.setAttribute("data-plan-corners", (source?.coordinates ?? []).map(([lon, lat]) => `${lon},${lat}`).join(";"));
        container.setAttribute("data-grid-cells", String(data.rows && data.cols ? data.rows * data.cols : 0));
        container.setAttribute("data-plan-loaded", String(map.isSourceLoaded("plan")));
        status.textContent = "";
      });
    });
    new MutationObserver(() => {
      if (container.getAttribute(READY_ATTRIBUTE) === ERROR_VALUE) {
        status.textContent = data.words.mapFailed;
        status.setAttribute("role", "alert");
      }
    }).observe(container, { attributes: true, attributeFilter: [READY_ATTRIBUTE] });
  } catch {
    status.textContent = data.words.mapFailed;
    status.setAttribute("role", "alert");
  }
}

void start();
