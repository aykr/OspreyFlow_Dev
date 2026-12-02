/**
 * Batch 4's pages (0.7.5, "Rules, alerts and reports"), gathered after the base list (`../allPages.ts`). Each page's route lives in a
 * module of its own under `server/`; this file only names them.
 *
 *   /reports/dashboards   the dashboards a person may open (`../reportsDashboards.ts`; FUNCTIONS row `reports-dashboards`)
 */
import type { PageModule } from "../pages.js";
import { reportsDashboardsPage } from "../reportsDashboards.js";

export const pages: readonly PageModule[] = [reportsDashboardsPage];
