// The operation-ledger pack's walkthroughs (owner ruling R200): its steps file (`../steps/operation-ledger.json`), and the Operation Ledger case's walk
// lifted from the owner's visual sweep of 9 December 2026 (`../case-walk.ts`).

import { walkCase } from "../case-walk.js";
import { readSteps, walkPack } from "../walk.js";

walkPack("operation-ledger");
walkCase(readSteps("operation-ledger").case);
