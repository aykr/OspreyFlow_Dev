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
// No inline style attribute and no markup written as a string (decision 3): the one CSSOM write is `setMapHeight`, the named helper.
import type { StyleSpecification } from "maplibre-gl";
import { computeGridCells } from "@ospreyflow/glass-shared";
import type { ControlQuad } from "@ospreyflow/glass-shared";

import { BASEMAP_SOURCE, basemapLayers } from "./caseMapLogic.js";
import { ERROR_VALUE, READY_ATTRIBUTE, mountMap } from "./index.js";
import { TURN_STEP, withTurn, wrap360 } from "./siteTurn.js";
import type { Map as MapLibreMap } from "maplibre-gl";

interface PageData {
  page: string;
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

const MAP_HEIGHT_PX = 480;
function setMapHeight(element: HTMLElement, pixels: number): void {
  element.style.height = `${pixels}px`;
}

function pageData(): PageData | undefined {
  const block = document.getElementById("page-data");
  if (!block) return undefined;
  try {
    const data = JSON.parse(block.textContent ?? "") as PageData;
    return data.page === "site-plan" && Array.isArray(data.points) && data.points.length === 4 ? data : undefined;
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

async function start(): Promise<void> {
  const data = pageData();
  const region = document.getElementById("site-plan-map");
  const container = document.getElementById("site-map");
  const status = document.getElementById("site-plan-status");
  if (!data || !region || !container || !status) return;
  region.hidden = false;
  setMapHeight(container, MAP_HEIGHT_PX);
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
