/**
 * Batch 2's own pages (0.7.5, the graph family; slice L1's per-batch list, `README.md`): gathered after the base list (`../pageList.ts`,
 * which no batch edits) by `../allPages.ts`.
 */
import { linkTypesPage } from "../linkTypes.js";
import type { PageModule } from "../pages.js";

export const pages: readonly PageModule[] = [linkTypesPage];
