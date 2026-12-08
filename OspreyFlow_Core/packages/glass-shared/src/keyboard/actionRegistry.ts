/**
 * This registry's own resolution of a disclosed gap on
 * `keyboard.spec.ts`: that walkthrough was a hardcoded sequence with no auto-discovery, so a new
 * action with no case added was invisible to it — the stage assigned to build the stronger,
 * machine-checked fix, once the second keyboard-driven surface (the Dossier) made rule 13 alone
 * no longer defensible (`GlassCanvas.tsx` already had four actions no existing test covered,
 * checked directly, before this stage added anything).
 *
 * Each keyboard-driven surface exports a plain list of its own action ids, declared via
 * `defineActionRegistry` below; a `test()` that actually proves one calls `registerCovered(name,
 * id)` at the point it does so — call-site registration, not title-regex matching against test
 * names, which is brittle to a rename. A final assertion in that surface's own spec file checks
 * every registered id was covered, failing with the exact missing ids rather than passing
 * silently.
 *
 * **Only the declarations are here.** `registerCovered` and `assertAllCovered` are in
 * `apps/provedActions.ts`, test-side, which keeps a run's proofs on disk so that they outlive a
 * replaced Playwright worker (CO3e, 27 November 2026). It needs `node:fs`, and this package goes
 * into the browser bundle.
 *
 * **Namespaced per registry, not one flat `Set<string>` — Phase 7 Stage 4's own fix.** A third
 * registry (`QUERY_BUILDER_ACTIONS`) exposed a gap the first two (`CANVAS_ACTIONS`,
 * `METRICS_PANEL_ACTIONS`) never had to answer: nothing stopped a `registerCovered` call in one
 * surface's spec file from satisfying a *different* surface's `assertAllCovered`, if their id
 * strings ever collided — the two existing files avoided it only because `CANVAS_ACTIONS` and
 * `METRICS_PANEL_ACTIONS` happen not to share a string, not because anything enforced it. Keeping
 * proofs by registry name closes that by construction: a call for the wrong registry can never
 * satisfy this one's assertion, regardless of what `playwright.config.ts` does with workers.
 *
 * **`defineActionRegistry` self-registers into `ALL_REGISTRIES`** so `registryCoverage.test.ts`
 * (a Vitest test, not a Playwright spec — see its own header) can enumerate every declared
 * registry by statically importing this module, and fail when one has no `assertAllCovered` call
 * reaching it anywhere under `apps/workspace/keyboard/*.spec.ts` — the gap a purely runtime check
 * cannot close, since nothing forces a *test* asserting a registry's own coverage to exist merely
 * because the registry itself does.
 *
 * This paragraph named `check-registry-coverage.mjs`, "a plain Node script", until 25 September
 * 2026. **No such file has ever existed** — the mechanism it describes is real and is the Vitest
 * test above. Corrected rather than left, because a citation to a file that is not there reads as
 * a guarantee and is the exact failure `CLAUDE.md` rule 12 names. It is the second such citation
 * found the same day; `apps/workspace/Dockerfile` carried the other.
 */

export interface ActionRegistry {
  readonly name: string;
  readonly actions: readonly string[];
}

export const ALL_REGISTRIES: ActionRegistry[] = [];

export function defineActionRegistry<const T extends readonly string[]>(
  name: string,
  actions: T,
): T {
  ALL_REGISTRIES.push({ name, actions });
  return actions;
}

/**
 * `GlassCanvas.tsx`'s own keyboard-reachable actions. Panning, zooming and lassoing with the pointer are deliberately absent — the
 * pointer's gestures, which `keyboard.spec.ts`'s own header comment already names as having no keyboard equivalent in
 * `02_GLASS_FRONTEND.md` §6's own text, the same exemption this registry inherits rather than re-litigates;
 * zoom by keyboard is registered (`zoom-in-and-out-by-keyboard`), and so is fitting to the view (corrected by slice GG2e2, 29 November
 * 2026: this said that pan, zoom and lasso were deliberately absent, which read as if zooming were exempt). There is no `overlay-dismiss-edge-inspection`: the hover
 * overlay it would dismiss was taken off the canvas by ADR-064 decision 3 and removed by its Amendment 1; a link's details are in the
 * Inspector, which `L` reaches.
 */
export const CANVAS_ACTIONS = defineActionRegistry("CANVAS_ACTIONS", [
  "zoom-in-and-out-by-keyboard",
  "fit-to-view-by-keyboard",
  "legend-folds-by-keyboard",
  "legend-leaves-out-a-link-type-by-keyboard",
  "legend-moves-by-keyboard",
  "show-previous-positions-by-keyboard",
  "grid-toggles-by-keyboard",
  "show-links-among-all-by-keyboard",
  "move-the-selection-with-shift-and-arrows",
  "focus-establishes-ring",
  "tab-leaves-the-canvas",
  "ctrl-arrow-cycles-ring",
  // Round 12d: `Ctrl`/`Cmd`+`Shift`+Arrow walks *every* node in the working set, adjacency or
  // not. Distinct from `ctrl-arrow-cycles-ring` (which cycles the selection) and from
  // `arrow-walk-forward`/`backward` (which follow edges): without it there was no keyboard route
  // to a two-node selection over two non-adjacent nodes, so `menu-item-explain-cluster` and
  // `menu-item-find-paths` — both gated on `selected.size === 2` — were mouse-only in practice
  // while this registry recorded them as covered. `CLAUDE.md` rule 13.
  "ctrl-shift-arrow-walks-every-node",
  "arrow-walk-forward",
  "arrow-walk-backward",
  // GDS remediation plan A2: the focused node's name, type and links said in a live region.
  "focused-node-is-announced",
  "space-toggle-ring-membership",
  "enter-expand",
  "backslash-open-menu",
  "menu-item-expand-by-edge-type",
  // `menu-item-manual-link` went to the board as *Same as…* (C-2309).
  "menu-item-manual-split",
  "menu-item-explain-cluster",
  "menu-item-view-messages",
  // Owner ruling R7 (TENTATIVE, 27 September 2026) — step one of two-step retraction. Offered on
  // every node, so it is the *last* item in the list on any node and the keyboard walkthrough
  // reaches it by `End` rather than by counting Tabs, which would otherwise have to change every
  // time an edge type is added to the fixture.
  "menu-item-mark-for-suppression",
  // ADR-105 Amendment 1: Set picture… on an entity a picture may depict, handing over to the
  // Inspector's Picture part.
  "menu-item-set-picture",
  "overlay-dismiss-cluster-explain",
  // The pathfinder — the keyboard-walkthrough's own entry drew
  // the line this follows: a further canvas radial-menu item extends this registry rather than
  // getting its own, the same shape `menu-item-manual-split`/`explain-cluster` already are.
  "menu-item-find-paths",
  // FC4 (the conductor's ruling C-2135): Provenance in an item's menu opens the item's Provenance page (the GOV.UK live graph's LF0).
  "menu-item-provenance",
  "path-selector-cycles-highlighted-path",
  "overlay-dismiss-pathfinder-result",
  // A failed `/v1/paths` call is a distinguishable state from a completed zero-result search
  // (`GlassCanvas.tsx`'s own `pathError`/`pathResult` split) — its own dismiss action, proven the
  // same way `overlay-dismiss-pathfinder-result` already is.
  "overlay-dismiss-pathfinder-error",
  // `expandNode`/`manualAssertion`/`explainCluster` used to drop a failed call silently — fixed
  // to a shared `ActionErrorOverlay`, one dismiss action for all three
  // (`ActionErrorOverlay.tsx`'s own doc comment has the reasoning for why one overlay, not three).
  // Proven via manual link/split, the priority fix (a failed write, not a failed read) — and via
  // expand and explain-cluster too, since each reaches the same overlay through a different
  // existing keyboard action.
  "overlay-dismiss-action-error",
  // 3 October 2026 (ADR-062, ADR-063, ADR-060 Amendment 1, ADR-064): the view can be tidied and a
  // link can be selected. Each was added without a keyboard route proven until the keyboard suite
  // was run against it, which is what these entries and their test cases close.
  "delete-removes-selected-nodes",
  "clear-view-by-keyboard",
  // The owner's look at the Preview, 6 December 2026, 17:08, item 4: the GOV.UK live graph's toolbar on one row, its less-used tools
  // (Grid, Show previous positions, Show links among the view, Export the chart, Clear the graph) under More, opened by Enter and
  // closed by Escape with the focus back on it (`keyboard/live-graph.spec.ts` LA8).
  "open-and-close-the-toolbars-more-by-keyboard",
  // FC1 (the owner's R96, the conductor's ruling C-0154, 7 December 2026): a case has no saved views; the
  // selection is taken off the case by Remove from the case, from the selection bar (reached by Tab like
  // Clear) and from a selected node's menu. ADR-144 decision 4's Save as a view went with them.
  "remove-selected-from-the-case-from-the-selection-bar",
  "remove-selected-from-the-case-from-a-selected-nodes-menu",
  // ADR-078 Amendment 1 (the owner's Part C, 13 November 2026): the menu is the selection's, opened by the
  // ContextMenu key and Shift+F10 as by `\`, moved through by the arrows, Home and End, offering the bar's
  // actions in its words, and folding the link types with no links into a line that opens in place.
  "menu-opens-on-the-context-menu-key",
  "menu-opens-on-shift-f10",
  "menu-arrows-home-and-end-move-through-it",
  "menu-offers-the-selections-actions-in-the-bars-words",
  "menu-folds-types-with-no-links-and-opens-them-in-place",
  // FC9 (R94 (2)): the item's own entries to a board, to a holder of Submit data (the GOV.UK live graph).
  "menu-item-add-to-a-board",
  "menu-item-attach-evidence",
  "undo-select-what-is-lit-from-the-selections-menu",
  // 26 October 2026 (ADR-128 decision 2, B3): a window set by Set exact dates lights part of the
  // canvas; Select what is lit replaces the selection with it, Remove from the case then takes
  // only that slice off (FC1), and one undo gives the earlier selection back.
  "select-what-is-lit-then-remove-from-the-case-by-keyboard",
  "undo-select-what-is-lit-by-keyboard",
  "layout-menu-chooses-layout",
  "layout-menu-chooses-force-directed-tree",
  "layout-menu-chooses-clustered-bubbles-and-what-they-group-by",
  "l-steps-through-the-focused-nodes-links",
  "delete-hides-selected-link",
  "show-hidden-links-by-keyboard",
  "overlay-dismiss-large-expansion",
  // ADR-077: an expansion that adds nothing says so, and the message is dismissed by Escape.
  "expand-with-nothing-new-says-so",
  // ADR-079: the Icons control is reached by Tab and a drawing chosen with the arrow keys, and a
  // picture can be given from a file.
  "icons-menu-by-keyboard",
  "icon-picture-from-file",
  // ADR-128 Decision 4 (B7): an icon chosen by a property's value is drawn for its value, the legend
  // names what it means, and the analyst's own choice for the type takes over from it.
  "legend-says-which-value-icon-means-what-by-keyboard",
  "large-expansion-add-all-by-keyboard",
  // 3 October 2026 (ADR-066): Communities groups the nodes in view and folds a group into one node.
  // Every way of doing it with the mouse has a keyboard route, each proved by its own case.
  "communities-button-by-keyboard",
  "g-folds-and-opens-the-focused-nodes-group",
  "box-fold-button-by-keyboard",
  "collapse-all-and-expand-all-by-keyboard",
  // 3 October 2026 (ADR-076): the analyst chooses which property names each type of node. The button
  // and the pickers it opens are native controls, but whether Tab reaches them, an arrow key chooses,
  // and the label on the canvas then changes is exactly what the suite exists to prove.
  "labels-menu-by-keyboard",
  // v0.6.1 glass-rows A (ADR-145 Amendment 19 decision 5): Match strictness in the canvas toolbar, a button
  // opening the same slider, which an arrow key moves and Escape closes.
  "match-strictness-by-keyboard",
  // v0.6.1 glass-rows C (Amendment 19 decision 6): Hide toolbar and Show toolbar, focus moving between them, and
  // T on the focused canvas doing the same (the owner's ruling of 16 November 2026).
  "hide-and-show-the-toolbar-by-keyboard",
  "t-on-the-canvas-hides-and-shows-the-toolbar",
  "an-expansion-leaves-the-view-and-the-settled-nodes-where-they-were",
] as const);

