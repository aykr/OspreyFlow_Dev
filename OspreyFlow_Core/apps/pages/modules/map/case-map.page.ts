// The case map page's map (slice GG5b2; ADR-152 decisions 1, 3, 8 and 9; scenario MP's case-map rows): a page entry of the map module,
// built into the production bundle by `apps/pages/scripts/assets.mjs` under the `map` folder's allowance, and loaded by `tree-govuk/case-map.njk`
// alone.
//
// It reads the places, the basemap's local source, the worker's address and its words from the page's data block, and asks the Conduit
// for nothing about the places: the server read them once for the render (GG5c's heat layer is handed its data the same way). Before
// it draws, it reads the archive's first 127 bytes by range through the `/v1` forwarder, as the workspace's preflight does
// (`apps/workspace/src/map/basemapAvailability.ts`): a 404 is a basemap not built, said in the page's own words (never the route's
// detail, which names a server path), and the header gives the archive's own centre for a view with no place. Then it draws, with
// GG5b1's `mountMap`, the circles and their labels over the basemap: each circle coloured by its token's value, read from the page's own
// stylesheet, and the camera fitted to the places. The map marks itself `data-map-state="ready"` (GG5b1), and once it is idle the
// container says how many circles it drew (`data-drawn-places`), the colour the first was painted (`data-place-colours`), the centre
// (`data-centre`) and the zoom (`data-zoom`), so a test reads the map's own state, never a timer.
//
// A failure keeps the table and says why in place of the map; it never leaves a blank map. No inline style attribute and no markup
// written as a string (decision 3): text is set with `textContent`, and the one CSSOM write is `setMapHeight`, the named helper.
import type { GeoJSONSourceSpecification, Map as MapLibreMap, StyleSpecification } from "maplibre-gl";

import { BASEMAP_SOURCE, CIRCLE_LAYER, GLYPH_SOURCE, PLACES_SOURCE, archiveCentre, basemapLayers, cameraOf, placeLayers } from "./caseMapLogic.js";
import { ERROR_VALUE, READY_ATTRIBUTE, READY_VALUE, mountMap } from "./index.js";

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
  words: { mapLabel: string; drawing: string; basemapNotBuilt: string; noBasemap: string; mapFailed: string; mapShowsOne: string; mapShowsMany: string };
}

/** The map's height, the one CSSOM write this module makes (decision 3's named helper). */
const MAP_HEIGHT_PX = 480;
function setMapHeight(element: HTMLElement, pixels: number): void {
  element.style.height = `${pixels}px`;
}

function pageData(): PageData | undefined {
  const block = document.getElementById("page-data");
  if (!block) return undefined;
  try {
    const data = JSON.parse(block.textContent ?? "") as PageData;
    return data.page === "case-map" && Array.isArray(data.places) && typeof data.worker === "string" ? data : undefined;
  } catch {
    return undefined;
  }
}

/** A token's value from the page's own stylesheet (`packages/design/tokens.css`, bundled into `pages.css`). */
function tokenValue(token: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim();
}

/** A colour MapLibre evaluated (channels from 0 to 1), as `#rrggbb`. */
function hexOf(colour: { r: number; g: number; b: number }): string {
  const two = (channel: number): string => Math.round(channel * 255).toString(16).padStart(2, "0");
  return "#" + two(colour.r) + two(colour.g) + two(colour.b);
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

function styleOf(data: PageData, origin: string, centre: { lng: number; lat: number; zoom: number } | undefined): StyleSpecification {
  const places: GeoJSONSourceSpecification = {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: data.places.map((p) => ({ type: "Feature", properties: { name: p.name, colour: p.colour }, geometry: { type: "Point", coordinates: [p.lng, p.lat] } })),
    },
  };
  return {
    version: 8,
    ...(centre ? { center: [centre.lng, centre.lat], zoom: centre.zoom } : {}),
    glyphs: origin + GLYPH_SOURCE.glyphs,
    sources: {
      [BASEMAP_SOURCE]: { type: "vector", url: `pmtiles://${origin}${data.basemap}` },
      [PLACES_SOURCE]: places,
    },
    layers: [...basemapLayers(tokenValue), ...placeLayers(tokenValue, data.places.map((p) => p.colour))] as StyleSpecification["layers"],
  };
}

function wire(region: HTMLElement, container: HTMLElement, map: MapLibreMap, data: PageData, status: HTMLElement): void {
  for (const button of region.querySelectorAll<HTMLButtonElement>("button[data-action]")) {
    button.addEventListener("click", () => {
      if (button.dataset["action"] === "zoom-in") map.zoomIn();
      else map.zoomOut();
    });
  }
  map.getCanvas().setAttribute("aria-label", data.words.mapLabel);
  const record = (): void => {
    const centre = map.getCenter();
    container.setAttribute("data-zoom", map.getZoom().toFixed(3));
    container.setAttribute("data-centre", `${Number(centre.lng.toFixed(5))},${Number(centre.lat.toFixed(5))}`);
  };
  map.on("moveend", record);
  map.once("load", () => {
    // A chosen place (GG5d1's place search) is centred at its zoom; otherwise the view's places are fitted.
    const camera = cameraOf(data.places, data.centre);
    if (camera && "centre" in camera) map.jumpTo({ center: [camera.centre.lng, camera.centre.lat], zoom: camera.centre.zoom });
    else if (camera) map.fitBounds(camera.bounds, { padding: 48, maxZoom: 16, duration: 0 });
    map.once("idle", () => {
      record();
      const drawn = map.queryRenderedFeatures({ layers: [CIRCLE_LAYER] });
      container.setAttribute("data-drawn-places", String(drawn.length));
      // The colour the first circle was painted, as MapLibre evaluated it for that feature: the paint itself, not the token read.
      const painted = drawn[0]?.layer.paint as Record<string, unknown> | undefined;
      const colour = painted?.["circle-color"] as { r: number; g: number; b: number } | undefined;
      if (colour && typeof colour.r === "number") container.setAttribute("data-place-colours", hexOf(colour));
      say(status, shows(data, data.places.length), false);
    });
  });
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
    const handle = mountMap(container, styleOf(data, window.location.origin, archiveCentre(checked.header)), { workerUrl: data.worker });
    wire(region, container, handle.map, data, status);
  } catch {
    container.hidden = true;
    say(status, data.words.mapFailed, true);
  }
}

void start();
