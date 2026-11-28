// The MapLibre view — `spec/02_GLASS_FRONTEND.md` §3.5, ADR-014.
//
// **A separate Sigma instance over a local node clone, not the shared
// working-set graph.** `@sigma/layer-maplibre`'s `bindMaplibreLayer`
// mutates `x`/`y` on every node in whatever graph it is bound to
// (`updateGraphCoordinates`, confirmed by reading the package's real
// source, not assumed from its README) — sharing `GlassCanvas`'s
// graphology instance would have this view's geographic projection
// silently corrupt the Graph view's own layout the moment both had ever
// mounted. `spec/02_GLASS_FRONTEND.md` §2's "Graph · Map · Matrix ...
// three renderings of the same working set" holds at the conceptual
// level (same node/edge membership, same selection) without requiring one
// literal shared graphology instance a third-party plugin was never
// designed to share.
//
// **Only nodes with a resolved coordinate are plotted — the rest are
// absent, not dimmed.** Resolving a `Location.geometry_ref`
// (`01_DOMAIN_MODEL.md` §7.1) to a WGS84 point is
// `AnalyticsPort.get_geometries`, exposed over HTTP this checkpoint
// (`POST /v1/analytics/geometries`) and called from `App.tsx` via
// `map/geometries.ts`'s `resolveNodeCoordinates`. This component takes
// already-resolved coordinates as a prop and is agnostic to how a caller
// obtained them. A node this view cannot yet place still vanishes rather
// than dimming like a cross-filtered node elsewhere in the Glass — that
// distinct gap (absent vs. dimmed for an unplaceable node) remains open,
// named here so it is not mistaken for finished.
// ADR-086 Amendment 1: the library's layer, kept here with its y no longer tied to the box's height.
// `@sigma/layer-maplibre` 4.0.1 (slice WS4b; ADR-152 decision 9; draft question 4(a)), in place of the local port of
// 3.0.0 that ADR-086 Amendment 1 kept: 4.0.1 flips y by a constant (the port's first change) and frames the graph in a
// fixed Mercator box, so a node's place no longer depends on the size of the map. It fixes pitch at 0 and turns
// rotation off itself, as the port did.
import bindMaplibreLayer from "@sigma/layer-maplibre";
import Graph from "graphology";
// 6.x is ESM only and has no default export (its 6.0.0 release notes).
import * as maplibregl from "maplibre-gl";
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  RequestParameters,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol as PMTilesProtocol } from "pmtiles";
import Sigma, { DEFAULT_STYLES } from "sigma";
import { useEffect, useRef, useState } from "react";

import type {
  GeoBin,
  PublicMapProvider,
  Sighting,
} from "../../../../packages/schemas/generated";
import {
  activePalette,
  currentTheme,
  onThemeChange,
  conduitRequest,
  type WorkingSetGraph,
} from "@ospreyflow/glass-shared";
import { BasemapUnavailableError, checkBasemapAvailable } from "./basemapAvailability";
import { selfHostMaplibreWorker } from "./maplibreWorker";
import {
  BasemapSwitch,
  CaseGazetteerPanel,
  PlaceSearch,
  type GazetteerControls,
  type SearchPlaces,
} from "./MapControls";
import { mapStart, type BasemapCentre } from "./mapStart";
import { overlayColours } from "./overlayColours";
import { registerAuthorisedPmtilesSource } from "./pmtilesAuth";
import { glyphsServed, resolveBundledStyle, resolvePmtilesSourceUrl } from "./style";

// Before any map is made (ADR-014 Amendment 2): the worker is the Glass's own file.
selfHostMaplibreWorker();

/** Every setting the Map view gives Sigma (`keyboard/sigma-settings.spec.ts` reads each back from a live renderer). */
export const MAP_SIGMA_SETTINGS = {
  // The markers are drawn at the fixed size 6 above, which sits under sigma's own
  // label threshold — every plotted place deserves its name.
  labelRenderedSizeThreshold: 5,
  // Sigma 3's default, which the markers' size 6 has always meant: screen pixels. Sigma 4's default is "positions"
  // (graph units), which drew each marker over the whole map (WS4b, the comparison's map scene).
  itemSizesReference: "screen",
  // `@sigma/layer-maplibre` 4.0.1 frames the graph in the whole world's Mercator box, so a few nearby places need a
  // camera ratio near 1e-4, and Sigma's own size-by-zoom (size / sqrt(ratio)) drew each marker a hundred times larger.
  // The local port of 3.0.0 framed the plotted places themselves (a ratio near 1, a marker about 5.4 pixels across
  // at the fitted view). A marker is its size at every zoom (WS4b; a choice for the owner, in the away report).
  zoomToSizeRatioFunction: () => 1,
} as const;

