// The registries a GOV.UK page offers at least one id of, and the ids of each that no GOV.UK page offers yet, each with the part that
// will offer it (slice I7a, 29 November 2026; `registryCoverage.test.ts` in this folder reads it). **Append-only, one entry to a line**:
// a part that offers a registry's first id adds the registry's name to `PAGE_REGISTRIES`, and lists every id of it that it does not offer
// in `NOT_YET_OFFERED`; a part that offers a listed id deletes that id's line, in the same change as its keyboard case (rule 13). Nothing
// here is edited in place, so two parts that each add lines merge with both kept.
//
// `by` is a row of the build record's `slices.tsv`, or `unowned` (which the backlog takes). The build record's own pytest holds that,
// reading this file as text, so keep each row on one line, its parts string literals. A registry no GOV.UK page offers anything of is not
// here: the workspace's own coverage test holds it.
//
// It started empty: on the day it was built, no GOV.UK keyboard spec on main named a registry id. Its first rows come with the graph
// spine (GG2b's `CANVAS_ACTIONS`, GG2e2's `MATRIX_ACTIONS`) and GG4e2's `BOARD_ACTIONS`.

import { NOT_OFFERED_LINK_MENU_ACTIONS, NOT_OFFERED_LIVE_ACTIONS } from "../../../modules/graph/liveActions.js";
import { NOT_OFFERED_INSPECTOR_ACTIONS, NOT_OFFERED_LINK_CHANGE_ACTIONS, NOT_OFFERED_LINK_EVENTS_ACTIONS, NOT_OFFERED_LINK_NOTES_ACTIONS } from "../../../modules/graph/liveInspector.js";

export interface NotYetOffered {
  readonly registry: string;
  readonly id: string;
  readonly by: string;
}

export const PAGE_REGISTRIES: readonly string[] = [
  "CANVAS_ACTIONS",
  "MATRIX_ACTIONS",
  "TIMELINE_PLAYBACK_ACTIONS",
  "INSPECTOR_ACTIONS",
  "LINK_EVENTS_ACTIONS",
  "LINK_NOTES_ACTIONS",
  "LINK_CHANGE_ACTIONS",
  "READER_ACTIONS",
  "BOARD_ACTIONS",
  "PANEL_FRAME_ACTIONS",
  // GG2h3: a same-as link's menu on the live graph.
  "LINK_MENU_ACTIONS",
  // FC2: the Analyse panel on the live graph.
  "ANALYSE_ACTIONS",
];

