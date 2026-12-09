// The hmp pack's walkthroughs (owner ruling R200): its steps file (`../steps/hmp.json`), and the HMP fixture case's walk
// lifted from the owner's visual sweep of 9 December 2026 (`../case-walk.ts`), with its 390-wide check.

import { walkCase } from "../case-walk.js";
import { readSteps, walkPack } from "../walk.js";

walkPack("hmp");
walkCase(readSteps("hmp").case, { narrow: true });
