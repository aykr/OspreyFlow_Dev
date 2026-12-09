/**
 * The way back from a case's page for a reader who does not hold the right to investigate (the owner's R151 and R153; the conductor's R155
 * and R162). The case's live graph, and the case's own page, answer such a reader the 404 page, so a link to either is a dead end: in
 * its place a holder of `read_reports` is offered the case's published reports, and any other reader Home.
 */
export const WAY_BACK_WORDS = {
  toPublished: "Back to the case's published reports",
  home: "Home",
} as const;