/**
 * `metrics/MetricsPanel.tsx`'s own keyboard-reachable actions — Phase 7 Stage 3, a second and
 * separate keyboard-driven surface from `GlassCanvas`'s own `CANVAS_ACTIONS`
 * (`keyboard/metrics-panel-harness.tsx`'s own docstring has the full reasoning for why this is a
 * new list rather than an addition to that one). The metric selector, compare toggle and hull
 * toggle are deliberately absent: each is a plain `Select`/`Toggle` with no custom key handling of
 * its own, the same "a native control needs no proving test case" exemption
 * `resolution/ThresholdControl.tsx`'s own docstring already establishes for its `<input
 * type="range">` — only "select a row" is real, canvas-touching application logic (a camera pan
 * via `GlassCanvasHandle.focusOnNode`), which is why it alone is listed here.
 */
export const METRICS_PANEL_ACTIONS = defineActionRegistry("METRICS_PANEL_ACTIONS", [
  "ranking-opens-loaded-and-folds-by-keyboard",
  "row-select-and-centre",
  "filter-section-sets-a-strength-floor-by-keyboard",
  "filter-section-dims-below-a-metric-value-by-keyboard",
  // ADR-139 decisions 6 and 7: the two new filter metrics, and the legend's strength part.
  "filter-section-dims-below-connection-strength-by-keyboard",
  "filter-section-dims-below-shared-attribute-rarity-by-keyboard",
  "legend-lists-the-strength-influencers-by-keyboard",
  // ADR-139 Amendment 2: the legend's composition indicator.
  "legend-shows-the-composition-by-keyboard",
] as const);

/**
 * The visual query builder's own keyboard-reachable actions — Phase 7 Stage 4, the third
 * keyboard-driven surface (`01_DOMAIN_MODEL.md` §8.1 / `06_DECISIONS.md` ADR-030's own analyst
 * -facing surface). `pin-node-from-search` and `second-root-needs-pinning-announced` are the two
 * actions proving ADR-030's own "explained at the point of drawing" standard end to end by
 * keyboard: pinning a second root is reachable without a mouse, and the live "needs pinning" cue
 * is announced to a screen reader the moment it appears, not only rendered visually. Canvas
 * pan/zoom/drag-to-place has no keyboard equivalent for the same disclosed reason `CANVAS_ACTIONS`
 * already gives its own pan/zoom/lasso — placing a node by keyboard goes through the ontology
 * palette's own list, not a drag gesture. Reaching the entity-type `Select`/search `Combobox` by
 * Tab is not itself listed — a native form control's own Tab-reachability is the browser's
 * guarantee, not this codebase's, the same exemption `MetricsPanel`'s own selects already
 * established; only what happens *after* a control is reached (a real state mutation, a real
 * network call) needs a case here.
 */
export const QUERY_BUILDER_ACTIONS = defineActionRegistry("QUERY_BUILDER_ACTIONS", [
  "palette-add-variable-node",
  "pin-node-from-search",
  "second-root-needs-pinning-announced",
  "delete-focused-pattern-element",
  "run-preview",
  "submit-run",
  "save-pattern",
  "load-saved-pattern",
  // ADR-096: the panel's parts fold; a folded one opens by Enter on its header.
  "open-a-folded-part-by-keyboard",
  // ADR-121: a value field on a node adds a condition (equality on an indexed property) that
  // Preview and Run send, and its own control removes it.
  "add-condition-to-pattern-node",
  "remove-condition-from-pattern-node",
  // ADR-129 decision 2: a question typed in the Ask to search box (and asked by Enter) draws the
  // model's proposed pattern in the builder, with its count, before anything runs.
  "ask-to-search-propose-pattern",
  // A proposal replaces the pattern drawn; one press restores it.
  "restore-the-previous-pattern-after-ask",
  // ADR-135 decision 5: the model engine is reached and changed by keyboard, and the engine chosen
  // is the one the request names.
  "choose-the-ask-to-search-engine-by-keyboard",
] as const);

/**
 * Hotlists and monitors (the alert inbox went in L2.10) — Phase 7 Stage 6c Part 2, the fourth keyboard-driven surface
 * (`keyboard/watch-panels-harness.tsx`'s own docstring has the reasoning for a separate
 * harness/spec pair). Every native `Input`/`Select`'s own Tab-reachability needs no case here, the
 * same exemption `QUERY_BUILDER_ACTIONS`'s own docstring already establishes — only an action with
 * real state mutation or a real network call does: creating a hotlist or a monitor, and opening an
 * inbox alert at its own address (ADR-146 decision 6, L2.9: a real callback out of the component,
 * not only a local state flip; it replaced the jump into a case of its own).
 */
export const WATCH_PANEL_ACTIONS = defineActionRegistry("WATCH_PANEL_ACTIONS", [
  "submit-create-hotlist",
  // ADR-133 ruling 3: whom a hotlist's alerts reach, chosen for a new one and changed on an old one.
  "choose-a-new-hotlists-audience-by-keyboard",
  "change-a-hotlists-audience-by-keyboard",
  "submit-create-monitor",
  // ADR-146 decisions 4 and 7 (L2.10): a watch's own schedule, and what the Glass makes; the inbox's
  // own action went with it.
  "set-a-watched-patterns-schedule-by-keyboard",
  "watch-for-an-entity-by-keyboard",
  "save-a-pattern-as-a-watch-by-keyboard",
  "raise-an-alert-by-keyboard",
] as const);

/**
 * The Judgements tab's own keyboard-reachable actions — Phase 8 Stage 4c, the fifth
 * keyboard-driven surface (`keyboard/assessment-panel-harness.tsx`'s own docstring has the
 * reasoning for a separate harness/spec pair, the same shape `WATCH_PANEL_ACTIONS` already
 * establishes for the fourth). Every native `Input`/`Select`'s own Tab-reachability needs no case
 * here — only an action with real state mutation or a real network call, or a real
 * canvas-touching effect, does: saving a judgement, a gap or an assumption; selecting a judgement
 * row to highlight its own evidence (`GlassCanvasHandle.highlightNodes`, a real effect on the
 * canvas, the same class of action `METRICS_PANEL_ACTIONS`'s own `row-select-and-centre` already
 * is for `focusOnNode`).
 */
export const ASSESSMENT_PANEL_ACTIONS = defineActionRegistry("ASSESSMENT_PANEL_ACTIONS", [
  "submit-save-judgement",
  "submit-save-gap",
  "submit-save-assumption",
  "judgement-row-select-highlights-evidence",
] as const);

/**
 * The export drawer's own keyboard-reachable actions — Phase 8 Stage 4e, the sixth
 * keyboard-driven surface (`keyboard/export-panel-harness.tsx`'s own docstring has the reasoning
 * for a separate harness/spec pair, the same shape `ASSESSMENT_PANEL_ACTIONS` already establishes
 * for the fifth). The artefact-kind `Select` needs no case here, the same native-control exemption
 * every other registry above already establishes — only a real network call does: submitting an
 * export that succeeds outright, and submitting one that is first blocked (`consult_originator`),
 * then re-submitted with both override fields filled.
 *
 * `export-produces-a-downloadable-artefact` — Phase 8 Stage 4h: a successful submit now also
 * triggers a real file download (`ExportPanel.tsx`'s own `downloadArtefact`); proven via the
 * subgraph shape (fully real in the harness, no fake renderer needed, unlike chart) by observing
 * Playwright's own `page.waitForEvent("download")` fire with the artefact's own filename.
 */
export const EXPORT_PANEL_ACTIONS = defineActionRegistry("EXPORT_PANEL_ACTIONS", [
  "submit-export-succeeds",
  "submit-export-after-override",
  "export-produces-a-downloadable-artefact",
] as const);

/**
 * The timeline's own playback and cross-case-overlay controls — Phase 8 Stage 4f, the seventh
 * keyboard-driven surface (`keyboard/timeline-playback-harness.tsx`'s own docstring has the
 * reasoning for a separate harness/spec pair, the same shape every registry above already
 * establishes). The speed `Select` and the cross-case-scope `Input` need no case here of their
 * own, the same native-control exemption every other registry above already establishes — only an
 * action with a real timed effect or a real network call does: pressing Play actually advances the
 * playback clock forward (proven by observing the reported fraction change, not just that the
 * button's own `aria-pressed` flips), and entering a second investigation's own id triggers the
 * real cross-case histogram fetch and renders the second track.
 */
export const TIMELINE_PLAYBACK_ACTIONS = defineActionRegistry("TIMELINE_PLAYBACK_ACTIONS", [
  "timeline-mode-switch-by-keyboard",
  "toggle-playback-advances-the-clock",
  "set-exact-dates-reveals-the-date-boxes",
  "overlay-another-case-reveals-its-box",
  "cross-case-overlay-loads-second-track",
  "no-dated-events-says-so-and-offers-no-brush-or-playback",
  // ADR-130 decision 2: the weekly view's "Choose cells" control, the keyboard route to what a drag
  // across the grid chooses. Proven by the map's request body and the ids the canvas dims.
  "choose-the-weekend-by-keyboard",
  // ADR-130 Amendment 1: the day checkboxes and the hour boxes, each proven by the map's request.
  "tick-a-day-by-keyboard-sends-its-cells",
  "set-the-hours-by-keyboard-sends-them",
] as const);

/**
 * The sign-in screen's own keyboard-reachable action — `06_DECISIONS.md` ADR-050, the eighth
 * keyboard-driven surface (`keyboard/sign-in-harness.tsx`'s own docstring has the reasoning for a
 * separate harness/spec pair, the same shape every registry above already establishes). One action,
 * not the native button's own Tab-reachability (free, the browser's guarantee, the same exemption
 * every other registry already draws): activating "Sign in" triggers a real `oidc-client-ts`
 * `signinRedirect()` — a real OIDC discovery fetch followed by a real top-level navigation to the
 * identity provider's authorization endpoint with the right `client_id`/`response_type`/PKCE
 * challenge, not a mocked callback.
 */
