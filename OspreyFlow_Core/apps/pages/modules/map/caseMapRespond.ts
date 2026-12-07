// The case map that responds (0.7.5 batch 7, piece 3; R31; the owner on batch 6's map: "looks very bland" and "not responsive"), wired by
// `case-map.page.ts` once the map has loaded. It reads each place's detail, the chosen place and its words from the data block's `respond`
// key (`server/caseMapRespond.ts`), and asks the Conduit for nothing.
//
//  - THE HOVER CARD. The pointer over a place (or its shape) shows a small card: its name, its type, where in words, and its events where
//    the page has them. The same card shows for the place `]` and `[` step to. **A hover card never takes the pointer** (ADR-064: a hover
//    popup anchored at the pointer caught the click that followed): it is MapLibre's own popup, anchored at the place and offset from it,
//    and the stylesheet gives it `pointer-events: none` (`packages/design/caseMap.css`), so a click goes to the map.
//  - PRESS FOR DETAIL. Pressing a place (or Enter on the place `]` stepped to) opens its detail in the panel beside the map (the page's own
//    `#case-map-detail`, drawn on the server when the address names a place, moved beside the map here), marks its row in the places
//    table, brings the row into view when the table is on screen, and says so in the live line. Esc or Close closes it.
//  - LAYERS SWITCHED IN PLACE. The panel's switches (the pack's checkboxes, drawn by the server) turn the map's own layers on and off at
//    once (`setLayoutProperty` visibility; nothing reloads), and the line under them says what is shown. 3D and North up, flat change
//    which buildings and shapes are drawn, so the switches are applied again after either; a layer switched off stays off. The
//    container reports what the map is drawing, read from the map itself (`data-shown-layers`).
//  - CROWDED PLACES GROUPED. A group (MapLibre's own clustering of the places source, `caseMapLayers.ts`) shows a card with its count in
//    words, and pressing it zooms in until it splits.
//  - THE TABLE, BOTH WAYS. A row's link (`&place=<index>`, whole with scripts off) moves the map to its place and opens its detail in place,
//    with no reload; the address follows, so a reload shows the same.
//
// Everything is built with `createElement` and `textContent`; no markup as a string, no style written (the stylesheet gives the card its
// look; MapLibre places the popup), no colour of its own.
import { Popup } from "maplibre-gl";
import type { GeoJSONSource, MapGeoJSONFeature, MapMouseEvent, SymbolLayerSpecification } from "maplibre-gl";

import type { CaseMapContext } from "./caseMapContext.js";
import { CLUSTERS_LAYER, CLUSTER_COUNT_LAYER, LINKS_LAYER, PLACES_LAYER, PLACES_SOURCE, SHAPES_3D_LAYER, SHAPES_EDGE_LAYER, SHAPES_LAYER } from "./caseMapLayers.js";
import { BASEMAP_SOURCE, BUILDINGS_3D_LAYER, BUILDINGS_FLAT_LAYER } from "./caseMapLogic.js";
import { HEAT_LAYER_ID } from "./heatLayer.js";

interface RespondPlace {
  where: string;
  events: number | null;
  links: string[];
  /** FC4 (C-2237b): the place's Provenance address, as the server gave it. */
  provenance?: string;
}

interface RespondData {
  places: RespondPlace[];
  chosen: number | null;
  words: Record<string, string>;
}

/** The card's distance from the place it is anchored at, in CSS pixels: never under the pointer that is over the place. */
const CARD_OFFSET = 22;

