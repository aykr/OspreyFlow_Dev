# The pattern note: interactive panels on the server-rendered pages

This is the note ADR-152 decision 3 names. It says how an interactive panel is built, and it **lists every CSSOM write that
is allowed**. A write that is not on the list is not allowed.

## The pattern

- One `zustand/vanilla` store for each panel, with its changes as functions of the state.
- It redraws through `store.subscribe`.
- It mounts as `attach…(element, deps)`, which returns the function that undoes it.
- One delegated listener on the panel's root reads `data-action`.
- A latest-answer-wins guard on every request.
- The DOM is built with `textContent`, never `innerHTML`.
- Focus is put back after a redraw.
- No inline `style` attribute, in markup or by `setAttribute`.

## The CSSOM writes that are allowed

| Helper | File | What it writes |
| --- | --- | --- |
| `setFrameSize(element, axis, px)` | `layout/setFrameSize.ts` | One custom property on one element: `--panel-frame-side-width`, `--panel-frame-timeline-height` or `--panel-frame-panel-height`, in whole pixels. With no size, it takes the property away. |
| `setCanvasHeight(element, pixels)` | `apps/pages/modules/graph/live-graph.page.ts`, `apps/pages/modules/graph/saved-view.page.ts` and `apps/pages/modules/graph/studio-verify.page.ts`, one in each, the same text | The height of the graph's own container, in pixels: the drawing library needs the container to have a height before it draws (slices GG2b, GG2e1 and IS5g2). |
| `setMapHeight(element, pixels)` | `apps/pages/modules/map/case-map.page.ts` and `apps/pages/modules/map/site-plan.page.ts`, one in each, the same text | The height of the map's own container, in pixels: the map library needs the container to have a height before it draws (slices GG5b2 and GG5e1). |
| `setSelectionHeight(element, pixels)` | `apps/pages/modules/graph/live-graph.page.ts` alone | One custom property on the graph's stage, `--selection-height`, in pixels: the selection bar's own height, which the stylesheet reads so the legend ends above the bar (`packages/design/graphPage.css`, with a default of `3rem`; the owner's look at 17:08 on 6 December 2026, item 2, review S2). |

The stylesheet reads each of `setFrameSize`'s properties and holds the default (`packages/design/panelFrame.css`). The pages' policy
(`style-src 'self' 'nonce-…'`) does not refuse a write through the CSSOM. It does refuse a `style` attribute in markup or
set by `setAttribute`. `layout/setFrameSize.test.ts` fails if any other source file in `layout/` or in
`apps/pages/modules/` writes a style or a style rule, or if one of the two graph modules or the two map modules writes one
outside its helper as it is written. A new write needs a row here, in the same change as its helper.

## The panel frame

| Part | Where |
| --- | --- |
| The state, the ten actions, what is kept | `layout/panelFrameStore.ts` (the table in `spec/02_GLASS_FRONTEND.md`, "The ten panel actions") |
| The listeners and the data attributes | `layout/panelFrameAttach.ts` (its header names every hook) |
| The markup, the GOV.UK tree's partial | `apps/pages/tree-govuk/panel-frame.njk` |
| The controls and the sizes | `apps/pages/modules/panel-frame.ts` |
| The rules | `packages/design/panelFrame.css` |

- **Scripts off,** the markup is the whole frame. Every panel is open, at its default size and in its default order, and
  there is no control: the module makes the controls. The markup holds the hooks and the words for them.
- **The root.** `attachPanelFrame` draws on what is *inside* the element it is given. So the module gives it the wrapper,
  `[data-panel-frames]`, which holds the `[data-panel-frame]` regions and the *Details* place. Each
  `[data-panel-slot]` is a child of the side region itself, because a reorder appends the slots to it.
- **A page with no frame** may load the module: it finds no `[data-panel-frame]` and does nothing.
- **The panel ids** are the workspace's four (`layout/panelOrder.ts`), and the three storage keys are the workspace's too.
  The pages and the workspace are one origin, so an analyst's order, folds and sizes are the same in both. A page panel
  with no workspace counterpart has no id, and the partial refuses to draw one. A name in storage that the Glass does not
  know is ignored.
- **The wheel.** A box of the frame that scrolls never moves the page: `containInnerScroll(root)`
  (`layout/containInnerScroll.ts`), which the workspace uses under GOV.UK. It is a script because
  `overscroll-behavior: contain` also stops the wheel over a box with nothing to scroll.
- **The module** reads and writes this browser's storage and makes no request.
