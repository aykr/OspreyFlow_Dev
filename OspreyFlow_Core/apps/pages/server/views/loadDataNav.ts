/**
 * Load data's way round (FE9; the prototype of 5 December 2026, `loaddata`): the five-step strip, "Load data, in order:", and the side
 * navigation of the pages this tree serves, grouped as the prototype groups them. Both are drawn by the frame (`views/studio/frame.njk`)
 * on every Load data page with a dataset open, each link on that dataset.
 *
 * **Presentation only, never a gate.** Each page's route asks its own right and the Conduit authorises every read (rules 3 and 4); a
 * page that refuses a person says so in words. A leaf is drawn when its page is served in this tree (`pagePathsById`), as Rules and
 * alerts' tree draws its leaves (`rulesAndAlertsNav.ts`); a step links to the first of its pages that is served, and is words alone
 * while none is (step 5, the Provenance report, until FC15 serves it). The pages the prototype draws that this tree has no page for are
 * not drawn: the owner rules on them leaf by leaf (`~/v075-reports/2026-12-06_0401_b4-FE9-scope.md`).
 */

export interface Step {
  n: number;
  caption: string;
  label: string;
  /** The FUNCTIONS ids of the step's pages: the first served is where the step goes. */
  pages: readonly string[];
  /** The side navigation's groups the step is: a leaf of any of them open marks the step. */
  groups: readonly string[];
}

export interface LeafGroup {
  heading: string;
  /** `tool`: the prototype marks the leaf ↗, a tool page (the model, the dataset map, the pipeline editor); decorative only. */
  /** `view`: a view of the page the leaf opens (`&view=…`), as the Model page's reference lists (`view=lists`). */
  leaves: readonly { id: string; text: string; tool?: true; view?: string }[];
}

export const LOAD_DATA_NAV_WORDS = {
  stepsLabel: "Load data, in order",
  stepsTitle: "Load data, in order:",
  pagesLabel: "Load data's pages",
  datasetHint: "Your unit's datasets. Load data works on a dataset directly, not through a case.",
} as const;

export const GROUPS: readonly LeafGroup[] = [
  { heading: "Domain model", leaves: [{ id: "studio-model-text", text: "The model: draft and make live", tool: true }, { id: "studio-model-proposals", text: "Proposals and versions" }] },
  {
    heading: "Sources",
    leaves: [
      { id: "studio-sources", text: "Sources" },
      { id: "studio-dataset-map", text: "The dataset map", tool: true },
      { id: "studio-connect", text: "Connect a source" },
      { id: "studio-runs-external-orchestration", text: "Cloud storage and other services" },
      // R125 (B4): the prototype's two source leaves, views of one source's page (`&view=…`); with no source chosen each lists them.
      { id: "studio-sources", text: "A source and its settings", view: "settings" },
      { id: "studio-sources", text: "Profile of a source", view: "profile" },
    ],
  },
  {
    heading: "Pipelines",
    leaves: [
      { id: "studio-pipelines-place", text: "Pipeline editor", tool: true },
      { id: "studio-verify", text: "Test before loading" },
      { id: "studio-checks", text: "Load rules" },
      // R125 (B4): the prototype's markings leaf, the source's own governance form (`&view=markings`); with no source chosen it lists them.
      { id: "studio-sources", text: "Markings and handling codes", view: "markings" },
      { id: "studio-publish", text: "Deploy and run now" },
    ],
  },
  { heading: "Runs", leaves: [{ id: "studio-runs", text: "Runs" }, { id: "studio-runs-held", text: "Held rows" }] },
  { heading: "Releases", leaves: [{ id: "studio-releases", text: "Releases" }] },
  {
    heading: "Lists",
    leaves: [{ id: "studio-model-text", text: "Reference lists", view: "lists" }, { id: "studio-screening-lists", text: "Screening lists" }],
  },
  // R125 (B4): the prototype's This dataset group, after Lists: Who can work on it, a view of Load data's own page.
  { heading: "This dataset", leaves: [{ id: "studio-frame", text: "Who can work on it", view: "access" }] },
  { heading: "From analysts' cases", leaves: [{ id: "studio-runs-promotions", text: "Promotions from cases" }, { id: "studio-runs-drawn-merge", text: "Drawn merges" }] },
];

const ids = (...headings: string[]): string[] => [
  ...new Set(GROUPS.filter((g) => headings.includes(g.heading)).flatMap((g) => g.leaves.filter((l) => l.view === undefined).map((l) => l.id))),
];

export const STEPS: readonly Step[] = [
  { n: 1, caption: "What a dataset holds", label: "Domain model", pages: ids("Domain model"), groups: ["Domain model"] },
  { n: 2, caption: "Connect, map and test", label: "Sources and pipelines", pages: ids("Sources", "Pipelines"), groups: ["Sources", "Pipelines"] },
  { n: 3, caption: "Load, undo, promote", label: "Runs, releases and lists", pages: ids("Runs", "Releases", "Lists"), groups: ["Runs", "Releases", "Lists"] },
  { n: 4, caption: "From analysts' cases", label: "Review submitted data", pages: ids("From analysts' cases"), groups: ["From analysts' cases"] },
  // FC15's page; words alone until this tree serves it.
  { n: 5, caption: "Where it all came from", label: "Provenance report", pages: ["studio-provenance"], groups: [] },
];