const GEO_BINS_SOURCE_ID = "ospreyflow-geo-bins";
const GEO_BINS_LAYER_ID = "ospreyflow-geo-bins-heat";

// B18's own snail trail (`spec/02_GLASS_FRONTEND.md` §3.5, `08_
// ACCEPTANCE_SCENARIOS.md`) — two MapLibre layers over one source: the
// accumulated path so far (a `LineString`) and the current position (the
// most recent revealed sighting, a `Point`). Native MapLibre layers, not
// added to the Sigma `mapGraph` above — a sighting is a point-in-time
// observation, not a working-set node, and has no place in that graph.
const SNAIL_TRAIL_SOURCE_ID = "ospreyflow-snail-trail";
const SNAIL_TRAIL_LINE_LAYER_ID = "ospreyflow-snail-trail-line";
const SNAIL_TRAIL_POINT_LAYER_ID = "ospreyflow-snail-trail-point";

function snailTrailFeatureCollection(
  revealedSightings: readonly Sighting[],
): GeoJSON.FeatureCollection {
  const coordinates = revealedSightings.map((s) => [s.lon, s.lat]);
  const features: GeoJSON.Feature[] = [];
  if (coordinates.length >= 2) {
    features.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates },
      properties: {},
    });
  }
  const current = coordinates.at(-1);
  if (current) {
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: current },
      properties: { current: true },
    });
  }
  return { type: "FeatureCollection", features };
}

function geoBinsFeatureCollection(geoBins: readonly GeoBin[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: geoBins.map((bin) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [bin.centroid_lon, bin.centroid_lat] },
      properties: { count: bin.count },
    })),
  };
}

type MapNodeAttributes = {
  x: number;
  y: number;
  lat: number;
  lng: number;
  size: number;
  label?: string;
};
type MapEdgeAttributes = Record<string, never>;

let pmtilesProtocol: PMTilesProtocol | null = null;

/** Idempotent — `MapView` may mount more than once per page lifetime
 * (switching away from and back to the Map view), but MapLibre's global
 * protocol registry must only ever gain one `pmtiles` handler.
 *
 * The instance is kept rather than discarded now: authorised sources are
 * registered against it per provider (`pmtilesAuth.ts`), which is what
 * puts the bearer token on the basemap's own tile reads. */
function ensurePmtilesProtocolRegistered(): PMTilesProtocol {
  if (pmtilesProtocol) return pmtilesProtocol;
  const protocol = new PMTilesProtocol();
  maplibregl.addProtocol("pmtiles", protocol.tile);
  pmtilesProtocol = protocol;
  return protocol;
}