export const SIGN_IN_ACTIONS = defineActionRegistry("SIGN_IN_ACTIONS", [
  "submit-sign-in",
  // ADR-115 E2: the welcome page.
  "continue-with-organisation-sign-in",
  // ADR-115 Amendment 5: the same button, named by the provider's label.
  "continue-with-the-organisations-named-provider",
  // ADR-114 Amendment 33 decision 4: beside the organisation's sign-in, the deployment's own
  // accounts (the first administrator's among them) sign in without the provider hint.
  "sign-in-with-an-account-beside-the-organisation",
  "switch-the-welcome-theme",
] as const);

/**
 * The Inspector's Notes section for a selected link (ADR-075) — a keyboard-driven surface of its
 * own (`keyboard/link-notes-harness.tsx`). Each action changes stored state through a real network
 * call, so each needs a case; a native textarea's own Tab-reachability does not (the exemption the
 * registries above already state). Entries are the ways a note is written, changed or dropped
 * without a mouse, including the two that must not change anything.
 */
export const LINK_NOTES_ACTIONS = defineActionRegistry("LINK_NOTES_ACTIONS", [
  "ctrl-enter-adds-a-note",
  "add-note-button-by-keyboard",
  "edit-own-note-and-save-by-keyboard",
  "escape-cancels-an-edit-and-returns-focus",
  "delete-own-note-by-keyboard-after-confirming",
  "cancel-a-delete-by-keyboard",
] as const);

/**
 * The right-click menu on a link (ADR-080), reached without a mouse: `L` selects a focused node's
 * link and `\` opens the menu for it (`keyboard/link-menu.spec.ts`, on the `?fixture=same-as`
 * harness). Each entry either changes the view or writes with the analyst's name and a reason, so
 * each needs a case that activates it; the two ways a reason is *not* accepted are cases too.
 */
export const LINK_MENU_ACTIONS = defineActionRegistry("LINK_MENU_ACTIONS", [
  "backslash-opens-the-menu-of-a-selected-same-as-link",
  // ADR-078 Amendment 1: the ContextMenu key and Shift+F10 open it too.
  "context-menu-key-and-shift-f10-open-a-selected-links-menu",
  "collapse-folds-the-matched-nodes-into-one",
  "group-node-menu-expands-the-group",
  "confirm-asks-why-and-sends-the-reason",
  "mark-not-same-asks-why-and-sends-the-reason",
  "reason-is-required-before-confirming",
  "escape-cancels-the-reason-box-and-sends-nothing",
  "explain-this-link-shows-the-cluster",
  "hide-link-from-the-menu",
  "add-a-note-hands-over-to-the-inspector",
  "other-links-offer-change-and-history-and-hand-over",
  "moving-the-resolution-slider-opens-a-same-as-fold",
  "show-events-hands-over-to-the-inspector",
  "show-emails-puts-the-windows-emails-on-the-canvas-as-documents",
  "put-the-emails-on-the-canvas-from-the-link-menu",
] as const);

/**
 * The Inspector's *Change this link* form (ADR-080) — a keyboard-driven surface of its own
 * (`keyboard/link-change-harness.tsx`). Saving writes through a real network call with a required
 * reason, so each way in, the save, the refusal without a reason and the cancel each need a case.
 */
/** The Inspector's Emails section (ADR-089): the events behind a link, paged, one opened to read. */
export const LINK_EVENTS_ACTIONS = defineActionRegistry("LINK_EVENTS_ACTIONS", [
  "events-list-newest-first-and-show-more-by-keyboard",
  "enter-on-an-email-opens-it-and-back-returns",
  "extract-entities-by-keyboard-lists-the-findings",
  "accept-a-finding-by-keyboard",
  "read-full-screen-from-an-opened-email",
  // ADR-095 decision 4: the list puts the emails on the canvas, as the link menu does.
  "put-the-emails-on-the-canvas-from-the-list",
  // ADR-098: the model on request, and a finding rejected.
  "ask-the-model-to-extract-by-keyboard",
  "reject-a-finding-by-keyboard",
] as const);

/** The selection made easy to see and work with (ADR-093): the canvas chip and the Inspector's list.
 * `keyboard/selection.spec.ts`. */
export const SELECTION_ACTIONS = defineActionRegistry("SELECTION_ACTIONS", [
  // ADR-097 step 1: the selection bar replaces the corner chip.
  "clear-the-selection-from-the-selection-bar",
  "remove-the-selection-from-the-selection-bar",
  "expand-the-selection-from-the-selection-bar",
  "centre-on-a-selected-node-from-the-list",
  "remove-a-node-from-the-selection-from-the-list",
  // ADR-098 decision 1.
  "show-links-among-the-selection-from-the-selection-bar",
  "show-links-within-degrees-from-the-selection-bar",
  // ADR-098 decision 4.
  "ask-the-model-about-the-selected-documents-from-the-selection-bar",
  // ADR-078 Amendment 1: the same actions from the selection's right-click menu, by keyboard.
  "show-links-among-the-selection-from-its-menu",
  "ask-the-model-about-the-selected-documents-from-its-menu",
  "show-links-within-the-bars-degrees-from-its-menu",
  // ADR-115 E4.
  "clear-the-selection-with-escape-on-the-canvas",
] as const);

/** What a case reads (ADR-099): ticked when the case is made, changed by its Author.
 * `keyboard/case-datasets.spec.ts`. */
export const CASE_DATASETS_ACTIONS = defineActionRegistry("CASE_DATASETS_ACTIONS", [
  "tick-datasets-and-create-a-case-by-keyboard",
  "change-what-a-case-reads-by-keyboard",
  // ADR-126: the case's domain models, chosen when it is made; read-only after, from the dataset's
  // domain model (ADR-126 Amendment 2).
  "choose-a-cases-domain-models-when-creating-it-by-keyboard",
] as const);

/** The case's brief (ADR-128 decision 3): the Cases drawer's Brief section, each edit its Author makes
 * and the opening of an attachment by anyone who reads the case. `keyboard/case-brief.spec.ts`. */
export const CASE_BRIEF_ACTIONS = defineActionRegistry("CASE_BRIEF_ACTIONS", [
  "set-the-priority-requirement-by-keyboard",
  "add-a-requirement-by-keyboard",
  "edit-a-requirement-by-keyboard",
  "escape-cancels-an-edit-and-returns-focus",
  "mark-a-requirement-answered-and-reopen-it-by-keyboard",
  "attach-a-trend-by-keyboard",
  "open-an-attachment-by-keyboard",
  "detach-an-attachment-by-keyboard",
  "remove-a-requirement-after-confirming-by-keyboard",
  "a-reader-reaches-an-attachment-and-is-offered-no-edit",
] as const);

/** Who can open a case (ADR-052 §9): its Author gives and removes levels. `keyboard/case-access.spec.ts`. */
export const CASE_ACCESS_ACTIONS = defineActionRegistry("CASE_ACCESS_ACTIONS", [
  "give-an-account-access-by-keyboard",
  "remove-an-accounts-access-by-keyboard",
] as const);

/** Case views (ADR-144; the owner's ruling of 8 November 2026, Amendment 2): a view opened, shared and
 * deleted from *Views in this case*, opened from another case's row, saved from its form, and left for
 * the case from the banner over an opened view. `keyboard/views.spec.ts`. */
export const VIEW_ACTIONS = defineActionRegistry("VIEW_ACTIONS", [
  "open-a-view-from-views-in-this-case-by-keyboard",
  "share-a-view-with-the-case-by-keyboard",
  "delete-a-view-after-asking-once-by-keyboard",
  "open-a-view-of-another-case-from-the-cases-list-by-keyboard",
  // R146 (no saved views in 0.7.5): saving a view from its form went with the form.
  "go-back-to-the-case-from-an-open-view-by-keyboard",
  // ADR-143 Amendment 2 decision 7 (L3.9).
  "open-a-merged-drawings-notes-by-keyboard",
  // ADR-145 Amendment 17 (ADR-144 Amendment 6 withdrew Amendment 3's *Views ▾* by the graph, and its case with it): a
  // saved view opened from the case line into the strip, and Back to the whole case.
  "open-a-saved-view-from-the-case-line-and-back-to-the-whole-case-by-keyboard",
  // ADR-145 Amendment 19 (v0.6.1, the strip withdrawn): the open saved view's *Details*, on the case line.
  "open-a-saved-views-details-from-the-case-line-by-keyboard",
] as const);

/** Drawing boards (ADR-143 decisions 4 to 7; Amendment 2 decision 5; L3.3): a board opened, made
 * blank, from a view or from the selection, and shared; an item declared (with a source document and
 * an icon of its own), inspected, moved by the arrow keys, edited and withdrawn after asking once,
 * each also from its menu; the link form opened from the selected item and from an item's menu; a
 * picture added or chosen on the board; *Same* and *Not the same* decided; a drawing started with no case;
 * and back to the boards. `keyboard/boards.spec.ts`. */
export const BOARD_ACTIONS = defineActionRegistry("BOARD_ACTIONS", [
  "open-a-board-from-the-boards-list-by-keyboard",
  "make-a-blank-board-by-keyboard",
  "make-a-board-from-a-view-by-keyboard",
  "make-a-board-from-the-selection-by-keyboard",
  "share-a-board-with-the-case-by-keyboard",
  "declare-an-item-by-keyboard",
  "declare-an-item-with-a-source-document-by-keyboard",
  "choose-an-items-icon-by-keyboard",
  "inspect-an-item-by-keyboard",
  "inspect-an-item-from-its-menu-by-keyboard",
  "move-an-item-by-the-arrow-keys",
  "draw-a-link-from-the-selected-item-by-keyboard",
  "draw-a-link-from-an-items-menu-by-keyboard",
  "edit-an-item-by-keyboard",
  "edit-an-item-from-its-menu-by-keyboard",
  "withdraw-an-item-after-asking-once-by-keyboard",
  "withdraw-an-item-from-its-menu-by-keyboard",
  "add-a-picture-to-a-drawn-item-by-keyboard",
  "choose-a-picture-on-the-board-by-keyboard",
  "decide-same-on-a-suggested-match-by-keyboard",
  "decide-not-the-same-on-a-suggested-match-by-keyboard",
  "start-a-drawing-with-no-case-by-keyboard",
  "go-back-to-the-boards-by-keyboard",
  // ADR-143 decision 8's promotion by keyboard and its sheet's Escape went with the Promote… sheet (FC8; R127 Q3).
  // FE3 (R94, "Board to be made easier to draw on"): N on an item is the keyboard's double-click to add, and Arrange is a form.
  "add-an-item-beside-another-by-the-n-key",
  "arrange-the-board-by-keyboard",
  // The owner's ruling of 6 December 2026 ((a) and (b)): Ctrl+Z undoes the last Arrange or Add, one step; Delete on one's own item opens
  // its Withdraw page.
  "undo-the-last-arrange-or-add-by-ctrl-z",
  "withdraw-an-own-item-by-the-delete-key",
] as const);

