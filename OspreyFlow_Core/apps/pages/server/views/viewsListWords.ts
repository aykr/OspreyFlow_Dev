/**
 * The words of a case's saved views page (batch 2, 0.7.5; `server/viewsList.ts`). Plain words, British English. The columns are the
 * case page's own (`VIEWS_WORDS`), less "What you can do": the forms that save, share and delete stay on the case's page.
 */
import { VIEWS_WORDS } from "./caseViewsWords.js";

export const VIEWS_LIST_WORDS = {
  title: (caseName: string): string => `Saved views of ${caseName}`,
  lede: VIEWS_WORDS.lede,
  caption: VIEWS_WORDS.caption,
  columns: VIEWS_WORDS.columns.slice(0, 4),
  noneSaved: "No view of this case has been saved yet.",
  save: "Save a view on the case's page",
  saveNeedsRight: "Saving a view needs the right to investigate, which your account does not hold. Ask an administrator to give it to you.",
  saveUnread: "Whether you may save a view could not be read just now, so the way to save one is not offered.",
  toGraph: "Open the case's live graph",
  toCase: "Back to the case",
  unreadable: "The case's saved views could not be read just now. Try again in a few minutes.",
  // R103: the saved views ask the right to investigate; a reader without it is told so (REQ-044), with the way Home.
  rightDoing: "open the case's saved views",
  back: "Back to Home",
} as const;
