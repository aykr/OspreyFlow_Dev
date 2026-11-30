/**
 * The live graph's inspector, as the server draws it (slice GG3d1; scenario IN; GG3d1 question 3 (a)): the shared view model
 * (`packages/glass-shared/src/inspector/inspectorView.ts`), the same one the page's module draws, so the two never drift. This file is
 * bundled with the package (`apps/pages/scripts/sharedEntries.mjs`), as `helpWords.ts` is; `server/liveGraph.ts` reads through it alone.
 *
 * What the server can draw by itself (GG3d1 question 4 (a)): the parts it can read by id (a link's history, its events and its notes,
 * and who shares an item's contacts by one link type), and the rest in words, since a link's ends and type and an item's properties are
 * in the case's working set, which has no HTTP read.
 */
export {
  CONTACTS_FIRST,
  CONTACTS_MAX,
  INSPECTOR_WORDS,
  eventsNounOfPage,
  inspectorAnswerOf,
  linkEventsOf,
  linkHistoryOf,
  linkInspection,
  linkNotesOf,
  NOTE_WORDS,
  nodeInspection,
  noteRefusalOf,
  sharedContactsOf,
} from "@ospreyflow/glass-shared";
export type { InspectorAnswer, InspectorView } from "@ospreyflow/glass-shared";
