# 02 — The Glass (Frontend)

## 1. Stack

| Concern | Choice | Licence | Why |
| --- | --- | --- | --- |
| Framework | React 19 + TypeScript, Vite (React 18 until the owner's dependency upgrade of 19 October 2026), for the React workspace: the default theme's analysis, service and Admin (ADR-152 decision 1) | MIT | Largest pool of maintainers; the requirement is a long-lived platform, not a clever one |
| Server-rendered pages | The `pages` service (`apps/pages`): Node, Express, Nunjucks, esbuild bundles of plain TypeScript modules, no React; GOV.UK Frontend in the GOV.UK tree only (ADR-152 decisions 1, 2, 6) | MIT, BSD-2-Clause (licences verified at install, `00_ARCHITECTURE.md` §7) | The Ingest Studio in both themes, and every function in the GOV.UK theme; the form a department's developers already work in |
| Graph data model | graphology (0.26.0 in the budget page, `apps/pages`, pinned exactly: slice GG2a) | MIT | Typed graph structure, and its algorithm packages give the browser compute tier for free |
| Graph rendering | **Sigma.js 4** (WebGL 2), **one version in both front ends** (ADR-002 Amendment 1, ADR-152 decision 9 and Amendment 5): the React workspace on it since slice WS4b, and the `pages` modules on the same version; no release ships two | MIT (Sigma 4, with what it brings: `events`, `graphology-utils`, MIT; it passes `make licence-check`'s code gate) | See ADR-002. Scale ceiling is the binding constraint |
| Map | **MapLibre GL JS** | BSD-3 | Vector tiles, offline tile support, and `@sigma/layer-maplibre` projects the graph onto it |
| Charts | Apache ECharts | Apache-2.0 | Histograms and timeline density; canvas-rendered, handles the row counts |
| Tables | TanStack Table (headless) | MIT | Virtualised; styling stays ours |
| State | Zustand + Immer | MIT | The working set is one store; avoid a framework that fights a 50k-node object |
| Data fetching | TanStack Query | MIT | |
| Worker orchestration | Comlink | Apache-2.0 | Layout and metrics run off the main thread |

No component library. The design system in `packages/design/tokens.css` is specific enough that a generic
kit would be fought rather than used. Build the twenty primitives listed in §8.

**Two trees (ADR-152).** The Glass is built two ways. The React workspace (`apps/workspace`) serves the
default theme's analysis, service and Admin. The `pages` service (`apps/pages`) serves server-rendered
pages: the Ingest Studio in both themes (`tree-default`, `tree-govuk`) and every function in the GOV.UK
theme (`tree-govuk`). Logic shared by all of them is plain TypeScript in `packages/glass-shared`, which
imports no React, no `sigma`, no `@sigma/*` and no `maplibre-gl`. Which tree a deployment serves is
`appearance.brand`. Everything in this document about the workspace holds for the React workspace; a
rule about what a screen does holds for both trees (ADR-152 I6, I8).

**The browser needs WebGL 2** (the owner's ruling D280, question 2). Everything the Glass draws with the graph renderer or the map
renderer needs it: the network canvas, the Ingest Studio's graph preview and the Map view, in both trees. Sigma 4 has no WebGL 1
path, as MapLibre 6 has none (ADR-014 Amendment 2, item 4). There is no second renderer for a browser without it. The Map view says
so in words where it is missing. **The network canvas and the Studio's graph preview do not yet show such a message.**

### Why Sigma.js rather than Cytoscape.js

Both the research brief and the Gemini specification nominate Cytoscape.js, with the Gemini
version adding a WebGL "fallback" that transitions to Sigma.js above 10,000 nodes.

Shipping two renderers is the problem. Every node state in the design system — nine channels,
three provenance strokes, six interaction states, dimming by oklab mix — would need two
implementations that must agree pixel-for-pixel, or analysts will see the picture change when
they cross a threshold they cannot see. That is a permanent maintenance tax paid against the
maintainability constraint, and the failure mode is subtle rather than loud.

Pick one, and pick the one whose ceiling is higher. Sigma.js v3 renders via WebGL with
graphology as the data layer; the practical ceiling is in the hundreds of thousands of nodes
where Cytoscape's canvas renderer degrades around ten thousand. The 50k working-set cap sits
inside Sigma's comfortable range and outside Cytoscape's.

The cost is real and should be understood before the decision is accepted: custom node
rendering in Sigma means writing WebGL programs, where Cytoscape offers CSS-like styling. Three
things make that cost affordable here:

- The design system's node vocabulary is deliberately small — a fill from nine channels, one of
  a handful of shapes, and a stroke that varies in width and dash pattern. That is one
  parameterised program, not nine.
- Sigma v3 ships the plugins this design needs: `@sigma/node-border`, `@sigma/edge-curve`,
  `@sigma/node-image`, `@sigma/export-image`, `@sigma/layer-maplibre`.
- Labels, hover cards and context menus are DOM overlays positioned from Sigma's camera, not
  WebGL. The rich parts stay in HTML where they are easy.

Cytoscape.js remains a dependency for nothing. If a specific layout algorithm is wanted from its
ecosystem, port the algorithm, not the renderer.

### 1.1 Semantic zoom: cluster overview to individual link

Moving between the shape of the whole network and the detail of one relationship is the core
navigation of link analysis, so it is specified rather than left to the renderer's defaults.

The renderer choice does not compromise it. Zoom and pan is where WebGL is strongest — the camera
transform is a GPU uniform, so panning a 50,000-node set holds 60 fps where a canvas renderer is
re-rasterising every element on the CPU. The axis the analyst actually feels is smoothness at
scale, and that improves rather than degrades.

What produces the *semantic* behaviour — different information at different zoom levels — is not
a built-in on either library. It is `nodeReducer` and `edgeReducer`, functions Sigma calls per
element per frame, returning the display attributes for the current camera ratio. That is a
deliberate hook, and it gives finer control than a stylesheet would.

Four zoom bands, all driven from the reducers:

| Band | Camera | Nodes | Edges | Labels |
| --- | --- | --- | --- | --- |
| **Overview** | zoomed out | Community hulls drawn; nodes at minimum radius (above 10,000 nodes: dots, ADR-119) | Only above the strength filter; aggregated between hulls (above 10,000 links: one link per pair of communities, ADR-119) | None |
| **Structure** | mid | Full channel fill and shape (above 10,000 nodes: a dot in the channel colour, ADR-119) | All edges, width by weight (above 10,000 links: one link per pair of communities, ADR-119) | Top-degree nodes only |
| **Neighbourhood** | in | Full node vocabulary, all six states | Directional arrows, curved parallel edges via `@sigma/edge-curve` | All node labels |
| **Link detail** | closest | Node labels plus key properties | Per-edge label: type, occurrence count, interval | Edge labels on |

A large case (more than 10,000 links) opens grouped by community, as Clustered bubbles, so the links
between communities run between real groups; a selected or emphasised node, and a selected or
on-path link, are always drawn in full (ADR-119).

Two exceptions to the Labels column, so that nodes can be told apart (ADR-071): a view of 40 nodes or
fewer names every node at any zoom, and a node that is selected, under the pointer or on a found
path is always named.

The GOV.UK pages' live graph differs from the 40-node line above (R241, the owner's ruling R248, "Organic A"): up to 25
items it names every item; above 25 it always names the items chosen and those on a route lit (a found path), then their neighbours and the most linked, each of those only where its
name lies clear of every other drawn name and inside the room the legend leaves, and names any other item while the pointer is
on it or once it is chosen. The page says how many it names, in words beside the canvas ("Labels shown for 25 of 47 items.
Hover or choose an item to see its name."), which is the canvas's description for a screen reader. Past 200 items Sigma's own
label thinning applies, as before. The drawing is fitted by its items alone while names are thinned. Tests:
`graph-organic.spec.ts` GO1 to GO4 and `live-label-thinning.test.ts` LT1 to LT8.

Three rules that make the transitions usable rather than jarring:

- **Nothing appears or disappears abruptly.** Labels and edges fade across a band boundary rather
  than popping, and the thresholds are set so that a band change never coincides with the
  natural resting zoom of a common layout.
- **Zoom never changes what exists, only what is drawn.** An edge hidden at Overview is still in
  the working set, still counted in the status bar, still selectable by search. Zoom is not a
  filter, and the two must never be confused — a filter dims and reports; zoom just draws less.
- **`hideEdgesOnMove` during interaction, never at rest.** Dropping edges while the camera is
  moving is what buys the frame budget at 250,000 edges. They return the moment the camera
  settles.

Inspecting one link does not depend on the canvas at all. **Selecting** a link (a click within a
few pixels of it, or `L` / `Shift+L` from a focused node) highlights it and shows its type, the
direction between its ends, occurrence count, dates, provenance and contributing source records in
the Inspector. *Corrected 3 October 2026 (ADR-064): this paragraph said hovering or selecting an
edge opened a DOM overlay at the pointer. Hovering opened it under the pointer, so the next click
landed on the overlay and a link could not be selected; hovering now opens nothing, and the details
live in the Inspector.* A selected link can be hidden from the view (Delete); that is a view setting
for the browser tab, not a change to the working set.

**Notes on a link (ADR-075).** With a link selected, the Inspector shows a **Notes** section under its
details: a box to add a note (Add note, or Ctrl/Cmd+Enter), then the notes newest first, each with its
author and time. Everyone who can see the link sees its notes, and the section says so. On a note of
their own an analyst has **Edit** (Save, or Escape to cancel) and **Delete** (asks "Confirm delete"
first); other people's notes have neither. A failed save keeps what was typed and says why. A link
that is not in the person's view shows "This link is not in your view" and no box. The section is
offered only while a case is open. Keyboard: every step is reachable without a mouse (rule 13,
`keyboard/link-notes.spec.ts`).

**Changing a link and its history (ADR-080, §3.1f).** Under a selected link that is not a same-as or
not-the-same link the Inspector also shows **Change this link…** (a form: type, details, dates,
records behind it and a required reason) and a **Change history** list. A same-as link is not edited:
it is confirmed or marked as not the same from its menu.

**Zoom-dependent clustering is a data operation, not a rendering one.** Collapsing a community
into a meta-node, or expanding it back, happens in graphology and produces a real change to the
working set with an entry in the step history. It behaves identically whichever renderer draws
it, so it was never part of this decision.

**Resolution clustering is a separate, unrelated sense of "cluster," and neither this document nor
the Inspector's own tab list (§2) ever named a rendering convention for it — recorded here
directly, rather than left implicit.** A community (above) is a Louvain/analytics grouping
(`06_DECISIONS.md` ADR-029 — Leiden is unavailable on either compute tier), rendered as a
translucent hull. A resolution cluster (`Node.resolution.cluster_id`, `01_DOMAIN_MODEL.md`
§4) is the query-time collapse of `SAME_AS` edges scoring above the session's τ — a different axis
entirely, and the two must never share a visual channel or an analyst could not tell which kind of
grouping they were looking at.

*Collapse (B9).* Every node sharing a `cluster_id` with at least one other co-locates at
the cluster's own anchor position and gains a second, independent `@sigma/node-border` ring (never
the same attribute the interaction-state ring — on-path/selected/hover — already owns, so both can
show on one node at once). A node whose cluster splits back apart returns to where it was before it was
joined, and the layout then runs so each node has a place of its own, rather than staying wherever a
previous merge left it (the Fixture Corp walkthrough found nodes staying stacked; ADR-080
Amendment 2). This is the picture the
threshold control's own change-summary counts (`merged`/`split`/`affected`) must agree with.

*Explanation (B10).* `GET .../resolution/explain/{cluster_id}` — the per-comparison match
weights behind a cluster — renders in a transient `Popover` overlay anchored to the triggering
canvas position, the same shape edge inspection (above) already uses, opened from a cluster-aware
item in the existing radial menu. Not an Inspector tab (none is named "Resolution," and inventing
one pre-empts the Dossier, B6's own, larger, permanent surface for exactly this class of
content) and not a modal. A row is omitted, never shown redacted, if the render cannot independently
confirm both endpoints of a pairwise comparison from the response's own `member_node_ids` and this
session's already-access-controlled local graph — belt and braces against a node id the API
technically cleared but this client has not yet synced, or against a future regression, not a
claim that the API itself is untrusted.

*Highlighting (B6).* This document had no rendering convention for message-span
highlighting — recorded here directly, not left implicit. A highlighted span never
gets a solid channel fill behind its text: that is exactly what would risk the contrast floor over
dense prose, so instead it reuses the same "8% channel opacity" convention already specified for
the community-hull overlay above (§3.2), composed via CSS `color-mix()` against the entity's own
channel token rather than a solid background — theme-aware for free, since it mixes against the
already theme-aware surface a span sits on rather than computing a fixed colour once. Text colour
is never touched, so a highlighted run introduces no new foreground/background pairing for
axe-core's contrast check to evaluate at all; the only new visual element is the run's own
underline, reusing the canvas's existing solid/dashed `provenanceStroke` distinction (asserted/
inferred) rather than a second visual language for the same fact. As with the explain-cluster row
above, a span naming a node the requesting principal cannot see is never returned by the Conduit
in the first place (`03_CONDUIT_MIDDLEWARE.md` §3.6) — omitted, not rendered redacted — so the
Dossier itself needs no separate leak-defense filter the way `visiblePairs` gives the explain
overlay one; there is nothing to filter client-side because the array it receives is already
narrowed.

## 2. Workspace layout

```
┌────────────────────────────────────────────────────────────────────────────────────┐
│                     OFFICIAL — the highest marking in view                         │ strip, 20px
├────────────────────────────────────────────────────────────────────────────────────┤
│ ◆ Osprey  Glass|Studio|Admin [Search… /] Graph·Map·Drawing board·Reports·More ▾ 👤 │ top bar, 44px
├────────────────────────────────────────────────────────────────────────────────────┤
│ You are in the Glass · Case 4471 ▾ · Saved views (2) · reads Prison intel  ↗       │ banner, 32px
├──┬───────────────────────────────────────────────────┬─────────────────────────────┤
│▣ │ Resolution: ●Balanced            (view toolbar)   │ ▾ Inspector              ⋯  │ header, 28px
│◷ ├───────────────────────────────────────────────────┤ ▸ Properties                │
│↺ │  CANVAS — Graph · Map · Messages                  │ ▸ Relationships             │
│⇪ │                                                   │ ▸ Provenance                │
│  │  Selection drives the inspector.                  ├─────────────────────────────┤
│  │  Every filter dims, never removes.                │ ▸ Metrics                ⋯  │
│  │                                                   ├─────────────────────────────┤
│  │ [3 selected  Expand  Save as a view  Remove  Clear]│ ▸ Query builder          ⋯  │
│  ├───────────────────────────────────────────────────┤                             │
│  │ ▸ Timeline ▁▂▅▃▁▆▂  2001-05-14 to 2001-12-03 (34px)│                             │
├──┴───────────────────────────────────────────────────┴─────────────────────────────┤
│ 12,481 nodes  38,902 edges  214 dimmed by filter  This case holds material you are not cleared to see.  │
└────────────────────────────────────────────────────────────────────────────────────┘
```

The rail on the left (48px with 36px buttons, DESIGN.md v0.3 §5a; ADR-097 step 1) holds the panels opened beside the
current view, and only those (the owner's navigation decision of 13 November 2026, ADR-145 Amendment 15, amending
Amendments 2 and 12): *Explore* (where to start in the case's data, ADR-100, §3.1), *Ask & Chat* (the case's questions
to the model, ADR-098, §3.1; named *Questions* until Amendment 12) and *History*, then *Help* and *Show names*. *Cases*,
*Dashboards* (now the view switch's *Reports*) and *⋯ Explore Details* (whose *Ownership* and *Connection strength* are
now under *More*) left it. An opener is never pressed: it is expanded while its panel is open (`aria-expanded`;
`aria-haspopup="dialog"` for a drawer's), a second press closes it, and opening or closing a panel never changes the view
(`shell/railLayout.ts`'s `railMark`). Closing a panel, by its opener, Escape or its *Close*, returns focus to the opener.
*Ask & Chat* opens a drawer too, whose *Expand* turns it into a page over the view (§2.0d, ADR-145 Amendments 18 and 20).
Every drawer opens under the top bar and the context row, never over the navigation they carry (ADR-145 Amendment 14
decision 2, `design/primitives/Drawer.tsx`). The rail's **Help** (and `?`) opens the keys panel, with the user
guide's link, over whichever view is on screen, and a second press, Esc or its × closes it (Amendment
12). Monitoring (the one alert queue, its rules, the watches, held rows and the rule
audit — ADR-109, ADR-133, §3.3) is no longer the Glass's: it is *Rules and Monitoring*, a place of its
own (§2.0a; ADR-146 decision 2). The rail is the Glass's alone:
the Ingest Studio has no rail, and *Ingest Studio*, *Admin* and *Proposed types* left it for the place
switcher (§2.0, ADR-145 decision 1). Each is an icon button whose accessible name is its label;
*Show names* widens the rail to show the labels and *Hide names* narrows it again. The switcher's
*Rules and Monitoring* carries the case's open, claimed and closing alerts as a count (said in its name,
"Rules and Monitoring 3 open"), and *Help*, above *Show names*,
opens the **welcome panel** (ADR-115 E6) over whichever view is on screen, and closes it again (ADR-145
Amendment 12): under the canvas toolbar's left on the graph, the map and the matrix, at the top left of
any other view (320px, 280 below 1100; a shadow, no hairline). It says what the canvas holds, offers the case's three latest history steps to pick up from
(each restored as the History drawer restores one) and the keys worth knowing (`/`, the arrows, Enter, F,
Escape, `?`) and links the user guide. At sign-in it opens on the graph alone, until the person closes it
once (by ×, Esc, Help or `?`; kept per person in this browser); `?` anywhere in the Glass but a text field
or a list box opens or closes it (`keyboard/shell.spec.ts`, `App.help.test.tsx`). The Cases panel, opened
from the case line (§2.0a), is a drawer with the open case's *Saved views (n)*, every case with its views (ADR-144
decision 5), and *Browse all cases*. The
**view toolbar** above the canvas holds what belongs to that view alone: the resolution threshold on
the Graph, *Add site* and *Draw boundary* on the Map. The **selection bar** at the foot of the canvas
appears when anything is selected (ADR-097 step 1; `keyboard/selection.spec.ts`), on the inverse
surface (the tooltip's `n11`-on-`surface-app` pairing) so it never reads as part of the right-click
menu, which sits on `surface-raised` (the owner, 9 October 2026). The timeline opens
folded: a 34px row — the chevron, *Timeline*, a small density strip of what the open timeline
holds and its date range in mono; open, its plot is 130px by default (DESIGN.md §5a; ADR-115 E4). Above the bar, the **classification strip** names the highest protective marking among what is
on screen, by the deployment's handling scheme's order, and is never hidden (`role="note"`, "Protective
marking"). Chrome is these four rows — strip, bar, the context banner (ADR-145 decision 2, §2.0a), view
toolbar — and no more (ADR-097 Amendment 1); the strip's, the bar's and the toolbar's heights are DESIGN.md v0.3 §5a's (20, 44, 36; ADR-115 decision 9) and checked
(`keyboard/shell.spec.ts`, `design/shellSizes.test.ts`). The right panel is 340px by default and
resizable from 300 to 480; at a viewport of 1200px or wider it docks, open; below, it starts closed
and opens over the canvas (a shadow, no hairline), and the canvas toolbar's *Details* opens and closes
it either way (ADR-115 E4). The status bar (26px) sets its counts as pairs 16px apart, with no
separator, and a tip at the right with *Next tip*, outside the counts' live region.

**Under an Ask & Chat answer (v0.6.0 #5, the owner's closed list).** When an answer's markers (`[G-n]`, `[S-n]`) stand
for any item, two actions follow its facts (`questions/AnswerActions.tsx`, mounted in the answer's own body, so a
closed answer hides them):
- **Show all on graph** puts every item the markers stand for on the case's canvas and selects them together, the
  camera on the first (`questions/showAnswer.ts`, which `App.tsx` and the keyboard harness share). It closes a saved
  view open over the canvas first, since the items go on the case. The items are read by id on the Conduit as this
  reader may see them (`POST …/working-set/add-by-ids`, `03_CONDUIT_MIDDLEWARE.md`). What it cannot show is said as a
  count, "n of this answer's items could not be shown.", and never named: a node hidden from the reader or no longer
  held, and a link whose two ends the reader cannot both see (the orchestrator's ruling, 15 November 2026). Past the
  working set's cap nothing is added, and the refusal says its figures and points to *Save as a view* "under the answer
  in Ask & Chat" (rule 2): said over the graph, after Ask & Chat has gone (§2.0d), it names where that action is.
- **Save as a view** opens the *Save as a view* form under the answer, named after its question ("Answer: …", cut at a
  word past 72 characters), and saves the answer's nodes as a saved view of the case, private until shared (ADR-144;
  the case line's *Saved views (n)* counts it). It isn't offered for an answer that stands for links alone.

Proved by:
- `keyboard/questions.spec.ts`, on the real canvas by keyboard: every item selected, one not shown counted; the cap's
  figures with nothing added; the form named and saved;
- `src/questions/AnswerActions.test.tsx`;
- `tests/services/api/working_set/test_add_by_ids.py`, over the real `WorkingSetService`: hidden and absent alike,
  never named, the half-seen link, the cap;
- the route case in `test_explore_routes.py`;
- the every-harness scan of `questions-harness.html case=1&save=1` in the three looks.

Four rules govern this layout, and they are what make it an analytical workspace rather than a
set of widgets:

1. **One working set, many views.** Graph, Map and Matrix are three renderings of the same
   graphology instance. Switching view never refetches and never loses selection.
2. **Filters dim, they do not remove.** A filtered node stays in place at 12% channel mix with
   its label dropped. Removing nodes destroys the analyst's spatial memory of the network, which
   is most of what they are actually using to navigate.
3. **Everything cross-filters.** The brushed window's own fill is translucent (a 12% tint of its
   border's token), never an opaque surface — the selected zone is the one whose trend the analyst
   wants to read, so its bars stay visible while everything outside dims (the owner, 9 October
   2026; `Timeline.test.tsx`'s translucent-fill case). A brush on the timeline dims the graph, restricts the map and
   recomputes the histograms. A lasso on the canvas filters the timeline. A histogram bar click
   filters everything. This is the Gotham pattern and it is the core interaction of the product.
   It holds however the analyst signed in: the deployed Glass gets its token after it opens, so
   the brush's dimming is proven to reach the status bar on that path
   (`App.crossfilter.test.tsx`; found 8 October 2026, when it dimmed nothing there).
4. **The status bar never lies.** The count of dimmed items is always visible, as a pair, its number
   in mono beside its words in the UI face, pairs set 16px apart with no separator (ADR-115 E4).
   Material withheld by handling is never counted: when the case holds any, the status bar says so in
   one standing sentence, "This case holds material you are not cleared to see.", with no number
   (ADR-124 decision 5). An analyst must never be able to mistake a filtered picture for a complete
   one, and must never learn from it how much is hidden or where.
5. **The signed-in principal's own identity is always visible, informationally only.** A button
   at the right-hand end of the top bar reading `<user name> · <clearance>` (e.g.
   `analyst-1 · OFFICIAL`; the subject when the token has no user name). The clearance is never
   cut short. Opening the button shows the subject, clearance and unit, and a `Sign out` control
   (`06_DECISIONS.md` ADR-065). Added by `06_DECISIONS.md`
   ADR-050, whose own objection 9 found this document silent on the element its design put here;
   this is that gap closed, not a decision made only in the ADR. Rule 3 stands unchanged: the
   Glass reads `sub` and `clearance` from the signed token and displays them, and derives nothing
   from either — a principal with a lower clearance sees exactly the same controls, differing only
   in what the Conduit itself returns. `Sign out` ends the session at the identity provider
   (`end_session_endpoint`) and clears the Glass's own memory and session storage; it does not
   itself alter what any control shows.

**What the column opens with (ADR-145 decision 4, Amendment 2).** Until the analyst folds or opens a
panel, the right-hand column opens with the Inspector only; Metrics and the Query builder are folded
beneath it, in their order, each opened by one press on its name (and on the Graph, *Find
connections*). What the analyst folds or opens is kept in this browser, as before. The column then
shows the Inspector's parts alone: at most 7 for a node, 6 for a link, where with every panel open it
showed up to 13 (`keyboard/case-screen-parts.spec.ts`).

**Hiding panels (ADR-082).** The right-hand column (the Inspector with the metrics and the query
builder) and the timeline can each be hidden with a *Hide* button and brought back with *Show*. The
right-hand column can also be opened to the **full width** of the work area, over the canvas, so a
wide query has room, and returned with *Normal width*. Hidden contents stay mounted and keep what the
analyst typed or brushed. The choice belongs to the browser tab: it is not stored, and each panel
opens in its normal state on reload. Every one of these buttons is reachable by keyboard
(`keyboard/panel-frames.spec.ts`).

**Reordering panels (ADR-085; header from ADR-097 step 1).** The three panels of the right-hand column
(the Inspector, the Metrics panel and the Query builder) can be put in any order. Each has one header row
(28px, a hairline below; the row itself is what a pointer drags — no grip glyph, ADR-115 E4): the panel's name at `--fs-12` 600 in secondary text, and a menu
button, *Arrange the {panel}*, whose menu holds *Move up* and *Move down*. The panel's own title is not
drawn a second time inside it. Dragging the header onto another panel's place does the same as the
buttons, and Alt+Up and Alt+Down with focus on the header move the panel without opening the menu. The
top panel's *Move up* and the bottom panel's *Move down* are shown as unavailable but keep focus. The
order is kept in this browser for this analyst (localStorage, as the theme is), is never sent to the
server and is not part of the case; a panel the current view does not draw keeps its place for when it
returns, and a stored order can never lose or duplicate a panel. The timeline is not part of the set and
nothing floats. Both routes are reachable by keyboard (`keyboard/panel-frames.spec.ts`).

**Folding a whole panel (owner, 6 October 2026).** The panel's name in its header is a disclosure button
(a chevron, `aria-expanded`): pressed, the panel folds to its header and its height goes to the panels still
open; the last panel still open takes what is left. A folded panel's contents stay mounted, so nothing
half-written in it is lost. What is folded is kept in this browser, beside the order. Reachable by keyboard
(`keyboard/panel-frames.spec.ts`).

**Each panel folds into parts (ADR-096).** The Inspector, the Query builder and the Metrics panel each
have their own accordion: every part sits in a hairline box (`--border-subtle`, `--r-control`) under a
header row (`--fs-12` 600, a chevron on the left that turns when open), and a part folds within its own
panel only. Each panel opens on its preview and folds the rest: the Inspector a link's *Details* (then
*Change this link*, *Notes*, the link's *Emails*, *Messages* or *Events*, *Change history*) or a node's
*Properties* (then *Picture*, *Relationships*, *Shares contacts*, *Neighbourhood risk*, *Provenance*,
*Source*, *Judgements*; with no node, *Judgements* open); the Query
builder its *Pattern* with *Preview* and *Run* (then *Add to the pattern*, *Connect* once there are two
nodes, *Save and load*); Metrics its *Ranking* (then *Community detection*, *Filter*). Parts open independently.
A link-menu choice opens its part; opening *Change this link* opens the form. A folded part keeps what
is half-written in it. The three panels are denser than the rest of the Glass: body and controls at
`--fs-12`, titles at `--fs-13`, padding at `--sp-8` and `--sp-4`. Reachable by keyboard
(`keyboard/inspector.spec.ts`, `keyboard/query-builder.spec.ts`, `keyboard/metrics-panel.spec.ts`).

**What the Inspector shows (ADR-097 step 1).** With **one node** selected, its header is the node as
the canvas draws it (shape in its channel's colour, then the type), its name as a literal value in
mono and its own marking as a badge (ADR-115 E4); its parts are *Properties* (open, keys in a 96px
column), *Picture* (only for a type a picture may depict, §3),
*Relationships* (its links in view, by type, most first; then "Drawn in this view. Expand counts the
rest in the store before anything is drawn." and *Expand*, which goes through the canvas's own
preview and cap), *Shares contacts*, *Neighbourhood risk*
(ADR-109 phase E, below), *Provenance* (with the stroke the canvas draws it with), *Source* and
*Judgements*. With **several**, they are shown together, not the first
alone: *Summary* (open: counts by type, and every property they all share with one value), *Selected*
(ADR-093's list: centre on one, take one out) and *Links between them (n)*, by type. With
**nothing** selected: "Select a node, or press / to search." — and `/` anywhere outside a text field
moves focus to search (`keyboard/shell.spec.ts`).

**Resizing panels (ADR-086).** Every panel edge is a sash, as in VS Code: the edge between the canvas
and the right-hand column sets the column's width, the edge below each stacked panel but the last sets
that panel's height (the last takes what is left), and the edge above the timeline sets its height. A
sash is dragged with the pointer or, by keyboard, reached with Tab and moved with the arrow keys (16
pixels, 64 with Shift); Home or a double-click resets it. The column stays at least 300 pixels wide (the
owner's ruling of 24 November 2026; the code's `MIN_SIDE_WIDTH` is 300, and a width set below it is raised to it, not
refused) and the canvas at least 320; a stacked panel at least 48 pixels tall; the timeline between 96 pixels and
seven tenths of the window. The sizes are kept in this browser for this analyst (localStorage, beside
the panel order), never sent and not part of the case. The canvas, the timeline and the map redraw to
their new box at once. Reachable by keyboard (`keyboard/panel-frames.spec.ts`).

**The ten panel actions (slice PL8, the owner's rulings of 24 November 2026).** What each of the ten actions of
`PANEL_FRAME_ACTIONS` (`packages/glass-shared/src/keyboard/actionRegistry.ts`) keeps, the state a panel opens in, and
the state with no script. *Kept* is **tab only** (the choice belongs to this tab and is not stored: each panel opens in
its normal state on reload) or **this browser** (localStorage, under the key named in *Normal state*, for this analyst, never sent and not
part of the case). The server-rendered pages' panel frame (`packages/glass-shared/src/layout/panelFrameStore.ts`, no
React, no inline style) does what this table says, and the code declares the *Kept* column in `PANEL_ACTION_STORAGE`;
`tests/glass_trees/test_panel_frame_spec_table.py` fails if the two differ. **With no script nothing here runs, and nothing reads this browser's storage: every
panel is open, at its default size and in its default order as the *Scripts off* column says row by row (a panel that normally starts shut
is open, since nothing could open it), and the markup carries no control for any of these actions** (the owner: "scripts
off: every panel open in its normal state, no controls"). Where the React workspace's own behaviour differs from this
table, this table wins (the owner: "spec/02 wins action by action").

| Action id | Kept | Normal state | Scripts off |
| --- | --- | --- | --- |
| `hide-and-show-the-side-panel-by-keyboard` | this browser | Under `ospreyflow.side-panel-hidden`: Open and docked at a viewport of 1200px or wider; closed, opening over the canvas, below it. Hidden, the column leaves a strip where it was with a visible *Show the side column* button (the owner, 5 December 2026: Hide is remembered per person; ADR-082 Amendment 1); a stored value that is not `true` or `false` is ignored | Open, as at a wide viewport, with no control |
| `open-the-side-panel-to-the-full-width-and-return-by-keyboard` | tab only | Normal width (340px, or the width kept below), not full | Open at its normal width, with no control |
| `hide-and-show-the-timeline-by-keyboard` | tab only | Folded: the 34px row alone | Open, its plot shown at 130px (the default), with no control |
| `move-a-side-panel-up-and-down-by-keyboard` | this browser | Under `ospreyflow.side-panel-order`: The Inspector, Metrics, Query builder, then Find connections | Open in the default order, with no control |
| `move-a-side-panel-with-alt-arrows-by-keyboard` | this browser | Under `ospreyflow.side-panel-order`: The same order and the same store as the menu's *Move up* and *Move down* | Open in the default order, with no control |
| `fold-a-side-panel-by-keyboard` | this browser | Under `ospreyflow.side-panels-folded`: The Inspector open, the other panels folded beneath it (a value that is not a list of panels is ignored and this is used) | Every panel open (unfolded), since a folded panel could not be opened with no control |
| `resize-the-side-panel-by-keyboard` | this browser | Under `ospreyflow.layout-sizes`: 340px wide, held between 300 and 480 (a width below 300 is raised to 300) and leaving the canvas 320. **Narrow** (a toggle beside Hide, pressed while the column is at its floor) sets it to 300px, and pressed again back to 340px, through the same writer, so it is remembered as the width is (the owner, 5 December 2026; ADR-082 Amendment 1) | Open at 340px, with no control |
| `resize-a-stacked-panel-by-keyboard` | this browser | Under `ospreyflow.layout-sizes`: No height of its own: the open panels share the column; a height is at least 48px | Open, sharing the column, with no control |
| `resize-the-timeline-by-keyboard` | this browser | Under `ospreyflow.layout-sizes`: 130px plot, held between 96px and seven tenths of the window | Open at 130px (the default), with no control |
| `close-and-open-the-details-panel-by-keyboard` | tab only | The canvas toolbar's *Details* open when the side panel is open (docked or overlaid) | Open, with no control |

A stored value that is missing, corrupt or not of the shape expected is ignored, never an error: the normal state is
used. Where the browser gives no storage (a private window), a change lasts for the page, in memory. The upper limits
in the table (the timeline seven tenths of the window; the column leaving the canvas 320; a stacked panel the window's
height) are computed by the store from the live window at each resize, never from the page's markup, which cannot
follow a window that is resized after it is written; a bound a page passes can only lower them. Every write of a
size goes through one function in the store, and **that function stores only the size the analyst's own act asked for**
(a drag to a width, a key that moves a sash by a step, a typed size, Home's default; the owner, 25 November 2026). **A limit
or a page's bound changes what is drawn, never what is stored:** the React workspace reads the same stored sizes, so a size
lost to a small window or to one page's bound would be the analyst's own size lost for good. A kept size above today's limit
is therefore drawn at the limit and left as it is kept; reading what is kept, drawing, a window resize and a resize
call write nothing. A key that would change nothing on the screen (a grow key at the limit or the bound) stores nothing; a key
that carries a sash past the limit stores the size it asked for (one step at most beyond what was drawn), which is drawn at the limit. A size still at its
default (340px, 130px) that a small window cannot hold is shown at the window's limit and is not stored. Home is a reset: it
stores the default (340px, 130px), which the sash draws held to the window's limit and the page's bound, and never stores the
limit or the bound in its place, so a later page with no bound, or a reload in a roomy window, opens at the default.

### 2.0 The top bar (ADR-065; rebuilt by ADR-097 step 1)

Under the GOV.UK brand (ADR-132) the GOV.UK header and the phase banner stand above the
classification strip, and the GOV.UK footer below the workspace; the top bar below is the same bar,
with the same controls and names, re-themed by the tokens. There is no service-name band (GOV.UK's
service navigation) under the header: the owner removed it everywhere on 4 November 2026 to give the
workspace its height back (ADR-132 Amendment 5). The service's name is in the page title,
"<service> – GOV.UK", on the Glass and on the sign-in page alike. On every workspace screen (every place,
Admin included, but not Home or the sign-in page) the header and the banner are compact (ADR-132
Amendment 8): the header 33 pixels with a 20-pixel logo, its place links kept at 24 pixels; the
banner one 23-pixel line in 14-pixel type, its words and its *Service phase* region unchanged. The
classification strip and this bar are untouched. Off gov.uk the header's logo is the GOV.UK word mark alone, with no crown, on
every page and on the sign-in page, as the footer carries nothing of the Crown there (ADR-132 Amendments 7
and 8).

One row, 40px. From the left:

- **The mark**: the solid-cut osprey in brass and the word *Osprey* (`spec/design/`); a button back to
  Home (ADR-114 Amendment 5 point 9).
- **The place switcher** (§2.0a): a navigation named *Places* listing the places the person's rights
  open, the one on screen marked as the current page. Under the GOV.UK brand it stands inside the
  GOV.UK header instead, not in this bar.
- **The case menu**, `<name> ▾` (its accessible name keeps `Case: <name>`; at least 240px wide, ADR-097
  step 3), now in the **context banner** under the bar (§2.0a): opens the cases the account can reach
  (the open one marked), `New case`, and last `All cases`: in the Glass it opens the Cases panel, and closing that
  panel returns focus to the case menu; in the Ingest Studio and Rules and Monitoring it opens the case picker, whose
  choice keeps the place (ADR-145 Amendment 15). The name may be cut short with an ellipsis; its
  full text is the button's title. The Ingest Studio's own "Data loaded from this studio goes into"
  row uses the same menu.
- **Search**, with its **Filters** control as an icon inside the box at its right-hand end (a small
  count beside it when filters are on). Its accessible name is still `Filters`, or `Filters (n)`.
  Choosing a result draws it with everything within three links, counted first and asked about
  when large (ADR-070). `/` anywhere outside a text field moves focus to it (ADR-097 step 1).
  The "more match" hint is laid over the page under the box and fades after four seconds; the Filters
  panel is laid over the page too, so neither makes the bar taller (ADR-071).
  The box looks at each type's identifiers and its names and titles (a person's family and given
  names, an organisation's name, a place's name, a document's title) and never at a sensitive
  property; it starts after two characters and says `Type at least 2 characters to search.` while
  there is one (ADR-074). Enter on the typed words, no suggestion moved to, opens the search results page (§2.0c).
- **The view switch**, everything that replaces the main area, a segmented group named *View* (ADR-145
  Amendment 15, the owner's navigation decision): *Graph · Map · Drawing board · Reports*, and Messages when a
  dossier is open; then **More ▾** (named *More ways to show the case*, ADR-145 Amendment 17), a menu of *Matrix, Figures, Ownership, Connection strength*, one click
  away, named after the one of them that is open. *Reports* is the dashboards view (ADR-111 Amendment 3: Alert
  monitoring first, then the Superset boards); *Figures* is ADR-145 Amendment 4's. Exactly one view is current.
  What each person is offered is one list, `shell/railLayout.ts`'s `offeredViews`, read by `App.tsx` and the keyboard
  harnesses alike; a view not offered gives way to the landing view, or the first offered, so one stays current even
  when chosen before the rights arrived. A person offered none of the four (the built-in Administrator, offered
  Connection strength alone) has their views in the switch itself. The pressed one is drawn in primary text with a 2px underline, not in brass (ADR-097: brass is
  for the primary action, focus and the selection).
- **Build a report**, a link opening Superset in a new tab, straight after the view switch (after *Reports* where
  it is offered), for a holder of `manage_dashboards` where the deployment names Superset's address (ADR-145
  Amendment 15 decision 5). A builder offered no *Reports* (the built-in Administrator) has it after their own
  switch, since the right to build is the test, not the right to read.
- **Export**, for the whole case, on the Graph: one menu button, `Export ▾`, that opens the export panel
  (`aria-expanded`, not a pressed state; ADR-097 step 3).
- **The theme** is an item of the account menu (ADR-097 step 3); a button of its own stands just left
  of the account only where there is no account menu (the local development bypass). Either is
  **the theme button** (a worded button that names the theme a press
  switches to: `Light` while the page is dark, `Dark` once it is light; ADR-073): switches between the
  dark default and the light theme, per browser, never sent to the server (ADR-070). Under the
  GOV.UK brand the page is light only and there is no theme button (ADR-132). The choice is
  also kept in a cookie shared by every page of the deployment (the launcher, the sign-in page and the
  setup harness follow it and carry the same button; ADR-072).
- **The account**, at the right-hand end (item 5 above).

While the Ingest Studio is open the bar shows a brass line under it and drops what belongs only to
the Glass (search, the view switch, Export). Rules and Monitoring is a place of the switcher (§2.0a);
Ownership and Connection strength are under *More*, History is a panel of the rail; the resolution threshold, named **Match strictness** for what
the analyst sets with it (ADR-097 step 3), is a button in the canvas toolbar after Layout, naming its setting
and opening the slider (ADR-145 Amendment 19 decision 5); the Graph has no view toolbar row of its own. Search is at least 280px
wide.

**When the bar runs out of room it folds, and stays one line high** (the owner's ruling of 14 November 2026, ADR-115 Amendment 7, after
main's CI drew the bar 73 px high, two lines, at 1440 wide on Linux: a client's Windows or smaller screen would see
the same). What is used least leaves the bar first, in `shell/railLayout.ts`'s `BAR_FOLD_ORDER`: *Build a report*
into *More* (last in its menu, still a link in a new tab); then *Reports*, *Drawing board*, *Map* and a
dossier's *Messages*, each into *More*, ahead of its own four, in the switch's order; then the place switcher
into one menu named by the place open (not under GOV.UK, where the places stand in the GOV.UK header); *Graph*, the
landing view, last. A switch view the order does not name (the built-in Administrator's) folds just before *Graph*.
*More* names the folded view that is open, as it names its own. `TopBar` measures rather than using a
breakpoint, since what fits depends on the person's places, the case and the font as much as the window: it folds
one more while any item sits on a second line, starts again from none folded when the bar's width changes or a web
font arrives, each step before the screen is painted. Only with everything that folds folded do whole items wrap to a second
line (ADR-065 decision 6; ADR-115 Amendments 2 and 3), given room above and below; the account and its clearance never
leave the screen. Proved by `keyboard/top-bar.spec.ts` (one line, 44 high, at 1024 wide in the dark, light and GOV.UK
looks, for a reader of the four views and for one with every place and *Build a report*; one line with a wider font
forced; nothing folded at 1440 for the four views, and unfolded again on widening; at 924 folded, nothing leaving the
window; at 700 everything folded and two lines) and `keyboard/shell.spec.ts` (each
folded view chosen and the folded *Build a report* followed by keyboard, and a place chosen from the folded places;
rule 13).

Every menu opens on Enter or Space, closes on Escape (focus returns to its button), on a click
outside it, and when keyboard focus moves outside it, so it never traps a keyboard user.

### 2.0a Four places: the switcher, the context banner, Home (ADR-145 decisions 1–3, Amendment 4; ADR-146 decision 2)

This replaces "there is no application switch" (ADR-097 step 1), which this section said until
7 November 2026.

**The places.** *The Glass* (analysis: its views in the top bar's view switch, ADR-145 Amendment 15; *Drawing board* the drawing boards, §2.0b),
*Ingest Studio* (data: 1 Model · 2 Sources · 3 Pipelines · 4 Runs), *Rules and Monitoring* (alerts:
Alerts · What raises alerts · Held rows · Changes, the owner's M1) and *Admin*. One table,
`packages/glass-shared/src/shell/places.json`, names them, the single rights that open each, and what a place's
first read also `needs`; a place is offered to whoever holds any one of its rights and all it needs, and
nobody else: Rules and Monitoring for `triage_alerts` or `author_rules` with the queue's
`read_alert_queue` (ADR-146 Amendment 2; the *Rule author* role holds that right by the owner's ruling
of 8 November 2026, point 5), the Studio for the right its first read
needs (`edit_pipelines`, the recipe registry), Admin for the right of one of its built sections' first reads, the Glass for any
right a case's routes need. While the rights are not yet known, or
cannot be read, no place is offered, and Home says the rights could not be read. Every signed-in
person reaches the same sign-in; Home is no place, and lists the same places as cards (*Home*, under
§3.3). A hand-off from the launcher (`?view=ingest|admin`, §2.2) is only a wish: it opens that place
only if the rights open it, else Home or the Glass's landing view; Admin, a place of its own, opens
outside the case even with one open.

**Hiding is never the control (rule 3).** A place is offered to whoever its entry can serve, reading the
checks a route declares: the right its decorator names (`require_right`), the Studio role its signature
or its dependencies ask for (`require_studio_role`, `SourceAuthorDep`; a Studio role is a right), and
the administrator role (`require_admin_role`); a check inside a route's body is not read. A place
hidden from a person is one whose routes refuse them, but for a legacy role's own Studio actions
(`source_approver`'s publishing, `loader`'s running), which answer by their own rights and are recorded
as such. **Rules and Monitoring has a gate of its own**: its routes' own rights are held by people
ADR-146 decision 2 does not open it to (a Data Engineer's `deploy_rules`, an Administrator's
`read_rule_audit`), so every route of the place asks, after its own right, for `triage_alerts` or
`author_rules` (403 `place_required`), but the routes used outside it: the queue's list (Home, the
switcher's count) and the held rows' list, rejection and release (Home,
and the Studio's Runs). The Conduit's place-routes test
(`test_place_routes.py`, in the build tree) assigns every route to the place whose screens call it
(`/v1/admin/screening-lists` is Rules and Monitoring's, called by its screening lists); records what the routes answer each role, legacy role and right granted
singly (`packages/glass-shared/src/shell/placesByRole.json`, which the Glass's `placesFor` is held to); checks that `places.json`
names exactly the single rights that open each place and that a screen of that place uses each; checks
every call site the workspace's source names against its route's places; and calls every route of each
hidden place, which must not answer. Exempt, with their reasons there: the reference catalogues, which
any signed-in person may read (as `test_route_rights.py`, the route-rights test, records them), the
schedule preview, which computes run times from the text sent and reads no store, and the export
ledger's route (an Admin route), exempt only while no screen calls it.

What each role is offered (the owner's ruling of 7 November 2026; ADR-145 Amendment 1; ADR-146
Amendment 2): an **Analyst** the Glass and Rules and Monitoring; a **Data Engineer** the Glass, the Studio
and Admin (Admin › Operations, its `operate_schedules`); an **Administrator** Admin and the Glass (the
case list, for an orphaned case's sharing and removal, link-strength influencers; the rule audit returns
to them in Admin › Audit); a **Reports Viewer** the Glass; a **Rule author** Rules and Monitoring and the
Glass (whose Home reads the same queue), never the Studio; the **Super user** all four; of the legacy roles, `source_author` the Studio, and `source_approver`,
`loader` and `compliance` no place. No route moved place and no role lost a right. One route's right changed:
the Studio's pipeline-run history (`GET …/ingest/recipes/{id}/runs`) needs `run_pipelines` where it
needed `read_data_feeds`, so Analysts, Reports Viewers and `read_data_feeds` granted alone are no longer
answered on a Studio route no screen of theirs calls (the Glass's *Data feeds* keeps its own route). The Studio's dataset, upload,
schedule and refresh routes already asked for a Studio role besides their right, so they never
answered an Analyst or an Administrator.

**The switcher.** In the top bar after the mark, one button per place in the table's order, the current
one `aria-current="page"`. Choosing Admin leaves the case for the Admin place (it needs none); choosing
the Studio, or Rules and Monitoring, opens it on the open case; choosing the Glass returns to the Glass
view last open. *Rules and Monitoring* carries the open-alert count, taken as the reader (rule 7). Under the
GOV.UK brand the switcher stands inside the GOV.UK header (ADR-132 Amendment 6). GOV.UK Frontend 6.6.0's
`header` has no navigation (its parameters are the product name and the homepage link), so the header
carries a small local extension: one slot after the logo (`brand/govuk/GovukHeader.tsx`, drawn only in
the Glass's frame, not on the identity provider's sign-in page), styled on the header's own colours
(`shell/places.css`), recorded in ADR-145 Amendment 1.

**The context banner.** One row under the top bar (`shell/ContextBanner.tsx`; 41 pixels at 1440 wide
under the OspreyFlow brand, its controls 32), a region named by its first words:
- in the Glass, the case line (ADR-145 Amendment 15, replacing Amendment 13's *Graph · Drawing board* and its note):
  "You are in the Glass · Case ‹case menu› · Saved views (n) · reads ‹the case's datasets›", the word *Case*
  visible (hidden from assistive technology, whose name for the menu begins "Case:"). The case menu's last entry,
  *All cases*, opens the Cases panel (the open case's views, every case with its views, and *Browse all cases*);
  *Saved views (n)* opens the same panel with its views list focused. "reads …" names the case's datasets once
  in the row ("reads no dataset" for a case reading none): the case menu draws no scope badge beside it and the
  cross-link does not name them (ADR-145 Amendment 14 decision 4); while the datasets are read or refused, "reads"
  is not drawn and the badge stays. After *Saved views (n)* the line says what is on the canvas (ADR-145
  Amendment 19): "Whole case", or the open saved view with its tag, *Details ▾* and *Back to the whole case*
  (§3.1h). The line folds rather than wraps, in turn: the cross-link's short words, "reads …" ellipsised then out of
  sight (kept for a screen reader), the saved view's name ellipsised, the case menu ellipsised (down to 8em), "You
  are in the Glass" out of sight (still the region's name); only then do whole items wrap. *Saved views (n)*, the
  tag, *Details* and *Back to the whole case* never fold. With the view's toolbar hidden (Amendment 19 decision 6)
  it is one slim line, "Case ‹case menu› · Saved views (n) · ‹state› · Open in the Ingest Studio ↗ · Show toolbar";
- in the Studio: "You are in the Ingest Studio · for ‹case menu›";
- in Rules and Monitoring: "You are in Rules and Monitoring · ‹case menu›";
- in Admin: "You are in Admin".

The datasets are the case's, as `GET /v1/investigations/{id}/datasets` answers this reader. Not drawn
in the Studio: decision 2's "Dataset ‹name› ▾" — the Studio chooses its dataset itself, in its own
*Dataset* select, and naming it in the banner needs a hook in the Studio's screens (Lane 1's) — and that
dataset's "feeds n cases": no route gives a dataset's cases as the reader may see them, and a count
over cases they cannot see would break rule 7. A person
holding both the Glass and the Studio gets the **cross-link**: *Open this case's data in the Ingest Studio ↗*
(it does not name the dataset: the row names it once, in "reads …", ADR-145 Amendment 14 decision 4)
in the Glass, and *← Back to case ‹name› in the Glass* in the Studio, which returns to the open case
and the Glass's view last open (this replaces the Studio rail's *Back to the investigation*). Choosing
another case in the Studio reloads the page; the view to return to is kept in the tab's session
storage, so *Back* still returns to it (`shell/placeMemory.ts`). Messages is not kept: it is drawn for
one node, which a reload does not keep, so *Back* returns to the view open before it. Under the GOV.UK
brand the banner is a GOV.UK notification banner folded into one row (ADR-132 Amendment 8): "You are
in …" starts the row in its type, bold, still the region's heading and name, followed by the rest. It is 32
pixels at 1440 wide, where the title band over one line had taken 91.

**Admin** is reached from the switcher and Home, not the rail (ADR-110 Amendment 14). It is a side
list of sections in their groups (ADR-145 decision 5; §3.3's *Admin area* has them), each behind its
right, with **Proposed types** (`manage_ontology`) under *Data*: it left the Glass's rail, and is
decided here until the Studio's Model tab shows proposed types (L3.5; ADR-090 Amendment 5). Its routes
ask for the administrator role as well as `manage_ontology`.

**The count (ADR-145 Amendments 2, 15 and 19).** A keyboard user passes 24 controls before the canvas — 25 on the
deployed page, whose brand frame adds the skip link first — in this order: the mark, the four places
(Rules and Monitoring with its count), search with *Add many from a list* and *Filters*, Graph, Map,
Drawing board, Reports, *More*, *Export*, the theme, the account; the case menu, *Saved views (n)* and the
cross-link; and the rail's Explore, Ask & Chat, History, Help and Show names (24 controls, ADR-145 Amendment 15;
*Match strictness* moved into the canvas toolbar by Amendment 19; one more, *Build a report*, for a builder where
Superset is deployed).
`App.chrome.test.tsx` counts them on the real `App` and fails if one returns.

**Keyboard and accessibility.** `keyboard/shell.spec.ts` proves the switcher (under both brands), the
banner's cross-link (through the real case module and a reload), the case line's *Saved views (n)* and *All
cases*, the view switch and *More*, each rail panel, *Build a report* and Home's cards end to
end, each shown red with its handler or the kept view removed (rule 13); `a11y/every-harness.spec.ts` scans `keyboard/places-harness.html`
in the dark, light and GOV.UK variants, in each place, the Admin place drawn in it.

**An alert's address (ADR-146 decision 6, Amendment 2).** Every alert has an address, `/alerts/<id>`,
and Rules and Monitoring has one, `/rules`; the rest of the workspace keeps its state as before. The
router (`shell/router.ts`) uses the History API with no dependency; the server already answers every path
with the workspace. The address grants nothing: the Conduit says which case the alert is worked in
(`GET /v1/alerts/{id}`, §3.8 of spec 03), and answers an alert the reader may not see exactly as a
missing one, which the place says in one sentence for both ("There is no alert at this address that you
can see.") with *← Back to the queue*. An alert of another case is opened by the reload every case switch
is, the address kept (`alerts/address.ts`); an address opened while signed out is kept in the tab's
session storage over the sign-in round trip, which returns to the root. Opening an alert in the queue,
on Home's *Needs your attention* or from the queue gives it its address (the inbox went in L2.10); Back leaves
it. Home's alert rows open the alert for whoever Rules and Monitoring is offered to; for someone it is
not (a Reports Viewer) a row offers *Open in its case* and *Open the dashboard*, never the alert (ADR-145
Amendment 4 decision 10; the journey is under the case's *Figures*). An address followed
by someone the place is not offered to opens the Glass instead, and the address is left. The place, like
the Studio, draws none of the Glass's working-set tools (the Inspector, the timeline, the status line).
**Open the evidence** (R5) saves the alert's evidence, the nodes the reader was shown, as a private view of
the alert's case and opens it as the read-only lens (§3.1h); its banner says "Opened from an alert" and
offers *← Back to the alert*, which returns to the alert's address with the alert still open.
`keyboard/rules-place.spec.ts` proves the place's tabs and the address by keyboard; axe scans
`keyboard/rules-place-harness.html` and `keyboard/monitoring-harness.html` (the tabs) in the three themes.

**What the service is for, How this works, and the demo walkthrough** (landing R: FE6, FE7, WP-DEMO item 4; R91,
R93, R99, R183). Home and About say what the service is for (R99), its aim in bold, under their heading. *How
this works* (`/how-this-works`) is the three explainers on one page (R91: access, data, cases), words alone,
read by anyone signed in; About links it. The links to it from each role's screens are 0.7.6's (R93). On a demo
install alone (`OSPREY_PAGES_DEMO_WALKTHROUGH=1`; off when left out, so never on a client install) a *Demo
walkthrough* panel heads each screen the base's demo seed fills, in order: Load data, Maps and sites, the case's
graph, Dossiers, Published. Each has three numbered *Try this* steps, each a link to a page the service serves in
that case, and Previous and Next. *Hide the walkthrough* (a form with the anti-forgery token) holds for the
person's session and is gone after a new sign-in (R183 item 3, option (b): no store; a table of its own and the
brief's other screens are 0.7.6's). Tests: `home-cards.test.ts` HC0, `explainers.test.ts`, `walkthrough.test.ts`.

### 2.0b Boards: drawing on a case (ADR-143 decisions 4 to 7 and 13; Amendment 2 decision 5; L3.3)

*Drawing board* (`apps/workspace/src/boards/`) says first, on the list and above an open board alike, "Drawing board:
your sketch; it does not change the case's data." (ADR-145 Amendment 15, the strip's note having left;
`BoardsPlace.test.tsx`, `keyboard/boards.spec.ts`). It lists the open case's boards this person may see, with *New
board* (blank, from one of the case's views this person may see, or from the selection on the canvas,
its loaded items kept as live references) and
*New drawing as a case of its own* (a name, the highest marking it may hold, a starter model: a drawn
dataset, its home case with the maker as its Author, and its board, in one step; the Glass then opens
that case on its board). A board opens to:
- **the surface**: each item a button placed where the board keeps it, a drawn item dashed amber and
  a loaded one solid grey, and the links between them as lines with their words;
- **Type of item to declare**, the case's model's node types as radios (C14, "Need another type? Ask
  a data engineer"), and *Declare a ‹type›*;
- **the item form**: *What do you call it?*, the type's required properties (a required name filled
  from the label until changed), *Handling marking* (only the markings up to the case's ceiling and
  the person's clearance), the three grading selects of the scheme, *Source note*, *A document of the
  case* (the Documents on the board: no route lists a case's documents, and these are ones the person
  already sees), at least one of the two, and *Icon* (how it looks only, not evidence); *Add to board*;
- **the link form**, opened from the selected item by *Draw a link…*, from an item's menu, by the
  item's ⟶ handle dragged onto another item, or by Alt-drag (C7): *Links to*, *What links them?* as
  radios, what the link says, the marking, the grading and the source;
- **the inspector** of the selected item: who drew it, its grading, marking and source; for one's own
  drawn item (drawn by this person on their own board, not another member's placed there) *Edit*,
  *Withdraw* (asked once, naming the drawn links on this board that go with it and saying that any
  on another board and its picture go too; afterwards it says what the Conduit named: it is kept
  in the audit), a picture uploaded with its own marking and *Where the picture comes from*, or *Or a
  picture on the board* (an image Document there) with the link's marking; a loaded item is a live
  reference, not editable here;
- ***Looks like a loaded item***: each suggestion with *Same* and *Not the same*; a suggestion does
  nothing by itself, and *Same* merges nothing.

Moving: drag an item, or press the arrow keys on it (Shift for a larger step); the board keeps the
place. An item's menu opens on right-click or Shift+F10 (and the menu key): *Draw a link from here*,
*Inspect*, and for one's own drawn item *Edit* and *Withdraw*. Another member opens a shared board
read-only. A refusal (the case's ceiling, a type outside the model) is said in the Conduit's words.
Under the GOV.UK brand the forms are GOV.UK fields and an error summary, statuses GOV.UK tags, the
type choice and the link's type radios (decision 13). On the analysis canvas a drawn node and a
drawn link are dashed amber too (decision 4).

**Easier to draw on** (R94, 0.7.5 FE3; the GOV.UK pages' board). A double-click on an empty space
opens the choice of type with that place (`&add=item&x=…&y=…`, fractions of the board), carried to
the type's form; *N* on an item does the same a row below it. *Arrange* is a plain form above the
picture for the board's creator: Tidy (a grid), Organic (linked items pull together), Hierarchy
(from the chosen item down), Cluster by type, or Circle, worked out by the page's server
(`apps/pages/server/views/boardArrange.ts`) and sent as one `PUT …/layout` of every item the picture shows. A
file dropped on one of the creator's own drawn items fills and shows that item's picture form below
the board, which still asks the marking and the source note; with no script, each item's picture
page is the way. Drag from an item's handle to another to link them is GG4e2's. A place given in the
address is kept where a box is whole (0.05 to 0.95). The item chosen on the board is Hierarchy's top
item, and the form keeps the arrangement last used. *Undo* (the owner's ruling of 6 December 2026)
takes back one step, the last Arrange (the places the picture had before it) or the last Add (the
item, by its own withdrawal); every other write on the board forgets it (a link, a change, a
withdrawal, a picture, a promotion, a match decided; a move by the module takes the Undo form off the
page, as the move is then the last thing done), and there is no history. It is a plain form, offered
while a step is kept in the session, never on the page; Ctrl+Z sends it, once however long the key is
held, and never from a text field. It
reads the board first, puts back only the places of items the picture still shows the reader (the
layout route's own filter holds too), and withdraws an added item only while it is still the
reader's own: no Conduit route is added. *Delete* on one of the reader's own items opens its
Withdraw page, the confirmation its link opens; Backspace does the same (a Mac's delete key, as the
prototype takes it). Their keyboard cases are in
`keyboard/board-module.spec.ts` (BM5 to BM10: N, Arrange, a picture by its page, Ctrl+Z, Delete and Backspace, a move after Arrange),
with the pointer's in `board-drag.spec.ts` (BP3, BP4) and Undo with no script in
`scripts-off/boards.spec.ts` (BO8).

Every action is proved by keyboard in `keyboard/boards.spec.ts` (`BOARD_ACTIONS`); the pointer
gestures are cases of their own there. `a11y/every-harness.spec.ts` scans the board, its forms and its
question in dark, light and GOV.UK.

**Promotion** (ADR-143 decisions 8 and 10; Amendment 2 decision 1; L3.4). The board's creator has
*Promote…* (`boards/PromoteSheet.tsx`): the sheet says which dataset, its highest allowed marking and
whether the Author promotes or a second person reviews; lists each drawn item not yet promoted as a
checkbox, ticked when it may go; an item failing a check is not tickable and says why beneath it; a
link, picture or match decision says it goes when its ends go; then the checks (passed or not, in the
Conduit's words), the undecided matches as warnings, and how it is recorded. *Promote* (or *Send for
review*) sends what is ticked; the sheet then says the outcome, the load and *Left out, and why*. A
board that promotes into nothing (a drawing that is its own dataset, a case reading a composite or a
gazetteer dataset) says why and offers no button. Escape or *Cancel* closes it, back to *Promote…*. *Promotions from this
board* lists each one the reader may see, its status, what it added and, when rejected, the reason;
what was left out is shown to its proposer alone.

The Ingest Studio's **4 Runs** shows ***Analyst promotions*** under the grid (`ingest/runs/promotions.tsx`,
by agreement with the Studio lane): each promotion's load, what it adds, who and when, the case, its
status (and reviewer, and reason); *Review* for one this person may decide, *Details* otherwise, with
why they cannot decide ("You sent this promotion: a second person must review it", "… you are not one
of its Authors"); the details as a summary list of its items (type, marking, grading, source note),
*Approve and commit* (not offered when an item is withheld from this reader) and *Reject with a
reason* (a reason is required); for a holder of `revert_loads`, the revert command as text, never a
button. A reader without `review_promotions` is told who has it. Below it, for one of the dataset's
Authors only, ***Removed cases' layers***: each removed case's layer as a count, *Merge into the
dataset* (its sheet says the read grant is for this merge alone; a composite case's layer says it is
never merged) and *Delete…*, which shows its dry run's words (what would go, nothing written) and
asks once; the delete then says it in words, with no count. Under the GOV.UK brand the lists are summary lists, the ticks
GOV.UK checkboxes, statuses GOV.UK tags, the table a GOV.UK table and a refusal an error summary.

Proved by keyboard in `keyboard/promotions.spec.ts` (`PROMOTION_ACTIONS`; the board's promotion by
keyboard and its sheet's Escape went with the sheet, FC8); axe
scans the Studio list, its details and rejection, the merge sheet and the delete question in
dark, light and GOV.UK.

**From the graph or the map: *Attach evidence* and *Add to the board*** (FC9; R94 (2), "right-click an existing item or
relationship on the graph or the map"; the conductor's C-0525, as revised at 05:26 on 7 December 2026). These are the only
two ways in, beside the board itself, that an analyst adds data:
- **The menu.** An item's menu on the graph or the map (right-click, or the item's own menu by keyboard) offers *Attach
  evidence…* and *Add to the board*; a link's menu offers *Add to the board* alone, which places its two ends. **A limit
  consistent with the prototype, for 0.7.5:** evidence is attached to items only, as the prototype's own dialog is on an
  item; a link cannot be the end of a link, so its evidence waits for a later release.
- **Which board.** Both ask which of the person's own boards, the one they opened last first, and offer *New board* inline
  to someone with none. **A difference from the prototype**, which has one board per case and so never asks.
- ***Add to the board*** places the item, or the link's two ends, as live references (`POST …/boards/{board}/references`);
  nothing is written into the data (rule 6).
- ***Attach evidence to ‹name›*** asks for the file, *What it shows* (required: "Say what the file shows"), its marking (up
  to the case's ceiling and the person's clearance) and its grading in the deployment's scheme
  (`POST …/boards/{board}/evidence`). **A difference from the prototype**, whose dialog asks only for the file and the
  note: every drawn element is graded (ADR-143 decision 11), and the evidence is drawn. The file is drawn on that board as
  a Document, the item is linked to it by `MENTIONED_IN` (the page calls it *Evidence*), both are submitted data *Added*
  by the person, and the item is placed on the board. **A stronger link type** ("evidence of") can follow with the next
  planned ontology version; for 0.7.5 there is no ontology change (C-0525, as revised).

**From an analysis: *Submit a direct link…*** (FC5; R96, "analysis is data generation: new facts go to Submitted data with the
analysis as source"; the conductor's C-0853). Under a path *How are these two connected?* found, *Submit a direct link…* asks which
board (as above), the kind of link (or *Same as*), the marking and the grade, then submits the link between the path's two ends on
that board, the ends placed there. Its source is the analysis, said in words on the link ("From the analysis 'How are these two
connected?', run on ‹date›: A → B → C"); the path is re-read as the person, never trusted. **Two differences from the prototype's
dialog, which asks only for the kind of link** (C-0853 Q3): the **marking** is shown as the path's strictest element, a floor the
analyst may raise but never lower, so a reader who could not see a step of the path never sees the link or its source's words; and
the **grade** is asked, as every drawn element's is (ADR-143 decision 11). The page half waits for FC2's Analyse panel; the Conduit
half is `POST …/boards/{board}/analysis-links` (spec 03).

### 2.0c The search results page (ADR-145 Amendment 15 Part A; the owner's navigation decision of 13 November 2026)

Enter on the words typed in the top bar's search box opens the results page (`search/SearchResults.tsx`); a suggestion
moved to with the arrow keys is still chosen by Enter. The results fill the main area, over the view the person left,
which stays as it was beneath them and out of reach (`inert`); while they show no view is current, and choosing any
view leaves them, as do a saved view opened, another place and the cross-link. The box's own Filters shape its
suggestions alone: the results start at *All* with no filter. They read `POST /v1/investigations/{id}/search` (`packages/schemas/search.py`: `SearchPageRequest`,
`SearchPageResponse`), 20 a page.

- **Back to ‹view›** (a GOV.UK back link under that brand) returns to the view exactly as it was, focus in the search box.
- **The heading**, "Search results for '…'", takes focus on opening, and again when the same words are searched again;
  under it the total in records, the Conduit's (the chosen group's own count once one is chosen), with "(counts may be
  incomplete)" where it says so; a status line announces each load. Every count is the latest answer's.
- **Groups:** *All*, then each group the Conduit sends with its count; choosing one asks again for it. The counts are
  each group's own, by design: a record can be in two groups (a Document, and Mentioned in documents), so *All* need
  not be the groups added up. Where there are two groups or more, a line under them says so: "Each group counts its own
  records, and a record can be in more than one, so All need not be the groups added up." With one group it is not
  shown, since *All* and that group count the same records (`search/SearchResults.test.tsx`).
- **Filters**, beside the list: the datasets and the date span the response offers (GOV.UK's date input under that
  brand), and *Clear filters*. *Next page* and *Previous page* (GOV.UK's pagination under that brand) and *Clear
  filters* take focus to the heading of the new answer.
- **Each result:** its name as the canvas names it (`nodeLabel`), its type, why it matched (the Conduit's words), its
  date, and for a document the passage with the matched words bold and underlined. *Show on graph: ‹name›* seeds every
  record it stands for and returns to the graph, focus on it; *Open*, for a document, reads it over the view, the
  results kept and shown again when it closes, focus on their heading. A search made while a document is read over
  the view shows its results at once, the reader closed (§2.0d). A record a result names that the answer does not
  hold is said, never dropped.
- **The Ask line**, "Ask a question about '…' instead", for someone Ask & Chat is offered to: it opens Ask & Chat's page
  (§2.0d; the one opening that is not the drawer, since the page replaces the results) with
  the words in the question box, focused, once, and sends nothing.
- **No results** says "No records match '…'." with *Clear filters* where a filter is on. **The fallback** shows the
  Conduit's one line on why the results are limited (a line of the Glass's own where it gives none). **A refusal** is
  said in the Conduit's words. A query longer than the search takes (200 characters, counted as the Conduit counts
  them) is refused, never cut: the box takes it whole, typed or pasted, and the refusal names the limit and the query's
  length. Any other refusal that comes as the framework's list says only that the search could not be done. Help's
  keys panel opens over the results when asked for (Help or `?`); the panel shown by itself on a first visit stays
  with the graph, never over the results' actions, and is there again on Back.
- Every count is the Conduit's: the Glass counts nothing it was sent (rule 7).

Proved by `search/SearchResults.test.tsx`, `App.search.test.tsx`, `design/primitives/Combobox.test.tsx`,
`keyboard/search-results.spec.ts` (`SEARCH_RESULTS_ACTIONS`) and the every-harness scan of `search-results-harness.html`.

### 2.0d Ask & Chat: a drawer, and a page when expanded (ADR-145 Amendments 18 and 20; v0.6.0 and v0.6.1)

The rail's *Ask & Chat* opens the case's questions (§3.1, ADR-098) in a **drawer** beside the view, as Explore and
History are (ADR-145 Amendment 20, the owner's ruling of 16 November 2026). Its **Expand** turns the drawer into a
**page** that fills the main area, as the search results do (§2.0c), over the view the person left, which stays as it
was beneath it and out of reach (`inert`) (Amendment 18). Both shapes are one element, `questions/AskPage.tsx` (its
`form`). When it shows, in which shape, where focus goes and what is inert is `questions/useAskPage.ts`, shared by App
and the keyboard harnesses as `useSearchResultsOverlay` is.

- **The drawer** is the workspace's drawer: at the window's right, under the top bar and the context row (Amendment
  14), not modal, the view beside it in reach. Its header holds the heading **Ask & Chat**, which takes focus on
  opening, then **Expand** ("Expand Ask & Chat to the full page") and **Close**. **Close** or a second press of the
  rail's *Ask & Chat* closes it, focus on what opened it where that is still there (the canvas's *Ask the model about
  these…*), otherwise the rail's *Ask & Chat*. **Escape anywhere** closes it, as every drawer's does: from inside it,
  focus goes the same way; from elsewhere (the canvas) focus stays where it is.
- **Expand** keeps everything in hand: the panel is never mounted again, so the question typed, the engine chosen, the
  answers and which are open go with it, and the scroll stays on the item at its top. Focus goes to the page's heading.
- **The page:** **Back to ‹view›** (a GOV.UK back link under that brand) is its first item and closes Ask & Chat
  entirely, returning to the view exactly as it was, focus on the rail's *Ask & Chat*; a second press of the rail's
  *Ask & Chat* does the same. Then the heading **Ask & Chat**, which takes focus on opening (when the page opens with
  words carried into the question, from the results page's Ask line, the question box takes it instead), and
  **Show as a drawer** beside it, which returns to the drawer, focus on *Expand*. The page has no Escape of its own, as
  the results page has none: Escape inside it stays with the control that has focus.
- **Which shape opens:** each opening is the drawer (the rail, *Ask the model about these…*, a case opened to ask the
  model, ADR-098 decision 4); the shape is not remembered. The results page's Ask line alone opens the page.
- **The results page and the Ask & Chat page replace each other**: the Ask line, or *Expand* while the results show,
  leaves them for the page; a search from the page leaves it for the results. Back from either returns to the view
  beneath, never to the other page. Choosing any view, a saved view, another place or the cross-link leaves the page,
  as it leaves the results. **The drawer** stays beside a view chosen, a saved view opened, a search and the results
  (as Explore and History do); another place and the cross-link close it.
- **A marker** in an answer (*Show on the graph: …*) shows the graph, the item brought into view, focus on the canvas
  once it is in reach; the drawer stays beside it (ADR-129 decision 1), while the page closes for it (never leaving
  focus on the marker that went with it), as the results' *Show on graph* does; *Show all on graph* under an answer
  (v0.6.0 #5) does the same, through the same hook. **A document** read over the view hides Ask & Chat, wherever it
  was opened, which shows again in its shape when the reader closes. Focus comes back to its heading only after a
  document read from an answer; one read from the view or the results gives focus back where they put it (the canvas,
  the results' heading).
- **Opened while a document is read** over the view (from the results, from the view itself, from an answer before a
  search), Ask & Chat shows at once: the reader closes and focus goes to its heading (the orchestrator, 15 November
  2026; `stopReading`, handed to both hooks by App and the harness). The drawer opened over a document read from the
  results shows beside them, and keeps the focus it was asked for.
- Help's keys panel opens over the page when asked for, as over the results; beside the drawer it is drawn over the
  view, once, never inside the drawer. It takes focus as it is asked for and only then: drawn again elsewhere (beside
  the view, when the page it sat over is hidden for the reader) or drawn again by App, it leaves focus where the
  analyst put it (`App.tsx`'s `WelcomeFocusedOnce`). The batch job's panel at the canvas's foot is hidden under the
  page, as under the results, and back when it closes; beside the drawer it stays, moved clear of it.
- **Room beside the drawer:** the results page's Filters and the batch job's panel make room for the drawer
  (`--w-drawer`, `packages/design/primitives.css`; `data-ask-drawer`, `questions/askPage.css`), so no control lies under it
  while Tab reaches it.
- The rail's opener says it opens a dialog (`aria-haspopup="dialog"`) while Ask & Chat is closed or the drawer, none
  while it is the page, and is `aria-expanded` while Ask & Chat shows, in either shape. While Ask & Chat is hidden for a document read from an answer it is not expanded, and one press shows
  it again, the reader closed, focus on its heading (case's re-check, 15 November 2026; the hook's `shown`).

Proved by:
- `App.search.test.tsx`:
  - the drawer's own block: the rail's drawer, Escape inside and outside, Expand keeping the same question box and its
    words, *Show as a drawer*, the shape not remembered, a view, a search and another place, a document read from the
    drawer, Help drawn once;
  - the page's cases, through Expand: the two pages replacing each other, the reader, a page opened over a document
    read, a marker, *Show all on graph* and its saved view closed first, Help and its focus, another place, a saved
    view, the cross-link, Escape doing nothing;
  - the hand-off's `view=questions` and *Ask the model about these…* opening the drawer.
- `App.chrome.test.tsx` (the rail's openers), `App.help.test.tsx` and `App.batchExpand.test.tsx`.
- `keyboard/shell.spec.ts` on `places-harness.html` (`SHELL_ACTIONS`): `open-ask-and-chat-as-a-drawer-by-keyboard`,
  `escape-closes-the-ask-and-chat-drawer-by-keyboard`, `expand-ask-and-chat-to-the-page-by-keyboard` and
  `show-ask-and-chat-as-a-drawer-by-keyboard`.
- `keyboard/questions.spec.ts`:
  - on `questions-harness.html`, which mounts the real panel in the drawer, or in the page with `?form=page`:
    `expand-and-show-as-a-drawer-keep-the-question-by-keyboard` (the question, the engine and the scroll kept) and
    `back-from-ask-and-chat-by-keyboard`;
  - on `harness.html?questions=page`, the page over the real canvas: `select-a-graph-fact-from-the-ask-page-by-keyboard`
    and `show-all-from-the-ask-page-by-keyboard`, with *Show all on graph*'s refusal past the cap there;
  - on `harness.html?questions=drawer`, the drawer beside the real canvas: `select-a-graph-fact-from-the-ask-drawer-by-keyboard`
    (the drawer kept, focus on the canvas, Escape there closing it) and `show-all-from-the-ask-drawer-by-keyboard`.
- `keyboard/search-results.spec.ts`: Ask & Chat opened while a document is read, by keyboard; nothing of the canvas
  drawn over the page, on `search-results-harness.html?canvas=1&ask=1`, in the three looks; no control of the results
  under the drawer, in the three looks at two widths; focus after a document read from the results or the view with
  the drawer open. `keyboard/batch-expansion.spec.ts` (`?ask=drawer`): the panel clear of the drawer.
- The every-harness scans of `places-harness.html?open=questions` (the drawer) and `?open=questions&form=page`, and of
  `questions-harness.html` in both shapes, in the three looks.

### 2.0e The GOV.UK tree and its switch (ADR-152 decisions 6, 7 and 12; the owner's rulings of 24 November 2026; slice GR2a)

The `pages` service (`apps/pages`) serves two trees of server-rendered pages from one code base: `tree-default`, the Default theme's, and `tree-govuk`, the GOV.UK theme's (ADR-152 decision 6). **The service serves one tree for the whole deployment, never one per viewer**, chosen by the setting `OSPREY_PAGES_TREE`, whose values are `default` and `govuk`. It is read in one place (`apps/pages/server/config.ts`), it is `default` when the setting is not there, and any other value, an empty one included, is refused at start in words, so that a typing slip never quietly serves the other tree. The renderer already sets it on the pages service, from `appearance.brand` (`harness/pages_service.py`, `tree()` and `service_environment`; ADR-152 decision 7, I18): `govuk` for a GOV.UK deployment and `default` otherwise. Before slice GR2a the service never read the variable, so it had no effect; now it does, and **a GOV.UK deployment with `pages.enabled` on serves the GOV.UK tree, its Help, error and refusal pages included.** The `pages.enabled` setting is off by default, and it is not for use on a GOV.UK deployment until PL7f has merged (the owner's release blocker).

**The switch decides which tree serves every route, `/` included: there is no new Home path.** The service's own routes (`/`, `/session/…`, `/healthz`, `/assets/pages/…`, `/v1/…`) are the same under both trees and draw their words in the chosen tree's templates, so `/` is the Default tree's Home page under `default` and the GOV.UK tree's under `govuk`. The pages are in **one table of both trees' pages** (`apps/pages/server/pageList.ts`): each page module names the tree or trees that serve it, and the service registers the ones that name the tree it was started with. **A route a tree has no page for answers as it does today**, as a path nothing serves (404, whether or not the person is signed in), never as a redirect to sign-in and never with the other tree's page. An id and a path belong to one page in a tree, so a page's twin in the other tree may share them.

**A GOV.UK page may exist before its Default twin** (the owner, 24 November 2026). The GOV.UK tree is built page by page (slices GR2a, GR3a, AD3a and RM1a), and a function that the React workspace already serves to the Default theme does not need a Default page for the GOV.UK page to be built; the Default tree answers that route as a path nothing serves until its twin is built, if it ever is. The first page is Help (`/help`, scenario HP in `08_ACCEPTANCE_SCENARIOS.md`). Where a page has no React-first proof, its scenario is written first (decision 12) and its page test is the proof.

**The route list** (`apps/pages/tree-govuk/routes.yaml`, ADR-152 invariant I6) is the paths of the pages that name `govuk`, one to a line, and a row of `apps/pages/FUNCTIONS.yaml` carries the same route; `tests/glass_trees/test_tree_parity.py` derives the tree's state from the two, and `apps/pages/test/govuk/help.test.ts` fails if the list and the pages differ. A path enters the list with its page and its scenario, and not before.

**What the tree is checked by.** The gates that read the Default tree's templates read this tree's too (`tools/layout.py`, `PAGES_COPY_ROOTS`: the design detector, the colour-drift check, the words check, the no-branches check and the client-name and copy checks), and no React is in it (`scripts/no_react_check.mjs`, I1). The page tests are in `apps/pages/test/govuk/`, with a folder for each kind of gate: `keyboard/` for the Playwright walk of the tab order, `scripts-off/` for the same pages with scripts switched off (ADR-152 decision 6 and I4); the Default tree's keyboard walk stays where it was built (`apps/pages/keyboard/`) until it is moved with its workflow job.

**The GOV.UK identity** stays off: the crown, the GOV.UK logotype and GDS Transport are shown only with `appearance.govuk_identity` on and on a gov.uk address (ADR-152 decision 14), and the tree has no such switch yet, so it draws none of them. `govuk-frontend` is in the licence register (`spec/LICENCE_REGISTER.yaml`, `00_ARCHITECTURE.md` section 7) and is not a dependency of the service until a page uses its macros or its styles.

**The frame's Search, pinned, and the case's heading** (0.7.5 FE1; the owner's R96, and the ruling (b) of 6 December 2026 on the case's
name). Search sits at the end of the service navigation row, before Your account and Sign out: a case's search on a case's page (`/cases/search`,
its box `case-bar-q`), a search of the person's cases elsewhere (`/cases`). On the search page itself it holds the words searched and says a
refusal of them; the page has no words box of its own, says "To search again, use the search bar at the top of the page", and has its
filters beside the results, a GET form of their own that keeps the words (the governing prototype of 6 December 2026; `search-prototype.test.ts`
SR1 to SR4, `keyboard/search.spec.ts` SR-K1, `scripts-off/search.spec.ts` SP14). The
context bar keeps Where you are and Ask. The protective marking strip and the header with the service navigation row stay at the top
of the window as the page scrolls (`position: sticky`, the stylesheet's alone, so the same with no script), and the page's scroll padding
keeps a stop the keyboard reaches below them. On a view's own page (Graph, Map, Timeline, Board, and Submitted data when it is served)
the case's name is the page's one main heading, in the case's header above the views' tabs, and the page's own name a second-level
heading; every other case page (a board's forms and confirmations included) keeps its own main heading, and the browser's title is the
page's own throughout. Where the case's name cannot be read, the view's page keeps its own main heading, never none. Tests:
`test/kit/frame-layers.test.ts` (the frame checks C3, L and P, each shown red by a plant), `case-tabs.test.ts` CT6 and CT7,
`boards-fe3.test.ts` BF15, and the walks `keyboard/frame-pin.spec.ts` and `scripts-off/frame-pin.spec.ts`.

### 2.0f Charts on the GOV.UK tree (ADR-152 decisions 8 and 10; the owner's ruling of 24 November 2026; slice GR3a)

**A chart on the GOV.UK tree is plain SVG with classes: no library, no inline style, and each chart is followed by a table of the same figures** (the owner, 24 November 2026). The drawing is an `svg` element, a `rect` for each bar, a `text` for each label and each count, and nothing else that draws: no charting or drawing library (`pages` allows none until a page that needs one names it, ADR-152 decision 9), no script, no `foreignObject` and no outside address. The look is classes (`figure-chart`, `figure-chart__bar`, `figure-chart__label`, `figure-chart__value`), drawn in the design tokens' own colours by the design package's stylesheet; **no `style` attribute is ever sent** (decision 8: no inline style, and a policy with no `unsafe-inline`). A bar's length is the one thing a class cannot say, so it is given by the geometry attributes of its `rect` (`x`, `y`, `width`, `height`), which the policy does not refuse; the largest figure is the widest bar and the others are in proportion. **The chart has a text alternative**: it is `role="img"` and named by its own `title` and `desc`, and **it is never the only carrier of a figure**: the table of the same figures, with a caption, column headers and a row header for each row, follows the chart, and a bar that is not its table's figure is a fault (`apps/pages/test/govuk/alert-monitoring.test.ts` checks every bar against its row, and a planted mismatch is red). The first chart is the alert monitoring page's (`/reports`, scenario AM in `08_ACCEPTANCE_SCENARIOS.md`); the React workspace's own bars, divs with inline styles (`reports/figureParts.tsx`), are not copied.

**A case's timeline on the GOV.UK tree is drawn under the same rule** (slice GG3c; scenario TL in `08_ACCEPTANCE_SCENARIOS.md`; `/cases/timeline`). The count over time is a chart of upright bars on a time axis, one `rect` a period that holds events, its place and width from the period's own start and end and its height in proportion to the largest count, so a period with no events is a gap and no bar is drawn that the route did not send; the weekday and hour grid is 7 × 24 `rect` cells, each with a class from a fixed five-step scale of the largest cell (`timeline-grid__cell--0` for none to `--5`) and its count in its own `title`. Both are followed by their table, and both use only the design tokens' data ramp. **Past 60 periods with events by the day, the count over time is read again by 7-day periods** (the route's own coarser step, as past 400 periods it already was by 30 and 365), and **its table pages at 26 rows**, "Showing periods 1 to 26 of N." with Previous page and Next page, the total always said (rule 2); **every bar stays on every page**, so the table's pages together are the chart's figures and no bar is ever without its row (the owner's R208, 9 December 2026: the visual sweep's F06b; scenario TL39 and TL40). A read-only chart drawn on the server is not a drawing module (ADR-152 decision 6): the brush, playback and the cross-case overlay are the timeline module's, later.

### 2.1 Investigation selection on load — proposed, not settled spec

**Built (ADR-052 Amendments 5 and 12; since Amendment 13, R90):** the Glass shows a picker of the
cases the account holds a level on: every case of their unit, for an Analyst, a Data engineer or a
Reports viewer. There is no Share panel: Case settings says, read-only, who can work the case ("Every
Analyst in <unit> can work it, and every Reports viewer there can read it"), shows its Author with
*Hand over* to the Author, and its history. The load order below is what resolves the case on load.

**This document was silent on the question — checked directly, not assumed.** Before this
proposal, the Glass created its own
investigation via `POST /v1/investigations` on every load, unconditionally — an operator who had
already created and seeded an investigation via the API (`DEMO_GUIDE.md` §3.3–3.4) saw an empty
working set, because the Glass never looked at what already existed. The only way to point the
Glass at a specific investigation was to open the browser console and set
`sessionStorage["ospreyflow.investigationId"]` by hand before reloading.

**The minimal fix, implemented, pending the owner's acceptance as spec:** on load, the Glass
resolves an investigation id in this order —

1. a `?investigation=<id>` query parameter on the page URL, if present;
2. otherwise, `sessionStorage["ospreyflow.investigationId"]`, if a prior load in this browser tab
   set one;
3. otherwise, `POST /v1/investigations` creates a new one, exactly as before.

Whichever id resolves is written back to `sessionStorage` immediately, so a reload of the plain
URL (no query parameter) still finds the same investigation rather than falling through to
create a second one. This closes the gap with the smallest change that removes the manual
`sessionStorage` step. **Once the account is known, the id is checked** against `GET
/v1/investigations/{id}`: refused (403/404), it is dropped and the case picker shows; a failing or
unreachable server keeps it. Until 9 October 2026 it was not checked, and signing in as a second
account in the same tab reopened the first account's case, every panel was refused, and a panel
that took the refusal's body for data blanked the Glass. A panel never takes a refused response's
body for its data.

**What is not decided by this proposal:** whether the Glass should instead show an
investigation-picker screen, whether an invalid URL id should have its own dedicated error state,
and whether the query parameter should survive into the URL the Glass itself sets during
navigation (it does not today — this is load-time resolution only, not a routing scheme). Left
for the owner to accept, amend or reject as real spec.

**Superseded in part by ADR-052 Amendment 5 (29 September 2026).** Step 3 above (create a case on
every load with no id) is gone. With no case resolved, and the analyst signed in, the Glass shows a
**case picker**: the cases the caller holds a level on, each with the caller's own level, and a
"New case" form. Each case is listed once (ADR-144 Amendment 1: no case is made from another;
`orderCases` in `packages/glass-shared/src/investigation/cases.ts`). The header carries a case switcher, and the Ingest Studio shows the same switcher
above its tabs ("Data loaded from this studio goes into"), with "New case" in it. Choosing a case
sets the sessionStorage key and reloads the page, because the working set, cross-filter store and
delta stream are built once per case, and it signs back in by itself (`from=case`, ADR-052 Amendment 6). Steps 1 and 2 (query parameter, then session) are unchanged.

### 2.2 Opening from the launcher

The launcher (`make launch`, `05_DEPLOYMENT.md` §3) opens the Glass with `?from=launcher`, and with
`&view=ingest` for its Ingest Studio tile. The Ingest Studio is a place reached from the place
switcher (§2.0a), so the two tiles differ only in this parameter. It works only within a case: with none
open it says so rather than calling routes that belong to one (ADR-099 Amendment 4 decision 5). `from=launcher` tells the Glass that the person has just
signed in there, so it starts its own sign-in without waiting for a click; the identity provider
already knows them, so no password is asked. If that cannot be done (no identity-provider session,
or it cannot be reached) the sign-in screen appears as before, worded for the Ingest Studio when
that was the tile pressed. `view=ingest` opens the Ingest tab after the sign-in, remembered in
`sessionStorage` for ten minutes because the query does not survive the identity provider's round
trip. **This grants nothing:** the Glass still signs in with its own client and the Conduit still
checks every request against the token's roles (ADR-050). A refused sign-in (an `error` parameter
on return) is shown and is never retried automatically. Only the Ingest tab can be requested
(`apps/workspace/src/auth/launcherHandoff.ts`, `App.test.tsx`).

### 2.3 What a case reads (ADR-099)

A case reads only its own datasets, on every read, in the Conduit: search, suggestions, expansion,
the query builder, paths, Explore and the canvas itself, and what belongs to a dataset is offered only
in cases reading it: saved patterns, watches and their alerts, Studio recipes and source files, and
the link types analysts propose (ADR-099 Amendment 3). The one exception is the types of the
OspreyFlow default dataset (`default.yaml` and every promoted type), which every case reads. The Glass
shows and asks; it enforces nothing.

- **A new case** (the case picker and the case switcher) asks *What data does this case read?*
  (ADR-099 Amendment 12 item 6, R16; Amendment 8 withdrawn): *Use an existing dataset…*, which
  reveals the unit's source and composite datasets as radios (one choice; a composite says how many
  it joins), each named by its name alone (names are unique, Amendment 6; a raw id reads as noise),
  or *Make a new dataset — empty, loaded in the Ingest Studio* (the default), with a field for its
  name that, left empty, takes the case's. Returning to *Make a new dataset* forgets the dataset
  chosen. A case's analyst layer is never offered or shown: the Conduit does not send it (ADR-143
  decision 1). The case's own *Data this case reads* changes it by the same radios, its Author's
  only. The read-only "reads …" summaries keep the dataset id, where comparing records needs it.
  Keyboard: `keyboard/case-datasets.spec.ts`; axe, dark, light and GOV.UK, both choices:
  `a11y/every-harness.spec.ts` over `case-datasets-harness.html`.
- **A new case also offers *Domain models*** (ADR-126): three boxes, labelled as the Studio labels
  the packs. With none ticked, "Bespoke POLE (the core model)" is said beside them. The case is
  created with the list shown.
- **The case picker** says what each case reads beside its level ("reads Enron corpus · author").
- **The Cases drawer** ends with *Data this case reads*: the open case's datasets, to every reader.
  Its Author is offered *Change what this case reads*, a list to tick and *Save*, which will not save
  a case reading nothing; the page reloads after a change, since every read in it has changed.
- **After it, *Domain models*** (ADR-126): the case's packs by their labels, to every reader.
  - **Who may change them.** An Author holding `work_cases` is offered *Change domain models*, the
    boxes and *Save*.
  - **After a change** the page reloads, since the Reports figures and the Trends options follow.
- Search, the query builder, paths and the node actions are asked of the case
  (`/v1/investigations/{id}/...`), so the Glass passes the open case to each.

`keyboard/case-datasets.spec.ts` walks both forms by keyboard, including the two domain-model
steps (`choose-a-cases-domain-models-when-creating-it-by-keyboard`,
`change-a-cases-domain-models-by-keyboard`); `CaseDatasets.test.tsx` and `CaseDomains.test.tsx`
the rest.

## 3. The five analytical capabilities

### 3.1 Network analysis

| Requirement | Implementation |
| --- | --- |
| Expand a node's relationships | Context menu on right-click, headed with the node's type and name and closed by a click elsewhere or Escape (a list, so long edge-type names stay readable; the browser's own menu is suppressed); items generated from the ontology's edge types valid for the node's type, each with a live count of its links the reader may see (ADR-098 Amendment 8), or `count unavailable` if the preview failed; actions with no count show none. A double-click on a node (or Enter on a focused one) expands its neighbours across every edge type, except on a Document, which opens to read (ADR-092; its right-click menu still expands it) |
| Search Around | Multi-step, filtered traversal builder — `Person → uses → Endpoint → communicated with (≥5 events, in brush window) → Endpoint → used by → Person`. Preview count before committing to the canvas |
| Pathfinder | Select two nodes, get k-shortest paths; paths render with the on-path node state (2px primary stroke, edges thickened), everything else dims to 32% |
| Find connections | A side panel (ADR-116): From and To by search or from the selected node; the fewest degrees connecting them said in words, routes listed by degree and widened one degree at a time to eight, ten of more said as such; a route put on the canvas marks its nodes with their degree from From |
| Analyse (the GOV.UK pages; FC2, the owner's R96 and R97) | One panel in the side column, in the slot Find connections had: three tabs as links on the graph's own address (*How are these connected?*, *Query*, *Metrics*), complete with no script. *How are these connected?* takes From and To from the items on the graph (radios under seven, else a select) and *Up to* 3, 4, 5, 6 or 8 steps (6 first), and asks one `POST …/paths` (`k` 1); its answer is the steps in order, each item by name with its link's type before it, and the route is lit on the graph as Find paths lights one, the rest quiet. For 2 to 25 chosen items (Shift-click, the case's search, or *How are these connected?* in the selection bar and its menu, offered after Expand and Show links to a holder of `investigate`), one paths call from the first to each other, the links found lit and counted, those not joined named; past 25, or one alone, said in words and nothing asked. The calls are made one after another, so 25 chosen at 8 steps waits for all 24 before the page is drawn (bounded by the 25; each call is the paths route's own, audited). Offered to a holder of `investigate`, the one right the paths and members routes take (R103); anyone else is told which right, and rights that could not be read are said so. The graph's items past the working-set cap are said in the cap's own words, items that could not be read are said so, and neither is said as an empty graph (rules 2 and 3); each refusal of the paths route (the right, the case, a request it could not take) is said for what it is. *Analyse* is under the graph toolbar's *Tools* (P3, the owner's R225), marked `aria-current` on the panel's address; the graph has no title row, sentence or jumps of its own, its tools are under that *Tools* (each address once), and its heading stays for a screen reader alone (FE1, ruling (b)). **Add them to the case** (FC1; the owner's R96; the conductor's ruling C-0154; the prototype's words under a found path): under a route with items off the case's graph, to an Editor or Author (the case list's level, `add-by-ids`' own; read once, only then), a plain post to the graph's address of the search alone (`add_path`, `source`, `target`, `steps`; never an item's id) and the shown route's check (`route`: HMAC-SHA256, under a key the pages server derives from its session secret, of the reader, the case and the route's sorted node and link ids; the review of FC1 part 3, M1). The post's two ends must be on the case's graph as the reader reads it (the members route), as the panel offers them; the page asks `POST …/paths` again as the person, and only when that route's check is the one shown (compared in constant time) sends its items and links to `POST …/working-set/add-by-ids`; a route that has changed adds nothing and says "That connection has changed. Look at it again. Nothing was added.". The add's `not_shown` (every id asked, links among them, that it could not keep) is said as a count, never named, then a 303 to the same Analyse address, where "n items added to the case. Case history records it." is said once; a refusal is said as what it is (the level, the right, the cap's own sentence and "Nothing was added.", a failure), never as an add, and a post that is not the form's is the 404 page with nothing asked. Tests: `analyse.test.ts` AN1 to AN11 and AN16 to AN20, `keyboard/analyse.spec.ts` AK1 to AK5 and AK9, `scripts-off/analyse.spec.ts` AO1 and AO2, `case-tabs.test.ts` CT3, `batch8/graph-layout.test.ts` GL1 and GL2, `case-nav-p3.test.ts` P3-4 |
| Ask AI runs the Analyse tool (the GOV.UK pages; FC3, R97, the conductor's ruling C-2108) | Under Ask's latest answer beside the graph, *Try:* and up to three links *How is A connected to B?*, one per pair of the items that answer cites on the graph (`graph_citations`, already filtered for the reader), both on the reader's graph (the members route), in the order cited, each once (`server/askTry.ts`). Each is the Analyse panel's own address, both ends filled, with `&via=ai`, which changes only the label over the tool's own answer: "**Asked through AI.** AI named these two items; the route below is worked out by the tool, not the model." The label is given only where the pair is among the latest answer's own Try pairs for this reader and case (the conversation read again), so no hand-made address can claim it. Never over a check or a refusal (an item the reader cannot read, a step not offered, the paths route's own refusal, a reader without `investigate`), and never changing the cap, the steps or a check. The page writes the question from the items the model cited; the questions route, its schema and the model's evaluation are unchanged. Scenario AT (spec 08). Tests: `analyse.test.ts` AN12, AN13, AN14a to AN14d, AN15, `batch8/graph-ask.test.ts` B8G-TRY, B8G-TRY2, `keyboard/graph-batch8.spec.ts` B8K-TRY, `scripts-off/graph-batch8.spec.ts` B8S-TRY |
| The Inspector (the GOV.UK pages; PV-GRAPH item 5 and the owner's look of 6 December 2026, 17:08, item 3; the final prototype's graph screen) | The item chosen on the graph, as one view model the module and the server's `&node=` drawing share (`inspectorView.ts`): its heading *Type: name* with its marking beside it; Expand (green, to an Editor, never for an item drawn on a board) and Provenance (grey, which opens the Provenance part), the module's alone; then one row of links, *Show on the map* (the trail's own subjects played on the graph's map, any other item the graph's map), *Relationships* (Find connections with From filled in from the item's name: `/cases/connections?case=…&from_name=…`, the page's form step, which asks only the case's gate) and *Neighbourhood risk* (to a holder of `trace_ownership` alone; rights that could not be read are said in a part of their own and nothing is linked). Details: Type, Name, Marking, the item's own facts with no internal reference and its name said once, and its Source in the Matrix's words. *Links in this case (n)*: each link as *Link type: name*, the name choosing that item on the graph in place (with no script, the live page with `&node=`); the first 50 listed and the rest said with the total, never cut silently (rule 2). The item's picture form is folded behind *Add a picture*; *Set picture…* from the item's menu opens it and puts the focus on the file. *Add to a dossier* is FS2's and is not drawn until FS2 lands. With no script the server holds no item, so its heading is *The selected item*, the row's map link is the graph's map and Relationships is the empty form. The Inspector alone names the item chosen: no *Selected item* block above it (the owner's look at 17:08, item 1); what the page says beyond its view, *Drawn* (on a board, with its link) and *Group*, follows its parts, each row shown only when it holds something, then the picture; the canvas carries the chosen item's name (`data-selected-name`, empty when none) as it carries the count chosen. Tests: `inspector-gaps.test.ts` IG1 to IG6, `inspector.test.ts` IN1, `risk.test.ts` IN37, `connections.test.ts` EX23, `graph-gaps.spec.ts` GP5 and GP8, `graph-layout.spec.ts` GLB4, `live-pictures.spec.ts` GP5p, `keyboard/inspector.spec.ts` IK12 and IK15 to IK17, `keyboard/graph-gaps.spec.ts` GK8, `scripts-off/graph-gaps.spec.ts` GO5 and GO8 |
| An item's provenance (the GOV.UK pages; FC4, the owner's R96, the conductor's ruling C-2135; ADR-112 Amendment 15) | A page of its own, `/cases/provenance?case=<id>&node=<id>`, drawn by the server from `GET /v1/investigations/{id}/nodes/{node_id}/provenance` and whole with no script (`apps/pages/server/itemProvenance.ts`). Reached from the Inspector's *Provenance*, a link styled as a secondary button beside *Expand* (with no script, the server's `&node=` Inspector offers it too), and from *Provenance* in the item's right-click menu, between *Play on the map* and *Find paths…* (`menu-item-provenance`, rule 13). The page is the prototype's Provenance drawer, in its order: *Where each fact comes from* (each fact, its value and "The item's own sources", with the sentence that sources are kept for the whole item, not for each fact, as they are stored); *How it reached the data* (Source, Loaded by, Run, First seen, Matched; a model's item says it stays a suggestion until a person confirms it, rule 5; where the route says nothing of how it was loaded, one sentence, "How this item was loaded isn't shown to you.", true alike of no run on record and of a pipeline the reader may not open, and not said of an item drawn by a person, which was never loaded); *In this case* (the steps that put it on the case's graph or took it off); *In dossiers* (not built yet); *In your other cases* (names only, a cut said and never counted, rule 2). It closes "You see what your clearance and codes allow. Nothing here hints at items you can't see." and its way back is the graph with the item open in the Inspector. The route's refusals are said as what they are: a right (403), the item or case not found or not visible (404, one sentence for both), a fault (502). No id or provenance word is drawn. The Inspector's own Provenance part stays. **On the case map** (the conductor's rulings C-2237b and C-0057): every place's panel, the server's and the module's, offers *Provenance*, a link to `/cases/map/provenance?case=…&view=…&item=<check>` (or `graph=now` for the graph's map, R68): the map's own fields and dates, and `item`, a check of the place's item that is not its id (an HMAC of the case, the view or "graph" and the node id, under a key the pages server derives from its session secret). It carries no id, and no index: an index would let a reader following a link another reader shared count the items hidden from them before that place (C-0057). The map's data block still carries no node id. That GET reads the view (or the case and its working set), the ontology and the geometries again as the reader, places the nodes exactly as the map does (`placedOf`), finds the placed node whose check matches (one HMAC each, bounded by the map's cap), and answers with a 303 to that item's page (`apps/pages/server/caseMapProvenance.ts`); a place that moved since the map was drawn opens its own item still. A check that matches none of the reader's placed items (gone, hidden from them, or never theirs), a view the reader can't see or that is not there, and any malformed address, is the map's own 404, byte for byte alike, the last asking nothing; a right refused is said. The board waits for its own Inspector. Spec 08 scenario IP. |
| The live graph's toolbar (the GOV.UK pages; the owner's look of 6 December 2026, 17:08, item 4; P3, the owner's R225: one menu) | One row above the canvas at 1280 and 1440, for an Editor as for a Viewer: *Draw your graph* (green, a link), *Layout*, *Communities*, *Ranking*, *Labels*, *Icons* and *Tools*, its one menu (never two side by side). *Tools* is a native disclosure styled as a secondary button, its box laid over the canvas under it, right-aligned (on a phone, the toolbar's width under the row), moving nothing; it holds the less-used canvas controls, each on its own conditions as before and shown only with a script: *Grid*, *Show previous positions* (once a layout has moved items), *Show links among the view* (an Editor's), *Export the chart* (to those it is offered) and *Clear the graph* (an Editor's); then the graph's pages as plain links, each to a holder of its right: *Analyse*, *Query builder*, *Find connections*, *Find paths*, *Neighbourhood risk of an item* (`trace_ownership`) and *Connection strength*. With no script *Draw your graph* and *Tools* are the toolbar's controls, *Tools* holding the pages alone. A control chosen there acts and *Tools* closes, the focus back on *Tools* unless the control moved it (a dialog it opened); Escape, or a press outside it, closes it the same way, and a dialog closed gives the focus back to *Tools*. The help (*How to use the graph*) stays under the row. Tests: `graph-gaps.spec.ts` GP3, GP9 and GP12, `keyboard/graph-gaps.spec.ts` GK9, `scripts-off/graph-gaps.spec.ts` GO9, `case-nav-p3.spec.ts` CN2, `keyboard/case-nav-p3.spec.ts` CK4 and CK5, `scripts-off/case-nav-p3.spec.ts` CO2, `keyboard/live-graph.spec.ts` LA4, LA5, LA7, LA8, LX4 and AS41, `live-graph-arrange.spec.ts` GW75, GW78, GW79 and GW81 |
| The case's navigation (the GOV.UK pages; FE2; P3, the owner's R223 and R225, the approved render `p3_render/`) | One row on every case page under `/cases`, `<nav aria-label="This case">`, beside the case's name where both fit, else under it: *Graph*, *Map*, *Timeline*, *Board* and *Submitted data*, then *Reports* and *Dossiers*, as tabs (the page's own said with `aria-current="page"`, not linked), then *Case*, a plain `<details>` that opens by keyboard, by pointer and with no script and lies over the page, moving nothing, inside the window. *Case* holds the case's own pages: *Where to start*, *History and restore*, *Assessment*, *Site plans*, *Add items from a list*, *Case settings*; on one of them the *Case* tab is drawn as the current tab and the page's link is said `aria-current="page"`. *About this case* is the *Where you are* bar's alone, never under *Case*. Each tab and page is drawn only where it is served and to a reader whose rights open it (R54). One row at 1440 and 1024, at most three at 390, never wider than the window. The pages outside `/cases` that carry the case (Reports, Connection strength, Rules and alerts) draw the bar without the row (0.7.6). Tests: `case-nav-p3.test.ts` P3-1 to P3-5, `case-tabs.test.ts` CT1 to CT7, `case-nav-p3.spec.ts` CN1 and CN3, `keyboard/case-nav-p3.spec.ts` CK1 to CK3, `scripts-off/case-nav-p3.spec.ts` CO1 |
| Items that stand out (the GOV.UK pages' live graph; the owner's look of 6 December 2026, 17:08, item 2) | Each item is drawn in its type's channel colour (`--ch-<channel>`, the light set: the GOV.UK brand redefines no channel, DESIGN.md §3.4) and its shape, as the ontology assigns them (`EntityTypeDef.channel`, `.shape`); each of the ontology loader's seven shapes (circle, square, diamond, hexagon, triangle, page, pin) is drawn as its own, hexagon, page and pin as signed distance functions to the proportions `color/nodeVisual.ts` draws them in (the conductor's C-2039, revised), and a type with no channel, or the ontology unread, in the tertiary text colour as a circle (`liveLook.ts`). The legend's item rows carry the same mark before the type's name. On a graph of up to 200 items, each is sized by its links (10 to 22, by the square root of its share of the most any item has); a larger graph keeps the budget's size. Labels are 14px. A route lit by Find paths or Analyse is lit again after items arrive and their looks are drawn. The item chosen is ringed in the focus colour (`--focus`, GOV.UK's yellow), no other. With an item chosen the legend ends above the selection bar (`--selection-height`, measured). Drawn-by-hand, lit and playback colours are laid over a type's colour as before. Not yet: sizing by the Ranking measure when it is chosen. Tests: `live-look.test.ts` LK1 to LK3, `graph-gaps.spec.ts` GP13 (the drawing read from its pixels), GP14, GP15 (200 and 201 items) and GP16 (hexagon, page and pin against circle, square and diamond, by their drawn proportions), `keyboard/live-graph.spec.ts` LF1b |
| Subgraph isolation | Select nodes (by lasso, or by clicking with Shift, Ctrl or Cmd held to add one at a time; a plain click selects one node alone), then *Save as a view* on the selection bar or in the right-click menu's selection actions (ADR-144 decision 4 and Amendment 5, ADR-097 step 1) — and the selection is kept as a private view of the case, listed in *Saved views (n)* and opened as a read-only lens (§3.1h); the case is untouched. A bounding-box selection has no implementation yet |
| Undo | Every canvas mutation is a step in an addressable history; the history panel is a list of named steps, not a stack of arrows |

**Expansion budget.** Every expansion previews its cardinality before executing. Above 500 new
nodes the action requires a filter or an explicit acknowledgement. This single control is what
stops an analyst turning a legible network into a hairball in one click, and it is the most
common complaint about link analysis tools.

**At the working set's cap (rule 2; spec/00 §4).** An expansion the cap refuses (the Conduit's 409
`limit_exceeded`) is said in the over-cap dialog's words, "Too many for the canvas: ‹n› nodes against a limit of
‹cap›.", with "Nothing has been added.". Nothing is drawn and nothing is cut. The refusal offers the cap's choices,
each by keyboard:
- **Expand by one relationship instead:** each type with what it would add. Not offered for an expansion already
  by one type.
- **Run as a batch job:** ADR-151 (Amendment 1: its result kept with the job, never a view).

R146 (no saved views in 0.7.5) took *Save a smaller view…*, the over-cap dialog's save form, from these choices.

Escape puts it away. A node taken out while it is open takes it with it. A 409 that is not the cap's stays
"Expand failed (409). Try again." (`canvas/CapRefusalPrompt.tsx`, `keyboard/canvas-expand-cap.spec.ts`,
`App.expandCap.test.tsx`).

### 3.1a Communities on screen (ADR-066)

A `Communities` button on the canvas draws a box round each group of closely linked nodes in the
view (Louvain, fixed seed, so the same nodes give the same groups). A group folds into one Group
Node (the box's button, `G` on a focused node, `Collapse all`, or a double-click inside the box) and
opens again (the same keys, or a double-click on the Group Node). The status bar says how many nodes
are folded into groups. It is a way of looking at the view: nothing is stored or sent to the server.
Every action is reachable by keyboard, and `keyboard/keyboard.spec.ts` proves each one.

### 3.1b Labels on nodes (ADR-076)

A `Labels` button on the canvas opens one picker for each type of node now in view, listing the
type's own properties (its identifiers, then its other properties; a sensitive property and a list
are never offered) and `Default`. The property chosen names every node of that type on the canvas,
in the search list and wherever else a node is named; a node that lacks the chosen property keeps
its default name rather than going blank. With nothing chosen a person is named "Family, Given"
(family name alone when there are no given names), a thing with a `name` (an organisation, a place) or a
`title` (a document) by it, a thing by its normalised value, and anything else by its id (corrected 6
October 2026: an extracted organisation called BPA was drawn as its id). The choice is kept in this browser only: it is not sent to the server, is not part of the
case, and is not shared with other analysts, as with the light and dark theme. The panel says so.
Reachable by keyboard (`Tab` to the button, `Enter` to open, arrow keys to choose, `Escape` to
close), and `keyboard/keyboard.spec.ts` proves it.

**How a label and a node are drawn (ADR-097 step 2; DESIGN.md v0.3 §5a).** A label is set at `--fs-11` in the theme's
primary text: in mono (`--mono`) when it is a literal value — the chosen property is one of the type's
identifiers, or with no choice the node is named by its normalised value or its id — and in `--ui`
otherwise (a person's name, a thing's name, a document's title). A label longer than 28 characters keeps its first 19 and last 4, an ellipsis between, so
both ends of an address or an account number stay readable; the full text is in the Inspector. A label
that would run past the canvas's right-hand edge is drawn on the node's left instead, and never before
the left edge. At 100% (a camera ratio of 1) a node is 20 pixels across in an uncrowded view, measured
from the painted pixels (`keyboard/canvas-look.spec.ts`); the far overview keeps nodes small, and
a crowded view still shrinks them as before.

**Zoom, the legend and the grid (ADR-097 step 2; ADR-115 E4).** At the canvas's top right, below the
toolbar, the legend and under it a zoom group named *Zoom*: *Zoom out*, the zoom as a percentage in mono
(100% at the camera's starting scale, following every move), *Zoom in* and *Fit to view*; F with the canvas focused fits too (the whole graph
framed, as an arrangement frames it, inside an 80px margin so the outermost nodes clear the toolbar
above the canvas and the selection bar below it — Sigma's 30px framed them under both, found live 11
October 2026 and checked by eye, since jsdom draws no WebGL). The legend (at the top right, above the zoom group) lists each type in view as the canvas
draws it (shape in its channel's colour), with how many, most first; *Legend* folds it to its title.
**Under the types, the links in view (ADR-117):** each link type with a line in its declared colour
(one of the nine channels, else the ordinary line), its name and how many, most first, and a checkbox
that leaves the type out of the view or brings it back — the "links to include" a prison analyst
filters a network by. Leaving a type out hides its links in this tab only, as hiding one link does:
nothing is recorded, nothing is removed from the working set, and every count stays what it was
(`CanvasLegend.test.tsx`; the walkthrough "the legend leaves a link type out of the view and brings it
back, by keyboard", `legend-leaves-out-a-link-type-by-keyboard`).
**The legend floats** (the owner, 14 October 2026: "the legend is hiding the button behind, can the
legend panel be a floating panel"): its grip, *Move legend*, drags it, or with the grip focused the
arrows move it 16px (64px with Shift) and Home puts it back; it never rises above its dock, so it
cannot cover the toolbar, stays inside the canvas, and where it was put is kept in this browser.
Moved, it is an overlay — a shadow, no hairline. **The corner sits below the toolbar as drawn**: the
toolbar wraps to a second row on a narrow canvas, and the canvas measures it, so neither the legend
nor the zoom group covers that row (`keyboard/keyboard.spec.ts`, at a width where the toolbar wraps). The
graph canvas, and no other surface, has DESIGN.md §9 exception 4's measurement grid: 1px `--border-subtle`
lines mixed to 40% on a 16px lattice (DESIGN.md v0.3), fixed to the screen. *Grid* in the toolbar's Show group switches it off and on
(pressed while it shows); the choice is kept in this browser (owner, 6 October 2026). All of them come after the view's own controls in Tab order.
Reachable by keyboard (`keyboard/keyboard.spec.ts`); the painted grid is read from the pixels
(`keyboard/canvas-look.spec.ts`).

**The canvas toolbar (ADR-097 step 2, design review item 12).** The canvas's own tools are one docked
row along its top edge, *Canvas tools* (36px, `--surface-panel`, a hairline below and no shadow:
DESIGN.md §6), in labelled groups: **Select** (the lasso), **Layout** (the layout, *Bubbles by* for
Clustered bubbles, *Arrange* — a re-run icon (ADR-115 E4) — which arranges again with the layout chosen), **Show** — one segmented control of *Communities* (pressed while on),
*Labels* and *Icons*, followed while Communities is on by what it found and *Collapse all* / *Expand
all* — and, after Layout, **Match strictness** ("Match strictness: Balanced ▾", opening the slider; ADR-145 Amendment 19
decision 5); then the case's last change ("Last change: Expanded, yesterday", a fixed label with no number and no name
(ADR-124 decision 8), from the history the History drawer lists; hidden below a 1100px window), which takes only the room
the row has left, ellipsised with its whole words in its title, so it never wraps the row; and, at the right-hand end,
**View** (*Hide selected link*, *Show hidden links (n)*, *Show links among all*, *Clear the graph*, *Add files*,
*Details* (ADR-115 E4, E6), and *Hide toolbar* last). Under 1220px of the canvas's own width (measured on this row;
the owner's ruling of 16 November 2026 estimated 1132) the words shorten: "Strictness: Balanced ▾" and "Hide", the
Layout and Show captions are not drawn (the groups keep their names), and the row is drawn tighter, so it stays one
row down to 912px in its quiet state; the controls drawn on demand (Communities' findings, the hidden links, *Previous
positions*, a *Custom* strictness) may wrap it to a second row, hiding nothing. A menu's panel and *Clear the graph*'s confirmation are laid over the canvas under their
button, as overlays with a shadow. The toolbar's controls are quiet buttons at `--fs-12`; a pressed or
open one is primary text with a 2px underline. Checked in the browser (`keyboard/canvas-look.spec.ts`:
the groups, one row, no shadow); each control keeps its own keyboard case.

**A toolbar that can be hidden (ADR-145 Amendment 19 decision 6; the owner's rulings of 16 November 2026).**
*Hide toolbar* at the right-hand end of the canvas toolbar, and of the Map's row (*Add site*, *Draw boundary*),
hides that toolbar: `hidden`, so out of the tab order and the accessibility tree. The case line is then slim (`ContextBanner`'s
`slim`) with *Show toolbar* at its right-hand end. Each names the toolbar in `aria-controls` and says whether it is shown in
`aria-expanded`; focus moves to *Show toolbar* on hiding and back to *Hide toolbar* on showing. **T**, with no
modifier, while the graph's canvas has focus, does the same, focus staying on the canvas (as F, L and G act there; WCAG
2.1.4, active only on focus), and is listed in "?" as "T — Hide or show the toolbar (on the graph)". The Map has the
buttons only (T on the map's container is on v0.6.1's list for the platform lane). The setting is the signed-in analyst's in this browser (`ospreyflow.glass.toolbar.<username>`, "hidden" or absent),
read before the first draw; where nothing can be kept (no one signed in, storage refused) it holds for the page. One
setting for the Graph and the Map; the Drawing board has no such toolbar and its line is always the full one; while a
page lies over the view (Amendment 18) the line is the full one (the canvas, inert, takes no key). On the Graph the canvas
toolbar lies over the canvas, so hiding moves the drawing area's top up by the toolbar's height, once, and the camera is
untouched. Held by `keyboard/glass-toolbar.spec.ts`, `keyboard.spec.ts`'s three cases (*match-strictness-by-keyboard*,
*hide-and-show-the-toolbar-by-keyboard*, *t-on-the-canvas-hides-and-shows-the-toolbar*), `App.chrome.test.tsx` and
`canvas/toolbarVisibility.test.ts`. The key was first Alt+Shift+T, which Chrome on Windows and Linux binds to focusing its
own toolbar; no combination with a modifier was free in every browser and screen reader, so the owner ruled T on the
canvas (16 November 2026; the browsers' and screen readers' own published key lists were checked, not a live screen
reader; the sources are in the lane's build record).

**Moving nodes by hand (owner, 6 October 2026; the spec was silent).** Dragging a node moves it, and moves
the whole selection when the node is in it; the camera does not pan while a node is held, and the click
that ends a drag does not change the selection. Only the main button drags: a right-click opens the menu and moves
nothing, and a drag ends when no button is held any more, wherever it was released. A node is moved with its resolution cluster, which is drawn
as one place. Shift with an arrow key moves the selection 8 pixels on screen, 32 with Alt too (the
keyboard route, rule 13). A node placed by hand stays where it was put when a layout runs for nodes added
later, in every layout; *Arrange* lays everything out afresh and forgets the placements. Positions belong
to the view and are not sent to the server (`keyboard/node-drag.spec.ts`, `keyboard/keyboard.spec.ts`).

**Links among what is on screen (ADR-098 decision 1).** An expansion of at most 100 new nodes into a view
of at most 2,000 also draws the links among its nodes and the rest of the view, so expanding a person shows
who among their correspondents wrote to each other, not only a star; when those links would pass the working
set's cap none of them is drawn and the canvas says so. For larger views, *Show links among these* on the
selection bar (two or more selected) and *Show links among all* in the View group draw them on demand, all
or none, and say how many (`keyboard/selection.spec.ts`, `keyboard/keyboard.spec.ts`). The selection bar's
control reads as a sentence, *Show links* · *− direct +* (ADR-098 Amendment 4; the owner, 14 October 2026:
"more elegant and intuitive"): − and + step **Degrees of separation** from *direct* (the default) to
*within 6*, the reading said as it changes; the bar is one line after the reference — quiet actions with no
box of their own, *Clear* after a hairline — and never wraps. Past direct
the routes between each pair of the selected nodes, at the fewest degrees that join them up to the chosen
one, are drawn with their nodes, and the notice says the links and nodes added, the pairs not connected
within it, and the pairs with more routes than were drawn. Above 8 selected it keeps to direct, and + says why.

**Hovering a link (ADR-115 E5, review item 11).** With the pointer over a link, a tooltip by the pointer
names its type and how many links of that type join the same two entities ("3 links of this type between
these two"), and goes when the pointer leaves (`keyboard/link-hover.spec.ts`). A keyboard user reads the
same from the Inspector with the link selected.

**Questions to the model, in a view (ADR-098 decision 4, ADR-144 decision 4).** While the selection holds a
Document, the selection bar offers *Ask the model about these…*: it saves the selection as a private view
named "Questions on <n> documents" and opens the *Questions* panel on that view, saying so ("Asking in the
view <name>, private to you until you share it", with *Ask about the whole case instead*); every question,
answer and proposal there is asked, listed and decided with the view's `view_id`, and reads only what the
view holds (spec 03 §3.1). A case opened on its questions carries `view=questions` in its address, kept
through the sign-in round trip as the Ingest tab is. The panel is also on the left
rail as *Questions*, for any case. It lists the case's questions in order, each with its answer, *Draws on*
buttons for the Documents it cites (each opens the reader), and the model's proposals with *Accept* and
*Reject*; a proposal whose words are not in the Document the model named is left out and counted. The
question box asks on *Ask* or `Ctrl+Enter`. Documents together longer than 80,000 characters are refused
with both figures in words, and the question is kept (`keyboard/questions.spec.ts`,
`keyboard/selection.spec.ts`).

**Where to start in a case's data: Explore (ADR-100).** While the canvas holds nothing, it shows *Where to
start* over the canvas; the same panel opens from the left rail as *Explore* at any time. Its blocks fold
(ADR-100 Amendment 9): *What this case holds* opens first and the rest are headings until opened, one screen
tall; in every block a row's facts are text and the pressable thing is a button. A ranked node's *Add…* asks
how much comes to the canvas: just the entity, its 25 or 50 busiest links (the steps below its degree), or
all of them through the canvas's own expand and its large-expansion question — the budget reads the node's
own busiest links (`node_id` on `/explore/busiest-links`), under the whole-case ranking's access rules. It
shows, for the case's datasets and the analyst's clearance only: *What this case holds* (the count of each entity type and
each link type, types with none left out); *Most connected* (the 10 nodes with the most visible links, saying
"The 10 most connected of N", with *Show n more* until "All N shown"); and *By entity type* (each type and its
count, opening to its 5 most connected and paging the same way); *Busiest links* (the links that stand for
the most records, "alice → bob · Communicated with · 50 emails", picking one puts the pair and their link
on the canvas); and *Busiest days* (the case's days with the most events, picking one sets the
timeline's window to that day and opens the timeline); and *Groups and bridges* (the largest groups, each
"Group of 3,669 · mostly Endpoint · around alice@…", and the nodes whose links reach the most other
groups, each counted against how many there are; a case too large to group says so with both figures); and
*What's new* (the latest loads into the case's datasets, each with its recipe, what it wrote that the analyst
can see and when, "The latest 10 of 14 loads"; and the nodes colleagues confirmed, and marked for suppression
with their reason, the latest first and each counted; a load is named, not picked, since one can hold the whole
case); and *Starter questions* (chains that suit the case's types, "Person → Endpoint → Endpoint, by “Uses”
then “Communicated with”", each run with one action: what it matches and the links among them go on the
canvas, all of it, or nothing with "At least 1,000 match" past the query builder's limit). Every node in it is a button that does what
choosing a search result does: puts it on the canvas, draws outwards from it and selects it. The figures are
the Conduit's (`/explore/counts`, `/explore/most-connected`), kept once counted and counted again after
a change, and the panel says when ("Counted at 09:05 UTC", ADR-100 Amendment 3); they are never
reckoned in the browser
(`keyboard/explore.spec.ts`, `src/explore/ExplorePanel.test.tsx`). A node's
Inspector has *Shares contacts* (ADR-100 Amendment 8): for each link type its type starts, "Who shares two
contacts by “Communicated with”?", then the ten who share most, "bob · shares 446", of how many; a pick puts
the two, what they share and the links among them on the canvas (`keyboard/inspector.spec.ts`).

### 3.1c An expansion that adds nothing says so (ADR-077)

Choosing a relationship from a node's menu (or pressing `Enter`, or opening a search result) asks the
Conduit for that node's neighbours. When everything it returns is already drawn, the Glass says so
beside the node instead of staying silent: "Nothing new: everything linked by SAME_AS is already in
view." when the type was chosen, or "No links from this node." when nothing came back at all. The
message is a notice, not an error (no alert, no error colour) and `Escape` closes it. When the
expansion brings in anything new, there is no message. `keyboard/keyboard.spec.ts` proves it.

### 3.1d The right-click menu (ADR-078, Amendment 1; ADR-098 Amendment 8)

Right-click on a node (or `\`, the ContextMenu key, or Shift+F10 on a focused one) opens a list. A node
not in the selection is selected first, so the menu is always the selection's, and its heading says what
it applies to: "2 selected", or the node's name. It opens with **the selection's actions, the bottom
bar's own, in its words and order** (`canvas/selectionActions.ts`; *Undo select what is lit* while it
stands, *Expand*, *Show links* for two or more, *Ask the model about these…*,
*Save as a view*, *Remove from view*, *Clear*; on the GOV.UK live graph since FC1, *Remove from the case* and no *Save as a
view*: §3.1h). With one node selected, its own entries follow: **Expand by link type**, each type with
the count of its links the reader may see (the preview's `link_count`) in a quieter tone at the right edge,
the types with none folded into one line ("7 types with no links") that opens in place; then
**Actions** (explain cluster, view messages, mark for suppression and the rest), below a hairline.
On the GOV.UK live graph, a vehicle's or a person's Actions open with *Play on the map* (R62), so the
entries that were there keep their places from the end and End still reaches the last of them (`keyboard/graph-map-switch.spec.ts`
GS3, GS9; `keyboard/live-graph.spec.ts` LM5, LF1 to LF4, LK14). With
two selected, the pair's own (*Link to*, *Split from*, *Find paths to*) follow instead; with more, the
selection's actions alone. In the menu the arrow keys step through the entries, Home and End go to the
ends; the headings are not focusable. The menu never opens over the bottom bar: once drawn it moves up
clear of it. It is drawn above the canvas's own layers, so none of its labels or nodes show through it;
its heading is in the page's own face (ADR-097 Amendment 3). All colours and spacing are from the tokens.

### 3.1e Icons on nodes (ADR-079)

A node is drawn as its type's shape and hue with an icon inside it. The icon comes from the ontology
(`EntityTypeDef.icon`); an `Icons` button beside `Labels` lets the analyst change it, for each type
of node now in view, to another of the twenty built-in drawings, to none, or to a small picture of their
own given from a file (png, jpeg, webp or gif, up to 5 MB; an SVG is refused). The picture is cut to
its middle square and kept as a 64-unit thumbnail. The choice is kept in this browser only: it is not
sent to the server, is not part of the case, and is not shared with other analysts, as with the
theme and the label choice. The panel says so. The icon is drawn in white or near-black, whichever
reads better on the fill, and fades with a dimmed or filtered-out node. A node is small until the
view is zoomed in, so the icon is a reading aid at close range, not at overview. Reachable by
keyboard (`Tab` to the button, `Enter` to open, arrow keys to choose, `Escape` to close; the file
control is an ordinary file input), and `keyboard/keyboard.spec.ts` proves it, including that a
picture given from a file reaches the canvas's pixels.

**One entity's own picture (ADR-105).** An entity whose type a picture may depict (`DEPICTS`'s
`to`) has a *Picture* part in the Inspector: its current picture, *Set picture* (a file, its marking
and its legal basis, both required) and *Remove picture*. Unlike the type's picture, it is evidence
held in the case on the server, so every analyst who may see it sees it. The canvas draws, in order,
the entity's own picture, the analyst's picture or drawing for the type, then the ontology's icon.
The pictures of the nodes in view are asked for when the view changes
(`canvas/entityPictures.ts`), fetched with the analyst's token, and drawn small through the same
thumbnail and data-address check as a type's picture. Reachable by keyboard
(`keyboard/inspector.spec.ts`, `set-an-entitys-own-picture-by-keyboard` and
`remove-an-entitys-own-picture-by-keyboard`). Not proved: the entity's picture reaching the canvas's
pixels, as the type's picture is; the precedence is a unit case (`canvas/entityPictures.test.ts`).

### 3.1f The right-click menu on a link (ADR-080)

Right-click on a drawn link (the click finds the nearest link within 6 pixels), or select it (`L`
steps through a focused node's links) and press `\`, to open a list titled `TYPE: A ↔ B`. A
**same-as** link offers *Collapse into one node* (*Expand* once folded), *Confirm as the same*, *Mark as
not the same*, *Explain this link*, *Add a note* and *Hide link*. A **not-the-same** link offers *Add a
note* and *Hide link* only. **Any other** link offers *Show emails (n)* (or *Show events (n)*, by what the link's events are;
ADR-089), *Change link…*, *Show change history*, *Add a
note* and *Hide link*.

*Collapse into one node* is a view, not a change: the matched nodes (the whole resolution cluster when
both ends are in one, otherwise the two ends) fold into one Group Node by the same machinery as
Communities, nothing is merged in the store (rule 6), and the fold is lost on reload. A link inside a
folded group is not drawn, so the Group Node's own menu has *Expand group*; double-click and `G` still
open it. A fold made from a same-as link is opened again whenever the resolution changes (the slider moves, or a
match is confirmed or refused), with a short notice, because the clusters it was made from are no longer
the same (ADR-080 Amendment 1). *Confirm as the same* and *Mark as not the same* open a small box that asks **why**: a
reason is required (the button stays off until there is one; Control/Cmd+Enter confirms, Escape
cancels) and is kept in the audit trail with the analyst's name. *Explain this link* opens the cluster
explanation for the cluster the two are in, or says they are not in one at the current threshold.
*Add a note*, *Change link…* and *Show change history* select the link and take the Inspector to the
matching section.

*Show emails (n)* takes the Inspector to its **Emails** section (ADR-089): the events the link stands
for, newest first, fifty at a time with *Show more*, each with its date, direction, subject and the
first words of its text. Choosing one opens it to read, with its sender, recipient, date and whole
text (ADR-095; a note says so only for an event loaded before then, when the text was cut at 4,000
characters). *Put on the canvas* in the list writes the emails (or a phone link's messages) inside the
timeline's window as Documents and draws them, exactly as the link menu's *Show emails (n)* does,
or says the view would be too full (ADR-095 decision 4). Reachable by keyboard
(`keyboard/link-events.spec.ts`). On a link between two email addresses (`Endpoint.endpoint_kind` is `email` at the source)
the menu's next entry, *Put the emails on the canvas* (*Put the messages on the canvas* for phones), puts the
emails inside the timeline's brushed window (all of them when nothing is brushed) on the canvas as
Documents, linked to both addresses, and says how many (ADR-092; split from *Show emails (n)*, which now
only lists them, on the owner's ask of 6 October 2026, since one entry doing both was named for one); past
the working set's cap nothing is added and the message says by how much and to narrow the timeline.
A link whose events carry no text (a PaySim transaction, an HMP incident) keeps the Inspector list
only. A link between two phones (`endpoint_kind` `msisdn`, `imsi` or `handle`) is named for its
**messages** (ADR-094): *Show messages (n)*, "· 3 messages", the Inspector's **Messages** list,
where a message is named by its first words and a call by its length; *Show messages* puts the
messages with text on the canvas as Documents titled by their first words, and says how many events
had none (a link of calls only is said to have none, as a notice). Proved by keyboard in `keyboard/link-menu.spec.ts`.

An opened email offers extraction (ADR-089 step 3) as two equal, always-offered buttons named for
what they do (ADR-098 Amendment 3): *Quick scan* runs the fast recogniser (Stanza, ADR-098
decision 2), whose findings carry no score and say *found by Stanza*; *Deep read (model)* runs the
deployment's extraction model (`models.extraction`, decision 3), whose findings carry a confidence
each and are added to those listed. The email becomes a `Document` node linked to its sender and
recipient by `MENTIONED_IN`, both appear on the canvas at once, and the findings are listed as
suggestions. Nothing a model finds reaches the graph until a person
accepts it (rule 5): *Accept* on one finding writes it as an inferred node with a `MENTIONED_IN` link to the
email, both onto the canvas, where it is confirmed from the Inspector as any inferred node is. *Reject*,
beside it, marks the finding rejected and writes nothing (owner, 6 October 2026), in the Inspector's list
and in the reader alike. Reachable by keyboard
(`keyboard/link-events.spec.ts`).

The change form asks **what stands behind the link** each time, with no default (ADR-081 Amendment
1 item 6, Amendment 2): *Direct* is offered only where the link's type is Direct and the link is not
already probabilistic; *Probabilistic* is always offered; where only one answer is possible the form
states it. The reason given for the change is the reason for a probabilistic mark, and the Inspector's
*Basis* row points to the change history for it. A link is never promoted to Direct by hand. Reachable
by keyboard (`keyboard/link-change.spec.ts`).

The Inspector's **Change this link** form (any link other than same-as and not-the-same) offers the
link type (only those the ontology allows between the two ends, never a same-as type), the properties
that type declares, the dates it covers, the records behind it, and a **required reason**. Saving
replaces the link and keeps the old one: **Change history** lists every change newest first, each with
who made it, when, the reason, and what the type, details, dates and record count were before and
after. Notes follow the link to its new version. Every write from the menu is recorded in the audit
trail attributed to the analyst. Reachable by keyboard throughout (rule 13: `keyboard/link-menu.spec.ts`,
`keyboard/link-change.spec.ts`). A menu or box that closes returns focus to the canvas.

**The link's handling is changed there too (ADR-102).** The form offers the classification, handling
code, action code and sanitisation code from the deployment's scheme, never the units. A raise is an
ordinary change. A choice lower in any part says so ("This lowers the link's classification: only an
Author may, and it is recorded") and saves only once *I mean to lower this link's handling* is ticked;
the Conduit refuses an Editor who is not an Author. The history says "Handling: SECRET, C → OFFICIAL, P".
A link written again by a load never lowers its handling (ADR-102 decision 1), so this form is the one way
down (`keyboard/inspector.spec.ts`).

**When no type fits, an Editor defines one there (ADR-090).** The types the form offers are the case's
own (`GET .../link-types`): the ontology's (the default dataset's), those a data engineer accepted into
the model of a dataset the case reads once that version is live, and those proposed in this case alone
(ADR-143 decision 9; L3.5), each proposed one marked "(proposed)"; one proposed before ADR-099 Amendment
3 and not yet placed keeps ADR-090's rule. **Define a new
type…** asks for a name in sentence case ("Known to"), from which its ID is made (`KNOWN_TO`, which may
be edited), whether it goes either way round, a colour and a thickness (both optional), and why no
type fits; the ends are the link's own. Proposed, it is chosen at once in the form and, being
probabilistic until a data engineer of its dataset accepts it (choosing Direct or Probabilistic), its
basis is stated, not asked; on the canvas its links
are drawn dotted in its own colour and thickness, named by its label. The Glass reads the case's types
when a case opens and again after a proposal or a decision. A refused name is said in the server's
words. **The Studio's *1 Model* tab decides a dataset's proposals** (ADR-143 decision 9, ADR-090 Amendment 4;
L3.5; `linktypes/ModelProposals.tsx`): below the model, *Proposed link types (N to decide)* lists, to a
holder of `accept_types` of that dataset, each proposal's label and ID, a *Proposed*, *In the draft
model*, *In the live model*, *Accepted, not in the model* (lost from a discarded draft: **Add <type> to
the draft model again…**), *Declined*, *Withdrawn* or *Merged* tag, what it means, its ends and
direction, who proposed it and when, never the case (rule 3), with **Add <type> to the draft model…**
(asking *What stands behind its links?*, Direct or Probabilistic, no default) and **Decline <type>…**,
each asking *Why? (required)* (Ctrl/⌘+Enter decides, Escape cancels and focus goes back to the button;
the outcome takes focus). To a holder not cleared for the case's marking (ADR-143 Amendment 4's *Open*,
the strict reading meanwhile) a row says only *A proposed link type above your clearance*, with no words,
tag or decision, and is left out of the count. The tab reads *1 Model · n proposed*, n being the
proposals this person may read and decide in this dataset; a reminder with its tip shows above the
Studio's other tabs; and the top bar's *Needs you* lists them (ADR-090 Amendment 4, ADR-145 decision 11;
L2.7), all three from `GET /v1/me/needs-you` (spec 03), which says nothing of a dataset whose proposals
the reader is not cleared to read. A refusal is said in the Conduit's words; to a person the routes refuse the block
is not drawn. Under the GOV.UK brand it is a summary list with tags, GOV.UK buttons and a textarea with an
error summary. Keyboard: `keyboard/model-proposals.spec.ts` (`MODEL_PROPOSALS_ACTIONS`); axe in dark,
light and GOV.UK with the form open and its error shown. **Admin has no *Proposed types* section**
since L2.7 (ADR-090 Amendments 4 and 5). The proposals that name no dataset (those made before ADR-099
Amendment 3 among them) keep their administrator's routes (`/v1/admin/link-types`, behind
`manage_ontology`; ADR-143 decision 5), with no screen of their own; the list holds no proposal that
names a dataset, in the store's own query. A proposal is not yet
withdrawn from the Glass: the route exists (spec 03 §3.4) and the form does not offer it.

### 3.1g Two more layouts: a force-directed tree and clustered bubbles (ADR-083)

The Layout menu also offers **Force-directed tree** and **Clustered bubbles**. The tree grows from the
selected node (the most linked node if none is selected) and settles under the same forces as the
organic layout, with only the links of the tree pulling; each piece of the graph the root does not reach
gets a tree of its own, so nothing is left out. Links not in the tree stay, drawn faint. Clustered
bubbles draws one circle for each group, with its name and size, the group's nodes packed inside and
the circles packed against one another; a second choice, **Bubbles by**, picks *Entity type* (the
default) or *Community*. Both only move nodes: nothing is stored or removed, and both are reachable by
keyboard through the Layout choice (`keyboard/keyboard.spec.ts`).

**Arranging and the view (ADR-060 Amendment 2).** When nodes arrive (an expansion, a search result, a
delta) the nodes already settled stay exactly where they are and the new ones settle around the neighbours
they came in beside; the camera is not touched, so the view never moves under the analyst's hands. When the
analyst asks (the Layout menu, *Arrange again*), or the resolution releases nodes, everything is arranged
afresh and the view is fitted to the result; the first fill of an empty canvas is fitted too. Only nodes
that are going somewhere are animated. `keyboard/keyboard.spec.ts` proves an expansion leaves the camera and
the settled nodes where they were.

### 3.1h Save as a view, and the case's views in the Cases drawer (ADR-144, ADR-097)

**Superseded on the GOV.UK pages by FC1 (the owner's R96, "view" dropped; the conductor's ruling C-0154, 7 December
2026) and R146 (the owner's answer of 7 December 2026: no saved views of any kind in 0.7.5; C-0154 Q2 (b)).** A case has
no saved views, and no page makes one; a slice of a case is kept in a dossier, and a way to keep one beyond that is a
future feature (0.7.6 or later). Items are **added to** or **removed from the case**, and never touch the dataset.
- **The selection bar and the selection's menu** offer *Remove from the case* (to an Editor, while the selection holds
  an item not drawn on a board). It sends one `DELETE …/nodes` with exactly the selected ids, as *Remove from view* did.
  They offer no *Save as a view*: nothing the selection offers sends `POST …/views`, and since R146 nothing on the graph
  does (the over-cap form went, below).
  Tests: `live-graph-select.spec.ts` GW66, GW69, GW72; `live-graph-arrange.spec.ts` GW77, GW79, GW80; `live-lit.spec.ts`
  GW113; `keyboard/live-graph.spec.ts` LS7, LS8, LT1 (`remove-selected-from-the-case-from-the-selection-bar`,
  `remove-selected-from-the-case-from-a-selected-nodes-menu`, `select-what-is-lit-then-remove-from-the-case-by-keyboard`).
- **No way to list or open a saved view on the case's working screens** (C-0154, Q1 (a), narrowed at 02:52 on 7 December
  2026). A stored view that is not a board stays where it is, unread and untouched: nothing is deleted, so no analyst's work
  is lost.
  - Boards stay. They are rows of the same `case_views` table (`drawing=true`).
  - **The graph page** reads no saved view: its scripts-off sentence links to the case's map, which lists every item on its
    graph by name (R68); there is no *Saved views* section under the graph and no *Saved views* in More tools. R103's gate is
    the page's one `GET /v1/me/rights` read, the same role right the graph's routes take (`require_right(Right.INVESTIGATE)`):
    rights read without `investigate` are the right-needed page with the way Home; rights that cannot be read draw the graph,
    its tools saying the rights are unread, and the Conduit's graph routes refuse all the same (rule 4). Tests:
    `live-graph.test.ts` GW1, GW8, GW8b, GW9, GW10; `scripts-off/live-graph.spec.ts` GL1, GL2; `live-frame.test.ts` GW138,
    GW144; `batch8/open-case.test.ts` B8O9, B8O12; `batch8/sweep.test.ts` B8S3, B8S6; `analyse.test.ts` AN5, AN13.
  - **The case's page** reads no saved view (no `GET …/views`, no `GET /v1/me`) and lists none: no table, no share, no
    delete, no page that asks before a delete (`&delete=` is the 404 page, and a share or a delete posted is too, with
    nothing sent), no *Ask about this view* and no map link. R146 took its save form, the contents' *Save a view* and
    `#saved-views`: a save posted (`action` save) is the 404 page, and nothing is sent. **The case's views as a page of their
    own** (`/cases/views?case=<id>`, batch 2's `viewsList.ts`) is a path nothing serves. Tests: `case-views.test.ts` CS45 to
    CS61 (scenario CS's rows, rewritten); `cases.test.ts` CS8, CS12, CS24, CS25; `cap-links.test.ts` CL2;
    `keyboard/cases.spec.ts` CK4, CK7; `scripts-off/cases.spec.ts` CO1, CO3, CO5; `batch2/risk-and-views.test.ts` B2V1.
  - **Ask & Chat's view conversation** (slice GA1d, `/cases/ask?case=…&view=…`) goes: nothing links to it once the case's
    page lists no view, so `view` in Ask's address, on a read or any post (an ask, a check, a review, an answer's actions, a
    marker), is the page of a path nothing serves and asks nothing; the case's own conversation never reads `GET …/views`
    and never sends `view_id`. A view's stored conversation stays, unread. Tests: `ask-view.test.ts` AC46 to AC57 (scenario
    AC's rows, rewritten); `ask-actions.test.ts` AC59; `keyboard/ask.spec.ts` AK5; `scripts-off/ask.spec.ts` AO5.
  - **Ask's *Save as a view*** (slice GA1e) goes, under each answer (FC1) and on the cap's refusal page (R146); *Show all on
    graph* stays alone. Past the cap the page says the cap's sentence, that nothing was added, and the way back; an `action`
    `save` posted by hand is the 404 page, and nothing is sent. Tests: `ask-actions.test.ts` AC59, AC62 to AC64, AC70;
    `ask-look.test.ts` A1b; `keyboard/ask.spec.ts` AK3, AK7; `scripts-off/ask.spec.ts` AO1, AO7.
  - **A new whiteboard starts blank** (REQ-071's start from a saved view goes): the form reads and offers no saved view, the
    make sends `{name, start: "blank"}` alone, and a `view` posted by hand is the page of a path nothing serves (an empty one,
    as the old form sent for blank, is a blank board). Boards themselves are untouched. Tests: `boards-new.test.ts` NB1 to
    NB6; `boards-write.test.ts` BD18, BD20; `boards.test.ts` BD9; `keyboard/boards.spec.ts` BK4b; `scripts-off/boards.spec.ts`
    BO3b.
  - **The assessment's evidence is the case's graph now** (C-0413, adapting the owner's E-1 (a) to R96): the page reads
    `GET …/working-set/members` once, as the person, and says "the items on the case's graph"; there is no chooser, and a
    `view` in its address is the page of a path nothing serves; past the cap, the route's typed `limit_exceeded` is said with
    its two options (R146) and no checkbox (rule 2). AE2's export takes the same set. Tests: `assessment.test.ts` AS5, AS12, AS16,
    AS19; `assessment-export.test.ts` AS20, AS22 to AS25; `assessment-ux.test.ts` AX1 to AX4; `keyboard/assessment.spec.ts`.
  - **The case map is the case's own map only** (R68's `graph=now`; C-0154, Q3 (a)). `view=` is the map's 404, with nothing
    asked, on the map, its gazetteer forms, "Who was near" and a place's Provenance address (its check's scope is `"graph"`
    alone). The case alone (`/cases/map?case=…`), and with `play`, is a 303 to `graph=now` (and its Play); batch 6's choice of
    a saved view (`map-choose.njk`, its words) goes. "Who was near" reads the case and its working set as the map does, and is
    offered from a drawn boundary on the case's own map. The saved view's page (FC1-C's) links to no map; the site plans'
    page links the case's own map straight. The map's words say "the case's graph" where they said "this view". The places come
    in the members route's id order. Tests: `batch7/graph-map.test.ts` GM9 to GM12 (MP110 to MP113); `batch6/map-choose.test.ts`
    MC1 to MC3; `case-map.test.ts`, `case-map-graph.test.ts`, `case-map-provenance.test.ts` MPV1 to MPV9, `map-places.test.ts`,
    the batch 6 and batch 7 map tests and the map's keyboard and scripts-off specs, each on the case's own map.
  - **The working-set cap offers two options** (R146; C-0154 Q2 (b)): `filter` and `promote_to_batch` (`LimitOption`), said
    in words. *Save a smaller view* goes from every cap and over-cap page: the live graph's over-cap state and a saved view's
    409 say the two options and *Try again*, with no form, and the over-cap form's post to `/cases/views` is the page of a path
    nothing serves; the five links to the case page's save form (the expansion cap, Add many items, Ask's cap, the query
    builder's cap, the search's cap) go. Tests: `cap-links.test.ts` CL1 to CL3; `view-over-cap.test.ts` GV29, GV30, GV35,
    GV36; `live-graph-over-cap.spec.ts` GW109 to GW111; `add-by-list.test.ts` GW58; `graph-seed.test.ts` GW132;
    `patterns.test.ts` PQ11; the Python cap tests (`test_the_cap_never_offers_to_save_a_view`).
  - **A batch expansion keeps its result in its job's own record** (ADR-151 Amendment 1): the ids of what its requester
    could read, for the job's day, read only by its requester and counted again as they are now (rule 3); no view is saved,
    no name is asked, and the page says what the job found and links no view. Tests: `test_batch_expansion.py` (the
    clearance-drop case and its plant), `test_batch_expansion_live.py`; `batch-expansion.test.ts` GW43, GW46 to GW48;
    `batch-expansion.spec.ts` GW60, GW61.
  - **Left for FC1-C:** the saved view's own page (`/cases/views?case=…&view=…`), its link and split forms
    (`viewResolution.ts`), and the Conduit's saved-view routes and store (ADR-144), which no page reaches any more.
- **Differences from the prototype under R96** (`PROTOTYPE_FINAL_2026-12-06.html`), by C-0154: the account page's
  "Your saved views (3)", and the layer deletion's "2 saved views show items from this layer", are not built; and the graph's title
  row names three tools, not wave2f screen 2's four (*Saved views* is gone).

The text below is the React workspace's (ADR-144), kept as the record.

A case is the only container (ADR-144 Amendment 1); no case is made from another. A **case view** is a
saved lens on one case: a name, its creator, private or shared, a node selection or a filter, a layout,
a timeline window and a resolution threshold. It holds **no data**: opening it re-reads the case now,
as its reader may see it (ADR-144 decisions 1 and 2; spec 03 §3.1, case views).

**Saving one.** Selecting nodes shows the **selection bar** (ADR-097 step 1, below), whose **Save as a
view** opens a small form over the canvas: *View name* (offered as "Selection of n nodes", or right
after *Select what is lit* the window's own name, "5 Jan – 30 Apr 2026, selected"), *Save view* and
*Cancel*; Enter saves and Escape cancels. The view keeps the chosen nodes, where they sit now and the
timeline's window; its threshold is left unset, so it opens at the case's. A selected Group Node stands
for every member of its group. Nothing on the case changes. A view is **private** to the analyst who
saved it until they share it. A refusal is said on the form, in words, and nothing is saved. Under the
GOV.UK brand the form is a GOV.UK form (`govuk-form-group`, `govuk-label`, `govuk-input`,
`govuk-button`; ADR-144 decision 7).

**Seeing and working the selection (ADR-093, ADR-097).** A selected node is drawn larger with a bold
brass ring (§4's table). While anything is selected, the **selection bar** floats at the bottom centre
of the canvas (an overlay: a shadow, no hairline): "n selected", the only live count of the selection
in the page, then *Expand* (each selected node in turn, each through its own preview and the working
set's cap), *Save as a view*, *Remove from view* and *Clear* (with its *Esc* key cap); Escape
clears, on the bar or on the canvas itself. *Expand* is the bar's one primary action, in brass, and the bar's
count the page's only one — the Inspector's several-node view repeats it nowhere (ADR-115 E4). The canvas
shows its own focus ring (2px brass, inset) and its accessible description says what is selected
("Selection of 2. Arrow keys move between nodes, Escape clears."). It replaces the
corner chip and the toolbar's *Remove selected*. When more than one node is selected, the Inspector lists them
by name under "Selected (n)": choosing a name centres the canvas on that node and leaves the
selection as it was, and × takes it out. Proved by keyboard in `keyboard/selection.spec.ts`
(registry `SELECTION_ACTIONS`); the ring by painted pixels in `keyboard/selection-look.spec.ts`.

The selection is built with the lasso, or by clicking nodes with Shift, Ctrl or Cmd held (each adds the
node, or takes it out again). *Save as a view* is on the selection bar and, as one of the selection's
actions, in the right-click menu (ADR-144 Amendment 5); a right-click on a node outside the selection
selects it first. Both open the same form; `keyboard/keyboard.spec.ts` proves each by
keyboard.

**Opening one: a read-only lens (the owner's ruling of 8 November 2026, ADR-144 Amendment 2).** An
opened view takes the canvas's place: its items as the Conduit answers them (only what the reader may
see now, each already collapsed at the view's threshold, or the case's when it has none), placed where
the view keeps them, and the timeline set to its window. The case line says what is open (ADR-145 Amendment 19; no
strip over the canvas, so opening or closing a view moves the canvas by nothing): after *Saved views (n)*, "Whole
case", or "Saved view: <name>" with its *Private* or *Shared* tag, **Details ▾** and **Back to the whole case**
(GOV.UK's back link in that look). *Details* opens over the canvas and holds "n items in this view could not be shown"
when the Conduit counted any (never which, nor why), "Nothing in a saved view changes the case.", where the view was
opened from with its own way back ("From alert <title>", *← Back to the alert*, which is also on the line), and a
merged drawing's *Notes from the drawing (n)*; Esc closes it. The line folds rather than wraps (Amendment 19 decision
4). Nothing in a view
changes the case's working set: the selection bar offers *Save as a view*, *Ask the model about these…*
and *Clear* only; the toolbar offers no *Clear the graph*, *Add files* or *Show links among all*; a node's
menu offers only what changes nothing (read full screen, view messages, expand a group, save the
selection as a view); and a link's menu only folding, a note, hiding, its history and its events (no
*Confirm as the same*, *Mark as not the same*, *Explain this link*, *Change* or *Put the emails on the
canvas*: explaining asks the case about clusters worked out at the case's threshold, not the view's).
An action that would change the working set asked for another way is said ("This is a saved view: nothing in
it changes the case. Go back to the whole case to change it."), not done. When the view opens, focus moves to
its name on the case line; the next Tab is *Details*, then *Back to the whole case*, which returns focus to the case
line's *Saved views*. A view past the working set's cap is refused with its own figures, never cut to fit
(rule 2). The lens is the Graph's: the Map, the Matrix and the status bar go on showing the
case while a view is open. A view with no window clears the timeline's window while it is open, and
*Back to the whole case* gives the case's window back and takes `case_view` out of the address. The over-cap
dialog, the case's, steps aside while a view is open on the Graph, and shows on the Map and the Matrix,
which show the case, and again on the Graph once the analyst is back on the case, if it is still past
the cap.

**Views ▾ by the graph (ADR-144 Amendment 3) — withdrawn (ADR-144 Amendment 6, the owner, 14 November 2026).** The
canvas toolbar has no *Views* menu: the case line's *Saved views (n)* is the one route on the case's own screen to its
saved views; *All cases* still lists each case's saved views (ADR-145 Amendment 17).

**Where views are listed (ADR-144 decision 5).** The **Cases** panel (opened by the case switcher's *All cases*, or
at its views by the case line's *Saved views (n)*, ADR-145 Amendment 15) shows, first, the open
case's **Saved views (n)**: each view the reader may see (their own, and those shared with the case)
with its *Private* or *Shared* tag and *Open*; its creator alone is offered *Share with the case* (while
it is private) and *Delete*, which asks once — "Delete this view? Nothing on the case is deleted with
it." Under the GOV.UK brand the panel is a GOV.UK summary list with `govuk-tag`s (decision 7). Below it,
every case the caller holds a level on is listed once, the case on screen marked "you are here", with
each case's views beneath it; a view of another case opens that case on the view (`case_view` in the
address, kept through the sign-in round trip). The top bar's case menu lists the same cases, without
their views. A member is never shown another's private view: the Conduit never sends it
(`keyboard/views.spec.ts`, registry `VIEW_ACTIONS`).

Opening another case from the drawer reloads the page, as every case switch does (§1): the working set, timeline and delta stream are each built once per case. The expansions and filters of a case are kept on the server, so they are still there; where nodes sit on screen and what was selected are not. Opening a view of the case on screen does not reload. Having several canvases live in one page, so that switching is instant and keeps the layout, is a later step.

**An expansion run as a batch job (ADR-151; spec/00 §4's third choice).** When the cap refuses an
expansion, the refusal on the canvas offers *Run as a batch job* beside expanding by one relationship
and saving a smaller view. Choosing it sends exactly the refused expansion to the Conduit
(`POST …/batch-expansions`), and a panel at the canvas's foot, `workingset/BatchExpansion.tsx`, follows
the job. It is drawn on the Graph alone: elsewhere in the case (Reports, Figures, the Map, the Studio, the search
results, a document read full screen) it is hidden, not closed, so it goes on following its job and is there again on
the way back to the canvas, showing where the job is then. While hidden it announces nothing: a job that ends meanwhile
is said when the panel is next on screen. Where the App draws another page altogether (Home, Admin, All cases) the
panel goes, and the App keeps the job it started, so the panel drawn again follows that job and never starts it a
second time (`App.batchExpand.test.tsx`). The panel
starts one job, whatever it is given later, until *Try again*, and sends one POST
under React's StrictMode, which runs its start twice on one mount. It is not modal, so
the analyst can go on working while the job runs. It asks where the job is every two seconds, with
the newest token the page holds. It shows the server's sentence for each stage, refusal and failure as
given ("Expanding from 12 nodes", "Saving the view"), and its own words only where the server sent
none. Nothing joins the working set: when the job is done, the panel says so in the server's words and
offers *Open the view* (ADR-151), which opens its result, a private view of the case, as the read-only
lens (§3.1h), as the App opens any view: a view asked for after it wins. It never opens unasked: the job
may finish minutes later, with the analyst in another view or place. Once the view is open the panel
closes and the lens's banner takes focus; otherwise the panel says why it could not be opened, in the
App's own sentence. When *Open the view* or *Try the batch job again* is pressed, the button goes and
focus moves to the panel's heading, never to the page's top; a job ending moves no focus. A view past the canvas's limit is kept and named, and nothing is cut to fit.

The refusals are said in words:
- a case level below Editor, in the Conduit's own sentence;
- an account without the right to expand (each, and no job started);
- a case not opened;
- a batch expansion of the reader's already running in the case, which the panel follows instead of
  starting another, without this request's figures, since it may be another expansion;
- a job refused for its size or for another reason, with figures and how to narrow;
- a failed job, which offers *Try the batch job again*, except while a view is open;
- a job not the reader's or no longer shared;
- a done job whose view has since been deleted;
- a reading refused (the sign-in ended) or failing for a minute, after which the panel stops asking
  and says the job carries on.

While the job runs, the panel says that closing it does not stop the job, and that asking for a batch
expansion in the case again follows it while it runs (the Conduit's 409 names the running job). A
state the Glass does not know is said as a failure, never read as progress.

The jsdom cases are in `workingset/BatchExpansion.test.tsx`. The panel's three actions (*Open the view*, *Try the batch job
again*, *Close*) are proved by keyboard in
`keyboard/batch-expansion.spec.ts` (registry `BATCH_EXPANSION_ACTIONS`), and so is each of its states
under axe in the three looks. Starting the job from the cap refusal is proved by keyboard where that
refusal's own cases are (`keyboard/canvas-expand-cap.spec.ts`, registry `CANVAS_CAP_ACTIONS`), from
*Run as a batch job* through the panel to its result opened as the view, its POST the canvas's own
refused `/expand` body, and again under StrictMode. The App holds each choice with the case and the person
it was made in and for, and drops it when either changes, so a panel never follows one case's job in
another nor shows one person's figure to the next (`workingset/useBatchExpansion.ts` and its test). A
second choice gets its own panel, and no batch job is offered while a view is open
(`App.batchExpand.test.tsx`).

### 3.2 Social network analysis

Metrics panel, computed on the working set in a Web Worker, recomputed on filter change:

- Degree, weighted degree
- Betweenness (exact to 20k nodes, Brandes-sampled above)
- Eigenvector / PageRank
- Local clustering coefficient
- **Clique Metric** (defined in `01_DOMAIN_MODEL.md` §6.2)
- Community assignment (Louvain, connected-components split — `06_DECISIONS.md` ADR-029)

Each metric is applied to the canvas as **size**, never as colour — colour is reserved for
entity type. The sequential ramp from the design system is available for a heatmap overlay when
the analyst explicitly asks for one, and it is monotonic in lightness so a greyscale print of the
chart still reads.

The metric panel is a ranked list, not a chart. Clicking a row selects and centres that node.
Two metrics can be shown side by side, which is how the Clique Metric earns its keep — the
insight is "high clique score, low degree centrality", and that comparison has to be visible in
one glance.

The panel opens on **Ranking**, with **Community detection** (named so since ADR-097 step 3, apart from
the canvas's *Communities* view) and **Filter** folded; parts open independently, more than one at a
time, and a folded part keeps what it holds, so nothing is fetched again on opening it (ADR-096
decisions 0 and 4, replacing ADR-070's one-at-a-time strip).

**Filter (ADR-088).** Two social-network filters, both of which dim and never remove (§2 rule 2). A
*Relationship strength* slider dims every link whose weight is below it and every node left with no
strong link, so the network thins to its strongly linked core and grows back as the slider returns. A
*Filter by metric* choice, any of the seven metrics above, fetches that metric's values and offers a
*Metric value at least* slider from the smallest to the largest; nodes below it dim, as does a node the
metric gave no value. The two add to each other and to the timeline's dimming, and the status bar counts
the union. A filter belongs to the view and is not stored; *Clear filters* returns the full picture.
Reachable by keyboard (`keyboard/metrics-panel.spec.ts`).

**Connection strength and rarity (ADR-139).** The Metrics panel's metrics gain *Connection strength*
(a link's stored weight with the influencers in force, `01_DOMAIN_MODEL.md` §6.1a: a link below the
threshold dims, and a node none of whose links reaches it) and *Shared-attribute rarity* (a node takes
its rarest pairing with another of its kind in view; per dataset or across the case), ranked and
filtered as the others, read from `connection-strength` and `rarity` (spec 03), never computed in the
browser. The Matrix view's link table gains **Strength** and **Rarity** (of the link's two ends),
sortable. The legend box gains a *Connection strength* part listing exactly the influencers in force,
each with its trigger, links, change, size and layer (a case override marked), the direct link types,
what the case switched off, and the rarity note. The Inspector explains a selected link's strength (its
count against what is heavy, recency, rule and version, each influencer applied naming the kind of
record that evidenced it) and ranks what its two ends, or two selected nodes, share. Monitoring gains a
*Connection strength* tab: the case's override (its Author) and the installation set's maker–checker
(`manage_strength_influencers`). **ADR-139 Amendment 2:** the legend names the composition in force
(standard or client parity), where it came from and the rarity measure; under client parity the
Inspector shows the link's rarity term, each add and the **raw sum on the client's scale** beside the
drawn strength, and *What these two share* the pair's parity sum; the tab offers the case's
composition (*How strength is worked out in this case*), an installation version's composition and
rarity measure, a dataset trigger and the shared-value link choice; the rule builder's strength figure
names its scale (drawn, or the client's). Each has a keyboard step (`strength.spec.ts`,
`inspector.spec.ts`, `metrics-panel.spec.ts`) and axe states.

Community detection produces a **hull overlay**, not a recolour: a translucent boundary drawn
around each community at 8% channel opacity, labelled with size and dominant entity type.
Recolouring nodes by community would collide with the entity-type channel and break the one rule
the design system will not bend.

### 3.3 Pattern analysis

Three mechanisms, in increasing order of power:

**Visual query builder.** A node-and-edge pattern the analyst composes — an entity-type palette
places a node, search pins one to an already-known entity, a connect control joins two with an
edge — with per-element constraints, compiled to Gremlin in the Conduit. **Not a second drawing
canvas** (`06_DECISIONS.md` ADR-032, correcting this bullet's own earlier
"draws"): a list/palette editor built from the same native controls as every other panel, chosen
because the pattern shapes ADR-030's own compiler can express are small enough to read as a list,
and because a canvas inherits every accessibility problem `GlassCanvas` has already needed fixing
once (that ADR's own reasoning). Never expose the Gremlin; do show the estimated result count
before running, principal-filtered exactly like the result itself will be, never a raw or
unfiltered figure — access control is enforced before a count reaches the Conduit's response, not
filtered afterward, and the Glass is never shown an unfiltered count. **Patterns are saved and
versioned:** the Query builder's *Save this pattern* saves it (each save of the same pattern a new
version) and *Load a saved pattern* lists the analyst's own. A pattern is private to its owner and
belongs to the dataset of the case it was saved in, so it is listed and loaded only in cases reading
that dataset (ADR-099 Amendment 3). Sharing a pattern is not built.

**Hotlists and watchlists.** A list of values with an owner and a review date, each matched exactly, by its start, by
containing it or by a pattern, in any identifier or in one kind of item (ADR-038 Amendment 1); before a value is kept, the
page shows how many values in the case it would match today. Any ingest that touches a listed value raises an alert. The CoLP journey turns on exactly this — a SIM
seized in a warrant matches a number already logged, and an officer is notified. Alerts carry
the matched identifier, the triggering document, and a one-click jump into a pre-populated
investigation.

**Saved-pattern monitors.** A saved visual query run on a schedule against new data. Matches
raise alerts with the same shape as hotlist alerts. This is the CoLP deck's "automatic daily
searches" requirement.

**A watch belongs to a dataset (ADR-099 Amendments 3 and 4).** A hotlist belongs to the dataset of
the case it was made in, a monitor to its saved pattern's; each raises alerts only on that dataset's
data, and the *Watches* panel lists only those of the open case's datasets. A match in another
dataset raises nothing at all. Opening an alert makes a case that reads the alert's dataset.

Every alert names the rule that fired and shows the evidence. Borrowing from the way fraud
decisioning products present their scores: an alert that cannot explain itself is an alert the
analyst will learn to dismiss.

**Typology rules and the *Alerts* place (ADR-109).** A case's typology rules (structuring, rapid
movement, circular flow — each a closed set of parameters, never an expression) judge its loads,
before commit or after as each rule declares, and raise alerts to **the case team's queue**: the
*Alerts* place on the left rail (*Monitoring* since ADR-133; since ADR-146 decision 2 *Rules and
Monitoring*, a place of the switcher, §2.0a, its tabs *Alerts*, *What raises alerts*, *Held rows* and
*Changes*). It opens on the queue (open and claimed by
default; closed and all by choice), each alert named by its typology and its finding in words, the
entities named as the reader sees them — an alert any part of which the reader cannot see is not
shown or counted. Opening one shows **what fired it**: the finding, when the rule ran (as the data
loaded, before commit, or after), the span when it has one, and a table of the transactions it cites
(when, from, to, amount) — or, for an alert that cites no transactions (a KYC alert), a list of the
parties it concerns, each named with its type (an empty transactions table once stood there; found
live, 11 October 2026). An alert with no node on the graph says so: what it concerns is held under
markings no single marking covers. Where the alert stands is one sentence — "Open", "Claimed by you",
"Closed as True match: <reason>" (ADR-133 Amendment 5: the closing reason by its label). An Editor claims it, releases it,
puts it **on the canvas** (its node, its entities and the links it cites, all or none; the view
switches to the graph with those nodes selected; the alert's node is labelled by what its rule
found, "KYC screening alert", never by its id — rule 7) and closes it with one of the closed list of
closing reasons — True match, False positive, Duplicate, No further action, Referred (ADR-133
Amendment 5), a radio group reached by keyboard — and required words; a true match confirms the alert's node (rule 5) and, for a screening alert,
the match it found, so due diligence then says "confirmed" rather than "possibly" (ADR-109
Amendment 7). A Viewer reads only. Its
other tabs: **Rules** (every rule, what it looks for in words, where it runs; an Author deploys —
typology, parameters, before or after commit, a time budget for before — and retires), **Held
rows** (Editor and above: rows a failing pre-commit rule held, grouped by load, with the rule and
why; an Author who also holds the studio role Loader releases a load's rows, which load and are
judged again but never held again, or an Author rejects them with a reason — `09_INGEST_STUDIO.md`
§6) and **Audit** (an Author, or the
unit's administrator: the rule audit, fifty entries at a time, the total said). Every action has
its case in `keyboard/alerts.spec.ts`, under its own registry `ALERTS_ACTIONS` (rule 13).

**One queue, its filters, teams and what the Glass makes (ADR-146 Amendment 4, L2.10).** The Watches
inbox is gone: every alert is in the one queue, and a watch alert's detail says *what fired it* (the
hotlist's entry, to its owner, and each matched item's files and rows). The queue's filters are *Whose
alerts* (*All, suppressed included*, the default; *Mine*; *My teams'*; *Unassigned*) and *Older than, in
days*, each the server's. A rule's *Alert goes to* names a team ("Prison intel only"), whose alerts its
members and the home case's Authors alone read, and each row says so; a suppressed alert reads
"Suppressed until ‹day›: ‹reason›" and one taken back by a revert "Taken back: the load that raised it
was reverted". To a team's lead (or cover) an alert of the team offers *As the team's lead*: *Give to the
member* and *Suppress until…* (a day at most 90 days ahead and a reason). *What raises alerts* opens on
*Every rule and watch* (name, maker, source, dataset, owner, draft or live, expiry, last fired, alerts in
30 days, the share not of interest; a filter on each column; what is suppressed beside its rule), then
the rules, the hotlists and the watched patterns, each pattern with its own schedule (daily at 06:00
and as data loads, weekly, or only as data loads). In the Glass, *Watch for this* (the Inspector, on an
entity carrying an identifier), *Save as a watch* (the query builder, on a saved pattern) and *Raise an
alert…* (the query builder, on the selected items: title, severity, why, and *This case* or *The
dataset*, refused in the Conduit's words for a drawn item). Each has its case in
`keyboard/alerts.spec.ts` or `keyboard/watch-panels.spec.ts` (rule 13).

**Ultimate beneficial ownership: the *Ownership* place (ADR-109 phase C).** Under the view switch's
*More* (ADR-145 Amendment 15). An organisation or account is found by name (the case's own suggest), and traced: a line
naming the beneficial owners at the threshold (25% unless changed; a person holding control is one
whatever the share; a person whose share is partly unknown is "possibly more"), a warning for each
circle of cross-holdings ("traced once, not round and round"), and a table of every party with a
chain to the entity — its type, its cumulative share ("at least" when part of it is unknown), its
notes, and its chains, each in words, owner first, with every link's percentage ("share not
stated", "controls") and the chain's product. *Show the structure on the canvas* puts the parties and
links there (Editor), and the graph opens with them selected. Nothing it shows is written to the
graph. Every action has its case in `keyboard/ownership.spec.ts`, registry `OWNERSHIP_ACTIONS`.

**Due diligence (ADR-109 phase F).** The same place finds a person too, and for a person or an
organisation shows its KYC status and baseline risk above the ownership trace: verified or
unverified, the risk band and score, each factor in words with its weight, and each verifying
document with its state — all computed by the Conduit as the reader sees the graph, at that moment.
The *Alerts* place's Rules tab deploys the KYC rules (screening — with *Screen beneficial owners
too* —, shared contact details, verifying documents) as it deploys the typologies.

**The no-code typology builder (ADR-109 phase D).** A typology is drawn where patterns are already
drawn — the Query builder (§3.3) — and saved there; in the *Alerts* place's Rules tab an Author picks
*Drawn pattern*, chooses one of their saved patterns and the largest match to alert on, and deploys
it. It always runs after each load commits (said in the form, with no choice offered). Deploying has
its own keyboard case (`deploy-a-drawn-pattern-rule-by-keyboard`).

**Rules written as sentences (ADR-133 stage (b)).** Rules and Monitoring's *What raises alerts* tab (the Monitoring place's Rules tab before it) holds *Write a
rule as a sentence* (`src/alerts/SentenceBuilder.tsx`): subject (grouped by POLE class), up to five
conditions on its declared properties, an optional relationship and frequency, then severity, team,
when it runs, what a hit does before commit, and scope — every blank a list read from `/v1/ontology`,
none free text (rule 8); a `sensitivity: high` property, a system link and a link with no dated events
are not offered where they cannot be used, and *the whole deployment* is offered to an administrator
only. *Show the drawn pattern* is the sentence's advanced view; *Read a saved pattern as a sentence*
goes the other way. *Preview on the last 90 days* says the count and up to five examples, or why it
was refused (`limit_exceeded` in words). Keyboard cases `build-a-rule-as-a-sentence-by-keyboard` and
`preview-a-rule-by-keyboard`; the monitoring harness's `tab=rules&sentence=preview` state is axe-scanned.

**Screening lists and the AML templates (ADR-133 stage (c)).** Rules and Monitoring's *What raises alerts* tab (the Monitoring place's **Lists** tab before it)
(`src/alerts/ListsPanel.tsx`) shows each subscribed screening list — connector, version, entries, last
update, licence, and its state, a failed refresh in words. Whoever holds `load_screening_lists` reads it
from `GET /v1/admin/screening-lists`, with **Refresh now** per list, the latest refreshes and *Subscribe
to a list*; anyone else reads `GET /v1/screening-lists`, which carries no refreshes, since their counts
are taken across every case (rule 7). The Rules tab offers the four AML templates (a high-risk
jurisdiction, as two-letter codes typed into the form; large cash, with cash types; a dormant account
reactivated; a sudden rise in velocity, counted or by amount); the last two are sent to run after commit
whatever the form says. Keyboard cases `deploy-an-aml-template-by-keyboard`,
`read-the-screening-lists-by-keyboard`, `refresh-a-screening-list-by-keyboard` and
`subscribe-to-a-screening-list-by-keyboard`; the monitoring harness's `tab=lists`,
`tab=lists&lists=manage&refreshed=1` and `tab=rules&template=high_risk_jurisdiction` states are
axe-scanned.

**Neighbourhood risk (ADR-109 phase E).** The Inspector's *Neighbourhood risk* part, for the
selected entity, asks on request (*Score this neighbourhood*) and shows the score in words — alerts
within two hops, halved per hop, from the last ninety days, in what the analyst can see — and each
contributing entity with its distance, its alerts' count and what it adds, its alerts' summaries
listed one to a line beneath it (three alerts' words joined into one sentence could not be read). Nothing is
stored or drawn on the node: the score is a read, and another analyst may read another. Its keyboard
case is in `keyboard/inspector.spec.ts` (`score-a-neighbourhoods-risk-by-keyboard`).

**The case's *Figures* (ADR-145 Amendment 4 decision 8; ADR-111's Reports view until L2.12).** The view
switch names it *Figures*; the code keeps the view id `reports`. An entry of the top bar's view switch — under *More* since
ADR-145 Amendment 2, or in the switch itself for someone offered neither Graph nor Map — for people who read rather than investigate (a case Viewer and above). It draws the case's
figures as the Conduit counts them for this reader (`GET …/reports`): the alerts of the period
("3 alerts in the last 12 weeks"), alerts raised each week by typology (stacked bars in the channel
tokens, with a key), open alerts by age (under a day, 1 to 7 days, 7 to 30, over 30), outcomes by
typology (open, claimed, true, false), and — only when the server sends them, to Editors and above
— held rows. What follows depends on the case's domain packs (ADR-126):
- **A case with the AML and fraud pack alone** shows the customers holding a verifying document by
  KYC status and risk band, and no POLE summary.
- **Any other case** shows a *POLE summary*: one line per class (Person, Object, Location, Event,
  Organisation) with its types beneath, an "Other (not in this ontology)" line when the case holds a
  type the ontology no longer knows, and its links. Its footnote reads "Records before resolution,
  counted at {time}; not for the period."
- **A mixed case** (for example AML and fraud with Crime) shows both.

A line says the figures are counted for the reader. *Period* chooses the last 4, 12, 26 or 52 weeks and is asked of
the server; *Download the figures (CSV)* fetches the dashboards' feed, each read of which is in the
export ledger. A report past its bound says so in words with its option ("Choose a shorter period"),
never a partial chart. First among its panels is the ***Alerts* panel** (ADR-146 decision 9,
`reports/AlertsPanel.tsx`): open alerts by source (each typology, hotlists, monitors) and age, from the
report's `monitoring.open_by_source`, the panel adding up only what the Conduit counted for the reader
(rule 7); and the newest five still in the queue, from the queue's own rows, only for a reader the Conduit
gives the rows to (ADR-146 Amendment 2 point 3; anyone else sees the counts alone). A row opens the alert at
its address only for someone Rules and Monitoring is offered to; for anyone else it is words. The same
panel is on every drawing board (`boards/BoardAlerts.tsx`, L3.4): the case's figures read for that reader,
its rows words there and never a way to open an alert, and no panel at all for a reader the case's figures
are not for (`boards/BoardAlerts.test.tsx`; `keyboard/boards.spec.ts`). A *Drawing*
panel (drawn, promoted, awaiting review, withdrawn) is drawn only when the report carries `drawing`, which
it does not until promotions are built (L3.4). Opened from an alert (the Reports Viewer's journey, below),
the tab says "From alert: ‹the alert's title on Home› · ← Back to your alerts" (decision 10's "From alert
A14": the workspace has no short alert number), the way back focused, and outlines the Alerts panel; leaving
the tab ends the journey. The Alerts panel's row and the way back have their cases in
`keyboard/alert-figures.spec.ts` (`ALERT_FIGURES_ACTIONS`); every other action has its case in
`keyboard/reports.spec.ts` (`REPORTS_ACTIONS`);
the view switch itself, never proved by keyboard before, in `keyboard/shell.spec.ts`
(`views-chosen-by-keyboard`).

**The Glass follows the person's rights (ADR-112).** It reads `GET /v1/me/rights` at sign-in and
leaves out what it would only be refused — never in place of the Conduit's check
(`rights/visibility.ts`): the rail shows no alerts (Rules and Monitoring is a place, §2.0a; ADR-146
decision 2), *History* and *Explore* for investigate, *Ask & Chat* for ask_model (the Ingest Studio,
Admin and Proposed types are no longer on the rail: the place switcher offers the places,
`packages/glass-shared/src/shell/places.ts`, §2.0a); the view switch offers Graph, Map and Drawing board for investigate and
*Reports* for read_reports, and its *More* Matrix for investigate, Figures for read_reports,
*Ownership* for trace_ownership and *Connection strength* for investigate or
manage_strength_influencers (ADR-145 Amendment 15); a person who may not investigate (a Reports Viewer)
has Reports in the switch with Figures under *More*, and lands on Figures; the Figures' download is offered only to holders of read_report_feed.

**Superset dashboards inside the Glass (ADR-111 Amendment 3; ADR-145 Amendment 4 decision 8).** The
view switch's *Reports* (the rail's *Dashboards* until ADR-145 Amendment 15) is the one door: the case's Figures have no *Dashboards* tab since L2.12. It lists
only the boards the Conduit says this person may open
(`GET /v1/reports/dashboards`) — those whose every figure they could count themselves — and draw the
chosen one through Superset's embedded SDK (`@superset-ui/embedded-sdk` 0.4.0) in a frame, with a
five-minute guest token the Conduit issues and the SDK asks for again before it lapses. Superset's
menus never appear, nor its own title or each chart's menu, and the board is drawn in
Superset's theme generated from `tokens.css`, in the Glass's current mode and following a switch
(ADR-111 Amendment 4); a refusal is said in words; with none to open, the panel says why one would
appear (`reports/EmbeddedDashboards.tsx`; `keyboard/alert-figures.spec.ts`).

**The *Alert monitoring* board (ADR-145 Amendment 4 decision 9, D2).** First among the boards under the view
switch's *Reports*, drawn by the Glass itself from the open case's report (no Superset token is asked for it):
alerts raised each week and by rule, closed by outcome, time to close, hotlist matches, and the team view
(unassigned, mine, older than seven days, and the share closed as not of interest, False positive or No
further action), with the Alerts panel. *Rule* (every rule, or one rule group) and *Period* filter it;
figures the report does not count per rule (outcomes, time to close) say "(every rule)" when a rule is
chosen. *See the trend* in Rules and Monitoring and the Reports Viewer's *Open the dashboard* open it
filtered to the alert's rule group and the shortest period that holds it (`reports/AlertMonitoringBoard.tsx`;
*See the trend* is held as a patch for the rules lane until it takes it).

**The Reports Viewer's journey (ADR-145 Amendment 4 decision 10).** On Home, a reader the place is not
offered to sees each alert on the cases they can read with exactly two ways on: *Open in its case*, which
opens the case (a reload, as every case switch is) on its Figures from the alert, and *Open the dashboard*,
which opens the Alert monitoring board filtered to it. Neither opens the alert's address, which the Conduit
refuses them anyway (`test_reports_viewer_journey.py`). The journey is noted in the tab's session storage
beside the case and taken once that case is open (`reports/journey.ts`); *← Back to your alerts* returns
Home. Keyboard: `keyboard/alert-figures.spec.ts` (`ALERT_FIGURES_ACTIONS`); axe: `alert-figures-harness.html`
in dark, light and GOV.UK.

**Roles, teams and Authors (ADR-145 Amendment 4 decision 12).** One page of words (`help/RolesHelpPage.tsx`),
every word from `packages/glass-shared/src/help/roles.ts`, which says every right `rights.py` declares (`help/roles.test.ts`, red with
one missing). Admin's tips and its door to the page are held as a patch for the admin lane until the
admin lane takes them; the Studio's door waits for its review, accept-type and merge screens.

**Trends, and what is published (ADR-113, Amendments 1 to 6).** The Reports view's tabs are *Figures*, then — each only with
its right — *Trends* (run_analysis), *Published* (read_reports), then *Data feeds* (read_data_feeds) and *Dashboards*. Report packs
and their *Packs* tab are gone (the owner's ruling R124, ADR-113 Amendment 6): what is published is a closed dossier's version (FS4).
*Trends* builds a trend from `GET …/trends/options` only, which offers the core types and those of the case's own domain packs
(ADR-126):
- **Outside types.** A saved trend that uses a type outside them is marked "Uses link types outside this case's domain models", and
  still runs.
- **The domain sentence.** Unless the case holds all three packs, the form says which domain models the case has and that an Author
  can change them.

The form has event types as checkboxes, *Count* or *Sum* of a number property every chosen type declares, week or month, weeks back,
a series by event type or a category, up to five filters from the declared values — with nothing typed as a formula; *Preview* draws
a bar per period with the table of the same figures, the sentence in words and the server's marking; past a bound it says the choices
in words. A saved trend is chosen from the list, deleted ("Dossiers that cite it keep their copy."), or cited in a working dossier of
the case, for or against (FC7, R98). *Published* (`/reports/published`, FC12; Scenario PU of `08_ACCEPTANCE_SCENARIOS.md`) lists the
case's live publications of dossiers this reader may read, newest first — each read by its published version and the versions before
it, never a later one (R131) — with its version, marking, conclusion, who published it and when; one is read frozen and read-only;
*Withdraw*, offered at an Editor's level with record_assessment, asks for a reason and keeps it in the record. Both reads and the
withdrawal are audited by id. Keyboard cases: `keyboard/trends.spec.ts` and `keyboard/published.spec.ts`.

**A Reports viewer is shown no write** (FE12; R100; the conductor's plan of 09:39 and addition of 09:40, 7 December 2026). A Reports
viewer (`read_cases`, `read_reports`, `read_data_feeds`, `read_alert_queue`, `read_report_feed`; a Viewer's level on the case) is
shown no write action on any page they can open: no form that posts, no button that posts from within a form, a drawer or a menu,
and no link to a page whose purpose is a write (an address asking `new`, `start`, `edit`, `add`, `withdraw`, `change`, `delete`,
`remove`, `publish`, `reopen`, `restore`, `step`, `hand`, `verify`, `reject`, `revert`, `undo`, `discard` or `confirm`: the
page tree's write addresses), with scripts off or on. *Sign out* is the session's, not a page's; a dashboard's own guest pass, which its page asks for
on load to draw its frame, is a read's. A refusal is still the route's, said in words. Held by
`apps/pages/test/govuk/viewer-sweep.test.ts` (FV1: every page reached from Home, the case and each Reports place, with no script,
against a Conduit fake that refuses each route `services/api/app.py` gates on a right the viewer lacks; FV2: that gate reader,
planted) and `viewer-controls.spec.ts` (FV3: each of those pages in a browser, its every button, menu item and summary pressed, no
request but a read sent).

**The welcome page (ADR-115, E2).** Signed out, the Glass shows the welcome page of the design
handoff: the deployment's marking, a 48px header (the mesh mark, *OspreyFlow*, About, the theme), the
hero (what the product is, its four capabilities, a picture of a synthetic case drawn as the canvas
draws), the sign-in card, About (switchable off in `welcome.about`) and a footer naming the build
and only the documents the deployment links (`welcome.*`). The card never takes a password: its
button starts the code flow; with `governance.organisation_sign_in` set, *Continue with organisation
sign-in* goes straight to that brokered provider (`kc_idp_hint`) and *Sign in with an OspreyFlow
account* to Keycloak's form, which the OspreyFlow login theme draws. A hand-off from the Studio or
Admin titles the card for it; a refused sign-in says why in the card.

**Home (ADR-114 Amendment 5 point 9; ADR-115 decision 7, E3).** With no case open, every signed-in
person lands on Home (`design/handoff/OspreyFlow Home.dc.html`): a greeting naming the account, its
clearance and roles; a card for each place the person's rights open — *The Glass*, *Ingest Studio*,
*Admin* (ADR-145 decision 1 and N6, the switcher's list, §2.0a) — each with a picture, its figures and
an *Open* button with its key (G, I, A, page-wide, never while typing). A place the rights do not open
has no card (this replaces ADR-115 decision 7's dimmed panel naming the role it needs); a person whose
rights open none is told "Your account opens no place yet. Ask an administrator to give you a role."
Under the Glass's, the Ingest Studio's and Admin's cards' words sits that place's guide (ADR-145
Amendment 10): *Read the user guide (PDF)*, *Read the developer guide (PDF)*, *Read the administration
guide (PDF)*, a link to the route whose activation is handled: the deployment's own PDF, read through
`GET /v1/guides/{guide}` with the person's token in a header, is shown in a new tab from a blob URL,
or saved as `ospreyflow-<guide>-guide.pdf` where the browser shows no PDFs (never a token in a URL);
any failure is said under it in words. No card, no guide; Rules and Monitoring has none.
Only the first card's button is brass. *Needs your attention* lists
open and own-claimed alerts, rows still held and failing dashboard pulls, newest first, only for
usable places; *Recent cases* the person's cases with their level and what each holds as they see
it; *Ways of working* four habits. Every figure comes from the route its place already has, case by
case, counted as the reader — Home adds no read path; a case that refuses (403) is left out, one that
fails is said. *The Glass* goes to *Choose a case*, *Ingest Studio* to *Choose the case to load into*,
*Admin* to the Admin place with no case; the mark returns to Home from anywhere.

**Your access and tasks** (ADR-145 Amendment 4 decision 12, Amendment 11; L2.7;
`home/answersFor.ts`, `home/AnswersForSection.tsx`) spans the full width of Home below the two columns, its
sub-headings set beneath its own title in every look. It is worked out from the person's own reads alone:
their rights, their roles, their case list and `GET /v1/me/needs-you`. It holds four things:
- *Places you can open*: the places their rights open;
- what they can do, by place, in `packages/glass-shared/src/help/roles.ts`'s words, each with *Why can I do this?* naming their own
  role that gives it (or "a right given to you alone", or "a role your administrator made");
- *Your access to each case*: one line a case, "<Level>: <case name>" ("Editor: Operation Ledger (synthetic
  demo)");
- *Waiting for you* ("Nothing is waiting for you." when nothing is). That is: *Author of* each case they
  author; each promotion overdue to them (opening Admin › Operations for a holder of `operate_schedules`);
  and each dataset's proposed link types to decide (opening that dataset's Model tab). A dataset whose
  proposals they may not read is not mentioned.

**Not drawn yet, for want of a source Home may read** (said nowhere rather than invented):
- a level given "through" a team, which the case list does not carry;
- the *Lead of*, *Covering as lead until* and *Owner of watches* lines;
- a waiting count on an *Author of* line;
- for an Author who does not hold `operate_schedules`, a place to act on an overdue promotion. Its review
  is L3.4's promotion screen.

Each is to be added when its read exists: a team-level case listing, a reader's team and lead read, a
reader's watches read, and L3.4's review route.

**The Admin area (ADR-110 Amendment 1, ADR-112).** The deployment's administration inside the
running system, behind the same sign-in — *Admin* in the place switcher or Home's *Admin* card, a place
of its own with no case (ADR-145 decision 1, ADR-110 Amendment 14). **Its sections (ADR-145 decision
5, Amendment 3)** are a side list in groups, read from `admin/sections.json`, each shown only to a holder of its
right; the first built section the person holds, in this order, opens first:

| Group | Section | Right |
| --- | --- | --- |
| People | People; Roles | `manage_people` |
| People | Dashboard identities | `manage_dashboards` |
| Data | Datasets; Connections | `administer_system` |
| Data | Proposed types | `manage_ontology` (and the administrator role, at its routes) |
| Running | Operations | `operate_schedules` |
| Running | System | `administer_system` |
| Policies | Grading scheme, Approval rights, Uploads *(each coming)* | `administer_system` |
| Audit | Audit *(coming)* | `read_audit` |
| Demo packs | Demo packs | `administer_system` |

The rights of the sections not yet built, and Proposed types under *Data*, are ADR-145
Amendment 3's. A **coming** section is no link: it carries a *Coming* tag, says what it will hold in the side
list and calls nothing (ADR-145 Amendment 16); a
holder of `read_audit` alone is offered no Admin place until Audit is built (§2.0a: a place is offered
for its entry screen's first read). Hiding is never the control (rule 3): each built section's screen
is its own file under `admin/sections/` (Operations' stays `admin/Schedules.tsx`), and
`test_admin_sections.py` derives the routes it calls from the code and holds each to the section's
right, over HTTP too, passing over only the reads it names per section. Choosing a section moves focus to
its heading and marks it `aria-current="page"` in the list. The open section's name is the screen's one `h1`, under
an *Admin* caption, with `h2`s beneath it; a person's name is in the body face; and a person's actions sit on a line
beneath them, *Save* the one button and the rest links (ADR-145 Amendment 16). Under the GOV.UK brand the list is a
GOV.UK side navigation (decision 13): group headings, underlined link-styled buttons (a section has
no address of its own), the open one bold with a 4px rule; Admin there takes the Design System's 16px "s" size and
a 36px heading. The sections' contents are as follows. *People and
roles* (each person's built-in roles — ADR-112's four and *Rule author* — and each custom role as
checkboxes, saved whole, other grants kept and shown, and *Super user*, which chooses the preset's three
roles together; L2.5, ADR-145 Amendment 5: the row also says the places those roles open and the
person's case levels in the administrator's own unit, "Author of Kestrel; Editor of Heron through
Intel" (R3); above the table, the unit's cases no enabled person is Author of, each with *Name an
Author*, Admin's own route, refused once the case has one (R1); since ADR-114 Amendment 5, each
person's state — disabled, or invited and yet to set a password — with *Access* (clearance, unit and
handling codes, edited in place), *Disable…* or *Enable*, and *Reset sign-in*; *Disable…* (A4) lists
everything the person answers for today that the administrator may see, each with *Transfer to…*,
their views, boards, proposed types and drawn watches among them (L2.5b, L3.8's ownership read), says
which kinds are not listed yet (promotions and reviews waiting), says, naming nothing, when the person
also owns items the administrator may not see (or that it could not check), and *Transfer and
disable* is refused in the Conduit's words while any item has no recipient or one who cannot take it,
and, after the transfers it made stand, while anything is withheld (ADR-145 Amendment 8), when the
plan is read again;
a person who owns nothing is disabled with *Confirm disabling*; and *Invite a person*, whose answer is
either "an email went to …" or a one-time code shown once with what to do with it), *Roles* (L2.5,
ADR-145 decision 7 and Amendment 5: the built-in roles and the *Super user* preset with their rights,
each with *Copy*, none editable; custom roles at their version, who holds how many, *Edit* (the next
version), *Copy*, *Versions* and *Team*; a role's form is a name and its rights grouped by place, a
right no group names under *Other*, and every refusal — a name used, no rights, an unknown right, a
forbidden pair, an administration right the giver does not hold, the lock-out — is the Conduit's,
shown in an error summary; *Team* makes the role a team with a name and a mailbox, and names its
lead, hands it over, or names a cover until a last day, each from the team's members), *Dashboard identities*
(register a dashboard identity — its secret shown once — and remove one; its account id is what a
case's Author grants Viewer to), *System* (each component asked as the section opens, with *Ask again*;
each model engine with its privacy-contract mark, ADR-136; and, ADR-145 Amendment 4 decision 7,
*Dataset owners may be*: people and teams, the default, people only or teams only, saved on its own
and audited, governing *Make live*'s owner step and *Change owner…*; and, ADR-144 decision 6, how
many cases made from another became views, in how many cases of the administrator's unit, and that
the operator's dry-run report names any not placed), *Datasets* (ADR-136 decision 2:
every dataset, its unit and its egress — none, contracted or any — each changed and saved on its own
row, audited by the Conduit; and, L2.4 part 2, its kind — *Source*, *Composite* or *Drawn*, never a
layer — and highest marking, with *Details for …* opening three parts. **Promotion of drawn items**
(ADR-145 decision 8): *Author promotes*, the default, or *Second person reviews*, saved and audited,
with who can approve — the dataset's Authors holding `review_promotions`, people only until teams —
and a warning when fewer than two can. **Authors** (Amendment 4 decision 3): the home case's Authors,
each marked when they can approve, and *Change owner…*, which takes people's account ids (people only
until teams, and it says so) and is refused in the Conduit's words exactly as *Make live*'s owner
step is: the System setting, a team that does not exist (the Conduit takes a team by its role's id
or name since L2.5; the screen offers people), a service account or an account the directory does
not hold as a person; a dataset not yet live says its owners are asked at its first
*Make live*. **Linked cases** (ADR-143 Amendment 2 decision 2): every case reading the dataset,
member or not, open or removed, the home case and a case reading it through a composite marked, its
layer as items, links and size — its stored properties' length as the store renders them and its
pictures' file sizes (the owner's rulings of 8 November 2026), counted by the graph store under the
administrator's own handling, so what they may not read is in no count or size, and a picture
attached before its size was stored counts nothing; the screen says both — and never a layer's
item, label or property:
`test_admin_dataset_cases.py` holds every Datasets route to it, red with one label planted. A
removed case read directly (not through a composite) offers *Merge … into the dataset (dry run)* and
*Delete …'s layer (dry run)*: each says what it would touch and writes nothing but its audit entry;
after a delete's dry run (the layer's counts and that deleting withdraws those not promoted, never
"would delete N", ADR-143 Amendment 5 decision 11), *Delete …'s layer now*, said to be impossible to
undo, deletes it for an administrator of the dataset's own unit, in the Conduit's words, with focus
moved to them; a refusal drops the dry run; the cases are read again either way (L2.5c); the merge is refused to anyone not
one of the dataset's Authors, in words naming the roles that may act, never a person (ADR-145
Amendment 4 decision 12), and into a composite, which is offered no *Merge* and no promotion policy. **A composite case's layer is never
merged** (Q5 (a), the orchestrator's settlement of 8 November 2026, on the owner's review list): it
is deleted or left, from the composite's row, and a member's row says it is read through the
composite, deleted there and never merged; an open point for L3.4, "composite layers: delete only,
unless the owner chooses a member merge"; *Change owner…*'s grants and its
audit entry are one transaction; the merge is the promotion's, L3.4, done by the dataset's Authors in the Studio's *4 Runs*, and the delete is the same route there or Admin's own after its dry run, L2.5c), *Demo packs* (ADR-114 Amendment 5: each pack, its licence and credit, "Loaded, in …" only for a case
the administrator can open, and its `ospreyflow demo add` command with *Copy* — the page runs nothing).
Every action has its case in `keyboard/admin.spec.ts` (`ADMIN_ACTIONS`).

### 3.4 Temporal analysis

The timeline is the second most important control in the product after the canvas.

- **Density strip** — event counts per bucket, bucketed automatically to the window, drawn from
  the analytics store not the graph.
- **Brush** — drag to select a window; the graph dims everything outside it, nodes and links
  alike (a link with no event in the window dims, ADR-087), the map restricts
  to it, the histograms recompute. Brush endpoints are editable as text. The two boxes sit behind a `Set exact dates` button in the timeline's bar, and the cross-case overlay's investigation box behind an `Overlay another case` button (`06_DECISIONS.md` ADR-069).
- **Playback** — animate the brush forward at 0.5× to 8×. **The network emerges as it plays
  (ADR-087):** every node and link in the view starts dimmed and lights up as the playhead passes
  its first event in the window, then stays lit, so the analyst watches the network appear in the
  order it did; nothing moves and nothing vanishes. Nodes interpolate position and never
  cross-fade, so identity is continuous through a re-layout. The design system fixes the
  interpolation at 420ms with a dedicated easing curve. **A base duration for "1×" was left
  unstated here — a real spec gap, since closed: a full traverse of the brush window at 1× takes
  8 real seconds**
  (`playback/math.ts`'s own `PLAYBACK_DURATION_MS_AT_1X`), chosen as long enough to read a dense
  timeline's own movement and short enough not to feel stalled at 0.5× (4s) or rushed at 8× (1s).
- **No dated events** — a case whose data carries no dated events (Fixture Corp today) says so in
  the strip's place and offers neither a brush nor playback (ADR-087), so the graph is never dimmed
  for a reason the analyst cannot see. The strip returns the moment the case gains events. A case
  that only reads a dataset whose events another case holds says which, instead of that its data
  carries no dates: "The events of the datasets it reads are in …", naming only cases the reader can
  open (ADR-099 Amendment 9); the Trends tab carries the same note.
- **Cyclical view** — the HMP analysis is a day-of-week and hour-of-day analysis, and a linear
  timeline cannot show that. Provide a second mode that folds the window into a weekday × hour
  grid with counts, which is the same finding the source report reached with a polar plot.
- **Multi-track mode** — one row per selected entity, events as marks. This is how a
  relay-and-cut-out pattern becomes visible: two endpoints that never overlap in time.
- **Cross-case overlay** — events from a second investigation on a distinct track, for linking
  independent cases on shared timestamps or identifiers.

Under `prefers-reduced-motion`, playback becomes stepped and re-layout becomes an instant move
with a persistent control that shows previous positions. Removing the animation removes the only
cue for what moved, so something must replace it. Built (ADR-097 step 3): once an arrangement has
moved nodes, the canvas toolbar's Show group gains *Previous positions* (*Show previous positions*,
pressed while on), which marks each moved node's last place with a hollow ring and a dashed line to
where it is now; the camera's fit and zoom are instant too. Without reduced motion there is no such
control, as the move itself shows what moved (`keyboard/keyboard.spec.ts`).

**Selecting a window (corrected 6 October 2026).** A drag across the density strip's bars is the brush:
its range of bars is the window, which dims the graph, and it stays drawn as a shaded band that can be
moved or resized; a window set another way (*Set exact dates*) is drawn the same way. The slider under the
strip zooms the axis only and never filters: a stray early date can squeeze every other bar into a
corner, and zooming past it must not change what is dimmed. Until this correction a drag across the bars
went to the chart's own pan-and-zoom, which at full range has nothing to pan, so only the slider's end
handles set a window (`keyboard/timeline-brush.spec.ts`).

**The timeline's header and axis (ADR-097 step 3, design review item 13).** *Density* and *Cyclical*
are one segmented control, *Timeline view*, in the timeline's header. Setting exact dates and
overlaying another case are in its overflow menu, *More timeline options*; *Clear filter* and playback
stay in the header, since they appear only when there is something to act on. The count axis has whole
numbers only, and every tick is set in mono. A case whose dated events all fall on one day (UTC) is
drawn by the hour (`HH:00`), with a note saying so, since one bar says nothing; not while another case
is overlaid, whose daily buckets must line up (`keyboard/timeline-playback.spec.ts`,
`src/timeline/Timeline.test.tsx`).

### 3.5 Geospatial analysis

MapLibre GL JS with `@sigma/layer-maplibre`, so the graph draws over the map in the same
projection and a node with coordinates sits where it belongs.

| Capability | Implementation |
| --- | --- |
| Point and cluster plotting | Supercluster; clusters expand on zoom |
| Heat map | Density layer from `AnalyticsPort.geo_bins`, server-side binned — never ship a million points to the client |
| Snail trail | Ordered sighting track for one entity over the brush window, animated with playback |
| Convoy analysis | Two or more entities co-located within a distance and time tolerance; tolerances are user-set and shown |
| Incident comparison | Two or more geo-temporal windows side by side, sharing a colour ramp |
| Site geospatial | A georeferenced floor plan or aerial image as a raster layer with a drawn grid, for fixed-site analysis |
| Basemap switching | A switch over the map (a radio group, by keyboard) listing every provider the deployment holds that the map can draw (`GET /v1/map/providers`; ADR-147 Amendment 1); attribution and any licence note render with the map and on every export; a proxied provider's tiles come through the Conduit, so no key or key-bearing address reaches the Glass |
| Gazetteer search | Place lookup against the gazetteer datasets the case reads (`POST /v1/investigations/{id}/map/places`, ADR-147 Amendment 1), within the case's access; choosing a place moves the map there; no hosted geocoder is ever called |
| Boundary layers | Administrative, postcode and jurisdiction geometry as toggleable overlays; a drawn or selected boundary is a spatial filter like any other |
| Offline tiles | PMTiles from a local file or a local tile server; no network call in an air-gapped deployment |

Provider configuration is in `00_ARCHITECTURE.md` §1.2. The map component reads the registry and
renders whatever kinds are declared — `vector`, `raster`, `image`, `dem` — with no per-provider
code. Adding a force's corporate WMTS service is a `osprey.yaml` entry.

**Site geospatial is not an afterthought.** The HMP analysis is an aerial photograph of a single
site with a superimposed grid, and half the finding is "these four yards, adjacent to this
wing." A platform that only does street-map geocoding cannot do prison, campus, port, airport or
stadium analysis. Support an uploaded image with two or more control points and a drawn grid,
and let a `Location` entity be a grid cell.

**A site plan is marked at upload (ADR-010 Amendment 2).** The upload step has a *Marking* choice
of the deployment's classifications (`GET /v1/handling-scheme`), with none chosen beforehand; the
image is not sent until one is chosen. The Conduit decides what the uploader may give, and the
step shows its refusal in words. The choice is reachable and works by keyboard (a case in the
keyboard suite). Every front end that uploads a site plan does the same. A site the reader is not
cleared for is shown as a site that does not exist.

**Which tier serves a tier-1/2 local PMTiles source over HTTP — proposed, not settled spec.**
Neither this section's "Offline tiles"
row above nor `05_DEPLOYMENT.md` §2.2 names which component actually puts a tier-1/2 local
`source` on the wire to the browser (checked directly, not assumed silent) — `osprey.yaml`'s own
`source: file:///data/tiles/osm-local.pmtiles` is an on-disk path, and a browser cannot fetch a
`file://` URI at all, so the map view rendered blank the moment a real basemap build existed to
try. The fix implemented pending the owner's acceptance: the Conduit serves it, at `GET
/v1/map/local-source/{provider_id}` (`services/api/app.py`), the smallest correct option given
`05_DEPLOYMENT.md` §2.4's own guard table — the Conduit is already the one exposed service
serving `/v1/map/providers` and the tier-3/4 tile proxy, so this is a third sibling route, not a
new exposed surface. `mapconfig_loader.public_view()` rewrites a `file://` source to this route
rather than handing the Glass the raw path; the route answers a ranged `GET` (PMTiles' own access
pattern — the client reads its own directory and tile blocks via byte ranges against the single
file, never downloading it whole) and 404s with a named `detail` when the file has not been
built. The Glass runs a preflight check against this route before mounting the map
(`apps/workspace/src/map/basemapAvailability.ts`) and shows "Basemap not built" with the route's
own detail message in place of a blank canvas when it 404s. When nothing in the view has a map position
(a case whose locations are on a site plan, not the map), the map opens on the basemap's own
centre and zoom, read from its PMTiles header, and says "Nothing in this view has a map position";
the graph layer is not bound, since with no extent it fitted the camera to an undefined box and
the map drew black (8 October 2026; `map/mapStart.ts`). Place labels need glyph files, which
`scripts/build_local_basemap.py` does not build yet; MapLibre fails a whole vector tile whose label
layer cannot have its glyphs, so without them the map drew nothing at all. The Glass asks for the
labels' first glyph range before the map mounts (`glyphsServed`, an HTML answer counting as none,
since nginx answers an unknown path with the Glass's own page) and leaves the label layer out when
they are missing: the basemap then draws unlabelled. **The glyph files** are installed into the
tiles folder's `fonts/` by `python -m scripts.fetch_basemap_glyphs --tiles-root <tiles>` (the
OpenMapTiles fonts release, pinned by SHA-256; only the fonts the style names); the renderer mounts
that folder read-only into the workspace, whose nginx serves `/fonts/` from it with a real 404 for
a missing range (until 9 October 2026 none existed and every map drew unlabelled).

**The same two on the page service (slice GG5b1; ADR-152 decisions 5, 8 and 9, Amendment 2 item 6).** A map on a page-service
page reaches its basemap and its labels through the page service, under the page service's one policy (`apps/pages/server/
headers.ts`, unchanged: no `blob:`, no `unsafe-eval`), with nothing from another origin. **The basemap:** the page service's
forwarder (`apps/pages/server/forward.ts`) sends a `GET`'s `Range` header to the Conduit exactly as the browser sent it, a
malformed one included, and adds none; it copies back the ranged answer's own `Content-Range` (a `206` or a `416`) and, with a
`206`, its `Accept-Ranges` and `Content-Length`. The Conduit decides which answers are ranged (this route's `FileResponse`
answers a range itself) and the forwarder reads no body for it. **The glyphs:** the page service serves them itself, at
`/assets/pages/glyphs/{fontstack}/{range}.pbf` (`apps/pages/server/glyphs.ts`), from the same tiles folder's `fonts/`, which the
renderer mounts read-only into `pages` at `OSPREY_PAGES_GLYPHS_DIR` in every shape the service runs in, beside the workspace's
own mount: a GOV.UK deployment whose tree is complete runs no workspace, so nothing else would serve them. The fontstack, decoded
once, must be exactly a family `packages/design/fonts.json` lists for the role `map-glyphs`, and the range `\d+-\d+`, both
checked before any file is looked for; the file's path is made from the list's name, never the request's; every refusal is the
asset route's own 404, byte for byte; a glyph is the same for everyone and is served with no session, as the stylesheet is. The
built service reads that list from the copy its build writes beside it (`dist/fonts.json`; the image holds no `packages/`): given
a glyph folder and no list, or a list naming no `map-glyphs` font, it refuses to start in words. **With no glyph installed** (a
deployment before the fetch script has run) every glyph is a 404 and the map still draws: measured with MapLibre 6.19.0, a range
that cannot be fetched is no map error, MapLibre draws the letters itself in a font on the browser's own machine (never the
listed Noto Sans, and from no other origin), and the module reaches `ready` with the basemap and its labels drawn, a label layer
on the basemap's own source included (`test/csp/map-module-empty-glyphs.spec.ts`). **The drawing:** `apps/pages/modules/map/`
(`mountMap(container, style, { workerUrl })`, whose container says `data-map-state="ready"` at MapLibre's first `idle` after the
style loads), built alone by `buildDrawingModule("map")` with `maplibre-gl` its one drawing library (no page bundle and not
`glass-shared` may import it), and MapLibre's own worker file written beside it unchanged as a same-origin `.js`, named by
`setWorkerUrl`; a worker or style address on another origin is refused by the module, in words. Proved by
`apps/pages/test/server/forward-range.test.ts`, `glyphs.test.ts` and `test/csp/map-module.spec.ts` (Scenario MP in
`08_ACCEPTANCE_SCENARIOS.md`). A case's map page itself is slice GG5b2's.

**Rotation and pitch on a site plan's page (slice GG5e2; backlog row N22, D48; the owner's answer of 27 November 2026 to GG5e2's
Q1 (a)).** On a site plan's page, with scripts on, the map offers six buttons, each a `<button>` in the tab order, each a keyboard
action of the page's own (`SITE_PLAN_ACTIONS`): **Turn to the plan** (the map's bearing set to the plan's own, so the plan's top
points up the screen), **North up** (bearing 0), **Turn left 15°** and **Turn right 15°**, and **Tilt 30°**, **Tilt 60°** and
**Flat** (pitch 30, 60 and 0; 60 is MapLibre's own most). The plan's bearing is `planBearing` (`packages/glass-shared/src/site/`):
the direction from the top-left to the top-right control point, a quarter turn back, in whole degrees east of north, 0 to 359; a
plan whose four points run the other way round (placed in mirror order, which nothing refuses) is answered `mirrored`, and the page
says so and offers no Turn to the plan. The page writes a bearing from 0 to 359 into its address (`&bearing=`, `&pitch=`), so a
reload or a shared link keeps the view; MapLibre reads a bearing back from −180 to 180, and the page compares like with like. An
out-of-range `bearing` or `pitch` in the address is said in words and ignored. With scripts off nothing turns: the plan's picture is
shown as uploaded, with the sentence "The top of this plan points 135° east of north" (or west). MapLibre's own keys (Shift and the
arrows) turn and tilt the map when it has focus. The case's map turns and tilts as well since 0.7.5 batch 7 (below), which removed
GG5f's graph layer.

**The case map: the map library owns the camera (0.7.5 batch 7, piece 2; the owner's ruling R29 of 3 December 2026, which reverses
the ruling on slice GG5f that the graph layer replaces the map's own markers; R40).** On a case's map page (`/cases/map`), MapLibre
draws everything and its own handlers are on: drag to move, scroll to zoom, the right button or Ctrl to turn and tilt, and its own keys
(the arrows move, `+` and `-` zoom, Shift with left or right turns, Shift with up or down tilts). The view's located places, the links
between two of them and the places' own shapes are MapLibre's layers of three GeoJSON sources the module builds from the data block, by
place index, never an id (`apps/pages/modules/map/caseMapLayers.ts`): each place a symbol, its icon the type's own shape (the ontology's
`shape`) in the type's own colour, drawn by the module on a canvas from the tokens, so colour is never the only signal; each link a line;
a place whose geometry is a polygon drawn as its shape, flat, and raised in 3D by its own `height_m` where it has one (no type of the
core ontology declares a height; the demo lane's site plan uses `height_m`). The basemap is restyled (piece 1): names of places, roads
and water, roads by class with casings, parks, woods, water, and buildings, flat and raised by their own `render_height` in 3D, every
colour a `--map-*` token of `packages/design/tokens.css`, defined in each theme. Each camera action is a grey button too (dragging is
never the only way): zoom in and out, Turn left and Turn right (15°), North up, flat, 3D (the map tilted to 60° and the buildings and
shapes raised) and Fit to the places; on the focused map `]` and `[` step to the next and the previous place, centred and named in a
live line. The map is ready for its tests (`data-layers-state="ready"`) once it has gone idle after drawing the case's layers; it
reports what it rendered of each (`data-drawn-places`, `data-drawn-links`, `data-drawn-shapes`, `data-raised-shapes`) and the time from
a key on the map to its first move (`data-key-lag-ms`). A browser with no WebGL 2 is told so in the map's place, with the tables whole.
With scripts off, or beside the map, the page lists every place and every link of the view in tables (a link with an end that has no
map position is listed and says so, never dropped), with a link to the view's Matrix. Proved by `apps/pages/test/batch7/` (the basemap's
and the layers' cases), `apps/pages/test/govuk/case-map-graph.test.ts` and `keyboard/case-map-camera.spec.ts` (Scenario MP's rows
MP77 to MP91, rewritten by batch 7). The `map` folder's bundle allows `maplibre-gl` alone now, since the module imports nothing else
(MP83); `@sigma/layer-maplibre` stays pinned in `apps/pages`'s dependencies and held by I20's check (MP84), unused.

**The case map's layout (PV-MAP item 5; the owner's look at 17:08 on 6 December 2026, as the final prototype's `map` screen).** The
page has the case's heading and its tabs only: no second heading for the map, whose own name stays the page's title. Under them, on a
wide window, the map is large on the left, its zoom, turn, tilt, 3D and fit buttons over its top right corner, and a side panel on the
right holds, in order, Maps and sites, the view's lede, the key and the layer switches (shown only with a script, since they act on the
map alone), the trail, and drawing a boundary (the count inside a drawn boundary, the typed corners' form, then the pointer's buttons).
The panel takes R132's smaller side-column text by B1's `app-side-type`. With scripts off the map is not shown and the panel takes the
width. Every table is below the map, each in the pack's fold, drawn folded and saying what it holds (the hotspot cells, where events
are densest, the places, the graph's items, the links, Find a place, the gazetteers), and drawn open over what the reader has just
chosen in it (a place, a hotspot cell, a place searched, a gazetteer changed). A fold opens by Enter on its summary, and what it holds
is then reached by Tab (`open-a-fold-under-the-map-by-keyboard`, `CASE_MAP_LAYOUT_ACTIONS`). Proved by
`apps/pages/test/govuk/case-map-layout.test.ts` (PL1 to PL4), `keyboard/case-map-layout.spec.ts` (PB1 at 1280 and 1440 px, PB2, PB9)
and `scripts-off/case-map-layout.spec.ts` (PO1). The trail's player (Play, the previous and next sighting, the time slider, the speed
and how long the trail stays) is over the map, along its bottom, once a map is drawn (P8, the owner's ruling R231): on a window 40rem
or wider it lies inside the map, under the camera buttons and never over them or any other control of the map (R225), and narrower it
sits under the map. Where no map is drawn (no basemap, no WebGL 2) it stays in the side panel, in the trail, as before; with scripts
off there is no player, and the previous and next links and the sightings table do it all.

**The trail's subjects and its player (P8; the owner's ruling R231, option 1; the prototype's Trail tab).** Whom to play lists only the
vehicles and people on the case's graph that have sightings the reader may see, each followed by how many over all time ("ZZ26 VXA:
5 sightings in all"; "at least 5,000" where the read reached the adapters' cap, rule 2), and still at most two are played. Each is
counted by one read with no window (`POST /v1/analytics/sightings`, the trail's own read), at most six at once, each with its own
deadline of 5 s, a person's read's limit (R222); the first sighting's day, when no slice is typed, comes from the same reads, never
read twice. The counts are what the route answers this reader: a sighting they may not see is left out in the adapter's own `WHERE`,
so a subject whose every sighting is withheld answers as one with none, and is not listed, the page identical either way (rules 3 and
4). Past 50 vehicles and people nothing is read for the list: every one is listed, without counts, and the page says why (rule 2).
With none having a sighting, the page says so and offers no form. A read that fails or is not answered in time hides nobody: every
subject is listed, without counts, and the page says the sightings could not be read. "Play on the map" from the graph for a subject
with no sightings says so in words and chooses nobody. A subject is still sent by its index among all the case's vehicles and people,
never an item id. Above the player's slider, a track carries one tick a sighting, placed by its time across the slice, in its
subject's colour token and, for the second, a dash, as the map's lines (decorative: the slider's words and the table carry the same).
Proved by `apps/pages/test/batch7/trail-subjects.test.ts` (TL1 to TL9), `trail-module.test.ts` (TM5) and
`test/govuk/keyboard/case-map-trail.spec.ts` (MT9, and MT10 at 1440, 1280 by 600, 1024, 768 and 390 px).

The bundled basemap and its overlays (the heat layer, a trail, a boundary) take their colours from
the themed palette (ADR-070) and are drawn again when the theme changes: land the raised surface,
water the sequential ramp's second step, lines the strong border, labels the primary text. Until
9 October 2026 they used the dark theme's constants in either theme, with land and sea barely
apart, and the map read as a black rectangle in the light theme and in exported screenshots. **In
the dark theme** the water is the ramp's first step and the land the panel surface, since a marker on
the second step was 2.7:1, under WCAG 1.4.11's 3:1 (ADR-147 Amendment 1; `map/style.ts`'s
`landAndWater`). Every colour the map draws meets its floor in the dark, light and GOV.UK themes
(`map-verify/contrast.spec.ts`).

**What is not decided by this proposal:** whether a `local-lite`/`small`/`cluster` deployment
profile should instead serve the file from a dedicated static-file sidecar rather than the
Conduit itself (a real question once this is more than a single-file demo case), and whether the
same route should also serve a tier-2 OS OpenData PMTiles build once one exists (nothing about
this fix is tier-1-specific — a tier-2 provider's own `source` is rewritten by the same `file://`
check in `public_view()` — but no tier-2 provider ships today to exercise it against). Left for
the owner to accept, amend or reject as real spec.

## 4. Design system binding

`packages/design/tokens.css` is authoritative and is extracted verbatim from the brand foundations. Do not
introduce a colour that is not a token. Under ADR-152 it lives there, out of the workspace's design folder, read by the
React workspace and the `pages` default tree alike; the GOV.UK tree takes its colours from GOV.UK Frontend
and never from a `[data-brand]` block. Under either GOV.UK frame the crown, the GOV.UK logotype and GDS
Transport show only when `appearance.govuk_identity` is on (off by default; ADR-152 decision 14). A deployment brand (ADR-132, `appearance.brand`) is one more
block in the same file, `[data-brand="<name>"]`, declared in `DESIGN.md` §11: it re-themes the
chrome and never redefines a data token (`--ch-*`, `--chart-*`, `--seq-*`, `--div-*`), so everything
below holds under every brand. Three rules carry most of the weight:

**Colour is data.** The chrome is a twelve-step neutral ramp at chroma 0.005. One accent, brass,
carries primary actions, focus and selection, and its hue band is struck out of the data palette.
Everything else you see in colour is information.

**Hue is entity type; shape is entity type too.** Nine channels, each paired with a shape, so hue
never carries a distinction on its own. Protanopia and deuteranopia separation holds above ΔE 20;
tritanopia does not and cannot at nine hues, which is why shape and label pairing is the
mitigation and is not optional.

**Provenance is stroke; state is mix.** Asserted is solid, inferred is dashed, unresolved is
dotted. Dimming mixes the channel toward the panel surface in oklab at 32%, filtered-out at 12%,
so a de-emphasised node still declares what it is.

Node state vocabulary, implemented once in the Sigma node program:

| State | Treatment |
| --- | --- |
| Default | channel fill, 1px subtle stroke |
| Hovered | 1.5px primary stroke |
| Selected | Drawn 1.6 times its size, with a brass ring (24% of its radius) and a surface gap (8%) inside it, and always named (ADR-093) |
| On path | 2px primary stroke, incident edges thickened |
| Dimmed | 32% channel toward panel |
| Filtered out | 12% channel, label dropped |
| Asserted | 1px border-strong |
| Inferred | 1.5px dashed 4-2, channel colour |
| Unresolved | 1.5px dotted, channel colour |

**Selected and on-path, combined — resolved here rather than left as a disclosed gap.** The code
that first implemented the two states differentiated a select-and-on-path node from a selected-only
one by stroke hue alone — a colour-only distinction, WCAG 1.4.1, for that one combination. Since
ADR-093 a selected node is drawn 1.6 times its size with its own brass ring and a surface-coloured
gap inside it (the table above), and on-path keeps the interaction ring and thickened incident
edges, so each state carries its own non-colour cue and the fix asks nothing new of the palette: **the two cues are independent and both apply when both
states hold.** A selected node on the active path shows its larger size, ring and gap *and* thickened incident
edges together; stroke hue is decorative reinforcement in that combined case, never the only
signal distinguishing it from a selected-but-off-path node. Binding on both states, not a choice
between them — the "which state owns the non-colour channel" question the disclosed gap left open
is answered: both, via the channel each already had.

**Links are drawn by basis (ADR-081).** The line style follows the link's basis and is never
authored: the link's own `basis` where an analyst has marked a Direct type's link probabilistic (step
B, Amendment 2), and otherwise its type's. A Direct link is solid, a Probabilistic link is dotted (a dot three pixels long and
a gap four, in screen pixels, so the pattern does not change with zoom). A dotted link keeps an
arrowhead where its type is directed; `SAME_AS` is probabilistic and undirected, so it is a plain
dotted line. A type with no basis (`NOT_SAME_AS`, or a type the ontology does not know) is drawn as
it always was. A type may declare a `colour` (one of the nine data channels, so no colour outside
the tokens) and a `thickness` from 1 to 5: the thickness is the width at the default weight and the
link's weight scales it between half and one and a half times, so a heavy link reads thicker than a
light one of the same type. A type that declares nothing keeps the ordinary colour and the
weight-only width. A found path and the selected link keep their own treatment over any declaration.
Sigma's stock plain line is one pixel wide whatever its size, so a solid undirected type that declares
a thickness, and both dotted lines, are drawn by programs of the Glass's own
(`canvas/dottedEdgePrograms.ts`); picking still treats a dotted link as one continuous line, so a
gap can be pointed at. Tests: `src/canvas/nodeAttributes.test.ts` (which program, what colour and
width) and `keyboard/link-style.spec.ts`, which reads the painted pixels along a link and fails if a
probabilistic link is not dotted or a direct one is.

**Provenance first, then basis; widths and arrowheads (ADR-097 step 2, Amendment 2).** Before the basis,
a link's stroke says where it came from (DESIGN.md §3.8): an **inferred** link — model-derived and not
yet confirmed by a person (rule 5) — is dashed (eight pixels on, four off: §3.8's `4 2` doubled so the
gap survives rasterising), and an **unresolved** one is dotted; an asserted link is drawn by its basis as
above. A link that declares no thickness is as wide as its weight on the six steps of the sequential
scale: 1, 1.25, 1.5, 2, 2.5 and 3 pixels across the normalised weight (`01_DOMAIN_MODEL.md` §6.1), so
weight shows; in a view of more than 10,000 links every such link is one pixel, where widths under a
pixel apart cannot be told apart and would cost the frame budget (§5). The arrowhead is six times the
line's width long and five times as wide, so at one pixel it can be seen beside a 20-pixel node. The
painted dash, dot, arrowhead and the heavier link's width are each read from the pixels
(`keyboard/link-style.spec.ts`).

**Reading a Document (ADR-092).** A double-click on a Document, Enter on a focused one, or *Read full screen* at the head of its right-click menu, opens it
full screen: an overlay over the whole work area (canvas, side column and timeline) with its title,
for an email its sender, recipient and date, and its full text with the entities already accepted
marked in place (the Dossier's marking); the text is the whole message (ADR-095), and a note says
so only for one loaded before then, cut at 4,000 characters. An email offers *Quick scan* (since ADR-098 the fast recogniser, Stanza: people, organisations,
places, emails and phone numbers in about a second, each finding saying *found by Stanza*) and *Deep
read (model)* (the language model, slower and deeper, its findings added to the list, each with its
confidence) as equal buttons with a caption under each saying that much (ADR-098 Amendment 3), and
each finding's *Accept* and *Reject*, as the Inspector's email
view does, and the text is read again after an acceptance so the new entity is marked. A finding not
yet accepted is marked in the text where it sits, dashed and unclickable, from its own locator and
only where the words hash to its excerpt hash (ADR-098 Amendment 3); accepting it turns the marking
into the accepted entity's. Highlights fill at 18% of the type's channel (raised from the hull
convention's 8% — the owner, 9 October 2026: the types were too hard to tell apart — text colour
untouched), and a legend under the text names each highlighted type in its colour and says that
dashed means found, not yet accepted (`HighlightLegend`). Focus starts
on *Close*; Close or Escape returns to the canvas with nothing moved behind it. The text comes from
`GET .../documents/{id}/reader`. Tests: `src/reader/DocumentReader.test.tsx` and
`keyboard/reader.spec.ts` (Enter opens it, Escape closes it, Extract, and each finding placed or dismissed, by
keyboard: C-0529, commit 67ab2bd5b, removed a document finding's Accept). **Marking an
entity by hand (ADR-098 decision 5):** under the text, *Mark an entity* takes *Words to mark* (filled by
selecting words in the text, or typed, when their first place is used), a type (*Person*, *Organisation*,
*Location*, *Endpoint*) and *Mark*: the words become an asserted node of the analyst's, linked to the
Document and drawn on the canvas; words not in the text are refused before anything is sent, and the
server refuses words not at the place given (`keyboard/reader.spec.ts`, `keyboard/reader-select.spec.ts`). A Document written from held content (ADR-094) shows in the reader as what it is: an image as a
picture, a video as a player, both fetched with the analyst's token from `GET .../documents/{id}/file`;
*Quick scan* describes and reads an image, or transcribes a video, then extracts from that
text, which the reader then shows with its findings placed on a board marked, at the node each became
(`POST .../documents/{id}/extract` and `.../candidates/{id}/place`; C-0529, commit 67ab2bd5b: a document's
finding is placed on its reader's board, never accepted). An email opened in the Inspector's Emails section offers *Read full screen* beside *Back to the list*; the reader opens on that email even before it has been written as a Document, and reads it as one from then on (ADR-092 Amendment 3).

**What a link reads as (ADR-091).** A link is labelled by its type's display name and a named count,
"Communicated with · 3 emails": the type's `label` where the ontology declares one, otherwise its
name in sentence case (COMMUNICATED_WITH reads "Communicated with"), and the count as emails where the
link is between email addresses (the same rule as *Show emails*), records otherwise. A type's name in
capitals is shown nowhere (ADR-091 Amendment 1, which withdrew the Inspector's *Type ID* row); the
link menu's title, the node menu's *Show links* entries, the change form's type list, the change
history, the edge overlay and the Studio's Map all use the display name. The Inspector shows no store
id and no internal reference (`*_ref`, `event_id`, `message_id`, `rule_id`), and names a property as a
person reads it (`Inspector.rawIdentifiers.test.tsx`). The caption is built only for a link that is labelled, so an
unlabelled link costs the frame nothing. Tests: `src/canvas/linkLabel.test.ts` and the caption cases
in `src/canvas/nodeAttributes.test.ts` (shown red with the old "TYPE (n)" label).

Dark is the working default. Light is a separately tuned ramp, not an inversion, and exists for
screenshots pasted into reports and for print. Both meet the same contrast floor. An exported
chart destined for an intelligence product should default to light. The theme item in the account menu
(a button of its own only where there is no account menu, §2.0) chooses between them per browser
(ADR-070, ADR-097 step 3); canvases draw from a hex palette that a test keeps
equal to `tokens.css`.

Type: Atkinson Hyperlegible Next for interface, IBM Plex Mono for literal values and every
tabular figure. The reason is operational, not aesthetic — analysts read identifiers all day and
a confusable `1 l I` or `0 O` is a real error. Every identifier, hash, timestamp and account
number in the product is set in mono. Mono means "this is a value you can copy."

### 4.1 Error surfacing

A client-side call that fails must never be dropped silently — the working set's own binding
requirement (`06_DECISIONS.md`, standing rule 2) extended to every surface that issues a request,
not only the canvas. Two patterns, not one, because the two classes of surface that issue a
request are not interchangeable:

- **`ActionErrorOverlay` — canvas-anchored.** A `Popover` positioned at the `x`/`y` of the
  cursor or selection that triggered the failed action (`manualAssertion`, `expandNode`,
  `explainCluster`, the pathfinder's own error state), Escape-dismissed like every other canvas
  overlay. Applies where the failure is a consequence of a specific point on the canvas the
  analyst was just looking at — the overlay's own position is part of what makes the failure
  legible, tying it back to the node, edge or selection it came from.
- **The panel inline banner — non-canvas surfaces.** A plain `error` state rendered as a
  `role="alert"` paragraph inside the panel itself (`QueryBuilderPanel`'s own precedent, reused
  by the hotlist/monitor/alert-inbox panels), not positioned relative to anything on the canvas.
  Applies to every ordinary form-and-list panel beside the canvas — there is no cursor position or
  selected element for the failure to anchor to, and forcing an `x`/`y` popover onto a surface with
  neither would need an invented anchor point the failure has no real relationship to.

Both satisfy the same requirement — a thrown client call is always visible, never swallowed — by
the mechanism proper to where the request was issued from, not by one component doing double duty
across two different kinds of surface.

### 4.2 The sign-in page and the service's own states (N9; the owner's rulings R242 and R246, "as recommended"; the prototype's `#errors` screen, R244)

The sign-in page is the identity provider's, restyled with styles and scripts only (ADR-132 Amendment 2: no `.ftl` template is replaced). Under both brands
it is a plain column, left-aligned, 640px wide inside the page's width container, with no card: the title "Sign in to <service>", "Sign-in name", "Password"
(the identity provider's own `type=password`; no style masks a field), a Continue button of auto width in the action colour (GOV.UK's green under
that brand, the brass under OspreyFlow's; both are tokens), and a link "I can't sign in" under it. Under the GOV.UK brand the page has the frame's layers
above it: the protective-marking strip (the deployment's own marking), the black organisation bar, the grey service band (ADR-132 Amendment 5 is reversed
for this page: Amendment 10), and the phase banner with "This is a new service." and the deployment's `banner_text`. Under the OspreyFlow brand it keeps
its wordmark and carries none of the GOV.UK identity (ADR-132 Amendments 7 and 8; ADR-152 decision 14).

- **An error** is a GOV.UK error summary at the top of the column, "There is a problem", each item a link to the field it names; focus moves to it; the page
  title gains "Error: " while it is shown. The identity provider's own refusal is lifted into the same summary. The words name no product (R102).
- **"I can't sign in"** leads to the deployment's account-help page when it names one (`welcome.account_help`); otherwise to the password reset when the
  deployment has mail; otherwise to the Glass's short page "Help with signing in" (`/sign-in-help`, open with no session), which says to ask an administrator.
- **The identity provider's own error page** is titled "Sorry, there is a problem with the service" and says to try later and whom to tell.
- **Page not found** says "If you typed the web address, check it is correct.", "If you pasted the web address, check you copied the entire address." and
  links "Go to Home". It is the same page, byte for byte but for the nonce, for a path nothing serves and for every refusal that is "not found" (rule 3).
- **Problem with the service** is "Sorry, there is a problem with the service", "Try again later.", and a reference to give an administrator: eight random
  characters in two groups (`7Q3K-9WDH`), generated per error, written to the log on the same line as the error, derived from nothing and naming no
  product. The page says nothing of the cause.
- **Signed out** is "You've been signed out", drawn in the signed-out frame (the service's name; no places, Search, account links or context bar). It states
  the session's own idle period and limit, read from `sessionPolicy.ts` (`IDLE_SECONDS`, `ABSOLUTE_SECONDS`), never a figure written in the page. Sign in
  again is a plain link.

Proof: `tests/harness/test_keycloak_theme*.py`, `tests/keycloak_theme/*.test.mjs` (the keyboard walk in `keyboard_sign_in.test.mjs`; the live proof in
`live_sign_in.test.mjs`), `apps/pages/test/govuk/error-pages.test.ts` and its keyboard spec.

## 5. Performance budget

Measured on a 2021-class laptop, integrated graphics, against a 50k-node / 250k-edge working
set. These are pass/fail gates in CI, not aspirations.

| Interaction | Budget |
| --- | --- |
| Initial working-set render | < 2.5 s to first interactive frame |
| Pan / zoom | 60 fps sustained |
| Timeline brush drag | 30 fps minimum, filter applied within one frame of release |
| Node hover to inspector populated | < 100 ms |
| Expansion of ≤ 500 nodes | < 800 ms end to end |
| Layout run (ForceAtlas2, 50k) | Off main thread; main thread never blocked > 16 ms |
| Metric recompute on filter change | < 500 ms for ≤ 20k, otherwise progressive with a visible indicator |

Techniques that are required rather than optional: layout and metrics in Web Workers via
Comlink; label rendering only above a zoom threshold and only for nodes above a degree
threshold; edge rendering with level-of-detail so that below a zoom threshold only edges above
the strength filter draw; the working set streamed as deltas so the first meaningful frame does
not wait for the whole payload.

A unit test that times code — §5's budgets in jsdom, or a limit beside them such as
`settledAnchors` over the fixture in under a second — is written in a `*.budget.test.*` file
under `apps/workspace/src/`, which `npm test` leaves out and `npm run test:budget` runs, one file
at a time. These are a release check, run on a quiet machine on the release commit, and no part of
a merge's proof (the owner, 29 November 2026): on a loaded machine a timed case measures the load.
`src/testing/budgetOutOfDefault.test.ts` fails if `npm test` runs one, or `npm run test:budget`
misses one. Timed in the parallel run, a case measures its neighbours: `MatrixView`'s first frame
read 3.2–3.4 s there against about 1.2 s alone, and `settledAnchors` 1535 ms against its 1000 ms
in `make test` on a loaded server. Moving a timed case to the budget run never changes its limit.
`src/testing/budgetRun.test.ts` fails for a timed case left in an ordinary test file under any
folder the parallel run reads.

**The `pages` modules meet the same budget (ADR-152 I12).** A module that replaces a React view is
measured at the same sizes against the same thresholds, by `apps/pages/test/perf/`. Sigma 4 has no
`canvas.sigma-nodes`, so its readiness signal is its own, shown red on a selector that never matches
before any figure from it is believed (rule 15).

## 6. Accessibility floor

Not negotiable and cheaper to build in than to retrofit.

- Every canvas action reachable by keyboard. Tab and Shift+Tab move focus in and out of the
  canvas exactly like every other control on the page — corrected here (a
  container that instead captures every Tab keydown once it holds focus traps a keyboard user
  inside it for good, a real risk once a second keyboard-driven surface sits beside the canvas). Reaching
  the canvas by any means (Tab, a click, `.focus()`) with nothing selected establishes a one-node
  ring immediately, with no keypress needed after arriving. `Ctrl`/`Cmd`+`ArrowRight`/`Left`
  cycles the focused node through an already-built ring (needed for a lasso-selected set of
  non-adjacent nodes plain arrow-walk cannot reach); plain arrow keys walk edges, moving focus
  only, never the ring itself; `Enter` expands; `\`, the ContextMenu key and Shift+F10 open the radial menu as a list (arrows, Home and End move in it; ADR-078 Amendment 1); `Space`
  toggles the focused node's own membership in the selection ring (added for manual link/split,
  the first action needing a keyboard-built multi-node selection at all). **`Ctrl`/`Cmd`+`Shift`+
  `ArrowRight`/`Left` walks every node in the working set, adjacency or not** — added after a real
  gap was found against this very bullet: `Explain cluster` and `Find paths to` are both gated on a *two-node*
  selection, and until this binding existed no keyboard route built one for two nodes that share
  no edge. Plain arrow-walk follows edges so it cannot leave a component; `Ctrl`/`Cmd`+Arrow
  cycles only within the existing ring; `Space` toggles only what is focused. Two entities found
  by identifier — how an analyst reaches them — are exactly that case, so both actions were
  mouse-only in practice while the keyboard registry recorded them as covered. Proven by
  `apps/workspace/keyboard/keyboard.spec.ts`'s own "Ctrl+Shift+Arrow reaches a node arrow-walk
  cannot" case, over a deliberately disconnected fixture node.
- The canvas exposes an accessible alternative view — the Matrix view is not a novelty, it is
  the screen-reader-navigable rendering of the same data. **What it is (built 1 November 2026, GDS
  remediation plan A1):** *Matrix* in the view switch — under *More*, beside *Graph* and *Map*,
since ADR-145 Amendment 2 — open to anyone who
  may investigate. Two HTML tables over the working set's own graph, so nothing the reader may not
  see can reach a row (rule 3) and it carries no count but the rows it shows (rule 7). Its rows ask
  nothing; the Links table makes two requests of its own, for ADR-139 decision 6's two sorts:
  `POST …/connection-strength` and `POST …/rarity` (`fetchConnectionStrengths`, `fetchRarity`), which
  answer only for the links the reader may see in the case's working set and leave any other out
  (corrected by slice GG2d, 29 November 2026, rule 11: this said "no request of its own"). The
  saved view page's Matrix (Scenario GV, slice GG2d) asks nothing beyond the page's one read of the
  view, and leaves both sorts out (the owner's O2 (a)): *Entities* (Name as the row header, as the canvas names the node; Type; its own Marking,
  as the Inspector's badge; Provenance in words, so an inferred node reads "Inferred" (rule 5); Links
  in view; *Expand*; *Show* on the graph) and *Links* (the type's label as the row header; From; To;
  Marking; Provenance). Each has a caption naming it, how it is sorted and which rows are shown;
  every column but the two actions sorts, said by `aria-sort`. A node the cross-filter dims stays a
  row and says "Dimmed by filter" (§2 rule 2). Each table is an ARIA grid: one Tab stop; the arrow
  keys between cells; Home, End, and with Ctrl the corners; Page Down and Page Up turn the page;
  Enter selects the row (as a click does on the canvas), Space adds it to the selection or takes it
  out (as on the canvas). A view longer than a hundred rows is paged, never cut short, and the
  caption says "Rows 101 to 200 of 12,481" (rule 2); a page, not a virtualised list, so every row
  drawn is in the page for a screen reader. The selection is the one the canvas and the Inspector
  use: the canvas opens with what was selected in the Matrix (or before the Map was opened), and the
  Matrix opens on the page holding what was selected on the canvas. *Expand* and *Show* open the
  Graph and are done there by the canvas — Expand through its own preview and the working set's cap,
  never a second expansion path. Opening it over 50,000 nodes and 250,000 links stays inside §5's
  2.5 s first frame. Proven by `apps/workspace/keyboard/matrix.spec.ts` (rule 13),
  `src/matrix/MatrixView.test.tsx`, `src/App.matrix.test.tsx`, `src/matrix/MatrixView.budget.test.tsx`
  (timed alone, outside `npm test`, by `npm run test:budget`: beside 369 other files it
  read 3.2–3.4 s where alone it reads about 1.2 s, a measure of its neighbours, not of the view;
  `src/testing/budgetRun.test.ts` fails if a budget file is left in the parallel run or in neither, or a timed case is written in an ordinary test file)
  and `a11y/every-harness.spec.ts`'s scans of `keyboard/matrix-harness.html`. What the canvas alone
  holds — a folded group, a link hidden from the view, a type left out from the legend, the
  resolution clusters drawn as one — the Matrix does not reflect: it lists the working set.
- Focus is the brand's focus ring, everywhere, never suppressed (ADR-132): under the OspreyFlow
  brand a 2px brass outline at 2px offset; under the GOV.UK brand a 3px `#ffdd00` outline with a 2px
  `#0b0c0c` inner shadow. Both read the `--focus`, `--focus-width` and `--focus-offset` tokens.
- A skip link, "Skip to main content", is the first Tab stop on every page under every brand and
  moves focus to the main content (`keyboard/shell.spec.ts`).
- All nine channels paired with shape; colour never sole carrier.
- `prefers-reduced-motion` honoured as described in §3.4.
- Every control is at least 24 by 24 pixels to press (WCAG 2.2 target size, ADR-097 step 3); a control
  may draw something smaller inside that box (the switch's 18px track). Checked across the harnesses
  by `keyboard/hit-targets.spec.ts`.
- Contrast floor met in both themes; verify with automated checks in CI, not by eye.

## 7. Copy rules

The interface's words are part of the design.

- Name things as an analyst names them: "Add to investigation", not "Persist entity".
- An action keeps its name through the flow. The button that says "Confirm" produces "Confirmed."
- Errors say what happened and what to do: "Query timed out at 30s. Narrow the date range."
  Not "An error occurred."
- Degraded states are explicit: "Partial result: 2 of 9 sources offline."
- Never use a confidence word loosely. "Likely" in this product means the configured probability
  band, and appears only where a band has been set.

## 8. Component inventory

Twenty primitives, built once, in `src/design/` for the React workspace; in the `pages` default tree the
same components are Nunjucks macros on the same `primitives.css` (ADR-152, the owner's A6), and the GOV.UK
tree uses GOV.UK Frontend's own components with product components only where it has none (drawer,
combobox, popover, tooltip, context menu, radial menu, slider, toggle, toast):

`Button` · `IconButton` · `Input` · `Select` · `Combobox` · `Slider` · `RangeSlider` ·
`Checkbox` · `RadioGroup` · `Toggle` · `Tabs` · `Panel` · `Drawer` · `Popover` · `Tooltip` ·
`ContextMenu` · `RadialMenu` · `Table` · `Histogram` · `Toast`

Docked panels get a hairline and no shadow; overlays get a shadow and no hairline. Never both.
A floating control with no panel behind it (a `RadialMenu` entry in its radial layout) carries its own
raised surface, no border and the overlay shadow; it must never fall back to the browser's button face,
which drew near-white text on a pale fill. `src/design/radialMenuStyle.test.ts` holds this.
A `Drawer` keeps its title and scrolls its body, so content taller than the window is never cut off
(8 October 2026: the Explore panel's later sections could not be reached). `keyboard/explore.spec.ts`
holds this, with its harness inside the `Drawer` the Glass uses.
Radii: 0 for canvas and cells, 2px controls, 4px panels, 6px overlays, 999px status chips.

## 9. Assessment production

The HMP report is the model this platform exists to produce: a set of judgements, each resting on
named evidence, plus explicit gaps and assumptions (`01_DOMAIN_MODEL.md` §5). "Judgements" is a
section of the Inspector's accordion (§2; ADR-096 decision 1 replaced the tabs), open by default
when no node is selected; this section is the first place that names what it contains.

### 9.1 The Judgements section

A `Table` (§8; headless, per §1's TanStack Table choice) listing every judgement in the current
investigation: statement (truncated), probability band, evidence count, author. Selecting a row
opens a `Drawer` (§8) holding the full authoring surface below. Gaps and assumptions get their own
`Tabs` (§8) panes within the same Drawer, not separate Inspector sections — all three are one
assessment surface, and splitting them across the Inspector would scatter a single analytical object
across three places.

**Judgement authoring.** Statement (`Input`, multi-line); probability band via `Select`, populated
from the active deployment's yardstick file (§9.3); an evidence picker drawing from the current
canvas selection or `Combobox` search, split into `supporting`/`contradicting`
(`01_DOMAIN_MODEL.md` §5's own field names). An evidence option names its node as the canvas does
(its type, then the canvas label: "Person: OKAFOR, Callum", a document by its title), and so does each
item an export sends to the gate (§10.1); neither keeps a labeller of its own. **A judgement cannot be saved with zero supporting
references** — A13's own literal assertion — so the `Save` `Button` is disabled, not merely
validated on submit, until at least one evidence item is attached: the constraint is visible
before the analyst attempts to save, per §7's own copy-rule discipline of saying what will happen
rather than erroring after the fact.

**Gap authoring.** Question (`Input`); linked entities via multi-select from the canvas selection;
status via `Select` (`open`/`tasked`/`answered`/`closed`, `01_DOMAIN_MODEL.md` §5's
`IntelligenceGap.status`).

**Assumption authoring.** Statement (`Input`); `if_false_impact` (`Input`, free text — the
domain model's own field, carried through verbatim rather than renamed for the UI); linked
judgements via multi-select against the investigation's own judgement list.

### 9.2 Bidirectional evidence highlighting

- **Selecting a judgement highlights its own `supporting`/`contradicting` items on the canvas —
  built as the *selected* node state (`GlassCanvasHandle.highlightNodes`), not the "8% channel
  opacity" overlay this section originally specified.** Corrected here rather than left
  contradicting the shipped build: the opacity convention is a per-*region*
  hull polygon or a per-*text-span* background, neither of which has a per-*node* shape — building
  one would be a new WebGL node-program visual channel, real rendering-engine work not yet
  scoped. Reusing the existing multi-node *selected* state (already real, via lasso) needs
  no new channel and reaches the same practical goal — "this is relevant" — at the cost of not
  being visually distinct from an analyst's own manual selection while a judgement's evidence is
  highlighted. `GlassCanvasHandle.highlightNodes`'s own docstring has the full record.
- Selecting a node lists, in the Judgements section, every judgement resting on it —
  `01_DOMAIN_MODEL.md` §5's own "selecting a node lists the judgements that rest on it," given a
  concrete surface for the first time. On the canvas, a small brass count beside a node says how many
  judgements rest on it, drawn only from the judgements the principal can already list (ADR-070).
- **A judgement is hidden from the Judgements section in full, not shown with a citation marked
  unavailable, when the viewing principal's access does not cover at least one of its own
  `supporting` references** — `06_DECISIONS.md` ADR-046's own decision: a conclusion a viewer
  cannot verify is an unsupported assertion wearing the same formatting as a supported one, and
  displaying it invites the deference the evidence-link requirement exists to prevent. An
  unreadable `contradicting` reference does not hide the judgement; it renders a distinct
  review-flag chip (§9.4) instead, since a fuller-access reviewer should know a counter-
  consideration existed that this viewer could not see.

### 9.3 Yardstick display

The active deployment's yardstick (`01_DOMAIN_MODEL.md` §5, `ontology/yardstick/*.yaml`) renders as
a fixed reference strip inside the judgement authoring `Drawer` — band label and numeric range — so
an analyst chooses against the organisation's own configured scale, never one hardcoded into the
component. The band `Select`'s own options are generated from the loaded yardstick file; swapping
the file changes the options with no Glass code change, matching `01_DOMAIN_MODEL.md` §5's "a
revision is a config change."

### 9.4 Review flag

A judgement flagged for review (`01_DOMAIN_MODEL.md` §5 — triggered when a node it cites is split,
corrected or retracted) shows a status chip on its own row in the Judgements section (the `999px`
status-chip radius §8 already specifies), and a corresponding marker on the flagging node if it is
currently on the canvas — the same list-row-plus-canvas-marker pairing the resolution-conflict
pattern already establishes for "something here needs a human's attention."

### 9.5 Marking a node for suppression — owner ruling R7, 27 September 2026, confirmed 14 November 2026

**The owner confirmed R7 on 14 November 2026**: step one, the mark, stays as built; step two is not in v0.5.2 and
gets an ADR of its own after the cut. `06_DECISIONS.md` ADR-046's addendum carries the full ruling.

Retraction becomes two steps. An analyst **marks** a node for suppression from the canvas — the
radial menu's own `Mark for suppression (hides nothing yet)` item, worded so it says what it does
while step two is still to come (the owner, 14 November 2026: "it records a mark and a reason, and hides nothing
yet"; Explore's list of marks says the same) — and that is immediate and reversible. Nothing is
suppressed by the mark: the node keeps its place in every read, its revision does not move, and
un-marking leaves nothing behind. The suppression itself takes effect only when its **evidence**
arrives through the Ingest Studio (step two), so that no record is ever suppressed on the strength
of a click alone.

```
POST /v1/investigations/{id}/nodes/{node_id}/suppression-mark     (Editor; ADR-099 Amendment 1)
DELETE /v1/investigations/{id}/nodes/{node_id}/suppression-mark
GET /v1/investigations/{id}/suppression-marks                      (Viewer; v0.5.2 route row S7)
```

**The mark asks why, and survives a reload** (v0.5.2 route rows S7 and S8, found in the docs sweep, 14 November
2026). Choosing *Mark for suppression* opens the link menu's reason box (`ReasonPrompt`, ADR-080) titled *Mark this
record for suppression (hides nothing yet)*, its line *Why should it be suppressed? (required, kept with the mark)*:
the reason is required (ADR-046 step 1, "a reversible mark with a reason"), *Mark for suppression* stays off until
there are words, Escape leaves the node unmarked, and all of it is reached by keyboard (rule 13). The server refuses
a reason that is missing or only spaces (422) and keeps it trimmed, at most 1,000 characters. The canvas reads its
marks back from the `GET` when it loads and again as nodes arrive, so a marked node offers *Remove suppression mark*
and never the mark again over its reason. The `GET` names only the marks on the nodes of this case's working set as
the reader may see it (`suppression.marks_on_the_canvas`, the working set's own projection; rules 3 and 4). Proved
by `keyboard/keyboard.spec.ts` (the reason asked by keyboard, Escape writing nothing; a mark read back offering
Remove), `tests/services/api/working_set/test_suppression_marks_read.py` (a mark on a node the reader may not see is
never asked about) and `tests/services/api/test_explore_routes.py` (the route as the case's reader, audited; the
reason refused without words).

- **A marker on the node and in the inspector**, the same list-row-plus-canvas-marker pairing §9.4
  already establishes for "something here needs a human's attention" — a marked node is *flagged*,
  never hidden. **Not built** (checked 14 November 2026): no marker is drawn on the node or in the inspector; Explore's
  list of marks is the one place a mark is shown. The menu reads the case's marks back (`GET …/suppression-marks`,
  v0.5.2 route row S7), so *Remove suppression mark* is offered on a marked node after a reload too, and marking asks
  why first (row S8).
- **Reversible**, which is why a mark is deliberately not a graph write: the graph is append-only
  (`01_DOMAIN_MODEL.md` §2.4), so marking and un-marking there would mint a revision for every
  change of mind and `superseded_by` would stop meaning "this was corrected".
- **You may mark what you can see** — the same principal rule retraction already uses, checked
  before anything is written. A node the principal cannot see is refused identically to one that
  does not exist.

## 10. Export

The workspace layout (§2) already sketches an `Export ⚙` control in the top bar; this section gives
it its own surface. Three artefact shapes share one handling gate — there is one gate, not three.

### 10.1 Triggers

| Shape | Source | Format |
| --- | --- | --- |
| Chart | The current canvas (`@sigma/export-image`, §1) or a saved metric/histogram/timeline view (ECharts' own export) | PNG |
| Subgraph | The current working set, or a lassoed selection saved as a case view (§3.1h) | JSON |
| Report | The investigation's assessment objects (§9), assembled with their own cited evidence — the artefact A15 itself names ("Export the chart and the assessment") | Self-contained HTML |

**File formats, recorded here rather than left undetermined.** This document named where each
shape's content comes from without ever stating what file it becomes — a real spec gap, closed
here rather than left a placeholder. Decided, not merely disclosed as open:

- **Chart — PNG**, `@sigma/export-image`'s own native output for the canvas case; ECharts' own
  export for a histogram/timeline/metric view produces the same.
- **Subgraph — JSON**, the working set's own `Node`/`Edge` wire shape
  (`03_CONDUIT_MIDDLEWARE.md` §3.2's delta protocol already defines it, `model_dump(mode="json")`)
  — no new format invented; a subgraph export is a snapshot in the same shape the Glass already
  receives over the wire.
- **Report — a self-contained HTML document.** Judgement/gap/assumption content, cited evidence
  and the yardstick band render inline as prose, styled against `packages/design/tokens.css`'s own light
  theme (§4's "an exported chart destined for an intelligence product should default to light,"
  extended here to the report as a whole). The report is titled by the case's name, and cites each
  node of evidence as the canvas names it (§9.2), its id kept only as a data attribute; a cited
  node not on the canvas is cited by its id. An author or a gap's raiser is still shown by
  principal id: nothing in the build holds a principal's display name (found 9 October 2026; it
  needs a decision on whether the name is kept at write time or looked up). Chosen over a PDF pipeline deliberately: this build
  does not need to own a PDF-rendering dependency to produce "a document handed to someone" (`08_
  ACCEPTANCE_SCENARIOS.md`'s own framing of what A13–A15 exist to prove) — a single HTML file
  opens in any browser and is printable to PDF by the recipient, at their own discretion, with
  nothing lost from the source document in that conversion. **Revisit if** a recipient-side print
  step turns out to be an unacceptable hand-off in practice; the shape to build then is a real PDF
  pipeline, not assumed necessary now.

### 10.2 Handling gate

- Evaluates every node and edge in the selection against the handling scheme
  (`03_CONDUIT_MIDDLEWARE.md` §6: "`POST /export` evaluates every node and edge in the selection
  against the handling scheme").
- A blocked item renders in a named list inside the export `Drawer` — entity or edge label, its own
  blocking handling code (e.g. `S2`) — never a generic "export blocked" message: A15's own literal
  assertion is that blocking items are named, and §7's own copy rule ("Errors say what happened and
  what to do") applies here as much as anywhere else in the product.
- **Justification form.** Overriding a block requires a free-text justification (`Input`,
  multi-line) and an originator reference (`Input`), both recorded, per `03_CONDUIT_MIDDLEWARE.md`
  §6's "Override requires a justification and an originator reference, both recorded." The `Export`
  button stays disabled until both fields are non-empty — the same disabled-until-valid pattern
  §9.1's judgement `Save` button already uses.
- **A report export additionally walks every assessment object's own `supporting` citations, not
  only the canvas selection** — `06_DECISIONS.md` ADR-046's own decision, required rather than
  optional: a judgement citing evidence outside the *exporting analyst's own* access is refused and
  named in the same blocker list above, since no recheck against the eventual recipient's access is
  possible once the artefact has left the boundary (ADR-045).

### 10.3 Manifest and mark

- Every export carries a withheld-item manifest that says only whether material is withheld, as a
  yes or no (`03_CONDUIT_MIDDLEWARE.md` §6; ADR-124 decision 9). Per `06_DECISIONS.md` ADR-045, this
  ships by default (`disclose`); a deployment may configure `omit` to suppress it, in which case the
  export `Drawer` shows no manifest text at all. The export `Drawer`'s own footer is where the manifest and the
  Osprey mark both render. Per `06_DECISIONS.md` ADR-047, the
  mark carries the artefact's own highest handling level, not only provenance: a chart gets a
  visible footer/watermark plus embedded machine-readable image metadata carrying the same fields;
  a subgraph carries the mark as a top-level structured field with no visual rendering; a report
  carries both. The export pipeline never produces an artefact with no mark at all.
- The manifest renders as plain text beside the `Export` button — "This case holds material you are
  not cleared to see." — when the exporter's case holds such material, and as nothing otherwise. It
  reuses the status bar's standing sentence (ADR-124 decision 5) rather than a second wording for the
  same fact. No number is shown.

### 10.4 Theme

Light is the default rendering for a chart export (§4: "An exported chart destined for an
intelligence product should default to light"), regardless of which theme the analyst is currently
working in; a toggle lets them override back to dark before exporting.