/** The Ingest Studio's *Analyst promotions* (ADR-143 decision 10; Amendment 2 decision 1; L3.4):
 * review, reject, a removed case's layer merged or deleted. `keyboard/promotions.spec.ts`. */
export const PROMOTION_ACTIONS = defineActionRegistry("PROMOTION_ACTIONS", [
  "review-and-approve-a-promotion-by-keyboard",
  "reject-a-promotion-with-a-reason-by-keyboard",
  "close-a-promotions-details-by-escape",
  "merge-a-removed-cases-layer-by-keyboard",
  "cancel-a-layer-merge-by-keyboard",
  "delete-a-removed-cases-layer-after-asking-once-by-keyboard",
] as const);

/** The Ingest Studio's *Merge into a dataset…* (ADR-143 Amendment 2 decision 6; Amendment 3; L3.9):
 * a drawn dataset mapped and matched, its dry run, the merge, and the merge closed.
 * `keyboard/drawn-merge.spec.ts`. */
export const DRAWN_MERGE_ACTIONS = defineActionRegistry("DRAWN_MERGE_ACTIONS", [
  "choose-a-dataset-and-map-and-match-a-drawing-by-keyboard",
  "tick-a-match-and-run-the-merges-dry-run-by-keyboard",
  "merge-a-drawn-dataset-after-its-dry-run-by-keyboard",
  "close-a-drawn-merge-by-escape",
  "map-a-drawn-type-onto-another-of-the-targets-types-by-keyboard",
] as const);

/** A drawn watch's alert in the one queue (ADR-143 Amendment 2 decision 8; L3.6): *Open the board*
 * its drawn item is on. `keyboard/drawn-watch-alert.spec.ts`. */
export const DRAWN_WATCH_ALERT_ACTIONS = defineActionRegistry("DRAWN_WATCH_ALERT_ACTIONS", [
  "open-the-board-from-a-drawn-watch-alert-by-keyboard",
] as const);

/** Where to start in a case's data (ADR-100): a node from the most connected, or from a type's
 * most connected, put on the canvas; a ranking paged. `keyboard/explore.spec.ts`. */
export const EXPLORE_ACTIONS = defineActionRegistry("EXPLORE_ACTIONS", [
  "put-a-most-connected-node-on-the-canvas-by-keyboard",
  "open-an-entity-type-and-put-one-on-the-canvas-by-keyboard",
  "show-more-of-a-ranking-by-keyboard",
  // ADR-100 decision 5.
  "put-a-busiest-link-on-the-canvas-by-keyboard",
  "set-the-timeline-to-a-busiest-day-by-keyboard",
  // ADR-100 decision 6.
  "put-a-groups-centre-on-the-canvas-by-keyboard",
  "put-a-bridge-on-the-canvas-by-keyboard",
  // ADR-100 decision 7 (Amendment 6).
  "put-a-confirmed-node-on-the-canvas-by-keyboard",
  "put-a-marked-node-on-the-canvas-by-keyboard",
  // ADR-100 decision 8 (Amendment 7).
  "run-a-starter-question-by-keyboard",
  // ADR-100 Amendment 9: the link budget on a ranked node.
  "add-a-node-with-its-busiest-links-by-keyboard",
  "add-a-node-with-all-its-links-by-keyboard",
  // ADR-128 decision 1 (B2): add many from a pasted or chosen list, counted first, then confirmed.
  "paste-a-list-count-it-and-confirm-the-add-by-keyboard",
  "add-a-list-with-all-its-links-by-keyboard",
  "cancel-a-counted-list-by-keyboard",
  "escape-cancels-a-pasted-list-by-keyboard",
  "choose-a-list-file-by-keyboard",
] as const);

/** The case's questions to the model (ADR-098 decision 4): asked, answered with what it draws on,
 * and its proposals accepted or rejected. `keyboard/questions.spec.ts`. */
/** The pipeline canvas, read-only (ADR-108 phase A): every node reachable and its settings
 * readable, by keyboard alone. Phase B's editable canvas extends this registry. */
export const PIPELINE_CANVAS_ACTIONS = defineActionRegistry("PIPELINE_CANVAS_ACTIONS", [
  "walk-the-pipeline-nodes-by-keyboard",
  "read-a-nodes-settings-by-keyboard",
] as const);

/** The pipeline Studio (ADR-108 phase B): the fresh screens, every action keyboard-provable. */
export const PIPELINE_STUDIO_ACTIONS = defineActionRegistry("PIPELINE_STUDIO_ACTIONS", [
  "create-a-pipeline-by-keyboard",
  "open-a-pipeline-by-keyboard",
  "add-a-source-branch-by-keyboard",
  "choose-a-domain-pack-by-keyboard",
  "apply-extract-settings-by-keyboard",
  "remove-a-node-by-keyboard",
  "open-the-map-editor-by-keyboard",
  // ADR-108, 10 October 2026: the Connect gate rehosted under the first source node.
  "open-the-source-settings-by-keyboard",
  // ADR-127 Amendment 2 (B2-2b): the source's declarations in Connect, and a binding in Map.
  "add-a-source-unit-by-keyboard",
  "declare-a-marking-column-by-keyboard",
  "bind-a-handling-part-to-a-column-by-keyboard",
  // ADR-127 Amendment 10 (B2-5b): the deduplicate key in Connect, and what a second run says.
  "add-a-deduplicate-key-column-by-keyboard",
  "move-a-deduplicate-key-column-by-keyboard",
  "remove-a-deduplicate-key-column-by-keyboard",
  "save-the-deduplicate-key-by-keyboard",
  "clear-the-deduplicate-key-by-keyboard",
  "read-rows-already-loaded-in-verify-by-keyboard",
  // ADR-127 Amendment 13 (B2-7b): the links of the row template in Map, reached by keys alone.
  "select-a-map-link-by-keyboard",
  "create-a-map-link-by-keyboard",
  "bind-a-map-links-time-by-keyboard",
  "bind-a-map-links-end-by-keyboard",
  "mark-a-map-links-text-by-keyboard",
  "bind-a-map-links-handling-to-a-column-by-keyboard",
  "delete-a-map-link-by-keyboard",
  // The entities of the row template, the same way.
  "select-a-map-entity-by-keyboard",
  "rename-a-map-entity-by-keyboard",
  "change-a-map-entitys-binding-by-keyboard",
  "delete-a-map-entity-by-keyboard",
  "change-a-map-entitys-pole-class-and-type-by-keyboard",
  "set-a-map-entitys-match-by-keyboard",
  "mark-a-map-entitys-content-by-keyboard",
  "mark-a-map-documents-own-text-by-keyboard",
  "make-a-map-entity-conditional-by-keyboard",
  "change-a-map-links-type-by-keyboard",
  "choose-a-transform-on-a-map-binding-by-keyboard",
  "set-a-literal-on-a-map-binding-by-keyboard",
  "split-and-mark-a-map-binding-optional-by-keyboard",
] as const);

/** The Monitoring place (ADR-133 decision 5; ADR-109 phase B's Alerts place): the one queue, an alert's explanation and its
 * triage, the rules (an Author deploys and retires), held rows and the rule audit, every action by
 * keyboard alone. `keyboard/alerts.spec.ts`. */
export const ALERTS_ACTIONS = defineActionRegistry("ALERTS_ACTIONS", [
  "open-an-alert-from-the-queue-by-keyboard",
  "claim-an-alert-by-keyboard",
  "release-an-alert-by-keyboard",
  "show-an-alert-on-the-canvas-by-keyboard",
  "close-an-alert-with-a-reason-by-keyboard",
  // The owner's answer of 1 November 2026: the closing reason, one of a closed list of five; and
  // the watches, kept with the rules in Rules and Monitoring (ADR-146; the inbox went in L2.10).
  "choose-a-closing-reason-by-keyboard",
  "reach-the-watches-kept-with-the-rules-by-keyboard",
  "filter-the-queue-by-keyboard",
  // ADR-146 decision 2's filters, Amendment 1's lead tools and decision 5's inventory (L2.10).
  "filter-the-queue-by-whose-and-age-by-keyboard",
  "give-a-team-alert-to-a-member-by-keyboard",
  "suppress-a-team-alert-by-keyboard",
  "filter-what-raises-alerts-by-keyboard",
  "send-a-rules-alerts-to-a-named-team-by-keyboard",
  // ADR-146 decision 3 (L2.11): the rule editor's dataset chosen first, its draft saved, tested
  // and made live.
  "choose-a-rules-dataset-by-keyboard",
  "save-a-rule-draft-by-keyboard",
  "test-a-rule-draft-by-keyboard",
  "make-a-rule-live-by-keyboard",
  // The lane-reviewer's L2.11 item 15: the list picker, the When of a list's refresh, and another
  // Author deciding a rule going live.
  "choose-a-rules-screening-list-by-keyboard",
  "run-a-rule-when-its-list-refreshes-by-keyboard",
  "approve-a-rule-going-live-by-keyboard",
  "send-back-a-rule-going-live-by-keyboard",
  "deploy-a-rule-by-keyboard",
  "retire-a-rule-by-keyboard",
  "release-held-rows-by-keyboard",
  "reject-held-rows-by-keyboard",
  "page-the-rule-audit-by-keyboard",
  // ADR-109 phase F: a KYC rule, with its switches.
  "deploy-a-kyc-rule-by-keyboard",
  // ADR-109 phase D: the no-code typology builder — a drawn, saved pattern deployed as a rule.
  "deploy-a-drawn-pattern-rule-by-keyboard",
  // ADR-133 stage (a): the one queue's kind and severity filters, giving a case alert to a member,
  // and a typology template filling the rule form.
  "filter-the-queue-by-kind-and-severity-by-keyboard",
  "give-an-alert-to-a-member-by-keyboard",
  "use-a-template-by-keyboard",
  // ADR-133 stage (b): a rule written as a sentence (shown as its drawn pattern, deployed), and
  // previewed on the last 90 days.
  "build-a-rule-as-a-sentence-by-keyboard",
  "preview-a-rule-by-keyboard",
  // ADR-133 stage (c): an AML template deployed with its jurisdiction list; the Lists tab read, a
  // list refreshed and a list subscribed to.
  "deploy-an-aml-template-by-keyboard",
  "read-the-screening-lists-by-keyboard",
] as const);

/** ADR-139 decision 3 in the Monitoring place's Connection strength tab: a waiting installation-wide
 * version approved by a second holder of the right, and withdrawn (never approved) by its proposer; a
 * new version proposed with an influencer written blank by blank; a case's own override set by its
 * Author; and decision 8's strength blank written in a sentence rule. `keyboard/strength.spec.ts`. */
export const STRENGTH_ACTIONS = defineActionRegistry("STRENGTH_ACTIONS", [
  "approve-a-waiting-influencer-version-by-keyboard",
  "withdraw-ones-own-influencer-version-by-keyboard",
  "propose-an-influencer-version-by-keyboard",
  "set-a-case-override-by-keyboard",
  "write-a-strength-rule-by-keyboard",
  // ADR-139 Amendment 2: the case switched to rarity plus adds, an installation version's composition
  // and rarity measure chosen, and a rule's figure named on the raw-sum scale.
  "switch-a-case-to-rarity-plus-adds-by-keyboard",
  "choose-an-installation-composition-and-rarity-measure-by-keyboard",
  "write-a-strength-rule-on-the-raw-sum-scale-by-keyboard",
] as const);

