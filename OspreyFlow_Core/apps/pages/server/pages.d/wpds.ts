/**
 * WP-DS's pages (0.7.5; ADR-140 Amendment 25, approved by the owner on 5 December 2026), gathered after the base list
 * (`../allPages.ts`). Each page's route lives in a module of its own under `server/`; this file only names them.
 *
 *   /studio/runs/held   the rows a check held on a run, released or rejected in Load data > the dataset > Runs > the run (WP-DS item 3
 *                       and Q1; `../heldRows.ts`; FUNCTIONS row `studio-runs-held`, in `functions.d/wpds.yaml`)
 */
import { studioHeldRows } from "../heldRows.js";
import type { PageModule } from "../pages.js";

export const pages: readonly PageModule[] = [studioHeldRows];
