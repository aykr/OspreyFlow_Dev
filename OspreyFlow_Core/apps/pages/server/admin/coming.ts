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
    group: "Policies",
    order: 2,
    right: "administer_system",
    coming: "Who may approve each kind of decision, how many people can, and a warning where fewer than two can.",
  },
  {
    id: "uploads",
    label: "Uploads",
    group: "Policies",
    order: 3,
    right: "administer_system",
    coming: "The largest picture an analyst may add, and the formats accepted.",
  },
  // 0.7.5 batch 5 (slice A13; REQ-075): the section is built (`places.ts`, served at `/admin?section=places`, not offered) and waits on its
  // Conduit route, the security batch's. When the route lands, this entry goes and `places.ts` drops `offered: false`, in one change.
  {
    id: "places-and-views",
    label: "Places and views",
    group: "Running",
    order: 6,
    right: "administer_system",
    coming: "Choose which places and views this deployment shows, for everyone. It waits on a change to the service.",
  },
];