function respondOf(context: CaseMapContext): RespondData | undefined {
  const block = context.data["respond"] as Partial<RespondData> | undefined;
  if (!block || !Array.isArray(block.places) || block.places.length !== context.data.places.length || typeof block.words !== "object" || block.words === null) return undefined;
  const ok = block.places.every((p) => typeof p.where === "string" && (p.events === null || (Number.isInteger(p.events) && p.events >= 0)) && Array.isArray(p.links) && p.links.every((l) => typeof l === "string"));
  if (!ok) return undefined;
  const chosen = Number.isInteger(block.chosen) && (block.chosen as number) >= 0 && (block.chosen as number) < block.places.length ? (block.chosen as number) : null;
  return { places: block.places, chosen, words: block.words };
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

export function wireRespond(context: CaseMapContext): void {
  const respond = respondOf(context);
  if (!respond) return;
  const { map, data, region, container, said } = context;
  const word = (key: string): string => respond.words[key] ?? "";
  const eventsWords = (n: number): string => (n === 1 ? word("eventsOne") : word("eventsMany").replace("{n}", n.toLocaleString("en-GB")));
  const canvas = map.getCanvas();

  // The panel beside the map: the page's own detail, moved there from above the places table.
  // The key and layers, in the map's side panel since PV-MAP item 5.
  const side = document.getElementById("case-map-side");
  const panel = document.getElementById("case-map-detail");
  if (side && panel) side.prepend(panel);
  const table = document.getElementById("case-map-places");

  // ---------------------------------------------------------------------------------------------------- the hover card
  const card = new Popup({ closeButton: false, closeOnClick: false, closeOnMove: false, focusAfterOpen: false, offset: CARD_OFFSET, className: "case-map-card", maxWidth: "18rem" });
  const cardBody = (title: string, lines: string[]): HTMLElement => {
    const body = element("div");
    body.append(element("strong", title, "case-map-card__name"));
    for (const line of lines) body.append(element("span", line, "case-map-card__line"));
    return body;
  };
  const showCardAt = (lngLat: [number, number], body: HTMLElement, mark: string): void => {
    card.setLngLat(lngLat).setDOMContent(body);
    if (!card.isOpen()) card.addTo(map);
    container.setAttribute("data-card", mark);
  };
  const showCard = (i: number): void => {
    const place = data.places[i];
    const detail = respond.places[i];
    if (!place || !detail) return;
    const lines = [place.type, detail.where, ...(detail.events === null ? [] : [eventsWords(detail.events)])];
    showCardAt([place.lng, place.lat], cardBody(place.name, lines), String(i));
  };
  const hideCard = (): void => {
    card.remove();
    container.removeAttribute("data-card");
  };

  // ---------------------------------------------------------------------------------------------------- the detail
  const rowLinks = (): HTMLAnchorElement[] => Array.from(table?.querySelectorAll<HTMLAnchorElement>("a[data-place]") ?? []);
  const unmark = (): void => {
    for (const a of rowLinks()) a.removeAttribute("aria-current");
    for (const s of Array.from(table?.querySelectorAll(".case-map__chosen") ?? [])) s.remove();
  };
  const mark = (i: number, bringIntoView: boolean): void => {
    unmark();
    const link = rowLinks().find((a) => a.dataset["place"] === String(i));
    if (!link) return;
    link.setAttribute("aria-current", "true");
    link.after(element("span", ` ${word("chosen")}`, "case-map__chosen"));
    // Into view only when the table is already on screen: never pulled away from the map the person is pressing.
    if (bringIntoView && table) {
      const box = table.getBoundingClientRect();
      if (box.bottom > 0 && box.top < window.innerHeight) link.closest("tr")?.scrollIntoView({ block: "nearest" });
    }
  };
  const address = (i: number | null): void => {
    const url = new URL(window.location.href);
    if (i === null) url.searchParams.delete("place");
    else url.searchParams.set("place", String(i));
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  };
  let open: number | null = null;
  const close = (): void => {
    if (open === null || !panel) return;
    const hadFocus = panel.contains(document.activeElement);
    panel.hidden = true;
    panel.replaceChildren();
    unmark();
    open = null;
    container.removeAttribute("data-detail");
    address(null);
    if (said) said.textContent = word("closedDetail");
    if (hadFocus) canvas.focus();
  };
  const openDetail = (i: number, how: { move: "ease" | "jump" | "none"; fromMap: boolean; quiet?: boolean }): void => {
    const place = data.places[i];
    const detail = respond.places[i];
    if (!place || !detail || !panel) return;
    const heading = element("h2", place.name);
    heading.id = "case-map-detail-heading";
    const list = element("dl", undefined, "case-map-detail__list");
    const pair = (key: string, value: string): void => {
      list.append(element("dt", key), element("dd", value));
    };
    pair(word("detailType"), place.type);
    pair(word("detailWhere"), detail.where);
    if (detail.events !== null) pair(word("detailEvents"), eventsWords(detail.events));
    const links = detail.links.length > 0 ? element("ul") : element("p", word("noLinks"));
    for (const l of detail.links) links.append(element("li", l));
    const shut = element("button", word("close"), "case-map-detail__close");
    shut.type = "button";
    shut.addEventListener("click", close);
    const actions = element("p");
    actions.append(shut);
    // FC4 (C-2237b): the place's Provenance, the address the server gave it (the place's index, never an id).
    const provenance: HTMLElement[] = [];
    if (typeof detail.provenance === "string") {
      const a = element("a", word("provenance"), "govuk-link");
      a.href = detail.provenance;
      a.setAttribute("data-respond", "provenance");
      const p = element("p");
      p.append(a);
      provenance.push(p);
    }
    panel.replaceChildren(heading, list, element("h3", word("detailLinks")), links, ...provenance, actions);
    panel.hidden = false;
    open = i;
    container.setAttribute("data-detail", String(i));
    mark(i, how.fromMap);
    if (how.move === "ease") map.easeTo({ center: [place.lng, place.lat], duration: 300 });
    else if (how.move === "jump") map.jumpTo({ center: [place.lng, place.lat] });
    showCard(i);
    address(i);
    if (said && !how.quiet) said.textContent = word("opened").replace("{name}", place.name);
  };

  // ---------------------------------------------------------------------------------------------------- the pointer
  const pressable = (): string[] => [PLACES_LAYER, CLUSTERS_LAYER, SHAPES_LAYER].filter((id) => map.getLayer(id) !== undefined);
  const under = (event: MapMouseEvent): MapGeoJSONFeature | undefined => {
    const found = map.queryRenderedFeatures(event.point, { layers: pressable() }) as MapGeoJSONFeature[];
    // A place's own symbol, then a group, before the shape either stands on.
    return found.find((f) => f.layer.id === PLACES_LAYER) ?? found.find((f) => f.layer.id === CLUSTERS_LAYER) ?? found[0];
  };
  const groupOf = (f: MapGeoJSONFeature): { id: number; count: number; at: [number, number] } | undefined => {
    if (f.layer.id !== CLUSTERS_LAYER || f.geometry.type !== "Point") return undefined;
    const [lng, lat] = f.geometry.coordinates as [number, number];
    return { id: Number(f.properties["cluster_id"]), count: Number(f.properties["point_count"]), at: [lng, lat] };
  };
  map.on("mousemove", (event: MapMouseEvent) => {
    const f = under(event);
    container.classList.toggle("case-map--pointing", f !== undefined);
    if (f === undefined) {
      if (container.hasAttribute("data-card")) hideCard();
      return;
    }
    const group = groupOf(f);
    if (group) {
      const mark = "group:" + String(group.id);
      if (container.getAttribute("data-card") !== mark) showCardAt(group.at, cardBody(word("group").replace("{n}", group.count.toLocaleString("en-GB")), []), mark);
      return;
    }
    const i = Number(f.properties["i"]);
    if (container.getAttribute("data-card") !== String(i)) showCard(i);
  });
  canvas.addEventListener("mouseleave", () => {
    container.classList.remove("case-map--pointing");
    hideCard();
  });
  map.on("click", (event: MapMouseEvent) => {
    const f = under(event);
    if (f === undefined) return;
    const group = groupOf(f);
    if (group) {
      // Pressing a group zooms in until it splits (MapLibre's own answer for the zoom it parts at).
      hideCard();
      void (map.getSource(PLACES_SOURCE) as GeoJSONSource | undefined)
        ?.getClusterExpansionZoom(group.id)
        .then((zoom) => map.easeTo({ center: group.at, zoom: zoom + 0.01, duration: 400 }))
        .catch(() => map.easeTo({ center: group.at, zoom: map.getZoom() + 2, duration: 400 }));
      return;
    }
    openDetail(Number(f.properties["i"]), { move: "none", fromMap: true });
  });

  // ---------------------------------------------------------------------------------------------------- the keys
  // `]` and `[` are the page's own (it centres the place and says its name); the card follows the same step, counted the same way.
  let at = -1;
  canvas.addEventListener("keydown", (event: KeyboardEvent) => {
    const n = data.places.length;
    if ((event.key === "]" || event.key === "[") && n > 0) {
      at = event.key === "]" ? (at + 1) % n : (at - 1 + n) % n;
      showCard(at);
    } else if (event.key === "Enter" && at >= 0) {
      openDetail(at, { move: "none", fromMap: true });
      event.preventDefault();
    }
  });
  region.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    hideCard();
    close();
  });

  // ---------------------------------------------------------------------------------------------------- the table
  table?.addEventListener("click", (event: MouseEvent) => {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>("a[data-place]");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const i = Number(link.dataset["place"]);
    if (!Number.isInteger(i) || i < 0 || i >= data.places.length) return;
    event.preventDefault();
    openDetail(i, { move: "ease", fromMap: false });
  });
  // The server's own Close link (drawn when the address names a place) closes in place.
  panel?.addEventListener("click", (event: MouseEvent) => {
    const link = (event.target as Element | null)?.closest('[data-respond="close"]');
    if (!link) return;
    event.preventDefault();
    close();
  });
  wireLayers(context, word);
  // A place named in the address: the map centred on it and its detail beside the map from the start.
  if (respond.chosen !== null) openDetail(respond.chosen, { move: "jump", fromMap: false, quiet: true });
}

