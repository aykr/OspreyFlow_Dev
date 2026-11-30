// The map module of the page service (slice GG5b1; ADR-152 decisions 8 and 9; the owner's (a) to GG5b1's questions 5 and 6):
// MapLibre 6.19 drawing a style whose basemap, labels and worker all come from the page's own origin, under the page service's
// one policy. A folder of `modules/`, which `buildAssets` never builds; `buildDrawingModule("map")` in
// `apps/pages/scripts/assets.mjs` builds it alone, with `maplibre-gl` the one drawing library allowed, and writes MapLibre's own
// worker file beside it, unchanged, as a same-origin `.js` (`manifest["modules/map/worker.js"]`).
//
// Plain TypeScript, no React (invariant I1). It draws nothing of its own: the page gives it a style (an object or a same-origin
// address), and the style names its sources: the basemap through the page service's forwarder (`pmtiles://` over
// `/v1/map/local-source/{id}`, read by range), the glyphs at `/assets/pages/glyphs/`. It names no address of its own, so no
// default style or tile host can reach the page (I3).
//
// THE WORKER. MapLibre's worker is named by `setWorkerUrl` before any map is made, as the workspace does
// (`apps/workspace/src/map/maplibreWorker.ts`). The address must be the page's own origin (`worker-src 'self'`): another is
// refused here, in words, before MapLibre is asked. It is set once per page; a second, different address is refused too, since
// MapLibre keeps one worker pool for the page.
//
// READY. The container's `data-map-state` is `loading` from the start, `ready` at MapLibre's first `idle` after the style has
// loaded (every tile and glyph asked for has been drawn), and `error` if the map reports an error before then. A test, or a
// page's own script, waits on the attribute, never on a timer.
//
// A MISSING GLYPH IS NOT AN ERROR (MapLibre 6.19.0, measured: `test/csp/map-module-empty-glyphs.spec.ts`). A glyph range that
// cannot be fetched (no glyph installed: every one the route's 404) reaches no `error` event: MapLibre warns on the console and
// draws the letters itself in a font on the browser's machine, so the map still reaches `ready`, labels drawn. The workspace's
// probe before it mounts (`glyphsServed`) is therefore not repeated here. A MapLibre upgrade that loses this fails that spec.
import { Map as MapLibreMap, addProtocol, setWorkerUrl } from "maplibre-gl";
import type { StyleSpecification } from "maplibre-gl";
import { Protocol } from "pmtiles";

export const READY_ATTRIBUTE = "data-map-state";
export const LOADING_VALUE = "loading";
export const READY_VALUE = "ready";
export const ERROR_VALUE = "error";

export interface MountOptions {
  /** MapLibre's worker file, as the build wrote it (`manifest["modules/map/worker.js"]`), on the page's own origin. */
  workerUrl: string;
}

export interface MapHandle {
  readonly map: MapLibreMap;
  /** Takes the map down, and its worker's share with it. */
  remove(): void;
}

let workerSet: string | undefined;
let protocolAdded = false;

/** The address, resolved against the page, if it is on the page's own origin; otherwise it is refused in words. */
function sameOrigin(address: string, what: string): string {
  const resolved = new URL(address, window.location.href);
  if (resolved.origin !== window.location.origin) {
    throw new Error(`the map's ${what} must be on this page's own origin (the page service's policy allows no other), not ${resolved.origin}`);
  }
  return resolved.href;
}

/**
 * Draws `style` in `container`. The style is an object, or the address of one on the page's own origin. Throws, in words, for a
 * worker or style address on another origin; the map's own errors are said by the container's `data-map-state`.
 */
export function mountMap(container: HTMLElement, style: StyleSpecification | string, options: MountOptions): MapHandle {
  const styleInput = prepareMap(style, options);
  container.setAttribute(READY_ATTRIBUTE, LOADING_VALUE);
  // The product's options (the workspace's `MapView.tsx`): no attribution control, which would draw a link to another site.
  const map = new MapLibreMap({ container, style: styleInput, attributionControl: false });
  watchReady(container, map);
  return {
    map,
    remove: () => map.remove(),
  };
}

/**
 * What every map of the page needs before MapLibre is made (`mountMap`, and the case map's graph layer, slice GG5f, whose map the
 * layer makes itself): the worker set once on the page's own origin and the `pmtiles://` protocol added. Returns the style to give
 * MapLibre; throws, in words, for a worker or style address on another origin.
 */
export function prepareMap(style: StyleSpecification | string, options: MountOptions): StyleSpecification | string {
  const worker = sameOrigin(options.workerUrl, "worker");
  if (workerSet !== undefined && workerSet !== worker) {
    throw new Error("the map's worker is already set for this page, to another address: a page has one");
  }
  const styleInput = typeof style === "string" ? sameOrigin(style, "style") : style;
  if (workerSet === undefined) {
    setWorkerUrl(worker);
    workerSet = worker;
  }
  if (!protocolAdded) {
    addProtocol("pmtiles", new Protocol().tile);
    protocolAdded = true;
  }
  return styleInput;
}

/** Marks `container`'s `data-map-state`: `loading` now, `ready` at the map's first `idle` after `load`, `error` on an error before. */
export function watchReady(container: HTMLElement, map: MapLibreMap): void {
  container.setAttribute(READY_ATTRIBUTE, LOADING_VALUE);
  let settled = false;
  map.once("load", () => {
    map.once("idle", () => {
      if (settled) return;
      settled = true;
      container.setAttribute(READY_ATTRIBUTE, READY_VALUE);
    });
  });
  map.on("error", () => {
    if (settled) return;
    settled = true;
    container.setAttribute(READY_ATTRIBUTE, ERROR_VALUE);
  });
}
