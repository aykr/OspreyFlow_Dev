/**
 * The pages this service serves, in the route-module convention (`pages.ts`). A page's route module is added here by the
 * build that makes the page; `start.ts` hands the list to `createApp`, which checks it before the service listens.
 * The foundation shipped it empty and tested with a throw-away page (`test/fixtures/pages.ts`).
 *
 * It is the one table of both trees' pages (ADR-152 decision 7; slice GR2a): each module names the tree or trees that serve it
 * (`trees`, the GOV.UK tree's when left out: the one tree since 0.7.5, slice D4), and the service mounts the ones that name the tree it was started with
 * (`OSPREY_PAGES_TREE`). `tree-govuk/routes.yaml` lists the paths of the pages that name `govuk`, and `test/govuk/help.test.ts`
 * (HP9) holds the two in step. Which slice made a page, and where it sits in its tree, is said by the page's own module and
 * scenario, not here.
 *
 * Git merges this file with its union merge (the repository's `.gitattributes`), so two pages built side by side both stay.
 * That is safe only while a page adds lines and edits none: its import, on a line of its own, and its module, on a line of its
 * own in `PAGES`. Nothing here counts or names the pages. `tests/glass_trees/test_page_lists_merge.py` checks what union could
 * leave (a page listed or imported twice, one listed and not imported), and the type check holds the rest.
 */
import type { PageModule } from "./pages.js";
import { admin } from "./admin/page.js";
import { alertMonitoring } from "./alertMonitoring.js";
import { boardsPage } from "./boards.js";
import { casesPage } from "./cases.js";
import { dataFeeds } from "./dataFeeds.js";
import { documentPage } from "./document.js";
import { studioDatasetMap } from "./datasetMap.js";
import { alertQueue } from "./alertQueue.js";
import { alertPage } from "./alert.js";
import { help } from "./help.js";
import { loadRules } from "./loadRules.js";
import { studioModel } from "./model.js";
import { modelProposals } from "./modelProposals.js";
import { publishPage } from "./publish.js";
import { packTrends } from "./packTrends.js";
import { caseSearchPage } from "./search.js";
import { studioFrame, studioReleases } from "./studio.js";
import { askPage } from "./ask.js";
import { ownershipPage } from "./ownership.js";
import { studioSources } from "./studioSources.js";
import { savedViewPage } from "./savedView.js";
import { liveGraphPage } from "./liveGraph.js";
import { batchExpansionPage } from "./batchExpansion.js";
import { addByListPage } from "./addByList.js";
import { statementsPage } from "./statements.js";
import { accountPage } from "./account.js";
import { caseMapPage } from "./caseMap.js";
import { sitePlansPage } from "./sitePlans.js";
import { packsPage } from "./packs.js";
import { publishedPage } from "./published.js";
import { rulesPage } from "./rules.js";
import { watchesPage } from "./watches.js";
import { strengthPage } from "./strength.js";
import { trendsPage } from "./trends.js";
import { studioMapStepGovuk, studioPipelineCanvasGovuk, studioPipelinesGovuk, studioPreviewGovuk } from "./pipelines.js";
import { studioRuns } from "./runs.js";
import { studioPromotions } from "./promotions.js";
import { studioDrawnMerge } from "./drawnMerge.js";
import { studioExternal } from "./external.js";
import { studioVerify } from "./verify.js";
import { timelinePage } from "./timeline.js";
import { riskPage } from "./risk.js";
import { explorePage } from "./explore.js";
import { connectionsPage } from "./connections.js";
import { pathsPage } from "./paths.js";
import { patternsPage } from "./patterns.js";
import { screeningLists } from "./screeningLists.js";
import { studioConnect } from "./studioConnect.js";
import { assessmentPage } from "./assessment.js";
import { caseHistoryPage } from "./caseHistory.js";
import { submittedPage } from "./submitted.js";
import { studioReviewSubmitted } from "./reviewSubmitted.js";

export const PAGES: readonly PageModule[] = [
  studioFrame,
  studioReleases,
  studioDatasetMap,
  studioModel,
  help,
  admin,
  alertMonitoring,
  packTrends,
  casesPage,
  boardsPage,
  alertQueue,
  caseSearchPage,
  askPage,
  studioPipelinesGovuk,
  documentPage,
  ownershipPage,
  savedViewPage,
  liveGraphPage,
  batchExpansionPage,
  addByListPage,
  statementsPage,
  accountPage,
  caseMapPage,
  sitePlansPage,
  dataFeeds,
  alertPage,
  packsPage,
  publishedPage,
  rulesPage,
  watchesPage,
  strengthPage,
  trendsPage,
  studioPipelineCanvasGovuk,
  studioMapStepGovuk,
  studioPreviewGovuk,
  modelProposals,
  loadRules,
  publishPage,
  studioRuns,
  studioPromotions,
  studioDrawnMerge,
  studioExternal,
  studioVerify,
  studioSources,
  timelinePage,
  riskPage,
  explorePage,
  connectionsPage,
  pathsPage,
  patternsPage,
  screeningLists,
  studioConnect,
  assessmentPage,
  caseHistoryPage,
  submittedPage,
  studioReviewSubmitted,
];