/** ADR-133 stage (d) in the Monitoring place: a rule written to run on a schedule, its schedule and
 * runs read; a whole-deployment rule approved and another's change rejected by a second person; a
 * rule's versions read; a high-severity alert's close proposed, approved by a second member, and
 * another sent back; a screening list's refresh schedule set. `keyboard/monitoring-stage-d.spec.ts`. */
export const MONITORING_STAGE_D_ACTIONS = defineActionRegistry("MONITORING_STAGE_D_ACTIONS", [
  "schedule-a-rule-by-keyboard",
  "read-a-rules-schedule-and-runs-by-keyboard",
  "approve-a-whole-deployment-rule-by-keyboard",
  "reject-a-whole-deployment-rule-change-by-keyboard",
  "read-a-rules-versions-by-keyboard",
  "propose-closing-a-high-severity-alert-by-keyboard",
  "approve-closing-a-high-severity-alert-by-keyboard",
  "send-back-a-proposed-close-by-keyboard",
] as const);

/** ADR-133 decision 6, stage (d): the Ingest Studio's "Checks on load" step reached from a pipeline,
 * a rule attached and set to hold on a hit, the choice saved; Verify's would-be alerts read beside
 * the rejections. `keyboard/checks-on-load.spec.ts`. */
export const CHECKS_ON_LOAD_ACTIONS = defineActionRegistry("CHECKS_ON_LOAD_ACTIONS", [
  "open-checks-on-load-by-keyboard",
  "attach-a-rule-and-hold-on-a-hit-by-keyboard",
  "save-the-checks-by-keyboard",
  "read-the-alerts-a-sample-would-raise-by-keyboard",
] as const);

/** *Show as BPMN* (ADR-146 decision 3, L2.11a): the rule's stored BPMN drawn read-only, opened and
 * closed by keyboard, focus back on its button. `keyboard/rule-standards.spec.ts`. */
export const RULE_STANDARDS_ACTIONS = defineActionRegistry("RULE_STANDARDS_ACTIONS", [
  "open-show-as-bpmn-by-keyboard",
  "close-show-as-bpmn-by-escape-focus-returns",
  "close-show-as-bpmn-by-close-focus-returns",
] as const);

/** The Ownership place (ADR-109 phase C): find an entity, trace its beneficial owners, change the
 * threshold, read a party's chains, put the structure on the canvas. `keyboard/ownership.spec.ts`. */
export const OWNERSHIP_ACTIONS = defineActionRegistry("OWNERSHIP_ACTIONS", [
  "find-an-entity-and-trace-its-ownership-by-keyboard",
  "trace-again-at-another-threshold-by-keyboard",
  "read-a-partys-chains-by-keyboard",
  "show-the-structure-on-the-canvas-by-keyboard",
  // ADR-109 phase F: the customer's KYC status and baseline risk.
  "read-a-customers-due-diligence-by-keyboard",
] as const);

export const QUESTIONS_ACTIONS = defineActionRegistry("QUESTIONS_ACTIONS", [
  "ask-a-question-with-ctrl-enter",
  "ask-a-question-with-the-ask-button",
  "open-a-cited-document-by-keyboard",
  "accept-a-proposal-by-keyboard",
  "reject-a-proposal-by-keyboard",
  // The page's visible Back to ‹view› (the owner, 9 October 2026; a drawer's Close until ADR-145 Amendment 18).
  "back-from-ask-and-chat-by-keyboard",
  // ADR-145 Amendment 18 decision 5: a cited graph fact chosen on the page leaves it for the canvas, focus there.
  "select-a-graph-fact-from-the-ask-page-by-keyboard",
  // ADR-145 Amendment 18: Show all on graph on the page leaves it for the canvas, the items selected, focus there.
  "show-all-from-the-ask-page-by-keyboard",
  // ADR-145 Amendment 20 decision 2: Expand and Show as a drawer keep the question typed, the engine and the scroll.
  "expand-and-show-as-a-drawer-keep-the-question-by-keyboard",
  // ADR-145 Amendment 20 (the orchestrator's ruling R1): a graph fact or Show all chosen in the drawer keeps it beside the
  // canvas, focus there; Escape from the canvas closes it.
  "select-a-graph-fact-from-the-ask-drawer-by-keyboard",
  "show-all-from-the-ask-drawer-by-keyboard",
  // ADR-129 decision 1: a cited graph fact selects what it stands for and brings it into view.
  "select-a-graph-fact-from-an-answer-by-keyboard",
  // ADR-129 Amendment 5: a source Whole case's search found ([S-n]) selects its records.
  "select-a-search-source-from-an-answer-by-keyboard",
  // ADR-135 decision 5: the model engine is reached and changed by keyboard, and the engine chosen
  // is the one the question names.
  "choose-the-model-engine-by-keyboard",
  // ADR-144 decision 4 (L3.2b): asked in a private view (*Ask the model about these*), and left for
  // the whole case by *Ask about the whole case instead*.
  "ask-in-a-view-then-about-the-whole-case-by-keyboard",
  // ADR-098 Amendment 7: what to read from (Selected items, Everything on the graph; Whole case
  // disabled with why) is chosen by arrow keys, and the question sends the choice.
  "choose-what-to-read-from-by-keyboard",
  "open-an-earlier-answer-by-keyboard",
  // v0.6.0 #5: under an answer, every item its markers stand for put on the canvas and selected, and saved as a view.
  "show-all-of-an-answers-items-on-the-graph-by-keyboard",
  "save-an-answers-items-as-a-view-by-keyboard",
] as const);

/** Files added straight to a case (ADR-094 step 3): from the strip over the canvas, standing alone,
 * or from a node's menu, held by it. `keyboard/add-files.spec.ts`. */
export const ADD_FILES_ACTIONS = defineActionRegistry("ADD_FILES_ACTIONS", [
  "add-files-to-the-case-from-the-strip",
  "add-files-held-by-a-node-from-its-menu",
] as const);

/** The full-screen reader (ADR-092): opened from a Document on the canvas, read, extracted from,
 * closed. `keyboard/reader.spec.ts`. */
export const READER_ACTIONS = defineActionRegistry("READER_ACTIONS", [
  "enter-on-a-document-opens-it-to-read",
  "escape-closes-the-reader",
  "extract-and-accept-from-the-reader-by-keyboard",
  // The owner's ask, 6 October 2026: a Document's right-click menu opens it full screen.
  "read-full-screen-from-a-documents-menu",
  // The owner's ask, 6 October 2026: a Reject beside each Accept.
  "reject-a-finding-in-the-reader-by-keyboard",
  // ADR-108 ruling Q1: the pending findings, enumerated, accepted as one decision.
  "accept-all-pending-in-the-reader-by-keyboard",
  // ADR-098 decision 5: an entity marked by hand.
  "mark-an-entity-in-the-reader-by-keyboard",
  // ADR-098 decision 3: the language model on request.
  "ask-the-model-to-extract-in-the-reader-by-keyboard",
] as const);

/** The administrator's *Proposed types* list (ADR-090 C3): opened from the top bar, each proposal
 * promoted (with its basis, and a new ID when its name is taken), rejected, or retired.
 * `keyboard/proposed-types.spec.ts`. */
export const PROPOSED_TYPES_ACTIONS = defineActionRegistry("PROPOSED_TYPES_ACTIONS", [
  "open-the-list-from-the-top-bar-and-escape-closes-it",
  "promote-by-keyboard-choosing-the-basis",
  "rename-at-promotion-by-keyboard",
  "reject-by-keyboard",
  "retire-by-keyboard",
] as const);

/** The Studio's *1 Model* tab's proposed link types (ADR-143 decision 9, ADR-090 Amendment 4; L3.5): each
 * added to the draft model (Direct or Probabilistic) or declined, each with a reason. `keyboard/model-proposals.spec.ts`. */
export const MODEL_PROPOSALS_ACTIONS = defineActionRegistry("MODEL_PROPOSALS_ACTIONS", [
  "add-a-proposed-type-to-the-draft-model-by-keyboard",
  "decline-a-proposed-type-by-keyboard",
  "escape-closes-the-decision-form-and-returns-focus",
  "a-refusal-is-shown-in-the-conduits-words-by-keyboard",
  "cancel-closes-the-decision-form-by-keyboard",
  "add-a-lost-type-to-the-draft-model-again-by-keyboard",
] as const);

/** The Inspector's parts (ADR-096): each folds under its header, opening *Change this link* lands in
 * the form, and a link-menu hand-over opens its part. `keyboard/inspector.spec.ts`. */
export const INSPECTOR_ACTIONS = defineActionRegistry("INSPECTOR_ACTIONS", [
  "a-part-opens-and-folds-by-keyboard",
  "opening-change-this-link-opens-the-form",
  "a-menu-hand-over-opens-its-part",
  // ADR-100 Amendment 7 decision 4.
  "ask-who-shares-contacts-and-add-a-pair-by-keyboard",
  // ADR-102 decision 4.
  "lower-a-links-handling-with-a-confirmation-by-keyboard",
  // ADR-105 decision 6.
  "set-an-entitys-own-picture-by-keyboard",
  "remove-an-entitys-own-picture-by-keyboard",
  // ADR-109 phase E: the selected entity's neighbourhood risk, asked on demand.
  "score-a-neighbourhoods-risk-by-keyboard",
  // ADR-115 E4: Expand from the Inspector, through the canvas's own preview.
  "expand-a-node-from-the-inspector-by-keyboard",
  // FE4 (R97, 5 December 2026): the item's Provenance, a grey button beside Expand, opens its Provenance part.
  "open-an-items-provenance-from-the-inspector-by-keyboard",
  // PV-GRAPH item 5 (6 December 2026; the final prototype's graph screen): an item named in Links in this case chosen from the Inspector, and
  // the row of links under its heading: its relationships (Find connections from it) and the graph's map.
  "choose-a-linked-item-from-the-inspector-by-keyboard",
  "open-an-items-relationships-from-the-inspector-by-keyboard",
  "show-an-item-on-the-map-from-the-inspector-by-keyboard",
  // ADR-139 decision 9: a link's strength explained, and what its ends share ranked by rarity.
  "explain-a-links-strength-by-keyboard",
  // ADR-139 Amendment 2: under rarity plus adds, the composition and the raw sum on the raw-sum scale.
  "read-a-links-raw-sum-under-rarity-plus-adds-by-keyboard",
] as const);

/** The workspace shell (ADR-097 step 1): the top bar, the left rail, the classification strip.
 * `keyboard/shell.spec.ts`. */
