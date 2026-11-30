// The Sigma-bound canvas — `spec/02_GLASS_FRONTEND.md` §1/§1.1,
// This checkpoint's own plan: "Sigma renderer with the
// full node state vocabulary... Canvas interaction: pan, zoom, select,
// lasso, radial context menu, expand... Semantic zoom."
//
// Node shape/fill/provenance is `@sigma/node-image` (a generated SVG per
// distinct combination, `packages/glass-shared/src/color/nodeVisual.ts`); the interaction-state ring
// is a composed `@sigma/node-border` layer. Both plugins read their own
// attributes directly off the graphology node (`packages/glass-shared/src/workingset/store.ts`'s
// `WorkingSetNodeAttributes`) — `canvas/nodeAttributes.ts`'s module
// docstring explains why that is not the `nodeReducer`'s job.
//
// **Known simplifications, disclosed rather than silent:**
// - Edges render as straight lines (Sigma 4's line path, `sigmaPrimitives.ts`), with an arrowhead
//   only for an edge type the ontology declares directed.
//   `@sigma/edge-curve`'s curved-parallel-edges at the Neighbourhood/
//   Link-detail bands (§1.1's table) is installed but not yet wired — a
//   visual refinement, not a correctness requirement this phase's exit
//   criterion tests.
// - A node is first placed by a deterministic pseudo-random scatter; a
//   force layout (`forceLayout.ts`, repulsion plus edge attraction) then
//   settles the working set whenever nodes or edges are added, for up to
//   `FORCE_LAYOUT_MAX_NODES` nodes. It is not ForceAtlas2 in a worker
//   (§5's own technique for the 50k/250k fixture), which is still not built
//   and still unmeasured; past the cap the scatter stays as it is.
import { DetailsToggle } from "../layout/PanelFrames";
import { CanvasToolbarCompact, isCompactToolbar } from "./toolbarCompact";
import { isToolbarKey } from "./toolbarVisibility";
import {
  linkHoverText,
  nodeWithinReach,
  redrawOnBandChange,
  redrawWhenCameraStops,
  refreshNodesWhenCameraStops,
  COMMUNITY_LINKS_ABOVE,
  communityGroupOf,
  communityLinks,
  drawsCommunityLinks,
  drawsNodeDots,
  zoomBandForRatio,
  emailsOutcomeText,
  showEmailsAsDocuments,
  eventsEntryLabel,
  eventsNoun,
  mayCarryText,
  edgeTypesOfferedFor,
  settledAnchors,
  dragTargets,
  keepPinned,
  nudgeFor,
  expansionLinksNotice,
  linksAmongNotice,
  showLinksAmong,
  gateExpansion,
  narrowingOptions,
  type NarrowingOption,
  fetchWouldAdd,
  type CaseView,
  saveView,
  fetchFirstSeen,
  removeFromWorkingSet,
  focusAnnouncement,
  settleLayout,
  type LayoutNode,
  ARRANGE_MAX_NODES,
  arrange,
  enclosingCircle,
  linkKey,
  packBubbles,
  treeLinkKeys,
  type LayoutMode,
  activePalette,
  onThemeChange,
  outcomeDeltas,
  type ClusterExplanation,
  type ExpansionOutcome,
  type LimitExceeded,
  type ResolutionOutcome,
  type WorkingSetDelta,
  type ExportMark,
  singleFlight,
  linkCaption,
  linkTypeName,
  expandOnDoubleClick,
  menuRequestForRightClick,
  previewCountFrom,
  type PreviewCount,
  nearestEdge,
  nextLink,
  type ScreenSegment,
  describeEmptyExpansion,
} from "@ospreyflow/glass-shared";
import type { StoreApi } from "zustand/vanilla";
import { useStore } from "zustand/react";
import { animateNodes } from "sigma/utils";
import Sigma, { DEFAULT_STYLES } from "sigma";
import {
  displayForEdgeProgram,
  displayForNodeProgram,
  glassPrimitivesFor,
  NODE_SHAPE,
  type NodeProgramName,
} from "./sigmaPrimitives";
import { GLASS_SIGMA_SETTINGS } from "./sigmaSettings";
import { attachLinkLabelLayer } from "./linkLabelLayer";
import { declareReducersItemState, reducerDependencies } from "./reducerDependency";
import { picksLinks, syncLinkPicking } from "./linkPicking";
import { drawnText, glassLabelStyles, labelFontFor, labelSides } from "./labelStyle";
import { markRenderer } from "./canvasMarks";
import {
  useId,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import type {
  Edge,
  EdgeTypeDef,
  EntityTypeDef,
  Node,
  Path as GraphPath,
  StrengthLegend,
} from "../../../../packages/schemas/generated";
import { captureChartImage, type CanvasDrawing } from "../export/chartExport";
import { pointInPolygon } from "../map/geometry";
import type {
  OntologyRegistry,
  WorkingSetEdgeAttributes,
  WorkingSetGraph,
  WorkingSetNodeAttributes,
  WorkingSetStoreState,
} from "@ospreyflow/glass-shared";
import {
  computeClusterGraphAttributes,
  computeEdgeAttributes,
  computeNodeFrameAttributes,
  nodeLabel,
  computeNodeGraphAttributes,
  SELECTED_SCALE,
  declaredFor,
  edgeProgramFor,
} from "./nodeAttributes";
import {
  RadialMenu,
  type RadialMenuItem,
} from "../design/primitives/RadialMenu";
import { attachCommunityLinkLayer, type CommunityLinkState } from "./communityLinkLayer";
import { latestOnly, workerAssign } from "./communityAssigner";
import { CanvasLegend, type LegendValueIcon } from "./CanvasLegend";
import { ZoomControls } from "./ZoomControls";

/** Where the canvas grid's on or off is kept, in this browser only. */
const GRID_KEY = "ospreyflow.canvas-grid";
import { PreviousPositionsOverlay, type PreviousPosition } from "./PreviousPositionsOverlay";
import { prefersReducedMotion } from "../motion/reducedMotion";
import { LargeExpansionPrompt } from "./LargeExpansionPrompt";
import { CapRefusalPrompt } from "./CapRefusalPrompt";
import { SaveViewForm } from "../views/SaveViewForm";
import { litNote, litTabName, UNDATED_NOT_INCLUDED } from "../crossfilter/lit";
import { LIT_ANSWER_LATE, readLit, selectionChangedSince } from "../crossfilter/selectLit";
import type { TimeWindow, WeekdayHourCell } from "../crossfilter/store";
import { ViewActions } from "./ViewActions";
import { BubbleOverlay, type Bubble } from "./BubbleOverlay";
import { LayoutMenu, type BubbleKey } from "./LayoutMenu";
import { CommunitiesStatus, CommunitiesToggle } from "./CommunitiesControls";
import { CommunityBoxOverlay } from "./CommunityBoxOverlay";
import { DegreeMarkOverlay } from "./DegreeMarkOverlay";
import { JudgementBadgeOverlay, type NodeBadge } from "./JudgementBadgeOverlay";
import { AlertBadgeOverlay } from "../reports/alertBadges";
import { labelIsLiteral, NODE_LABEL_SIZE } from "./nodeLabel";
import { getLabelChoices, onLabelChoicesChange } from "./labelChoices";
import { LabelsMenu } from "./LabelsMenu";
import { IconsMenu } from "./IconsMenu";
import { forgetEntityPictures, loadEntityPictures, onEntityPicturesChange } from "./entityPictures";
import { onIconChoicesChange, valueIconShownFor } from "./iconChoices";
import {
  boxAt,
  collapseView,
  communityBoxes,
  findCommunities,
  reconcileCollapsed,
  type Box,
  type CollapsedView,
  type Community,
} from "@ospreyflow/glass-shared";
import { SelectionBar, type SelectionBarProps } from "./SelectionBar";
import { AddFiles } from "../content/AddFiles";
import { linkMenuItems, linkMenuTitle } from "./linkMenu";
import { selectionMenuItems } from "./selectionActions";
import { sameAsGroup } from "./linkCollapse";
import { ReasonPrompt } from "./ReasonPrompt";
import { ClusterExplainOverlay } from "./ClusterExplainOverlay";
import { CommunityHullOverlay } from "./CommunityHullOverlay";
import { PathfinderOverlay } from "./PathfinderOverlay";
import { PathfinderErrorOverlay } from "./PathfinderErrorOverlay";
import { ActionErrorOverlay } from "./ActionErrorOverlay";

/** The graph's own extent, which a fit frames (Sigma 3's `graphExtent`, which Sigma 4's utilities no longer carry). */
function graphExtent(graph: {
  order: number;
  forEachNode(callback: (node: string, attrs: { x?: number; y?: number }) => void): void;
}): {
  x: [number, number];
  y: [number, number];
} {
  if (!graph.order) return { x: [0, 1], y: [0, 1] };
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  graph.forEachNode((_node, attrs) => {
    const x = attrs.x as number;
    const y = attrs.y as number;
    if (x < xMin) xMin = x;
    if (x > xMax) xMax = x;
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  });
  return { x: [xMin, xMax], y: [yMin, yMax] };
}

function seededScatter(nodeId: string): { x: number; y: number } {
  // A cheap, deterministic hash — the same id always lands at the same
  // point, so a reconnect/resnapshot doesn't jump every node around.
  let hash = 0;
  for (let i = 0; i < nodeId.length; i++)
    hash = (hash * 31 + nodeId.charCodeAt(i)) | 0;
  const angle = (((hash >>> 0) % 3600) / 3600) * 2 * Math.PI;
  const radius = 50 + (((hash >>> 8) >>> 0) % 400);
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

export interface GlassCanvasProps {
  graph: WorkingSetGraph;
  store: StoreApi<WorkingSetStoreState>;
  ontology: OntologyRegistry;
  edgeTypes: EdgeTypeDef[];
  /** ADR-076: the ontology's entity types, which say which properties a node of each type can be
   * labelled by. Omitted, the Labels control is not drawn. */
  entityTypes?: readonly EntityTypeDef[];
  investigationId: string;
  /** Where the Conduit is. `""` is this origin (the deployed image, nginx proxying `/v1`), never
   * "no Conduit", so it is never tested for truth: the menu's counts, links among the view and
   * adding files were all missing from the deployed Glass for that (8 October 2026). */
  apiBaseUrl: string;
  bearerToken: string;
  /** Node ids the active cross-filter excludes (`crossfilter/store.ts`) —
   * dimmed, never removed, per `spec/02_GLASS_FRONTEND.md` §2 rule 2.
   * Defaults to an empty set so this prop stays optional for any caller
   * that hasn't wired cross-filtering (e.g. an existing test harness). */
  dimmedNodeIds?: ReadonlySet<string>;
  /** Link ids the active cross-filter excludes (ADR-087): dimmed, never removed. */
  dimmedEdgeIds?: ReadonlySet<string>;
  /** ADR-139 decision 7: the case's connection-strength legend (the influencers in force, the
   * direct link types, the rarity note), drawn in the legend box. Absent: not shown. */
  strengthLegend?: StrengthLegend | null;
  onSelectionChange?: (nodeIds: string[]) => void;
  /** The selection was saved as a private view of this case (ADR-144 decision 4). Absent: this
   * canvas offers no *Save as a view*. */
  onViewSaved?: (view: CaseView) => void;
  /** ADR-098 decision 4, ADR-144 decision 4: the selection was saved as a private view so the model
   * can be asked about its Documents in it; the caller opens the questions in that view. Absent:
   * not offered. */
  onAskInView?: (view: CaseView) => void;
  /** The canvas is showing an opened view (the owner's ruling of 8 November 2026, ADR-144
   * Amendment 2): a read-only lens. Nothing here changes the case's working set: no expand, no
   * links among, no paths or messages put on, no remove, no manual same-as or split. The selection
   * can still be saved as a view and asked about. */
  lens?: boolean;
  /** ADR-115 E6: the case's latest history step and when, for the toolbar's note. */
  lastChange?: string | null;
  /** v0.6.1 glass-rows A (ADR-145 Amendment 19 decision 5): drawn in the toolbar after Layout; App hands it
   * the Match strictness control. A control here reads `CanvasToolbarCompact` for its shorter words. */
  toolbarAfterLayout?: ReactNode;
  /** v0.6.1 glass-rows C (ADR-145 Amendment 19 decision 6): drawn last in the toolbar, at its right end; App hands it
   * *Hide toolbar*. */
  toolbarEnd?: ReactNode;
  /** Hides the toolbar: `hidden`, so out of the tab order and the accessibility tree, not only out of sight. */
  toolbarHidden?: boolean;
  /** The toolbar's id, which *Hide toolbar* and *Show toolbar* name in `aria-controls`. */
  toolbarId?: string;
  /** T on the canvas (the owner's ruling of 16 November 2026): App hides or shows the toolbar. */
  onToolbarKey?: () => void;
  /** Whether the toolbar is narrow (its words short), told to App for *Show toolbar*'s words (the owner's ruling 14). */
  onToolbarCompactChange?: (compact: boolean) => void;
  /** The link now selected, or `null` when none is. Selecting a link clears the node selection,
   * and selecting a node clears the link, so the Inspector shows one thing at a time. */
  onEdgeSelect?: (edge: Edge | null) => void;
  /** The keyboard-focused node id (`spec/02_GLASS_FRONTEND.md` §6: "Tab
   * moves between nodes... arrow keys walk edges"), or `null` when
   * nothing has been keyboard-focused yet. Exposed so a caller can, e.g.,
   * highlight the focused node in a legend — and it is what
   * `keyboard/keyboard.spec.ts` observes to prove the keyboard-only
   * walkthrough actually moves focus, rather than asserting on internal
   * component state it has no other way to reach. */
  onFocusChange?: (nodeId: string | null) => void;
  /** B6 / Phase 6a Stage 4: the "View messages" radial-menu item (`Endpoint`-type nodes only,
   * `08_ACCEPTANCE_SCENARIOS.md` B6's own wording — "the shared endpoint's messages") calls this
   * with the node's own id rather than owning any Dossier state itself; `App.tsx` owns `view`,
   * the same separation `onSelectionChange` already establishes. */
  onViewMessages?: (nodeId: string) => void;
  /** An expansion the working set's cap refused (rule 2; spec/00 §4): the cap's *save_as_view*, a
   * smaller view of the case saved and opened as the lens. Its refusal offers it only when given. */
  onSaveSmallerView?: (refused: LimitExceeded, subject: string | undefined) => void;
  /** The cap's *promote_to_batch* (ADR-151, case-b's): the refused expansion run on the server.
   * Its refusal offers it only when given. */
  onRunExpansionAsBatch?: (request: { nodeId: string; edgeType: string | null; depth: number; refused: LimitExceeded }) => void;
  /** Phase 7 Stage 3: the metrics panel's own community-detection result, already grouped into
   * hull polygons by `metrics/hulls.ts`'s pure `computeCommunityHulls` — `GlassCanvas` only
   * renders them (`CommunityHullOverlay`, a camera-tracked DOM overlay, ADR-002's "one honest
   * caveat"), it does not compute them, so a
   * caller that never fetches communities pays nothing beyond the `undefined` check below. */
  communityHulls?: ReadonlyMap<string, readonly [number, number][]>;
  /** ADR-066: how many nodes are now folded into Group Nodes (the stand-ins included), so the
   * status bar can say so. Zero when nothing is folded. */
  onGroupedCountChange?: (count: number) => void;
  /** ADR-070: how many judgements rest on each node, drawn as a small count beside it. Omitted or
   * empty, nothing is drawn. */
  judgementCounts?: ReadonlyMap<string, number>;
  /** ADR-146 decision 9: a small badge on each item an open alert concerns, from the reader's own
   * queue (`reports/alertBadges.tsx`). Omitted or empty, nothing is drawn. */
  alertBadges?: ReadonlyMap<string, NodeBadge>;
  /** ADR-116: each node of a route put on the canvas from Find connections, with its degree from
   * From, drawn as a small mark beside it. Omitted or empty, nothing is drawn. */
  degreeMarks?: ReadonlyMap<string, number>;
  /** ADR-080: the link menu's *Add a note*, *Change link…* and *Show change history* select the
   * link and then ask the caller to bring that part of the Inspector forward. */
  onLinkAction?: (edge: Edge, action: "note" | "change" | "history" | "events") => void;
  /** ADR-092: the timeline's brushed window, read when *Show emails* puts a link's emails on the
   * canvas; `null` (nothing brushed) means every email on the link. */
  getEventsWindow?: () => { validFrom: string; validTo: string | null } | null;
  /** ADR-092: double-click (or Enter) on a Document opens it to read rather than expanding it;
   * expanding a Document stays in its right-click menu. */
  onOpenDocument?: (nodeId: string) => void;
  /** ADR-105 Amendment 1: the node menu's *Set picture…* selects the node and asks the caller to
   * bring the Inspector's Picture part forward — the choice itself (file, marking, legal basis)
   * stays there, never in the menu. */
  onSetPicture?: (nodeId: string) => void;
  /** `02_GLASS_FRONTEND.md` §2 rule 1: "Switching view never refetches and never loses selection."
   * The nodes selected when this canvas is drawn — what was selected in the Matrix or before the
   * Map was opened — read once, when it mounts; ids not in the view are left out. Absent, nothing
   * is selected, as before. */
  initialSelectedNodeIds?: readonly string[];
  /** The link selected when this canvas is drawn, read once, as `initialSelectedNodeIds` is. */
  initialSelectedEdgeId?: string | null;
}

/** Phase 7 Stage 3: what the metrics panel needs from outside the canvas's own event handlers —
 * "row-select-and-centre" is real application logic (a camera pan, not merely a browser default),
 * so it is proven end-to-end by `keyboard/metrics-panel.spec.ts`. */
export interface GlassCanvasHandle {
  /** Selects `nodeId` (firing `onSelectionChange`/`onFocusChange` exactly as a mouse click would)
   * and pans the camera to centre it, without changing the current zoom ratio — a no-op if
   * `nodeId` is not in `graph` (e.g. a stale metrics-panel row after a working-set change). */
  focusOnNode: (nodeId: string) => void;
  /** Phase 8 Stage 4c: the Judgements tab's own bidirectional evidence highlighting
   * (`02_GLASS_FRONTEND.md` §9.2). **A disclosed simplification against §9.2's own original text**
   * ("reusing the existing 8% channel opacity overlay convention") — that convention is a
   * per-*region* hull polygon (`communityHulls`, above) or a per-*text-span* background
   * (`dossier/HighlightedMessage.tsx`), neither of which has a per-*node* shape; building one
   * would mean a new WebGL node-program visual channel, real rendering-engine work `07_
   * BUILD_PLAN.md`'s own Stage 4c entry discloses as out of this stage's own scope. Reuses the
   * *selected* state instead (already a first-class, real multi-node state this canvas supports
   * via lasso) — every id in `nodeIds` that exists in `graph` is selected together; ids that do
   * not exist (a citation to a node not in the current working set) are silently skipped, not an
   * error, since evidence can legitimately live outside the working set the canvas currently
   * renders. No camera pan — unlike `focusOnNode`, a multi-node "fit view to selection" is its
   * own real feature this method does not attempt. */
  highlightNodes: (nodeIds: readonly string[]) => void;
  /** ADR-093: pans to `nodeId` and focuses it, leaving the selection as it is. */
  centreOn: (nodeId: string) => void;
  /** Expands `nodeId` as the selection bar's Expand does: through its own preview, counted in the
   * store before anything is drawn, and the working set's cap (rule 2). ADR-115 E4: the Inspector's
   * Expand. A node not on the canvas is ignored. */
  expandNode: (nodeId: string) => void;
  /** ADR-093: takes `nodeId` out of the selection. */
  deselect: (nodeId: string) => void;
  /** Where `nodeId` is drawn now, in pixels from the canvas's top-left corner, or `null` if it is
   * not in `graph` or nothing is mounted. Lets a browser test click on or beside a link without
   * guessing where the layout put it. */
  viewportPositionOf: (nodeId: string) => { x: number; y: number } | null;
  /** The camera's position and zoom ratio, so a browser test can assert the view did not move by
   * itself (ADR-060 Amendment 2); `null` while nothing is mounted. */
  cameraState: () => { x: number; y: number; ratio: number } | null;
  /** Sets the zoom to `ratio` at once (1 is 100%), keeping the camera's centre. */
  zoomTo: (ratio: number) => void;
  /** The name the canvas draws beside `nodeId` right now (empty when it draws none), or `null` if
   * the node is not in `graph` or nothing is mounted. Labels are painted to a canvas, so a browser
   * test cannot read them from the page; this asks the renderer what it was given. */
  labelOf: (nodeId: string) => string | null;
  /** Whether the canvas draws link `edgeId` right now — `false` when it is hidden, by itself or by
   * its type being left out from the legend (ADR-117) — or `null` if it is not in `graph` or nothing
   * is mounted. Asked of the renderer, as `labelOf` is. */
  linkDrawn: (edgeId: string) => boolean | null;
  /** Which program draws a node now: `"dot"` on a large working set zoomed out, `"full"` otherwise
   * (ADR-119); null for a node not in the view. */
  nodeDrawnAs: (nodeId: string) => "dot" | "full" | null;
  /** Each setting the canvas gives Sigma (`GLASS_SIGMA_SETTINGS`), as the live renderer holds it; `null` while nothing
   * is mounted. Sigma 4 ignores a setting given outside `options.settings` without a word (GG2a), so a browser test
   * reads them back (WS4b, draft question 5). */
  rendererSettings: () => Record<string, unknown> | null;
  /** How many times the node and link reducers have run since the renderer was made, with the view's node and link
   * counts; `null` while nothing is mounted. A browser test counts the passes a camera move costs (WS4b-speed Q2). */
  reducerCalls: () => { nodes: number; edges: number; order: number; size: number } | null;
  /** What the live renderer holds as its reducers' dependency, read from Sigma's private fields
   * (`reducerDependency.ts`); `null` while nothing is mounted. */
  reducerDependencies: () => { nodes: unknown; edges: unknown } | null;
  /** The node Sigma's picking has the pointer on (its `enterNode`, until its `leaveNode`), or `null`. */
  pointedNode: () => string | null;
  /** The radius `nodeId` is drawn at now, in screen pixels, or `null` if it is not drawn or nothing is mounted. With
   * `pointedNode`, a browser test measures the pointer on the smallest drawn node, at its edge (D286, Q3). */
  drawnRadiusOf: (nodeId: string) => number | null;
  /** Which side of `nodeId` its label is drawn on now, or `null` if it is not in `graph` or nothing is mounted. */
  labelSideOf: (nodeId: string) => "left" | "right" | null;
  /** For a browser test that measures a link alone: draws every node transparent and unlabelled (`true`), or as usual.
   * Sigma 3 drew nodes and labels on canvases of their own, which a test could hide; Sigma 4 draws them on the one
   * stage as the links (WS4b), so the canvas is asked. (Measured: `opacity: 0` left the node's picture drawn, and
   * a hidden node hides its links; so the nodes are drawn a hundredth of a pixel across.) */
  linksOnly: (on: boolean) => void;
  /** Draws `nodeId` and everything within `depth` links of it, counted first and asked about when
   * large, exactly as a double-click expansion is (ADR-070: choosing a search result draws three
   * steps out). A no-op if `nodeId` is not in the view. */
  expandFrom: (nodeId: string, depth: number) => void;
  /** ADR-128 decision 2 (B3): replaces the selection with every node `window` lights (a link with an
   * event inside it, ends included; a node a lit link touches; undated links not included), read
   * from the view this canvas holds. One undo gives the previous selection back. A window that
   * lights nothing leaves the selection as it was and says so. */
  selectLit: (window: TimeWindow, cells?: readonly WeekdayHourCell[] | null) => Promise<void>;
  /** Phase 8 Stage 4h: the chart artefact's own real capture path
   * (`02_GLASS_FRONTEND.md` §10.1/§10.3) — delegates to `captureChartImage`
   * (`export/chartExport.ts`), which renders the live Sigma instance to a PNG via
   * `@sigma/export-image`, composites the visible watermark, and embeds the mark's own fields
   * as machine-readable `tEXt` chunks. Rejects if no Sigma instance is mounted yet (the same
   * "no-op/rejects on an unready renderer" shape `focusOnNode`'s own `graph.hasNode` guard
   * already establishes, made a rejection rather than a silent no-op here because a caller
   * that requested a download needs to know it did not get one). */
  exportImage: (mark: ExportMark) => Promise<Blob>;
  /** Selects the link `edgeId` (or clears the selection with `null`) exactly as a click on it would,
   * telling `onEdgeSelect`. Used after a link is changed (ADR-080): the replacement has a new id, so
   * the Inspector is pointed at it. A no-op for an id not in the view. */
  selectLink: (edgeId: string | null) => void;
}

/** The right-click menu on a link (ADR-080). */
interface PendingLinkMenu {
  x: number;
  y: number;
  edgeId: string;
  layout: "radial" | "list";
}

interface PendingRadialMenu {
  x: number;
  y: number;
  nodeId: string;
  layout: "radial" | "list";
}

// A stable reference, not `new Set()` inline in a default parameter — the
// same reason `App.tsx`'s `EMPTY_NODE_COORDINATES` exists: a fresh Set on
// every render would change `dimmedNodeIds`' identity every time, and it
// feeds a `useEffect` dependency array below (found and fixed once this
// phase as a real infinite-render bug in `MapView`'s own `nodeCoordinates`
// prop, not a hypothetical this time either).
const EMPTY_DIMMED_SET: ReadonlySet<string> = new Set();

/** What a node's menu offers in a view (the owner's ruling of 8 November 2026, ADR-144 Amendment 2:
 * an opened view is a read-only lens). Each changes nothing in the case's working set. */
const LENS_MENU_ITEMS: ReadonlySet<string> = new Set([
  "read-full-screen",
  "view-messages",
  "expand-group",
  "save-selected-as-view",
  // The selection's actions a view's bar offers too (ADR-078 Amendment 1): none changes the case.
  "selection-ask",
  "selection-undo-lit",
  "selection-clear",
]);

/** ADR-098 Amendment 8: the menu's heading over the per-type expansions (the bar keeps *Show links*
 * for the links among the selection). */
const EXPAND_BY_LINK_TYPE = "Expand by link type";

/** The keys that open the canvas's menu on what has focus: `\` (spec 02 §6), the ContextMenu key and
 * Shift+F10, as on any desktop (ADR-078 Amendment 1). */
function opensMenu(e: { key: string; shiftKey: boolean }): boolean {
  return e.key === "\\" || e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey);
}

/** What a link's menu offers in a view: folding, notes, hiding, history and the events read, each
 * changing nothing in the case's working set. */
const LENS_LINK_MENU_ITEMS: ReadonlySet<string> = new Set([
  "link-expand",
  "link-collapse",
  "link-note",
  "link-hide",
  "link-history",
  "link-events",
]);

/** Said when something that would change the case's working set is asked for in a view. */
const LENS_NOTICE = "This is a saved view: nothing in it changes the case. Go back to the whole case to change it.";

/** The selected link: the brass the lasso already uses. */

export const GlassCanvas = forwardRef<GlassCanvasHandle, GlassCanvasProps>(
  function GlassCanvas(
    {
      graph,
      store,
      ontology,
      edgeTypes,
      entityTypes,
      investigationId,
      apiBaseUrl,
      bearerToken,
      dimmedNodeIds = EMPTY_DIMMED_SET,
      dimmedEdgeIds = EMPTY_DIMMED_SET,
      strengthLegend = null,
      onSelectionChange,
      onViewSaved,
      onAskInView,
      lens = false,
      lastChange,
      toolbarAfterLayout,
      toolbarEnd,
      toolbarHidden = false,
      toolbarId,
      onToolbarKey,
      onToolbarCompactChange,
      onEdgeSelect,
      onFocusChange,
      onViewMessages,
      onSaveSmallerView,
      onRunExpansionAsBatch,
      communityHulls,
      onGroupedCountChange,
      judgementCounts,
      alertBadges,
      degreeMarks,
      onLinkAction,
      getEventsWindow,
      onOpenDocument,
      onSetPicture,
      initialSelectedNodeIds,
      initialSelectedEdgeId,
    }: GlassCanvasProps,
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    /** Sigma's own element, which React draws nothing into. `sigma.kill()` empties its container
     * (`while (container.firstChild) container.removeChild(...)`), so it must never be the element
     * React draws the toolbar, menus and selection bar into: under StrictMode, as the App is mounted
     * (`main.tsx`), the effect's cleanup runs once on mount, emptied them out from under React, and
     * the next one React inserted among them threw `insertBefore`, throwing away the whole tree
     * (found live, 14 November 2026; `keyboard/canvas-strict-mode.spec.ts`). */
    const sigmaContainerRef = useRef<HTMLDivElement>(null);
    const modifierListenersRef = useRef<(() => void) | null>(null);
    const resizeObserverRef = useRef<ResizeObserver | null>(null);
    const dimmedEdgeIdsRef = useRef<ReadonlySet<string>>(EMPTY_DIMMED_SET);
    const sigmaRef = useRef<Sigma<
      WorkingSetNodeAttributes,
      WorkingSetEdgeAttributes
    > | null>(null);
    /** What the export draws with besides the renderer (`captureChartImage`): the reducers the renderer was made with,
     * which `@sigma/export-image` 4 does not carry over (D281, item 1). */
    const canvasDrawingRef = useRef<CanvasDrawing<WorkingSetNodeAttributes, WorkingSetEdgeAttributes> | null>(null);
    /** How many times each reducer has run since the renderer was made, for a browser test (WS4b-speed Q2). */
    const reducerCallsRef = useRef({ nodes: 0, edges: 0 });
    const [selected, setSelected] = useState<Set<string>>(
      () => new Set((initialSelectedNodeIds ?? []).filter((id) => graph.hasNode(id))),
    );
    const canvasDescriptionId = useId();
    const [zoomPercent, setZoomPercent] = useState<number | undefined>(undefined);
    const [hoverLink, setHoverLink] = useState<{ key: string; x: number; y: number } | null>(null);
    // ADR-094 step 3: the Add files dialog, for the case or for one holder.
    const [addingFiles, setAddingFiles] = useState<{ holder?: { id: string; label: string } } | null>(null);
    const [hovered, setHovered] = useState<string | null>(null);
    const [focused, setFocused] = useState<string | null>(null);
    useEffect(() => {
      onFocusChange?.(focused);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focused]);
    const [radialMenu, setRadialMenu] = useState<PendingRadialMenu | null>(
      null,
    );
    // "7 types with no links", opened in place, for the menu it was opened in: a new menu starts folded.
    const [unfoldedFor, setUnfoldedFor] = useState<PendingRadialMenu | null>(null);
    // The selection bar's *Show links* stepper, held here so the menu's *Show links* looks as far (ADR-078 Am 1).
    const [linksDegree, setLinksDegree] = useState(1);
    const emptyTypesShown = unfoldedFor !== null && unfoldedFor === radialMenu;
    // **The radial menu's real cardinality, per edge type** — `08_ACCEPTANCE_SCENARIOS.md` A1:
    // "expansion previews its cardinality before running: the analyst is never surprised by ten
    // thousand nodes". Until round 12c this was hardcoded to 0 for every entry, so the menu read
    // `ASSOCIATE_OF (0)` on a node with eight associates and `USES (0)` on one with none — the
    // same text for "nothing there" and "eight there", which is worse than showing nothing at all,
    // and it cost round 12b real time chasing an expansion that could never have worked.
    // Keyed by edge type, for the node the menu is currently open on; `null` means "not answered
    // yet", which renders as `…` rather than as a confident zero.
    // The latest `requestExpansion`, for the Sigma handlers registered once in an effect: a closure over
    // the first render's copy would expand against a stale working set.
    // Read by the Sigma reducers, which are registered once: a closure over the first render's
    // `hovered` or `edgeTypes` would never see a change.
    const hoveredRef = useRef<string | null>(null);
    const edgeTypesRef = useRef<readonly EdgeTypeDef[]>([]);
    const onOpenDocumentRef = useRef(onOpenDocument);
    onOpenDocumentRef.current = onOpenDocument;
    // ADR-092: a Document is opened to read, not expanded, when the caller can show it.
    const opensToRead = (nodeId: string): boolean =>
      onOpenDocumentRef.current !== undefined &&
      graph.hasNode(nodeId) &&
      graph.getNodeAttribute(nodeId, "data").type === "Document";
    // ADR-091: each type's display name, worked out once per type rather than once per link per
    // frame; emptied whenever the ontology's types change.
    const typeNamesRef = useRef<Map<string, string>>(new Map());
    const typeNameOf = (type: string): string => {
      let name = typeNamesRef.current.get(type);
      if (name === undefined) {
        name = linkTypeName(type, edgeTypesRef.current);
        typeNamesRef.current.set(type, name);
      }
      return name;
    };
    const settledRef = useRef<Set<string>>(new Set());
    // The layout the analyst chose (organic until they choose another). A ref as well as state:
    // the layout effect below runs from graph events and must read the current choice.
    const [layoutMode, setLayoutMode] = useState<LayoutMode>("organic");
    const layoutModeRef = useRef<LayoutMode>("organic");
    // What the Clustered bubbles layout groups by (ADR-083), the groups it drew last, and the links
    // the Force-directed tree uses: the others are drawn faint.
    const [bubbleKey, setBubbleKey] = useState<BubbleKey>("type");
    const bubbleKeyRef = useRef<BubbleKey>("type");
    const bubbleGroupsRef = useRef<{ id: string; label: string; ids: string[]; count: number }[] | null>(null);
    const treeLinksRef = useRef<Set<string> | null>(null);
    const selectedRef = useRef<Set<string>>(new Set());
    selectedRef.current = selected;
    // Moving nodes by hand (owner, 6 October 2026): what is being dragged and from where, the nodes
    // the analyst has placed (a layout for added nodes leaves them; Arrange clears them), and the
    // click that ends a drag, which must not also change the selection.
    const dragRef = useRef<{ from: { x: number; y: number }; start: Map<string, { x: number; y: number }>; moved: boolean } | null>(null);
    const pinnedRef = useRef<Set<string>>(new Set());
    const swallowClickRef = useRef(false);
    const endDragRef = useRef<() => void>(() => undefined);
    /** The nodes to move with `ids`: each one's resolution cluster too, since a cluster is drawn as
     * one place and the layout positions only its representative (found moving one member alone:
     * the next layout put it back with the rest). */
    const withClusterMates = (ids: readonly string[]): string[] => {
      const clusterOf = (id: string) => graph.getNodeAttribute(id, "data").resolution?.cluster_id ?? id;
      const clusters = new Set(ids.filter((id) => graph.hasNode(id)).map(clusterOf));
      return graph.filterNodes((id) => clusters.has(clusterOf(id)) && !isHiddenInGroup(id));
    };
    /** Pins what the layout positions for these nodes: their clusters' representatives. */
    const pinPlaced = (ids: Iterable<string>) => {
      for (const id of ids) {
        if (!graph.hasNode(id)) continue;
        pinnedRef.current.add(graph.getNodeAttribute(id, "data").resolution?.cluster_id ?? id);
      }
    };
    const arrangeNowRef = useRef<() => void>(() => undefined);
    const selectLinkRef = useRef<(edgeId: string | null) => void>(() => undefined);
    // ADR-078 Amendment 1: a menu opened on an unselected item selects it first, so it is the selection's.
    const selectForMenuRef = useRef<(nodeId: string) => void>(() => undefined);
    const requestExpansionRef = useRef<
      | ((
          nodeId: string,
          edgeType: string | null,
          x: number,
          y: number,
          depth?: number,
        ) => Promise<void>)
      | null
    >(null);
    const [previewCounts, setPreviewCounts] = useState<
      Record<string, PreviewCount | null>
    >({});
    // **Owner ruling R7 (TENTATIVE, 27 September 2026) — step one of two.** Node id -> the reason
    // it is marked for suppression. A mark suppresses nothing; it is a visible proposal, and the
    // suppression only takes effect once its evidence arrives through the Ingest Studio.
    // `02_GLASS_FRONTEND.md` §9.5.
    const [suppressionMarks, setSuppressionMarks] = useState<
      Record<string, string>
    >({});
    // v0.5.2 route row S7: the marks are read back from the case (`GET …/suppression-marks`, the nodes this reader
    // may see on the canvas) when the canvas loads and again as nodes arrive, so a reload keeps them: a marked node
    // offers *Remove suppression mark*, never the mark again over its reason. A read that fails changes nothing.
    useEffect(() => {
      if (!investigationId) return;
      let live = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const read = async () => {
        try {
          const response = await fetch(
            `${apiBaseUrl}/v1/investigations/${encodeURIComponent(investigationId)}/suppression-marks`,
            { headers: { Authorization: `Bearer ${bearerToken}` } },
          );
          if (!response.ok) return;
          const marks = (await response.json()) as { node_id: string; reason: string }[];
          if (live && Array.isArray(marks)) setSuppressionMarks(Object.fromEntries(marks.map((m) => [m.node_id, m.reason])));
        } catch {
          // Unread: the marks already known stay as they are.
        }
      };
      void read();
      const again = () => {
        clearTimeout(timer);
        timer = setTimeout(() => void read(), 250);
      };
      graph.on("nodeAdded", again);
      return () => {
        live = false;
        clearTimeout(timer);
        graph.removeListener("nodeAdded", again);
      };
    }, [apiBaseUrl, bearerToken, investigationId, graph]);
    // A link selected by click or by keyboard. A ref as well, because the Sigma edge reducer
    // reads it when drawing.
    const [selectedEdge, setSelectedEdge] = useState<string | null>(() =>
      // A link and nodes are never selected together (`selectLink` below).
      initialSelectedEdgeId &&
      graph.hasEdge(initialSelectedEdgeId) &&
      !(initialSelectedNodeIds ?? []).some((id) => graph.hasNode(id))
        ? initialSelectedEdgeId
        : null,
    );
    const selectedEdgeRef = useRef<string | null>(null);
    selectedEdgeRef.current = selectedEdge;
    // Links hidden from this view in this browser tab only (not recorded anywhere, not in History).
    const [hiddenEdges, setHiddenEdges] = useState<ReadonlySet<string>>(new Set());
    const hiddenEdgesRef = useRef<ReadonlySet<string>>(new Set());
    /** `linksOnly`: nodes drawn too small to see and unlabelled, for a browser test of a link alone (WS4b). */
    const linksOnlyRef = useRef(false);
    hiddenEdgesRef.current = hiddenEdges;
    // Link types left out of this view from the legend (ADR-117: the "links to include" a prison
    // analyst filters by), in this browser tab only, like a hidden link.
    const [hiddenLinkTypes, setHiddenLinkTypes] = useState<ReadonlySet<string>>(new Set());
    const hiddenLinkTypesRef = useRef<ReadonlySet<string>>(new Set());
    hiddenLinkTypesRef.current = hiddenLinkTypes;
    // The right-click menu on a link, and the box that asks why before a write from it (ADR-080).
    const [linkMenu, setLinkMenu] = useState<PendingLinkMenu | null>(null);
    const [reasonPrompt, setReasonPrompt] = useState<{
      x: number;
      y: number;
      title: string;
      confirmLabel: string;
      why?: string;
      run: (reason: string) => void;
    } | null>(null);
    // Nodes the analyst folded into one from a same-as link: a view only, like Communities, kept in
    // this browser tab and gone on reload. Each is a group the fold below treats like a community.
    const [manualGroups, setManualGroups] = useState<readonly Community[]>([]);
    const [clusterExplain, setClusterExplain] = useState<{
      x: number;
      y: number;
      explanation: ClusterExplanation;
    } | null>(null);
    // Phase 7 Stage 5 (the pathfinder) — `x`/`y` anchor the overlay to the radial menu's own
    // position, the same shape `clusterExplain` above already uses. `activeIndex` is which of the
    // (up to `k`) found paths is currently drawn on-path; cycling it never re-fetches.
    const [pathResult, setPathResult] = useState<{
      x: number;
      y: number;
      paths: GraphPath[];
      activeIndex: number;
    } | null>(null);
    // A failed `/v1/paths` call — distinguishable from `pathResult`'s own "No path found" (a
    // completed search, zero results) rather than folded into it, since the two are different
    // findings for the analyst (`findPaths`'s own doc comment below has the full reasoning).
    const [pathError, setPathError] = useState<{
      x: number;
      y: number;
      message: string;
    } | null>(null);
    // An expansion that would add more nodes than `EXPANSION_CONFIRM_ABOVE` (or whose size could
    // not be counted) waits here for the analyst's choice; nothing is added until they make it.
    const [pendingExpansion, setPendingExpansion] = useState<{
      nodeId: string;
      edgeType: string | null;
      x: number;
      y: number;
      wouldAdd: number | "unavailable";
      options: NarrowingOption[];
      depth: number;
    } | null>(null);
    // An expansion the working set's cap refused (rule 2): the typed `limit_exceeded` and the cap's
    // choices, never "Expand failed" alone and never a part drawn.
    const [capRefusal, setCapRefusal] = useState<{
      nodeId: string;
      edgeType: string | null;
      x: number;
      y: number;
      depth: number;
      refused: LimitExceeded;
      options: NarrowingOption[];
    } | null>(null);
    // A failed `expandNode`/`manualAssertion`/`explainCluster` call — `ActionErrorOverlay`'s own
    // doc comment has the full reasoning for why these three share one generic overlay rather than
    // `pathError`'s own distinct-outcomes shape.
    // ADR-144 decision 4: the *Save as a view* form, open over the canvas.
    const [savingView, setSavingView] = useState(false);
    // The form belongs to the selection it was opened for: when the selection changes or is cleared,
    // it closes, and does not come back by itself.
    useEffect(() => {
      setSavingView(false);
    }, [selected]);
    const [actionError, setActionError] = useState<{
      x: number;
      y: number;
      message: string;
      tone?: "error" | "notice";
    } | null>(null);
    // ADR-128 decision 2 (B3): what Select what is lit selected, the window it used, and the
    // selection it replaced. Kept so that a view saved from it is named for the window, and so that one undo
    // can give the previous selection back; both lapse the moment the selection is anything else.
    const [lit, setLit] = useState<{
      window: TimeWindow;
      nodeIds: ReadonlySet<string>;
      previous: readonly string[];
    } | null>(null);
    const selectLitRef = useRef<
      ((window: TimeWindow, cells?: readonly WeekdayHourCell[] | null) => Promise<void>) | null
    >(null);
    const litFlightRef = useRef(singleFlight());
    // Read by `refreshNodeVisualState` (called from many unrelated call sites — hover, selection,
    // dimming) without threading a new parameter through every one of them; written only by the
    // effect below, keyed on `pathResult` itself. A ref, not state, because nothing here needs a
    // re-render when it changes on its own — the effect that writes it already re-renders via
    // `pathResult`.
    const pathNodeIdsRef = useRef<Set<string>>(new Set());
    /** Whether the found path being looked at has links (each drawn by itself, zoomed out too: ADR-119). */
    const pathHasLinksRef = useRef(false);
    /** Turns Sigma's link picking on or off for the view now (`linkPicking.ts`); `true` when it changed, Sigma's own
     * setting change having redrawn. Set once the renderer exists. */
    const syncPickingRef = useRef<() => boolean>(() => false);
    const [lassoActive, setLassoActive] = useState(false);
    const lassoActiveRef = useRef(false);
    lassoActiveRef.current = lassoActive;
    const [lassoPoints, setLassoPoints] = useState<{ x: number; y: number }[]>(
      [],
    );
    const lastReproject = useStore(store, (s) => s.lastReproject);
    // Under reduced motion, where the nodes were before the last re-layout, and whether that is shown.
    const [previousPositions, setPreviousPositions] = useState<readonly PreviousPosition[] | null>(null);
    const [showPrevious, setShowPrevious] = useState(false);
    // The measurement grid (DESIGN.md §9 exception 4) can be switched off (owner, 6 October 2026);
    // the choice is this browser's, like the theme.
    // The toolbar wraps to a second row on a narrow canvas; the legend and zoom group sit below it as
    // drawn, not one row down (the owner, 14 October 2026: the legend covered its second row).
    const toolbarRef = useRef<HTMLDivElement | null>(null);
    const [toolbarHeight, setToolbarHeight] = useState<number | null>(null);
    // The owner's rulings 6 and 7 (16 November 2026): shorter words follow the toolbar's own width.
    const [toolbarCompact, setToolbarCompact] = useState(false);
    useEffect(() => onToolbarCompactChange?.(toolbarCompact), [toolbarCompact, onToolbarCompactChange]);
    // A layout effect, so the toolbar's words are chosen before the first paint: GlassCanvas is drawn afresh whenever a
    // saved view opens or closes, and a passive effect drew the whole words for a frame, wrapping a narrow toolbar
    // (the lane-reviewer's item 9).
    useLayoutEffect(() => {
      const bar = toolbarRef.current;
      if (!bar || typeof ResizeObserver !== "function") return;
      const measure = () => {
        setToolbarHeight(Math.ceil(bar.getBoundingClientRect().height) || null);
        // The toolbar spans the canvas, so its width is the canvas's, read there: a hidden toolbar measures 0 wide, and
        // shown again it would first draw the whole words, wrap, then shorten, moving the drawing area twice.
        const width = containerRef.current?.getBoundingClientRect().width ?? 0;
        if (width > 0) setToolbarCompact(isCompactToolbar(width));
      };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(bar);
      if (containerRef.current) observer.observe(containerRef.current);
      return () => observer.disconnect();
    }, []);
    const [gridOn, setGridOn] = useState<boolean>(() => {
      try {
        return localStorage.getItem(GRID_KEY) !== "off";
      } catch {
        return true;
      }
    });
    const toggleGrid = () =>
      setGridOn((on) => {
        try {
          localStorage.setItem(GRID_KEY, on ? "off" : "on");
        } catch {
          // Private window or blocked storage: the choice lasts for this page.
        }
        return !on;
      });
    // Re-render when the working set changes, so the view's node count stays current.
    const workingSetSeq = useStore(store, (s) => s.seq);
    // Counts a change of the analyst's icon choice or of a node's own picture, which decide whether a
    // value icon is drawn and so whether the legend names it.
    const [iconSeq, setIconSeq] = useState(0);
    // ADR-119: on a large working set the zoomed-out bands draw links between communities
    // (`communityLinks.ts`); every node's community comes from a Web Worker.
    const communityLinksRef = useRef<Omit<CommunityLinkState, "active">>({ assignment: null, links: [] });
    const askCommunitiesRef = useRef<ReturnType<typeof latestOnly> | null>(null);
    /** Whether the analyst has chosen a layout: until then a large case is grouped by community. */
    const layoutChosenRef = useRef(false);
    /** Whether a link is drawn by itself now, or stands in a link between communities: it is drawn
     * when the view is not one of community links, or when it is the selected link or on a found path. */
    const drawnByItself = (edgeId: string, ratio: number): boolean =>
      !drawsCommunityLinks(zoomBandForRatio(ratio), graph.size) ||
      edgeId === selectedEdgeRef.current ||
      graph.getEdgeAttribute(edgeId, "onPath") === true;
    const drawnByItselfRef = useRef(drawnByItself);
    drawnByItselfRef.current = drawnByItself;
    useEffect(() => {
      if (graph.size <= COMMUNITY_LINKS_ABOVE) {
        communityLinksRef.current = { assignment: null, links: [] };
        return;
      }
      // Asked again once the working set has stopped changing for a moment, not at every delta.
      const timer = setTimeout(() => {
        askCommunitiesRef.current ??= latestOnly(workerAssign());
        const pairs = graph.mapEdges((_edge, _attrs, source, target) => [source, target] as [string, string]);
        void askCommunitiesRef.current(graph.nodes(), pairs).then((assignment) => {
          if (!assignment) return;
          communityLinksRef.current = { assignment, links: communityLinks(assignment, pairs) };
          // ADR-119: a large case is grouped by community, so the links between communities run
          // between real groups, unless the analyst has chosen a layout of their own.
          if (!layoutChosenRef.current) {
            layoutModeRef.current = "bubbles";
            bubbleKeyRef.current = "community";
            setLayoutMode("bubbles");
            setBubbleKey("community");
            arrangeNowRef.current();
          } else if (layoutModeRef.current === "bubbles" && bubbleKeyRef.current === "community") {
            arrangeNowRef.current();
          }
          sigmaRef.current?.scheduleRender();
        });
      }, 400);
      return () => clearTimeout(timer);
      // `workingSetSeq` changes whenever nodes or links are added or removed.
    }, [workingSetSeq, graph]);

    // **Communities (ADR-066).** A way of looking at the nodes now in view: groups of closely linked
    // nodes get a box, and a group can be folded into one Group Node and opened again. Nothing here
    // is stored or sent to the server, and switching it off puts every node back as it was.
    const [communitiesOn, setCommunitiesOn] = useState(false);
    const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
    const communities = useMemo(
      () =>
        communitiesOn
          ? findCommunities(
              graph.nodes(),
              graph.edges().map((e) => [graph.source(e), graph.target(e)] as const),
            )
          : [],
      // `workingSetSeq` changes whenever nodes or links are added or removed.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [communitiesOn, graph, workingSetSeq],
    );
    // Every group that can be folded: the ones made from same-as links first (so one that overlaps a
    // community wins), then the communities.
    const allGroups = useMemo(
      () => [...manualGroups, ...communities],
      [manualGroups, communities],
    );
    const communitiesRef = useRef(allGroups);
    communitiesRef.current = allGroups;
    const collapsedRef = useRef(collapsed);
    collapsedRef.current = collapsed;
    const communitiesOnRef = useRef(false);
    communitiesOnRef.current = communitiesOn;
    // What is folded right now, worked out from where the nodes are drawn. Read by the Sigma
    // reducers, which are registered once.
    const foldedViewRef = useRef<CollapsedView | null>(null);
    const recomputeFoldRef = useRef<() => void>(() => undefined);
    const foldGroupRef = useRef<(communityId: string) => void>(() => undefined);
    const unfoldGroupRef = useRef<(communityId: string) => void>(() => undefined);
    const isHiddenInGroup = (nodeId: string): boolean =>
      foldedViewRef.current?.hidden.has(nodeId) ?? false;
    const currentBoxesRef = useRef<() => Box[]>(() => []);

    // Sigma reads every node's position from the graph on each draw and ignores a position a
    // reducer returns (checked in its source: `process` copies `x` and `y` from the graph's own
    // attributes). So a folded group is drawn at its centre by really moving its members' stored
    // positions there, and remembering where they were: `realPositionsRef` holds where each folded
    // member truly is, `drawnPositionsRef` where it was put, so a layout or a drag that writes a new
    // position afterwards is noticed (the stored position no longer matches what was put there).
    const realPositionsRef = useRef(new Map<string, { x: number; y: number }>());
    const drawnPositionsRef = useRef(new Map<string, { x: number; y: number }>());

    /** Where a node really is, whether or not its group is folded. */
    function realPositionOf(id: string): { x: number; y: number } {
      return (
        realPositionsRef.current.get(id) ?? {
          x: graph.getNodeAttribute(id, "x") ?? 0,
          y: graph.getNodeAttribute(id, "y") ?? 0,
        }
      );
    }

    /** Where the nodes of the given groups really are (their layout positions). */
    function positionsOf(groups: readonly { members: readonly string[] }[]): Map<string, { x: number; y: number }> {
      const positions = new Map<string, { x: number; y: number }>();
      for (const group of groups) {
        for (const id of group.members) {
          if (!graph.hasNode(id)) continue;
          positions.set(id, realPositionOf(id));
        }
      }
      return positions;
    }

    // The boxes to draw: one per group that is not folded, kept a fixed distance (in pixels) clear
    // of the nodes inside whatever the zoom.
    currentBoxesRef.current = (): Box[] => {
      if (!communitiesOn) return [];
      const sigma = sigmaRef.current;
      const open = communities.filter((c) => !collapsed.has(c.id));
      if (!sigma || open.length === 0) return [];
      const origin = sigma.graphToViewport({ x: 0, y: 0 });
      const unit = sigma.graphToViewport({ x: 1, y: 0 });
      const pixelsPerUnit = Math.hypot(unit.x - origin.x, unit.y - origin.y) || 1;
      return communityBoxes(open, positionsOf(open), 16 / pixelsPerUnit);
    };

    recomputeFoldRef.current = () => {
      const real = realPositionsRef.current;
      const drawn = drawnPositionsRef.current;
      const place = (id: string, at: { x: number; y: number }) => {
        if (graph.getNodeAttribute(id, "x") !== at.x || graph.getNodeAttribute(id, "y") !== at.y) {
          graph.mergeNodeAttributes(id, { x: at.x, y: at.y });
        }
      };
      // A folded member whose stored position is no longer where it was put has been moved (a layout
      // ran, or it was dragged): that is its real position now.
      for (const id of [...real.keys()]) {
        if (!graph.hasNode(id)) {
          real.delete(id);
          drawn.delete(id);
          continue;
        }
        const at = drawn.get(id);
        const x = graph.getNodeAttribute(id, "x") ?? 0;
        const y = graph.getNodeAttribute(id, "y") ?? 0;
        if (!at || at.x !== x || at.y !== y) real.set(id, { x, y });
      }
      const folded = communitiesRef.current.filter((c) => collapsedRef.current.has(c.id));
      const foldedIds = new Set(folded.flatMap((c) => c.members));
      // What is no longer folded goes back to where it really is.
      for (const [id, at] of [...real]) {
        if (foldedIds.has(id)) continue;
        place(id, at);
        real.delete(id);
        drawn.delete(id);
      }
      if (folded.length === 0) {
        foldedViewRef.current = null;
        return;
      }
      for (const id of foldedIds) {
        if (!graph.hasNode(id) || real.has(id)) continue;
        real.set(id, {
          x: graph.getNodeAttribute(id, "x") ?? 0,
          y: graph.getNodeAttribute(id, "y") ?? 0,
        });
      }
      const view = collapseView(
        communitiesRef.current,
        collapsedRef.current,
        positionsOf(folded),
        (id) => (graph.hasNode(id) ? graph.degree(id) : 0),
        (id) => (graph.hasNode(id) ? graph.getNodeAttribute(id, "data").type : ""),
      );
      foldedViewRef.current = view;
      // Every member of a folded group is drawn at its centre, so a link from outside still reaches
      // the group.
      for (const id of foldedIds) {
        if (!graph.hasNode(id)) continue;
        const centre = view.groups.get(id) ?? view.anchorOf(id);
        if (!centre) continue;
        const at = { x: centre.x, y: centre.y };
        place(id, at);
        drawn.set(id, at);
      }
    };

    const foldGroup = (communityId: string) =>
      setCollapsed((prev) => (prev.has(communityId) ? prev : new Set(prev).add(communityId)));
    const unfoldGroup = (communityId: string) =>
      setCollapsed((prev) => {
        if (!prev.has(communityId)) return prev;
        const next = new Set(prev);
        next.delete(communityId);
        return next;
      });
    foldGroupRef.current = foldGroup;
    unfoldGroupRef.current = unfoldGroup;

    // A group that no longer exists (its nodes were removed, or Communities was switched off) is
    // dropped from what is folded.
    useEffect(() => {
      setCollapsed((prev) => reconcileCollapsed(prev, allGroups));
    }, [allGroups]);

    // A group made from a same-as link goes when one of its nodes leaves the view.
    useEffect(() => {
      setManualGroups((prev) => {
        const kept = prev.filter((g) => g.members.every((id) => graph.hasNode(id)));
        return kept.length === prev.length ? prev : kept;
      });
      // `workingSetSeq` changes whenever nodes or links are added or removed.
    }, [workingSetSeq, graph]);

    // A fold made from a same-as link was made from the clusters as they stood. When the resolution
    // changes (the slider moves, or a match is confirmed or refused) those clusters are different, so
    // the fold is opened and the nodes come back; the analyst can fold again from the link. Only the
    // folds made from same-as links go: Communities are worked out afresh from the links in view.
    const seenReprojectRef = useRef(lastReproject);
    useEffect(() => {
      if (seenReprojectRef.current === lastReproject) return;
      seenReprojectRef.current = lastReproject;
      // A reader's own clusters arriving with nodes (ADR-124 Amendment 19) are not a change of the
      // resolution: what was folded stays folded.
      if (lastReproject?.reason === "resolution_on_entry") return;
      if (manualGroups.length === 0) return;
      setManualGroups([]);
      const rect = containerRef.current?.getBoundingClientRect();
      setActionError({
        x: (rect?.left ?? 0) + 40,
        y: (rect?.top ?? 0) + 40,
        message: "The resolution changed, so the nodes you collapsed are shown again.",
        tone: "notice",
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lastReproject]);

    // Whenever what is folded changes: work the view out again, tell the status bar, take nodes that
    // are no longer drawn out of the selection and the keyboard focus, and draw.
    useEffect(() => {
      recomputeFoldRef.current();
      const view = foldedViewRef.current;
      onGroupedCountChange?.(view?.groupedNodeCount ?? 0);
      if (view && view.hidden.size > 0) {
        if ([...selectedRef.current].some((id) => view.hidden.has(id))) {
          setSelected((prev) => {
            const next = new Set([...prev].filter((id) => !view.hidden.has(id)));
            onSelectionChange?.(Array.from(next));
            return next;
          });
        }
        if (focused && view.hidden.has(focused)) {
          const owner = allGroups.find((c) => c.members.includes(focused));
          const standIn = [...view.groups.entries()].find(([, g]) => g.communityId === owner?.id);
          setFocused(standIn ? standIn[0] : null);
        }
      }
      sigmaRef.current?.refresh();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [collapsed, allGroups]);

    // The types that have a node in view now, for the Labels and Icons controls.
    // ADR-097 step 2: the zoom cluster and F. Fitting frames the graph's own extent, as an arrangement
    // does, and releases nothing else.
    const fitToView = () => {
      const sigma = sigmaRef.current;
      if (!sigma || graph.order === 0) return;
      sigma.setCustomBBox(graphExtent(graph));
      sigma.refresh();
      redrawWhenCameraStops(sigma, sigma.getCamera().reset({ duration: prefersReducedMotion() ? 0 : 300 }));
    };
    const zoomBy = (direction: "in" | "out") => {
      const sigma = sigmaRef.current;
      if (!sigma) return;
      const camera = sigma.getCamera();
      redrawWhenCameraStops(
        sigma,
        direction === "in"
          ? camera.zoomIn({ duration: prefersReducedMotion() ? 0 : 200 })
          : camera.zoomOut({ duration: prefersReducedMotion() ? 0 : 200 }),
      );
    };
    // The legend's rows: each type in view and how many. Worked out again when the working set changes.
    const legendTypes = useMemo(() => {
      const counts = new Map<string, number>();
      graph.forEachNode((_id, attrs) => counts.set(attrs.data.type, (counts.get(attrs.data.type) ?? 0) + 1));
      return [...counts].map(([type, count]) => ({ type, count, visual: ontology.visualFor(type) }));
      // `workingSetSeq` changes whenever nodes or links are added or removed.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [graph, ontology, workingSetSeq]);
    // The legend's icons by value (ADR-128 Decision 4): each drawing a property's value gives a node in
    // view, what it stands for and how many nodes carry it.
    const legendValueIcons = useMemo(() => {
      const counts = new Map<string, LegendValueIcon>();
      graph.forEachNode((id, attrs) => {
        const rule = ontology.visualFor(attrs.data.type)?.iconByValue;
        // Only a value icon the renderer draws: the node's own picture and the analyst's choice
        // for the type come first (`valueIconShownFor`, shared with the Inspector).
        const given = valueIconShownFor(id, attrs.data.type, rule, attrs.data.properties);
        if (!rule || !given) return;
        const key = `${attrs.data.type}\u0000${given.value}`;
        const held = counts.get(key);
        if (held) held.count += 1;
        else counts.set(key, { type: attrs.data.type, property: rule.property, value: given.value, glyph: given.glyph, count: 1 });
      });
      return [...counts.values()];
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [graph, ontology, workingSetSeq, iconSeq]);
    // The legend's links: each link type in view, its colour and how many, and whether it is shown.
    const legendLinks = useMemo(() => {
      const counts = new Map<string, number>();
      graph.forEachEdge((_id, attrs) => counts.set(attrs.data.type, (counts.get(attrs.data.type) ?? 0) + 1));
      return [...counts].map(([type, count]) => ({
        type,
        count,
        label: linkTypeName(type, edgeTypes),
        colour: declaredFor(type, edgeTypes).colour ?? null,
        shown: !hiddenLinkTypes.has(type),
      }));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [graph, edgeTypes, workingSetSeq, hiddenLinkTypes]);
    const toggleLinkType = (type: string) =>
      setHiddenLinkTypes((prev) => {
        const next = new Set(prev);
        if (!next.delete(type)) next.add(type);
        return next;
      });
    const typesInView = (): string[] => {
      const types = new Set<string>();
      graph.forEachNode((_id, attrs) => types.add(attrs.data.type));
      return Array.from(types);
    };

    const refreshNodeVisualState = (nodeId: string) => {
      if (!graph.hasNode(nodeId)) return;
      const node = graph.getNodeAttribute(nodeId, "data");
      const visual = ontology.visualFor(node.type);
      if (!visual) return;
      const onPath = pathNodeIdsRef.current.has(nodeId);
      // `02_GLASS_FRONTEND.md` §3.1: "everything else dims to 32%" — a found path in effect adds a
      // second, independent reason a node can be dimmed, ORed with the existing cross-filter
      // dimming rather than replacing it.
      const pathActive = pathNodeIdsRef.current.size > 0;
      const attrs = computeNodeGraphAttributes(node, visual, {
        dimmed: dimmedNodeIds.has(nodeId) || (pathActive && !onPath),
        filteredOut: false,
        hovered: hovered === nodeId,
        selected: selected.has(nodeId),
        onPath,
      });
      graph.mergeNodeAttributes(nodeId, attrs);
    };

    // Re-derives which nodes/edges are "on path" whenever the found path or the analyst's choice of
    // which of the `k` results to look at changes, and refreshes every node/edge's own visual state
    // accordingly — dimming is a whole-graph property of "a path is active," not a per-node toggle,
    // so this sweeps the graph the same way `refreshClusterVisualState` does for its own trigger.
    useEffect(() => {
      const activePath = pathResult
        ? pathResult.paths[pathResult.activeIndex]
        : undefined;
      pathNodeIdsRef.current = new Set(
        activePath?.nodes.map((n) => n.id) ?? [],
      );
      const pathEdgeIds = new Set(activePath?.edges.map((e) => e.id) ?? []);
      pathHasLinksRef.current = pathEdgeIds.size > 0;
      syncPickingRef.current();
      graph.forEachNode((nodeId) => refreshNodeVisualState(nodeId));
      graph.forEachEdge((edgeId) => {
        graph.mergeEdgeAttributes(edgeId, { onPath: pathEdgeIds.has(edgeId) });
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathResult, graph]);

    // Phase 6a Stage 2 (B9): "the number and the picture have to agree" — every node sharing a
    // `resolution.cluster_id` with at least one other is co-located at the cluster's own anchor
    // (`compute_clusters`' union-find convention: the cluster id *is* one of its own member ids, the
    // numerically-smallest one) and gets the second, dedicated cluster-ring attributes. A node that
    // is no longer drawn on another's place (the slider moved to a stricter stop, or a match was
    // refused) goes back to where it was before it was joined, so an un-merge really separates the
    // nodes. The Fixture Corp walkthrough found it did not: a node that became its own cluster was
    // skipped, so it stayed stacked on the old anchor and a view at Balanced after Strict and Broad
    // showed fewer people than before. `joinedFromRef` remembers where each joined node was.
    const joinedFromRef = useRef(new Map<string, { x: number; y: number }>());
    const refreshClusterVisualState = (): number => {
      let released = 0;
      const membersByCluster = new Map<string, string[]>();
      graph.forEachNode((nodeId, attrs) => {
        const clusterId = attrs.data.resolution?.cluster_id ?? nodeId;
        const members = membersByCluster.get(clusterId);
        if (members) members.push(nodeId);
        else membersByCluster.set(clusterId, [nodeId]);
      });
      const joinedFrom = joinedFromRef.current;
      for (const [clusterId, members] of membersByCluster) {
        const clusterAttrs = computeClusterGraphAttributes(members.length);
        for (const nodeId of members) {
          graph.mergeNodeAttributes(nodeId, clusterAttrs);
          const joined = members.length > 1 && nodeId !== clusterId;
          if (!joined) {
            const before = joinedFrom.get(nodeId);
            if (before) {
              graph.mergeNodeAttributes(nodeId, { x: before.x, y: before.y });
              joinedFrom.delete(nodeId);
              released += 1;
            } else if (nodeId !== clusterId) {
              const home = seededScatter(nodeId);
              graph.mergeNodeAttributes(nodeId, { x: home.x, y: home.y });
            }
            continue;
          }
          const anchorX = graph.hasNode(clusterId) ? graph.getNodeAttribute(clusterId, "x") : undefined;
          const anchorY = graph.hasNode(clusterId) ? graph.getNodeAttribute(clusterId, "y") : undefined;
          if (anchorX !== undefined && anchorY !== undefined) {
            if (!joinedFrom.has(nodeId)) {
              joinedFrom.set(nodeId, {
                x: graph.getNodeAttribute(nodeId, "x") ?? anchorX,
                y: graph.getNodeAttribute(nodeId, "y") ?? anchorY,
              });
            }
            graph.mergeNodeAttributes(nodeId, { x: anchorX, y: anchorY });
          } else {
            const home = seededScatter(nodeId);
            graph.mergeNodeAttributes(nodeId, { x: home.x, y: home.y });
          }
        }
      }
      return released;
    };

    // The graph is painted by WebGL, which cannot read the page's CSS variables, so a change of
    // theme (ADR-070) has to be pushed into the nodes' stored colours and the canvas drawn again.
    const redrawForThemeRef = useRef<() => void>(() => undefined);
    redrawForThemeRef.current = () => {
      const palette = activePalette();
      graph.forEachNode((nodeId, attrs) => {
        refreshNodeVisualState(nodeId);
        if ((attrs.clusterBorderSize ?? 0) > 0) {
          graph.mergeNodeAttributes(nodeId, { clusterBorderColor: palette.borderSubtle });
        }
      });
      // The labels' and hover box's colours are functions of the theme in force (`glassLabelStyles`): a refresh
      // works them out again.
      sigmaRef.current?.refresh();
    };
    useEffect(() => onThemeChange(() => redrawForThemeRef.current()), []);
    // A different label chosen for a type (ADR-076): the labels are worked out in the reducer, so
    // drawing again is all it takes.
    useEffect(() => onLabelChoicesChange(() => sigmaRef.current?.refresh()), []);
    // A different icon chosen for a type (ADR-079): it is baked into each node's picture, so the
    // nodes' stored pictures are worked out again, then the canvas is drawn.
    useEffect(
      () =>
        onIconChoicesChange(() => {
          setIconSeq((n) => n + 1);
          redrawForThemeRef.current();
        }),
      [],
    );
    // An entity's own picture (ADR-105) is baked in the same way. The pictures of the nodes in view
    // are asked for whenever the view changes; only types a picture can depict are asked about, and
    // the server answers only for pictures the analyst may see.
    useEffect(
      () =>
        onEntityPicturesChange(() => {
          setIconSeq((n) => n + 1);
          redrawForThemeRef.current();
        }),
      [],
    );
    useEffect(() => forgetEntityPictures, [investigationId]);
    useEffect(() => {
      if (!bearerToken || !investigationId) return;
      const depicts = edgeTypes.find((t) => t.name === "DEPICTS");
      if (!depicts) return;
      const pictured = new Set(depicts.to);
      const ids: string[] = [];
      graph.forEachNode((id, attrs) => {
        if (pictured.has(attrs.data.type)) ids.push(id);
      });
      void loadEntityPictures({ apiBaseUrl, bearerToken, investigationId }, ids).catch(() => undefined);
      // `workingSetSeq` changes whenever nodes or links are added or removed.
    }, [workingSetSeq, graph, edgeTypes, apiBaseUrl, bearerToken, investigationId]);

    // Assign an initial position and the graph-level (rarely-changing)
    // visual attributes exactly once, when a node is added to the working
    // set — never inside the per-frame reducer.
    useEffect(() => {
      const onNodeAdded = ({ key }: { key: string }) => {
        if (graph.getNodeAttribute(key, "x") === undefined) {
          const { x, y } = seededScatter(key);
          graph.mergeNodeAttributes(key, { x, y });
        }
        refreshNodeVisualState(key);
      };
      graph.on("nodeAdded", onNodeAdded);
      // Nodes already present (e.g. the initial snapshot arrived before
      // this effect ran) still need their first pass.
      graph.forEachNode((key) => onNodeAdded({ key }));
      return () => {
        graph.removeListener("nodeAdded", onNodeAdded);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [graph]);

    // Cluster-collapse rendering: runs once every node has its initial `seededScatter` position
    // (this effect is declared, and therefore runs, after the one above), and again only when a
    // `reproject` delta actually lands — `lastReproject` is `WorkingSetStoreState`'s own narrower
    // signal for exactly that, so an unrelated `add`/`update` delta doesn't trigger a working-set-wide
    // sweep for nothing.
    useEffect(() => {
      const released = refreshClusterVisualState();
      sigmaRef.current?.scheduleRefresh();
      // Nodes that have just been separated start where they were before they were joined, which
      // can be close to one another (ids that differ in one character scatter to nearly the same
      // point), so the layout runs to give each a place of its own.
      if (released > 0) arrangeNowRef.current();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [graph, lastReproject]);

    // The force layout. Runs a moment after the last node or edge is added (an expansion adds many
    // at once), settles the working set and moves nodes to their new places over `--dur-graph`.
    // Cluster members share their anchor's position (`refreshClusterVisualState`), so only one
    // node per cluster takes part and the others follow it afterwards.
    useEffect(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      // The move under way (Sigma's `animateNodes`), its targets and how to stop it.
      let animating: Record<string, { x: number; y: number }> | null = null;
      let stopAnimating: (() => void) | null = null;
      // ADR-060 Amendment 2. "added": nodes arrived (an expansion, a search result, a stream
      // delta) — the nodes already settled stay exactly where they are and the new ones settle
      // around them, and the camera is not touched, so the view never moves under the analyst's
      // hands. "arrange": the analyst asked (the Layout menu, Arrange again) or the resolution
      // released nodes — everything is arranged afresh and the view is fitted to the result.
      // The very first fill of an empty canvas is fitted too, since there is no view to keep.
      const run = (reason: "added" | "arrange") => {
        const clusterOf = (id: string) =>
          graph.getNodeAttribute(id, "data").resolution?.cluster_id ?? id;
        const firstFill = settledRef.current.size === 0;
        const keepSettled = reason === "added" && layoutModeRef.current === "organic";
        const nodes: LayoutNode[] = [];
        graph.forEachNode((id) => {
          if (clusterOf(id) !== id) return;
          const at = realPositionOf(id);
          nodes.push({
            id,
            x: at.x,
            y: at.y,
            pinned:
              (keepSettled && settledRef.current.has(id)) ||
              (reason === "added" && pinnedRef.current.has(id)),
          });
        });
        const present = new Set(nodes.map((n) => n.id));
        const edges: [string, string][] = [];
        graph.forEachEdge((_edge, _attrs, source, target) => {
          const a = clusterOf(source);
          const b = clusterOf(target);
          if (a !== b && present.has(a) && present.has(b)) edges.push([a, b]);
        });
        // A node arriving beside an already-settled neighbour starts next to it, so an
        // expansion grows outwards from where the analyst is looking, not from a random spot.
        const positionOf = new Map(nodes.map((n) => [n.id, n]));
        const anchors = settledAnchors(
          nodes.map((n) => n.id),
          edges,
          settledRef.current,
        );
        for (const node of nodes) {
          const anchor = anchors.get(node.id);
          const at = anchor ? positionOf.get(anchor) : undefined;
          if (at) {
            const near = seededScatter(node.id);
            node.x = at.x + near.x * 0.1;
            node.y = at.y + near.y * 0.1;
          }
        }
        const mode = layoutModeRef.current;
        const arrangeInput = {
          nodes: nodes.map((node) => ({
            ...node,
            type: graph.getNodeAttribute(node.id, "data").type,
          })),
          edges,
        };
        const centre = Array.from(selectedRef.current)[0] ?? null;
        // Clustered bubbles: which bubble each node is in, by entity type or by community.
        let groupOf: ((id: string) => string) | undefined;
        let groupLabels = new Map<string, string>();
        // ADR-119: past the arrangement's size limit, communities come from the worker, and the
        // bubbles are packed without the limit (`packBubbles`); until the worker has answered, the
        // positions stay and the answer arranges them (`communityLinksRef`).
        const large = arrangeInput.nodes.length > ARRANGE_MAX_NODES;
        const workerAssignment = communityLinksRef.current.assignment;
        if (mode === "bubbles" && bubbleKeyRef.current === "community" && large) {
          if (!workerAssignment) return;
          const ofNode = communityGroupOf(workerAssignment);
          const names = new Map<string, string>();
          groupOf = (id) => {
            const key = ofNode(id);
            if (!names.has(key)) names.set(key, key === "none" ? "Not in a community" : `Community ${names.size + 1}`);
            return key;
          };
          groupLabels = names;
        } else if (mode === "bubbles") {
          if (bubbleKeyRef.current === "community") {
            const found = findCommunities(arrangeInput.nodes.map((n) => n.id), edges);
            const ofNode = new Map<string, string>();
            found.forEach((community, i) => {
              groupLabels.set(community.id, `Community ${i + 1}`);
              for (const id of community.members) ofNode.set(id, community.id);
            });
            groupLabels.set("none", "Not in a community");
            groupOf = (id) => ofNode.get(id) ?? "none";
          } else {
            groupOf = (id) => graph.getNodeAttribute(id, "data").type;
            groupLabels = new Map(arrangeInput.nodes.map((n) => [n.type, n.type]));
          }
        }
        // Arrange lays everything out afresh; a layout for added nodes leaves placed ones put.
        if (reason === "arrange") pinnedRef.current.clear();
        const laidOut =
          mode === "organic"
            ? settleLayout(nodes, edges)
            : mode === "bubbles" && large && groupOf
              ? packBubbles(arrangeInput, groupOf)
              : arrange(mode, arrangeInput, { centre, groupOf });
        const settled =
          laidOut && pinnedRef.current.size > 0
            ? keepPinned(laidOut, pinnedRef.current, realPositionOf)
            : laidOut;
        treeLinksRef.current = mode === "tree" && settled ? treeLinkKeys(arrangeInput, centre) : null;
        if (mode === "bubbles" && settled && groupOf) {
          const byGroup = new Map<string, string[]>();
          for (const n of arrangeInput.nodes) {
            const key = groupOf(n.id);
            byGroup.set(key, [...(byGroup.get(key) ?? []), n.id]);
          }
          // Nodes the engine has matched as one are drawn as one place, but each is a node: the
          // size shown beside a bubble counts them all.
          const sharing = new Map<string, number>();
          graph.forEachNode((id) => sharing.set(clusterOf(id), (sharing.get(clusterOf(id)) ?? 0) + 1));
          bubbleGroupsRef.current = [...byGroup].map(([id, ids]) => ({
            id,
            label: groupLabels.get(id) ?? id,
            ids,
            count: ids.reduce((sum, member) => sum + (sharing.get(member) ?? 1), 0),
          }));
        } else {
          bubbleGroupsRef.current = null;
        }
        if (!settled) return; // too large to arrange quickly: the positions stay
        // Only the nodes that are going somewhere else are animated; a node that stays put is not
        // handed to the animation at all, so nothing nudges it.
        const targets: Record<string, { x: number; y: number }> = {};
        for (const [id, at] of settled) {
          const now = realPositionOf(id);
          if (Math.abs(now.x - at.x) > 0.5 || Math.abs(now.y - at.y) > 0.5) targets[id] = at;
          settledRef.current.add(id);
        }
        const fitView = reason === "arrange" || firstFill;
        // The renderer scales the graph's bounding box to the container, so a node arriving at
        // the edge would shift every other node on screen although none of them moved. The box
        // is frozen after each arrangement and released only when the view is fitted afresh.
        if (fitView) sigmaRef.current?.setCustomBBox(null);
        const finish = () => {
          refreshClusterVisualState();
          sigmaRef.current?.scheduleRefresh();
          const sigma = sigmaRef.current;
          if (!sigma) return;
          // The box is the graph's own extent, read from the graph: the renderer's `getBBox()` answers
          // in its normalised unit square before its next pass, which froze everything into one point.
          if (fitView) {
            sigma.setCustomBBox(graphExtent(graph));
            sigma.refresh();
            redrawWhenCameraStops(sigma, sigma.getCamera().reset({ duration: prefersReducedMotion() ? 0 : 420 }));
          } else if (sigma.getCustomBBox() === null) {
            sigma.setCustomBBox(graphExtent(graph));
            sigma.refresh();
          }
        };
        if (Object.keys(targets).length === 0) finish();
        else if (Object.keys(targets).length > ARRANGE_MAX_NODES) {
          // Tens of thousands of nodes are moved in one step, not animated: an animation of them
          // redraws the whole graph every frame for nothing anyone can follow (ADR-119).
          graph.updateEachNodeAttributes((id, attributes) => {
            const at = targets[id];
            return at ? { ...attributes, x: at.x, y: at.y } : attributes;
          });
          finish();
        } else if (prefersReducedMotion()) {
          // `02_GLASS_FRONTEND.md` §3.4: an instant move, and where each node was is kept so the
          // toolbar's Show previous positions can mark it (the animation was the only cue).
          const was: PreviousPosition[] = [];
          for (const [id, at] of Object.entries(targets)) {
            const from = realPositionOf(id);
            if (!firstFill) {
              const data = graph.getNodeAttribute(id, "data");
              was.push({ id, label: data ? nodeLabel(data) : id, from });
            }
            graph.mergeNodeAttributes(id, { x: at.x, y: at.y });
          }
          if (was.length > 0) setPreviousPositions(was);
          finish();
        } else {
          // Sigma's animation reads `targets` afresh each frame: a node dropped while it runs is
          // taken out of them (`onDropped` below), so no frame writes to a node no longer here.
          animating = targets;
          stopAnimating = animateNodes(graph, targets, { duration: 420 }, () => {
            animating = null;
            stopAnimating = null;
            finish();
          });
        }
      };
      const schedule = () => {
        clearTimeout(timer);
        timer = setTimeout(() => run("added"), 150);
      };
      arrangeNowRef.current = () => {
        clearTimeout(timer);
        run("arrange");
      };
      // A remove delta (another reader's change, a withdrawal, a revert) can drop a node, or a
      // snapshot clear them all, mid-animation: Sigma's next frame then wrote to a node no longer in
      // the graph and threw, uncaught (`keyboard/canvas-remove-while-arranging.spec.ts`).
      const onDropped = ({ key }: { key: string }) => {
        if (animating) delete animating[key];
      };
      const onCleared = () => {
        if (animating) for (const id of Object.keys(animating)) delete animating[id];
      };
      graph.on("nodeAdded", schedule);
      graph.on("edgeAdded", schedule);
      graph.on("nodeDropped", onDropped);
      graph.on("cleared", onCleared);
      schedule();
      return () => {
        clearTimeout(timer);
        stopAnimating?.();
        graph.removeListener("nodeAdded", schedule);
        graph.removeListener("edgeAdded", schedule);
        graph.removeListener("nodeDropped", onDropped);
        graph.removeListener("cleared", onCleared);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [graph]);

    // Choosing a node ends the link selection, so the Inspector shows one thing at a time.
    useEffect(() => {
      if (selected.size > 0 && selectedEdge !== null) selectLinkRef.current(null);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selected]);

    // The link drawn highlighted, the links hidden and the links dimmed are read by the edge reducer.
    dimmedEdgeIdsRef.current = dimmedEdgeIds;
    useEffect(() => {
      // A chosen link is drawn by itself, and picked, zoomed out too (`linkPicking.ts`); Sigma's setting change redraws.
      if (!syncPickingRef.current()) sigmaRef.current?.scheduleRefresh();
    }, [selectedEdge, hiddenEdges, hiddenLinkTypes, dimmedEdgeIds]);

    // Re-derive graph-level visual attributes only for the node(s) whose
    // hover/selection actually changed — not the whole working set.
    useEffect(() => {
      graph.forEachNode((key) => {
        const wasSelected = selected.has(key);
        const isHovered = hovered === key;
        // A node drawn as selected or ringed a moment ago is refreshed too, or it keeps its rings
        // after leaving the selection (the selection's rings are their own attributes, not
        // `borderSize`, since the owner could not see the old 2-pixel ring).
        if (
          wasSelected ||
          isHovered ||
          graph.getNodeAttribute(key, "borderSize") ||
          graph.getNodeAttribute(key, "selected")
        ) {
          refreshNodeVisualState(key);
        }
      });
      sigmaRef.current?.scheduleRefresh();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selected, hovered]);

    // A cross-filter update can dim or un-dim *any* node in the working set,
    // not just ones already selected/hovered/bordered — unlike the effect
    // above, this one has to sweep every node rather than skip most of them.
    useEffect(() => {
      graph.forEachNode((key) => refreshNodeVisualState(key));
      sigmaRef.current?.scheduleRefresh();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dimmedNodeIds]);

    useEffect(() => {
      if (!containerRef.current || !sigmaContainerRef.current) return;
      // `Sigma`'s own constructor calls `refresh()` synchronously — which,
      // for a graph that already has nodes at mount time (a history
      // restore, an opened view, or this checkpoint's own perf-fixture harness —
      // not the ordinary empty-investigation-then-stream-fills-it path this
      // bug's absence from earlier manual testing traces to), invokes
      // `nodeReducer` *during construction*, before `const sigma = new
      // Sigma(...)` has finished assigning. Referencing `sigma` directly
      // inside the reducer is therefore a real TDZ crash, not a hypothetical
      // one: `let currentSigma`, assigned right after construction, gives
      // the reducer a binding that exists (as `undefined`) through that
      // first synchronous pass instead.
      // eslint-disable-next-line prefer-const -- must exist (as `undefined`) before `new Sigma(...)` runs; a `const` at the single later assignment would reintroduce the TDZ bug above.
      let currentSigma:
        Sigma<WorkingSetNodeAttributes, WorkingSetEdgeAttributes> | undefined;
      // Which side of its node a label goes (`labelPlacement`): measured in the label's own face at its size, against
      // the canvas's width, where the node is drawn now. Sigma 3 decided it in its label-drawing function each frame;
      // Sigma 4 draws labels itself, so it is decided here, each time the reducers run.
      const measure = document.createElement("canvas").getContext("2d");
      const sides = labelSides((text, font) => {
        measure!.font = font;
        return measure!.measureText(text).width;
      }, document.fonts);
      // A label's text is measured once in its face, not at every refresh (`labelSides`; WS4b-perf).
      const labelFaces = {
        plain: `normal ${NODE_LABEL_SIZE}px ${labelFontFor(false)}`,
        literal: `normal ${NODE_LABEL_SIZE}px ${labelFontFor(true)}`,
      };
      const labelSideOf = (nodeId: string, size: number, text: string, literal: boolean): "right" | "left" => {
        if (!currentSigma || !measure || text === "") return "right";
        const at = currentSigma.graphToViewport({
          x: graph.getNodeAttribute(nodeId, "x") ?? 0,
          y: graph.getNodeAttribute(nodeId, "y") ?? 0,
        });
        return sides.sideOf({
          x: at.x,
          size,
          text,
          font: literal ? labelFaces.literal : labelFaces.plain,
          canvasWidth: currentSigma.getDimensions().width,
        });
      };
      // The reducers are kept as they are given (each assignment below), so the export draws with them too.
      const drawing: Partial<CanvasDrawing<WorkingSetNodeAttributes, WorkingSetEdgeAttributes>> = {};
      const sigma = new Sigma<
        WorkingSetNodeAttributes,
        WorkingSetEdgeAttributes
      >(graph, sigmaContainerRef.current, {
        // Sigma 4 (slice WS4b) draws with one node program and one link program, composed of the shapes, layers and
        // patterns `sigmaPrimitives.ts` declares; each node and link picks among them by what the reducers return.
        primitives: glassPrimitivesFor(() => currentSigma),
        // Sigma's own styles (positions, hover, hiding) first, then the theme's labels and hover box (ADR-070), which
        // are functions of the theme in force: a change of theme is a refresh.
        styles: {
          nodes: [DEFAULT_STYLES.nodes, glassLabelStyles(activePalette).nodes],
          edges: [DEFAULT_STYLES.edges, glassLabelStyles(activePalette).edges],
        },
        nodeReducer: (drawing.nodeReducer = (nodeId, data, attrs) => {
          reducerCallsRef.current.nodes += 1;
          if (linksOnlyRef.current) {
            return { ...data, size: 0.01, labelVisibility: "hidden" as const, backdropVisibility: "hidden" as const };
          }
          const ratio = currentSigma?.getCamera().ratio ?? 1;
          const frame = computeNodeFrameAttributes(attrs.data, {
            cameraRatio: ratio,
            degree: graph.degree(nodeId),
            viewNodeCount: graph.order,
            emphasised: attrs.emphasised === true,
          });
          const literal =
            frame.label !== "" &&
            labelIsLiteral(attrs.data, (type) => ontology.identifiersFor(type), getLabelChoices());
          const size = attrs.selected === true ? frame.size * SELECTED_SCALE : frame.size;
          const program: NodeProgramName =
            drawsNodeDots(zoomBandForRatio(ratio), graph.order) &&
            attrs.emphasised !== true &&
            !((attrs.clusterBorderSize ?? 0) > 0)
              ? "glass-dot"
              : "glass-node";
          const drawn = {
            // Sigma 4's display data (styles, then each program variable read from the attributes) first, then the
            // frame's own: Sigma 4 hands the reducer its display data and the raw attributes apart (Sigma 3 handed one
            // copy of the attributes, which the reducer had to spread through: see the history of this comment).
            ...data,
            size,
            label: drawnText(frame.label),
            // ADR-115 Amendment 1: no icon or picture until the node is drawn large enough to read it.
            ...(frame.iconsShown ? {} : { image: attrs.imagePlain }),
            // ADR-097 step 2: `--fs-11`, mono for a literal value, cut in the middle, kept on the canvas.
            labelFont: labelFontFor(literal),
            labelPosition: labelSideOf(nodeId, size, drawnText(frame.label), literal),
            ...(attrs.emphasised === true ? { labelVisibility: "visible" as const } : {}),
            // ADR-119: a dot, unless the node is selected, under the pointer or on a found path
            // (`emphasised`), or carries a resolution-cluster ring — the rings are the picture
            // program's, and those are the nodes an analyst is looking at.
            ...displayForNodeProgram(program),
          };
          const folded = foldedViewRef.current;
          if (!folded) return drawn;
          // A folded group is drawn as one larger, ringed node labelled with what it holds; the ring
          // is neutral, since brass is the selection's (ADR-097).
          const group = folded.groups.get(nodeId);
          if (group) {
            return {
              ...drawn,
              size: Math.min(40, (frame.size || 6) * (1 + Math.log2(group.count) / 1.5)),
              label: drawnText(group.label),
              labelVisibility: "visible" as const,
              borderColor: activePalette().borderStrong,
              borderSize: 0.3,
              // Over its other members, which are at this point: every node reaches past its edge in the picking buffer
              // (`nodePickingPadding`), so drawn above it they would take the pointer from it.
              zIndex: 1,
              ...displayForNodeProgram("glass-node"),
            };
          }
          // The other members sit at the group's centre (their stored position was moved there), too
          // small to see, so a link from outside still reaches the group.
          if (folded.hidden.has(nodeId)) return { ...drawn, size: 0.1, label: "" };
          return drawn;
        }),
        edgeReducer: (drawing.edgeReducer = (edgeId, data, raw) => {
          reducerCallsRef.current.edges += 1;
          const ratio = currentSigma?.getCamera().ratio ?? 1;
          // ADR-119: a link standing in a link between communities is not drawn, and nothing else
          // about how it looks is worked out (a large working set has a quarter of a million).
          if (!drawnByItselfRef.current(edgeId, ratio)) return { ...data, visibility: "hidden" as const };
          const hoveredNode = hoveredRef.current;
          const caption = () => {
            const source = graph.source(edgeId);
            return linkCaption(
              typeNameOf(raw.data.type),
              raw.data.occurrences ?? 1,
              eventsNoun(
                raw.data.type,
                graph.hasNode(source) ? graph.getNodeAttribute(source, "data") : undefined,
              ),
            );
          };
          const attrs = computeEdgeAttributes(raw.data, {
            caption,
            cameraRatio: ratio,
            strengthFilterFloor: 0,
            onPath: raw.onPath ?? false,
            viewEdgeCount: graph.size,
            declared: declaredFor(raw.data.type, edgeTypesRef.current),
            dimmed: dimmedEdgeIdsRef.current.has(edgeId),
            touchesHoveredNode:
              hoveredNode !== null &&
              (graph.source(edgeId) === hoveredNode ||
                graph.target(edgeId) === hoveredNode),
          });
          const isSelected = edgeId === selectedEdgeRef.current;
          // In the Force-directed tree a link that is not part of the tree stays, drawn faint.
          const treeLinks = treeLinksRef.current;
          let faint = false;
          if (treeLinks) {
            const anchor = (id: string) => graph.getNodeAttribute(id, "data").resolution?.cluster_id ?? id;
            const a = anchor(graph.source(edgeId));
            const b = anchor(graph.target(edgeId));
            faint = a !== b && !treeLinks.has(linkKey(a, b));
          }
          return {
            ...data,
            ...attrs,
            ...(faint && !isSelected
              ? { color: activePalette().borderSubtle, size: Math.min(attrs.size, 0.5) }
              : {}),
            // A hidden link is not drawn; the selected one is thicker, brass, and always labelled.
            visibility:
              (attrs.hidden ||
              hiddenEdgesRef.current.has(edgeId) ||
              hiddenLinkTypesRef.current.has(raw.data.type) ||
              (foldedViewRef.current?.hidesLink(graph.source(edgeId), graph.target(edgeId)) ??
                false))
                ? ("hidden" as const)
                : ("visible" as const),
            ...(isSelected
              ? {
                  size: Math.max(attrs.size * 2, 4),
                  color: activePalette().brass,
                  label: caption(),
                }
              : {}),
            // The size the canvas gives the link, as Sigma 3 was given it (the programs below are given twice it): its
            // label is written beside the line by half of it (`linkLabelLayer.ts`, D281 item 2).
            lineSize: isSelected ? Math.max(attrs.size * 2, 4) : faint ? Math.min(attrs.size, 0.5) : attrs.size,
            ...displayForEdgeProgram(
              edgeProgramFor(
                raw.data.type,
                edgeTypesRef.current,
                raw.data.basis,
                raw.data.provenance?.state,
                isSelected ? Math.max(attrs.size * 2, 4) : attrs.size,
                Boolean(raw.data.provenance?.drawn),
              ),
              // The colour drawn, as above: brass if selected, faint off the tree, its own otherwise.
              isSelected ? activePalette().brass : faint ? activePalette().borderSubtle : attrs.color,
              // The size drawn, as above.
              isSelected ? Math.max(attrs.size * 2, 4) : faint ? Math.min(attrs.size, 0.5) : attrs.size,
            ),
          };
        }),
        // Sigma 4 reads its settings here and ignores them at the top level of the options without a word (GG2a's
        // finding): `keyboard/sigma-settings.spec.ts` reads each one back from the live renderer (WS4b, draft question 5).
        // Link picking only where links are drawn one by one (WS4b-speed Q4; `linkPicking.ts`): from the first frame, so
        // a large working set opening zoomed out draws its links into no picking buffer. The camera starts at 1.
        settings: {
          ...GLASS_SIGMA_SETTINGS,
          enableEdgeEvents: picksLinks(zoomBandForRatio(1), graph.size, selectedEdgeRef.current !== null || pathHasLinksRef.current),
        },
      });
      currentSigma = sigma;
      sigmaRef.current = sigma;
      // The reducers read item state, the canvas's own refs and the camera, never Sigma's graph-level state: declared, so
      // a graph-state change (a zoom or pan starting or ending) no longer re-runs them over every node and link at its
      // start and at its end; every node and link is refreshed once the camera stops instead (one pass, where Sigma ran
      // two per move) (WS4b-speed Q2; `reducerDependency.ts`).
      // (Hover's own refresh is the canvas's, below, and unchanged: a full one.)
      declareReducersItemState(sigma);
      const detachStopRefresh = refreshNodesWhenCameraStops(sigma);
      // A view growing past ADR-119's size, or shrinking under it, changes where links are picked without a band change.
      syncPickingRef.current = () =>
        syncLinkPicking(sigma, graph.size, selectedEdgeRef.current !== null || pathHasLinksRef.current);
      const onLinkCount = () => syncPickingRef.current();
      graph.on("edgeAdded", onLinkCount);
      graph.on("edgeDropped", onLinkCount);
      graph.on("cleared", onLinkCount);
      // A link's label, written beside its line as Sigma 3 wrote it (D281 item 2): Sigma 4's own are off.
      const linkLabels = attachLinkLabelLayer(sigma, () => activePalette().textPrimary);
      canvasDrawingRef.current = {
        nodeReducer: drawing.nodeReducer!,
        edgeReducer: drawing.edgeReducer!,
        // The canvas's own layers over the stage, in the order the page stacks them: each `createCanvas` "after the
        // stage" goes straight after it, so the links between communities (made below, after the link labels) sit
        // under the link labels, and are drawn first.
        drawOver: (context, renderer) => {
          communityLinkLayer.drawFor(context, renderer as never);
          linkLabels.drawFor(context, renderer);
        },
      };
      const communityLinkLayer = attachCommunityLinkLayer(sigma as never, () => ({
        active: drawsCommunityLinks(zoomBandForRatio(sigma.getCamera().ratio), graph.size),
        ...communityLinksRef.current,
      }));
      // The canvas's own marks (`canvasMarks.ts`, WS4a): its state on the application element and a name on
      // each layer, the community links' included, so no test finds the canvas by the renderer's class names.
      const unmarkRenderer = markRenderer(containerRef.current, sigma);
      // ADR-115 E4: the zoom group's readout follows the camera (100% at its starting scale).
      const camera = sigma.getCamera();
      setZoomPercent(Math.round(100 / camera.getState().ratio));
      camera.on("updated", (state) => setZoomPercent(Math.round(100 / state.ratio)));
      // At a band change the canvas redraws; when link picking changes with it, Sigma's own setting change has redrawn.
      camera.on(
        "updated",
        redrawOnBandChange(
          { refresh: () => syncPickingRef.current() || sigma.refresh() },
          camera.getState().ratio,
        ),
      );

      // The link under a point, within a few pixels of its line: a link that is not drawn (hidden by
      // the analyst, inside a folded group, or standing in a link between communities) is not under it.
      const edgeAtViewport = (px: number, py: number): string | null => {
        const segments: ScreenSegment[] = [];
        const ratio = sigma.getCamera().ratio;
        graph.forEachEdge((edgeId, _attrs, source, target) => {
          if (hiddenEdgesRef.current.has(edgeId)) return;
          if (foldedViewRef.current?.hidesLink(source, target)) return;
          if (!drawnByItselfRef.current(edgeId, ratio)) return;
          const a = sigma.graphToViewport({
            x: graph.getNodeAttribute(source, "x") ?? 0,
            y: graph.getNodeAttribute(source, "y") ?? 0,
          });
          const b = sigma.graphToViewport({
            x: graph.getNodeAttribute(target, "x") ?? 0,
            y: graph.getNodeAttribute(target, "y") ?? 0,
          });
          segments.push({ id: edgeId, ax: a.x, ay: a.y, bx: b.x, by: b.y });
        });
        return nearestEdge(px, py, segments);
      };
      // A right-click on a link opens its menu in the list layout, as a right-click on a node does.
      const openLinkMenuFor = (edgeId: string, original: MouseEvent) => {
        original.preventDefault();
        selectLinkRef.current(edgeId);
        setRadialMenu(null);
        setLinkMenu({ x: original.clientX, y: original.clientY, edgeId, layout: "list" });
      };

      // Which modifier keys are held, kept from the keyboard itself (ADR-084 Amendment 1). The
      // click Sigma hands on does not always carry them: measured in Chromium, a Shift+click
      // arrived with `shiftKey` false although the page's own listener saw it true, so a click
      // judged by its own flags alone replaced the selection when it should have added to it.
      const held = { shift: false, ctrl: false, meta: false };
      const onModifier = (e: KeyboardEvent) => {
        held.shift = e.shiftKey;
        held.ctrl = e.ctrlKey;
        held.meta = e.metaKey;
      };
      const onBlur = () => {
        held.shift = held.ctrl = held.meta = false;
      };
      window.addEventListener("keydown", onModifier, true);
      window.addEventListener("keyup", onModifier, true);
      window.addEventListener("blur", onBlur);
      modifierListenersRef.current = () => {
        window.removeEventListener("keydown", onModifier, true);
        window.removeEventListener("keyup", onModifier, true);
        window.removeEventListener("blur", onBlur);
      };
      // ADR-086: the canvas's container changes size when a sash is dragged, not only when the
      // window does, and the renderer resizes itself only on the window's event.
      if (typeof ResizeObserver === "function" && containerRef.current) {
        const observer = new ResizeObserver(() => {
          sigma.resize();
          sigma.refresh();
        });
        observer.observe(containerRef.current);
        resizeObserverRef.current = observer;
      }
      // Dragging a node moves it, or the whole selection when it is in it (owner, 6 October 2026).
      // The camera does not pan while a node is held; a folded group's node and the lasso do not drag.
      sigma.on("downNode", ({ node, event }) => {
        swallowClickRef.current = false;
        // Only the main button drags. A right-click opens the node's menu; it used to start a drag
        // too, so the selection followed the pointer to the menu and nothing in it could be chosen
        // (owner, 6 October 2026).
        const press = event.original as MouseEvent;
        if (typeof press.button === "number" && press.button !== 0) return;
        if (lassoActiveRef.current || foldedViewRef.current?.groups.has(node)) return;
        const ids = withClusterMates(selectedRef.current.has(node) ? Array.from(selectedRef.current) : [node]);
        dragRef.current = {
          from: sigma.viewportToGraph({ x: event.x, y: event.y }),
          start: new Map(ids.map((id) => [id, realPositionOf(id)])),
          moved: false,
        };
      });
      const captor = sigma.getMouseCaptor();
      captor.on("mousemovebody", (event) => {
        const drag = dragRef.current;
        if (!drag) return;
        // No button held any more (released over a menu or outside the page): the drag is over.
        const move = event.original as MouseEvent;
        if (typeof move.buttons === "number" && move.buttons === 0) {
          endDragRef.current();
          return;
        }
        const now = sigma.viewportToGraph({ x: event.x, y: event.y });
        for (const [id, at] of dragTargets(drag.start, drag.from, now)) {
          graph.mergeNodeAttributes(id, { x: at.x, y: at.y });
        }
        drag.moved = true;
        event.preventSigmaDefault();
        event.original.preventDefault();
        event.original.stopPropagation();
      });
      const endDrag = () => {
        const drag = dragRef.current;
        dragRef.current = null;
        if (!drag?.moved) return;
        pinPlaced(drag.start.keys());
        swallowClickRef.current = true;
      };
      // Released anywhere, even past the canvas's edge: the renderer follows a held mouse across
      // the window, so ending the drag when the pointer left the canvas turned the rest of it
      // into a pan (found by `node-drag.spec.ts`'s drag to the canvas's bottom edge).
      endDragRef.current = endDrag;
      captor.on("mouseup", endDrag);
      const clickOnNode = (node: string, event: { original: Event }) => {
        // Shift, Ctrl or Cmd with the click adds the node to the selection, or takes it out again
        // (ADR-084 Amendment 1: Shift is the key most people reach for; the other two stay).
        const flags = event.original instanceof MouseEvent ? event.original : null;
        const multi =
          held.shift ||
          held.ctrl ||
          held.meta ||
          (flags !== null && (flags.metaKey || flags.ctrlKey || flags.shiftKey));
        setSelected((prev) => {
          const next = multi ? new Set(prev) : new Set<string>();
          if (next.has(node) && multi) next.delete(node);
          else next.add(node);
          onSelectionChange?.(Array.from(next));
          return next;
        });
        setFocused(node);
      };
      sigma.on("clickNode", ({ node, event }) => {
        // The click that ends a drag is the drag, not a click: the selection stays as it was.
        if (swallowClickRef.current) {
          swallowClickRef.current = false;
          return;
        }
        clickOnNode(node, event);
      });
      sigma.on("clickStage", ({ event }) => {
        // A drag that ended off its node is not a click on empty space.
        if (swallowClickRef.current) {
          swallowClickRef.current = false;
          return;
        }
        // DESIGN.md v0.3 §5a: a node's hit area is 24×24 though it is drawn 14px across; a click
        // near a node is a click on it, before a link or empty space is considered.
        // Positions from the graph itself, as `viewportPositionOf` reads them: the renderer's display
        // cache still held unframed positions at the first click after loading, so a near miss then
        // reached nothing (found by the hit-area walkthrough, 13 October 2026).
        const near = nodeWithinReach(
          graph.reduceNodes<{ id: string; x: number; y: number; size: number }[]>((reach, id, attrs) => {
            const shown = sigma.getNodeDisplayData(id);
            if (shown?.visibility === "hidden") return reach;
            const at = sigma.graphToViewport({ x: attrs.x ?? 0, y: attrs.y ?? 0 });
            reach.push({ id, x: at.x, y: at.y, size: sigma.scaleSize(shown?.size ?? 0) });
            return reach;
          }, []),
          event.x,
          event.y,
        );
        if (near !== null) {
          clickOnNode(near, event);
          return;
        }
        // The renderer picks a link only where its thin line is drawn, which is hard to hit. A
        // click that found neither node nor link is checked against every visible link with a
        // wider reach before it counts as a click on empty space.
        const hit = edgeAtViewport(event.x, event.y);
        if (hit !== null) {
          selectLinkRef.current(hit);
          return;
        }
        setSelected(new Set());
        onSelectionChange?.([]);
        selectLinkRef.current(null);
      });
      sigma.on("enterNode", ({ node }) => setHovered(node));
      sigma.on("leaveNode", () => setHovered(null));
      sigma.on("rightClickNode", ({ node, event }) => {
        event.preventSigmaDefault();
        dragRef.current = null; // a menu is opening: nothing is being dragged
        setLinkMenu(null);
        setFocused(node);
        selectForMenuRef.current(node);
        setRadialMenu(
          menuRequestForRightClick(event.original as MouseEvent, node),
        );
      });
      // The fold is re-worked from where the nodes are just before each draw, so a folded group
      // stays at the centre of its members while the layout moves them.
      sigma.on("beforeProcess", () => recomputeFoldRef.current());
      sigma.on("doubleClickStage", ({ event }) => {
        if (!communitiesOnRef.current) return;
        const at = sigma.viewportToGraph({ x: event.x, y: event.y });
        const box = boxAt(currentBoxesRef.current(), at.x, at.y);
        if (!box) return;
        event.preventSigmaDefault();
        foldGroupRef.current(box.id);
      });
      sigma.on("doubleClickNode", ({ node, event }) => {
        const group = foldedViewRef.current?.groups.get(node);
        if (group) {
          // A Group Node opens; it does not ask the server to expand anything.
          event.preventSigmaDefault();
          unfoldGroupRef.current(group.communityId);
          return;
        }
        if (opensToRead(node)) {
          event.preventSigmaDefault();
          onOpenDocumentRef.current?.(node);
          return;
        }
        expandOnDoubleClick(event, node, (id, x, y) => {
          void requestExpansionRef.current?.(id, null, x, y);
        });
      });
      sigma.on("clickEdge", ({ edge }) => selectLinkRef.current(edge));
      // ADR-115 E5 (review item 11): hovering a link says its type and count, in a tooltip by the
      // pointer; it goes when the pointer leaves the link.
      // Sigma's own edge events do not fire for these programs, so the pointer is tested with the
      // canvas's own `edgeAtViewport`; state changes only when the link under it changes.
      sigma.on("moveBody", ({ event }) => {
        const id = edgeAtViewport(event.x, event.y);
        setHoverLink((shown) => (id === null ? null : shown?.key === id ? shown : { key: id, x: event.x, y: event.y }));
      });
      sigma.on("enterNode", () => setHoverLink(null));
      sigma.on("leaveStage", () => setHoverLink(null));
      sigma.on("rightClickEdge", ({ edge, event }) => {
        event.preventSigmaDefault();
        openLinkMenuFor(edge, event.original as MouseEvent);
      });
      sigma.on("rightClickStage", ({ event }) => {
        // The renderer picks a link only where its thin line is drawn; a right-click that found
        // neither a node nor a link is checked against every drawn link with the wider reach a
        // click has. Anywhere else the browser's own menu is left alone.
        const hit = edgeAtViewport(event.x, event.y);
        if (hit === null) return;
        event.preventSigmaDefault();
        openLinkMenuFor(hit, event.original as MouseEvent);
      });

      return () => {
        modifierListenersRef.current?.();
        modifierListenersRef.current = null;
        resizeObserverRef.current?.disconnect();
        resizeObserverRef.current = null;
        communityLinkLayer.detach();
        linkLabels.detach();
        unmarkRenderer();
        sides.dispose();
        syncPickingRef.current = () => false;
        detachStopRefresh();
        graph.removeListener("edgeAdded", onLinkCount);
        graph.removeListener("edgeDropped", onLinkCount);
        graph.removeListener("cleared", onLinkCount);
        sigma.kill();
        sigmaRef.current = null;
        canvasDrawingRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [graph]);

    useImperativeHandle(
      ref,
      () => ({
        focusOnNode: (nodeId: string) => {
          if (!graph.hasNode(nodeId)) return;
          setSelected(new Set([nodeId]));
          onSelectionChange?.([nodeId]);
          setFocused(nodeId);
          const sigma = sigmaRef.current;
          if (!sigma) return;
          // The camera's own frame, not the layout's (8 October 2026: the layout's position, in the
          // hundreds, sent the camera thousands of node-widths away and the canvas went blank).
          const shown = sigma.getNodeDisplayData(nodeId);
          if (!shown) return;
          const { x, y } = shown;
          // Pan only — the current zoom ratio is left untouched (`camera.animate` merges the given
          // keys, per Sigma's own `CameraState` semantics), so "centre" means exactly that and
          // nothing else, the simplest deterministic behaviour to both implement and assert against
          // in `keyboard/metrics-panel.spec.ts`.
          redrawWhenCameraStops(sigma, sigma.getCamera().animate({ x, y }, { duration: 200 }));
        },
        highlightNodes: (nodeIds: readonly string[]) => {
          const present = nodeIds.filter((id) => graph.hasNode(id));
          // None of them in the view: the selection is left as it was, not cleared.
          if (present.length === 0) return;
          setSelected(new Set(present));
          onSelectionChange?.(present);
        },
        expandNode: (nodeId: string) => {
          if (!graph.hasNode(nodeId)) return;
          const box = containerRef.current?.getBoundingClientRect();
          const [x, y] = box ? [box.width / 2, box.height / 2] : [0, 0];
          // Through the ref, as the canvas's own menus do: the handle is not rebuilt each render.
          void requestExpansionRef.current?.(nodeId, null, x, y);
        },
        centreOn: (nodeId: string) => {
          if (!graph.hasNode(nodeId)) return;
          setFocused(nodeId);
          const sigma = sigmaRef.current;
          if (!sigma) return;
          // The camera's own frame, not the layout's (8 October 2026: the layout's position, in the
          // hundreds, sent the camera thousands of node-widths away and the canvas went blank).
          const shown = sigma.getNodeDisplayData(nodeId);
          if (!shown) return;
          const { x, y } = shown;
          redrawWhenCameraStops(sigma, sigma.getCamera().animate({ x, y }, { duration: 200 }));
        },
        selectLit: (window: TimeWindow, cells?: readonly WeekdayHourCell[] | null) =>
          selectLitRef.current?.(window, cells ?? null) ?? Promise.resolve(),
        deselect: (nodeId: string) => {
          setSelected((prev) => {
            if (!prev.has(nodeId)) return prev;
            const next = new Set(prev);
            next.delete(nodeId);
            onSelectionChange?.(Array.from(next));
            return next;
          });
        },
        expandFrom: (nodeId: string, depth: number) => {
          if (!graph.hasNode(nodeId)) return;
          const box = containerRef.current?.getBoundingClientRect();
          void requestExpansionRef.current?.(
            nodeId,
            null,
            (box?.width ?? 0) / 2,
            (box?.height ?? 0) / 2,
            depth,
          );
        },
        labelOf: (nodeId: string) => {
          const sigma = sigmaRef.current;
          if (!sigma || !graph.hasNode(nodeId)) return null;
          return sigma.getNodeDisplayData(nodeId)?.label ?? "";
        },
        linkDrawn: (edgeId: string) => {
          const sigma = sigmaRef.current;
          if (!sigma || !graph.hasEdge(edgeId)) return null;
          return sigma.getEdgeDisplayData(edgeId)?.visibility !== "hidden";
        },
        linksOnly: (on: boolean) => {
          linksOnlyRef.current = on;
          sigmaRef.current?.refresh();
        },
        reducerCalls: () => {
          if (!sigmaRef.current) return null;
          return { ...reducerCallsRef.current, order: graph.order, size: graph.size };
        },
        reducerDependencies: () => (sigmaRef.current ? reducerDependencies(sigmaRef.current) : null),
        pointedNode: () => hoveredRef.current,
        drawnRadiusOf: (nodeId: string) => {
          const sigma = sigmaRef.current;
          if (!sigma || !graph.hasNode(nodeId)) return null;
          const shown = sigma.getNodeDisplayData(nodeId);
          if (!shown || shown.visibility === "hidden") return null;
          return sigma.scaleSize(shown.size);
        },
        labelSideOf: (nodeId: string) => {
          const sigma = sigmaRef.current;
          if (!sigma || !graph.hasNode(nodeId)) return null;
          return sigma.getNodeDisplayData(nodeId)?.labelPosition === "left" ? "left" : "right";
        },
        rendererSettings: () => {
          const sigma = sigmaRef.current;
          if (!sigma) return null;
          const live = sigma.getSettings() as unknown as Record<string, unknown>;
          return Object.fromEntries(Object.keys(GLASS_SIGMA_SETTINGS).map((key) => [key, live[key]]));
        },
        nodeDrawnAs: (nodeId: string) => {
          const sigma = sigmaRef.current;
          if (!sigma || !graph.hasNode(nodeId)) return null;
          return sigma.getNodeDisplayData(nodeId)?.shape === NODE_SHAPE.dot ? "dot" : "full";
        },
        cameraState: () => {
          const sigma = sigmaRef.current;
          if (!sigma) return null;
          const { x, y, ratio } = sigma.getCamera().getState();
          return { x, y, ratio };
        },
        zoomTo: (ratio: number) => {
          sigmaRef.current?.getCamera().setState({ ratio });
        },
        viewportPositionOf: (nodeId: string) => {
          const sigma = sigmaRef.current;
          if (!sigma || !graph.hasNode(nodeId)) return null;
          // Where it is drawn: a folded group's members have been moved to its centre.
          const x = graph.getNodeAttribute(nodeId, "x") ?? 0;
          const y = graph.getNodeAttribute(nodeId, "y") ?? 0;
          return sigma.graphToViewport({ x, y });
        },
        selectLink: (edgeId: string | null) => {
          if (edgeId !== null && !graph.hasEdge(edgeId)) return;
          selectLinkRef.current(edgeId);
        },
        exportImage: (mark: ExportMark) => {
          const sigma = sigmaRef.current;
          if (!sigma) {
            return Promise.reject(
              new Error("exportImage: no Sigma instance mounted"),
            );
          }
          return captureChartImage(sigma, mark, canvasDrawingRef.current ?? undefined);
        },
      }),
      [graph, onSelectionChange],
    );

    // Keyboard: accessibility floor (`spec/02_GLASS_FRONTEND.md` §6) — every
    // canvas action reachable without a mouse.
    const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      // A key pressed on a control inside the canvas (a toolbar button, the layout menu, a box's fold
      // button) belongs to that control: React's synthetic events bubble to this container, and
      // without this guard Enter on any such button also read as "expand the focused node" and asked
      // the Conduit (found 3 October 2026; `keyboard.spec.ts` has the case). The canvas acts on keys
      // only when it is itself the focused element.
      if (e.target !== e.currentTarget) return;
      // `RadialMenu` is rendered as this container's own child, so a keydown on
      // one of its `<button role="menuitem">` items bubbles up to this same
      // handler (React's synthetic events follow real DOM bubbling). Found
      // while wiring B11's own keyboard test: without this guard, Tab inside
      // an open menu was *also* being caught by the ring-cycling case below,
      // which calls `preventDefault()` and fights the browser's native
      // button-to-button focus movement the menu's own real `<button>`
      // elements otherwise get for free. `Escape` still closes the menu
      // regardless — that is `RadialMenu`'s own `document`-level listener, not
      // this handler, so it needs no exemption here.
      //
      // Phase 6a Stage 4: `clusterExplain` gets the same exemption, found the same
      // way — without it, this container's own Tab/arrow cases below fight a keyboard-only
      // analyst trying to reach either overlay's own close button, the identical bug class
      // `radialMenu` was already exempted from. `Escape` needs no case here: `Popover` (the base
      // both overlays render through) now closes itself on Escape via its own `document`-level
      // listener, the same self-contained shape `RadialMenu` already had — found necessary, not
      // just tidier, because this container's own handler only runs while the container itself has
      // focus, and both overlays are opened from a radial-menu item whose own unmount drops focus to
      // `<body>`, past this div entirely.
      if (radialMenu) return;
      // ADR-115 E4 (spec 02, "Escape clears"): Escape on the canvas itself clears the selection, as
      // the selection bar's Clear does. An open overlay above has already taken it (see below).
      if (e.key === "Escape" && !clusterExplain && !pathResult && !pathError && !actionError && (selected.size > 0 || selectedEdge !== null)) {
        e.preventDefault();
        setSelected(new Set());
        setSelectedEdge(null);
        onSelectionChange?.([]);
        return;
      }
      // `pathResult` (Phase 7 Stage 5) gets the identical exemption `clusterExplain`
      // already have, for the identical reason — `PathfinderOverlay` renders through the same
      // `Popover`, opened from the same radial-menu-item shape.
      if (
        clusterExplain ||
        pathResult ||
        pathError ||
        actionError
      )
        return;
      // Tab/Shift+Tab are deliberately never intercepted here — `02_GLASS_FRONTEND.md` §6's own
      // Tab-cycling wording was corrected after being found while wiring a second
      // keyboard-driven surface beside this canvas (a disclosed gap has the
      // full incident): a container that calls `preventDefault()` on every Tab keydown once it
      // holds focus traps a keyboard user inside it for the container's own lifetime, with no way
      // to reach a sibling panel at all. Tab now behaves exactly like every other control on the
      // page — establishing the first ring happens on this container's own `onFocus` below, not on
      // a keypress after arriving; cycling an already-built ring (needed for a lasso-selected set
      // of non-adjacent nodes arrow-walk cannot reach) moves to `Ctrl`/`Cmd`+`ArrowRight`/`Left`,
      // the key Tab's release frees up for it.
      // **Walking every node in the working set, adjacency or not** — round 12d, closing a real
      // `CLAUDE.md` rule 13 gap found in 12b: `Explain cluster` and `Find paths to` are both
      // gated on a *two-node* selection, and until this case existed there was no keyboard
      // route to one for two nodes that share no edge. Arrow-walk follows `graph.neighbors`, so
      // it cannot leave a node's own component; `Ctrl`/`Cmd`+Arrow below cycles *within* the
      // selection, so it cannot reach a node that is not already in it; Space toggles only
      // whatever is focused. Two entities found by identifier — exactly how an analyst reaches
      // Fixture Corp's resolution pair — are typically not adjacent, so both actions were
      // mouse-only in practice while appearing to be covered.
      //
      // `Shift` on top of the existing `Ctrl`/`Cmd`+Arrow, so the two ring-walks read as one
      // family: without Shift, cycle the selection; with it, cycle everything. The order is
      // `graph.nodes()`' own, which is insertion order and therefore stable within a session —
      // enough for "walk to the other one", which is all this is for.
      // v0.6.1 glass-rows C: T hides or shows the toolbar, on the canvas alone (WCAG 2.1.4, active only on focus).
      if (onToolbarKey && isToolbarKey(e)) {
        e.preventDefault();
        onToolbarKey();
        return;
      }
      if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // ADR-097 step 2: F fits everything in view, as the zoom cluster's Fit does.
        e.preventDefault();
        fitToView();
      } else if (
        e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        nudgeFor(e.key, e.altKey) !== null &&
        selected.size > 0 &&
        sigmaRef.current
      ) {
        // Owner, 6 October 2026: Shift with an arrow key moves the selection by a few pixels on
        // screen (Alt for a larger step), the keyboard route to dragging; the node stays placed.
        e.preventDefault();
        const sigma = sigmaRef.current;
        const step = nudgeFor(e.key, e.altKey)!;
        const origin = sigma.viewportToGraph({ x: 0, y: 0 });
        const moved = sigma.viewportToGraph({ x: step.dx, y: step.dy });
        const start = new Map(withClusterMates(Array.from(selected)).map((id) => [id, realPositionOf(id)] as const));
        for (const [id, at] of dragTargets(start, origin, moved)) {
          graph.mergeNodeAttributes(id, { x: at.x, y: at.y });
        }
        pinPlaced(start.keys());
      } else if (
        (e.key === "ArrowRight" || e.key === "ArrowLeft") &&
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey
      ) {
        e.preventDefault();
        const all = graph.nodes().filter((id) => !isHiddenInGroup(id));
        if (all.length === 0) return;
        const currentIndex = focused ? all.indexOf(focused) : -1;
        const nextIndex =
          e.key === "ArrowLeft"
            ? (currentIndex - 1 + all.length) % all.length
            : (currentIndex + 1) % all.length;
        setFocused(all[nextIndex] ?? null);
      } else if (
        (e.key === "ArrowRight" || e.key === "ArrowLeft") &&
        (e.ctrlKey || e.metaKey) &&
        selected.size > 0
      ) {
        e.preventDefault();
        const ring = Array.from(selected).filter((id) => !isHiddenInGroup(id));
        if (ring.length === 0) return;
        const currentIndex = focused ? ring.indexOf(focused) : -1;
        const nextIndex =
          e.key === "ArrowLeft"
            ? (currentIndex - 1 + ring.length) % ring.length
            : (currentIndex + 1) % ring.length;
        setFocused(ring[nextIndex] ?? null);
      } else if ((e.key === "ArrowRight" || e.key === "ArrowDown") && focused) {
        const neighbours = graph.neighbors(focused).filter((id) => !isHiddenInGroup(id));
        if (neighbours.length > 0) setFocused(neighbours[0] ?? null);
      } else if ((e.key === "ArrowLeft" || e.key === "ArrowUp") && focused) {
        const neighbours = graph.neighbors(focused).filter((id) => !isHiddenInGroup(id));
        if (neighbours.length > 0)
          setFocused(neighbours[neighbours.length - 1] ?? null);
      } else if (e.key === " " && focused) {
        // `02_GLASS_FRONTEND.md` §6 names Tab/Arrow/Enter/`\` and is silent on
        // building a multi-node selection by keyboard at all — Space toggling
        // the focused node's own ring membership is this build's own
        // resolution of that silence (proposed, not spec-mandated), mirroring
        // `clickNode`'s own ctrl/cmd-click toggle below exactly. B11 (manual
        // link/split) is the first feature that needs a keyboard-built
        // two-node selection; nothing before it did.
        e.preventDefault();
        setSelected((prev) => {
          const next = new Set(prev);
          if (next.has(focused)) next.delete(focused);
          else next.add(focused);
          onSelectionChange?.(Array.from(next));
          return next;
        });
      } else if (
        (e.key === "l" || e.key === "L") &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        focused
      ) {
        // The keyboard route to a link: `L` selects the focused node's next link, `Shift+L` the
        // previous one, wrapping round. Rule 13: a link can be selected without a mouse.
        e.preventDefault();
        const next = nextLink(graph.edges(focused), selectedEdge, e.shiftKey ? -1 : 1);
        if (next !== null) selectLink(next);
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedEdge !== null
      ) {
        e.preventDefault();
        hideSelectedLink();
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selected.size > 0
      ) {
        e.preventDefault();
        void removeNodeIds(Array.from(selected));
      } else if (
        (e.key === "g" || e.key === "G") &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        focused &&
        communitiesOn
      ) {
        // The keyboard route to folding: `G` on a focused node folds its group into one node, and
        // on a Group Node opens it again (ADR-066; rule 13).
        e.preventDefault();
        const group = foldedViewRef.current?.groups.get(focused);
        if (group) {
          unfoldGroup(group.communityId);
        } else {
          const owner = communities.find((c) => c.members.includes(focused));
          if (owner) foldGroup(owner.id);
        }
      } else if (e.key === "Enter" && focused && opensToRead(focused)) {
        e.preventDefault();
        onOpenDocumentRef.current?.(focused);
      } else if (e.key === "Enter" && focused) {
        // No menu is open here to anchor on — the same container-corner-plus-offset fallback the
        // `\` handler below uses to open one, since a failed expand needs somewhere to render.
        const rect = containerRef.current?.getBoundingClientRect();
        void requestExpansion(
          focused,
          null,
          (rect?.left ?? 0) + 40,
          (rect?.top ?? 0) + 40,
        );
      } else if (opensMenu(e) && selectedEdge !== null && graph.hasEdge(selectedEdge)) {
        // With a link selected (`L` steps through a node's links), `\` opens that link's menu in
        // the list layout, as a right-click on the link does (ADR-080; rule 13).
        e.preventDefault();
        const rect = containerRef.current?.getBoundingClientRect();
        setRadialMenu(null);
        setLinkMenu({
          x: (rect?.left ?? 0) + 40,
          y: (rect?.top ?? 0) + 40,
          edgeId: selectedEdge,
          layout: "list",
        });
      } else if (opensMenu(e) && focused) {
        e.preventDefault();
        const rect = containerRef.current?.getBoundingClientRect();
        setLinkMenu(null);
        selectForMenu(focused);
        setRadialMenu({
          x: (rect?.left ?? 0) + 40,
          y: (rect?.top ?? 0) + 40,
          nodeId: focused,
          layout: "list",
        });
      }
    };

    requestExpansionRef.current = requestExpansion;
    hoveredRef.current = hovered;
    edgeTypesRef.current = edgeTypes;
    typeNamesRef.current = new Map();

    // Counts what an expansion would add before running it. Up to the limit it goes ahead; above
    // it (or when the count fails) the analyst is asked, with the count per relationship type so
    // they can narrow. Every way of expanding a node goes through here.
    async function requestExpansion(
      nodeId: string,
      edgeType: string | null,
      x: number,
      y: number,
      depth = 1,
    ): Promise<void> {
      if (refusedInLens()) return;
      // A new expansion asked for: an earlier one's cap refusal no longer stands.
      setCapRefusal(null);
      const ask = {
        apiBaseUrl,
        bearerToken,
        investigationId,
        nodeId,
        currentOrder: graph.order,
        depth,
      };
      const total = await fetchWouldAdd(fetch, {
        ...ask,
        edgeTypes: edgeType ? [edgeType] : null,
      });
      const gate = gateExpansion(total);
      if (gate.kind === "proceed") {
        await expandNode(nodeId, edgeType, x, y, depth);
        return;
      }
      const options = edgeType === null ? await narrowingFor(nodeId, depth) : [];
      setPendingExpansion({
        nodeId,
        edgeType,
        x,
        y,
        wouldAdd: gate.wouldAdd,
        options,
        depth,
      });
    }

    /** The relationship types to expand `nodeId` by instead, each with what it would add: the gate's
     * and the cap refusal's narrowing (spec/00 §4's *filter*). */
    async function narrowingFor(nodeId: string, depth: number): Promise<NarrowingOption[]> {
      if (!graph.hasNode(nodeId)) return [];
      const ask = { apiBaseUrl, bearerToken, investigationId, nodeId, currentOrder: graph.order, depth };
      const node = graph.getNodeAttribute(nodeId, "data");
      const types = edgeTypesOfferedFor(edgeTypes, node.type);
      const counts = await Promise.all(
        types.map(async (et) => [et.name, await fetchWouldAdd(fetch, { ...ask, edgeTypes: [et.name] })] as const),
      );
      return narrowingOptions(Object.fromEntries(counts));
    }

    async function expandNode(
      nodeId: string,
      edgeType: string | null,
      x: number,
      y: number,
      depth = 1,
    ): Promise<void> {
      if (refusedInLens()) return;
      // What the canvas holds as the expansion is asked for: the case's stream can draw the expansion's own
      // add before its answer lands (the Conduit publishes as it answers), so "nothing new" is judged against
      // this, never against the canvas as the answer finds it (found live, 14 November 2026).
      const drawnBefore = { nodes: new Set(graph.nodes()), edges: new Set(graph.edges()) };
      let response: Response;
      try {
        response = await fetch(
          `${apiBaseUrl}/v1/investigations/${investigationId}/expand`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${bearerToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              request: {
                node_ids: [nodeId],
                depth,
                edge_types: edgeType ? [edgeType] : null,
              },
            }),
          },
        );
        if (response.status === 409) {
          // The working set's cap (rule 2): its typed `limit_exceeded`, said with the cap's own
          // figure and choices (spec/00 §4), nothing added.
          const body = (await response.json().catch(() => null)) as Partial<LimitExceeded> | null;
          if (body?.error === "limit_exceeded" && typeof body.cap === "number" && typeof body.would_be === "number") {
            const refused = body as LimitExceeded;
            const options = edgeType === null ? await narrowingFor(nodeId, depth) : [];
            // Gone while its choices were counted (removed, another case): nothing to offer them for.
            if (!graph.hasNode(nodeId)) return;
            setCapRefusal({ nodeId, edgeType, x, y, depth, refused, options });
            return;
          }
        }
        if (!response.ok) {
          throw new Error(`Expand failed (${response.status}). Try again.`);
        }
      } catch (err) {
        setActionError({
          x,
          y,
          message: err instanceof Error ? err.message : String(err),
        });
        return;
      }
      const outcome = await response.json();
      // An expansion that adds nothing used to say nothing, so a relationship whose neighbours were
      // already drawn looked like a click that had not worked (ADR-077). Said before the delta is
      // applied, because afterwards everything in it is "in view".
      const delta = outcome.delta as { nodes?: { id: string }[]; edges?: { id: string }[] } | undefined;
      const emptyNotice = describeEmptyExpansion({
        rootId: nodeId,
        nodeIds: (delta?.nodes ?? []).map((n) => n.id),
        edgeIds: (delta?.edges ?? []).map((e) => e.id),
        hasNode: (id) => drawnBefore.nodes.has(id),
        hasEdge: (id) => drawnBefore.edges.has(id),
        edgeType,
        edgeTypes: edgeTypesRef.current,
      });
      // The add, then the reader's own clusters at the case's τ (ADR-124 Amendment 19).
      for (const delta of outcomeDeltas(outcome as ExpansionOutcome)) store.getState().applyDelta(delta);
      if (emptyNotice !== null) setActionError({ x, y, message: emptyNotice, tone: "notice" });
      // ADR-098: an expansion small enough brings the links among its nodes and the view; when
      // they would have passed the cap, none of them is added and the analyst is told.
      const linksNotice = expansionLinksNotice(outcome.links_among as string | undefined);
      if (emptyNotice === null && linksNotice !== null) setActionError({ x, y, message: linksNotice, tone: "notice" });
    }

    // ADR-098: the links among the given nodes in the view, or among all of it.
    async function linksAmongOnCanvas(nodeIds: readonly string[] | null, degree = 1): Promise<void> {
      if (refusedInLens()) return;
      if (!bearerToken || !investigationId) return;
      const box = containerRef.current?.getBoundingClientRect();
      const [x, y] = box ? [box.width / 2, box.height / 2] : [0, 0];
      try {
        const result = await showLinksAmong(apiBaseUrl, bearerToken, investigationId, nodeIds, degree);
        store.getState().applyDelta(result.delta);
        const routes =
          result.degree !== undefined && result.degree > 1
            ? {
                degree: result.degree,
                added_nodes: result.added_nodes ?? 0,
                unconnected_pairs: result.unconnected_pairs ?? 0,
                more_routes_pairs: result.more_routes_pairs ?? 0,
                connected_pairs: result.connected_pairs ?? 0,
              }
            : undefined;
        setActionError({ x, y, message: linksAmongNotice(result.added, routes), tone: "notice" });
      } catch (err) {
        setActionError({ x, y, message: err instanceof Error ? err.message : String(err) });
      }
    }

    // `08_ACCEPTANCE_SCENARIOS.md` B11: "a SAME_AS with
    // score 1.0, provenance asserted, attributed to the analyst" — attribution needs no plumbing
    // here beyond the same `bearerToken` `expandNode` already sends, since `link_resolution_route`/
    // `split_resolution_route` (`services/api/app.py`) resolve the writing principal from that same
    // bearer token's own `PrincipalDep`, never a service identity. Both routes return the same
    // `DeltaReproject` shape `set_resolution_threshold` already does, so `applyDelta` needs no new
    // handling for it. `node_a`/`node_b` are sent flat, not wrapped in `{request: ...}` the way
    // `/expand`'s own `ExpandBody` is — `ManualAssertionRequest` (`services/api/resolution.py`) is
    // the whole body, checked directly rather than assumed from `expandNode`'s own different shape.
    async function toggleSuppressionMark(nodeId: string): Promise<void> {
      // ADR-046 step 1, owner ruling R7: "a reversible mark with a reason". Marking asks why first (v0.5.2 route
      // row S8: it recorded a fixed "Marked from the canvas" and asked for nothing), in the same box the link
      // menu's writes ask in; removing asks nothing.
      const anchor = radialMenu ?? { x: 0, y: 0 };
      if (suppressionMarks[nodeId]) {
        await writeSuppressionMark(nodeId, null, anchor);
        return;
      }
      setReasonPrompt({
        x: anchor.x,
        y: anchor.y,
        title: "Mark this record for suppression (hides nothing yet)",
        confirmLabel: "Mark for suppression",
        why: "Why should it be suppressed? (required, kept with the mark)",
        run: (reason) => void writeSuppressionMark(nodeId, reason, anchor),
      });
    }

    /** The mark written (`reason`) or removed (`null`). A write, like `manualAssertion`, so a failure is surfaced
     * rather than swallowed: an analyst who believes they have flagged a record for suppression, and has not, is
     * exactly the dangerous silence that function's own comment describes. */
    async function writeSuppressionMark(nodeId: string, reason: string | null, anchor: { x: number; y: number }): Promise<void> {
      const marked = reason === null;
      try {
        const response = await fetch(
          `${apiBaseUrl}/v1/investigations/${encodeURIComponent(investigationId)}/nodes/${nodeId}/suppression-mark`,
          marked
            ? {
                method: "DELETE",
                headers: { Authorization: `Bearer ${bearerToken}` },
              }
            : {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${bearerToken}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  investigation_id: investigationId,
                  reason,
                }),
              },
        );
        if (!response.ok) {
          throw new Error(
            `${marked ? "Removing the" : "Adding the"} suppression mark failed (${response.status}). Not recorded — try again.`,
          );
        }
      } catch (err) {
        setActionError({
          x: anchor.x,
          y: anchor.y,
          message: err instanceof Error ? err.message : String(err),
        });
        return;
      }
      setSuppressionMarks((current) => {
        const next = { ...current };
        if (reason === null) delete next[nodeId];
        else next[nodeId] = reason;
        return next;
      });
    }

    async function manualAssertion(
      nodeA: string,
      nodeB: string,
      kind: "link" | "split",
      x: number,
      y: number,
      reason?: string,
    ): Promise<void> {
      if (refusedInLens()) return;
      // Fixed first, ahead of expandNode/explainCluster below (CLAUDE.md's own session priority):
      // this is a write, not a read. A silently-dropped expand/explain misleads an analyst about
      // what the data shows; a silently-dropped manualAssertion leaves them believing a link (or
      // split) is recorded in the case when it is not — the more dangerous silence of the three.
      let response: Response;
      try {
        response = await fetch(
          `${apiBaseUrl}/v1/investigations/${investigationId}/resolution/${kind}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${bearerToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(
              reason === undefined
                ? { node_a: nodeA, node_b: nodeB }
                : { node_a: nodeA, node_b: nodeB, reason },
            ),
          },
        );
        if (!response.ok) {
          const verb = kind === "link" ? "Link" : "Split";
          throw new Error(
            `${verb} failed (${response.status}). Not recorded — try again.`,
          );
        }
      } catch (err) {
        setActionError({
          x,
          y,
          message: err instanceof Error ? err.message : String(err),
        });
        return;
      }
      // ADR-124: the answer is a `ResolutionOutcome`; the delta inside it is what the canvas applies.
      const outcome = (await response.json()) as ResolutionOutcome;
      store.getState().applyDelta(outcome.delta);
    }

    // `08_ACCEPTANCE_SCENARIOS.md` B10: "per-comparison match
    // weights, not just the total." A `GET`, unlike `expandNode`/`manualAssertion` — `explain_cluster`
    // is a pure read of the working set's own last-computed clustering, nothing to attribute to this
    // principal beyond the bearer token every other read here already sends.
    async function explainCluster(
      clusterId: string,
      x: number,
      y: number,
    ): Promise<void> {
      if (refusedInLens()) return;
      let response: Response;
      try {
        response = await fetch(
          `${apiBaseUrl}/v1/investigations/${investigationId}/resolution/explain/${clusterId}`,
          { headers: { Authorization: `Bearer ${bearerToken}` } },
        );
        if (!response.ok) {
          // A stale cluster id 404s (`ClusterNotFoundError`, access control's own indistinguishable-
          // from-never-existed shape) — worth saying plainly rather than leaving the analyst to
          // wonder why nothing happened, the same reasoning `PathfinderOverlay`'s own "No path
          // found" already gives for a different, but equally silent-by-default, empty outcome.
          throw new Error(
            `Explain cluster failed (${response.status}). Try again.`,
          );
        }
      } catch (err) {
        setActionError({
          x,
          y,
          message: err instanceof Error ? err.message : String(err),
        });
        return;
      }
      const explanation: ClusterExplanation = await response.json();
      setClusterExplain({ x, y, explanation });
    }

    // Phase 7 Stage 5 (the pathfinder) — `06_DECISIONS.md` ADR-033. `POST .../paths` searches the
    // case's datasets (ADR-099), not only this investigation's own working set, so the result must be
    // seeded into this working set before it can be drawn on-path at all — reusing the existing
    // `/seed` endpoint exactly, not a new working-set-service method. Only nodes/edges not already
    // present are sent; `/seed` itself is idempotent-by-id on the store side regardless.
    async function findPaths(
      nodeA: string,
      nodeB: string,
      x: number,
      y: number,
    ): Promise<void> {
      if (refusedInLens()) return;
      let response: Response;
      try {
        response = await fetch(`${apiBaseUrl}/v1/investigations/${encodeURIComponent(investigationId)}/paths`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${bearerToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            source: nodeA,
            target: nodeB,
            max_hops: 6,
            k: 5,
          }),
        });
        if (!response.ok) {
          throw new Error(
            `Path search failed (${response.status}). Try again.`,
          );
        }
      } catch (err) {
        // Not "No path found" (`pathResult`'s own zero-length case, a completed search) — the
        // search did not complete at all, and folding the two together would tell the analyst
        // something the system does not actually know (`06_DECISIONS.md` ADR-033's own "FIRST"
        // reasoning: this searches the whole access-filtered corpus, a real claim worth getting
        // right). Matches `packages/glass-shared/src/patterns/api.ts`'s own `throw` shape, not `if (!response.ok) return;`.
        setPathError({
          x,
          y,
          message: err instanceof Error ? err.message : String(err),
        });
        return;
      }
      const found: GraphPath[] = await response.json();

      if (found.length > 0) {
        const nodesById = new Map<string, Node>();
        const edgesById = new Map<string, Edge>();
        for (const path of found) {
          for (const n of path.nodes) nodesById.set(n.id, n);
          for (const e of path.edges) edgesById.set(e.id, e);
        }
        const newNodes = [...nodesById.values()].filter(
          (n) => !graph.hasNode(n.id),
        );
        const newEdges = [...edgesById.values()].filter(
          (e) => !graph.hasEdge(e.id),
        );
        if (newNodes.length > 0 || newEdges.length > 0) {
          const seedResponse = await fetch(
            `${apiBaseUrl}/v1/investigations/${investigationId}/seed`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${bearerToken}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ nodes: newNodes, edges: newEdges }),
            },
          );
          if (seedResponse.ok) {
            // The add, then the reader's own clusters (ADR-124 Amendment 19).
            for (const delta of outcomeDeltas((await seedResponse.json()) as ExpansionOutcome)) store.getState().applyDelta(delta);
          }
        }
      }

      setPathResult({ x, y, paths: found, activeIndex: 0 });
    }

    function cyclePathfinderResult(direction: 1 | -1): void {
      setPathResult((prev) => {
        if (!prev || prev.paths.length <= 1) return prev;
        const nextIndex =
          (prev.activeIndex + direction + prev.paths.length) %
          prev.paths.length;
        return { ...prev, activeIndex: nextIndex };
      });
    }

    function dismissPathfinderResult(): void {
      setPathResult(null);
    }

    function dismissPathError(): void {
      setPathError(null);
    }

    function dismissActionError(): void {
      setActionError(null);
    }

    // Fetches the real per-edge-type cardinality for whichever node the radial menu just opened
    // on. One `/expand/preview` call per edge type valid for that node's type — the route is
    // explicitly non-mutating (`working_set/service.py`: "never calls `_add`"), so this is safe to
    // fire on every open.
    //
    // Counts are cleared first, so reopening the menu on a different node never shows the previous
    // node's numbers while the new ones are in flight. A failed or superseded call leaves its entry
    // `null` — the menu shows `…` and the action stays available, since a preview that cannot be
    // fetched is a reason to say so, not a reason to block the expansion behind it.
    useEffect(() => {
      if (!radialMenu || !bearerToken) return;
      // A menu on two or more selected shows no per-type entries (ADR-078 Amendment 1): nothing to count.
      if (selected.size > 1 && selected.has(radialMenu.nodeId)) return;
      const nodeId = radialMenu.nodeId;
      if (!graph.hasNode(nodeId)) return;
      const node = graph.getNodeAttribute(nodeId, "data");
      const valid = edgeTypesOfferedFor(edgeTypes, node.type);

      let cancelled = false;
      setPreviewCounts({});

      void Promise.all(
        valid.map(async (et) => {
          try {
            const response = await fetch(
              `${apiBaseUrl}/v1/investigations/${investigationId}/expand/preview`,
              {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${bearerToken}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  request: {
                    node_ids: [nodeId],
                    depth: 1,
                    edge_types: [et.name],
                  },
                }),
              },
            );
            if (!response.ok) {
              if (!cancelled)
                setPreviewCounts((prev) => ({
                  ...prev,
                  [et.name]: previewCountFrom({ ok: false }, 0),
                }));
              return;
            }
            const preview = (await response.json()) as { link_count?: unknown };
            if (cancelled) return;
            // ADR-098 Amendment 8: the links of this type the reader may see at the node, counted by
            // the Conduit from the adapter's own access-filtered read (one already drawn counts).
            const links = typeof preview.link_count === "number" ? preview.link_count : "unavailable";
            setPreviewCounts((prev) => ({ ...prev, [et.name]: links }));
          } catch {
            // Said as "count unavailable", not left as `…` (which reads as still loading).
            // Deliberately not surfaced as an action error — a preview is an aid, and failing to
            // get one must not block the expansion itself.
            if (!cancelled)
              setPreviewCounts((prev) => ({
                ...prev,
                [et.name]: previewCountFrom({ ok: false }, 0),
              }));
          }
        }),
      );

      return () => {
        cancelled = true;
      };
    }, [
      radialMenu,
      apiBaseUrl,
      bearerToken,
      investigationId,
      graph,
      edgeTypes,
      selected,
    ]);

    function radialMenuItems(nodeId: string): RadialMenuItem[] {
      if (!graph.hasNode(nodeId)) return [];
      const node = graph.getNodeAttribute(nodeId, "data");
      // ADR-078 Amendment 1: a menu on the selection offers what the bar offers, in its words; a
      // right-click selects an unselected item first, so the menu is always the selection's.
      const forSelection = selected.has(nodeId) ? selectionMenuItems(selectionBarProps) : [];
      if (selected.has(nodeId) && selected.size > 2) return lensOnly(forSelection);
      const valid = edgeTypesOfferedFor(edgeTypes, node.type);
      const typed: RadialMenuItem[] = valid.map((et: EdgeTypeDef) => ({
        id: et.name,
        label: linkTypeName(et.name, edgeTypes),
        group: EXPAND_BY_LINK_TYPE,
        // The real figure from `/expand/preview` (`link_count`), fetched by the effect above when this
        // menu opened. `null` (still in flight) renders as `…`, never as `0`; a failed call, as
        // "count unavailable".
        count: previewCounts[et.name] ?? null,
        onSelect: () => {
          const anchor = radialMenu ?? { x: 0, y: 0 };
          void requestExpansion(nodeId, et.name, anchor.x, anchor.y);
        },
      }));
      // The types known to have no links fold into one line, which opens the list in place. Only once
      // every count has answered, so the list re-lays out once and not under the pointer as each
      // arrives; a type awaited or unavailable is never folded.
      const answered = typed.every((i) => i.count !== null);
      const empty = answered ? typed.filter((i) => i.count === 0) : [];
      const shownTypes = emptyTypesShown || !answered ? typed : typed.filter((i) => i.count !== 0);
      const items: RadialMenuItem[] = [...forSelection];
      if (selected.size <= 1) {
        items.push(...shownTypes);
        if (!emptyTypesShown && empty.length > 0)
          items.push({
            id: "types-with-no-links",
            label: `${empty.length} ${empty.length === 1 ? "type" : "types"} with no links`,
            count: undefined,
            group: EXPAND_BY_LINK_TYPE,
            keepsOpen: true,
            onSelect: () => setUnfoldedFor(radialMenu),
          });
      }

      // B11: only offered on a *pair* — `selected` (the ring, closed over from this component's own
      // state) is what tells the menu a second node exists, since the menu is always opened on one
      // `nodeId` (a right-click or `\`), never on a pair directly.
      if (selected.size === 2 && selected.has(nodeId)) {
        const other = Array.from(selected).find((id) => id !== nodeId);
        if (other) {
          // Named as the canvas labels it (9 October 2026: these read "Link to 01M46CSD…").
          const otherLabel = graph.hasNode(other) ? nodeLabel(graph.getNodeAttribute(other, "data")) : other;
          items.push(
            {
              id: "manual-link",
              label: `Link to ${otherLabel}`,
              count: undefined,
              group: "Actions",
              onSelect: () => {
                const anchor = radialMenu ?? { x: 0, y: 0 };
                void manualAssertion(nodeId, other, "link", anchor.x, anchor.y);
              },
            },
            {
              id: "manual-split",
              label: `Split from ${otherLabel}`,
              count: undefined,
              group: "Actions",
              onSelect: () => {
                const anchor = radialMenu ?? { x: 0, y: 0 };
                void manualAssertion(
                  nodeId,
                  other,
                  "split",
                  anchor.x,
                  anchor.y,
                );
              },
            },
            {
              // Phase 7 Stage 5 — the same pair-selection shape B11 above already established,
              // reused rather than a new selection mechanism invented for it.
              id: "find-paths",
              label: `Find paths to ${otherLabel}`,
              count: undefined,
              group: "Actions",
              onSelect: () => {
                const anchor = radialMenu ?? { x: 0, y: 0 };
                void findPaths(nodeId, other, anchor.x, anchor.y);
              },
            },
          );
        }
      }

      // B10: single-node trigger, unlike B11's pair requirement — `explain` takes one `cluster_id`,
      // not two node ids. Only offered when the cluster actually has more than one current member
      // (the same `resolution.cluster_id` accessor `refreshClusterVisualState` already uses) —
      // a singleton's own "cluster" is itself, nothing to explain about how it got there.
      const clusterId = node.resolution?.cluster_id;
      if (clusterId) {
        let clusterSize = 0;
        graph.forEachNode((otherId, attrs) => {
          if ((attrs.data.resolution?.cluster_id ?? otherId) === clusterId)
            clusterSize += 1;
        });
        if (clusterSize > 1) {
          items.push({
            id: "explain-cluster",
            label: "Explain cluster",
            count: undefined,
            group: "Actions",
            onSelect: () => {
              const anchor = radialMenu ?? { x: 0, y: 0 };
              void explainCluster(clusterId, anchor.x, anchor.y);
            },
          });
        }
      }

      // B6: single-node trigger, `Endpoint`-type only — `08_ACCEPTANCE_SCENARIOS.md`'s own wording
      // ("the shared endpoint's messages") is specific about the node type, not generalised to every
      // node here. Owns no Dossier state itself; `App.tsx` does, the same split `onSelectionChange`
      // already establishes.
      if (node.type === "Endpoint" && onViewMessages) {
        items.push({
          id: "view-messages",
          label: "View messages",
          count: undefined,
          group: "Actions",
          onSelect: () => void onViewMessages(nodeId),
        });
      }

      // A Group Node (a folded community, or nodes folded from a same-as link) opens from its own
      // menu too: its links are not drawn while it is folded, so this is the way back from a link.
      const folded = foldedViewRef.current?.groups.get(nodeId);
      if (folded) {
        items.push({
          id: "expand-group",
          label: "Expand group",
          count: undefined,
          group: "Actions",
          onSelect: () => unfoldGroup(folded.communityId),
        });
      }

      // A Document opens to read full screen from its own menu too, as a double-click opens it
      // (ADR-092 decision 4; the owner, 6 October 2026: "the right click to give me an option to
      // see the content full screen").
      if (opensToRead(nodeId)) {
        // At the head of the menu, before the selection's actions: the owner's ruling of 6 October 2026
        // (ADR-092 decision 4), kept by ADR-078 Amendment 1. Its own entry, outside any group.
        items.unshift({
          id: "read-full-screen",
          label: "Read full screen",
          count: undefined,
          onSelect: () => onOpenDocumentRef.current?.(nodeId),
        });
      }

      // ADR-094 step 3: a node that can hold content offers to add files it holds.
      const holds = edgeTypes.find((t) => t.name === "HOLDS");
      if (bearerToken && investigationId && holds?.from.includes(node.type)) {
        items.push({
          id: "add-files-held",
          label: "Add files held by this…",
          count: undefined,
          group: "Actions",
          onSelect: () => setAddingFiles({ holder: { id: nodeId, label: nodeLabel(node) } }),
        });
      }

      // ADR-105 Amendment 1 (owner, 9 October 2026): an entity a picture may depict offers to set
      // one from its own menu. The menu selects the node and opens the Inspector's Picture part;
      // the file, marking and legal basis stay there (evidence rules are the part's, not a menu's).
      const depicts = edgeTypes.find((t) => t.name === "DEPICTS");
      if (onSetPicture && bearerToken && investigationId && depicts?.to.includes(node.type)) {
        items.push({
          id: "set-picture",
          label: "Set picture…",
          count: undefined,
          group: "Actions",
          onSelect: () => {
            setSelected(new Set([nodeId]));
            onSelectionChange?.([nodeId]);
            onSetPicture(nodeId);
          },
        });
      }

      // ADR-144 decision 4, Amendment 5: saving the selection as a view is the selection's own action,
      // first in the menu in the bar's words (`selectionMenuItems`), not an entry of the item's.

      // **Owner ruling R7 (TENTATIVE, 27 September 2026) — step one of two.** Offered on every
      // node, not gated on a pair or a type: any record can be proposed for suppression.
      // Marking suppresses nothing — `02_GLASS_FRONTEND.md` §9.5 and
      // `services/api/suppression.py` both say why the mark is deliberately not a graph write —
      // and the item toggles, because R7's own word is "reversible".
      items.push({
        id: "mark-for-suppression",
        // Its words say what it does today (the owner, 14 November 2026): it records a mark and a reason, and
        // hides nothing yet; R7's second step, which hides, comes after v0.5.2.
        label: suppressionMarks[nodeId]
          ? "Remove suppression mark"
          : "Mark for suppression (hides nothing yet)",
        count: undefined,
        group: "Actions",
        onSelect: () => void toggleSuppressionMark(nodeId),
      });

      // With two selected, the pair's own actions (Link to, Split from, Find paths to) and nothing
      // else of the one item's: ADR-078 Amendment 1, an item's own actions for one item.
      if (selected.size === 2) {
        const pair = new Set(["manual-link", "manual-split", "find-paths"]);
        return lensOnly(items.filter((i) => !i.group || i.group !== "Actions" || pair.has(i.id)));
      }
      return lensOnly(items);
    }

    // In a view (a read-only lens) only what changes nothing in the case's working set is offered:
    // an allowlist, so an item added later is left out of a view until someone says it belongs.
    function lensOnly(items: RadialMenuItem[]): RadialMenuItem[] {
      return lens ? items.filter((item) => LENS_MENU_ITEMS.has(item.id)) : items;
    }

    // A menu or box that closes leaves keyboard focus on the page body, which would strand someone
    // using the keyboard. If focus has nowhere else to be (the Inspector may have taken it, for a
    // note), it goes back to the canvas, whose own keys then carry on.
    function returnFocusToCanvas() {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) containerRef.current?.focus();
      });
    }

    // The entries of the right-click menu on a link (ADR-080). Each is a view change or a call that
    // writes with the analyst's name and a reason; nothing here edits a link in place.
    // ADR-092: the emails on a link inside the brushed window, written as Documents and drawn.
    async function emailsOntoCanvas(
      edgeId: string,
      x: number,
      y: number,
      noun: "emails" | "messages",
    ): Promise<void> {
      if (refusedInLens()) return;
      if (!bearerToken || !investigationId) return;
      try {
        const result = await showEmailsAsDocuments(
          apiBaseUrl,
          bearerToken,
          investigationId,
          edgeId,
          getEventsWindow?.() ?? null,
        );
        if (result.delta) store.getState().applyDelta(result.delta);
        setActionError({
          x,
          y,
          message: emailsOutcomeText(result.written, result.without_text, noun),
          tone: "notice",
        });
      } catch (err) {
        setActionError({ x, y, message: err instanceof Error ? err.message : String(err) });
      }
    }

    function linkMenuEntries(edgeId: string, x: number, y: number): RadialMenuItem[] {
      if (!graph.hasEdge(edgeId)) return [];
      const edge = graph.getEdgeAttribute(edgeId, "data");
      const endLabel = (id: string) =>
        graph.hasNode(id) ? nodeLabel(graph.getNodeAttribute(id, "data")) : id;
      const clusterOf = (id: string): string | undefined =>
        graph.hasNode(id) ? (graph.getNodeAttribute(id, "data").resolution?.cluster_id ?? undefined) : undefined;
      const group = sameAsGroup(edge.source, edge.target, graph.nodes(), clusterOf);
      const notice = (message: string) => setActionError({ x, y, message, tone: "notice" });
      const askWhy = (title: string, confirmLabel: string, run: (reason: string) => void) =>
        setReasonPrompt({ x, y, title, confirmLabel, run });
      const reach = (action: "note" | "change" | "history" | "events") => {
        selectLink(edgeId);
        onLinkAction?.(edge, action);
      };
      // ADR-089: the events behind the link, named for what they are (emails between two addresses).
      const sourceNode = graph.hasNode(edge.source)
        ? graph.getNodeAttribute(edge.source, "data")
        : undefined;
      const noun = eventsNoun(edge.type, sourceNode);
      const eventsLabel = eventsEntryLabel(noun, edge.occurrences ?? 1);
      const offered = linkMenuItems(edge, collapsed.has(group.id), {
        onCollapse: () => {
          const view = foldedViewRef.current;
          if (group.members.some((id) => view?.hidden.has(id) || view?.groups.has(id))) {
            notice("Open the group these nodes are in first.");
            return;
          }
          if (group.members.length < 2) {
            notice("Both nodes need to be in view to fold them into one.");
            return;
          }
          setManualGroups((prev) => (prev.some((g) => g.id === group.id) ? prev : [...prev, group]));
          setCollapsed((prev) => new Set(prev).add(group.id));
          selectLink(null);
        },
        onExpand: () => unfoldGroup(group.id),
        onConfirm: () =>
          askWhy(
            `Confirm ${endLabel(edge.source)} and ${endLabel(edge.target)} as the same`,
            "Confirm",
            (reason) => void manualAssertion(edge.source, edge.target, "link", x, y, reason),
          ),
        onNotSame: () =>
          askWhy(
            `Mark ${endLabel(edge.source)} and ${endLabel(edge.target)} as not the same`,
            "Mark as not the same",
            (reason) => void manualAssertion(edge.source, edge.target, "split", x, y, reason),
          ),
        onExplain: () => {
          const cluster = clusterOf(edge.source);
          if (cluster === undefined || cluster !== clusterOf(edge.target)) {
            notice("These two are not in one cluster at the current threshold, so there is nothing to explain yet.");
            return;
          }
          void explainCluster(cluster, x, y);
        },
        onNote: () => reach("note"),
        onHide: () => {
          setHiddenEdges((current) => new Set(current).add(edgeId));
          selectLink(null);
        },
        onChange: () => reach("change"),
        onHistory: () => reach("history"),
        // Show lists them in the Inspector; putting them on the canvas is its own entry, named so
        // (owner, 6 October 2026: the one entry did both, and its name said only the first).
        onEvents: onLinkAction ? () => reach("events") : undefined,
        eventsLabel,
        onEventsToCanvas:
          eventsLabel && mayCarryText(noun)
            ? () => void emailsOntoCanvas(edge.id, x, y, noun as "emails" | "messages")
            : undefined,
        eventsToCanvasLabel: mayCarryText(noun) ? `Put the ${noun} on the canvas` : undefined,
      });
      // In a view (a read-only lens) a link's menu leaves out what would change the case or ask the
      // case about clusters the view worked out at its own threshold: an allowlist, as a node's is.
      return lens ? offered.filter((item) => LENS_LINK_MENU_ITEMS.has(item.id)) : offered;
    }

    // Selecting a link clears the node selection (and the other way round, in the effect above), and
    // tells the caller, whose Inspector shows the link.
    function selectLink(edgeId: string | null): void {
      setSelectedEdge(edgeId);
      if (edgeId !== null) {
        setSelected(new Set());
        onSelectionChange?.([]);
      }
      onEdgeSelect?.(
        edgeId !== null && graph.hasEdge(edgeId)
          ? graph.getEdgeAttribute(edgeId, "data")
          : null,
      );
    }
    selectLinkRef.current = selectLink;

    // Hiding a link is a view setting for this browser tab: nothing is sent to the server, and
    // it is not in History. "Show hidden links" brings them all back; so does reloading.
    function hideSelectedLink(): void {
      if (selectedEdge === null) return;
      const hide = selectedEdge;
      setHiddenEdges((current) => new Set(current).add(hide));
      selectLink(null);
    }

    // Takes nodes out of the view (the working set); the records stay in the store and the server
    // records a History step. The graph only changes once the server has confirmed: a failure is
    // shown, and the nodes stay where they are.
    async function removeNodeIds(requested: string[]): Promise<void> {
      if (refusedInLens()) return;
      // A Group Node stands for every node in its group. Removing only the stand-in would take one
      // node out of the group without the analyst having seen it, so unless the whole group is
      // being removed the group is opened instead and the stand-in is left alone.
      const nodeIds = requested.filter((id) => {
        const group = foldedViewRef.current?.groups.get(id);
        if (!group) return true;
        const owner = allGroups.find((c) => c.id === group.communityId);
        if (owner && owner.members.every((m) => requested.includes(m))) return true;
        unfoldGroup(group.communityId);
        return false;
      });
      if (nodeIds.length === 0) return;
      const result = await removeFromWorkingSet(fetch, {
        apiBaseUrl,
        bearerToken,
        investigationId,
        nodeIds,
      });
      if (!result.ok) {
        const rect = containerRef.current?.getBoundingClientRect();
        setActionError({
          x: (rect?.left ?? 0) + 40,
          y: (rect?.top ?? 0) + 40,
          message: result.message,
        });
        return;
      }
      store
        .getState()
        .applyDelta({ seq: result.seq, op: "remove", node_ids: nodeIds });
      setSelected(new Set());
      setFocused(null);
      onSelectionChange?.([]);
      selectLink(null);
    }

    // ADR-128 decision 2 (B3): the selection is read from the view this canvas holds, never from ids
    // the server offered, and replaces whatever was selected (one undo).
    async function selectWhatIsLit(
      window: TimeWindow,
      cells: readonly WeekdayHourCell[] | null = null,
    ): Promise<void> {
      // A press while one is being read does nothing: two reads would race, and the later would
      // record the first's result as the selection to go back to.
      await litFlightRef.current(async () => {
        // What is selected at the moment of the press is what an undo goes back to.
        const previous = Array.from(selected);
        await selectWhatIsLitOnce(window, previous, cells);
      });
    }
    async function selectWhatIsLitOnce(
      window: TimeWindow,
      previous: string[],
      cells: readonly WeekdayHourCell[] | null,
    ): Promise<void> {
      const links = graph.mapEdges((id, _attrs, source, target) => ({ id, source, target }));
      const read = await readLit(
        (filter) => fetchFirstSeen(apiBaseUrl, bearerToken, { filter }),
        investigationId,
        window,
        links,
        cells,
      );
      const rect = containerRef.current?.getBoundingClientRect();
      const at = { x: (rect?.left ?? 0) + 40, y: (rect?.top ?? 0) + 40 };
      // The analyst changed the selection while the read was in flight: the answer is dropped, so it
      // neither replaces the newer selection nor records a stale one for Undo to go back to.
      if (selectionChangedSince(previous, selectedRef.current)) {
        setActionError({ ...at, message: LIT_ANSWER_LATE, tone: "notice" });
        return;
      }
      if (!read.ok) {
        setActionError({ ...at, message: read.message });
        return;
      }
      if (read.lit.nodeIds.length === 0) {
        setActionError({
          ...at,
          message: `Nothing is lit in this window (${UNDATED_NOT_INCLUDED}). The selection is unchanged.`,
          tone: "notice",
        });
        return;
      }
      const present = read.lit.nodeIds.filter((id) => graph.hasNode(id));
      setLit({ window: read.window, nodeIds: new Set(present), previous });
      setSelected(new Set(present));
      onSelectionChange?.(present);
    }
    selectLitRef.current = selectWhatIsLit;

    // The lit selection stands while the selection is exactly what it chose.
    const litStands =
      lit !== null &&
      lit.nodeIds.size === selected.size &&
      Array.from(selected).every((id) => lit.nodeIds.has(id));

    function undoSelectLit(): void {
      if (!lit || !litStands) return;
      const back = lit.previous.filter((id) => graph.hasNode(id));
      setSelected(new Set(back));
      onSelectionChange?.(back);
      setLit(null);
    }

    // The selected nodes, as a view keeps them (ADR-144). A Group Node stands for every member of
    // its group, so choosing one chooses all of them; the stand-in's own id is not a real node and
    // is never sent. Nothing on the case changes.
    function chosenForView(): string[] {
      const chosen = new Set<string>();
      for (const id of selected) {
        const group = foldedViewRef.current?.groups.get(id);
        if (!group) {
          chosen.add(id);
          continue;
        }
        const owner = allGroups.find((c) => c.id === group.communityId);
        for (const member of owner?.members ?? []) chosen.add(member);
      }
      return Array.from(chosen);
    }

    /** The name a view of the selection is offered under: the window's, right after Select what is
     * lit, otherwise how many nodes it holds. */
    function defaultViewName(): string {
      const now = getEventsWindow?.() ?? null;
      if (lit !== null && now !== null && now.validFrom === lit.window.validFrom && now.validTo === lit.window.validTo) {
        return litTabName(lit.window);
      }
      const n = chosenForView().length;
      return `Selection of ${n} node${n === 1 ? "" : "s"}`;
    }

    // Saves the selection as a private view of this case (ADR-144 decisions 1 and 4): the chosen
    // nodes, where they sit now, and the timeline's window. Its threshold is left unset, so it opens
    // at the case's. Answers the view, or `null` with the refusal said, as `refusal` or on the canvas.
    async function saveSelection(name: string): Promise<{ view: CaseView } | { refusal: string }> {
      const nodeIds = chosenForView();
      const layout: Record<string, { x: number; y: number }> = {};
      for (const id of nodeIds) if (graph.hasNode(id)) layout[id] = realPositionOf(id);
      const result = await saveView(apiBaseUrl, bearerToken, investigationId, {
        name,
        nodeIds,
        layout,
        window: getEventsWindow?.() ?? null,
      });
      return result.ok ? { view: result.view } : { refusal: result.message };
    }

    /** The view-reading refusal on the canvas, where the action was asked for. */
    function sayOnCanvas(message: string, tone: "error" | "notice" = "error"): void {
      const rect = containerRef.current?.getBoundingClientRect();
      setActionError({ x: (rect?.left ?? 0) + 40, y: (rect?.top ?? 0) + 40, message, tone });
    }

    /** In a view, an action that would change the case's working set is said, not done. */
    function refusedInLens(): boolean {
      if (!lens) return false;
      sayOnCanvas(LENS_NOTICE, "notice");
      return true;
    }

    /** The bottom bar's top edge, which no menu opens over (ADR-078 Amendment 1); null with no bar. */
    function barTop(): number | null {
      const bar = containerRef.current?.querySelector<HTMLElement>(".selection-bar");
      return bar ? bar.getBoundingClientRect().top : null;
    }

    function selectForMenu(nodeId: string): void {
      if (selected.has(nodeId)) return;
      setSelected(new Set([nodeId]));
      onSelectionChange?.([nodeId]);
    }
    selectForMenuRef.current = selectForMenu;

    // ADR-098 Amendment 7: the selection's items, Group Nodes' members included, for the name of
    // the view *Ask the model about these* saves (a question needs no Document).
    const selectedItemCount = (() => {
      let count = 0;
      for (const id of new Set(Array.from(selected).flatMap((s) => {
        const group = foldedViewRef.current?.groups.get(s);
        if (!group) return [s];
        return allGroups.find((c) => c.id === group.communityId)?.members ?? [];
      }))) {
        if (graph.hasNode(id)) count += 1;
      }
      return count;
    })();

    function focusedNodeWords(id: string): string {
      const data = graph.getNodeAttribute(id, "data") as Node | undefined;
      return focusAnnouncement(data ? nodeLabel(data) : id, data?.type ?? "Group", graph.degree(id));
    }

    async function askAboutSelected(): Promise<void> {
      const n = selectedItemCount;
      const saved = await saveSelection(`Questions on ${n} item${n === 1 ? "" : "s"}`);
      if ("refusal" in saved) {
        sayOnCanvas(saved.refusal);
        return;
      }
      onAskInView?.(saved.view);
    }

    // ADR-097 step 1, ADR-078 Amendment 1: what the bar offers for the selection, which its right-click
    // menu offers too (`selectionMenuItems`), from this one object.
    const selectionBarProps: SelectionBarProps = {
      count: selected.size,
      onExpand: lens
        ? undefined
        : () => {
            const box = containerRef.current?.getBoundingClientRect();
            const [x, y] = box ? [box.width / 2, box.height / 2] : [0, 0];
            // One at a time, each through its own preview and the working set's cap (rule 2).
            void (async () => {
              for (const id of Array.from(selected)) await requestExpansion(id, null, x, y);
            })();
          },
      onSaveView: onViewSaved ? () => setSavingView(true) : undefined,
      onAsk: onAskInView ? () => void askAboutSelected() : undefined,
      litNote: litStands && lit ? litNote(lit.window) : undefined,
      onUndoLit: litStands ? undoSelectLit : undefined,
      onLinksAmong: lens ? undefined : (degree) => void linksAmongOnCanvas(Array.from(selected), degree),
      degree: linksDegree,
      onDegreeChange: setLinksDegree,
      onRemove: lens ? undefined : () => void removeNodeIds(Array.from(selected)),
      onClear: () => {
        setSelected(new Set());
        onSelectionChange?.([]);
      },
    };

    return (
      <div
        ref={containerRef}
        role="application"
        aria-label="Network canvas"
        aria-describedby={canvasDescriptionId}
        tabIndex={0}
        onKeyDown={onKeyDown}
        // The ContextMenu key and Shift+F10 open the canvas's own menu (`opensMenu`); the browser's is
        // not opened over it. A right-click on a node is Sigma's, on its own inner container.
        onContextMenu={(e) => {
          // From the canvas or anything inside it (its menu, where focus is once open); Sigma's own
          // right-click on a node is handled, and prevented, on its inner container.
          if (e.target instanceof Node && containerRef.current?.contains(e.target)) e.preventDefault();
        }}
        onFocus={(e) => {
          // The keyboard-only entry point, moved off Tab's own keydown (see `onKeyDown`'s own
          // comment on why) — reaching this container by any means (Tab, a click, `.focus()`)
          // with no ring yet establishes a one-node ring immediately, so every subsequent
          // documented behaviour (arrows, Enter, `\`) has something to act on without needing an
          // extra keypress first. `e.target === e.currentTarget` matters: React's own `onFocus`
          // bubbles (via `focusin`), so without this guard, focus landing on a *descendant* — the
          // lasso toggle button, a radial-menu item — would also fire this and re-establish a ring
          // an analyst may have deliberately built past a single node already.
          // A selected link is a position too (`\\` and Delete act on it), so it is left as it is.
          if (e.target !== e.currentTarget || selected.size > 0 || selectedEdge !== null) return;
          // The first node that is drawn: a node folded into a Group Node is not on the canvas.
          const first = graph.nodes().find((id) => !isHiddenInGroup(id));
          if (!first) return;
          setSelected(new Set([first]));
          setFocused(first);
          onSelectionChange?.([first]);
        }}
        className={gridOn ? "network-canvas" : "network-canvas network-canvas--no-grid"}
        style={{
          width: "100%",
          height: "100%",
          position: "relative",
        }}
        onPointerDown={(e) => {
          if (!lassoActive) return;
          setLassoPoints([{ x: e.clientX, y: e.clientY }]);
        }}
        onPointerMove={(e) => {
          if (!lassoActive || lassoPoints.length === 0) return;
          setLassoPoints((prev) => [...prev, { x: e.clientX, y: e.clientY }]);
        }}
        onPointerUp={() => {
          if (!lassoActive || lassoPoints.length < 3) {
            setLassoPoints([]);
            return;
          }
          const sigma = sigmaRef.current;
          if (!sigma) return;
          const containerRect = containerRef.current!.getBoundingClientRect();
          const polygon = lassoPoints.map((p) => ({
            x: p.x - containerRect.left,
            y: p.y - containerRect.top,
          }));
          const inside = new Set<string>();
          graph.forEachNode((nodeId, attrs) => {
            if (isHiddenInGroup(nodeId)) return;
            const viewport = sigma.graphToViewport({
              x: attrs.x ?? 0,
              y: attrs.y ?? 0,
            });
            if (pointInPolygon(viewport, polygon)) inside.add(nodeId);
          });
          setSelected(inside);
          onSelectionChange?.(Array.from(inside));
          setLassoPoints([]);
        }}
      >
        {/* ADR-097 step 2 (design review item 12): the canvas's tools, one docked row of labelled
            groups; Show is one segmented control. */}
        {/* Sigma draws here and only here; React renders nothing inside it (see sigmaContainerRef). */}
        <div ref={sigmaContainerRef} className="network-canvas__sigma" style={{ position: "absolute", inset: 0 }} />
        <CanvasToolbarCompact.Provider value={toolbarCompact}>
        <div
          role="toolbar"
          aria-label="Canvas tools"
          id={toolbarId}
          hidden={toolbarHidden}
          className={toolbarCompact ? "canvas-toolbar canvas-toolbar--compact" : "canvas-toolbar"}
          ref={toolbarRef}
        >
          <div role="group" aria-label="Select" className="canvas-toolbar__group">
            <button
              type="button"
              className="icon-btn"
              aria-pressed={lassoActive}
              title="Lasso select"
              onClick={() => setLassoActive((v) => !v)}
            >
              ⬚
            </button>
          </div>
          <div role="group" aria-label="Layout" className="canvas-toolbar__group">
            {/* Ruling 6: the caption is dropped on a narrow toolbar; the group keeps its name. */}
            {!toolbarCompact && <span className="canvas-toolbar__label" aria-hidden="true">Layout</span>}
            <LayoutMenu
              mode={layoutMode}
              onChange={(mode) => {
                layoutChosenRef.current = true;
                layoutModeRef.current = mode;
                setLayoutMode(mode);
                arrangeNowRef.current();
              }}
              bubbleKey={bubbleKey}
              onBubbleKeyChange={(key) => {
                layoutChosenRef.current = true;
                bubbleKeyRef.current = key;
                setBubbleKey(key);
                arrangeNowRef.current();
              }}
              onArrange={() => arrangeNowRef.current()}
            />
          </div>
          {toolbarAfterLayout && <div className="canvas-toolbar__group">{toolbarAfterLayout}</div>}
          <div className="canvas-toolbar__group">
            {!toolbarCompact && <span className="canvas-toolbar__label" aria-hidden="true">Show</span>}
            <div role="group" aria-label="Show" className="segmented canvas-toolbar__show">
              <CommunitiesToggle on={communitiesOn} onToggle={() => setCommunitiesOn((v) => !v)} />
              <button
                type="button"
                className="radial-menu__item"
                aria-pressed={gridOn}
                title={gridOn ? "Hide the grid" : "Show the grid"}
                onClick={toggleGrid}
              >
                Grid
              </button>
              {previousPositions && (
                // `02_GLASS_FRONTEND.md` §3.4: present under reduced motion once something has moved.
                <button
                  type="button"
                  className="radial-menu__item"
                  aria-label="Show previous positions"
                  aria-pressed={showPrevious}
                  title="Mark where each node was before the last arrangement"
                  onClick={() => setShowPrevious((v) => !v)}
                >
                  Previous positions
                </button>
              )}
              {entityTypes !== undefined && (
                <>
                  <LabelsMenu entityTypes={entityTypes} getTypesInView={typesInView} />
                  <IconsMenu entityTypes={entityTypes} getTypesInView={typesInView} />
                </>
              )}
            </div>
            <CommunitiesStatus
              on={communitiesOn}
              groupCount={communities.length}
              foldedCount={collapsed.size}
              onCollapseAll={() => setCollapsed(new Set(communities.map((c) => c.id)))}
              onExpandAll={() => setCollapsed(new Set())}
            />
          </div>
          {/* ADR-115 E6: what last changed in the case, hidden below 1100px (DESIGN.md §5a). v0.6.1 glass-rows (the
              owner's ruling 1, the toolbar one row): it takes only the room the row has left, ellipsised, so it never
              wraps the row; it was inside View, where its whole width pushed View to a second row. */}
          {lastChange && <span className="canvas-toolbar__note canvas-toolbar__last-change" title={lastChange}>{lastChange}</span>}
          <div role="group" aria-label="View" className="canvas-toolbar__group canvas-toolbar__group--end">
            <ViewActions
              nodeCount={graph.order}
              onClearAll={lens ? undefined : () => void removeNodeIds(graph.nodes())}
              selectedLink={selectedEdge !== null}
              hiddenLinkCount={hiddenEdges.size}
              onHideLink={hideSelectedLink}
              onShowHiddenLinks={() => setHiddenEdges(new Set())}
              onAddFiles={bearerToken && investigationId && !lens ? () => setAddingFiles({}) : undefined}
              onLinksAmongAll={bearerToken && investigationId && !lens ? () => void linksAmongOnCanvas(null) : undefined}
            />
            {/* ADR-115 E4: the right panel's toggle, docked or overlaid (DESIGN.md §5a). */}
            <DetailsToggle />
            {toolbarEnd}
          </div>
        </div>
        </CanvasToolbarCompact.Provider>
        {lassoActive && lassoPoints.length > 1 && (
          <svg
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              zIndex: 9,
            }}
          >
            <polyline
              points={lassoPoints.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke="var(--brass)"
              strokeWidth={1.5}
              strokeDasharray="4 2"
            />
          </svg>
        )}
        {radialMenu && (
          <RadialMenu
            x={radialMenu.x}
            y={radialMenu.y}
            layout={radialMenu.layout}
            title={
              // ADR-078 Amendment 1: what the menu applies to, "2 selected" or the item's name.
              selected.size > 1 && selected.has(radialMenu.nodeId)
                ? `${selected.size.toLocaleString("en-GB")} selected`
                : graph.hasNode(radialMenu.nodeId)
                  ? nodeLabel(graph.getNodeAttribute(radialMenu.nodeId, "data"))
                  : undefined
            }
            items={radialMenuItems(radialMenu.nodeId)}
            keepAbove={barTop}
            onClose={() => setRadialMenu(null)}
          />
        )}
        {linkMenu && graph.hasEdge(linkMenu.edgeId) && (
          <RadialMenu
            x={linkMenu.x}
            y={linkMenu.y}
            layout={linkMenu.layout}
            title={(() => {
              const edge = graph.getEdgeAttribute(linkMenu.edgeId, "data");
              const end = (id: string) =>
                graph.hasNode(id) ? nodeLabel(graph.getNodeAttribute(id, "data")) : id;
              return linkMenuTitle(linkTypeName(edge.type, edgeTypesRef.current), end(edge.source), end(edge.target));
            })()}
            items={linkMenuEntries(linkMenu.edgeId, linkMenu.x, linkMenu.y)}
            keepAbove={barTop}
            onClose={() => {
              setLinkMenu(null);
              returnFocusToCanvas();
            }}
          />
        )}
        {reasonPrompt && (
          <ReasonPrompt
            x={reasonPrompt.x}
            y={reasonPrompt.y}
            title={reasonPrompt.title}
            confirmLabel={reasonPrompt.confirmLabel}
            why={reasonPrompt.why}
            onSubmit={(reason) => {
              const run = reasonPrompt.run;
              setReasonPrompt(null);
              returnFocusToCanvas();
              run(reason);
            }}
            onCancel={() => {
              setReasonPrompt(null);
              returnFocusToCanvas();
            }}
          />
        )}
        {clusterExplain && (
          <ClusterExplainOverlay
            x={clusterExplain.x}
            y={clusterExplain.y}
            explanation={clusterExplain.explanation}
            graph={graph}
            onClose={() => setClusterExplain(null)}
          />
        )}
        {showPrevious && previousPositions && (
          <PreviousPositionsOverlay
            sigmaRef={sigmaRef}
            marks={previousPositions}
            currentOf={(id) =>
              graph.hasNode(id) && !isHiddenInGroup(id)
                ? { x: graph.getNodeAttribute(id, "x") ?? 0, y: graph.getNodeAttribute(id, "y") ?? 0 }
                : null
            }
          />
        )}
        {communityHulls && communityHulls.size > 0 && (
          <CommunityHullOverlay sigmaRef={sigmaRef} hulls={communityHulls} />
        )}
        {pathResult && (
          <PathfinderOverlay
            x={pathResult.x}
            y={pathResult.y}
            paths={pathResult.paths}
            activeIndex={pathResult.activeIndex}
            onCycle={cyclePathfinderResult}
            onClose={dismissPathfinderResult}
          />
        )}
        {pathError && (
          <PathfinderErrorOverlay
            x={pathError.x}
            y={pathError.y}
            message={pathError.message}
            onClose={dismissPathError}
          />
        )}
        {degreeMarks && degreeMarks.size > 0 && (
          <DegreeMarkOverlay
            sigmaRef={sigmaRef}
            degrees={degreeMarks}
            positionOf={(nodeId) => {
              const sigma = sigmaRef.current;
              if (!sigma || !graph.hasNode(nodeId) || isHiddenInGroup(nodeId)) return null;
              return sigma.graphToViewport({
                x: graph.getNodeAttribute(nodeId, "x") ?? 0,
                y: graph.getNodeAttribute(nodeId, "y") ?? 0,
              });
            }}
          />
        )}
        {judgementCounts && judgementCounts.size > 0 && (
          <JudgementBadgeOverlay
            sigmaRef={sigmaRef}
            counts={judgementCounts}
            positionOf={(nodeId) => {
              const sigma = sigmaRef.current;
              if (!sigma || !graph.hasNode(nodeId) || isHiddenInGroup(nodeId)) return null;
              return sigma.graphToViewport({
                x: graph.getNodeAttribute(nodeId, "x") ?? 0,
                y: graph.getNodeAttribute(nodeId, "y") ?? 0,
              });
            }}
          />
        )}
        {alertBadges && alertBadges.size > 0 && (
          <AlertBadgeOverlay
            sigmaRef={sigmaRef}
            badges={alertBadges}
            positionOf={(nodeId) => {
              const sigma = sigmaRef.current;
              if (!sigma || !graph.hasNode(nodeId) || isHiddenInGroup(nodeId)) return null;
              return sigma.graphToViewport({
                x: graph.getNodeAttribute(nodeId, "x") ?? 0,
                y: graph.getNodeAttribute(nodeId, "y") ?? 0,
              });
            }}
          />
        )}
        {communitiesOn && (
          <CommunityBoxOverlay
            sigmaRef={sigmaRef}
            getBoxes={() => currentBoxesRef.current()}
            onFold={foldGroup}
          />
        )}
        {layoutMode === "bubbles" && (
          <BubbleOverlay
            sigmaRef={sigmaRef}
            getBubbles={() =>
              (bubbleGroupsRef.current ?? []).flatMap((group): Bubble[] => {
                const points = group.ids
                  .filter((id) => graph.hasNode(id))
                  .map((id) => ({ x: graph.getNodeAttribute(id, "x") ?? 0, y: graph.getNodeAttribute(id, "y") ?? 0 }));
                if (points.length === 0) return [];
                const circle = enclosingCircle(points, 20);
                return [{ id: group.id, label: group.label, count: group.count, ...circle }];
              })
            }
          />
        )}
        {/* GDS remediation plan A2 (WCAG 4.1.3): the node keyboard focus is on, said as focus moves —
            its name as drawn, its type and its links on the canvas — in a polite live region, so a
            screen reader hears where it is while the focus stays on the canvas. */}
        <span
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="visually-hidden"
          data-testid="canvas-focus-announcement"
        >
          {focused && graph.hasNode(focused) ? focusedNodeWords(focused) : ""}
        </span>
        {/* ADR-115 E4: what the canvas holds selected, read with its name (the reference's label). */}
        <span id={canvasDescriptionId} className="visually-hidden">
          {selected.size > 0
            ? `Selection of ${selected.size.toLocaleString("en-GB")}. Arrow keys move between nodes, Escape clears.`
            : "Nothing selected. Arrow keys select nodes."}
        </span>
        {/* ADR-097 step 1: the selection's one count, and what can be done to all of it. */}
        <SelectionBar {...selectionBarProps} />
        {savingView && selected.size > 0 && (
          <div className="save-view-anchor">
            <SaveViewForm
              count={chosenForView().length}
              defaultName={defaultViewName()}
              onCancel={() => {
                setSavingView(false);
                containerRef.current?.focus();
              }}
              onSave={async (name) => {
                const saved = await saveSelection(name);
                if ("refusal" in saved) return saved.refusal;
                setSavingView(false);
                onViewSaved?.(saved.view);
                return null;
              }}
            />
          </div>
        )}
        {/* ADR-097 step 2: the zoom cluster and the legend, after the view's own controls in Tab order. */}
        {hoverLink &&
          (() => {
            const said = linkHoverText(graph, hoverLink.key, edgeTypesRef.current);
            return said ? (
              <div role="tooltip" className="link-tooltip" style={{ left: hoverLink.x + 12, top: hoverLink.y + 12 }}>
                <span className="link-tooltip__type">{said.type}</span>
                <span>{said.count}</span>
              </div>
            ) : null;
          })()}
        <div
          className="canvas-corner"
          style={
            toolbarHidden
              ? ({ "--canvas-toolbar-height": "0px" } as CSSProperties)
              : toolbarHeight
                ? ({ "--canvas-toolbar-height": `${toolbarHeight}px` } as CSSProperties)
                : undefined
          }
        >
          <CanvasLegend
            types={legendTypes}
            links={legendLinks}
            valueIcons={legendValueIcons}
            onToggleLink={toggleLinkType}
            strength={strengthLegend}
            edgeTypes={edgeTypes}
          />
          <ZoomControls onZoomIn={() => zoomBy("in")} onZoomOut={() => zoomBy("out")} onFit={fitToView} percent={zoomPercent} />
        </div>
        {addingFiles && !lens && bearerToken && investigationId && (
          <div style={{ position: "absolute", zIndex: 20, top: "var(--sp-40)", right: "var(--sp-8)" }}>
            <AddFiles
              apiBaseUrl={apiBaseUrl}
              bearerToken={bearerToken}
              investigationId={investigationId}
              holder={addingFiles.holder}
              onDelta={(delta) => store.getState().applyDelta(delta as WorkingSetDelta)}
              onClose={() => setAddingFiles(null)}
            />
          </div>
        )}
        {actionError && (
          <ActionErrorOverlay
            x={actionError.x}
            y={actionError.y}
            message={actionError.message}
            tone={actionError.tone}
            onClose={dismissActionError}
          />
        )}
        {capRefusal && graph.hasNode(capRefusal.nodeId) && (
          <CapRefusalPrompt
            x={capRefusal.x}
            y={capRefusal.y}
            refused={capRefusal.refused}
            options={capRefusal.options}
            subject={graph.hasNode(capRefusal.nodeId) ? nodeLabel(graph.getNodeAttribute(capRefusal.nodeId, "data")) : undefined}
            edgeTypes={edgeTypesRef.current}
            onChooseType={(edgeType) => {
              const { nodeId, x, y, depth } = capRefusal;
              setCapRefusal(null);
              // The node removed since the refusal: expanding it would draw its neighbours back.
              if (graph.hasNode(nodeId)) void expandNode(nodeId, edgeType, x, y, depth);
            }}
            onSaveSmallerView={
              onSaveSmallerView
                ? () => {
                    const { nodeId, refused } = capRefusal;
                    setCapRefusal(null);
                    onSaveSmallerView(refused, graph.hasNode(nodeId) ? nodeLabel(graph.getNodeAttribute(nodeId, "data")) : undefined);
                  }
                : undefined
            }
            onRunAsBatch={
              onRunExpansionAsBatch
                ? () => {
                    const { nodeId, edgeType, depth, refused } = capRefusal;
                    setCapRefusal(null);
                    if (graph.hasNode(nodeId)) onRunExpansionAsBatch({ nodeId, edgeType, depth, refused });
                  }
                : undefined
            }
            onCancel={() => setCapRefusal(null)}
          />
        )}
        {pendingExpansion && (
          <LargeExpansionPrompt
            x={pendingExpansion.x}
            y={pendingExpansion.y}
            wouldAdd={pendingExpansion.wouldAdd}
            options={pendingExpansion.options}
            subject={
              graph.hasNode(pendingExpansion.nodeId)
                ? nodeLabel(graph.getNodeAttribute(pendingExpansion.nodeId, "data"))
                : undefined
            }
            relationship={pendingExpansion.edgeType}
            edgeTypes={edgeTypesRef.current}
            onChooseType={(edgeType) => {
              const { nodeId, x, y, depth } = pendingExpansion;
              setPendingExpansion(null);
              void expandNode(nodeId, edgeType, x, y, depth);
            }}
            onChooseAll={() => {
              const { nodeId, edgeType, x, y, depth } = pendingExpansion;
              setPendingExpansion(null);
              void expandNode(nodeId, edgeType, x, y, depth);
            }}
            onCancel={() => setPendingExpansion(null)}
          />
        )}
      </div>
    );
  },
);
