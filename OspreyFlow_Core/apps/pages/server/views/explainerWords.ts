/**
 * The words of OspreyFlow's three explainers, served as one page, "How this works" (owner ruling R91; task FE7). One model, told three
 * ways: Administrator "How access works", Data engineer "How data reaches a dataset", Analyst "How cases and data work". Each is the first
 * chapter of its guide. The glossary is said once, for the page. British English, no real data, no import: a plain data module.
 *
 * Changed from the 5 December v2 text (HOW_ACCESS_CASES_AND_DATA_WORK_2026-12-05_v2.html), and what each rests on (base paths under
 * OspreyFlow_Core/apps/pages/server unless stated; R-numbers are DECISIONS_0.7.5.md rows where the base does not say it yet):
 *  - "Additions" tab, "Send to the dataset…" and "From cases" go; the case's tab is "Submitted data": views/caseTabs.ts:43 (and :7);
 *    the review is under Load data › "From analysts' cases": views/loadDataNav.ts:70, :81; welcome step "Review submitted data": views/welcomeWords.ts:40.
 *  - Submission is by a second person: an analyst verifies, a data engineer merges, never the person who added or verified it:
 *    views/welcomeWords.ts:40; the rights "Verify submitted data" and "Merge submitted data": views/studioWords.ts:247-248;
 *    "a second person reviews it first": views/boardsWords.ts:305; "Second person reviews": views/adminDatasetsWords.ts:25; R94 (states, never the adder).
 *  - New data is made on the case's Board; items on the graph or map can be given evidence or added to the board: caseTabs.ts:42 (Board tab); R94.
 *  - "Saved view" goes (views are no more) and the case's other pages are named as the base names them (Graph, Map, Timeline, Board,
 *    Submitted data; Analyse, Reports, Dossiers, Case settings): caseTabs.ts:1-4, :89; views/viewOverCapWords.ts:4 ("a slice of a case is kept in a dossier"); R96.
 *  - Dossier added (an analyst's hypothesis, evidence for and against, a conclusion): home.ts:44; views/welcomeWords.ts:33; caseTabs.ts:89.
 *    Its statuses, probability word and versions rest on R96 alone (the base has no dossier page yet; the link is drawn only when served).
 *  - Case record added (dossiers and the case's history): R96; prototype design/PROTOTYPE_FINAL_2026-12-05.html ("The case record: hypotheses
 *    with the evidence for and against, and every version kept"); the history page, views/caseHistoryWords.ts:19.
 *  - Provenance added: the per-item Provenance page, opened from the graph: itemProvenance.ts:2-9; the dataset's provenance report in Load data:
 *    provenance.ts:2-9; views/welcomeWords.ts:41.
 *  - Analysis is not a way into the dataset: a new fact found by analysis goes to Submitted data, a judgement stays in the case: R96 alone.
 *  - Administrator: units are the list in Admin › Organisation and units; only a holder of Manage the organisation adds or removes one; a unit
 *    not on the list is refused: views/adminUnitsWords.ts:14, :53, :55; views/adminInviteWords.ts:17. Author handed over in Case settings,
 *    or by an administrator in Admin › Cases when there is none: views/caseSettingsWords.ts:44, :46.
 *  - Kept from v2 unchanged: the three-things block (units, role, clearance and codes), the role table, the common questions.
 */

export interface ExplainerBlock {
  heading: string;
  paragraphs?: string[];
  list?: string[];
  table?: { caption: string; head: string[]; rows: string[][] };
}
export interface Explainer {
  id: "access" | "data" | "analyst";
  heading: string;
  audience: string;
  guideChapter: string;
  lead: string;
  blocks: ExplainerBlock[];
}

const THREE_THINGS: ExplainerBlock = {
  heading: "Three things decide what a person sees",
  list: [
    "Your units. Every dataset belongs to one unit and a person belongs to one or more. You see only your units' datasets and the cases on them. Anything else is not there for you.",
    "Your role. It decides what you can do with them: an Analyst works cases, a Reports viewer reads reports, a Data engineer loads the data.",
    "Your clearance and codes. They decide, item by item, what you see. An item marked above your clearance, or carrying a handling code you do not hold, is left out and never hinted at.",
  ],
};

