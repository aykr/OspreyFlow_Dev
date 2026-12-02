/**
 * Batch 3's pages (0.7.5; slice L1's per-batch file): gathered after the base list (`../pageList.ts`) by `../allPages.ts`.
 */
import { dossierPage } from "../dossier.js";
import type { PageModule } from "../pages.js";

export const pages: readonly PageModule[] = [dossierPage];
