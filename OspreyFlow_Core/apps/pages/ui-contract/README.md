# The design-system packs' contract (0.7.5 foundation, F4 and S1)

A page is written against named components and one frame, never a design system's own classes or files. Every pack
(`packages/themes/<pack>/`) supplies both, and a page changes with no pack.

## The components

One file here per named component, `<name>.json`: the parameters of a sample call (`params`) and the words the component must
show for it (`shows`). Every pack supplies `ui/<name>.njk` with a macro of the same name for every file here, and no other.
`test/kit/pack.test.ts` renders each sample through every pack (S1a: present; S1b: its words; S1c: accessible).

## The frame

Every pack supplies `frame.njk`, which `apps/pages/views/layout.njk` extends. From it a page gets:

- the blocks `title`, `band` (the window's width under the context bar and before the main landmark: Load data's strip, FE9),
  `content`, `page_data` and `scripts`;
- from the render's context: the skip link to `#main`; the marking strip (`frameMarking`, else `frame.markingFloor`); the header,
  with the service's name, never the product's (REQ-062); the places (`framePlaces.links`, the current one marked); the wider
  list's links; the account link and the sign-out form (a POST with the anti-forgery token, which works with scripts off); the
  phase banner; the context banner (`framePlaces.banner`); the one main landmark; and the footer with the statements' links;
- **the case bar** (0.7.5 batch 8, the owner's ruling R50 B): inside the main landmark and before the `content` block, so above the
  page's heading, the frame includes the pack-neutral partial `case-bar.njk` (`apps/pages/views/`). It draws only when the render
  holds `caseBar` (`apps/pages/server/caseBar.ts` adds it to a case page's own render, never to a refusal): "Search this case" (a
  GET form to `/cases/search`, the page's search landmark), Search, "Ask AI about this case" with the AI mark (`ui/aiMark.njk`),
  and the sentence that answers are suggested by AI. A pack draws the partial as it is; it supplies the components it names
  (`textField`, `button`, `aiMark`).
- **Since group 4, the context bar** (`apps/pages/views/context-bar.njk`, FRAME_SKETCH_v3 layer 5), which now holds the case bar's
  half (`case-bar.njk`): Where you are, then a one-line search, its label shown beside the box. Both bars draw that search with the
  pack's `barSearch` (label, box, a secondary Search button; a hint read only by a screen reader), and the case's half with `aiMark`.
