/**
 * The demo walkthrough (WP-DEMO item 4, `WP_DEMO_AND_ADMIN_MAPS_2026-12-06.md`; the owner's R183 item 3, and the hide's ruling, option
 * (b)): a "Demo walkthrough" panel at the top of each screen the base's demo seed fills, in this order: Load data, Maps and sites, the
 * case's graph, Dossiers and Published. Each has numbered "Try this" steps, each a link to a page the service serves (in the screen's
 * case), and Previous and Next across the screens. The other screens of the brief (Home, Rules and alerts, Admin), and the steps that
 * need B9's demo stages, are 0.7.6's.
 *
 * Off unless the install is a demo (`OSPREY_PAGES_DEMO_WALKTHROUGH=1`, `FrameSettings.demoWalkthrough`), so never on a client install.
 * "Hide the walkthrough" holds for the person's session (`req.session.walkthroughHidden`) and is gone after a new sign-in: no store
 * keeps it (a table of its own is 0.7.6's), and the words promise no more than that. Words alone: the panel reads nothing from the
 * Conduit, so it says nothing a person's access does not already allow; each step's page decides for itself.
 */
import type { NextFunction, Request, Response } from "express";

declare module "express-session" {
  interface SessionData {
    /** The walkthrough hidden for this session (R183 item 3, option (b)); a new sign-in starts without it. */
    walkthroughHidden?: boolean;
  }
}

export const WALKTHROUGH_HIDE_PATH = "/walkthrough/hide";

export const WALKTHROUGH_WORDS = {
  heading: "Demo walkthrough",
  tryThis: "Try this",
  hide: "Hide the walkthrough",
  hideHint: "It stays hidden until you sign out.",
  screenOf: (n: number, of: number): string => `Screen ${n} of ${of}`,
} as const;

interface Step {
  text: string;
  /** Under the screen's own case, with `{case}` for its identifier; a screen with no case (Load data) has none. */
  href: string;
}

interface Screen {
  /** The page the panel is drawn on (its path, any query). */
  path: string;
  name: string;
  /** Whether its addresses name the case (every screen but Load data). */
  ofTheCase: boolean;
  /** The address Previous and Next lead to, `{case}` filled. */
  href: string;
  steps: readonly Step[];
}

/** The five screens the base's demo seed fills (`scripts/seed_pid.py`: the loads, the site plans, the starting graph, three dossiers,
 * one published), in the order the walkthrough goes. Every address is a page of the service (WT3). */
export const WALKTHROUGH: readonly Screen[] = [
  {
    path: "/studio",
    name: "Load data",
    ofTheCase: false,
    href: "/studio",
    steps: [
      { text: "See the pipelines that loaded the demo dataset, each tested before it loads.", href: "/studio/pipelines" },
      { text: "Open the dataset map: which source becomes which type of item.", href: "/studio/dataset-map" },
      { text: "See each load in Runs, with what it added.", href: "/studio/runs" },
    ],
  },
  {
    path: "/cases/sites",
    name: "Maps and sites",
    ofTheCase: true,
    href: "/cases/sites?case={case}",
    steps: [
      { text: "Choose a map: the local basemap, drawn with no outside tile server.", href: "/cases/sites?case={case}&tab=map" },
      { text: "Open a site plan: Fenwick Moor's PDF, pinned by its corners, or Harwood Grange's GeoTIFF, placed from its own coordinates.", href: "/cases/sites?case={case}" },
      { text: "Add a site: upload a plan and pin three points that match the map.", href: "/cases/sites?case={case}&add=1" },
    ],
  },
  {
    path: "/cases/graph",
    name: "The case's graph",
    ofTheCase: true,
    href: "/cases/graph?case={case}",
    steps: [
      { text: "Where to start: questions worth asking of this case.", href: "/cases/explore?case={case}#starters" },
      { text: "Find how two people are connected.", href: "/cases/connections?case={case}" },
      { text: "See the case's events over time.", href: "/cases/timeline?case={case}" },
    ],
  },
  {
    path: "/cases/dossiers",
    name: "Dossiers",
    ofTheCase: true,
    href: "/cases/dossiers?case={case}",
    steps: [
      { text: "Read what the case is for, its questions, and the dossiers that test its hypotheses.", href: "/cases/dossiers?case={case}" },
      { text: "Start a dossier of your own: a hypothesis, with the evidence for and against.", href: "/cases/dossiers?case={case}&start=1" },
      { text: "See what the case has published, frozen as it was.", href: "/reports/published?case={case}" },
    ],
  },
  {
    path: "/reports/published",
    name: "Published",
    ofTheCase: true,
    href: "/reports/published?case={case}",
    steps: [
      { text: "Open the published dossier: it reads as it was published, and cannot be changed.", href: "/reports/published?case={case}" },
      { text: "Go back to the dossiers it came from.", href: "/cases/dossiers?case={case}" },
      { text: "Go back to the case's graph, where the evidence is.", href: "/cases/graph?case={case}" },
    ],
  },
];

