// A rule's drawn area on a map (B6, RULE-ED part 4; the owner's R113: "a drawn area"; ADR-146 Amendment 9 decision 4). The page entry of
// the area page (`/rules?case=…&draft=…&link=at_location`), whose typed corners box does the whole work with scripts off: with scripts on,
// this module shows the map region over the box, on the deployment's own local basemap (the case map's: `GET /v1/map/providers`' default,
// read by range through the `/v1` forwarder), and wires the case map's own drawing (`caseMapDraw.ts`'s `wireDraw`) to write the corners
// into the box (`#corners`), never sending the form: the person names the area and chooses the link, then presses "Set the link", so a
// drawn area is checked and sent exactly as a typed one. Every drawing step works by keyboard (rule 13): the same buttons and keys as the
// case map's. No basemap, no WebGL 2, or a basemap not built: said in words, and the box stays.
//
// WHAT IT REPORTS, on the container (`#map`): the map module's `data-map-state`, and `wireDraw`'s `data-drawing` and `data-draw-corners`.
import { Map as MapLibreMap } from "maplibre-gl";
import type { StyleSpecification } from "maplibre-gl";

import { BASEMAP_SOURCE, GLYPH_SOURCE, archiveCentre, basemapLayers } from "./caseMapLogic.js";
import type { CaseMapContext, CaseMapData } from "./caseMapContext.js";
import { wireDraw } from "./caseMapDraw.js";
import { ERROR_VALUE, READY_ATTRIBUTE, prepareMap, watchReady } from "./index.js";

interface AreaData {
  page: "rule-area";
  basemap: string | null;
  worker: string;
  words: Record<string, string>;
  draw: { words: Record<string, string> };
}

function areaData(): AreaData | undefined {
  const block = document.getElementById("page-data");
  if (!block) return undefined;
  try {
    const data = JSON.parse(block.textContent ?? "") as AreaData;
    return data.page === "rule-area" && typeof data.worker === "string" && typeof data.words === "object" ? data : undefined;
  } catch {
    return undefined;
  }
}

const tokenValue = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

function say(status: HTMLElement, words: string, alert: boolean): void {
  status.textContent = words;
  if (alert) status.setAttribute("role", "alert");
}

function webgl2Available(): boolean {
  try {
    return document.createElement("canvas").getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

async function header(source: string): Promise<Uint8Array | "not-built" | "failed"> {
  try {
    const response = await fetch(source, { headers: { Range: "bytes=0-126" }, credentials: "same-origin" });
    if (response.status === 404) return "not-built";
    if (response.status !== 206 && response.status !== 200) return "failed";
    return new Uint8Array(await response.arrayBuffer()).subarray(0, 127);
  } catch {
    return "failed";
  }
}

async function start(): Promise<void> {
  const data = areaData();
  const region = document.getElementById("case-map");
  const container = document.getElementById("map");
  const status = document.getElementById("case-map-status");
  if (!data || !region || !container || !status) return;
  region.hidden = false;
  // The pages review's M5: the keys line is the map's, so it goes with the map.
  const keys = document.getElementById("case-map-keys");
  const noMap = (): void => {
    container.hidden = true;
    if (keys) keys.hidden = true;
  };
  if (!webgl2Available() || data.basemap === null) {
    noMap();
    say(status, (webgl2Available() ? data.words["noBasemap"] : data.words["noWebgl"]) ?? "", true);
    return;
  }
  const got = await header(data.basemap);
  if (typeof got === "string") {
    noMap();
    container.setAttribute(READY_ATTRIBUTE, got === "not-built" ? "not-built" : ERROR_VALUE);
    say(status, (got === "not-built" ? data.words["basemapNotBuilt"] : data.words["mapFailed"]) ?? "", true);
    return;
  }
  const origin = window.location.origin;
  const style = prepareMap(
    {
      version: 8,
      glyphs: origin + GLYPH_SOURCE.glyphs,
      sources: { [BASEMAP_SOURCE]: { type: "vector", url: `pmtiles://${origin}${data.basemap}` } } as StyleSpecification["sources"],
      layers: basemapLayers(tokenValue, { labels: true }) as StyleSpecification["layers"],
    },
    { workerUrl: data.worker },
  ) as StyleSpecification;
  const map = new MapLibreMap({ container, style, attributionControl: false });
  watchReady(container, map);
  const centre = archiveCentre(got);
  map.on("load", () => {
    if (centre) map.jumpTo({ center: [centre.lng, centre.lat], zoom: centre.zoom });
    status.textContent = "";
    const context: CaseMapContext = {
      map,
      data: { ...(data as unknown as CaseMapData), draw: data.draw },
      region,
      container,
      said: document.getElementById("case-map-place"),
      token: tokenValue,
      fit: () => undefined,
    };
    // The corners go into the area's own box, and the person sends the form.
    wireDraw(context, { formId: "rule-area-form", fieldId: "corners", submit: false });
  });
}

void start();