export const SHELL_ACTIONS = defineActionRegistry("SHELL_ACTIONS", [
  "slash-moves-focus-to-search",
  // ADR-128 decision 1 (B2): the search box's own "Add many from a list", opened, counted and cancelled.
  "add-many-from-the-search-box-by-keyboard",
  // ...and added: the nodes arrive on the real canvas through the shell's `applyStarterDelta` wiring.
  "add-many-from-the-search-box-adds-to-the-canvas-by-keyboard",
  "rail-entries-by-keyboard",
  "rail-shows-and-hides-names-by-keyboard",
  // ADR-111: the view switch, Reports included — never proved by keyboard before it.
  "views-chosen-by-keyboard",
  // ADR-115 E6: the rail's Help reopens the welcome panel.
  "help-from-the-rail-by-keyboard",
  // ADR-132: the skip link, under both brands.
  "skip-to-main-content-by-keyboard",
  // ADR-145 decisions 1–3: the place switcher (both brands), the banner's cross-link, and Home's cards (the
  // banner's sections left the Glass with Amendment 15).
  "switch-place-by-keyboard",
  "banner-cross-link-by-keyboard",
  // ADR-145 Amendment 15 (the owner's navigation decision, replacing Amendment 13's mode toggle): the case line's
  // Views in this case opens the Cases panel, focus returned to it.
  "case-line-views-by-keyboard",
  // ...and the case menu's All cases, which opens the same panel, focus returned to the menu's button.
  "all-cases-by-keyboard",
  "home-place-cards-by-keyboard",
  // ADR-145 Amendment 2 (variant B) and Amendment 15: each rail panel opened and closed, the view kept and focus
  // returned to its opener (the rail's More left with Amendment 15), More views, and a folded panel of the column
  // opened with one keypress.
  "rail-panels-by-keyboard",
  // ADR-145 Amendment 20 (v0.6.1, replacing Amendment 18's page from the rail): Ask & Chat opens as a drawer beside the
  // view, Close and the rail close it, a view chosen keeps it; Escape from inside closes it (the page has none); Expand
  // turns it into Amendment 18's page, whose Back closes it; Show as a drawer returns, focus on Expand.
  "open-ask-and-chat-as-a-drawer-by-keyboard",
  "escape-closes-the-ask-and-chat-drawer-by-keyboard",
  "expand-ask-and-chat-to-the-page-by-keyboard",
  "show-ask-and-chat-as-a-drawer-by-keyboard",
  "more-views-by-keyboard",
  "open-a-folded-panel-by-keyboard",
  // ADR-145 Amendment 4 and ADR-146 decision 2 (L2.9): Rules and Monitoring, the fourth place, in the
  // switcher and back to the Glass's last view; and ADR-146 decision 6: Home opens an alert, not its
  // case, and Rules and Monitoring's card by its key, a case chosen for it.
  "switch-to-rules-and-monitoring-by-keyboard",
  "back-to-the-glass-from-rules-and-monitoring-by-keyboard",
  "open-an-alert-from-home-by-keyboard",
  "open-rules-and-monitoring-from-home-by-keyboard",
  // ADR-145 Amendment 15 (the owner's ruling, Q2): Build a report beside Reports, a link to Superset in a new tab.
  "build-a-report-by-keyboard",
  // The owner's ruling of 14 November 2026 (spec 02 §3, `BAR_FOLD_ORDER`): when the bar runs out of room on one line,
  // a folded view chosen under More views, a folded Build a report followed from it, and a place from the folded places.
  "folded-view-chosen-by-keyboard",
  "folded-place-chosen-by-keyboard",
] as const);

/** Rules and Monitoring (ADR-146 decisions 2 and 6, L2.9): its tabs, an alert opened at its own
 * address and left by Back, an address the reader may not see left for the queue, and *Open the
 * evidence* with the way back to the alert, still open. `keyboard/rules-place.spec.ts`. */
export const RULES_PLACE_ACTIONS = defineActionRegistry("RULES_PLACE_ACTIONS", [
  "move-between-the-tabs-by-keyboard",
  "open-an-alert-at-its-address-by-keyboard",
  "back-to-the-queue-from-an-address-by-keyboard",
  // ADR-146 decision 6 (R5): Open the evidence, and the way back to the alert, still open.
  "open-the-evidence-by-keyboard",
  "back-to-the-alert-from-its-evidence-by-keyboard",
] as const);

// ADR-135 Amendment 2: Admin › Models (platform lane P1), its own harness until the section is in
// Admin's list.
export const MODELS_ACTIONS = defineActionRegistry("MODELS_ACTIONS", [
  "add-a-model-engine-by-keyboard",
  "edit-a-model-engine-by-keyboard",
  "enter-a-model-key-by-keyboard",
  "rotate-a-model-key-by-keyboard",
  "remove-a-model-key-by-keyboard",
  "test-a-model-engine-by-keyboard",
  "set-each-jobs-default-engine-by-keyboard",
  "remove-a-model-engine-by-keyboard",
  // ADR-135 Amendment 3: an engine's limits and the gateway's usage.
  "set-a-model-engines-limits-by-keyboard",
  "choose-the-model-usage-period-by-keyboard",
  // ADR-135 Amendment 4 (P11 part 1): the two engine kinds of the cloud-platform profile.
  "add-bedrock-by-iam-role-by-keyboard",
  "add-the-organisations-gateway-by-keyboard",
  // ADR-135 Amendment 14 (the first slice): the check before Add, its refusal and its cancelling.
  "cancel-a-model-engine-check-by-keyboard",
  "cancel-a-held-model-engine-check-by-keyboard",
  "change-a-model-providers-address-by-keyboard",
  "see-a-model-check-refused-by-keyboard",
  // The owner's ruling 19: an edit and a new key checked too.
  "change-a-model-engines-address-with-its-key-by-keyboard",
  "see-a-new-model-key-refused-by-keyboard",
] as const);

// ADR-147: Admin › Maps (platform lane P3).
export const MAPS_ACTIONS = defineActionRegistry("MAPS_ACTIONS", [
  "add-a-map-provider-by-keyboard",
  "edit-a-map-provider-by-keyboard",
  "enter-a-map-key-by-keyboard",
  "remove-a-map-key-by-keyboard",
  "make-a-map-provider-the-default-by-keyboard",
  "remove-a-map-provider-by-keyboard",
  "build-the-basemap-by-keyboard",
  "verify-the-map-providers-by-keyboard",
  "add-a-prefetch-area-by-keyboard",
  "remove-a-prefetch-area-by-keyboard",
  "set-the-prefetch-schedule-by-keyboard",
  "fetch-every-prefetch-area-now-by-keyboard",
] as const);

/** The analyst's map (P4, `02_GLASS_FRONTEND.md` §3.5): the basemap switch and the place search
 * over the case's gazetteer (`map/MapControls.tsx`), each proven in `map-view.spec.ts`. */
export const MAP_VIEW_ACTIONS = defineActionRegistry("MAP_VIEW_ACTIONS", [
  "switch-the-basemap-by-keyboard",
  "find-a-place-by-keyboard",
  // P6 (ADR-147 Amendment 2, the owner's ruling 6): the case's gazetteers beside the place search.
  "add-a-gazetteer-by-keyboard",
  "remove-a-gazetteer-by-keyboard",
] as const);

export const ADMIN_ACTIONS = defineActionRegistry("ADMIN_ACTIONS", [
  // L2.12 (ADR-145 Amendment 4 decision 12): a right's tip, and the help page from Admin.
  "read-a-rights-tip-by-keyboard",
  "open-and-leave-roles-teams-and-authors-from-admin-by-keyboard",
  "save-a-persons-roles-by-keyboard",
  "register-a-dashboard-by-keyboard",
  "remove-a-dashboard-by-keyboard",
  "ask-the-system-again-by-keyboard",
  // ADR-114 Amendment 5 (B4c): people.
  "invite-a-person-by-keyboard",
  // AD2: a refused invitation's error summary, beside the Invite button, reached with focus.
  "reach-an-invitation-refusal-summary-by-keyboard",
  // ADR-148 Amendment 8: on Entra ID sign-in, a person added by object id.
  "add-a-person-by-object-id-by-keyboard",
  // ADR-148 Amendment 17 (audit 4b): guest accounts admitted, or no longer, in People on Entra ID.
  "admit-guest-accounts-by-keyboard",
  "edit-a-persons-access-by-keyboard",
  "disable-and-enable-a-person-by-keyboard",
  "reset-a-persons-sign-in-by-keyboard",
  // ADR-112 Amendment 3 (build order step 33): remove a person.
  "remove-a-person-by-keyboard",
  "join-an-organisation-arrival-by-keyboard",
  // ADR-114 Amendment 5 (B4d): the Demo packs tab.
  "copy-a-demo-pack-command-by-keyboard",
  // ADR-110 decision 8 (D4): Schedules and runs.
  "pause-and-resume-a-schedule-by-keyboard",
  "show-a-schedules-runs-by-keyboard",
  // ADR-110 Amendment 3: Run now and Change schedule, as the schedule's owner.
  "run-a-schedule-now-by-keyboard",
  "change-a-schedule-by-keyboard",
  // ADR-136 decision 2: a dataset's egress, set by an administrator.
  "set-a-datasets-egress-by-keyboard",
  // ADR-145 decision 8 and Amendment 4 decisions 6 and 7; ADR-143 Amendment 2 decision 1 (L2.4
  // part 2): a dataset's owners and promotion policy, a removed case's dry runs, System's setting.
  "change-a-datasets-owner-by-keyboard",
  "set-a-datasets-promotion-policy-by-keyboard",
  "dry-run-a-removed-cases-merge-by-keyboard",
  "dry-run-a-removed-cases-delete-by-keyboard",
  // L2.5c (ADR-143 Amendment 5 decision 7): Admin's own Delete of a removed case's layer.
  "delete-a-removed-cases-layer-by-keyboard",
  "set-who-may-own-a-dataset-by-keyboard",
  // ADR-140 Amendment 4: a connection named by an administrator.
  "name-a-connection-by-keyboard",
  // ADR-145 decision 5: Admin's sections.
  "move-between-admin-sections-by-keyboard",
  // The GOV.UK pass (ADR-145 decision 5): a coming section is read in the side list, never opened.
  "read-a-coming-admin-section-by-keyboard",
  // ADR-145 decisions 6 and 7 and Amendment 5 (L2.5): People's row, Name an Author, Disable…, and
  // Roles: a custom role made, copied and edited, a team, its lead and its cover.
  "give-the-super-user-preset-by-keyboard",
  "give-a-custom-role-by-keyboard",
  "name-an-author-by-keyboard",
  "transfer-and-disable-a-person-by-keyboard",
  "copy-a-built-in-role-by-keyboard",
  "make-a-custom-role-by-keyboard",
  "edit-a-custom-role-by-keyboard",
  "show-a-roles-versions-by-keyboard",
  "make-a-role-a-team-by-keyboard",
  "hand-over-a-teams-lead-by-keyboard",
  "name-a-teams-cover-by-keyboard",
  "end-a-teams-cover-by-keyboard",
  // ADR-145 decisions 9 and 10 (L2.6): Audit's filters, a case's rule audit and paging; Operations'
  // N days before a promotion waiting for review is overdue.
  "read-the-audit-by-kind-and-person-by-keyboard",
  "read-a-cases-rule-audit-by-keyboard",
  "page-through-the-audit-by-keyboard",
  "set-when-promotions-are-overdue-by-keyboard",
  // L2.7 (ADR-140 Amendments 13 and 15; ADR-145 decision 12 and Amendment 4 decision 12): an API
  // connection named with its fields and a connection tested; the grading scheme's command copied;
  // the tips of a role, a team's lead and a dataset's Authors read with their controls.
  "name-an-api-connection-by-keyboard",
  "name-a-sql-connection-by-keyboard",
  "name-a-json-connection-by-keyboard",
  "test-a-connection-by-keyboard",
  // L1.9 (ADR-148): an Amazon S3 bucket and Amazon Athena, each with no field for a key.
  "name-an-s3-connection-by-keyboard",
  "name-an-athena-connection-by-keyboard",
  "copy-the-grading-change-command-by-keyboard",
  "read-a-roles-tip-by-keyboard",
  "read-a-teams-lead-tip-by-keyboard",
  "read-a-datasets-authors-tip-by-keyboard",
  // Route A2: a role the giver may not give says why on its own box.
  "read-why-a-role-is-not-offered-by-keyboard",
] as const);