const ACCESS: Explainer = {
  id: "access",
  heading: "How access works",
  audience: "For administrators",
  guideChapter: "Chapter 1 of the administration guide",
  lead: "Nobody is given a dataset or a case one person at a time: people get units and a role, and their clearance and handling codes do the rest.",
  blocks: [
    THREE_THINGS,
    {
      heading: "What each role can do",
      table: {
        caption: "What each role can do with a unit's datasets and cases",
        head: ["Role", "Datasets of the unit", "Cases on those datasets"],
        rows: [
          ["Analyst", "Starts cases on them. Adds to them only through a case, by submitting data.", "Works every case. Verifies another analyst's submitted data."],
          ["Reports viewer", "No direct use.", "Reads reports and published dossiers. Changes nothing."],
          ["Data engineer", "Loads them, marks them, and merges submitted data once it is verified.", "Can also start and work cases, for example to check a load."],
          ["Rule author", "No direct use.", "Writes the alert rules that watch them."],
          ["Administrator", "Their settings, never their contents.", "Names, datasets and Authors, never contents. Names a new Author for a case that has none."],
        ],
      },
    },
    {
      heading: "What you do as an administrator",
      list: [
        "Keep the list of units in Admin › Organisation and units. Only someone who holds Manage the organisation can add a unit or remove one. A unit can be removed only when nothing belongs to it.",
        "Set each person up in Admin › People: their units, their roles, their clearance and the handling codes they may see. You can give only the codes you hold yourself.",
        "Look after cases without an Author in Admin › Cases. When an Author leaves, choose another Analyst in the unit. An Author can also hand a case over from Case settings.",
        "Choose, for each dataset, who reviews what analysts submit to it. The choice includes Second person reviews.",
      ],
    },
    {
      heading: "What you cannot do, by design",
      list: [
        "See what is inside a case or a dataset.",
        "Give a person a single case or dataset. Access always comes from their unit and role.",
        "Act outside your own unit, unless you hold Manage the organisation.",
      ],
    },
    {
      heading: "Common questions",
      table: {
        caption: "Common questions and where to look",
        head: ["Question", "Where to look"],
        rows: [
          ["Someone cannot see a case", "Check, in order: one of their units is the case's unit; they have the Analyst or Reports viewer role; their clearance and codes allow the items they expect. A unit that is not on the list opens nothing."],
          ["Someone can see too much", "Within a unit, everyone in a role sees every case. Narrow sensitive work with a handling code that only the right people hold, or give it its own unit."],
          ["Someone is leaving", "Stop them signing in (Admin › People). Cases they were Author of show as having no Author in Admin › Cases: choose a new Author."],
          ["A new team starts work", "If they must not see the existing work, add a unit for them, then put their people and their datasets in it. Someone who works across both belongs to both units."],
        ],
      },
    },
  ],
};

const DATA: Explainer = {
  id: "data",
  heading: "How data reaches a dataset",
  audience: "For data engineers",
  guideChapter: "Chapter 1 of the data engineer guide",
  lead: "A dataset changes only through Load data: your own pipelines, and the submitted data you merge from analysts' cases.",
  blocks: [
    { ...THREE_THINGS, heading: "Who sees what you load" },
    {
      heading: "What the markings do",
      paragraphs: ["The marking and handling codes you give each source decide, item by item, who sees it. Check them before a source's first load."],
    },
    {
      heading: "Your datasets",
      list: [
        "A dataset belongs to one unit. Only someone who holds Manage the organisation can give it to another unit.",
        "Every Analyst in the unit can start cases on it, and every Reports viewer can read the reports made from them.",
        "New datasets are made only here, in Load data. Analysts cannot make one.",
      ],
    },
    {
      heading: "What analysts submit to you",
      paragraphs: [
        "Analysts create new data on a case's Board: items, relationships, new types and \"same as\" decisions, each with a file attached as evidence if they have one. They can also attach evidence to an item already in the dataset. All of it appears on the case's Submitted data tab, marked with who added it.",
        "Another analyst must verify each item and give a comment. It is never the person who added it. Only then can it reach you.",
      ],
      list: [
        "Review it in Load data, under From analysts' cases. You need the right Merge submitted data.",
        "New types first. Add each to the domain model, map it onto a type that exists, or decline it.",
        "Possible matches. Tick only those you are sure of. A tick adds a \"same as\" link. Records are never merged.",
        "Dry run, then approve and merge, or reject with a reason. The analyst sees the reason in the case.",
        "Each merge is one load. It shows in Runs and can be reverted. You cannot merge what you added or verified yourself.",
      ],
    },
    {
      heading: "Where an item came from",
      paragraphs: ["The provenance report in Load data shows each dataset's sources, changes and runs, including what changed through submitted data. Each item also has its own Provenance page."],
    },
  ],
};

