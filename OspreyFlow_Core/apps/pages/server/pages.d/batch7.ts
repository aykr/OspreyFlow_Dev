/**
 * Batch 7's pages (0.7.5, "the case map reworked, and the snail trail"), gathered after the base list (`../allPages.ts`). Each page's route
 * lives in a module of its own under `server/`; this file only names them.
 *
 *   /cases/map/near   who was read inside a drawn boundary near an incident (`../batch7Near.ts`; FUNCTIONS row `who-was-near`,
 *                     in `functions.d/batch7.yaml`: a part of the map, reached from a drawn boundary's result)
 */
import { nearPage } from "../batch7Near.js";
import type { PageModule } from "../pages.js";

export const pages: readonly PageModule[] = [nearPage];
