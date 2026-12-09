/**
 * Lane B5's pages (0.7.5, "Dossiers and reports"; slice L1's per-batch file): gathered after the base list (`../pageList.ts`) by
 * `../allPages.ts`. The case's Dossiers (FS2) and its History (FS7).
 */
import { caseHistoryAllPage } from "../caseHistoryAll.js";
import { dossiersPage } from "../dossiers.js";
import type { PageModule } from "../pages.js";

export const pages: readonly PageModule[] = [dossiersPage, caseHistoryAllPage];