// ADR-145 decision 11 (A2), L2.7: the top bar's Needs you and the Studio's proposals reminder.
export const NEEDS_YOU_ACTIONS = defineActionRegistry("NEEDS_YOU_ACTIONS", [
  "read-a-needs-you-entrys-tip-by-keyboard",
  "open-operations-from-needs-you-by-keyboard",
  "open-a-datasets-model-tab-from-needs-you-by-keyboard",
  "open-the-model-tab-from-the-studios-reminder-by-keyboard",
  // ADR-145 Amendment 4 decision 12: Home's What you can do, and what you answer for.
  "open-what-you-answer-for-by-keyboard",
  "read-why-i-can-do-this-by-keyboard",
] as const);

// ADR-110 decision 7 (D5): the Publish screen's structured schedule.
export const PUBLISH_ACTIONS = defineActionRegistry("PUBLISH_ACTIONS", [
  "set-a-schedule-by-keyboard",
  "pause-and-resume-a-schedule-by-keyboard",
  // ADR-110 Amendment 4: the folder watch.
  "set-a-folder-watch-by-keyboard",
] as const);

// ADR-140 decision 1 (redesign phase 2): the Ingest Studio's four places, its dataset switcher, the
// Runs tab and Deploy.
export const INGEST_STUDIO_ACTIONS = defineActionRegistry("INGEST_STUDIO_ACTIONS", [
  "move-between-the-four-places-by-keyboard",
  "switch-dataset-by-keyboard",
  "open-a-days-run-report-by-keyboard",
  "open-held-rows-from-a-run-by-keyboard",
  "run-a-pipeline-from-runs-by-keyboard",
  "add-files-from-sources-by-keyboard",
  "deploy-a-version-by-keyboard",
  "deploy-and-run-now-by-keyboard",
  // Moved from PIPELINE_STUDIO_ACTIONS with Run now (ADR-127 decision 5's count on a run report).
  "read-rows-already-loaded-on-a-run-report-by-keyboard",
  // ADR-140 Amendment 3: chapter 9's paused watch resumed, and the runs read again.
  "resume-a-watch-and-read-the-runs-again-by-keyboard",
  // ADR-140 Amendment 4: registered sources.
  "register-a-source-by-keyboard",
  "edit-a-sources-governance-by-keyboard",
  // ADR-140 Amendment 19 (studio carries): a source's declared default marking.
  "declare-a-sources-default-marking-by-keyboard",
  "re-profile-a-source-and-open-it-in-a-pipeline-by-keyboard",
  "use-a-registered-source-in-a-pipeline-by-keyboard",
  // ADR-140 Amendment 6: phase 3's exit, a file registered and used in a new pipeline, no marking asked.
  "register-a-source-and-use-it-in-a-new-pipeline-by-keyboard",
  // ADR-110 Amendments 6 and 13 (redesign phase 4): a source's refresh mode set, and its refresh
  // paused with why and resumed.
  "set-a-sources-refresh-mode-by-keyboard",
  "pause-and-resume-a-sources-refresh-by-keyboard",
  // ADR-140 Amendment 8 (redesign phase 6): the drawer, Preview, Test, the two modes, the Map
  // editor's strip and keyboard bind, and the reports pipeline built from scratch in guided mode.
  "open-a-steps-drawer-beside-the-canvas-by-keyboard",
  "preview-a-source-step-by-keyboard",
  "preview-maps-graph-by-keyboard",
  "test-the-pipeline-in-the-drawer-by-keyboard",
  "switch-guided-and-expert-mode-by-keyboard",
  "open-a-step-from-the-guided-list-by-keyboard",
  "read-an-expert-step-in-guided-mode-by-keyboard",
  "go-back-to-a-step-from-the-map-strip-by-keyboard",
  "bind-a-column-by-choosing-both-and-enter",
  "build-the-reports-pipeline-from-scratch-in-guided-mode-by-keyboard",
  "edit-the-reports-pipeline-in-expert-mode-by-keyboard",
  // The review of L1.2: guided mode's read-only expert step, an edit in expert mode, the load rules
  // from the Load step, letting a chosen column go, and the drawer's Settings after Preview.
  "an-expert-step-cannot-be-removed-in-guided-mode-by-keyboard",
  "edit-a-step-in-expert-mode-by-keyboard",
  "open-load-rules-from-the-load-step-by-keyboard",
  "let-go-a-chosen-column-by-keyboard",
  "go-back-to-a-steps-settings-from-preview-by-keyboard",
  // The second review: guided mode may not remove the step that feeds an expert step.
  "the-step-feeding-an-expert-step-cannot-be-removed-in-guided-mode-by-keyboard",
  // ADR-140 Amendment 12 (redesign phase 7b): a drawer per staging step, its live sample, the save
  // gate's refusals in its words, and phase 7's exit built by keys.
  "add-a-staging-step-by-keyboard",
  "set-a-lookup-in-its-drawer-by-keyboard",
  "set-a-join-in-its-drawer-by-keyboard",
  "set-a-filter-in-its-drawer-by-keyboard",
  "set-a-derive-in-its-drawer-by-keyboard",
  "set-a-union-in-its-drawer-by-keyboard",
  "set-a-dedupe-in-its-drawer-by-keyboard",
  "add-and-remove-a-row-in-a-steps-drawer-by-keyboard",
  "read-a-steps-sample-again-by-keyboard",
  "preview-a-staging-step-by-keyboard",
  "a-drawer-refuses-what-the-save-gate-refuses-by-keyboard",
  "remove-a-staging-step-by-keyboard",
  "build-visits-and-contacts-by-keys-for-phase-7s-exit",
  // ADR-140 decisions 3, 12, 13 and 16 (redesign phase 8): the expert steps, Show YAML, and Test's
  // disclosure.
  "add-a-sql-step-and-check-its-sql-by-keyboard",
  "set-a-fuzzy-match-in-its-drawer-by-keyboard",
  "read-an-expert-step-without-the-right-by-keyboard",
  "show-and-save-the-pipeline-yaml-by-keyboard",
  "read-the-expert-steps-a-test-disclosed-by-keyboard",
  // ADR-140 Amendment 9 decision 4 (L1.7): Studio › Releases.
  "export-a-release-by-keyboard",
  "check-and-import-a-release-by-keyboard",
  // CARRIES row 90 (studio carries): the importer's own model draft replaced only once confirmed.
  "replace-own-draft-on-import-by-keyboard",
  // ADR-141 decisions 6, 9 and 11 (L1.7): the Runs tab's external orchestration.
  "hand-a-pipeline-to-an-orchestrator-by-keyboard",
  "read-a-pipelines-airflow-dag-by-keyboard",
  "take-a-pipeline-back-from-its-orchestrator-by-keyboard",
] as const);

// ADR-141 decision 6 (L1.7): Admin › Running › Operations' run quotas (`operations-figures.spec.ts`).
export const OPERATIONS_FIGURES_ACTIONS = defineActionRegistry("OPERATIONS_FIGURES_ACTIONS", [
  "save-a-run-quota-by-keyboard",
  "read-a-refused-quota-save-by-keyboard",
] as const);

// ADR-114 Amendment 5 point 9: Start, where a person goes after signing in, and the mark back to it.
export const START_ACTIONS = defineActionRegistry("START_ACTIONS", [
  "choose-the-glass-from-start-by-keyboard",
  "choose-the-ingest-studio-from-start-by-keyboard",
  "choose-admin-from-start-by-keyboard",
  "return-to-start-from-the-mark-by-keyboard",
  // ADR-115 E3: Home's G, I and A.
  "open-a-place-from-home-with-its-key",
  // ADR-145 Amendment 10: the guide under each card, opened in a new tab, and a refusal said in words.
  "read-a-place-s-guide-from-home-by-keyboard",
  "read-why-a-guide-was-refused-on-home-by-keyboard",
] as const);

// ADR-115 E6: the workspace's welcome panel.
export const WELCOME_ACTIONS = defineActionRegistry("WELCOME_ACTIONS", [
  "open-the-welcome-panel-with-question-mark",
  "pick-up-a-history-step-from-the-welcome-panel",
  "close-the-welcome-panel",
] as const);

// The search results page (the owner's navigation decision of 13 November 2026, Part A; ADR-145 Amendment 15 Part A):
// opened by Enter in the top bar's search box, each of its actions by keyboard, and Back with focus in the box.
export const SEARCH_RESULTS_ACTIONS = defineActionRegistry("SEARCH_RESULTS_ACTIONS", [
  "open-search-results-by-keyboard",
  "choose-a-result-group-by-keyboard",
  "filter-search-results-by-keyboard",
  "next-page-of-results-by-keyboard",
  "previous-page-of-results-by-keyboard",
  "clear-search-filters-by-keyboard",
  "filter-results-by-date-by-keyboard",
  "show-a-result-on-the-graph-by-keyboard",
  "open-a-document-from-the-results-by-keyboard",
  "ask-instead-from-the-results-by-keyboard",
  "back-from-the-results-by-keyboard",
] as const);

// ADR-124 decision 2 (U6b): the dialog a reader is shown when their own view of the case is past a cap.
export const VIEW_OVER_CAP_ACTIONS = defineActionRegistry("VIEW_OVER_CAP_ACTIONS", [
  "see-the-over-cap-dialog-when-the-server-says-the-view-is-too-large",
  "try-again-from-the-over-cap-dialog-by-keyboard",
  // R146: choosing a type to save a smaller view went with the form.
  "put-the-over-cap-dialog-away-with-escape-by-keyboard",
] as const);

/**
 * The prompt shown in place when the token could not be renewed (ADR-050 Amendment 1, build order
 * step 18b): sign in again in a window of its own, or, when the sign-in service did not answer, try
 * again. `session-prompt.spec.ts`.
 */
export const SESSION_PROMPT_ACTIONS = defineActionRegistry("SESSION_PROMPT_ACTIONS", [
  "sign-in-again-from-the-session-prompt-by-keyboard",
  "try-again-from-the-session-prompt-by-keyboard",
] as const);