/** Whether this browser offers WebGL 2, which both drawing libraries need (MapLibre 6; Sigma 4). */
function webgl2Available(): boolean {
  try {
    return document.createElement("canvas").getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

function buildMapGraph(
  graph: WorkingSetGraph,
  nodeCoordinates: ReadonlyMap<string, { lat: number; lng: number }>,
): Graph<MapNodeAttributes, MapEdgeAttributes> {
  const mapGraph = new Graph<MapNodeAttributes, MapEdgeAttributes>({
    multi: true,
    type: "mixed",
  });
  graph.forEachNode((nodeId) => {
    const coords = nodeCoordinates.get(nodeId);
    if (!coords) return;
    const node = graph.getNodeAttribute(nodeId, "data");
    const name = node.properties?.["name"];
    mapGraph.addNode(nodeId, {
      x: 0,
      y: 0, // overwritten by bindMaplibreLayer's own projection immediately after bind
      lat: coords.lat,
      lng: coords.lng,
      size: 6,
      label: typeof name === "string" ? name : undefined,
    });
  });
  // Only an edge whose *both* endpoints resolved a coordinate — an edge to
  // an absent node would be a dangling reference in `mapGraph`.
  graph.forEachEdge((edgeId, _attrs, source, target) => {
    if (
      mapGraph.hasNode(source) &&
      mapGraph.hasNode(target) &&
      !mapGraph.hasEdge(edgeId)
    ) {
      mapGraph.addEdgeWithKey(edgeId, source, target, {});
    }
  });
  return mapGraph;
}

export interface MapViewProps {
  /** The shared working set — read only. Never mutated by this component;
   * see the module docstring for why a local clone is rendered instead. */
  graph: WorkingSetGraph;
  provider: PublicMapProvider;
  nodeCoordinates: ReadonlyMap<string, { lat: number; lng: number }>;
  /** Attached to every request MapLibre makes to `apiBaseUrl` — currently
   * only the site-image proxy route (`packages/glass-shared/src/site/api.ts`'s `siteImageUrl`)
   * needs this, since MapLibre's native `image` source has no other way
   * to carry a bearer token. Both optional: a caller with no site feature
   * mounted (or no `apiBaseUrl` to compare against) gets plain requests,
   * same as before this prop existed. */
  apiBaseUrl?: string;
  bearerToken?: string;
  /** Server-side-binned event density (`AnalyticsPort.geo_bins`,
   * `02_GLASS_FRONTEND.md` §3.5's "Heat map" row) — rendered as a native
   * MapLibre `heatmap` layer. Point clustering (Supercluster) for
   * individual un-binned markers is explicitly deferred to later work;
   * nothing in
   * A1-A11 needs it. Defaults to empty so a caller with no cross-filter
   * wiring yet (an existing test harness) draws no heat layer. */
  geoBins?: readonly GeoBin[];
  /** B18's own snail trail — sightings already filtered to "revealed so
   * far" by the caller's own playback fraction (`playback/math.ts`'s
   * `itemsUpTo`), not the full window's population; this component only
   * ever renders exactly what it is given. `undefined`/empty draws no
   * trail layer at all. */
  snailTrail?: readonly Sighting[];
  /** Fired once the underlying `maplibregl.Map` exists, so a sibling
   * feature (`site/SiteCalibrationWizard.tsx`) can add its own
   * sources/layers directly — this component knows nothing about sites
   * itself, only that something else might want its map instance. */
  onMapReady?: (map: MapLibreMap) => void;
  /** Fired on a plotted node click — `08_ACCEPTANCE_SCENARIOS.md` A3's
   * "select the hotspot cells" mechanism: a grid-cell `Location` is a
   * plotted node here (`buildMapGraph`), so clicking it is how an analyst
   * actually performs A3's own step, per `App.tsx`'s wiring into
   * `crossfilter/store.ts`'s `selectedNodeIds`. */
  onNodeClick?: (nodeId: string) => void;
  /** P4, the basemap switch (`02_GLASS_FRONTEND.md` §3.5): the providers the analyst may switch
   * among (`providers.ts`'s `switchableProviders`, from `GET /v1/map/providers` alone). `provider`
   * is the one the map opens on; with fewer than two here no switch is drawn. */
  providers?: readonly PublicMapProvider[];
  /** P4, the place search over the case's gazetteer (`places.ts`'s `searchPlaces`, bound to the
   * case). Absent, no search is drawn. */
  searchPlaces?: SearchPlaces;
  /** P6, the case's gazetteers beside the place search (`gazetteers.ts`, bound to the case and the
   * person's `run_pipelines`). Absent, no panel is drawn. */
  gazetteers?: GazetteerControls;
}

/** How close a found place is shown: a village fills the view, a city's centre is legible. */
export const PLACE_ZOOM = 13;

const EMPTY_GEO_BINS: readonly GeoBin[] = [];

const EMPTY_SIGHTINGS: readonly Sighting[] = [];

export function MapView({
  graph,
  provider,
  nodeCoordinates,
  apiBaseUrl,
  bearerToken,
  geoBins = EMPTY_GEO_BINS,
  snailTrail = EMPTY_SIGHTINGS,
  onMapReady,
  onNodeClick,
  providers,
  searchPlaces,
  gazetteers,
}: MapViewProps) {
  // The basemap the analyst chose (P4); the caller's `provider` until they choose another. A chosen
  // id the list no longer holds falls back to the caller's, never to a provider not offered.
  const [chosenId, setChosenId] = useState(provider.id);
  const [placesVersion, setPlacesVersion] = useState(0);
  const active = providers?.find((p) => p.id === chosenId) ?? provider;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  // Read inside the `load` handler below, which is registered once at map
  // creation and would otherwise close over whatever `geoBins` was at that
  // moment — a ref keeps it current without re-registering the handler
  // (which lives on the *other* effect, keyed on `[graph, provider, ...]`,
  // not on `geoBins`) every time new bins arrive.
  const geoBinsRef = useRef(geoBins);
  geoBinsRef.current = geoBins;
  const snailTrailRef = useRef(snailTrail);
  snailTrailRef.current = snailTrail;
  // Same reasoning as `geoBinsRef` — `sigma.on("clickNode", ...)` is
  // registered once, in the mount effect below, and would otherwise close
  // over whichever `onNodeClick` App.tsx happened to pass on that render
  // (typically a fresh inline closure every render).
  const onNodeClickRef = useRef(onNodeClick);
  onNodeClickRef.current = onNodeClick;
  // Set by the mount effect below when `checkBasemapAvailable` 404s — Stage 3a's own rehearsal
  // finding, 23 September 2026: a missing local PMTiles build used to leave this view a silent
  // blank canvas rather than telling the operator what to do about it.
  const [basemapUnavailable, setBasemapUnavailable] = useState<string | null>(null);
  // Set when MapLibre cannot start a graphics context (ADR-014 Amendment 2): 6.x dropped WebGL 1, so a
  // browser or device without WebGL 2 would otherwise leave this view a blank panel.
  const [noWebgl2, setNoWebgl2] = useState(false);
  // Nothing in the view has a map position (`mapStart.ts`): said in words over the map.
  const [nothingPlaced, setNothingPlaced] = useState(false);
  // Holds the real teardown for whichever mount actually ran — `mount()` below is async (the
  // basemap preflight check awaits a fetch), so the cleanup a synchronous effect body would
  // normally return can't yet reference the map/sigma instance it creates.
  const cleanupRef = useRef<(() => void) | null>(null);
  // The basemap and its overlays take the theme's palette (ADR-070), so the map is drawn again when
  // the theme changes; it once painted the dark theme's colours in either (9 October 2026).
  const [theme, setTheme] = useState(currentTheme());
  useEffect(() => onThemeChange(setTheme), []);

  useEffect(() => {
    if (!containerRef.current) return;
    const SEQ_HEX = activePalette().seq;
    setBasemapUnavailable(null);
    setNoWebgl2(false);
    let cancelled = false;

    async function mount(): Promise<void> {
      let basemapCentre: BasemapCentre | null = null;
      if (active.kind === "vector" && active.source) {
        const sourceUrl = resolvePmtilesSourceUrl(active.source, apiBaseUrl ?? "");
        // Before the availability check, not after: the check can return early on a 404, and the
        // registration has to be in place for *this* provider's URL by the time the style below
        // asks MapLibre to open `pmtiles://<sourceUrl>`. Registering it here rather than in the
        // mount-once effect above is deliberate — the URL and the token are both per-provider
        // and per-session, and neither is known in an effect with an empty dependency list.
        const tiles = registerAuthorisedPmtilesSource(
          ensurePmtilesProtocolRegistered(),
          sourceUrl,
          bearerToken,
        );
        try {
          await checkBasemapAvailable(sourceUrl, bearerToken);
        } catch (err) {
          if (err instanceof BasemapUnavailableError) {
            if (!cancelled) setBasemapUnavailable(err.message);
            return;
          }
          throw err;
        }
        try {
          const header = await tiles.getHeader();
          basemapCentre = header;
        } catch {
          // A basemap whose header cannot be read still draws; the map opens on the whole world.
        }
      }
      if (cancelled || !containerRef.current) return;
      // Sigma 4 needs WebGL 2 as MapLibre 6 does (WS4b; Sigma 3 ran on WebGL 1), and its constructor, which runs first,
      // throws without it: asked here, so the view says so in words rather than going blank.
      if (!webgl2Available()) {
        setNoWebgl2(true);
        return;
      }

      const mapGraph = buildMapGraph(graph, nodeCoordinates);
      setNothingPlaced(mapGraph.order === 0);
      const labels = await glyphsServed();
      if (cancelled || !containerRef.current) return;
      const style = resolveBundledStyle(active.style, active, apiBaseUrl ?? "", { labels });
      const start = mapStart(mapGraph.order, basemapCentre);
      // The overlay takes the theme's palette (owner, 10 October 2026): sigma's own grey
      // defaults were unreadable over the light basemap — markers, links and labels alike.
      const overlay = overlayColours(activePalette());
      const sigma =
        start.kind === "fit"
          ? new Sigma<MapNodeAttributes, MapEdgeAttributes>(mapGraph, containerRef.current, {
              // Sigma 4 takes colours as styles (Sigma 3 took `defaultNodeColor` and the like as settings).
              styles: {
                nodes: [
                  DEFAULT_STYLES.nodes,
                  { color: { attribute: "color", defaultValue: overlay.marker }, labelColor: overlay.label },
                ],
                edges: [DEFAULT_STYLES.edges, { color: { attribute: "color", defaultValue: overlay.link } }],
              },
              // Sigma 4 reads its settings here only (GG2a's finding; `keyboard/sigma-settings.spec.ts`).
              settings: MAP_SIGMA_SETTINGS,
            })
          : null;
      sigma?.on("clickNode", ({ node }) => onNodeClickRef.current?.(node));

      // `attributionControl: false` stays on 6.x (ADR-014 Amendment 2, decision 2): CVE-2026-85061 is
      // fixed from 6.4.1, but the trust boundary is now the library's allow list, and this component's
      // own text node, below, needs no trust in it — no attribution string reaches `innerHTML`.
      //
      // `bindMaplibreLayer`'s own type declares its `sigma` parameter as the
      // library's default-generic `Sigma` (`Sigma<Attributes, Attributes,
      // Attributes>`), which TypeScript's invariant `Settings<N, E, G>` usage
      // makes it reject our more specific `Sigma<MapNodeAttributes,
      // MapEdgeAttributes>` for — a real generic-variance mismatch against a
      // third-party type, not a real runtime concern: the library only ever
      // reads `attrs.lat`/`attrs.lng` off nodes generically.
      // `transformRequest` attaches the bearer token to any request MapLibre
      // makes to this deployment's own API — currently only the site-image
      // proxy route (`packages/glass-shared/src/site/api.ts`'s `siteImageUrl`), since that is the one
      // MapLibre-fetched resource this checkpoint puts behind auth. Inert
      // for the PMTiles basemap (fetched through the `pmtiles://` protocol
      // handler, never this callback) and for any tier 3/4 provider's URL,
      // which is not under the Conduit's own `/v1/` (`conduitRequest.ts`).
      const transformRequest = bearerToken
        ? (url: string): RequestParameters | undefined =>
            conduitRequest(url, apiBaseUrl ?? "", bearerToken, window.location.origin)
        : undefined;

      const mapOptions = { style, attributionControl: false as const, transformRequest };
      let layer: { map: MapLibreMap; clean: () => void };
      try {
        layer =
          sigma !== null
            ? bindMaplibreLayer(sigma as unknown as Sigma, { mapOptions })
            : {
                // Nothing to plot: the graph layer would fit the camera to an undefined box.
                map: new maplibregl.Map({
                  container: containerRef.current,
                  center: start.kind === "view" ? start.center : [0, 0],
                  zoom: start.kind === "view" ? start.zoom : 1,
                  ...mapOptions,
                }),
                clean: () => undefined,
              };
      } catch (err) {
        // 6.x needs WebGL 2 and its `Map` throws this without it (ADR-014 Amendment 2, decision 4).
        // Anything else is not this view's to hide.
        sigma?.kill();
        if (err instanceof maplibregl.GPUInitializationError) {
          if (!cancelled) setNoWebgl2(true);
          return;
        }
        throw err;
      }
      mapRef.current = layer.map;
      // The graph layer fits the camera to the plotted nodes' own box exactly (its `fitBounds`
      // runs with no padding), so a boundary marker and its label sat clipped at the viewport
      // edge (owner, 10 October 2026 — seen on the deck's fraud captures, and true of any mast at
      // the fitted view's edge). One small ease outward gives every boundary marker its label.
      if (sigma !== null) {
        const camera = sigma.getCamera();
        camera.setState({ ratio: camera.ratio * 1.25 });
        // `@sigma/layer-maplibre` 4.0.1 moves the map after the camera only on a render once the map has loaded (its own
        // `load` handler, added in `bindMaplibreLayer`, comes first), and this ease is drawn before then: without one
        // more render the map keeps the view before the ease, every marker off its place (WS4b; `map-tiles.spec.ts`,
        // "each marker is drawn on its place on the map").
        layer.map.once("load", () => sigma.scheduleRender());
      }
      onMapReady?.(layer.map);

      // `load` fires once the style and its own sources have finished
      // loading — the documented point at which `addSource`/`addLayer` for
      // anything not already declared in the style spec is safe.
      layer.map.on("load", () => {
        if (layer.map.getSource(GEO_BINS_SOURCE_ID)) return;
        layer.map.addSource(GEO_BINS_SOURCE_ID, {
          type: "geojson",
          data: geoBinsFeatureCollection(geoBinsRef.current),
        });
        layer.map.addLayer({
          id: GEO_BINS_LAYER_ID,
          type: "heatmap",
          source: GEO_BINS_SOURCE_ID,
          paint: {
            "heatmap-weight": ["interpolate", ["linear"], ["get", "count"], 0, 0, 50, 1],
            "heatmap-intensity": 1,
            "heatmap-radius": 24,
            "heatmap-opacity": 0.75,
            "heatmap-color": [
              "interpolate",
              ["linear"],
              ["heatmap-density"],
              0,
              "rgba(0,0,0,0)",
              0.2,
              SEQ_HEX[0],
              0.4,
              SEQ_HEX[1],
              0.6,
              SEQ_HEX[3],
              0.8,
              SEQ_HEX[4],
              1,
              SEQ_HEX[5],
            ],
          },
        });

        if (!layer.map.getSource(SNAIL_TRAIL_SOURCE_ID)) {
          layer.map.addSource(SNAIL_TRAIL_SOURCE_ID, {
            type: "geojson",
            data: snailTrailFeatureCollection(snailTrailRef.current),
          });
          layer.map.addLayer({
            id: SNAIL_TRAIL_LINE_LAYER_ID,
            type: "line",
            source: SNAIL_TRAIL_SOURCE_ID,
            filter: ["==", ["geometry-type"], "LineString"],
            // A sighting trail is data: the sequential ramp, not brass (ADR-097).
            paint: { "line-color": overlay.trail, "line-width": 2, "line-opacity": 0.85 },
          });
          layer.map.addLayer({
            id: SNAIL_TRAIL_POINT_LAYER_ID,
            type: "circle",
            source: SNAIL_TRAIL_SOURCE_ID,
            filter: ["==", ["geometry-type"], "Point"],
            paint: {
              "circle-color": overlay.trailPoint,
              "circle-radius": 6,
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 1.5,
            },
          });
        }
      });

      // ADR-086: a sash changes the map's box without a window resize; the observer tells both
      // the map and the graph layer drawn over it.
      const observer =
        typeof ResizeObserver === "function" && containerRef.current
          ? new ResizeObserver(() => {
              layer.map.resize();
              sigma?.resize();
            })
          : null;
      if (containerRef.current) observer?.observe(containerRef.current);

      cleanupRef.current = () => {
        observer?.disconnect();
        mapRef.current = null;
        layer.clean();
        sigma?.kill();
      };
    }

    void mount();

    return () => {
      cancelled = true;
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [graph, active, nodeCoordinates, apiBaseUrl, bearerToken, onMapReady, theme]);

  useEffect(() => {
    const map = mapRef.current;
    const source = map?.getSource(GEO_BINS_SOURCE_ID) as GeoJSONSource | undefined;
    source?.setData(geoBinsFeatureCollection(geoBins));
  }, [geoBins]);

  useEffect(() => {
    const map = mapRef.current;
    const source = map?.getSource(SNAIL_TRAIL_SOURCE_ID) as GeoJSONSource | undefined;
    source?.setData(snailTrailFeatureCollection(snailTrail));
  }, [snailTrail]);

  return (
    <div style={{ width: "100%", height: "100%", position: "relative" }}>
      <div
        ref={containerRef}
        style={{
          width: "100%",
          height: "100%",
          display: basemapUnavailable || noWebgl2 ? "none" : undefined,
        }}
      />
      {/* Stage 3a's own rehearsal finding, 23 September 2026: a missing local PMTiles build
          used to leave this view a silent blank canvas — this names the gap instead, the same
          "tell the operator exactly what is missing" shape `services/api/config.py`'s
          fail-fast-on-missing-`OIDC_JWKS_URL` already establishes. */}
      {basemapUnavailable && (
        <div
          role="alert"
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: 24,
            textAlign: "center",
            color: "var(--text-primary)",
            background: "var(--surface-app)",
          }}
        >
          <strong style={{ color: "var(--warning)" }}>Basemap not built</strong>
          <span style={{ fontSize: "var(--fs-11)", color: "var(--text-secondary)" }}>
            {basemapUnavailable}
          </span>
        </div>
      )}
      {/* MapLibre 6 needs WebGL 2 (ADR-014 Amendment 2): said in words, with what the person can do. */}
      {noWebgl2 && (
        <div
          role="alert"
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: 24,
            textAlign: "center",
            color: "var(--text-primary)",
            background: "var(--surface-app)",
          }}
        >
          <strong style={{ color: "var(--warning)" }}>The map needs WebGL 2</strong>
          <span style={{ fontSize: "var(--fs-11)", color: "var(--text-secondary)" }}>
            This browser or device does not offer WebGL 2, so the map cannot be drawn. Try another browser, update
            this one, or turn on hardware acceleration in its settings. The graph and the other views are not
            affected.
          </span>
        </div>
      )}
      {!basemapUnavailable && !noWebgl2 && (
        <div
          style={{
            position: "absolute",
            bottom: 4,
            right: 8,
            fontSize: 11,
            color: "var(--text-secondary)",
            background: "var(--surface-raised)",
            padding: "2px 6px",
            borderRadius: "var(--r-control)",
            pointerEvents: "none",
          }}
        >
          {active.attribution}
          {active.licence_note ? ` — ${active.licence_note}` : ""}
        </div>
      )}
      {!basemapUnavailable && !noWebgl2 && nothingPlaced && (
        <div
          role="status"
          style={{
            position: "absolute",
            top: "var(--sp-8)",
            left: "50%",
            transform: "translateX(-50%)",
            padding: "var(--sp-6) var(--sp-12)",
            background: "var(--surface-panel)",
            border: "1px solid var(--border-subtle)",
            borderRadius: "var(--r-overlay)",
            color: "var(--text-secondary)",
            fontSize: "var(--fs-12)",
            pointerEvents: "none",
          }}
        >
          Nothing in this view has a map position. A location on a site plan is shown under Add site.
        </div>
      )}
      {/* `00_ARCHITECTURE.md` §1.2: "the map UI should show a
          hosted-provider indicator whenever a tier 3 layer is live" —
          `client_scope !== "open"` covers tier 3 and any proxied non-open
          tier 4 profile alike. A tile-request pattern over a sensitive AOI
          is itself an intelligence leak independent of tile content (same
          section), so this is a standing analyst-facing caution, not a
          licensing footnote. */}
      {active.client_scope !== "open" && (
        <div
          style={{
            position: "absolute",
            top: 8,
            right: 8,
            fontSize: "var(--fs-11)",
            color: "var(--warning)",
            background: "var(--surface-panel)",
            border: "1px solid var(--warning)",
            borderRadius: "var(--r-chip)",
            padding: "2px 10px",
            pointerEvents: "none",
          }}
        >
          Hosted provider — {active.client_scope}
        </div>
      )}
      {((providers !== undefined && providers.length > 1) || searchPlaces || gazetteers) && (
        <div className="map-controls">
          {providers !== undefined && (
            <BasemapSwitch providers={providers} chosen={active.id} onChoose={setChosenId} />
          )}
          {searchPlaces && (
            <PlaceSearch
              // A gazetteer added or removed changes what the search offers: an answer is asked again.
              asOf={placesVersion}
              search={searchPlaces}
              onGo={(place) =>
                mapRef.current?.jumpTo({ center: [place.lon, place.lat], zoom: PLACE_ZOOM })
              }
            />
          )}
          {gazetteers && (
            <CaseGazetteerPanel
              {...gazetteers}
              onChanged={() => setPlacesVersion((version) => version + 1)}
            />
          )}
        </div>
      )}
    </div>
  );
}