const ANALYST: Explainer = {
  id: "analyst",
  heading: "How cases and data work",
  audience: "For analysts and reports viewers",
  guideChapter: "Chapter 1 of the analyst guide",
  lead: "You work on your units' datasets through cases. What you add stays in your case until it is verified and a data engineer merges it.",
  blocks: [
    { ...THREE_THINGS, heading: "What you can see" },
    { heading: "Two people in one case", paragraphs: ["Two people in the same case can see different items. Each sees what their own clearance and codes allow."] },
    {
      heading: "Cases",
      list: [
        "Start a case on one of your units' datasets. You become its Author: you name it and hand it over from Case settings.",
        "Every Analyst in the case's unit can work your case, and every Reports viewer there can read its reports. There is no sharing to set up.",
        "A drawing always belongs to a case. Starting one asks which dataset it is about and makes a case for it.",
        "If work must stay with fewer people, ask an administrator. It can be narrowed with a handling code, or worked in its own unit.",
      ],
    },
    {
      heading: "Adding to the data",
      paragraphs: [
        "A case reads its dataset and never changes it. New facts are made on the case's Board and shown on its Submitted data tab. A new fact found by analysis goes there too, with the analysis as its source.",
        "Another analyst verifies each item and comments. A data engineer then merges it into the dataset, or rejects it with a reason you will see. You cannot verify your own, and you cannot make a new dataset: ask a data engineer to load new data.",
      ],
    },
    {
      heading: "Dossiers and the case record",
      paragraphs: [
        "A dossier is your hypothesis. You gather items for and against it, name the gaps, and give a conclusion with a probability word. It is Working, Supported or Not supported, and every change is kept as a version.",
        "Your judgements stay in the case and are never merged into the dataset. Dossiers and the case's history together are the case record.",
      ],
    },
    {
      heading: "Where a fact came from",
      paragraphs: ["Open an item's Provenance page from the graph. It shows where each fact came from, the steps taken in this case, and your other cases that hold the item."],
    },
  ],
};

export const EXPLAINER_WORDS: {
  title: "How this works";
  lead: string;
  explainers: readonly [Explainer, Explainer, Explainer];
  glossary: { heading: "Words used"; head: readonly ["Word", "What it means here"]; rows: readonly (readonly [string, string])[] };
} = {
  title: "How this works",
  lead: "One model, told three ways: for administrators, for data engineers and for analysts.",
  explainers: [ACCESS, DATA, ANALYST],
  glossary: {
    heading: "Words used",
    head: ["Word", "What it means here"],
    rows: [
      ["Organisation", "Who runs this OspreyFlow service. There is one per service."],
      ["Unit", "A part of the organisation, and a wall: people see only their own units' datasets and cases. A person can be in several units. Units are the list in Admin."],
      ["Dataset", "The data a unit works on, loaded by data engineers. It belongs to one unit."],
      ["Case", "A piece of work on one dataset. It belongs to the dataset's unit. The person who made it is its Author."],
      ["Submitted data", "What analysts add on a case's Board, or attach to an item. It stays in the case until another analyst verifies it and a data engineer merges it into the dataset."],
      ["Dossier", "An analyst's hypothesis: the items for and against it, the gaps, a conclusion with a probability word, and its versions."],
      ["Case record", "A case's dossiers and its history. It records the case's own work and never changes the dataset."],
      ["Provenance", "Where a fact came from: its sources, and the steps taken on it."],
    ],
  },
};
