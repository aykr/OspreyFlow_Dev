/**
 * The Admin sections built on the GOV.UK tree (slice AD3c; scenario AX): each a module of its own in this folder, served by the one
 * Admin page at `/admin?section=<id>` (`page.ts`). A section's part adds its import, on a line of its own, and its module, on a line of
 * its own in `SECTIONS`, and edits no other line.
 *
 * Git merges this file with its union merge (the repository's `.gitattributes`), so two sections built side by side both stay. That is
 * safe only while a part adds lines and edits none. The menu's order is each section's `group` and `order`, never the order of the lines
 * here, so a union merge cannot reorder it. `tests/glass_trees/test_page_lists_merge.py` checks what union could leave (a section listed
 * or imported twice, one listed and not imported), and `page.ts` refuses two sections with one id when the service starts.
 */
import type { AdminSection } from "./section.js";
import { people } from "./people.js";
import { roles } from "./roles.js";
import { datasets } from "./datasets.js";
import { connections } from "./connections.js";
import { operations } from "./operations.js";
import { system } from "./system.js";
import { models } from "./models.js";
import { maps } from "./maps.js";
import { gradingScheme } from "./gradingScheme.js";
import { audit } from "./audit.js";
import { demoPacks } from "./demoPacks.js";
import { dashboards } from "./dashboards.js";
import { themes } from "./themes.js";
import { places } from "./places.js";
import { units } from "./units.js";
import { cases } from "./cases.js";

// One section to a line, in any order: the menu is ordered by each section's group and place (`page.ts`, `navGroups`).
// Keep these two lines: git joins two changes fewer than four lines apart into one conflict, which union would keep twice.
export const SECTIONS: readonly AdminSection[] = [
  people,
  roles,
  datasets,
  connections,
  operations,
  system,
  models,
  maps,
  gradingScheme,
  audit,
  demoPacks,
  dashboards,
  themes,
  places,
  units,
  cases,
];
