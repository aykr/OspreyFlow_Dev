/**
 * FC16's page (0.7.5 group 4; the owner's ruling R100), gathered after the base list (`../allPages.ts`):
 *
 *   /start   the Welcome page after a first sign-in, by role, reopened from Help (`../welcome.ts`; FUNCTIONS row `welcome-by-role`, in
 *            `functions.d/fc16.yaml`)
 */
import type { PageModule } from "../pages.js";
import { welcomePage } from "../welcome.js";

export const pages: readonly PageModule[] = [welcomePage];