export const REPORTS_ACTIONS = defineActionRegistry("REPORTS_ACTIONS", [
  "change-the-reports-period-by-keyboard",
  "download-the-figures-by-keyboard",
  // ADR-110 decision 9 (D5): the Data feeds tab. (The Dashboards tab went with the second door,
  // ADR-145 Amendment 4 decision 8; choosing a board is ALERT_FIGURES_ACTIONS'.)
  "open-the-data-feeds-tab-by-keyboard",
] as const);

// L2.12 (ADR-145 Amendment 4 decisions 8–10 and 12; ADR-146 decision 9): the Figures' Alerts panel,
// the Alert monitoring board first on the Dashboards, the Reports Viewer's journey from an alert and
// its way back, and the Roles, teams and Authors page. `alert-figures.spec.ts`.
export const ALERT_FIGURES_ACTIONS = defineActionRegistry("ALERT_FIGURES_ACTIONS", [
  "open-the-newest-alert-from-the-alerts-panel-by-keyboard",
  "go-back-to-your-alerts-from-the-figures-by-keyboard",
  "choose-the-alert-monitoring-board-and-a-superset-board-by-keyboard",
  "filter-the-alert-monitoring-board-by-keyboard",
  "go-back-to-your-alerts-from-the-board-by-keyboard",
  "open-an-alerts-case-figures-from-home-by-keyboard",
  "open-an-alerts-dashboard-from-home-by-keyboard",
  "go-back-from-the-roles-help-page-by-keyboard",
] as const);

// ADR-113 stage 5: the Trends tab, built and driven with the keyboard alone.
export const TRENDS_ACTIONS = defineActionRegistry("TRENDS_ACTIONS", [
  "build-and-preview-a-trend-by-keyboard",
  "save-a-trend-by-keyboard",
  "add-a-trend-to-a-pack-by-keyboard",
  // ADR-134 decision 3: the builder's second source.
  "build-an-alert-trend-by-keyboard",
] as const);

// ADR-113 stage 5: the Packs and Published tabs.
export const PACKS_ACTIONS = defineActionRegistry("PACKS_ACTIONS", [
  "create-a-pack-by-keyboard",
  "add-a-note-to-a-pack-by-keyboard",
  // ADR-134 decision 1: an alert of the case's queue as a pack item.
  "add-an-alert-to-a-pack-by-keyboard",
  "move-a-pack-item-by-keyboard",
  "refresh-a-snapshot-by-keyboard",
  "publish-a-pack-by-keyboard",
  "withdraw-a-publication-by-keyboard",
  "export-a-pack-by-keyboard",
  "read-a-published-pack-by-keyboard",
] as const);

export const LINK_CHANGE_ACTIONS =defineActionRegistry("LINK_CHANGE_ACTIONS", [
  "enter-on-change-this-link-opens-the-form-at-the-type",
  "change-the-type-and-save-with-ctrl-enter",
  "save-needs-a-reason",
  "escape-closes-the-form-and-changes-nothing",
  "opened-by-the-link-menu-lands-on-the-type",
  "choose-what-stands-behind-the-link-before-saving",
  // ADR-090 C2: *Define a new type…*, proposed by keyboard and chosen in the form.
  "define-a-new-type-by-keyboard-and-it-is-chosen",
] as const);

/**
 * The frames round the Glass's side panel and timeline (`src/layout/PanelFrames.tsx`): hide each,
 * and open the side panel to the whole work area so the query builder has room. Each is a button, so
 * each needs a case proving it by keyboard alone (`keyboard/panel-frames.spec.ts`).
 */
export const PANEL_FRAME_ACTIONS = defineActionRegistry("PANEL_FRAME_ACTIONS", [
  "hide-and-show-the-side-panel-by-keyboard",
  "open-the-side-panel-to-the-full-width-and-return-by-keyboard",
  "hide-and-show-the-timeline-by-keyboard",
  "move-a-side-panel-up-and-down-by-keyboard",
  "move-a-side-panel-with-alt-arrows-by-keyboard",
  "fold-a-side-panel-by-keyboard",
  "resize-the-side-panel-by-keyboard",
  "resize-a-stacked-panel-by-keyboard",
  "resize-the-timeline-by-keyboard",
  // ADR-115 E4: the canvas toolbar's Details, docked and overlaid.
  "close-and-open-the-details-panel-by-keyboard",
] as const);

/** Find connections (ADR-116): the two ends, the search, widening by a degree, a route put on the
 * canvas and its marks cleared. `keyboard/connections.spec.ts`. */
export const CONNECTIONS_ACTIONS = defineActionRegistry("CONNECTIONS_ACTIONS", [
  "choose-from-and-to-by-search-by-keyboard",
  "use-the-selected-node-by-keyboard",
  "find-connections-by-keyboard",
  "widen-by-one-degree-by-keyboard",
  "add-a-route-to-the-canvas-by-keyboard",
  "clear-the-degree-marks-by-keyboard",
] as const);

/** The Matrix view (`02_GLASS_FRONTEND.md` §6; GDS remediation plan A1): reached from the view
 * switch, walked cell by cell, a row selected (alone and added to), sorted, paged, the selection
 * carried to the canvas and back, a link row selected, and a row's Expand and Show done by the
 * canvas. `keyboard/matrix.spec.ts`. */
export const MATRIX_ACTIONS = defineActionRegistry("MATRIX_ACTIONS", [
  "reach-the-matrix-view-by-keyboard",
  "move-between-cells-by-keyboard",
  "select-a-row-by-keyboard",
  "add-a-row-to-the-selection-by-keyboard",
  "sort-a-column-by-keyboard",
  "turn-the-page-by-keyboard",
  "selection-carried-to-the-canvas",
  "canvas-selection-carried-to-the-matrix",
  "select-a-link-row-by-keyboard",
  "expand-from-a-row-by-keyboard",
  "show-a-row-on-the-graph-by-keyboard",
  // ADR-139 decision 6: the link table sorts by connection strength and by its ends' rarity.
  "sort-links-by-strength-and-rarity-by-keyboard",
] as const);

/** Studio › Sources' connectors and screening lists (ADR-140 Amendment 13; redesign phase 9): a list
 * subscribed by its id, imported through a format's template and through the blank template, refreshed
 * now and scheduled, a dataset's own list's rows imported, a source registered through a SQL connection
 * by its read, and read again by Refresh now. `keyboard/sources-connectors.spec.ts`. */
export const SOURCES_CONNECTORS_ACTIONS = defineActionRegistry("SOURCES_CONNECTORS_ACTIONS", [
  "subscribe-a-dataset-to-a-screening-list-by-keyboard",
  "import-a-screening-list-through-a-template-by-keyboard",
  "import-your-own-list-through-the-blank-template-by-keyboard",
  "refresh-a-screening-list-now-by-keyboard",
  "schedule-a-screening-lists-refresh-by-keyboard",
  "import-a-datasets-own-list-rows-by-keyboard",
  "register-a-source-through-a-sql-connection-by-keyboard",
  "refresh-a-connector-source-now-by-keyboard",
  // The lane review of L1.6: the API and JSON read steps, unsubscribing, and a schedule stopped.
  "register-a-source-through-an-api-connection-by-keyboard",
  "register-a-source-through-a-json-connection-by-keyboard",
  "unsubscribe-a-dataset-from-a-screening-list-by-keyboard",
  "refresh-a-screening-list-by-hand-only-by-keyboard",
  // L1.9 (ADR-148): an S3 folder and format, Athena's table and a named query.
  "register-a-source-through-an-s3-connection-by-keyboard",
  "register-a-source-through-an-athena-table-by-keyboard",
  "register-a-source-through-an-athena-named-query-by-keyboard",
] as const);

// ADR-145 Amendment 4 decision 12 (L1.8): the Studio's who-can tips and its door to the help page.
export const STUDIO_TIPS_ACTIONS = defineActionRegistry("STUDIO_TIPS_ACTIONS", [
  "reach-a-refused-studio-actions-tip-by-keyboard",
  "open-roles-teams-and-authors-from-the-studio-by-keyboard",
] as const);

// ADR-148 Amendment 8 (P10 part 2): the top bar when the Conduit cannot say who the person is.
export const ACCOUNT_UNREAD_ACTIONS = defineActionRegistry("ACCOUNT_UNREAD_ACTIONS", [
  "try-reading-the-account-again-by-keyboard",
  "sign-out-with-no-account-read-by-keyboard",
] as const);

// An expansion the working set's cap refused (rule 2; spec/00 §4's choices on the canvas): expand by one
// relationship instead, or run it whole as a batch job (ADR-151, case-b's). R146 took the smaller view.
export const CANVAS_CAP_ACTIONS = defineActionRegistry("CANVAS_CAP_ACTIONS", [
  "narrow-an-over-cap-expansion-by-link-type-by-keyboard",
  "run-an-over-cap-expansion-as-a-batch-job-by-keyboard",
] as const);

// ADR-151 (v0.5.2): the batch job's own panel, followed while it runs (`keyboard/batch-expansion.spec.ts`).
// Opened from the cap's refusal, which `CANVAS_CAP_ACTIONS` proves end to end.
export const BATCH_EXPANSION_ACTIONS = defineActionRegistry("BATCH_EXPANSION_ACTIONS", [
  "open-a-batch-jobs-view-by-keyboard",
  "try-a-failed-batch-job-again-by-keyboard",
  "close-the-batch-job-panel-by-keyboard",
] as const);

// ADR-115 E6, ADR-145 Amendment 12 (CARRIES 224): the rail's Help opens its panel from every view of the real
// Glass, not the Graph alone (`keyboard/help-every-view.spec.ts`).
export const HELP_ACTIONS = defineActionRegistry("HELP_ACTIONS", [
  "open-help-from-every-view-by-keyboard",
] as const);

// ADR-145 Amendment 17 (the owner's exception, 14 November 2026): the saved views panel the case line's *Saved views*
// opens (`keyboard/saved-views-panel.spec.ts`). The case line, the strip and its back link are case's own registries.
export const SAVED_VIEWS_PANEL_ACTIONS = defineActionRegistry("SAVED_VIEWS_PANEL_ACTIONS", [
  "open-a-saved-view-from-the-panel-by-keyboard",
  "open-the-whole-case-from-the-panel-by-keyboard",
] as const);

/** FC2 (R96, R97): the Analyse panel in the live graph's side column, on the GOV.UK pages: How are these connected? from From and To,
 * found by keyboard; the panel's tabs (How are these connected?, Query, Metrics) opened by keyboard; the chosen items connected from the
 * selection bar and from the selection's menu. `keyboard/analyse.spec.ts`. */
export const ANALYSE_ACTIONS = defineActionRegistry("ANALYSE_ACTIONS", [
  "find-how-two-items-are-connected-by-keyboard",
  "open-the-analyse-tabs-by-keyboard",
  // R97: Analyse on 2 to 25 chosen items, from the graph's selection bar, and from the selection's menu (the review of FC2, M1, M4).
  "connect-the-chosen-from-the-selection-bar-by-keyboard",
  "connect-the-chosen-from-the-selection-menu-by-keyboard",
  // FC1 (the owner's R96, the conductor's ruling C-0154): Add them to the case, under a found route with items off the graph.
  "add-a-found-routes-items-to-the-case-by-keyboard",
] as const);
