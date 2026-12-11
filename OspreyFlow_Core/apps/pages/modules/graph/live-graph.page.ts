// The case's live graph (slices GG2e1 and GG2e2; ADR-152 decisions 1, 3, 5 and 6; scenario GW): a page entry of the graph module, built
// into the production bundle by `apps/pages/scripts/assets.mjs` under the `graph` folder's allowance, and loaded by `tree-govuk/live-graph.njk` alone.
//
// It opens the case's stream on the page's own origin (the page service's proxy, `server/stream.ts`, which signs the stream in as the
// person on the server: no credential reaches the browser), runs the shared delta client and store over it (`liveLogic.ts`), and draws the
// store's graph with `mountGraph`: the first snapshot mounts it, and each change after brings the drawing into line with the store. Each
// item is named by its label, never its id (rule 7).
//
// AE3 adds *Export the chart* (`liveChart.ts`, `liveChartCapture.ts`): the gate first, then the picture.
//
// GG2e2 adds the canvas's read-only actions (`OFFERED_LIVE_ACTIONS`: zoom, fit, the legend, the focus ring, the walks, the focused item
// announced, L through its links) and the live Matrix (`liveMatrix.ts`, GG2d's rows over the store's graph, in GG2d's grid keys), which
// carries the selection to the canvas and back, shows a row on the graph, and sorts links by strength and rarity once a sort is asked.
// GG2h2 adds *Labels* (one picker for each type on the canvas, kept in this browser only: `liveLabels.ts`) and the legend's value icons.
// GG2h1 adds an item's own picture (*Set picture…* in the item's menu, the panel's Picture part, sent as one form upload through the
// forwarder: `livePictures.ts`), each item's picture drawn inside it from the batch read, and *Icons* (one picker for each type on the
// canvas, kept in this browser only: `liveIcons.ts`).
// GA1e: after *Show all on graph* under an Ask & Chat answer, the answer named in the address (`answer=`) has its nodes selected once the graph
// is drawn, and the first brought into view, as the workspace does (`liveAnswer.ts`).
// No inline style attribute and no markup written as a string (decision 3): text is set with `textContent`, elements made with
// `createElement`, and the one CSSOM write is `setCanvasHeight`, the named helper.
import { adoptEmptyState } from "./liveEmptyState.js";
import { checkedIn, choiceControl } from "./choice.js";
import { PICTURE_ACCEPT, bindEntityThumbnail, checkPictureFile, chosenLabelFrom, entityPictureFor, glyphImageUri, glyphMarkup, litSet, loadEntityPictures, onEntityPicturesChange, screenMarking } from "@ospreyflow/glass-shared";
import type { WorkingSet, WorkingSetGraph } from "@ospreyflow/glass-shared";

import { attachGrid } from "../matrix/grid.js";
import { NODE_SIZE, PICTURED_NODE_SIZE, mountGraph } from "./index.js";
import { THIN_ABOVE, chooseLabels, labelsShownSays } from "./liveLabelThinning.js";
import { lookOf, sizeByLinks } from "./liveLook.js";
import { ICON_WORDS, choiceOfValue, iconPickersOf, iconStore, nodeImageOf, ownPictureOf } from "./liveIcons.js";
import { PICTURE_WORDS, depictableTypes, depictionsOf, legalBasisOf, pictureApiFor, pictureCalls, picturesToRead } from "./livePictures.js";
import { drawingUri, thumbnailOf } from "./liveThumbnail.js";
import { attachResolution, opensLinkMenu } from "./liveResolutionUi.js";
import type { GraphHandle } from "./index.js";
import { linkTypeName } from "@ospreyflow/glass-shared";
import { LIVE_ACTION_WORDS, itemLabel, legendOf, linkSaid, linkStep, nodeSaid, useChosenLabels } from "./liveActions.js";
import { LABEL_WORDS, entityTypesOf, iconSaid, labelStore, legendIconsOf, pickersOf } from "./liveLabels.js";
import type { EntityTypeLike, StorageLike } from "./liveLabels.js";
import { attachExpansion } from "./liveExpandUi.js";
import { BAR_WORDS, drawSelectionBar } from "./liveSelectionBar.js";
import type { SelectionBarModel } from "./liveSelectionBar.js";
import { MAX_CHOSEN, SELECTION_WORDS, SELECT_WORDS, chosenFromSearch, connectChosenHref, selectionActionsOf, shiftChoice } from "./liveSelection.js";
import { ARRANGE_WORDS, LAYOUT_CHOICES, isDrawn, layoutOf, removeNodes } from "./liveArrange.js";
import { GROUP_WORDS, bubbleOf, bubblesSaid, latestAnswers } from "./liveGroups.js";
import { MARK_WORDS, boardHref, boardOf, markCalls, reasonOf } from "./liveMarks.js";
import { CHART_WORDS, chartCalls, chartItemsOf, chartOffered, exportChart } from "./liveChart.js";
import type { ChartDeps, ChartOutcome, ExportRights } from "./liveChart.js";
import { captureChartImage } from "./liveChartCapture.js";
import type { BubblesBy } from "./liveGroups.js";
import { collapseView, groupLabel } from "@ospreyflow/glass-shared";
import type { Community } from "@ospreyflow/glass-shared";
import { dragTargets, nudgeFor } from "@ospreyflow/glass-shared";
import { INSPECTOR_WORDS, provenancePlain } from "@ospreyflow/glass-shared";
import type { LayoutMode } from "@ospreyflow/glass-shared";
import type { SelectionAction } from "./liveSelection.js";
import type { Legend } from "./liveActions.js";
import { startLive } from "./liveLogic.js";
import { answerParam, answerSelection, readConversation } from "./liveAnswer.js";
import { attachMetrics, centreOn } from "./liveMetricsUi.js";
import { attachExplain } from "./liveExplainUi.js";
import type { LiveWords, SocketLike } from "./liveLogic.js";
import { DEFAULT_LIVE_QUERY, matrixOf, selectionOf, sortController } from "./liveMatrix.js";
import { LIT_WORDS, litSelection, litWindowOf, readLitLive } from "./liveLit.js";
import { PLAY_WORDS, clockOver, dayOf, itemTimes, nothingToPlay, rangeOf, readFirstSeen, saidEvery } from "./livePlayback.js";
import type { Clock, FirstSeenAnswer } from "./livePlayback.js";
import type { LiveQuery, LiveTable } from "./liveMatrix.js";
import { cycle } from "./savedViewLogic.js";
import { attachInspector } from "./liveInspector.js";
import { startTimeline } from "./liveTimeline.js";
import type { Selected } from "./liveInspector.js";
import { PATH_WORDS, findPaths, lightRoute, routeCycle, routeSaid, tableHref } from "./livePaths.js";
import type { LiveRoute } from "./livePaths.js";
import { GRAPH_MAP_WORDS, graphMapHref, playOnGraphMapHref, playable } from "../../server/views/batch7GraphMapWords.js";
import { provenanceHref } from "../../server/views/itemProvenanceWords.js";
import { FROM_GRAPH_WORDS, evidenceChooseHref, placeHref } from "../../server/views/boardsFromGraphWords.js";

interface PageData {
  page: string;
  case: string;
  /** GG3h: the timeline's window, as the page's address gave it. */
  window?: { from: string; to: string; fromWords: string; toWords: string };
  /** Batch 8 (R50 D): the weekly grid's chosen cells, from the address. */
  cells?: { weekday: number; hour: number }[];
  /** Batch 8 (R50 D): the timeline's strip axis, and what is lit said in words when cells are chosen. */
  timeline?: { t0: string; t1: string; litSays?: string };
  /** F02 (the visual sweep): the case's own count of dated events, the one the timeline's summary says; absent when it was not read. */
  datedEvents?: number;
  words: LiveWords & { canvasLabel: string; connecting: string; noName: string; showBelow?: string; showBelowSays?: string };
  /** The R54 fixes' review (N2): whether the reader holds the right to investigate, as the page read it; absent when it could not. */
  investigates?: boolean;
  /** FE5 (R97): what the case's search chose for How are these connected?, 2 to 25 ids (`server/searchConnect.ts`). */
  choose?: string[];
  /** FC2 (R97): the route How are these connected? found, as this reader may see it (`server/analyse.ts`): lit on the graph. */
  analyseLit?: { nodes: string[]; edges: string[] };
  /** FC9 (R94 (2)): whether the reader holds the rights a board's writes need (`submit_data`, `investigate`); absent when not read. */
  submits?: boolean;
}

/** The canvas's height, the one CSSOM write this module makes (decision 3's named helper). G4 GRAPH (d, B; R79): the window's height
 * less what is above the canvas on a first view (the frame, the title row and the toolbar), never under 480px (its height before), so the graph and its side
 * column fill the window and the canvas grows with a taller one. 510px on a 900px window. P3 (R225): the case's navigation is one row now,
 * so 31px less is above the canvas at 1280 and 1440 (372px, from 403px), and the allowance follows it (390px, from 420px): GP6. */
const CANVAS_LEAST_PX = 480;
const CANVAS_ABOVE_PX = 390;
/** The canvas's height for the window as it is now, in whole pixels (the one helper writes them). */
const canvasHeightNow = (): number => Math.max(CANVAS_LEAST_PX, Math.round(window.innerHeight - CANVAS_ABOVE_PX));
/** The drawing's margin inside the canvas's edges (Sigma's `stagePadding`, 30px by default), clear of the selection bar at the foot. */
const STAGE_PADDING_PX = 80;
/** The gap kept between the drawing and the legend's box (the review's S1). */
const LEGEND_GAP_PX = 16;
/** The most items whose drawn extent is worked out after each render: past it the page says none, as it measures every label. */
const EXTENT_MOST = 2000;
/** PV-GRAPH: a graph this small draws every item's label (none thinned by Sigma's label grid) and an item with no picture at the size of
 * one with a picture, as the prototype draws them, large enough to see and to take with the pointer. A larger graph keeps Sigma's
 * thinning and `NODE_SIZE`, which the frame budget is measured with. */
const SMALL_GRAPH_MOST = 200;
/** N7: a link's weight in pixels, the prototype's 1.4, and 2.4 for the links of an item chosen. */
const LINK_WEIGHT = 1.4;
const LINK_WEIGHT_CHOSEN = 2.4;
/** Labels per cell of Sigma's label grid that no small graph reaches: every label is drawn. */
const ALL_LABELS = 10_000;
function setCanvasHeight(element: HTMLElement, pixels: number): void {
  element.style.height = `${pixels}px`;
}
/** The selection bar's height, so the legend ends above it (the B1 items 1-4 review, S2; `graphPage.css`); listed in `PATTERNS.md`. */
function setSelectionHeight(element: HTMLElement, pixels: number): void {
  element.style.setProperty("--selection-height", `${pixels}px`);
}

function pageData(): PageData | undefined {
  try {
    const data = JSON.parse(document.getElementById("page-data")?.textContent ?? "") as PageData;
    return data.page === "live-graph" && typeof data.case === "string" ? data : undefined;
  } catch {
    return undefined;
  }
}

/** Whether the person's session still stands: a plain same-origin read of the home page, which sends a signed-out person to sign in. */
async function sessionStands(): Promise<boolean> {
  try {
    const answer = await fetch("/", { redirect: "manual", credentials: "same-origin", headers: { Accept: "text/html" } });
    return !(answer.type === "opaqueredirect" || answer.status === 401);
  } catch {
    return true;
  }
}

const byId = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  if (text !== undefined) made.textContent = text;
  return made;
};

/**
 * Batch 8 (R50 E): *Hide this section* folds the sections under the graph in place, rather than drawing the page again: the sections are
 * hidden, the control says how to bring them back, and the address says it too (`&below=hidden`), so a reload keeps it. With scripts off
 * the link draws the page with none of them.
 */
function foldBelow(): void {
  const hide = document.querySelector<HTMLAnchorElement>('a[data-action="hide-below"]');
  const below = byId("graph-below");
  if (!hide || !below) return;
  const hideWords = hide.textContent ?? "";
  const says = hide.nextSibling;
  const hideSays = says?.textContent ?? "";
  const folds = Array.from(below.querySelectorAll<HTMLDetailsElement>(":scope > details"));
  const data = pageData();
  hide.addEventListener("click", (event) => {
    event.preventDefault();
    const hiding = !folds[0]?.hidden;
    for (const fold of folds) fold.hidden = hiding;
    hide.textContent = hiding ? (data?.words.showBelow ?? hideWords) : hideWords;
    if (says) says.textContent = hiding ? ` ${data?.words.showBelowSays ?? ""}` : hideSays;
    const url = new URL(window.location.href);
    url.searchParams.delete("below");
    if (hiding) url.searchParams.append("below", "hidden");
    window.history.replaceState(null, "", url.toString());
    hide.focus();
  });
}