export const NOT_YET_OFFERED: readonly NotYetOffered[] = [
  // The live page's own list, read as it is, never copied (I7a question 3 (a)): no GOV.UK page offers any of these (GG2h2).
  ...Object.entries(NOT_OFFERED_LIVE_ACTIONS).map(([id, by]) => ({ registry: "CANVAS_ACTIONS", id, by })),
  { registry: "MATRIX_ACTIONS", id: "expand-from-a-row-by-keyboard", by: "GG2f1" },
  // GG3i offers the playback pair on the live graph; the timeline page's own ids are GG3c's, the second case's no part's yet.
  { registry: "TIMELINE_PLAYBACK_ACTIONS", id: "timeline-mode-switch-by-keyboard", by: "GG3c" },
  { registry: "TIMELINE_PLAYBACK_ACTIONS", id: "set-exact-dates-reveals-the-date-boxes", by: "unowned" },
  { registry: "TIMELINE_PLAYBACK_ACTIONS", id: "overlay-another-case-reveals-its-box", by: "unowned" },
  { registry: "TIMELINE_PLAYBACK_ACTIONS", id: "cross-case-overlay-loads-second-track", by: "unowned" },
  { registry: "TIMELINE_PLAYBACK_ACTIONS", id: "choose-the-weekend-by-keyboard", by: "GG3c" },
  { registry: "TIMELINE_PLAYBACK_ACTIONS", id: "tick-a-day-by-keyboard-sends-its-cells", by: "GG3c" },
  { registry: "TIMELINE_PLAYBACK_ACTIONS", id: "set-the-hours-by-keyboard-sends-them", by: "GG3c" },
  // GG3d1 offers a part's fold and the events' pages on the live graph's inspector; the rest are the live page's own lists, read as they are.
  ...Object.entries(NOT_OFFERED_INSPECTOR_ACTIONS).map(([id, by]) => ({ registry: "INSPECTOR_ACTIONS", id, by })),
  ...Object.entries(NOT_OFFERED_LINK_EVENTS_ACTIONS).map(([id, by]) => ({ registry: "LINK_EVENTS_ACTIONS", id, by })),
  // GG3d2 offers a link's notes and its change on the live graph's inspector.
  ...Object.entries(NOT_OFFERED_LINK_NOTES_ACTIONS).map(([id, by]) => ({ registry: "LINK_NOTES_ACTIONS", id, by })),
  ...Object.entries(NOT_OFFERED_LINK_CHANGE_ACTIONS).map(([id, by]) => ({ registry: "LINK_CHANGE_ACTIONS", id, by })),
  // The GOV.UK reader (slice GG3f1 proves `mark-an-entity-in-the-reader-by-keyboard`, GG3f2 the four of extraction and its findings).
  // Opening and closing the reader from a canvas are the graph spine's, not yet a row of slices.tsv: unowned until it is.
  { registry: "READER_ACTIONS", id: "enter-on-a-document-opens-it-to-read", by: "unowned" },
  { registry: "READER_ACTIONS", id: "escape-closes-the-reader", by: "unowned" },
  { registry: "READER_ACTIONS", id: "read-full-screen-from-a-documents-menu", by: "unowned" },
  // FC10 (R94): Accept all is closed, a finding becoming data only by being placed on the board; the registry's id is the workspace's own.
  { registry: "READER_ACTIONS", id: "accept-all-pending-in-the-reader-by-keyboard", by: "unowned" },
  // GG4e2: the board page's ids not yet offered (its brief's item 7): GG4d's item and link ids by their menus and keys, GG4f's, and
  // those no brief owns.
  { registry: "BOARD_ACTIONS", id: "declare-an-item-by-keyboard", by: "GG4d" },
  { registry: "BOARD_ACTIONS", id: "declare-an-item-with-a-source-document-by-keyboard", by: "GG4d" },
  { registry: "BOARD_ACTIONS", id: "draw-a-link-from-an-items-menu-by-keyboard", by: "GG4d" },
  { registry: "BOARD_ACTIONS", id: "edit-an-item-by-keyboard", by: "GG4d" },
  { registry: "BOARD_ACTIONS", id: "edit-an-item-from-its-menu-by-keyboard", by: "GG4d" },
  { registry: "BOARD_ACTIONS", id: "withdraw-an-item-after-asking-once-by-keyboard", by: "GG4d" },
  { registry: "BOARD_ACTIONS", id: "withdraw-an-item-from-its-menu-by-keyboard", by: "GG4d" },
  { registry: "BOARD_ACTIONS", id: "decide-same-on-a-suggested-match-by-keyboard", by: "GG4f1" },
  { registry: "BOARD_ACTIONS", id: "decide-not-the-same-on-a-suggested-match-by-keyboard", by: "GG4f1" },
  { registry: "BOARD_ACTIONS", id: "choose-a-picture-on-the-board-by-keyboard", by: "GG4f2" },
  { registry: "BOARD_ACTIONS", id: "make-a-board-from-a-view-by-keyboard", by: "unowned" },
  { registry: "BOARD_ACTIONS", id: "make-a-board-from-the-selection-by-keyboard", by: "unowned" },
  { registry: "BOARD_ACTIONS", id: "start-a-drawing-with-no-case-by-keyboard", by: "unowned" },
  { registry: "BOARD_ACTIONS", id: "choose-an-items-icon-by-keyboard", by: "unowned" },
  { registry: "BOARD_ACTIONS", id: "inspect-an-item-by-keyboard", by: "unowned" },
  { registry: "BOARD_ACTIONS", id: "inspect-an-item-from-its-menu-by-keyboard", by: "unowned" },
  // PL8c: the live page's frame has the side column alone; the timeline's region and Details are no GOV.UK page's yet.
  { registry: "PANEL_FRAME_ACTIONS", id: "hide-and-show-the-timeline-by-keyboard", by: "unowned" },
  { registry: "PANEL_FRAME_ACTIONS", id: "resize-the-timeline-by-keyboard", by: "unowned" },
  { registry: "PANEL_FRAME_ACTIONS", id: "close-and-open-the-details-panel-by-keyboard", by: "unowned" },
  // GG2h3 offers six of the link menu's ids on the live graph; the others, read as the live page lists them, with each one's part.
  ...Object.entries(NOT_OFFERED_LINK_MENU_ACTIONS).map(([id, by]) => ({ registry: "LINK_MENU_ACTIONS", id, by })),
];