export interface DrawnStep {
  n: number;
  caption: string;
  label: string;
  href: string | null;
  current: boolean;
  /** R208 item 4 (SF6): where the step stands, in words, from what the page read; absent for steps 4 and 5, which carry none. */
  status?: StepStatus;
}

/** R208 item 4 (the visual sweep's F09; SF6): a step's status, in words. */
export const STEP_STATUS = {
  done: "Done",
  notStarted: "Not started",
  notKnown: "Not known",
  seeded: "Loaded by the demo seed",
} as const;
export type StepStatus = (typeof STEP_STATUS)[keyof typeof STEP_STATUS];

/** What the frame read that says where steps 1 to 3 stand; `null` for a read refused, failed or not made (said as Not known). */
export interface StepFacts {
  /** A live domain model: whether the dataset has one. */
  modelLive: boolean | null;
  /** How many of the dataset's pipelines are deployed. */
  deployed: number | null;
  /** How many runs the deployed pipelines have between them. */
  runs: number | null;
  /** Whether the demo seed's load is on record (R208 B5 (a)); `null` when the loads were not read. */
  seeded: boolean | null;
}

/**
 * Each step's status (R208 item 4; SF6): step 1 Done for a live model; step 2 Done for a deployed pipeline; step 3 Done for a run.
 * What was read and found none is Not started, or, for steps 2 and 3 with the demo seed's load on record, "Loaded by the demo seed";
 * what was not read is Not known, never Not started (rule 2). Steps 4 and 5 are a queue and a report, with nothing to be done: none.
 */
export function stepStatuses(facts: StepFacts): (StepStatus | undefined)[] {
  // Steps 2 and 3 with nothing of their own are Not started only when the loads were read and hold no seed's: a loads read that
  // failed leaves it unknown whether the seed loaded the dataset.
  const of = (held: boolean | null, seedable: boolean): StepStatus =>
    held === null
      ? STEP_STATUS.notKnown
      : held
        ? STEP_STATUS.done
        : !seedable
          ? STEP_STATUS.notStarted
          : facts.seeded === null
            ? STEP_STATUS.notKnown
            : facts.seeded
              ? STEP_STATUS.seeded
              : STEP_STATUS.notStarted;
  return [
    of(facts.modelLive, false),
    of(facts.deployed === null ? null : facts.deployed > 0, true),
    of(facts.runs === null ? null : facts.runs > 0, true),
    undefined,
    undefined,
  ];
}

export interface DrawnNav {
  steps: DrawnStep[];
  /** The pack's `sideNav` parameters. */
  side: { label: string; groups: { heading: string; items: { text: string; href?: string; current?: boolean; mark?: string }[] }[] };
}

/**
 * The strip and the side navigation for a dataset, from the pages this tree serves (`pathsById`, FUNCTIONS id to path) and the open
 * page's path (`openPath`: the frame alone, `/studio`, is none of them). Asks the Conduit nothing; the same for everyone.
 */
export function loadDataNav(pathsById: ReadonlyMap<string, string>, datasetId: string, openPath: string, openView?: string): DrawnNav {
  const on = (path: string, view?: string): string =>
    `${path}?dataset=${encodeURIComponent(datasetId)}${view === undefined ? "" : `&view=${encodeURIComponent(view)}`}`;
  // The open leaf: of the leaves whose page is open, the one of the open view, else the page's own (a view no leaf names is the page's).
  const placed = GROUPS.flatMap((g) => g.leaves.map((leaf) => ({ leaf, group: g.heading }))).filter(({ leaf }) => pathsById.get(leaf.id) === openPath);
  const open = placed.find(({ leaf }) => leaf.view !== undefined && leaf.view === openView) ?? placed.find(({ leaf }) => leaf.view === undefined);
  const steps = STEPS.map((step) => {
    const first = step.pages.map((id) => pathsById.get(id)).find((path): path is string => path !== undefined);
    // Open by its groups' leaf, or by its own page where that page is no leaf (step 5, the provenance report).
    const ownPage = open === undefined && step.pages.some((id) => pathsById.get(id) === openPath);
    return { n: step.n, caption: step.caption, label: step.label, href: first === undefined ? null : on(first), current: ownPage || (open !== undefined && step.groups.includes(open.group)) };
  });
  const groups = GROUPS.map((group) => ({
    heading: group.heading,
    items: group.leaves.flatMap((leaf) => {
      const path = pathsById.get(leaf.id);
      if (path === undefined) return [];
      // No count here: the waiting proposals are said by the frame's Needs-you inset, which a refused page never draws (MP9).
      const mark = leaf.tool ? { mark: "↗" } : {};
      return [open?.leaf === leaf ? { text: leaf.text, current: true, ...mark } : { text: leaf.text, href: on(path, leaf.view), ...mark }];
    }),
  })).filter((group) => group.items.length > 0);
  return { steps, side: { label: LOAD_DATA_NAV_WORDS.pagesLabel, groups } };
}
