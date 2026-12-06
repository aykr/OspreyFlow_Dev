/**
 * The Admin sections still coming (slice AD3c; scenario AX2): words with no link, offered to a holder of their right, as the React place
 * offers them (`apps/workspace/src/admin/sections.json`, its two `coming` entries, words copied as the React list words them). A section
 * that is built on this tree is a module listed in `sections.ts` instead.
 */
import type { ComingSection } from "./section.js";

export const COMING: readonly ComingSection[] = [
  {
    id: "approval-rights",
    label: "Approval rights",
    group: "Running the service",
    order: 5,
    right: "administer_system",
    coming: "Who may approve each kind of decision, how many people can, and a warning where fewer than two can.",
  },
  {
    id: "uploads",
    label: "Uploads",
    group: "Running the service",
    order: 6,
    right: "administer_system",
    coming: "The largest picture an analyst may add, and the formats accepted.",
  },
];
