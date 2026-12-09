/**
 * The words of OspreyFlow's three explainers, served as one page, "How this works" (owner ruling R91; task FE7). One model, told three
 * ways: Administrator "How access works", Data engineer "How data reaches a dataset", Analyst "How cases and data work". Each is the first
 * chapter of its guide. The glossary is said once, for the page. British English, no real data, no import: a plain data module.
 *
 * Brought up to this release from the 5 December v2 text (HOW_ACCESS_CASES_AND_DATA_WORK_2026-12-05_v2.html), each statement resting on a
 * page this base serves (paths under OspreyFlow_Core/apps/pages/server; landing R's review went through each one):
 *  - What analysts add: drawn on a case's board and promoted to the dataset, reviewed in Load data › Analyst promotions (Runs): Approve
 *    and commit, Reject with a reason, Keep it waiting; each one load; under Second person reviews never by the person who sent it;
 *    reverted by an operator's command with the Conduit stopped, not in the pages: views/promotionsWords.ts:160-192 (R93's interim; the
 *    Submitted data page, a verify step and an analysis's findings going to it are C3's, not this release's).
 *  - A whole drawing merged into a dataset: Load data › Drawn merges: map its types, tick the matches (each proposed as the same), dry
 *    run, merge: views/drawnMergeWords.ts:246-276.
 *  - Analyse adds a found path's items to the case, which keeps them: views/analyseWords.ts:23-26.
 *  - Dossiers: a hypothesis, items for and against with comments, gaps, a conclusion with the yardstick's word, Working, Supported or Not
 *    supported, every change a version: views/dossiersWords.ts:19, :34, :90; the page is the case record: views/dossiersWords.ts:33, :103.
 *  - Provenance: the item's page, from the graph: itemProvenance.ts:2-9; the dataset's provenance report: provenance.ts:2-9.
 *  - Units in Admin › Organisation and units, only with Manage the organisation: views/adminUnitsWords.ts:14, :53, :55. A person
 *    disabled in Admin › People (Disable…, Transfer and disable): views/adminLifecycleWords.ts:14, :24. No Author in Admin › Cases:
 *    views/adminCasesWords.ts:16. Second person reviews per dataset: views/adminDatasetsWords.ts:25.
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
          ["Analyst", "Starts cases on them. Adds to them only through a case: what they draw on its board is promoted to the dataset for review.", "Works every case."],
          ["Reports viewer", "No direct use.", "Reads reports and published dossiers. Changes nothing."],
          ["Data engineer", "Loads them, marks them, and reviews what analysts promote to them.", "Can also start and work cases, for example to check a load."],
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
        "Choose, for each dataset, how what analysts promote to it is reviewed, for example Second person reviews.",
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
          ["Someone is leaving", "Disable their account in Admin › People (Disable…), or Transfer and disable to hand their cases on first. A case left with no Author shows as No Author in Admin › Cases: choose a new Author."],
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
  lead: "A dataset changes only through Load data: your own pipelines, and what you approve of what analysts promote from their cases.",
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
      heading: "What analysts promote to you",
      paragraphs: [
        "Analysts draw new items and links on a case's board and promote them to the dataset. Each promotion waits for review; under Second person reviews it is never reviewed by the person who sent it.",
      ],
      list: [
        "Review them in Load data, from Runs, under Analyst promotions. You need the right Review promotions.",
        "For each one: Approve and commit, Reject with a reason, or Keep it waiting.",
        "A possible match is proposed as the same, for a person to confirm later. Records are never merged.",
        "Each promotion you approve is one load, listed with its load number. An operator reverts one with a command, with the Conduit stopped; it is not undone from these pages.",
        "A whole drawing is merged in Load data under Drawn merges: map its types, tick the matches you are sure of, do a dry run, then merge.",
      ],
    },
    {
      heading: "Where an item came from",
      paragraphs: ["The provenance report in Load data shows each dataset's sources, changes and runs. Each item also has its own Provenance page."],
    },
  ],
};

const ANALYST: Explainer = {
  id: "analyst",
  heading: "How cases and data work",
  audience: "For analysts and reports viewers",
  guideChapter: "Chapter 1 of the analyst guide",
  lead: "You work on your units' datasets through cases. What you add stays in your case until a data engineer approves it into the dataset.",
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
        "A case reads its dataset and never changes it. New items and links are drawn on the case's board and promoted to the dataset, where a data engineer approves or rejects each; the board shows each one's status.",
        "Analyse can add the items a found path turns up to the case, which keeps them. You cannot make a new dataset: ask a data engineer to load new data.",
      ],
    },
    {
      heading: "Dossiers and the case record",
      paragraphs: [
        "A dossier is your hypothesis. You gather items for and against it, with your comments, name the gaps, and give a conclusion with a probability word. It is Working, Supported or Not supported, and every change is kept as a version.",
        "Dossiers stay in the case and never go to the dataset. The case's dossiers are its case record: a closed dossier is read-only and stays in it.",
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
      ["Organisation", "Who runs this service. There is one per service."],
      ["Unit", "A part of the organisation, and a wall: people see only their own units' datasets and cases. A person can be in several units. Units are the list in Admin."],
      ["Dataset", "The data a unit works on, loaded by data engineers. It belongs to one unit."],
      ["Case", "A piece of work on one dataset. It belongs to the dataset's unit. The person who made it is its Author."],
      ["Promotion", "Items and links an analyst drew on a case's board and sent to the dataset. It waits until a data engineer approves or rejects it."],
      ["Dossier", "An analyst's hypothesis: the items for and against it, the gaps, a conclusion with a probability word, and its versions."],
      ["Case record", "The page of a case's dossiers. A closed dossier stays in it, read-only; it never changes the dataset."],
      ["Provenance", "Where a fact came from: its sources, and the steps taken on it."],
    ],
  },
};
