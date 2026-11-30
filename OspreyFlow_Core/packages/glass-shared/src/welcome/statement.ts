// What the product is, who develops it and under which licence: the owner's statement of 1 November 2026
// (ADR-034 Amendment 1), worded as the sign-in page frames it since 3 November (Amendment 2). It goes where the product describes itself — the README's opening, the install
// page, the marketing site and About on the welcome page — and never in the GOV.UK brand's chrome, whose
// footer keeps "Built with OspreyFlow, open source." (`process/REPO_MOVE_PLAN.md`, ruling 1).
/** The canvas's keys worth knowing (the React Welcome's, `apps/workspace/src/welcome/WorkspaceWelcome.tsx`, moved here by slice WL1
 * so the GOV.UK tree's Help says them alike, the owner's O-H1 (b) of 28 November 2026). */
export const CANVAS_KEYS: readonly (readonly [string, string])[] = [
  ["/", "Search entities, identifiers, documents"],
  ["←→", "Move between nodes on the canvas"],
  ["Enter", "Expand the focused node by one hop"],
  ["F", "Fit the graph to the window"],
  // v0.6.1 glass-rows C (ADR-145 Amendment 19 decision 6; the owner's ruling of 16 November 2026): on the canvas.
  ["T", "Hide or show the toolbar (on the graph)"],
  ["Esc", "Clear the selection"],
  ["?", "Open or close this panel"],
];

/** The heading the keys stand under, in the Welcome and on Help. */
export const CANVAS_KEYS_HEADING = "Keys worth knowing";

export const PRODUCT_STATEMENT =
  "OspreyFlow is an open source intelligence mapping platform for crime analysis, anti-money-laundering, " +
  "fraud detection, and event monitoring and alerting, developed by Solirius Reply and released under the " +
  "Apache License 2.0.";
