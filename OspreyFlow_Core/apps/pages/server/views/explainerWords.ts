/**
 * The words of OspreyFlow's three explainers, served as one page, "How this works" (owner ruling R91; task FE7). One model, told three
 * ways: Administrator "How access works", Data Engineer "How data reaches a dataset", Analyst "How cases and data work". Each is the first
 * chapter of its guide. The glossary is said once, for the page. British English, no real data, no import: a plain data module.
 *
 * Brought up to this release from the 5 December v2 text (HOW_ACCESS_CASES_AND_DATA_WORK_2026-12-05_v2.html), each statement resting on a
 * page this base serves (paths under OspreyFlow_Core/apps/pages/server; landing R's review went through each one):
 *  - What analysts add (C3; R94; brought up to it by FE13, after C3 merged into this release): what an analyst draws on a case's board
 *    is submitted data, listed on the case's Submitted data tab with where each item stands; another analyst verifies it, with a comment,
 *    and a data engineer holding Merge submitted data merges it from Load data's step 4, Review submitted data (a dry run first), or
 *    rejects it with a reason that goes back to its adder: views/submittedWords.ts:8-13, views/reviewSubmittedWords.ts:70,
 *    views/loadDataNav.ts:81; nobody merges an item they added or verified: services/api/submissions.py `_check_merge`. A promotion sent
 *    before submitted data began is still reviewed in Load data › Analyst promotions (Runs), each one load, reverted by an operator's
 *    command with the Conduit stopped: views/promotionsWords.ts:160-192.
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
    "Your role. It decides what you can do with them: an Analyst works cases, a Reports Viewer reads reports, a Data Engineer loads the data.",
    "Your clearance and codes. They decide, item by item, what you see. An item marked above your clearance, or carrying a handling code you do not hold, is left out and never hinted at.",
  ],
};

const ACCESS: Explainer = {
  id: "access",
  heading: "How access works",
  audience: "For administrators",
  guideChapter: "The opening of the administration guide, before section 1",
  lead: "Nobody is given a dataset or a case one person at a time: people get units and a role, and their clearance and handling codes do the rest.",
  blocks: [
    THREE_THINGS,
    {
      heading: "What each role can do",
      table: {
        caption: "What each role can do with a unit's datasets and cases",
        head: ["Role", "Datasets of the unit", "Cases on those datasets"],
        rows: [
          ["Analyst", "Starts cases on them. Adds to them only through a case: what they draw on its board is submitted data, which another analyst verifies and a data engineer merges.", "Works every case."],
          ["Reports Viewer", "No direct use.", "Reads reports and published dossiers. Changes nothing."],
          ["Data Engineer", "Loads them, marks them, and merges the submitted data analysts have verified.", "Can also start and work cases, for example to check a load."],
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
        "See that those who check analysts' submitted data hold Verify submitted data, and those who merge it into a dataset hold Merge submitted data.",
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
          ["Someone cannot see a case", "Check, in order: one of their units is the case's unit; they have the Analyst or Reports Viewer role; their clearance and codes allow the items they expect. A unit that is not on the list opens nothing."],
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
  guideChapter: "Section 1 of the developer guide, for data engineers",
  lead: "A dataset changes only through Load data: your own pipelines, and what you merge of what analysts submit from their cases.",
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
        "Every Analyst in the unit can start cases on it, and every Reports Viewer can read the reports made from them.",
        "New datasets are made only here, in Load data. Analysts cannot make one.",
      ],
    },
    {
      heading: "What analysts submit to you",
      paragraphs: [
        "Analysts draw new items and links on a case's board. Each is submitted data: another analyst verifies it, with a comment, and then it waits for you.",
      ],
      list: [
        "Review it in Load data, step 4, Review submitted data. You need the right Merge submitted data.",
        "Choose verified items of one case, do a dry run, then merge them into the dataset. Or reject one with a reason, which goes back to the analyst who added it.",
        "Nobody merges an item they added or verified. Records are never merged with each other.",
        "A promotion sent before submitted data began is still reviewed from Runs, under Analyst promotions. Each one approved is one load; an operator reverts one with a command, with the Conduit stopped.",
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
  guideChapter: "Section 1 of the user guide, for analysts",
  lead: "You work on your units' datasets through cases. What you add stays in your case until another analyst verifies it and a data engineer merges it into the dataset.",
  blocks: [
    { ...THREE_THINGS, heading: "What you can see" },
    { heading: "Two people in one case", paragraphs: ["Two people in the same case can see different items. Each sees what their own clearance and codes allow."] },
    {
      heading: "Cases",
      list: [
        "Start a case on one of your units' datasets. You become its Author: you name it and hand it over from Case settings.",
        "Every Analyst in the case's unit can work your case, and every Reports Viewer there can read its reports. There is no sharing to set up.",
        "A drawing always belongs to a case. Starting one asks which dataset it is about and makes a case for it.",
        "If work must stay with fewer people, ask an administrator. It can be narrowed with a handling code, or worked in its own unit.",
      ],
    },
    {
      heading: "Adding to the data",
      paragraphs: [
        "A case reads its dataset and never changes it. New items and links are drawn on the case's board, and each is submitted data: the case's Submitted data tab shows where each one stands. Another analyst verifies it and a data engineer merges it into the dataset; a rejected item comes back to you with the reason.",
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
      ["Submitted data", "Items and links an analyst drew on a case's board. Another analyst verifies them; a data engineer then merges them into the dataset, or sends them back with a reason."],
      ["Dossier", "An analyst's hypothesis: the items for and against it, the gaps, a conclusion with a probability word, and its versions."],
      ["Case record", "The page of a case's dossiers. A closed dossier stays in it, read-only; it never changes the dataset."],
      ["Provenance", "Where a fact came from: its sources, and the steps taken on it."],
    ],
  },
};