/** Where a screen's case-less neighbour (Load data) leads a case's screen, and the case's screens lead Load data: no case is needed. */
const NO_CASE_YET = "/cases";

export interface WalkthroughView {
  name: string;
  position: string;
  steps: { text: string; href: string }[];
  previous: { text: string; href: string } | null;
  next: { text: string; href: string } | null;
  back: string;
}

const fill = (href: string, caseId: string | null): string => (caseId === null ? href : href.replaceAll("{case}", encodeURIComponent(caseId)));

/** The panel for the page at `path` in the case `caseId` (its `case` query), or `null`: not a walkthrough screen, a case screen with no
 * case, or hidden for this session. */
export function walkthroughFor(path: string, caseId: string | null, hidden: boolean, back = path): WalkthroughView | null {
  if (hidden) return null;
  const at = WALKTHROUGH.findIndex((screen) => screen.path === path);
  const screen = WALKTHROUGH[at];
  if (screen === undefined || (screen.ofTheCase && caseId === null)) return null;
  const link = (other: Screen | undefined, label: string): { text: string; href: string } | null => {
    if (other === undefined) return null;
    const href = other.ofTheCase && caseId === null ? NO_CASE_YET : fill(other.href, caseId);
    return { text: `${label}: ${other.name === "The case's graph" ? "the case's graph" : other.name}`, href };
  };
  return {
    name: screen.name,
    position: WALKTHROUGH_WORDS.screenOf(at + 1, WALKTHROUGH.length),
    steps: screen.steps.map((step) => ({ text: step.text, href: fill(step.href, caseId) })),
    previous: link(WALKTHROUGH[at - 1], "Previous"),
    next: link(WALKTHROUGH[at + 1], "Next"),
    back,
  };
}

/** A plain case identifier from the query, or null. */
function caseOf(req: Request): string | null {
  const raw = req.query["case"];
  return typeof raw === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(raw) ? raw : null;
}

/** Sets `res.locals.walkthrough` for a signed-in person's GET of a walkthrough screen, on a demo install only. */
export function walkthroughLocals(on: boolean) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (on && req.method === "GET" && req.session?.auth) {
      const back = req.originalUrl.startsWith("/") && !req.originalUrl.startsWith("//") ? req.originalUrl : "/";
      const view = walkthroughFor(req.path, caseOf(req), req.session.walkthroughHidden === true, back);
      if (view !== null) {
        res.locals["walkthrough"] = view;
        res.locals["walkthroughWords"] = WALKTHROUGH_WORDS;
        res.locals["walkthroughHidePath"] = WALKTHROUGH_HIDE_PATH;
      }
    }
    next();
  };
}

/** `POST /walkthrough/hide` (the anti-forgery check has passed it: `csrf.ts`): hidden for this session, then a 303 back to the page it
 * was pressed on, a path of this service's alone (anything else goes Home). */
export function walkthroughHide(req: Request, res: Response): void {
  if (!req.session?.auth) {
    res.redirect(302, "/session/sign-in");
    return;
  }
  req.session.walkthroughHidden = true;
  const raw = typeof req.body?.back === "string" ? (req.body.back as string) : "/";
  const back = raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") ? raw : "/";
  res.redirect(303, back);
}