/** The layer switches (part 5): each changes the map at once, and the page says what is shown. */
function wireLayers(context: CaseMapContext, word: (key: string) => string): void {
  const { map, region, container } = context;
  let inputs = Array.from(document.querySelectorAll<HTMLInputElement>('#case-map-side input[name="layer"]'));
  // The heat switch is offered once the page asks for the heat layer; when the read drew nothing, the map has no layer to switch.
  for (const input of inputs) if (input.value === "heat" && map.getLayer(HEAT_LAYER_ID) === undefined) input.parentElement?.remove();
  inputs = inputs.filter((input) => input.isConnected);
  const line = document.getElementById("case-map-layers-shown");
  const on = (value: string): boolean => inputs.find((input) => input.value === value)?.checked ?? true;
  const names = (map.getStyle().layers ?? []).filter((l) => l.type === "symbol" && "source" in l && l.source === BASEMAP_SOURCE).map((l) => l.id);
  // The places' own names, as the layer was drawn, put back when Names is switched on again (typed as the layer's own layout field).
  type TextField = NonNullable<SymbolLayerSpecification["layout"]>["text-field"];
  const placeNames = map.getLayer(PLACES_LAYER) ? (map.getLayoutProperty(PLACES_LAYER, "text-field") as TextField) : undefined;
  const set = (id: string, show: boolean): void => {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", show ? "visible" : "none");
  };
  const visible = (id: string): boolean => map.getLayer(id) !== undefined && (map.getLayoutProperty(id, "visibility") ?? "visible") === "visible";
  const report = (): void => {
    const said = inputs.filter((input) => input.checked).map((input) => word("layer-" + input.value));
    if (line) line.textContent = said.length === 0 ? word("shownNone") : word("shownSome").replace("{names}", said.join(", "));
    const drawing: string[] = [];
    if (visible(PLACES_LAYER)) drawing.push("places");
    if (visible(LINKS_LAYER)) drawing.push("links");
    if (visible(SHAPES_LAYER)) drawing.push("shapes");
    if (visible(BUILDINGS_FLAT_LAYER) || visible(BUILDINGS_3D_LAYER)) drawing.push("buildings");
    if (names.some(visible)) drawing.push("names");
    if (visible(HEAT_LAYER_ID)) drawing.push("heat");
    container.setAttribute("data-shown-layers", drawing.join(","));
    // The tilt the reading was taken at, so a test reads what is drawn once 3D has settled, never a timer.
    container.setAttribute("data-shown-pitch", map.getPitch().toFixed(0));
  };
  const apply = (): void => {
    const raised = container.getAttribute("data-3d") === "on";
    set(PLACES_LAYER, on("places"));
    set(CLUSTERS_LAYER, on("places"));
    set(CLUSTER_COUNT_LAYER, on("places"));
    set(LINKS_LAYER, on("links"));
    set(SHAPES_LAYER, on("shapes"));
    set(SHAPES_EDGE_LAYER, on("shapes"));
    set(SHAPES_3D_LAYER, on("shapes") && raised);
    set(BUILDINGS_FLAT_LAYER, on("buildings") && !raised);
    set(BUILDINGS_3D_LAYER, on("buildings") && raised);
    for (const id of names) set(id, on("names"));
    if (map.getLayer(PLACES_LAYER) && placeNames !== undefined) map.setLayoutProperty(PLACES_LAYER, "text-field", on("names") ? placeNames : "");
    set(HEAT_LAYER_ID, on("heat"));
    report();
  };
  for (const input of inputs) input.addEventListener("change", apply);
  // 3D and North up, flat (the page's own buttons, whose handlers run first) choose which buildings and shapes are drawn: applied again.
  for (const button of region.querySelectorAll<HTMLButtonElement>('button[data-action="three-d"], button[data-action="north-up"]')) button.addEventListener("click", apply);
  // What the map draws is read from the map again each time it is idle, never only after a switch: a layer anything else brings back is
  // reported as drawn.
  map.on("idle", report);
  report();
}
