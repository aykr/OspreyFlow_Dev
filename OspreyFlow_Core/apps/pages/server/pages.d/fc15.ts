/**
 * FC15's page (0.7.5, landing A2), gathered after the base list (`../allPages.ts`). Its route lives in a module of its own under
 * `server/`; this file only names it.
 *
 *   /studio/provenance   Load data's provenance report per dataset, step 5 of the strip (`../provenance.ts`; FUNCTIONS row
 *                        `studio-provenance`, in `functions.d/fc15.yaml`)
 */
import type { PageModule } from "../pages.js";
import { studioProvenance } from "../provenance.js";

export const pages: readonly PageModule[] = [studioProvenance];