function start(): void {
  const data = pageData();
  const region = byId("live-graph");
  const canvas = byId("graph");
  const status = byId("live-graph-status");
  if (!data || !region || !canvas || !status) return;
  region.hidden = false;
  // Batch 8 (R50 C): the toolbar's canvas controls, outside the region (the toolbar's first control is a link, there with scripts off).
  const toolbarCanvas = byId("live-graph-toolbar-canvas");
  if (toolbarCanvas) toolbarCanvas.hidden = false;
  // The owner's look at 17:08, item 4, and P3 (R225): Tools (once More), the toolbar's one menu. A tool chosen there acts and More closes, the focus back on
  // More unless the tool moved it (a dialog it opened); Escape inside it, or a press outside it, closes it the same way.
  const more = document.querySelector<HTMLDetailsElement>("details.live-graph__more");
  const moreSummary = more?.querySelector<HTMLElement>("summary") ?? null;
  const closeMore = (refocus: boolean): void => {
    if (!more?.open) return;
    const within = more.contains(document.activeElement);
    more.open = false;
    if (refocus && within) moreSummary?.focus();
  };
  more?.querySelector(".live-graph__more-items")?.addEventListener("click", (event) => {
    if ((event.target as Element | null)?.closest("button")) closeMore(true);
  });
  more?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !more.open) return;
    event.preventDefault();
    closeMore(true);
  });
  document.addEventListener("pointerdown", (event) => {
    if (more && !more.contains(event.target as Node)) closeMore(false);
  });
  // The B1 items 1-4 review, S4: More is drawn only while it holds a tool the reader is offered; each tool keeps its own conditions,
  // set by `hidden` wherever the module decides them, so More follows them as they change.
  // P3 (R225): More is now Tools, the toolbar's one menu: its canvas controls' group, hidden with scripts off, is shown here, and the
  // graph's pages (plain links, the server's) are offered with or without a script, so Tools stays while it holds either.
  const moreItems = more?.querySelector<HTMLElement>(".live-graph__more-items") ?? null;
  if (moreItems) moreItems.hidden = false;
  const morePages = more?.querySelectorAll(".live-graph__more-links a").length ?? 0;
  const syncMore = (): void => {
    if (!more || !moreItems) return;
    const offered = morePages > 0 || Array.from(moreItems.children).some((tool) => !(tool as HTMLElement).hidden);
    if (!offered) closeMore(false);
    more.hidden = !offered;
  };
  if (moreItems) new MutationObserver(syncMore).observe(moreItems, { subtree: true, attributes: true, attributeFilter: ["hidden"], childList: true });
  syncMore();
  /** A tool under More given the focus back (its dialog closed): More itself, while More is closed. */
  const focusTool = (tool: HTMLElement | null): void => {
    if (tool && more?.contains(tool) && !more.open) moreSummary?.focus();
    else tool?.focus();
  };
  // The Preview's graph gaps, item 3: the jumps and the keyboard's help, behind How to use the graph, name what the module draws.
  for (const id of ["live-graph-jumps", "live-graph-help"]) {
    const part = byId(id);
    if (part) part.hidden = false;
  }
  // G4 GRAPH (d, row 8): Drawn, Group and the picture of the item chosen, moved under the side column's Inspector, which alone names
  // the item (the owner's look at 17:08, item 1). The server draws it in the region hidden with scripts off, so the side column's
  // markup holds no control then (GW138).
  const chosenPanel = byId("live-graph-panel");
  const inspectorParts = byId("inspector");
  if (chosenPanel && inspectorParts) inspectorParts.after(chosenPanel);
  // The owner's answer 2: the ranking's figures in the side column. 0.7.5 P5 (the owner's 7c): Metrics is no panel of its own but one of
  // Analyse's tabs, so the figures go into the Analyse panel (under its tab's own words), which the toolbar's Ranking button folds.
  const rankingSection = byId("live-metrics");
  const analyseBody = byId("analyse") ?? document.querySelector<HTMLElement>('[data-panel-body="connections"]');
  if (rankingSection && analyseBody) {
    // Where the panel is the slot's own words ("Nothing to show here yet."), they give way to the figures.
    if (analyseBody.matches("[data-panel-body]")) for (const said of Array.from(analyseBody.children)) if (said !== rankingSection) (said as HTMLElement).hidden = true;
    analyseBody.append(rankingSection);
  }
  // Batch 8 (R50 E): the matrix, under the graph in its own fold, is drawn from the live graph: its controls shown, its sentence hidden.
  const matrixScripted = byId("live-matrix-scripted");
  if (matrixScripted) matrixScripted.hidden = false;
  byId("live-matrix-scripts-off")?.setAttribute("hidden", "");
  foldBelow();
  startTimeline(data.timeline);
  byId("live-graph-scripts-off")?.setAttribute("hidden", "");
  status.textContent = data.words.connecting;
  setCanvasHeight(canvas, canvasHeightNow());
  window.addEventListener("resize", () => setCanvasHeight(canvas, canvasHeightNow()));
  const announce = byId("live-graph-announce");
  const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
  // GG2h2: the reader's label choice, kept in this browser only (or for this page, where its storage is refused), and their own icons.
  const storage = (): StorageLike | undefined => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };
  const labels = labelStore(storage);
  useChosenLabels((node) => chosenLabelFrom(labels.choices(), node as never));
  // GG2h1: the reader's own icon for each type, kept in this browser only; the types it covers take over from the value icons.
  const icons = iconStore(storage);
  let ownIcons = new Set(Object.keys(icons.choices()));
  let entityTypes: EntityTypeLike[] = [];
  /** Whether the ontology's one read (below) has answered: until it has, nothing says it failed (B2G1). */
  let ontologyRead: "pending" | "read" | "failed" = "pending";
  // GG3h: Select what is lit and its Undo (declared here: the selection's actions read it).
  const lits = litSelection();

  let handle: GraphHandle | undefined;
  let working: WorkingSet | undefined;
  let legend: Legend = legendOf([]);
  let focused: string | null = null;
  let ring: string[] = [];
  let link: string | null = null;
  let lit: string[] = [];
  let query: LiveQuery = { ...DEFAULT_LIVE_QUERY };
  const selection = selectionOf();
  const sorts = sortController(data.case, { csrf });
  const graph = (): WorkingSetGraph | undefined => working?.graph;

  const labelOfId = (id: string): string | undefined => {
    const node = graph()?.hasNode(id) ? graph()?.getNodeAttribute(id, "data") : undefined;
    return node ? itemLabel(node) : undefined;
  };
  // GG3d1: the inspector, in PL8b's frame's `inspector` panel: the focused item, or the link L reached.
  const inspectorBox = byId("inspector");
  // GG3d2: a change selects the new link once its replace delta is in the store (it may come before the change's own answer, or after).
  let relinkTo: string | null = null;
  const relink = (): void => {
    const g = graph();
    if (relinkTo === null || !g?.hasEdge(relinkTo)) return;
    link = relinkTo;
    relinkTo = null;
    inspect();
  };
  const inspector = inspectorBox
    ? attachInspector({
        caseId: data.case,
        place: { caseId: data.case, ...(data.window ? { window: { from: data.window.from, to: data.window.to } } : {}) },
        box: inspectorBox,
        csrf,
        changeSlot: byId("inspector-change-slot"),
        said: byId("inspector-said"),
        relink: (newId) => {
          relinkTo = newId;
          relink();
        },
        // FE4 (R97): the item open in the Inspector offers Expand, as the selection bar does: to an Editor, never for a drawn item.
        expand: {
          offered: (id) => expansion.canChange() && !isDrawn(dataOf(id) as never),
          run: (id) => expansion.expand(id),
        },
        // PV-GRAPH item 5: Show on the map (the trail's own subjects played there, any other item on the graph's map) and Relationships
        // (Find connections, From the item's name), the addresses the page's own other ways to them make.
        jumps: (id, details) => {
          const name = labelOfId(id);
          return {
            map: playable(details.type) && !isDrawn(dataOf(id) as never) ? playOnGraphMapHref(data.case, id) : graphMapHref(data.case),
            relationships: `/cases/connections?case=${encodeURIComponent(data.case)}${name ? `&from_name=${encodeURIComponent(name)}` : ""}`,
          };
        },
        // PV-GRAPH item 5: an item named in Links in this case, selected as choosing it on the canvas selects it.
        go: (id) => {
          if (!graph()?.hasNode(id)) return;
          ring = [id];
          focused = id;
          link = null;
          show();
        },
      })
    : null;
  let edgeTypes: { name: string; label?: string | null; from: string[]; to: string[]; system?: boolean }[] = [];
  const inspect = (): void => {
    const g = graph();
    if (!inspector || !g) return;
    let selected: Selected = { kind: "none" };
    if (link !== null && g.hasEdge(link)) {
      const edge = g.getEdgeAttribute(link, "data");
      const source = g.source(link);
      const target = g.target(link);
      selected = {
        kind: "link",
        id: link,
        details: { type: edge.type, from: labelOfId(source) ?? "", to: labelOfId(target) ?? "", classification: edge.handling?.classification, interval: (edge as { interval?: { valid_from: string; valid_to?: string | null } | null }).interval ?? null, properties: (edge.properties ?? {}) as Record<string, unknown> },
        source: g.hasNode(source) ? (g.getNodeAttribute(source, "data") as never) : undefined,
        // GG3d2: the link as the store holds it, and its ends' types, for *Change this link*.
        edge: { ...(edge as never as object), id: link } as never,
        sourceType: g.hasNode(source) ? g.getNodeAttribute(source, "data").type : "",
        targetType: g.hasNode(target) ? g.getNodeAttribute(target, "data").type : "",
      };
    } else if (focused !== null && g.hasNode(focused)) {
      const node = g.getNodeAttribute(focused, "data");
      const links: Record<string, number> = {};
      // PV-GRAPH item 5: each link's other end, by its name as the canvas labels it, for Links in this case.
      const neighbours: { id: string; linkType: string; name: string; type: string }[] = [];
      for (const id of g.edges(focused)) {
        const type = g.getEdgeAttribute(id, "data").type;
        links[type] = (links[type] ?? 0) + 1;
        const other = g.opposite(focused, id);
        neighbours.push({ id: other, linkType: type, name: labelOfId(other) ?? "", type: (g.getNodeAttribute(other, "data") as { type?: string } | undefined)?.type ?? "item" });
      }
      // G4 GRAPH (d, row 8): its provenance as the stream sent it, for the Inspector's Provenance part: how many source records, never which.
      const p = node.provenance as { state?: unknown; first_seen?: unknown; last_confirmed?: unknown; sources?: unknown; sources_withheld?: unknown } | undefined;
      const provenance =
        p && typeof p.state === "string" && typeof p.first_seen === "string"
          ? { state: p.state, firstSeen: p.first_seen, lastConfirmed: typeof p.last_confirmed === "string" ? p.last_confirmed : null, sources: Array.isArray(p.sources) ? p.sources.length : 0, withheld: p.sources_withheld === true }
          : undefined;
      selected = { kind: "node", id: focused, details: { type: node.type, classification: node.handling?.classification, properties: (node.properties ?? {}) as Record<string, unknown>, links, neighbours, ...(provenance ? { provenance } : {}) } };
    }
    inspector.select(selected, edgeTypes);
  };
  const counts = (): void => {
    if (!handle) return;
    canvas.setAttribute("data-drawn-items", String(handle.graph.order));
    canvas.setAttribute("data-drawn-links", String(handle.graph.size));
    // Where the first items drawn sit (GG2f1a: an expansion leaves them where they were), by place alone, never by id (rule 7). Four places:
    // Sigma fits the drawing to the canvas, so a screen step can be a small part of a graph unit (GG2g2).
    const drawnGraph = handle.graph;
    canvas.setAttribute("data-layout", drawnGraph.nodes().slice(0, 50).map((id) => `${Number(drawnGraph.getNodeAttribute(id, "x")).toFixed(4)},${Number(drawnGraph.getNodeAttribute(id, "y")).toFixed(4)}`).join(";"));
  };
  // A group shown as one, and why (GG4i3): the selected item's panel, the item's menu and the explanation's panel.
  const explain = attachExplain({
    caseId: data.case,
    csrf,
    canvas,
    graph: () => graph(),
    labelOf: (id) => labelOfId(id) ?? "",
    say: (words) => {
      const box = byId("live-graph-notice");
      if (box) box.textContent = words;
    },
  });
  // The expansion (GG2f1a): Enter, the item's menu, Show links among the view, and the prompts.
  const expansion = attachExpansion({
    caseId: data.case,
    csrf,
    investigates: typeof data.investigates === "boolean" ? data.investigates : null,
    canvas,
    region,
    graph: () => graph(),
    focused: () => focused,
    nameOf: (id) => labelOfId(id) ?? "",
    selected: () => ring,
    isDrawn: (id) => isDrawn(dataOf(id) as never),
    // The item's own entries: the pathfinder (GG4g2), the suppression mark (GG2g4), Set picture… (GG2h1), then why its group is shown as one (GG4i3), last.
    // Batch 7 (R32, R62): *Play on the map* on a vehicle or a person heads them, so the entries that were there keep their places from the end and
    // End still reaches the last of them (spec 02 §3.1d; `keyboard/live-graph.spec.ts` LM5, LF1; `keyboard/graph-map-switch.spec.ts` GS3).
    nodeItems: (id) => [...playItems(id), ...provenanceItems(id), ...boardItems(id), ...pathItems(id), ...markItems(id), ...pictureItems(id), ...explain.menuItems(id)],
    selectFirst: (id) => {
      if (ring.includes(id)) return;
      ring = [id];
      focused = id;
      show();
    },
    selectionActions: () => selectionNow().map((action) => ({ says: SELECTION_WORDS[action], act: () => doAction(action) })),
  });
  /** Batch 7 (R32, R62): *Play on the map* on a vehicle or a person not drawn by hand: the graph's map (R68) with the item to play, a
   * plain address, so the trail chooses it there by its index and the id stops on the server. */
  const caseOfPage = data.case;
  const playItems = (id: string): { says: string; act: () => void }[] => {
    const item = dataOf(id) as { type?: unknown } | undefined;
    if (typeof item?.type !== "string" || !playable(item.type) || isDrawn(item as never)) return [];
    return [{ says: GRAPH_MAP_WORDS.playOnMap, act: () => window.location.assign(playOnGraphMapHref(caseOfPage, id)) }];
  };
  /** FC4 (C-2135; rule 13, `menu-item-provenance`): the item's Provenance page, a plain address, as the Inspector's Provenance. */
  const provenanceItems = (id: string): { says: string; act: () => void }[] => [
    { says: INSPECTOR_WORDS.provenance, act: () => window.location.assign(provenanceHref(caseOfPage, id)) },
  ];
  /** FC9 (R94 (2)): *Add to a board* and *Attach evidence…*, to a holder of Submit data, each the chooser's plain address for the item;
   * the routes decide all the same. */
  const boardItems = (id: string): { says: string; act: () => void }[] =>
    data.submits === true
      ? [
          { says: FROM_GRAPH_WORDS.addToBoard, act: () => window.location.assign(placeHref(caseOfPage, id)) },
          { says: FROM_GRAPH_WORDS.attachEvidence, act: () => window.location.assign(evidenceChooseHref(caseOfPage, id)) },
        ]
      : [];
  // GG2g1: links hidden for this reader alone (Delete on a link L reached), shown again by Show hidden links; nothing is sent.
  const hiddenLinks = new Set<string>();
  const showHidden = region.querySelector<HTMLButtonElement>('button[data-action="show-hidden-links"]');
  const typeOfEdge = (id: string): string | undefined => (graph()?.hasEdge(id) ? graph()?.getEdgeAttribute(id, "data").type : undefined);
  const applyLegend = (): void => {
    if (!handle) return;
    const hidden = legend.hidden();
    handle.graph.forEachEdge((id) => handle?.graph.setEdgeAttribute(id, "hidden", hidden.includes(typeOfEdge(id) ?? "") || hiddenLinks.has(id)));
    canvas.setAttribute("data-hidden-links", String(handle.graph.filterEdges((id) => handle?.graph.getEdgeAttribute(id, "hidden") === true).length));
    for (const id of [...hiddenLinks]) if (!handle.graph.hasEdge(id)) hiddenLinks.delete(id);
    if (showHidden) showHidden.hidden = hiddenLinks.size === 0;
  };
  showHidden?.addEventListener("click", () => {
    hiddenLinks.clear();
    applyLegend();
    handle?.renderer.refresh();
    canvas.focus();
  });

  // --------------------------------------------------------------------------------------------------------- the selection bar (GG2g1)
  const barBox = byId("live-graph-selection");
  // The B1 items 1-4 review, S2: the bar's own height, so the legend ends above it (`graphPage.css`, --selection-height).
  const stageBox = byId("live-graph-stage");
  if (barBox && stageBox && typeof ResizeObserver === "function") {
    new ResizeObserver(() => {
      if (!barBox.hidden) setSelectionHeight(stageBox, Math.ceil(barBox.getBoundingClientRect().height));
    }).observe(barBox);
  }
  const barCount = byId("live-graph-selection-count");
  const barActions = byId("live-graph-selection-actions");
  const drawBar = (): void => {
    if (!barBox || !barCount || !barActions) return;
    barBox.hidden = ring.length === 0;
    barCount.textContent = ring.length === 0 ? "" : SELECT_WORDS.selected(ring.length);
    drawSelectionBar(barActions, selectionBarModel());
  };
  /** 0.7.5 N2: the bar's eight actions (REPORT 4a): Expand (or Show links), Provenance and Show on the map inline; the rest the reader is
   * offered, in More; Remove from the case apart; Clear (Esc). Each is an action the page already had (`selectionNow`, the item menu's
   * Provenance, Play on the map, Add to a board, Attach evidence), none new. */
  const selectionBarModel = (): SelectionBarModel => {
    const now = selectionNow();
    const said = (action: SelectionAction) => ({ says: SELECTION_WORDS[action], act: () => doAction(action) });
    const one = ring.length === 1 ? (ring[0] as string) : undefined;
    const item = one === undefined ? undefined : (dataOf(one) as { type?: unknown } | undefined);
    const playsOnMap = one !== undefined && typeof item?.type === "string" && playable(item.type) && !isDrawn(item as never);
    return {
      inline: [
        ...now.filter((a) => a === "expand" || a === "linksAmong").map(said),
        ...(one === undefined ? [] : [{ says: BAR_WORDS.provenance, href: provenanceHref(caseOfPage, one) }]),
        { says: BAR_WORDS.showOnMap, href: one !== undefined && playsOnMap ? playOnGraphMapHref(caseOfPage, one) : graphMapHref(caseOfPage) },
      ],
      more: [
        ...now.filter((a) => a === "connectChosen" || a === "manualSplit" || a === "undoLit").map(said),
        ...(one === undefined ? [] : boardItems(one).map((b) => ({ says: b.says, act: b.act }))),
      ],
      remove: now.includes("remove") ? said("remove") : null,
      clear: { says: BAR_WORDS.clear, act: () => doAction("clear") },
    };
  };
  const doAction = (action: SelectionAction): void => {
    if (action === "remove") return removeSelected();
    if (action === "connectChosen") return void window.location.assign(connectChosenHref(data.case, ring));
    if (action === "undoLit") {
      const back = lits.undoTo(ring);
      if (back === null) return;
      lits.forget();
      ring = back.filter((id) => graph()?.hasNode(id));
      focused = ring[0] ?? focused;
      show();
      canvas.focus();
      return;
    }
    if (action === "manualSplit" && ring.length === 2) return resolution.open("split", ring[0] as string, ring[1] as string);
    if (action === "expand" && ring[0] !== undefined) expansion.expand(ring[0]);
    else if (action === "linksAmong") expansion.linksAmong([...ring]);
    else if (action === "clear") {
      ring = [];
      show();
      canvas.focus();
    }
  };

  // ------------------------------------------------------------------------------------------ the selection, the panel, the region
  /** FE5: the search's choice as it arrived (the focus and the selection) and its words, until either changes. */
  let arrival: { state: string; says: string } | undefined;
  /** N7 (R249; the prototype's lines): every link at 1.4 in the secondary ink, the chosen items' links at 2.4 in the primary ink and each
   * saying its kind in words, no other link with a word. Both inks are tokens. Only on a graph a page draws whole; a larger one keeps Sigma's
   * own thin lines, which the frame budget is measured with. The canvas says what was drawn (`data-link-weights`, `-colours`, `-lit`, `-labelled`). */
  const styleLinks = (h: GraphHandle, chosen: ReadonlySet<string>): void => {
    if (h.graph.order > SMALL_GRAPH_MOST) return;
    const style = getComputedStyle(canvas);
    const quiet = style.getPropertyValue("--text-secondary").trim();
    const heavy = style.getPropertyValue("--text-primary").trim();
    const weights = new Set<number>();
    const colours = new Set<string>();
    let lit = 0;
    let labelled = 0;
    h.graph.forEachEdge((id, a, source, target) => {
      const on = chosen.has(source) || chosen.has(target);
      const size = on ? LINK_WEIGHT_CHOSEN : LINK_WEIGHT;
      const colour = on ? heavy : quiet;
      const type = typeOfEdge(id);
      const label = on && type !== undefined ? linkTypeName(type, []) : "";
      if (a["size"] !== size) h.graph.setEdgeAttribute(id, "size", size);
      if (colour !== "" && a["color"] !== colour) h.graph.setEdgeAttribute(id, "color", colour);
      if ((a["label"] ?? "") !== label) h.graph.setEdgeAttribute(id, "label", label);
      weights.add(size);
      if (colour !== "") colours.add(colour);
      if (on) lit += 1;
      if (label !== "") labelled += 1;
    });
    canvas.setAttribute("data-link-weights", [...weights].sort((x, y) => x - y).join(","));
    canvas.setAttribute("data-link-colours", [quiet, heavy].filter((c) => colours.has(c)).join(","));
    canvas.setAttribute("data-links-lit", String(lit));
    canvas.setAttribute("data-links-labelled", String(labelled));
  };
  const show = (): void => {
    const g = graph();
    // An item taken out by any reader's change leaves the selection (GG2g2).
    if (g) ring = ring.filter((id) => g.hasNode(id));
    if (handle) {
      const now = [...new Set([...(focused === null ? [] : [focused]), ...ring])].filter((id) => handle?.graph.hasNode(id));
      for (const id of lit) if (!now.includes(id) && handle.graph.hasNode(id)) handle.graph.setNodeAttribute(id, "highlighted", false);
      for (const id of now) handle.graph.setNodeAttribute(id, "highlighted", true);
      lit = now;
      // The owner's look at 17:08, item 2: the item chosen ringed (the halo), and no other.
      const chosen = focused;
      handle.graph.forEachNode((id, a) => {
        const ringed = id === chosen;
        if ((a["halo"] === true) !== ringed) handle?.graph.setNodeAttribute(id, "halo", ringed);
      });
      canvas.setAttribute("data-halo", chosen !== null && handle.graph.hasNode(chosen) ? "1" : "0");
      styleLinks(handle, new Set(now));
      handle.renderer.refresh();
    }
    const node = focused !== null && g?.hasNode(focused) ? g.getNodeAttribute(focused, "data") : undefined;
    // The owner's look at 17:08, item 1: the item chosen is named in the column by the Inspector alone; the canvas carries its name, as
    // it carries how many are chosen, so a reader of the page (and its walks) knows which it is before the Inspector's read returns.
    canvas.setAttribute("data-selected-name", node ? (labelOfId(focused as string) ?? "") : "");
    const panelDrawn = byId("live-graph-panel-drawn");
    if (panelDrawn) {
      const board = node ? boardOf(node as never) : null;
      panelDrawn.replaceChildren(...(board === null ? [] : [document.createTextNode(MARK_WORDS.drawn)]));
      if (board) {
        const link = el("a", MARK_WORDS.editOnBoard);
        link.href = boardHref(data.case, board);
        panelDrawn.append(document.createTextNode(" "), link);
      }
    }
    // FE5: while the selection is still the search's choice as it arrived, what was chosen is what is said; any change says the item.
    const arrived = arrival !== undefined && arrival.state === `${focused ?? ""}|${ring.join(",")}` ? arrival.says : undefined;
    if (arrived === undefined) arrival = undefined;
    if (announce) announce.textContent = arrived ?? (node ? [nodeSaid(node, g?.edges(focused as string).length ?? 0, LIVE_ACTION_WORDS), iconSaid(node, entityTypes, ownIcons)].filter((said) => said !== null).join(", ") : "");
    canvas.setAttribute("data-selected", String(ring.length));
    if (handle && focused !== null && handle.graph.hasNode(focused)) {
      const at = handle.renderer.graphToViewport({ x: Number(handle.graph.getNodeAttribute(focused, "x")), y: Number(handle.graph.getNodeAttribute(focused, "y")) });
      canvas.setAttribute("data-focused-screen", `${Math.round(at.x)},${Math.round(at.y)}`);
    }
    // The selected item's group, if it is in one, and why (GG4i3).
    explain.panelFor(node ? focused : null);
    drawBar();
    inspect();
    drawPicturePart();
    // The canvas's selection carried to the Matrix (`canvas-selection-carried-to-the-matrix`).
    selection.fromCanvas(ring);
    markSelected();
  };
  // The bar's Expand and Show links wait for the reader's level (GG2g1).
  expansion.onLevel(() => {
    if (clearButton) clearButton.hidden = !expansion.canChange();
    show();
  });

  // ------------------------------------------------------------------------------------------ arranging and clearing (GG2g2)
  const noticeBox = byId("live-graph-notice");
  // Batch 2 (REQ-028): whatever writes a short message, its close is shown while there is one; Close clears it and the focus goes
  // back to the canvas.
  const noticeClose = region.querySelector<HTMLButtonElement>('button[data-action="notice-close"]');
  if (noticeBox && noticeClose) {
    const showClose = (): void => {
      noticeClose.hidden = (noticeBox.textContent ?? "") === "";
    };
    new MutationObserver(showClose).observe(noticeBox, { childList: true, characterData: true, subtree: true });
    noticeClose.addEventListener("click", () => {
      noticeBox.textContent = "";
      canvas.focus();
    });
  }
  const dataOf = (id: string) => (graph()?.hasNode(id) ? graph()?.getNodeAttribute(id, "data") : undefined);
  /** The selection's items that may be taken off the graph: never one drawn on a board (ADR-143 C15). */
  /** The bar's actions; a lone drawn item is offered no Expand (ADR-143 C15, GG2g4). */
  const selectionNow = (): SelectionAction[] => [
    ...withConnect(selectionActionsOf(ring.length, expansion.canChange(), removable().length).filter((a) => !(a === "expand" && ring.length === 1 && isDrawn(dataOf(ring[0] as string) as never)))),
    // GG3h: Undo, while the selection is what Select what is lit chose.
    ...(lits.undoTo(ring) !== null ? (["undoLit"] as const) : []),
    // GG2h3: a manual split of exactly two items, to a reader who may resolve entities at the Editor level. Its *Link as the same*
    // went to the board as *Same as…* (C-2309); *Confirm as the same* stays on a same-as link's menu.
    ...(ring.length === 2 && mayResolve && expansion.canChange() ? (["manualSplit"] as const) : []),
  ];
  /** FC2 (R97): How are these connected? with 2 to 25 chosen, to a holder of the right to investigate (B8O12: a tool that needs it is
   * offered to a holder alone), after Expand and Show links, which also act on the chosen; Save, Remove and Clear after it. */
  const withConnect = (actions: SelectionAction[]): SelectionAction[] => {
    if (ring.length < 2 || ring.length > MAX_CHOSEN || data.investigates !== true) return actions;
    const at = actions.filter((a) => a === "expand" || a === "linksAmong").length;
    return [...actions.slice(0, at), "connectChosen", ...actions.slice(at)];
  };
  const removable = (): string[] => ring.filter((id) => !isDrawn(dataOf(id) as never));
  const removeSelected = (): void => {
    const ids = removable();
    if (ids.length === 0 || !expansion.canChange()) return;
    void removeNodes(data.case, csrf, ids).then((said) => {
      if (said !== null && noticeBox) noticeBox.textContent = said;
    });
  };
  // Batch 2 (REQ-006): the layouts, the bubbles' grouping and the playback speed are radios, short lists all (`choice.ts`).
  const layoutBox = byId("live-graph-layout");
  const layoutChoice = layoutBox ? choiceControl(layoutBox, "layout", ARRANGE_WORDS.layout) : null;
  const gridButton = document.querySelector<HTMLButtonElement>('button[data-action="grid"]');
  const previousButton = document.querySelector<HTMLButtonElement>('button[data-action="previous-positions"]');
  const previousList = byId("live-graph-previous");
  const clearButton = document.querySelector<HTMLButtonElement>('button[data-action="clear-graph"]');
  const clearBox = byId("live-graph-clear");
  const clearAll = clearBox?.querySelector<HTMLButtonElement>('button[data-action="clear-all"]');
  let previous = new Map<string, { x: number; y: number }>();
  canvas.setAttribute("data-layout-mode", "organic");
  /** `first`: the first drawing's own layout (PV-GRAPH), organic whatever the list says, with no previous positions to offer: the reader
   * never saw the scatter it replaces. */
  const applyLayout = (first = false): void => {
    {
      const drawn = handle?.graph;
      if (!drawn || (!layoutChoice && !first)) return;
      const mode = first ? "organic" : (layoutChoice?.value as LayoutMode);
      const nodes = drawn.mapNodes((id, a) => ({ id, type: dataOf(id)?.type ?? "", x: Number(a["x"]), y: Number(a["y"]) }));
      // Clustered bubbles (GG2g3): grouped by entity type, or by community once Bubbles by says so.
      if (bubblesBy) bubblesBy.hidden = mode !== "bubbles";
      const grouping = bubblesBy ? checkedIn(bubblesBy, "bubbles-by", "type") : "type";
      if (mode === "bubbles" && grouping === "community" && communities === null) {
        void findGroups().then(() => applyLayout());
        return;
      }
      const nameOfBubble = bubbleOf(grouping as BubblesBy, communities ?? [], (id) => dataOf(id)?.type ?? "");
      if (bubblesList) {
        bubblesList.hidden = mode !== "bubbles";
        bubblesList.replaceChildren(...(mode === "bubbles" ? bubblesSaid(drawn.nodes(), nameOfBubble).map((said) => el("li", said)) : []));
      }
      const placed = mode === "bubbles" ? arrangeBubbles(nodes, nameOfBubble) : layoutOf(mode, nodes, drawn.mapEdges((_e, _a, source, target) => [source, target] as [string, string]), focused);
      canvas.setAttribute("data-layout-mode", mode);
      if (placed === null) {
        if (noticeBox) noticeBox.textContent = ARRANGE_WORDS.tooLarge;
        return;
      }
      // Where each moved item was, for Show previous positions; nothing is sent.
      previous = new Map();
      for (const [id, at] of placed) {
        const was = { x: Number(drawn.getNodeAttribute(id, "x")), y: Number(drawn.getNodeAttribute(id, "y")) };
        if (!first && (Math.abs(was.x - at.x) > 0.01 || Math.abs(was.y - at.y) > 0.01)) previous.set(id, was);
        drawn.setNodeAttribute(id, "x", at.x);
        drawn.setNodeAttribute(id, "y", at.y);
      }
      if (previousButton) previousButton.hidden = previous.size === 0;
      drawPrevious();
      handle?.renderer.refresh();
      counts();
    }
  };
  if (layoutChoice) {
    layoutChoice.set(LAYOUT_CHOICES.map((choice) => ({ value: choice.mode, text: choice.label })), "organic");
    layoutChoice.onChange(() => applyLayout());
  }
  const bubblesBy = byId("live-graph-bubbles-by");
  const bubblesList = byId("live-graph-bubbles");
  bubblesBy?.addEventListener("change", () => applyLayout());
  const arrangeBubbles = (nodes: { id: string; type: string; x: number; y: number }[], groupOf: (id: string) => string) =>
    layoutOf("bubbles", nodes, handle?.graph.mapEdges((_e, _a, source, target) => [source, target] as [string, string]) ?? [], null, groupOf);

  // ------------------------------------------------------------------------------------------ the suppression mark and drawn items (GG2g4)
  const marking = markCalls(data.case, csrf);
  let mayMark = false;
  let mayResolve = false;
  // GG2h3: the manual same-as and split, and a same-as link's menu (`liveResolutionUi.ts`).
  const resolution = attachResolution({
    caseId: data.case,
    csrf,
    canvas,
    nameOf: (id) => labelOfId(id) ?? "",
    linkOf: (id) => (graph()?.hasEdge(id) ? { type: graph()?.getEdgeAttribute(id, "data").type ?? "", source: graph()?.source(id) ?? "", target: graph()?.target(id) ?? "" } : undefined),
    may: () => mayResolve && expansion.canChange(),
    say: (words) => {
      if (noticeBox) noticeBox.textContent = words;
    },
  });
  let marked = new Set<string>();
  let marksAsked = new Set<string>();
  // The ids a read that answered covered (GRAPH1 review): the mark is offered only for one of these, so that it is never put over a mark
  // the page has not yet read, or could not read (the store would write it over the earlier reason and author). A read that failed is
  // asked again at the next frame.
  let marksKnown = new Set<string>();
  const readMarks = (): void => {
    const g = graph();
    if (!g) return;
    const asking = new Set(g.nodes());
    marksAsked = asking;
    void marking.marked().then((found) => {
      if (found) {
        marked = found;
        marksKnown = asking;
      } else marksAsked = marksKnown;
    });
  };
  void marking.rights().then((rights) => {
    const may = rights.includes("edit_graph");
    mayMark = may;
    // GG2h3: the manual same-as and split, to a holder of `resolve_entities` (the routes' own right) at Editor and above.
    mayResolve = rights.includes("resolve_entities");
    drawBar();
    readMarks();
    // GG2h1: the picture's markings, the deployment's scheme in its order, read only for a reader who may set one.
    if (may) void pictures.markings().then(fillMarkings);
    drawPicturePart();
  });
  const reasonBox = byId("live-graph-reason");
  const reasonText = byId<HTMLInputElement>("live-graph-reason-text");
  const reasonSend = reasonBox?.querySelector<HTMLButtonElement>('button[data-action="mark-send"]');
  let reasonFor: string | null = null;
  const closeReason = (): void => {
    if (reasonBox) reasonBox.hidden = true;
    reasonFor = null;
    canvas.focus();
  };
  const say = (words: string): void => {
    if (noticeBox) noticeBox.textContent = words;
  };
  reasonText?.addEventListener("input", () => {
    if (reasonSend) reasonSend.disabled = reasonOf(reasonText.value) === null;
  });
  reasonBox?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    closeReason();
  });
  reasonBox?.querySelector('button[data-action="mark-cancel"]')?.addEventListener("click", closeReason);
  reasonSend?.addEventListener("click", () => {
    const nodeId = reasonFor;
    const reason = reasonOf(reasonText?.value ?? "");
    if (nodeId === null || reason === null) return;
    closeReason();
    void marking.mark(nodeId, reason).then((refused) => {
      if (refused === null) marked.add(nodeId);
      say(refused ?? MARK_WORDS.marked);
    });
  });
  /** The item's own menu entries: the mark, or its removal, to a holder of `edit_graph` at Editor; none on a drawn item. */
  const markItems = (id: string): { says: string; act: () => void }[] => {
    if (!mayMark || !expansion.canChange() || isDrawn(dataOf(id) as never)) return [];
    if (marked.has(id)) {
      return [{ says: MARK_WORDS.unmark, act: () => void marking.unmark(id).then((refused) => {
        if (refused === null) marked.delete(id);
        say(refused ?? MARK_WORDS.unmarked);
      }) }];
    }
    if (!marksKnown.has(id)) return [];
    return [{ says: MARK_WORDS.mark, act: () => {
      if (!reasonBox || !reasonText) return;
      reasonFor = id;
      reasonText.value = "";
      if (reasonSend) reasonSend.disabled = true;
      reasonBox.hidden = false;
      reasonText.focus();
    } }];
  };
  // ------------------------------------------------------------------------------------------ the pathfinder (GG4g2)
  // *Find paths…* in the focused item's menu, To chosen from the graph, one read through the forwarder, the first route lit and the rest
  // drawn quiet (a token's colour); Next and Previous route through that one answer; Escape closes the routes or the error, the drawing put
  // back as it was and the focus given back to the canvas. A route's item the graph does not hold is said, never drawn or added.
  const pathsBox = byId("live-graph-paths");
  const pathsFrom = byId("live-graph-paths-from");
  // Batch 2 (REQ-006): the items to choose from, radios when fewer than seven (`choice.ts`).
  const pathsToBox = byId("live-graph-paths-to");
  const pathsTo = pathsToBox ? choiceControl(pathsToBox, "paths-to", PATH_WORDS.to) : null;
  const resultBox = byId("live-graph-paths-result");
  const resultSaid = byId("live-graph-paths-said");
  const resultMissing = byId("live-graph-paths-missing");
  const resultTable = byId("live-graph-paths-table");
  // Batch 2: "failed", not "error": an id ending -error is a field's own message (the kit's REQ-008 check).
  const errorBox = byId("live-graph-paths-failed");
  const errorSaid = byId("live-graph-paths-failed-said");
  let pathFrom: string | null = null;
  let routes: LiveRoute[] = [];
  let routeAt = routeCycle(1);
  let unlight: (() => void) | null = null;
  /** The route lit now (Find paths' or Analyse's), so a redraw of the items' looks can light it again (the item 2 review, S1). */
  let litRoute: LiveRoute | null = null;
  const putBack = (): void => {
    unlight?.();
    unlight = null;
    litRoute = null;
    canvas.removeAttribute("data-path-lit");
    canvas.removeAttribute("data-path-quiet");
    handle?.renderer.refresh();
  };
  const backToCanvas = (): void => {
    for (const box of [pathsBox, resultBox, errorBox]) if (box) box.hidden = true;
    canvas.focus();
  };
  const showRoute = (): void => {
    const h = handle;
    const route = routes[routeAt.at()];
    if (!h || !route || !resultSaid || !resultMissing || !resultTable) return;
    putBack();
    // A token's colour, as GG3h's dimming takes it; never a colour written here (the design's drift check refuses one).
    const quiet = getComputedStyle(canvas).getPropertyValue("--border").trim();
    const lit = lightRoute(h.graph as never, route, quiet);
    unlight = lit.restore;
    litRoute = route;
    canvas.setAttribute("data-path-lit", String(lit.lit.length));
    canvas.setAttribute("data-path-quiet", String(lit.quiet));
    h.renderer.refresh();
    const said = routeSaid(route, routeAt.at(), routes.length, lit.notHeld);
    resultSaid.textContent = said.route;
    resultMissing.hidden = said.notHeld === null;
    resultMissing.textContent = said.notHeld ?? "";
    resultTable.hidden = said.notHeld === null;
    resultTable.querySelector("a")?.setAttribute("href", tableHref(data.case, route.nodes[0]?.id ?? "", route.nodes[route.nodes.length - 1]?.id ?? ""));
  };
  const openPaths = (id: string): void => {
    if (!pathsBox || !pathsFrom || !pathsTo) return;
    const others = (graph()?.nodes() ?? []).filter((other) => other !== id).map((other) => ({ id: other, label: labelOfId(other) ?? "" })).sort((a, b) => a.label.localeCompare(b.label, "en-GB"));
    pathFrom = id;
    pathsFrom.textContent = PATH_WORDS.from(labelOfId(id) ?? "");
    pathsTo.set(others.map((other) => ({ value: other.id, text: other.label })));
    pathsBox.hidden = false;
    if (others.length === 0) {
      pathsBox.hidden = true;
      if (errorBox && errorSaid) {
        errorSaid.textContent = PATH_WORDS.noOther;
        errorBox.hidden = false;
        errorBox.querySelector<HTMLButtonElement>("button")?.focus();
      }
      return;
    }
    pathsTo.focus();
  };
  const pathItems = (id: string): { says: string; act: () => void }[] => [{ says: PATH_WORDS.find, act: () => openPaths(id) }];
  pathsBox?.querySelector('button[data-action="paths-send"]')?.addEventListener("click", () => {
    const from = pathFrom;
    const to = pathsTo?.value ?? "";
    if (from === null || to === "") return;
    if (pathsBox) pathsBox.hidden = true;
    void findPaths(data.case, csrf, from, to).then((read) => {
      if ("says" in read) {
        if (errorBox && errorSaid) {
          errorSaid.textContent = read.says;
          errorBox.hidden = false;
          errorBox.querySelector<HTMLButtonElement>("button")?.focus();
        }
        return;
      }
      routes = read.routes;
      routeAt = routeCycle(routes.length);
      if (resultBox) resultBox.hidden = false;
      showRoute();
      resultBox?.querySelector<HTMLButtonElement>('button[data-action="paths-next"]')?.focus();
    });
  });
  pathsBox?.querySelector('button[data-action="paths-cancel"]')?.addEventListener("click", backToCanvas);
  pathsBox?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    backToCanvas();
  });
  resultBox?.querySelector('button[data-action="paths-next"]')?.addEventListener("click", () => {
    routeAt.next();
    showRoute();
  });
  resultBox?.querySelector('button[data-action="paths-previous"]')?.addEventListener("click", () => {
    routeAt.previous();
    showRoute();
  });
  const closeRoutes = (): void => {
    putBack();
    routes = [];
    backToCanvas();
  };
  resultBox?.querySelector('button[data-action="paths-close"]')?.addEventListener("click", closeRoutes);
  resultBox?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    closeRoutes();
  });
  errorBox?.querySelector('button[data-action="paths-failed-close"]')?.addEventListener("click", backToCanvas);
  errorBox?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    backToCanvas();
  });
  /** The owner's look at 17:08, item 2: each item in its type's channel colour and shape, as the ontology assigns them (a type with no
   * channel, or the ontology unread, in the tertiary text colour, a circle). Drawn-by-hand, lit and playback colours are laid over again
   * after, so a look never undoes them; the looks drawn are said on the canvas by type, never by id. */
  const applyLooks = (): void => {
    const h = handle;
    if (!h) return;
    // A lit route is put back first, so the looks are drawn under it, and lit again last (the item 2 review, S1).
    const routeHeld = litRoute;
    if (routeHeld) {
      unlight?.();
      unlight = null;
    }
    const style = getComputedStyle(canvas);
    const quiet = style.getPropertyValue("--text-tertiary").trim();
    const said = new Set<string>();
    h.graph.forEachNode((id) => {
      const type = dataOf(id)?.type ?? "";
      const look = lookOf(type, entityTypes as readonly { name: string; channel?: unknown; shape?: unknown }[]);
      const colour = (look.channel ? style.getPropertyValue(`--ch-${look.channel}`).trim() : "") || quiet;
      h.graph.setNodeAttribute(id, "shape", look.shape);
      if (quietColours.has(id)) quietColours.set(id, colour);
      else if (colour) h.graph.setNodeAttribute(id, "color", colour);
      said.add(`${type}:${look.channel ?? "none"}:${look.shape}`);
    });
    canvas.setAttribute("data-item-looks", [...said].sort().join(";"));
    markDrawn();
    if (litNodes !== null) applyLit();
    if (clock) drawClock(false);
    applyImages();
    drawLegendItems();
    if (routeHeld) {
      const lit = lightRoute(h.graph as never, routeHeld, style.getPropertyValue("--border").trim());
      unlight = lit.restore;
      canvas.setAttribute("data-path-lit", String(lit.lit.length));
      canvas.setAttribute("data-path-quiet", String(lit.quiet));
    }
    h.renderer.refresh();
  };
  /** Drawn items drawn as drawn: the drawing's quiet colour (a token), counted on the canvas (GG2g4). */
  const markDrawn = (): void => {
    const h = handle;
    if (!h) return;
    const quiet = getComputedStyle(canvas).getPropertyValue("--text-secondary").trim();
    let n = 0;
    h.graph.forEachNode((id) => {
      if (!isDrawn(dataOf(id) as never)) return;
      n += 1;
      if (quiet) h.graph.setNodeAttribute(id, "color", quiet);
    });
    h.graph.forEachEdge((id) => {
      const edge = graph()?.hasEdge(id) ? graph()?.getEdgeAttribute(id, "data") : undefined;
      if (!isDrawn(edge as never)) return;
      n += 1;
      if (quiet) h.graph.setEdgeAttribute(id, "color", quiet);
    });
    canvas.setAttribute("data-drawn-as-drawn", String(n));
    // The marks are read again as items arrive (§9.5).
    if (mayMark && (graph()?.nodes() ?? []).some((id) => !marksAsked.has(id))) readMarks();
  };

  // ------------------------------------------------------------------------------------------ exporting the chart (AE3)
  // The gate first, then the picture (`liveChart.ts`): offered to a holder of `export` at Editor; the picture is the live renderer's own
  // drawing at the moment the route clears it, and the route's mark is the one written on it.
  const chartButton = document.querySelector<HTMLButtonElement>('button[data-action="export-chart"]');
  const exportBox = byId("live-graph-export");
  const exportStatus = byId("live-graph-export-status");
  const exportProblems = byId("live-graph-export-problems");
  const exportProblemList = byId("live-graph-export-problem-list");
  const exportBlocked = byId("live-graph-export-blocked");
  const exportBlockedIntro = byId("live-graph-export-blocked-intro");
  const exportBlockedItems = byId("live-graph-export-blocked-items");
  const exportOverride = byId("live-graph-export-override");
  const justification = byId<HTMLTextAreaElement>("live-graph-export-justification");
  const reference = byId<HTMLInputElement>("live-graph-export-reference");
  const exportSend = exportBox?.querySelector<HTMLButtonElement>('button[data-action="export-send"]');
  const charting = chartCalls(data.case, csrf);
  let exportRights: ExportRights = { export: false, override: false };
  let chartsExported = 0;
  const offerChart = (): void => {
    if (chartButton) chartButton.hidden = !chartOffered(exportRights, expansion.canChange());
  };
  void charting.rights().then((rights) => {
    exportRights = rights;
    offerChart();
  });
  expansion.onLevel(offerChart);
  const token = (name: string): string => getComputedStyle(canvas).getPropertyValue(name).trim();
  const downloadBlob = (blob: Blob, name: string): void => {
    const url = URL.createObjectURL(blob);
    const link = el("a");
    link.href = url;
    link.download = name;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const chartDeps = (): ChartDeps => ({
    calls: charting,
    items: () => {
      const g = graph();
      return g ? chartItemsOf(g) : [];
    },
    capture: (mark) => {
      if (!handle) return Promise.reject(new Error("the graph is not drawn"));
      return captureChartImage(handle.renderer, mark, { ink: token("--text-primary") || getComputedStyle(canvas).color, ground: token("--surface-sunken") || "transparent" });
    },
    download: downloadBlob,
    mayOverride: exportRights.override,
  });
  const resetExport = (): void => {
    if (exportStatus) exportStatus.textContent = "";
    if (exportProblems) exportProblems.hidden = true;
    exportProblemList?.replaceChildren();
    if (exportBlocked) exportBlocked.hidden = true;
    if (exportOverride) exportOverride.hidden = true;
  };
  const showOutcome = (outcome: ChartOutcome): void => {
    resetExport();
    if (outcome.kind === "exported") {
      chartsExported += 1;
      canvas.setAttribute("data-charts-exported", String(chartsExported));
      if (exportStatus) exportStatus.textContent = outcome.says;
      exportSend?.focus();
    } else if (outcome.kind === "blocked") {
      if (exportBlocked && exportBlockedIntro && exportBlockedItems) {
        exportBlocked.hidden = false;
        exportBlockedIntro.textContent = outcome.intro;
        exportBlockedItems.replaceChildren(...outcome.items.map((item) => el("li", item)));
      }
      if (outcome.overridable && exportRights.override && exportOverride) {
        exportOverride.hidden = false;
        justification?.focus();
      } else {
        if (outcome.says !== null && exportStatus) exportStatus.textContent = outcome.says;
        exportSend?.focus();
      }
    } else if (outcome.kind === "problems") {
      if (exportProblems && exportProblemList) {
        exportProblems.hidden = false;
        exportProblemList.replaceChildren(...outcome.problems.map((problem) => el("li", problem.says)));
      }
      if (exportBlocked) exportBlocked.hidden = false;
      if (exportOverride) exportOverride.hidden = false;
      (outcome.problems[0]?.field === "originator_reference" ? reference : justification)?.focus();
    } else if (exportStatus) {
      exportStatus.textContent = outcome.says;
      exportSend?.focus();
    }
  };
  const closeExport = (): void => {
    if (exportBox) exportBox.hidden = true;
    focusTool(chartButton);
  };
  chartButton?.addEventListener("click", () => {
    if (!exportBox) return;
    resetExport();
    if (justification) justification.value = "";
    if (reference) reference.value = "";
    exportBox.hidden = false;
    exportSend?.focus();
  });
  let exporting = false;
  const runExport = (withOverride: boolean): void => {
    if (exporting) return;
    exporting = true;
    if (exportStatus) exportStatus.textContent = CHART_WORDS.exporting;
    void exportChart(chartDeps(), withOverride ? { justification: justification?.value ?? "", originator_reference: reference?.value ?? "" } : undefined)
      // The fields' problems keep the blocked list as it was drawn (`resetExport` hides it and leaves its items).
      .then(showOutcome)
      .finally(() => {
        exporting = false;
      });
  };
  exportSend?.addEventListener("click", () => runExport(false));
  exportBox?.querySelector('button[data-action="export-override"]')?.addEventListener("click", () => runExport(true));
  exportBox?.querySelector('button[data-action="export-cancel"]')?.addEventListener("click", closeExport);
  exportBox?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    closeExport();
  });

  // ------------------------------------------------------------------------------------------ groups (GG2g3)
  // The owner's answer 2: Communities is a display option in the toolbar, outside the region.
  const groupsButton = document.querySelector<HTMLButtonElement>('button[data-action="communities"]');
  const collapseAll = region.querySelector<HTMLButtonElement>('button[data-action="collapse-all"]');
  const expandAll = region.querySelector<HTMLButtonElement>('button[data-action="expand-all"]');
  const groupsList = byId("live-graph-groups");
  const groupsStatus = byId("live-graph-groups-status");
  let communities: Community[] | null = null;
  let folded = new Set<string>();
  const labelsBefore = new Map<string, string>();
  const workerUrl = region.getAttribute("data-groups-worker") ?? "";
  let worker: Worker | undefined;
  let answers: ReturnType<typeof latestAnswers> | undefined;
  const findGroups = async (): Promise<void> => {
    const g = graph();
    if (!g || workerUrl === "") {
      if (groupsStatus) groupsStatus.textContent = GROUP_WORDS.failed;
      return;
    }
    if (!worker) {
      // The worker's own file, from the page's own origin (`worker-src 'self'`): never a `blob:` address.
      worker = new Worker(workerUrl, { type: "module" });
      answers = latestAnswers((message) => worker?.postMessage(message));
      worker.addEventListener("message", (event: MessageEvent<{ asked: number; groups: Community[] }>) => answers?.answered(event.data));
    }
    if (groupsStatus) groupsStatus.textContent = GROUP_WORDS.finding;
    // This reader's own canvas, and nothing else (rule 3).
    const found = await answers?.ask(g.nodes(), g.mapEdges((_e, _a, source, target) => [source, target] as [string, string]));
    if (found === null || found === undefined) return;
    communities = found;
    folded = new Set([...folded].filter((id) => found.some((c) => c.id === id)));
    if (groupsStatus) groupsStatus.textContent = found.length === 0 ? GROUP_WORDS.none : GROUP_WORDS.found(found.length);
    applyFolds();
  };
  const groupName = (c: Community): string => groupLabel(c.members.map((id) => dataOf(id)?.type ?? ""));
  const drawGroups = (): void => {
    if (!groupsList) return;
    const list = communities ?? [];
    canvas.setAttribute("data-groups", String(list.length));
    if (collapseAll) collapseAll.hidden = list.length === 0;
    if (expandAll) expandAll.hidden = list.length === 0;
    groupsList.replaceChildren(
      ...list.map((c) => {
        const li = el("li", `${groupName(c)} `);
        const button = el("button", folded.has(c.id) ? GROUP_WORDS.open(groupName(c)) : GROUP_WORDS.fold(groupName(c)));
        button.type = "button";
        button.className = "govuk-button govuk-button--secondary";
        button.setAttribute("data-group", String(list.indexOf(c)));
        button.addEventListener("click", () => {
          toggleFold(c.id);
          groupsList.querySelector<HTMLButtonElement>(`button[data-group="${list.indexOf(c)}"]`)?.focus();
        });
        li.append(button);
        return li;
      }),
    );
  };
  /** Folds or opens on the drawing alone (`collapseView`): the stand-in named for its group, the other members hidden. */
  const applyFolds = (): void => {
    const h = handle;
    if (!h) return;
    for (const [id, label] of labelsBefore) if (h.graph.hasNode(id)) h.graph.setNodeAttribute(id, "label", label);
    labelsBefore.clear();
    const positions = new Map(h.graph.mapNodes((id, a) => [id, { x: Number(a["x"]), y: Number(a["y"]) }] as const));
    const view = collapseView(communities ?? [], folded, positions, (id) => (h.graph.hasNode(id) ? h.graph.degree(id) : 0), (id) => dataOf(id)?.type ?? "");
    h.graph.forEachNode((id) => h.graph.setNodeAttribute(id, "hidden", view.hidden.has(id)));
    for (const [id, standIn] of view.groups) {
      labelsBefore.set(id, String(h.graph.getNodeAttribute(id, "label") ?? ""));
      h.graph.setNodeAttribute(id, "label", standIn.label);
    }
    canvas.setAttribute("data-folded", String(folded.size));
    canvas.setAttribute("data-hidden-items", String(view.hidden.size));
    h.renderer.refresh();
    drawGroups();
  };
  const toggleFold = (id: string): void => {
    if (folded.has(id)) folded.delete(id);
    else folded.add(id);
    applyFolds();
  };
  groupsButton?.addEventListener("click", () => {
    const on = groupsButton.getAttribute("aria-pressed") !== "true";
    groupsButton.setAttribute("aria-pressed", String(on));
    if (on) void findGroups();
    else {
      communities = null;
      folded.clear();
      applyFolds();
      if (groupsStatus) groupsStatus.textContent = "";
    }
  });
  collapseAll?.addEventListener("click", () => {
    folded = new Set((communities ?? []).map((c) => c.id));
    applyFolds();
  });
  expandAll?.addEventListener("click", () => {
    folded.clear();
    applyFolds();
  });
  canvas.setAttribute("data-folded", "0");
  canvas.setAttribute("data-hidden-items", "0");

  const drawPrevious = (): void => {
    if (!previousButton || !previousList) return;
    const on = previousButton.getAttribute("aria-pressed") === "true";
    previousList.hidden = !on;
    previousList.replaceChildren(...(on ? [...previous.keys()].map((id) => el("li", ARRANGE_WORDS.wasAt(labelOfId(id) ?? ""))) : []));
  };
  previousButton?.addEventListener("click", () => {
    previousButton.setAttribute("aria-pressed", String(previousButton.getAttribute("aria-pressed") !== "true"));
    drawPrevious();
  });
  gridButton?.addEventListener("click", () => {
    const on = gridButton.getAttribute("aria-pressed") !== "true";
    gridButton.setAttribute("aria-pressed", String(on));
    canvas.classList.toggle("network-canvas--no-grid", !on);
  });
  const clearables = (): string[] => graph()?.filterNodes((id) => !isDrawn(dataOf(id) as never)) ?? [];
  clearButton?.addEventListener("click", () => {
    if (!clearBox || !clearAll) return;
    clearAll.textContent = ARRANGE_WORDS.clearAll(clearables().length);
    clearBox.hidden = false;
    clearAll.focus();
  });
  const closeClear = (): void => {
    if (clearBox) clearBox.hidden = true;
    focusTool(clearButton);
  };
  clearBox?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    closeClear();
  });
  clearBox?.querySelector('button[data-action="clear-cancel"]')?.addEventListener("click", closeClear);
  clearAll?.addEventListener("click", () => {
    const ids = clearables();
    if (clearBox) clearBox.hidden = true;
    canvas.focus();
    void removeNodes(data.case, csrf, ids).then((said) => {
      if (said !== null && noticeBox) noticeBox.textContent = said;
    });
  });
  /** Moves these items by a step on the screen, for this reader alone (Shift and an arrow key; a drag). */
  const moveBy = (ids: readonly string[], dx: number, dy: number): void => {
    const h = handle;
    if (!h) return;
    // A screen step in the graph's own units: the drawing's width over the canvas's, at the camera's zoom (y grows upwards in the graph).
    const xs = h.graph.mapNodes((_id, a) => Number(a["x"]));
    const ys = h.graph.mapNodes((_id, a) => Number(a["y"]));
    const extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 1);
    const unit = (extent / Math.max(canvas.clientWidth, 1)) * h.renderer.getCamera().ratio;
    for (const id of ids) {
      if (!h.graph.hasNode(id)) continue;
      h.graph.setNodeAttribute(id, "x", Number(h.graph.getNodeAttribute(id, "x")) + dx * unit);
      h.graph.setNodeAttribute(id, "y", Number(h.graph.getNodeAttribute(id, "y")) - dy * unit);
    }
    h.renderer.refresh();
    counts();
    show();
  };

  // ------------------------------------------------------------------------------------------ the live Matrix
  const entitiesBox = byId("live-matrix-entities");
  const linksBox = byId("live-matrix-links");
  const sortStatus = byId("live-matrix-sort-status");
  let entityIds: string[] = [];
  const drawTable = (box: HTMLElement | null, name: "entities" | "links", t: LiveTable, withShow: boolean): string[] => {
    if (!box) return [];
    box.replaceChildren();
    const table = el("table");
    table.className = "govuk-table matrix-grid";
    table.id = `live-matrix-${name}-grid`;
    table.setAttribute("data-matrix", name);
    table.setAttribute("aria-describedby", "live-matrix-keys");
    table.append(el("caption", t.caption));
    const head = el("thead");
    const headRow = el("tr");
    for (const header of [...t.headers, ...(withShow ? ["On the graph"] : [])]) {
      const th = el("th", header);
      th.scope = "col";
      headRow.append(th);
    }
    head.append(headRow);
    const body = el("tbody");
    for (const row of t.rows) {
      const tr = el("tr");
      row.cells.forEach((cell, i) => {
        const c = i === 0 ? el("th", cell) : el("td", cell);
        if (i === 0) (c as HTMLTableCellElement).scope = "row";
        tr.append(c);
      });
      if (withShow) {
        const td = el("td");
        const button = el("button", "Show");
        button.type = "button";
        button.className = "govuk-button govuk-button--secondary";
        button.setAttribute("aria-label", `Show ${row.cells[0] ?? ""} on the graph`);
        // Show a row on the graph (`show-a-row-on-the-graph-by-keyboard`): the canvas's focus goes to the row's own item.
        button.addEventListener("click", () => {
          focused = row.id;
          show();
          canvas.setAttribute("data-shown", String(row.cells[0] ?? ""));
        });
        td.append(button);
        tr.append(td);
      }
      body.append(tr);
    }
    table.append(head, body);
    box.append(table);
    const pages = (rel: "next" | "prev"): void => {
      const key = name === "entities" ? "entityPage" : "linkPage";
      const now = query[key];
      const next = rel === "next" ? Math.min(t.pages, now + 1) : Math.max(1, now - 1);
      if (next === now) return;
      query = { ...query, [key]: next };
      redraw();
      document.querySelector<HTMLElement>(`#live-matrix-${name}-grid tbody th`)?.focus();
    };
    attachGrid(table, {
      turn: pages,
      // A row selected in the Matrix selects its item on the canvas (`selection-carried-to-the-canvas`), by the item's id.
      select: (place, add) => {
        const id = t.rows[place]?.id;
        if (id === undefined) return;
        if (name === "entities") {
          selection.fromRow(id, add);
          ring = selection.ids();
          focused = id;
          show();
        } else {
          const rows = table.tBodies[0]?.rows;
          if (rows) for (let i = 0; i < rows.length; i += 1) rows[i]?.setAttribute("aria-selected", i === place ? "true" : rows[i]?.getAttribute("aria-selected") === "true" && add ? "true" : "false");
        }
      },
    });
    return t.rows.map((r) => r.id);
  };
  const markSelected = (): void => {
    const rows = document.querySelector<HTMLTableElement>("#live-matrix-entities-grid")?.tBodies[0]?.rows;
    if (!rows) return;
    for (let i = 0; i < rows.length; i += 1) rows[i]?.setAttribute("aria-selected", selection.has(entityIds[i] ?? "") ? "true" : "false");
  };
  const redraw = (): void => {
    const g = graph();
    if (!g) return;
    const m = matrixOf(g, query, sorts.values());
    entityIds = drawTable(entitiesBox, "entities", m.entities, true);
    drawTable(linksBox, "links", m.links, false);
    markSelected();
  };
  const askSort = (kind: "strength" | "rarity"): void => {
    const g = graph();
    if (!g) return;
    void sorts.ask(kind, g).then((answer) => {
      if ("refused" in answer) {
        if (sortStatus) sortStatus.textContent = answer.refused;
        if (query.linkSort === kind) query = { ...query, linkSort: "type", linkOrder: "ascending" };
      } else {
        if (sortStatus) sortStatus.textContent = "";
        query = { ...query, linkSort: kind, linkOrder: "descending", linkPage: 1 };
      }
      redraw();
    });
  };
  document.querySelector<HTMLButtonElement>('button[data-action="sort-strength"]')?.addEventListener("click", () => askSort("strength"));
  document.querySelector<HTMLButtonElement>('button[data-action="sort-rarity"]')?.addEventListener("click", () => askSort("rarity"));

  // ------------------------------------------------------------------------------------------ the Ranking section (GG4i2)
  // A row's item focused, selected and said as the canvas says it, then centred where it is drawn (`row-select-and-centre`).
  const metrics = attachMetrics({
    caseId: data.case,
    csrf,
    region,
    graph: () => graph(),
    labelOf: (id) => labelOfId(id),
    focusOn: (id) => {
      if (!graph()?.hasNode(id)) return;
      focused = id;
      ring = [id];
      link = null;
      show();
      void centreOn(handle, id).then(() => show());
    },
  });

  // ------------------------------------------------------------------------------------------ the legend
  const legendBox = byId("live-graph-legend");
  const legendList = byId("live-graph-legend-types");
  const drawLegend = (): void => {
    if (!legendBox || !legendList) return;
    legendBox.setAttribute("data-position", legend.position);
    legendList.hidden = legend.folded;
    legendBox.querySelector('button[data-action="legend-fold"]')?.setAttribute("aria-expanded", String(!legend.folded));
    legendList.replaceChildren();
    for (const row of legend.types) {
      const li = el("li");
      // N7 (R249): the row reads as the prototype's: a line sample, the kind's words, its count. The state is said to a screen reader (and by
      // the button's pressed state), not written for a sighted one: a left-out kind is crossed through.
      const button = el("button", row.label);
      const state = el("span", ` (${row.shown ? LIVE_ACTION_WORDS.shown : LIVE_ACTION_WORDS.leftOut})`);
      state.className = "live-graph__state";
      button.append(state);
      button.type = "button";
      button.className = "govuk-button govuk-button--secondary";
      button.setAttribute("aria-pressed", String(row.shown));
      button.addEventListener("click", () => {
        legend = legend.toggle(row.type);
        drawLegend();
        applyLegend();
        legendList.querySelectorAll("button")[legend.types.findIndex((t) => t.type === row.type)]?.focus();
      });
      // G4 GRAPH (d, row 7): how many of its links are on the graph, beside its switch.
      const line = el("span");
      line.className = "live-graph__line";
      line.setAttribute("aria-hidden", "true");
      li.append(line, button, " ", el("span", String(row.count)));
      li.lastElementChild?.setAttribute("class", "live-graph__legend-count");
      legendList.append(li);
    }
    drawLegendItems();
    drawLegendStrokes();
  };
  // R259: how a link is known, each state on the graph with the stroke it is drawn in (solid, dashed, dotted) and `provenancePlain`'s words;
  // a state with no link on the graph is not listed, and nothing is listed while the legend is folded.
  const strokesBox = byId("live-graph-legend-strokes");
  const strokesList = byId("live-graph-legend-strokes-list");
  const drawLegendStrokes = (): void => {
    if (!strokesBox || !strokesList) return;
    const present = new Set<string>();
    graph()?.forEachEdge((_id, attributes) => {
      const state = (attributes as { data?: { provenance?: { state?: unknown } } }).data?.provenance?.state;
      present.add(state === "inferred" || state === "unresolved" ? state : "asserted");
    });
    strokesBox.hidden = legend.folded || present.size === 0;
    strokesList.replaceChildren(
      ...(["asserted", "inferred", "unresolved"] as const)
        .filter((state) => present.has(state))
        .map((state) => {
          const li = el("li");
          li.setAttribute("data-state", state);
          const line = el("span");
          line.className = `live-graph__line live-graph__line--${state}`;
          line.setAttribute("aria-hidden", "true");
          li.append(line, provenancePlain(state));
          return li;
        }),
    );
  };
  // G4 GRAPH (d, row 7): the item types on the graph, each with how many, above the link types (wave2f screen 2's legend).
  const legendItems = byId("live-graph-legend-items");
  const drawLegendItems = (): void => {
    if (!legendItems) return;
    legendItems.hidden = legend.folded;
    const counted = new Map<string, number>();
    graph()?.forEachNode((_id, attributes) => {
      const type = (attributes as { data?: { type?: unknown } }).data?.type;
      if (typeof type === "string") counted.set(type, (counted.get(type) ?? 0) + 1);
    });
    legendItems.replaceChildren(
      ...[...counted.entries()]
        .sort(([a], [b]) => a.localeCompare(b, "en-GB"))
        .map(([type, count]) => {
          const li = el("li", type);
          // The owner's look at 17:08, item 2: the type's own mark (its channel's colour and its shape) before its name, as the canvas draws it.
          const look = lookOf(type, entityTypes as readonly { name: string; channel?: unknown; shape?: unknown }[]);
          // N7 (R249): and the name in the same colour, as the prototype's legend writes it (`graphPage.css`: the channel's token).
          li.setAttribute("data-channel", look.channel ?? "none");
          const key = el("span");
          key.className = "live-graph__key";
          key.setAttribute("aria-hidden", "true");
          key.setAttribute("data-shape", look.shape);
          key.setAttribute("data-channel", look.channel ?? "none");
          li.prepend(key, " ");
          const figure = el("span", String(count));
          figure.setAttribute("class", "live-graph__legend-count");
          li.append(" ", figure);
          return li;
        }),
    );
  };
  // The legend's value icons (GG2h2; ADR-128 decision 4): one line for each value now shown, its icon and what it means.
  const iconsList = byId("live-graph-legend-icons");
  const iconsDetails = byId("live-graph-legend-icons-details");
  const drawLegendIcons = (): void => {
    if (!iconsList || !iconsDetails) return;
    const g = graph();
    const lines = g ? legendIconsOf(g.mapNodes((_id, a) => a.data), entityTypes, ownIcons) : [];
    const ink = getComputedStyle(canvas).getPropertyValue("--text-primary").trim();
    iconsList.replaceChildren(
      ...lines.map((line) => {
        const li = el("li");
        const uri = ink ? glyphImageUri(line.glyph, ink) : null;
        if (uri) {
          const img = el("img");
          img.src = uri;
          img.alt = "";
          img.width = 16;
          img.height = 16;
          li.append(img, document.createTextNode(" "));
        }
        li.append(document.createTextNode(line.says));
        return li;
      }),
    );
    iconsDetails.hidden = legend.folded || lines.length === 0;
    canvas.setAttribute("data-value-icons", String(lines.length));
  };
  legendBox?.querySelector('button[data-action="legend-fold"]')?.addEventListener("click", () => {
    legend = legend.fold();
    drawLegend();
    drawLegendIcons();
    refit();
  });
  legendBox?.querySelector('button[data-action="legend-move"]')?.addEventListener("click", () => {
    legend = legend.move();
    drawLegend();
    refit();
  });

  // ------------------------------------------------------------------------------------------ Labels (GG2h2)
  const labelsButton = document.querySelector<HTMLButtonElement>('button[data-action="labels"]');
  const labelsBox = byId("live-graph-labels");
  const pickersBox = byId("live-graph-labels-pickers");
  /** Names every drawn item again by the choice now in force, then the folded groups' stand-ins, the Matrix and the region. */
  const relabel = (): void => {
    const h = handle;
    if (h) {
      h.graph.forEachNode((id) => h.graph.setNodeAttribute(id, "label", labelOfId(id) ?? ""));
      labelsBefore.clear();
      applyFolds();
    }
    redraw();
    show();
  };
  const drawPickers = (): void => {
    if (!pickersBox) return;
    const g = graph();
    // The types now on this reader's canvas (the stream's projection for them), never the ontology's whole list (rule 3).
    const pickers = pickersOf(g ? g.mapNodes((_id, a) => a.data.type) : [], entityTypes, labels.choices());
    if (pickers.length === 0) {
      pickersBox.replaceChildren(el("p", LABEL_WORDS.noTypes));
      return;
    }
    const focusedPicker = document.activeElement instanceof HTMLSelectElement && pickersBox.contains(document.activeElement) ? document.activeElement.getAttribute("data-type") : null;
    pickersBox.replaceChildren(
      ...pickers.map((picker, i) => {
        const row = el("p");
        const id = `live-graph-label-${i}`;
        const label = el("label", LABEL_WORDS.nameBy(picker.type));
        label.className = "govuk-label";
        label.htmlFor = id;
        const select = el("select");
        select.id = id;
        select.setAttribute("data-type", picker.type);
        for (const option of picker.options) {
          const made = el("option", option.label);
          made.value = option.value;
          select.append(made);
        }
        select.value = picker.chosen;
        select.addEventListener("change", () => {
          labels.set(picker.type, select.value === "" ? null : select.value);
          relabel();
        });
        row.append(label, document.createTextNode(" "), select);
        return row;
      }),
    );
    if (focusedPicker !== null) pickersBox.querySelector<HTMLSelectElement>(`select[data-type="${CSS.escape(focusedPicker)}"]`)?.focus();
  };
  const closeLabels = (): void => {
    if (!labelsBox || !labelsButton) return;
    labelsBox.hidden = true;
    labelsButton.setAttribute("aria-expanded", "false");
    labelsButton.focus();
  };
  labelsButton?.addEventListener("click", () => {
    if (!labelsBox) return;
    if (!labelsBox.hidden) return closeLabels();
    drawPickers();
    labelsBox.hidden = false;
    labelsButton.setAttribute("aria-expanded", "true");
    pickersBox?.querySelector<HTMLSelectElement>("select")?.focus();
  });
  labelsBox?.querySelector('button[data-action="labels-close"]')?.addEventListener("click", closeLabels);
  labelsBox?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    closeLabels();
  });
  // The ontology's entity types (their properties and value icons), read once as the person through the page service; never the items.
  void fetch("/v1/ontology", { credentials: "same-origin", headers: { Accept: "application/json" } })
    .then((answer) => (answer.ok ? answer.json() : undefined))
    .then((body: unknown) => {
      entityTypes = entityTypesOf(body);
      // GG3d1: the link types, for the inspector's shared-contacts asks (`contactTypes`) and its link type names.
      const types = (body as { edge_types?: unknown } | undefined)?.edge_types;
      edgeTypes = Array.isArray(types) ? types.filter((t): t is (typeof edgeTypes)[number] => typeof t === "object" && t !== null && typeof (t as { name?: unknown }).name === "string" && Array.isArray((t as { from?: unknown }).from) && Array.isArray((t as { to?: unknown }).to)) : [];
      depictable = depictableTypes(body);
      ontologyRead = body === undefined ? "failed" : "read";
      if (labelsBox && !labelsBox.hidden) drawPickers();
      drawLegendIcons();
      applyLooks();
      show();
    })
    .catch(() => {
      ontologyRead = "failed";
    });

  // ------------------------------------------------------------------------------------------ what is lit (GG3h)
  const litSaid = byId("live-graph-lit");
  const selectLitButton = document.querySelector<HTMLButtonElement>('button[data-action="select-lit"]');
  // Batch 8 (R50 D): cells chosen with no span light within the whole strip: the window is the strip's own, and the cells narrow it.
  const litWindow = data.window ? litWindowOf(data.window) : data.cells && data.timeline ? { validFrom: data.timeline.t0, validTo: data.timeline.t1 } : null;
  let litNodes: Set<string> | null = null;
  let litAsked = false;
  const storeLinks = () => graph()?.mapEdges((id, _a, source, target) => ({ id, source, target })) ?? [];
  /** Draws quiet every item no lit link touches (a token's colour), and counts both on the canvas. */
  const applyLit = (): void => {
    const h = handle;
    if (!h || litNodes === null) return;
    const quiet = getComputedStyle(canvas).getPropertyValue("--border").trim();
    let dimmed = 0;
    h.graph.forEachNode((id) => {
      if (litNodes?.has(id)) return;
      dimmed += 1;
      if (quiet) h.graph.setNodeAttribute(id, "color", quiet);
    });
    canvas.setAttribute("data-lit-items", String(h.graph.order - dimmed));
    canvas.setAttribute("data-dimmed-items", String(dimmed));
    h.renderer.refresh();
  };
  // The page's one first-seen read at load (GG3h's dimming and GG3i's playback ask the same filter: the case and the window), made once.
  let loadRead: Promise<FirstSeenAnswer | undefined> | null = null;
  const firstSeenOnce = (): Promise<FirstSeenAnswer | undefined> => (loadRead ??= readFirstSeen(data.case, csrf, litWindow, undefined, data.cells));
  const askLit = (): void => {
    if (litWindow === null || litAsked || !graph()) return;
    litAsked = true;
    void firstSeenOnce().then((answer) => {
      const window = litWindow;
      litNodes = answer && window ? new Set(litSet(answer, window, storeLinks()).nodeIds.filter((id) => graph()?.hasNode(id))) : new Set();
      applyLit();
      if (!answer && noticeBox) noticeBox.textContent = LIT_WORDS.failed;
    });
  };
  if (litWindow && litSaid && selectLitButton) {
    litSaid.hidden = false;
    litSaid.textContent = data.timeline?.litSays ?? (data.window ? LIT_WORDS.lit(data.window.fromWords, data.window.toWords) : "");
    selectLitButton.hidden = false;
    selectLitButton.addEventListener("click", () => {
      if (litWindow === null) return;
      const atPress = [...ring];
      void readLitLive(data.case, csrf, litWindow, storeLinks(), undefined, data.cells).then((read) => {
        const outcome = lits.applied(atPress, ring, read, (id) => graph()?.hasNode(id) === true);
        if ("says" in outcome) {
          if (noticeBox) noticeBox.textContent = outcome.says;
          return;
        }
        ring = outcome.select;
        focused = ring[0] ?? focused;
        if (noticeBox) noticeBox.textContent = "";
        show();
      });
    });
  }

  // ------------------------------------------------------------------------------------------ playback (GG3i)
  const playBox = byId("live-graph-playback");
  const playNone = byId("live-graph-playback-none");
  const playButton = playBox?.querySelector<HTMLButtonElement>('button[data-action="play"]') ?? null;
  const playAt = byId("live-graph-playback-at");
  const speedGroup = byId("live-graph-speed");
  const reducedMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let clock: Clock | null = null;
  let times = new Map<string, number>();
  let playAsked = false;
  let frame: number | null = null;
  let playedOnce = false;
  const quietColours = new Map<string, string | undefined>();
  const sayOnce = saidEvery(1000, () => performance.now());
  /** Each drawn item quiet until the clock passes its first-seen time, from the store's own items; the canvas counts those shown. */
  const drawClock = (said: boolean): void => {
    const h = handle;
    if (!h || !clock) return;
    const at = clock.instant().getTime();
    const quiet = getComputedStyle(canvas).getPropertyValue("--border").trim();
    let shown = 0;
    h.graph.forEachNode((id) => {
      if (!quietColours.has(id)) quietColours.set(id, h.graph.getNodeAttribute(id, "color") as string | undefined);
      const t = times.get(id);
      const visible = t !== undefined && t <= at;
      if (visible) shown += 1;
      const own = quietColours.get(id);
      if (visible) {
        if (own === undefined) h.graph.removeNodeAttribute(id, "color");
        else h.graph.setNodeAttribute(id, "color", own);
      } else if (quiet) h.graph.setNodeAttribute(id, "color", quiet);
    });
    canvas.setAttribute("data-playback-shown", String(shown));
    canvas.setAttribute("data-playback-at", new Date(at).toISOString());
    h.renderer.refresh();
    const day = PLAY_WORDS.at(dayOf(new Date(at)));
    if (said) sayOnce(() => playAt && (playAt.textContent = day));
  };
  const stopFrames = (): void => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };
  const run = (): void => {
    stopFrames();
    let last = performance.now();
    const step = (now: number): void => {
      if (!clock?.playing) {
        playButton?.setAttribute("aria-pressed", "false");
        if (playButton) playButton.textContent = PLAY_WORDS.play;
        frame = null;
        drawClock(true);
        return;
      }
      clock.tick(now - last);
      last = now;
      drawClock(true);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  // The one first-seen answer, once it is in (`null` until then); every change to the store reads it again for the items drawn now, so
  // items drawn after an empty start bring Play with no second read (F02's review: what is said follows what is on the graph).
  let firstSeen: FirstSeenAnswer | undefined | null = null;
  const decidePlayback = (): void => {
    const g = graph();
    if (firstSeen === null || !g) return;
    if (!firstSeen) {
      if (playNone) {
        playNone.hidden = false;
        playNone.textContent = PLAY_WORDS.failed;
      }
      return;
    }
    times = itemTimes(firstSeen, g.nodes(), g.mapEdges((id, _a, source, target) => ({ id, source, target })));
    if (clock) return;
    const range = rangeOf(times, litWindow);
    if (range === null || times.size === 0) {
      if (playNone) {
        playNone.hidden = false;
        playNone.textContent = nothingToPlay(data.datedEvents, g.order, litWindow !== null);
      }
      canvas.setAttribute("data-playback", "none");
      return;
    }
    clock = clockOver(range, reducedMotion);
    if (playNone) playNone.hidden = true;
    if (playBox) playBox.hidden = false;
    canvas.setAttribute("data-playback", "ready");
  };
  const askPlayback = (): void => {
    if (!graph()) return;
    if (playAsked) {
      decidePlayback();
      return;
    }
    playAsked = true;
    void firstSeenOnce().then((answer) => {
      firstSeen = answer;
      decidePlayback();
    });
  };
  playButton?.addEventListener("click", () => {
    if (!clock) return;
    playedOnce = true;
    if (clock.playing) {
      clock.pause();
      stopFrames();
      playButton.setAttribute("aria-pressed", "false");
      playButton.textContent = PLAY_WORDS.play;
      drawClock(true);
      return;
    }
    clock.play();
    if (reducedMotion) {
      drawClock(true);
      return;
    }
    playButton.setAttribute("aria-pressed", "true");
    playButton.textContent = PLAY_WORDS.pause;
    run();
  });
  speedGroup?.addEventListener("change", () => {
    if (clock) clock.speed = Number(checkedIn(speedGroup, "speed", "1"));
  });
  playBox?.querySelector('button[data-action="play-start"]')?.addEventListener("click", () => {
    if (!clock) return;
    playedOnce = true;
    clock.start();
    stopFrames();
    playButton?.setAttribute("aria-pressed", "false");
    if (playButton) playButton.textContent = PLAY_WORDS.play;
    drawClock(true);
  });
  // Pause on leave: the clock stops when the page is hidden.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && clock?.playing) playButton?.click();
  });

  // ------------------------------------------------------------------------------------------ an item's own picture and Icons (GG2h1)
  const pictures = pictureCalls(data.case, csrf);
  // The shared picture store's calls, through the page service's forwarder with the page's token (`livePictures.ts`).
  const pictureApi = pictureApiFor(data.case, csrf);
  bindEntityThumbnail(thumbnailOf);
  /** The types a picture may depict (`DEPICTS`'s `to`), from the ontology's read above. */
  let depictable = new Set<string>();
  let picturesKnown = new Set<string>();
  let depictions = new Map<string, string>();
  let picturesRead = 0;
  // One batch read at a time, so two answers never write over each other's pictures.
  let pictureQueue: Promise<void> = Promise.resolve();
  const PICTURE_BATCH = 1000;
  const queuePictures = (ids: readonly string[]): Promise<void> => {
    pictureQueue = pictureQueue.then(async () => {
      for (let at = 0; at < ids.length; at += PICTURE_BATCH) {
        try {
          await loadEntityPictures(pictureApi, ids.slice(at, at + PICTURE_BATCH));
        } catch {
          // A read that fails leaves each item drawn as it was.
        }
      }
      picturesRead += 1;
      canvas.setAttribute("data-pictures-read", String(picturesRead));
    });
    return pictureQueue;
  };
  /** Reads the picture of each item new to the canvas, or whose `DEPICTS` links the stream changed, and of no other (rule 3: the batch
   * read answers only the pictures this reader may see). */
  const readPictures = (): void => {
    const g = graph();
    if (!g) return;
    const now = depictionsOf(g.mapEdges((id, a, _source, target) => ({ id, type: a.data.type, target })));
    const ids = picturesToRead(g.nodes(), picturesKnown, depictions, now);
    depictions = now;
    picturesKnown = new Set(g.nodes());
    if (ids.length > 0) void queuePictures(ids);
  };
  /** Each drawn item's picture: its own first, then the reader's choice for its type; counted on the canvas, never by id. */
  const applyImages = (): void => {
    const h = handle;
    if (!h) return;
    const choices = icons.choices();
    const quietFill = getComputedStyle(canvas).getPropertyValue("--text-secondary").trim();
    let own = 0;
    let typed = 0;
    h.graph.forEachNode((id) => {
      const colour = String(h.graph.getNodeAttribute(id, "color") ?? "");
      // The fill a drawing's ink is read against: the item's own colour where it is a hex value, else the tokens' quiet text colour.
      const fill = /^#[0-9a-f]{6}$/i.test(colour) ? colour : quietFill;
      const drawn = nodeImageOf(dataOf(id)?.type ?? "", entityPictureFor(id), choices, fill, (name, ink) => drawingUri(glyphMarkup(name, ink)));
      if (drawn.from === "own") own += 1;
      else if (drawn.from === "type") typed += 1;
      if ((h.graph.getNodeAttribute(id, "image") ?? "") === drawn.image) return;
      h.graph.setNodeAttribute(id, "image", drawn.image);
      h.graph.setNodeAttribute(id, "size", itemSize(h, id, drawn.image));
    });
    canvas.setAttribute("data-pictured-items", String(own));
    canvas.setAttribute("data-icon-items", String(typed));
    h.renderer.refresh();
  };
  onEntityPicturesChange(() => {
    applyImages();
    drawPicturePart();
  });

  // The Picture part of the item panel: for an Editor holding `edit_graph`, on an item a picture may depict and not drawn on a board.
  const partBox = byId("live-graph-picture");
  const partNow = byId("live-graph-picture-now");
  const partThumb = byId("live-graph-picture-thumb");
  const partFile = byId<HTMLInputElement>("live-graph-picture-file");
  const partMarkingBox = byId("live-graph-picture-marking");
  const partMarking = partMarkingBox ? choiceControl(partMarkingBox, "picture-marking", ICON_WORDS.marking) : null;
  const partBasis = byId<HTMLInputElement>("live-graph-picture-legal-basis");
  const partSet = partBox?.querySelector<HTMLButtonElement>('button[data-action="picture-set"]') ?? null;
  const partRemove = partBox?.querySelector<HTMLButtonElement>('button[data-action="picture-remove"]') ?? null;
  const partStatus = byId("live-graph-picture-status");
  let pictureFor: string | null = null;
  const canPicture = (id: string): boolean =>
    mayMark && expansion.canChange() && graph()?.hasNode(id) === true && depictable.has(dataOf(id)?.type ?? "") && !isDrawn(dataOf(id) as never);
  const fillMarkings = (order: string[]): void => {
    if (!partMarking) return;
    partMarking.set(order.map((name) => ({ value: name, text: name })));
  };
  function drawPicturePart(): void {
    if (!partBox) return;
    const id = focused;
    const on = id !== null && canPicture(id);
    partBox.hidden = !on;
    if (!on || id === null) return;
    if (pictureFor !== id) {
      pictureFor = id;
      if (partStatus) partStatus.textContent = "";
      if (partFile) partFile.value = "";
    }
    const own = ownPictureOf(entityPictureFor(id));
    if (partNow) partNow.textContent = own === undefined ? PICTURE_WORDS.none : PICTURE_WORDS.has;
    if (partThumb) {
      if (own === undefined) partThumb.replaceChildren();
      else {
        const img = el("img");
        img.src = own;
        // The owner's condition for 0.7.5: with the file store hung this is a broken image and its alt is all a person gets, so it names the
        // item it belongs to, never a file name, a reference or an id. An item with no name on the graph is said as one with no name.
        img.alt = PICTURE_WORDS.alt(labelOfId(id) ?? "");
        img.width = 64;
        img.height = 64;
        partThumb.replaceChildren(img);
      }
    }
    if (partRemove) partRemove.hidden = own === undefined;
  }
  function pictureItems(id: string): { says: string; act: () => void }[] {
    if (!canPicture(id)) return [];
    return [
      {
        says: PICTURE_WORDS.menu,
        act: () => {
          focused = id;
          if (!ring.includes(id)) ring = [id];
          show();
          // PV-GRAPH item 5: the form is folded behind Add a picture; it is opened first, so the file field can take the focus.
          const fold = byId<HTMLDetailsElement>("live-graph-picture-add");
          if (fold) fold.open = true;
          partFile?.focus();
        },
      },
    ];
  }
  const partSays = (words: string): void => {
    if (partStatus) partStatus.textContent = words;
  };
  partSet?.addEventListener("click", () => {
    const id = pictureFor;
    if (id === null || !partSet) return;
    const file = partFile?.files?.[0];
    if (!file) return partSays(PICTURE_WORDS.needFile);
    const basis = legalBasisOf(partBasis?.value ?? "");
    if (basis === null) return partSays(PICTURE_WORDS.needBasis);
    partSays(PICTURE_WORDS.sending);
    partSet.disabled = true;
    void pictures.set(id, file, partMarking?.value ?? "", basis).then((refused) => {
      partSet.disabled = false;
      if (refused !== null) return partSays(refused);
      if (partFile) partFile.value = "";
      partSays(PICTURE_WORDS.set);
      // The stream's delta asks for it too; this asks at once, as the workspace's Picture part does.
      void queuePictures([id]);
    });
  });
  partRemove?.addEventListener("click", () => {
    const id = pictureFor;
    if (id === null) return;
    void pictures.remove(id).then((refused) => {
      if (refused !== null) return partSays(refused);
      partSays(PICTURE_WORDS.removed);
      void queuePictures([id]);
      partSet?.focus();
    });
  });

  // Icons: one picker and one file control for each type on the canvas, kept in this browser only.
  const iconsButton = document.querySelector<HTMLButtonElement>('button[data-action="icons"]');
  const iconsBox = byId("live-graph-icons");
  const iconPickers = byId("live-graph-icons-pickers");
  const iconsSaid = byId("live-graph-icons-status");
  const iconChanged = (kept: boolean, words: string): void => {
    ownIcons = new Set(Object.keys(icons.choices()));
    if (iconsSaid) iconsSaid.textContent = kept ? words : [words, ICON_WORDS.pageOnly].filter((w) => w !== "").join(" ");
    applyImages();
    drawLegendIcons();
    show();
  };
  function drawIconPickers(): void {
    if (!iconPickers) return;
    const g = graph();
    const pickers = iconPickersOf(g ? g.mapNodes((_id, a) => a.data.type) : [], icons.choices());
    if (pickers.length === 0) {
      iconPickers.replaceChildren(el("p", ICON_WORDS.noTypes));
      return;
    }
    const active = document.activeElement instanceof HTMLElement && iconPickers.contains(document.activeElement) ? document.activeElement.id : null;
    iconPickers.replaceChildren(
      ...pickers.flatMap((picker, i) => {
        const row = el("p");
        const selectId = "live-graph-icon-" + String(i);
        const label = el("label", ICON_WORDS.drawWith(picker.type));
        label.className = "govuk-label";
        label.htmlFor = selectId;
        const select = el("select");
        select.id = selectId;
        select.setAttribute("data-type", picker.type);
        for (const option of picker.options) {
          const made = el("option", option.label);
          made.value = option.value;
          select.append(made);
        }
        select.value = picker.chosen;
        select.addEventListener("change", () => {
          const choice = choiceOfValue(select.value);
          if (choice === undefined) return;
          iconChanged(icons.set(picker.type, choice), "");
        });
        row.append(label, document.createTextNode(" "), select);
        const fileRow = el("p");
        const fileId = "live-graph-icon-file-" + String(i);
        const fileLabel = el("label", ICON_WORDS.fromFile(picker.type));
        fileLabel.className = "govuk-label";
        fileLabel.htmlFor = fileId;
        const file = el("input");
        file.type = "file";
        file.id = fileId;
        file.accept = PICTURE_ACCEPT;
        file.addEventListener("change", () => {
          const chosen = file.files?.[0];
          if (!chosen) return;
          const refusal = checkPictureFile(chosen);
          if (refusal !== null) {
            if (iconsSaid) iconsSaid.textContent = refusal;
            file.value = "";
            return;
          }
          void thumbnailOf(chosen).then(
            (dataUrl) => {
              const kept = icons.set(picker.type, { kind: "image", dataUrl });
              drawIconPickers();
              byId(fileId)?.focus();
              iconChanged(kept, ICON_WORDS.chosen(picker.type));
            },
            (error: unknown) => {
              if (iconsSaid) iconsSaid.textContent = error instanceof Error ? error.message : String(error);
            },
          );
        });
        fileRow.append(fileLabel, document.createTextNode(" "), file);
        return [row, fileRow];
      }),
    );
    if (active) byId(active)?.focus();
  }
  const closeIcons = (): void => {
    if (!iconsBox || !iconsButton) return;
    iconsBox.hidden = true;
    iconsButton.setAttribute("aria-expanded", "false");
    iconsButton.focus();
  };
  iconsButton?.addEventListener("click", () => {
    if (!iconsBox) return;
    if (!iconsBox.hidden) return closeIcons();
    drawIconPickers();
    if (iconsSaid) iconsSaid.textContent = "";
    iconsBox.hidden = false;
    iconsButton.setAttribute("aria-expanded", "true");
    iconPickers?.querySelector<HTMLSelectElement>("select")?.focus();
  });
  iconsBox?.querySelector('button[data-action="icons-close"]')?.addEventListener("click", closeIcons);
  iconsBox?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    closeIcons();
  });
  // ------------------------------------------------------------------------------------------ an answer's items (GA1e)
  // After *Show all on graph* under an Ask & Chat answer: the conversation read once, as the page opens, and once the graph is first drawn
  // the answer's nodes on it selected and the first brought into view (v0.6.0 #5). Nothing is sent; an answer not in the reader's
  // conversation selects nothing.
  const answerWanted = answerParam(location.search);
  let answerRead: Promise<unknown> | undefined = answerWanted === undefined ? undefined : readConversation(data.case);
  // FE5 (R97): what the case's search chose, selected once as the graph is first drawn, the first focused so focusing the canvas keeps
  // the choice; how many are not on the graph is said. FC2's analysis takes the selection from there (landing C2).
  let searchChoice = data.choose;
  /** FC2: the Analyse panel's route, lit once the graph holds it, as Find paths lights one (`lightRoute`): the rest quiet, put back the
   * same way. An item the route holds that the graph does not is the panel's to count, in words. */
  let analyseRoute = data.analyseLit;
  const lightAnalysed = (): void => {
    const wanted = analyseRoute;
    const h = handle;
    if (!wanted || !h || !wanted.nodes.some((id) => h.graph.hasNode(id))) return;
    analyseRoute = undefined;
    putBack();
    const quiet = getComputedStyle(canvas).getPropertyValue("--border").trim();
    const route = { nodes: wanted.nodes.map((id) => ({ id, type: "", label: "" })), edges: wanted.edges.map((id) => ({ id, type: "" })) } as LiveRoute;
    const lit = lightRoute(h.graph as never, route, quiet);
    unlight = lit.restore;
    litRoute = route;
    canvas.setAttribute("data-path-lit", String(lit.lit.length));
    canvas.setAttribute("data-path-quiet", String(lit.quiet));
    h.renderer.refresh();
  };
  const selectSearchChoice = (): void => {
    const wanted = searchChoice;
    searchChoice = undefined;
    if (wanted === undefined || wanted.length === 0) return;
    const got = chosenFromSearch(wanted, (id) => handle?.graph.hasNode(id) === true);
    const first = got.ring[0];
    if (first !== undefined) {
      ring = got.ring;
      focused = first;
      link = null;
    }
    arrival = { state: `${focused ?? ""}|${ring.join(",")}`, says: got.says };
    show();
  };

  const selectAnswer = (): void => {
    const reading = answerRead;
    if (reading === undefined || answerWanted === undefined) return;
    answerRead = undefined;
    void reading.then((body) => {
      const ids = answerSelection(body, answerWanted, (id) => handle?.graph.hasNode(id) === true);
      const first = ids[0];
      if (first === undefined) return;
      ring = ids;
      focused = first;
      link = null;
      show();
      requestAnimationFrame(() => void centreOn(handle, first).then(() => show()));
    });
  };

  // ------------------------------------------------------------------------------------------ the drawing
  // The marking strip (FRAME_SKETCH_v3, layer 1 and check 6): the items arrive by the live stream after the page has drawn, so the server's
  // strip says the deployment's floor; each change raises it to the highest marking drawn, by the server's own rule (`screenMarking`,
  // ADR-115 decision 2), from the scheme's order the frame writes on the strip (`macros/marking.njk`). It never says less than an item.
  const strip = document.querySelector<HTMLElement>(".classification-strip");
  const stripOrder = (strip?.dataset["markingOrder"] ?? "").split("|").filter((m) => m !== "");
  const stripFloor = strip?.dataset["markingFloor"] || null;
  const raiseStrip = (store: NonNullable<ReturnType<typeof graph>>): void => {
    if (strip === null || stripOrder.length === 0) return;
    const drawn: string[] = [];
    const markingOf = (attributes: unknown): string | undefined => (attributes as { data?: { handling?: { classification?: unknown } } }).data?.handling?.classification as string | undefined;
    store.forEachNode((_id, attributes) => {
      const marking = markingOf(attributes);
      if (typeof marking === "string" && marking !== "") drawn.push(marking);
    });
    store.forEachEdge((_id, attributes) => {
      const marking = markingOf(attributes);
      if (typeof marking === "string" && marking !== "") drawn.push(marking);
    });
    strip.textContent = screenMarking(drawn, stripOrder, stripFloor);
  };
  // The review's S5: while the graph holds nothing, the canvas says how to start, and the legend, with nothing to list, is not shown.
  const emptyWords = byId("live-graph-empty");
  // P4 (R223 7b): with scripts, the list is taken into the stage, the canvas's own box (`liveEmptyState.ts`).
  adoptEmptyState(emptyWords, byId("live-graph-stage"));
  const showEmpty = (empty: boolean): void => {
    if (emptyWords) emptyWords.hidden = !empty;
    if (legendBox) legendBox.hidden = empty;
  };
  /** PV-GRAPH (the conductor, 10:44 and 12:06): the first drawing of two or more items is laid out, organic, and fitted to the room, once,
   * whether those items came with the first mount or with a later delta; never again after, so a reader's own arrangement stays. */
  let laidOutFirst = false;
  const layOutFirst = (): void => {
    if (laidOutFirst || !handle || !canvas || handle.graph.order < 2) return;
    laidOutFirst = true;
    applyLayout(true);
    spaceLabels(handle);
    refit();
    canvas.setAttribute("data-first-layout", "organic");
  };
  const draw = (): void => {
    const store = graph();
    if (!store) return;
    raiseStrip(store);
    showEmpty(store.order === 0);
    if (!handle) {
      // The owner's look at 17:08, item 2: the item chosen ringed in the focus colour (a token: GOV.UK's yellow).
      const haloColour = getComputedStyle(canvas).getPropertyValue("--focus").trim();
      handle = mountGraph(
        canvas,
        { nodes: store.mapNodes((id, a) => ({ id, type: a.data.type })), edges: store.mapEdges((id, a, source, target) => ({ id, source, target, state: a.data.provenance?.state })) },
        // G4 GRAPH (d, rows 6 and 7): the zoom, the legend and the selection bar lie on the canvas, so the drawing keeps a margin inside
        // its edges, where they sit, and an item drawn at an edge is not hidden under the selection bar it is chosen with.
        { labelOf: (id) => labelOfId(id), images: true, settings: { stagePadding: STAGE_PADDING_PX }, ...(haloColour ? { halo: haloColour } : {}) },
      );
      wire(handle);
      applyLooks();
      selectAnswer();
    } else {
      const drawn = handle.graph;
      drawn.forEachEdge((id) => {
        if (!store.hasEdge(id)) drawn.dropEdge(id);
      });
      drawn.forEachNode((id) => {
        if (!store.hasNode(id)) drawn.dropNode(id);
      });
      const nodes = store.filterNodes((id) => !drawn.hasNode(id)).map((id) => ({ id, type: store.getNodeAttribute(id, "data").type }));
      const edges = store.filterEdges((id) => !drawn.hasEdge(id)).map((id) => ({ id, source: store.source(id), target: store.target(id), state: store.getEdgeAttribute(id, "data").provenance?.state }));
      void handle.expand({ nodes, edges }).then(() => {
        applyLooks();
        applyLegend();
        counts();
        if (handle) smallGraph(handle);
        layOutFirst();
      });
    }
    layOutFirst();
    legend = legendOf(store.mapEdges((_id, a) => a.data.type), legend.folded, legend.position, legend.hidden());
    drawLegend();
    drawLegendIcons();
    if (labelsBox && !labelsBox.hidden) drawPickers();
    applyLegend();
    counts();
    if (handle) smallGraph(handle);
    redraw();
    expansion.changed();
    metrics.changed();
    markDrawn();
    // The groups follow the store (GRAPH1 review): an item the stream takes away leaves its group, so a folded group keeps a stand-in that
    // is on the canvas and counts only what is left; a group left with nothing goes.
    if (communities) {
      communities = communities.map((c) => ({ ...c, members: c.members.filter((id) => store.hasNode(id)) })).filter((c) => c.members.length > 0);
      applyFolds();
    }
    askLit();
    applyLit();
    askPlayback();
    if (playedOnce) drawClock(false);
    // GG3d2: a change's new link, once its replace delta is in the store.
    relink();
    readPictures();
    applyImages();
    resolution.changed((ids, linkId) => ids.every((id) => store.hasNode(id)) && (linkId === null || store.hasEdge(linkId)));
    if (iconsBox && !iconsBox.hidden) drawIconPickers();
    // The selection and the bar follow the store (an item taken out leaves the selection: GG2g2).
    show();
    // FE5: the search's choice, once, with the graph whole (its own words said last, not lost to the item's above).
    selectSearchChoice();
    lightAnalysed();
  };

  // ------------------------------------------------------------------------------------------ clear of the legend (the review's S1)
  /** How much of the canvas's width the legend takes on each side, with a gap: none while it is folded or hidden. */
  const legendReserve = (): { left: number; right: number } => {
    if (!canvas || !legendBox || legendBox.hidden || legend.folded || legendBox.offsetParent === null) return { left: 0, right: 0 };
    const c = canvas.getBoundingClientRect();
    const l = legendBox.getBoundingClientRect();
    if (l.width === 0) return { left: 0, right: 0 };
    return legend.position.endsWith("right") ? { left: 0, right: Math.max(0, c.right - l.left) + LEGEND_GAP_PX } : { left: Math.max(0, l.right - c.left) + LEGEND_GAP_PX, right: 0 };
  };
  /** The camera that fits the drawing to the canvas less the legend's side. For a graph a page can draw (PV-GRAPH): the drawing as it
   * is drawn, its labels included, as large as fits the room the legend leaves inside the stage's padding, its middle the room's middle.
   * Past that, or with nothing to measure: the whole-canvas fit scaled to the room left, and moved so the drawing's middle is the room's. */
  const clearFit = (h: GraphHandle): { x: number; y: number; ratio: number; angle: number } => {
    const whole = { x: 0.5, y: 0.5, ratio: 1, angle: 0 };
    const { width, height } = h.renderer.getDimensions();
    const reserve = legendReserve();
    const room = width - reserve.left - reserve.right;
    if (width > 0 && height > 0 && room > width / 3 && h.graph.order > 0 && h.graph.order <= EXTENT_MOST) {
      const fitted = drawingFit(h, whole, zoomClear({ left: reserve.left + STAGE_PADDING_PX, right: width - reserve.right - STAGE_PADDING_PX, top: STAGE_PADDING_PX, bottom: height - STAGE_PADDING_PX }));
      if (fitted) return fitted;
    }
    if (width <= 0 || room <= width / 3 || reserve.left + reserve.right === 0) return whole;
    const ratio = width / room;
    const scaled = { ...whole, ratio };
    const middle = h.renderer.viewportToFramedGraph({ x: width / 2, y: 0 }, { cameraState: scaled });
    const roomMiddle = h.renderer.viewportToFramedGraph({ x: reserve.left + room / 2, y: 0 }, { cameraState: scaled });
    return { ...scaled, x: 0.5 + (middle.x - roomMiddle.x) };
  };
  /** The room clear of the zoom buttons, which lie on the canvas in a corner: moved in from their side or from their edge, whichever
   * leaves the larger room. */
  const zoomClear = (room: { left: number; right: number; top: number; bottom: number }): { left: number; right: number; top: number; bottom: number } => {
    const zoom = region?.querySelector<HTMLElement>(".live-graph__zoom");
    if (!canvas || !zoom || zoom.offsetParent === null) return room;
    const c = canvas.getBoundingClientRect();
    const z = zoom.getBoundingClientRect();
    if (z.width === 0 || z.height === 0) return room;
    const box = { left: z.left - c.left - LEGEND_GAP_PX, right: z.right - c.left + LEGEND_GAP_PX, top: z.top - c.top - LEGEND_GAP_PX, bottom: z.bottom - c.top + LEGEND_GAP_PX };
    if (box.right <= room.left || box.left >= room.right || box.bottom <= room.top || box.top >= room.bottom) return room;
    const atLeft = box.left - room.left < room.right - box.right;
    const atTop = box.top - room.top < room.bottom - box.bottom;
    const across = atLeft ? { ...room, left: Math.max(room.left, box.right) } : { ...room, right: Math.min(room.right, box.left) };
    const down = atTop ? { ...room, top: Math.max(room.top, box.bottom) } : { ...room, bottom: Math.min(room.bottom, box.top) };
    const area = (r: typeof room): number => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
    return area(across) >= area(down) ? across : down;
  };
  /** The most a fit enlarges the drawing: a graph of one or two items is not drawn across the whole canvas. */
  const FIT_MOST = 4;
  /** The camera at which the drawing (each item's disc and its label's box, in the canvas's pixels) is as large as fits `room`, and
   * centred in it; `null` with nothing drawn. Items' places scale with the zoom; their labels keep their size on the screen, and each
   * disc is allowed the largest an item is drawn at (Sigma's display size follows the camera, and the fit must not: F gives one view). */
  const drawingFit = (h: GraphHandle, whole: { x: number; y: number; ratio: number; angle: number }, room: { left: number; right: number; top: number; bottom: number }): { x: number; y: number; ratio: number; angle: number } | null => {
    const { width, height } = h.renderer.getDimensions();
    if (measure) measure.font = `normal ${LABEL_PX}px Arial`;
    const parts: { x: number; y: number; radius: number; label: number }[] = [];
    h.graph.forEachNode((id) => {
      const shown = h.renderer.getNodeDisplayData(id);
      if (!shown || shown.visibility === "hidden") return;
      const at = h.renderer.framedGraphToViewport(shown, { cameraState: whole });
      const text = typeof shown.label === "string" ? shown.label : "";
      // A thinned graph is fitted by its items alone: its labels are chosen after the fit, to what room is left (`thinLabels`).
      parts.push({ x: at.x - width / 2, y: at.y - height / 2, radius: PICTURED_NODE_SIZE, label: text !== "" && measure && !thinned(h) ? measure.measureText(text).width + 3 : 0 });
    });
    if (parts.length === 0 || room.right <= room.left || room.bottom <= room.top) return null;
    const extentAt = (zoom: number) => {
      let left = Infinity;
      let right = -Infinity;
      let top = Infinity;
      let bottom = -Infinity;
      for (const part of parts) {
        left = Math.min(left, part.x * zoom - part.radius);
        right = Math.max(right, part.x * zoom + part.radius + part.label);
        top = Math.min(top, part.y * zoom - Math.max(part.radius, LABEL_PX / 2));
        bottom = Math.max(bottom, part.y * zoom + Math.max(part.radius, LABEL_PX / 2));
      }
      return { left, right, top, bottom };
    };
    const fits = (zoom: number): boolean => {
      const e = extentAt(zoom);
      return e.right - e.left <= room.right - room.left && e.bottom - e.top <= room.bottom - room.top;
    };
    // The largest zoom that fits, found by halving: the extent grows with the zoom, so what fits at one zoom fits at any smaller.
    let low = 0.01;
    let high = FIT_MOST;
    if (fits(high)) low = high;
    else for (let step = 0; step < 30; step++) {
      const mid = (low + high) / 2;
      if (fits(mid)) low = mid;
      else high = mid;
    }
    const zoom = low;
    const e = extentAt(zoom);
    // The canvas's middle shows the point that puts the drawing's middle at the room's middle, in the whole fit's pixels.
    const lookX = ((e.left + e.right) / 2 - ((room.left + room.right) / 2 - width / 2)) / zoom;
    const lookY = ((e.top + e.bottom) / 2 - ((room.top + room.bottom) / 2 - height / 2)) / zoom;
    const look = h.renderer.viewportToFramedGraph({ x: width / 2 + lookX, y: height / 2 + lookY }, { cameraState: whole });
    return { x: look.x, y: look.y, ratio: 1 / zoom, angle: 0 };
  };
  let refit = (): void => undefined;
  /** The size an item is drawn at: on a small graph by how connected it is (the owner's look at 17:08, item 2: a hub stands out); on a
   * larger one a picture's size with a picture, else `NODE_SIZE`, which the frame budget is measured with. */
  const itemSize = (h: GraphHandle, id: string, image: unknown): number => {
    if (h.graph.order <= SMALL_GRAPH_MOST) {
      let most = 0;
      h.graph.forEachNode((other) => {
        most = Math.max(most, h.graph.degree(other));
      });
      return sizeByLinks(h.graph.hasNode(id) ? h.graph.degree(id) : 0, most);
    }
    return typeof image === "string" && image !== "" ? PICTURED_NODE_SIZE : NODE_SIZE;
  };
  /** Every label and visible items on a small graph, Sigma's thinning and `NODE_SIZE` on a larger one. The label setting is set only when
   * the graph crosses the line, as each setting redraws; the sizes are written while it is small, and once more as it crosses. */
  let wasSmall: boolean | null = null;
  const smallGraph = (h: GraphHandle): void => {
    const small = h.graph.order <= SMALL_GRAPH_MOST;
    if (!small && wasSmall === false) return;
    let changed = false;
    h.graph.forEachNode((id, a) => {
      const size = itemSize(h, id, a["image"]);
      if (a["size"] !== size) {
        h.graph.setNodeAttribute(id, "size", size);
        changed = true;
      }
    });
    // The owner's look at 17:08, item 2: the sizes drawn, least to most, said on the canvas (never which item is which).
    const sizes = h.graph.mapNodes((_id, a) => Number(a["size"] ?? 0));
    canvas.setAttribute("data-item-size-range", sizes.length === 0 ? "" : `${Math.min(...sizes)}-${Math.max(...sizes)}`);
    if (small !== wasSmall) {
      wasSmall = small;
      applyDensity(h);
    } else if (changed) h.renderer.refresh();
  };
  /** R241 (Organic A): whether labels are thinned by the page: a graph past `THIN_ABOVE` items and still one a page can draw whole. Past it,
   * Sigma's own label grid thins them, as before. */
  const thinned = (h: GraphHandle): boolean => h.graph.order > THIN_ABOVE && h.graph.order <= SMALL_GRAPH_MOST;
  let density: number | null = null;
  /** Every label on a small graph; none by Sigma's grid on a thinned one (the page names the ones it chooses, `labelShown`); the grid's own on a larger. */
  const applyDensity = (h: GraphHandle): void => {
    const want = h.graph.order > SMALL_GRAPH_MOST ? 1 : thinned(h) ? 0 : ALL_LABELS;
    if (want === density) return;
    density = want;
    h.renderer.setSetting("labelDensity", want);
  };
  const labelsNote = byId("live-graph-labels-note");
  /** R241 (Organic A): above `THIN_ABOVE` items, the labels drawn are the chosen items', their neighbours' and the most linked items', each clear of
   * every other and inside the room the legend leaves; the page says how many of how many. Worked out after each render, and writing only
   * what changed, so it settles. */
  const thinLabels = (h: GraphHandle): void => {
    applyDensity(h);
    const g = h.graph;
    if (!thinned(h)) {
      let cleared = false;
      g.forEachNode((id, a) => {
        if (a["labelShown"] === true) {
          g.setNodeAttribute(id, "labelShown", false);
          cleared = true;
        }
      });
      if (cleared) h.renderer.refresh();
      if (labelsNote) labelsNote.textContent = "";
      canvas.removeAttribute("data-labels-shown");
      return;
    }
    const { width, height } = h.renderer.getDimensions();
    const reserve = legendReserve();
    const chosen = new Set(ring.filter((id) => g.hasNode(id)));
    if (focused !== null && g.hasNode(focused)) chosen.add(focused);
    const neighbours = new Set<string>();
    for (const id of chosen) for (const other of g.neighbors(id)) neighbours.add(other);
    const route = new Set((litRoute?.nodes ?? []).map((n) => n.id).filter((id) => g.hasNode(id)));
    const boxes = drawnBoxes(h, false);
    const shown = chooseLabels(
      boxes.map((d) => ({ id: d.id, box: d.label, links: g.degree(d.id) })),
      chosen,
      route,
      neighbours,
      { l: reserve.left, t: 0, r: width - reserve.right, b: height },
    );
    let changed = false;
    g.forEachNode((id, a) => {
      const now = shown.has(id);
      if ((a["labelShown"] === true) !== now) {
        g.setNodeAttribute(id, "labelShown", now);
        changed = true;
      }
    });
    if (changed) h.renderer.refresh();
    const named = boxes.filter((d) => d.named).length;
    if (labelsNote) labelsNote.textContent = labelsShownSays(shown.size, named);
    canvas.setAttribute("data-labels-shown", `${shown.size}/${named}`);
    // For the page's tests: whether every item on the route lit is named (never an id).
    if (route.size === 0) canvas.removeAttribute("data-route-labelled");
    else canvas.setAttribute("data-route-labelled", [...route].every((id) => shown.has(id) || !boxes.find((d) => d.id === id)?.named) ? "1" : "0");
    // For the page's tests: whether every item chosen is named (never an id).
    if (chosen.size === 0) canvas.removeAttribute("data-chosen-labelled");
    else canvas.setAttribute("data-chosen-labelled", [...chosen].every((id) => shown.has(id) || !boxes.find((d) => d.id === id)?.named) ? "1" : "0");
  };
  /** Sigma 4 holds no label size, weight or font among its settings: its labels are drawn in its own default, 14px Arial, normal. */
  const LABEL_PX = 14;
  /** Each drawn item on the canvas, in the canvas's pixels, with its label's box as Sigma draws it (from the disc's edge, the font's height
   * about the item's middle; none for an item with no label). `onlyShown`: only the labels Sigma shows, as its label grid thins them. */
  const drawnBoxes = (h: GraphHandle, onlyShown: boolean): { id: string; x: number; y: number; radius: number; label: { l: number; t: number; r: number; b: number } | null; named: boolean }[] => {
    if (measure) measure.font = `normal ${LABEL_PX}px Arial`;
    const shownLabels = onlyShown ? h.renderer.getNodeDisplayedLabels() : null;
    const out: { id: string; x: number; y: number; radius: number; label: { l: number; t: number; r: number; b: number } | null; named: boolean }[] = [];
    h.graph.forEachNode((id) => {
      const shown = h.renderer.getNodeDisplayData(id);
      if (!shown || shown.visibility === "hidden") return;
      const at = h.renderer.framedGraphToViewport(shown);
      const radius = h.renderer.scaleSize(shown.size);
      const text = typeof shown.label === "string" ? shown.label : "";
      const width = text !== "" && measure ? measure.measureText(text).width + 3 : 0;
      const label = width > 0 && (shownLabels === null || shownLabels.has(id)) ? { l: at.x + radius, t: at.y - LABEL_PX / 2, r: at.x + radius + width, b: at.y + LABEL_PX / 2 } : null;
      out.push({ id, x: at.x, y: at.y, radius, label, named: width > 0 });
    });
    return out;
  };
  const overlap = (a: { l: number; t: number; r: number; b: number }, b: { l: number; t: number; r: number; b: number }): boolean => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  /** PV-GRAPH: the first drawing's labels spaced clear of each other. Where two labels overlap, their items are moved apart up and down,
   * each half the overlap and a 4px gap, in the canvas's pixels under the fitted camera; a few rounds, as each move refits the drawing. */
  const LABEL_GAP_PX = 4;
  const SPACING_ROUNDS = 12;
  const spaceLabels = (h: GraphHandle): void => {
    if (h.graph.order > EXTENT_MOST || thinned(h)) return;
    const camera = h.renderer.getCamera();
    for (let round = 0; round < SPACING_ROUNDS; round++) {
      camera.setState(clearFit(h));
      const boxes = drawnBoxes(h, false).filter((d) => d.label !== null);
      const moves = new Map<string, number>();
      for (let i = 0; i < boxes.length; i++) {
        for (let k = i + 1; k < boxes.length; k++) {
          const a = boxes[i]!;
          const b = boxes[k]!;
          if (!overlap(a.label!, b.label!)) continue;
          const [upper, lower] = a.y <= b.y ? [a, b] : [b, a];
          const need = (upper.label!.b - lower.label!.t + LABEL_GAP_PX) / 2;
          moves.set(upper.id, (moves.get(upper.id) ?? 0) - need);
          moves.set(lower.id, (moves.get(lower.id) ?? 0) + need);
        }
      }
      if (moves.size === 0) break;
      for (const [id, dy] of moves) {
        const shown = boxes.find((d) => d.id === id)!;
        const to = h.renderer.viewportToGraph({ x: shown.x, y: shown.y + dy });
        h.graph.setNodeAttribute(id, "y", to.y);
      }
      h.renderer.refresh();
    }
  };
  let extentAsked = false;
  const measure = document.createElement("canvas").getContext("2d");
  /** The drawing's extent on the canvas, its labels' ends included, said on the canvas for the page and its tests (`data-drawn-extent`:
   * left, top, right, bottom, in the canvas's pixels; never an id). Worked out after a render, once a frame, for a graph a page can draw. */
  const sayExtent = (h: GraphHandle): void => {
    if (extentAsked || !canvas) return;
    extentAsked = true;
    requestAnimationFrame(() => {
      extentAsked = false;
      const g = h.graph;
      if (g.order === 0 || g.order > EXTENT_MOST) {
        canvas.removeAttribute("data-drawn-extent");
        canvas.removeAttribute("data-label-overlaps");
        canvas.removeAttribute("data-labels-hidden");
        canvas.removeAttribute("data-smallest-item");
        return;
      }
      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;
      const drawn = drawnBoxes(h, true);
      for (const d of drawn) {
        left = Math.min(left, d.x - d.radius);
        top = Math.min(top, d.y - Math.max(d.radius, LABEL_PX / 2));
        right = Math.max(right, d.label ? d.label.r : d.x + d.radius);
        bottom = Math.max(bottom, d.y + Math.max(d.radius, LABEL_PX / 2));
      }
      if (Number.isFinite(left)) canvas.setAttribute("data-drawn-extent", [left, top, right, bottom].map((n) => n.toFixed(0)).join(","));
      // PV-GRAPH: how many pairs of the labels Sigma shows are drawn over each other (`data-label-overlaps`), for the page and its tests.
      const labels = drawn.flatMap((d) => (d.label ? [d.label] : []));
      let overlaps = 0;
      for (let a = 0; a < labels.length; a++) for (let b = a + 1; b < labels.length; b++) if (overlap(labels[a]!, labels[b]!)) overlaps++;
      canvas.setAttribute("data-label-overlaps", String(overlaps));
      // How many named items are drawn with no label (Sigma's label grid thins them), and the smallest item's width on the screen.
      canvas.setAttribute("data-labels-hidden", String(drawn.filter((d) => d.named && d.label === null).length));
      if (drawn.length > 0) canvas.setAttribute("data-smallest-item", Math.min(...drawn.map((d) => 2 * d.radius)).toFixed(1));
    });
  };

  // ------------------------------------------------------------------------------------------ the canvas's keys
  const wire = (h: GraphHandle): void => {
    if (!canvas) return;
    const camera = h.renderer.getCamera();
    const showCamera = (): void => {
      canvas.setAttribute("data-camera-ratio", camera.ratio.toFixed(3));
      canvas.setAttribute("data-camera", `${camera.x.toFixed(3)},${camera.y.toFixed(3)},${camera.ratio.toFixed(3)}`);
    };
    camera.on("updated", showCamera);
    showCamera();
    smallGraph(h);
    const ZOOM_STEP = 1.5;
    const zoomIn = (): void => void camera.animate({ ratio: camera.getBoundedRatio(camera.ratio / ZOOM_STEP) }, { duration: 150 });
    const zoomOut = (): void => void camera.animate({ ratio: camera.getBoundedRatio(camera.ratio * ZOOM_STEP) }, { duration: 150 });
    const fit = (): void => void camera.animate(clearFit(h), { duration: 150 });
    // G4 GRAPH (d, the review's S1): the drawing fitted clear of the legend's box from the start, and again when the legend moves,
    // folds or unfolds, or the window changes.
    camera.setState(clearFit(h));
    refit = () => void camera.animate(clearFit(h), { duration: 150 });
    // A resize makes Sigma 4 index the items again, and it normalises their places (`getNodeDisplayData`'s x and y) in its next frame, not in
    // this event: the fit read in between measured raw places against an extent of 0 to 1 and zoomed to 100 (the chosen item alone, "Labels
    // shown for 1 of 47"). So the refit waits for the frame Sigma draws after the resize.
    window.addEventListener("resize", () => {
      h.renderer.once("afterRender", () => refit());
      h.renderer.scheduleRender();
    });
    h.renderer.on("afterRender", () => {
      thinLabels(h);
      sayExtent(h);
    });
    for (const button of Array.from(region?.querySelectorAll<HTMLButtonElement>(".live-graph__zoom button[data-action]") ?? [])) {
      const action = button.getAttribute("data-action");
      button.addEventListener("click", () => (action === "zoom-in" ? zoomIn() : action === "zoom-out" ? zoomOut() : fit()));
    }
    canvas.addEventListener("focus", () => {
      const g = graph();
      if (focused === null && g && g.order > 0) {
        focused = g.nodes()[0] as string;
        ring = [focused];
        show();
      }
    });
    // A drag moves the item, or the whole selection when the item is in it, for this reader alone (GG2g2; `nodeDrag.ts`).
    let dragging: { from: { x: number; y: number }; start: Map<string, { x: number; y: number }> } | null = null;
    h.renderer.on("downNode", ({ node, event }) => {
      const ids = ring.includes(node) ? ring : [node];
      dragging = { from: h.renderer.viewportToGraph(event), start: new Map(ids.filter((id) => h.graph.hasNode(id)).map((id) => [id, { x: Number(h.graph.getNodeAttribute(id, "x")), y: Number(h.graph.getNodeAttribute(id, "y")) }])) };
      h.renderer.setSetting("enableCameraPanning", false);
    });
    h.renderer.getMouseCaptor().on("mousemovebody", (event) => {
      if (!dragging) return;
      for (const [id, at] of dragTargets(dragging.start, dragging.from, h.renderer.viewportToGraph(event))) {
        h.graph.setNodeAttribute(id, "x", at.x);
        h.graph.setNodeAttribute(id, "y", at.y);
      }
      event.preventSigmaDefault();
      event.original.preventDefault();
    });
    h.renderer.getMouseCaptor().on("mouseup", () => {
      if (!dragging) return;
      dragging = null;
      h.renderer.setSetting("enableCameraPanning", true);
      counts();
    });
    h.renderer.on("clickNode", ({ node, event }) => {
      const original = event.original as MouseEvent;
      if (original.ctrlKey || original.metaKey) ring = ring.includes(node) ? ring.filter((id) => id !== node) : [...ring, node];
      else if (original.shiftKey) {
        // FE4 (R97): Shift-click chooses 2 to 25 items; a 26th is refused in words and nothing changes.
        const chosen = shiftChoice(ring, node);
        ring = chosen.ring;
        if (chosen.refused !== undefined && announce) announce.textContent = chosen.refused;
      } else ring = [node];
      focused = node;
      show();
    });
    canvas.addEventListener("keydown", (event) => {
      const g = graph();
      if (!g) return;
      const ctrl = event.ctrlKey || event.metaKey;
      const across = event.key === "ArrowRight" || event.key === "ArrowLeft";
      const back = event.key === "ArrowLeft" || event.key === "ArrowUp";
      const neighbours = (id: string): string[] => [...new Set(g.edges(id).map((e) => (g.source(e) === id ? g.target(e) : g.source(e))).filter((other) => other !== id))];
      if (event.key === " " && !ctrl && focused !== null) {
        // Space adds the focused item to the selection, or takes it out (GG2g1, `space-toggle-ring-membership`).
        const at = focused;
        ring = ring.includes(at) ? ring.filter((id) => id !== at) : [...ring, at];
        show();
      } else if (event.shiftKey && !ctrl && nudgeFor(event.key, event.altKey) !== null) {
        // Shift and an arrow key move the selection (GG2g2, `move-the-selection-with-shift-and-arrows`); Alt for a longer step.
        const step = nudgeFor(event.key, event.altKey) as { dx: number; dy: number };
        moveBy(ring.length > 0 ? ring : focused === null ? [] : [focused], step.dx, step.dy);
      } else if ((event.key === "g" || event.key === "G") && !ctrl && !event.altKey && focused !== null && communities !== null) {
        // g folds the focused item's group into one item and opens it again (GG2g3, `g-folds-and-opens-the-focused-nodes-group`).
        const at = focused;
        const own = communities.find((c) => c.members.includes(at));
        if (own) toggleFold(own.id);
      } else if (event.key === "Escape" && ring.length > 0) {
        // 0.7.5 N2: Escape on the canvas is the bar's Clear (Esc): the selection is cleared and the focus stays on the canvas.
        doAction("clear");
      } else if (event.key === "Delete" && link === null && ring.length > 0) {
        // Delete with items selected and no link reached takes them off the graph (GG2g2, `delete-removes-selected-nodes`).
        removeSelected();
      } else if (event.key === "Delete" && link !== null) {
        // A link L reached is hidden for this reader alone (GG2g1, `delete-hides-selected-link`): nothing is sent.
        hiddenLinks.add(link);
        link = null;
        inspect();
        applyLegend();
        handle?.renderer.refresh();
      } else if (link !== null && opensLinkMenu(event) && resolution.openLinkMenu(link)) {
        // A same-as link reached by L: its own menu (GG2h3), before the item's.
      } else if (expansion.key(event)) {
        // Enter or the backslash: the expansion's (GG2f1a).
      } else if ((event.key === "+" || event.key === "=") && !ctrl) zoomIn();
      else if (event.key === "-" && !ctrl) zoomOut();
      else if ((event.key === "f" || event.key === "F") && !ctrl && !event.altKey) fit();
      else if ((event.key === "l" || event.key === "L") && !ctrl && focused !== null) {
        const own = g.edges(focused).map((id) => ({ id, type: g.getEdgeAttribute(id, "data").type, source: g.source(id), target: g.target(id) }));
        link = linkStep(own, focused, link);
        const reached = own.find((e) => e.id === link);
        if (reached && announce) announce.textContent = linkSaid(reached, labelOfId(reached.source) ?? "", labelOfId(reached.target) ?? "");
        canvas.setAttribute("data-link", reached ? String(own.indexOf(reached) + 1) : "");
        inspect();
      } else if (across && ctrl && event.shiftKey) {
        focused = cycle(g.nodes(), focused, back);
        link = null;
        show();
      } else if (across && ctrl) {
        if (ring.length > 0) {
          focused = cycle(ring, focused, back);
          link = null;
          show();
        }
      } else if (event.key.startsWith("Arrow") && !ctrl && !event.shiftKey && focused !== null) {
        const near = neighbours(focused);
        const next = near.length === 0 ? null : (back ? near[near.length - 1] : near[0]) ?? null;
        if (next !== null) {
          focused = next;
          link = null;
          show();
        }
      } else return;
      event.preventDefault();
    });
  };

  // ------------------------------------------------------------------------------------------ the case past the cap (GG2f3)
  const overCap = (() => {
    const box = byId("live-graph-over-cap");
    box?.querySelector('button[data-action="try-again"]')?.addEventListener("click", () => live.tryAgain());
    return {
      show(on: boolean): void {
        if (box) box.hidden = !on;
      },
    };
  })();

  const live = startLive({
    // The browser's socket has what the client reads (`onopen`, `onmessage`, `onclose` with its code and reason, `send`, `close`); its
    // handlers' event types are the DOM's own, wider than the shared package's `SocketLike` names, hence the cast.
    createSocket: () => new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/v1/investigations/${encodeURIComponent(data.case)}/stream`) as unknown as SocketLike,
    sessionStands,
    onState: (state) => {
      // Past the cap (GG2f3; R146): the figure, then the cap's two options in words and Try again.
      status.textContent = state.kind === "live" ? "" : state.says;
      status.setAttribute("data-live-state", state.kind);
      overCap.show(state.kind === "too-large");
    },
    onChange: draw,
    // The case's matches changed (another reader's change of match strictness): this reader's own groups come with a fresh snapshot of
    // their own, asked of the stream (GG4i3; ADR-124 Amendment 19: the marker carries no group id), and the page says so.
    onReproject: (reason) => {
      live.resync();
      explain.reprojected(reason);
    },
    words: data.words,
  });
  working = live.workingSet;
}

start();
