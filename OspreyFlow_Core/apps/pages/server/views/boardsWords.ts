/**
 * The boards page's words and the views it is drawn from (slices GG4a, GG4c and GG4d; ADR-143 decisions 3 to 5; ADR-152 decisions 5, 6 and 12;
 * FUNCTIONS row `drawing-boards`; scenario BD). Nothing here is a call or a right: a word, or a function from what the Conduit answered
 * (or what the person typed) to what the template draws. Which writes are offered is read from what the Conduit says (`may_draw` of an
 * opened board, the rights of `GET /v1/me/rights`); the route still decides every write.
 *
 * What the page says of a moment is the shared package's (`utcStampOf`, the case picker's way of writing one), imported and never written
 * again here. What it calls an item and a link is the React board's rule (`apps/workspace/src/boards/boardModel.ts`, `itemLabel` and
 * `linkLabel`), restated here because that file is the workspace's: `test/govuk/boards.test.ts` BD3 holds the two in step, and moving the
 * rule to the shared package is a later slice's (the slice's report). `apps/pages/scripts/build.mjs` bundles this file with the package, as
 * it does `casesWords.ts`.
 *
 * **The strict reader.** A body is read field by field against the routes' models: `Board` and `BoardOpened`
 * (`packages/schemas/boards.py`), `Node`, `Edge`, `Provenance`, `DrawnAssertion`, `Grading` and `Handling` (`packages/schemas/domain.py`),
 * and the cap's `LimitExceeded` (`services/api/working_set/models.py`). Every field the route sends (`REQUIRED`) must be there, of its type
 * and within the model's own limits (a time written as the Conduit writes one, a grade's parts not empty); a
 * field a model leaves out when unset (`MAY_BE_ABSENT`) may be absent, and is read as strictly when it is there. A body missing one, or
 * with one of another shape, is not a view (`undefined`), said as "could not be read", never as a zero, an empty table or an empty board
 * (rule 2). So is a body that is not the one asked for (a board of another case, or another board), one that names an element twice, one
 * whose `drawn` list and whose elements' assertions disagree, and one with a link whose end is not among the items sent: the page never
 * looks an end up elsewhere. What is nested in a field the page leaves out (an element's audit, its resolution, a source reference, a
 * position) is read only as being of its kind.
 * **The field census.** It is the census of the board's tables, drawn for a reader who may not draw. Drawing (slice GG4d) reads more of
 * `BoardOpened` for a reader who may (`boardView`'s `draw`), and compares `Board.created_by` with `DrawnAssertion.asserted_by` to offer
 * the reader's own items: none of these is written on the page, and BD32 onward prove what each offers. Scenario BD's "Read by drawing,
 * by field name" sentence names them, and the scenario test holds the code to it: `ceiling` is read by nothing of drawing.
 * `CENSUS` names, for each model, the fields the page draws, the fields it reads only to know the body is the one it
 * asked for (`checked`: a change makes the body one the page cannot draw from), and the fields it leaves out; Scenario BD's "Left out, by
 * field name" and "Checked, not drawn" sentences name the same, and `tests/glass_trees/test_govuk_boards_scenario.py` holds them to the
 * models' own fields.
 *
 * **No source is said** (the owner's ruling of 26 November 2026, rule 3). Since GG4b the route sends a drawn item's `source_document`
 * only to a reader who may read the document (ADR-143 Amendment 8), and the source column returns to the page in a later page part. The
 * reader keeps neither a note nor a document: no view holds one, and no table has a column for one.
 *
 * **The picture** (slice GG4e1) is made of the same items and links as the tables, with the board's stored places (`boardPicture.ts`).
 *
 * The views keep every board, item and link the Conduit sent, in the order it sent them: nothing here removes, cuts, sorts or counts
 * (decision 5; rule 3 stays with the Conduit and its adapters, which send only what the reader may see). The one split is of what was sent
 * into the items drawn and the items loaded, by the route's own `drawn` list: each item is in exactly one of the two tables. Plain words,
 * British English.
 */
import { STATUS_WORDS, addsInWords, rightName, startingTicks, utcStampOf } from "@ospreyflow/glass-shared";

import { BOARD_SURFACE_HEIGHT, boardPicture } from "./boardPicture.js";
import type { BoardPicture, Place } from "./boardPicture.js";
import { savedViewOf } from "./caseViewsWords.js";
import { caseBoardsHref, caseHref } from "./casesWords.js";

/** A right as the sentence "You need the right to …" says it (REQ-044): the boards' own rights in their own words, any other by the shared
 * package's name for it. */
const RIGHT_SAID: Readonly<Record<string, string>> = {
  investigate: "investigate",
  draw_on_boards: "draw on boards",
  promote_to_dataset: "promote to a dataset",
};
const rightSaid = (right: string): string => RIGHT_SAID[right] ?? rightName(right).toLowerCase();

/** A type of the model as a sentence says it (REQ-056): `Person` is "person", `BankAccount` and `bank_account` "bank account". */
const typeSaid = (type: string): string =>
  type
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .trim()
    .toLowerCase();

export const BOARDS_WORDS = {
  listTitle: "Whiteboards in this case",
  lede: "The whiteboards of this case you may see: your own, and those shared with the case. Nothing is drawn on this page.",
  caption: "Whiteboards in this case",
  columns: ["Board", "Who can see it", "Drawn items", "Made"],
  // Who can see a board, stated on its own, apart from its name (0.7.5 batch 3, REQ-054).
  shared: "Visible to everyone in the case",
  private: "Visible only to you",
  drawnCount: (n: number): string => (n === 1 ? "1 drawn item" : `${n} drawn items`),
  // The React place's words (`apps/workspace/src/boards/BoardsPlace.tsx`).
  noBoards: "No boards in this case yet.",
  about: "About this board",
  // The picture above a board's tables (slice GG4e1): its accessible name, and what is said in its place past its limit.
  pictureName: "A picture of the board; the same items and links are in the tables below",
  pictureTooLarge: "This board is too large to draw here. Its items and links are all in the tables below.",
  sharedLabel: "Who can see it",
  made: "Made",
  drawnCaption: "Drawn items on this board",
  drawnColumns: ["Item", "Type", "Marking", "Grading", "Watched"],
  drawnNote: "Drawn, not loaded",
  loadedCaption: "Loaded items on this board",
  loadedColumns: ["Item", "Type", "Marking"],
  // The React board's words for a loaded item (`apps/workspace/src/boards/BoardEditor.tsx`).
  loadedNote: "A dataset this case reads: a live reference, not editable here",
  linksCaption: "Links on this board",
  linkColumns: ["Link", "Type", "From", "To", "Drawn or loaded", "Marking", "Grading"],
  drawn: "Drawn, not loaded",
  loaded: "Loaded",
  notGraded: "Not graded: loaded",
  // What is shown, never what is there: an item the reader may not see is in no table and no sentence (rule 3).
  emptyBoard: "No items are shown on this board.",
  nothingDrawn: "No drawn items are shown on this board.",
  nothingLoaded: "No loaded items are shown on this board.",
  noLinks: "No links are shown on this board.",
  withdrawn: (n: number): string => (n === 1 ? "1 item you placed has since been withdrawn." : `${n} items you placed have since been withdrawn.`),
  tooLargeTitle: "This board is too large to show",
  // The React canvas's figure for the cap (`apps/workspace/src/workingset/ViewOverCapDialog.tsx`, `figure`): the reader's own count.
  tooLarge: (wouldBe: number, kind: string, cap: number): string =>
    `Too many to show: ${wouldBe.toLocaleString("en-GB")} ${kind} against a limit of ${cap.toLocaleString("en-GB")}. Nothing of the board is shown.`,
  kinds: { nodes: "items", edges: "links", pairs: "pairs" },
  whatYouCanDo: "The ways on from here",
  optionWords: {
    save_as_view: "Save a smaller view: a view of this case that holds fewer items.",
    filter: "Apply a filter: narrow what you see to some types of item, or to a window of dates.",
    promote_to_batch: "Promote it to a batch job: the work runs on the server, and its result is saved as a view.",
  },
  noPageYet: "None of these has a page in this service yet, and none of them opens this board.",
  unreadableList: "The boards of this case could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  unreadableBoard: "This board could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  // Making, sharing and deleting a board (slice GG4c; the owner's rulings of 26 November 2026). The field's label is the React place's.
  newTitle: "New whiteboard",
  nameLabel: "Board name",
  nameHint: "It is shown in this case's list of boards.",
  makeButton: "Make the board",
  // What a new board starts with (0.7.5 batch 3, REQ-071): a blank board or a saved view's items, one control (radios, or a select past
  // six views: REQ-006). Who can see a new board, said on its own (REQ-054).
  startLegend: "What the board starts with",
  startHint: "A saved view's items are put on the board as loaded items: you draw beside them, and they are not changed.",
  startBlank: "A blank board",
  startFromView: (name: string): string => `The items in the saved view ${name}`,
  noViews: "A new board starts blank: this case has no saved views to start one from.",
  viewsUnread: "The case's saved views could not be read just now, so a new board starts blank.",
  viewGone: "That saved view is no longer one you can see: choose another, or a blank board",
  newVisible: "Only you can see a new board until you share it with the case.",
  errorTitle: "There is a problem",
  errorPrefix: "Error:",
  nameError: "Enter a board name of 1 to 200 characters",
  rightsUnread: "Whether you can make a board here could not be checked just now.",
  cannot: "You cannot make boards in this case",
  // A refusal for want of a right or a level (0.7.5 batch 3, REQ-044): what is needed, in words, and whom to ask. Never the right's code.
  cannotSee: "You cannot see this case's boards",
  cannotPromote: "You cannot promote from this board",
  needsRight: (right: string): string => `You need the right to ${rightSaid(right)}. Ask an administrator to give it to you.`,
  needsRightToMake: (right: string): string => `To make a board here, you need the right to ${rightSaid(right)}. Ask an administrator to give it to you.`,
  needsEditor: "You need the Editor level on this case. Ask the case's Author to give it to you.",
  shareTitle: "Share this board",
  // What the route says of a share (`share_board`); there is no unshare route, so the page says it cannot be undone.
  shareSentence: "Everyone on the case can then see this board, and what is on it at their own level. Sharing cannot be undone.",
  shareButton: "Share with the case",
  deleteLink: "Delete this board",
  confirmTitle: "Delete this board?",
  confirmNamed: (name: string): string => `The board: ${name}`,
  confirmStays: "What was drawn on it stays in the case.",
  confirmButton: "Delete board",
  cancel: "Cancel and go back to the board",
  bannerTitle: "Success",
  deleted: "The board was deleted. What was drawn on it stays in the case.",
  toCase: "Back to this case",
  toBoards: "Back to this case's boards",
  back: "Back to Home",
  // Drawing on a board by form (slice GG4d; every proposal (a) of its draft). The fields' words are the React editor's
  // (`apps/workspace/src/boards/BoardEditor.tsx`: "Handling marking", "Grading (5x5x5)", "Source note", "Add to board", "Save the change").
  drawTitle: "Draw on this board",
  addItem: "Add an item",
  drawLink: "Draw a link",
  yourItems: "Your drawn items",
  change: "Change",
  withdraw: "Withdraw",
  chooseTypeTitle: "Add an item to this board",
  chooseTypeLede: "Choose what kind of item it is: the kinds are this case's model's.",
  // REQ-042 (0.7.5 batch 3; awaiting research, RSQ-05): no page of this service proposes a type, so who keeps the types and how to ask.
  anotherType: "Need another type? The types come from this case's dataset model, which a Data Engineer looks after. Ask a Data Engineer on your team to add the type you need. Until then, choose the nearest type and say what it is in its name and source note.",
  anotherTypeLink: "Who the Data Engineer is, in Help",
  anotherTypeHref: "/help#help-roles",
  newItemTitle: (type: string): string => `New ${type}`,
  // The naming question fits the type (REQ-056): "The person's name", never "What you call it".
  labelLabel: (type: string): string => `The ${typeSaid(type)}'s name`,
  needsTypedLabel: (type: string): string => `Enter the ${typeSaid(type)}'s name, in 1 to 200 characters`,
  markingLegend: "Handling marking",
  gradingLegend: (scheme: string): string => `Grading (${scheme})`,
  gradeParts: { source: "Source", intelligence: "Intelligence", handling: "Handling" },
  chooseGrade: "Choose",
  noteLabel: "Source note",
  noteHint: "Where this comes from, for whoever reads it next.",
  keepNoteHint: "Where this comes from. Leave it empty to keep the note it has.",
  addButton: "Add to board",
  linkTitle: "Draw a link",
  linkTypeLabel: "Type of link",
  linkFromLabel: "From",
  linkToLabel: "To",
  linkLabelLabel: "What the link says",
  linkButton: "Draw the link",
  changeTitle: (label: string): string => `Change ${label}`,
  changeButton: "Save the change",
  withdrawTitle: (label: string): string => `Withdraw ${label}?`,
  withdrawGoes: "Links and pictures drawn to it are withdrawn with it. Nothing is deleted.",
  withdrawButton: "Withdraw it",
  toBoard: "Cancel and go back to the board",
  cannotDraw: "You cannot draw on this board",
  added: (label: string): string => `${label} added to the board, with a watch for it.`,
  linked: (label: string): string => `${label} drawn.`,
  changedSaid: (label: string): string => `${label} changed.`,
  // FE3 (R94): the board made easier to draw on. Arrange's form and what it says once done; the words a script shows above the board; the
  // drop's form, the picture page's own fields under a heading the script names.
  arrangeLabel: "Arrange",
  arrangeTopLabel: "Item at the top, for Hierarchy",
  arrangeButton: "Arrange",
  arranged: (said: string): string => `The board is arranged: ${said}.`,
  // The prototype's tool-row line (`final/board.html`), as far as the build does it: a picture, not any file (the owner's ruling (c) of
  // 6 December); Ctrl+Z and Delete as ruled ((a) and (b)). The FE3 review's S5.
  boardHint:
    'Arrange with "Hierarchy" after choosing an item to put it at the top · Double-click to add an item · drag from the ● on an item to link it · drop a picture on one of your own items to attach it · N adds, Ctrl+Z undoes, Delete removes',
  // The owner's ruling (a) of 6 December: one step undone, the last Arrange or the last Add, said before and after.
  undoButton: "Undo",
  undoArrange: (said: string): string => `Undo puts the board back as it was before ${said}.`,
  undoAdd: (label: string): string => `Undo withdraws ${label}, which you have just added.`,
  undoneArrange: (said: string): string => `Undone: the board is back as it was before ${said}.`,
  undoneAdd: (label: string): string => `Undone: ${label} is withdrawn.`,
  nothingToUndo: "There is nothing to undo.",
  dropTitle: "Attach a picture",
  dropButton: "Attach the picture",
  /** The React editor's sentence (`BoardEditor.tsx`, `withdraw`): what the route's `Withdrawn` names, the links this board showed by name and
   * any other as "on another board", and its picture; nothing of what the reader may not see, which the route never names. */
  withdrawnSaid: (label: string, here: string[], elsewhere: number, picture: boolean): string => {
    const count = here.length + elsewhere;
    const named = [...here, ...(elsewhere ? [`${elsewhere} on another board`] : [])].join(", ");
    const links = count ? `, with ${count} link${count === 1 ? "" : "s"} drawn to it (${named})` : "";
    return `${label} withdrawn${links}${picture ? " and its picture" : ""}. It is kept in the audit.`;
  },
  // The page's own checks, before anything is sent (BD36).
  needsLabel: "Say what you call it, in 1 to 200 characters",
  needsLinkLabel: "Say what the link says, in 1 to 200 characters",
  needsNote: "Give a source note: where this comes from.",
  noteTooLong: "Keep the source note to 2,000 characters",
  needsMarking: "Choose a handling marking",
  needsGrade: "Choose a grade for each of source, intelligence and handling",
  needsProperty: (type: string, names: string[]): string => `A ${type} needs its ${names.map((n) => n.replaceAll("_", " ")).join(" and ")}.`,
  needsLinkType: "Choose a type of link",
  needsEnds: "Choose an item at each end of the link",
  nothingChanged: "Change something, or go back to the board",
  // The route's refusals, each in the page's own words (BD37). The deployment's highest marking is never named (the owner's ruling of
  // 27 November 2026 on GG4f3's question 8b), and no other marking is named either.
  refusals: {
    not_in_the_model: "That type is not in this case's model",
    not_a_property: "One of its details is not one that type of item takes, or is not of the right kind",
    not_a_marking: "Choose a handling marking from the list",
    above_the_deployments_highest_marking: "You cannot mark it above the highest marking this deployment holds",
    above_the_ceiling: "You cannot mark it higher than this case may hold",
    above_your_clearance: "You cannot mark it higher than your own clearance",
    grading_scheme: "Grade it in this deployment's grading scheme",
    no_such_document: "That document is not one this case holds",
    no_source: "Give a source note: where this comes from.",
    same_item: "A link joins two different items: choose another item at one end",
    ends_not_on_the_board: "Both ends of a link must be items shown on this board",
    wrong_ends: "That type of link cannot join these two kinds of item",
    already_drawn: "A link of that type is already drawn between these two items",
    marking_never_lowered: "A drawn item's marking is never lowered: to mark it lower, withdraw it and draw it again",
    link_marking_kept: "A drawn link's marking is not changed: withdraw it and draw it again",
    promoted: "This item has been promoted into a dataset: it is changed only by reverting its promotion",
    drawing_merged: "This drawing has been merged into a dataset: it is kept read-only",
  } as Readonly<Record<string, string>>,
  refusedOther: "The board could not take that. Nothing was changed.",
  // The drawn watches and the matches (slice GG4f1; the owner's standing (a) on GG4f1's draft). The panel's words are the React editor's
  // (`BoardEditor.tsx`: "looks like", "Same:", "Not the same:", "More looked alike…", "Nothing drawn here…", "A suggestion does nothing…").
  watchedYours: "Yes: you are alerted when a load looks like it",
  watchedYes: "Yes",
  watchesUnread: "Whether items are watched could not be read just now.",
  // REQ-055 (0.7.5 batch 3): what "loaded" means, and that each is a suggestion, not a match, until someone decides.
  matchesTitle: "Suggested matches in the case's data",
  matchesLede: "Each is a suggestion, not a match: a drawn item on this board that may be the same as an item loaded into this case's data from its sources. Nothing changes until you decide.",
  looksLike: (drawn: string, loaded: string, why: string, score: number): string => `${drawn} may be the same as ${loaded}, an item in the case's data (${why.replaceAll("_", " ")}, ${Math.round(score * 100)}%)`,
  suggested: "Suggested, not yet decided",
  sameLink: (drawn: string, loaded: string): string => `Same: ${drawn} is ${loaded}`,
  differentLink: (drawn: string, loaded: string): string => `Not the same: ${drawn} and ${loaded}`,
  moreAlike: "More drawn items may match than are shown here.",
  noneAlike: "No drawn item on this board looks like an item already in the case's data.",
  doesNothing: "A suggestion does nothing by itself. Same keeps a link in this case; nothing is merged.",
  matchesUnread: "The suggestions could not be read just now.",
  sameTitle: (drawn: string, loaded: string): string => `${drawn} is ${loaded}?`,
  differentTitle: (drawn: string, loaded: string): string => `${drawn} and ${loaded} are not the same?`,
  sameSays: (drawn: string, loaded: string): string => `${drawn} is ${loaded}: this keeps a link in this case. Nothing is merged and neither item is changed. It cannot be undone here; withdrawing the drawn item takes it with it.`,
  differentSays: (drawn: string, loaded: string): string => `${drawn} and ${loaded} are not the same: this keeps that in this case. Nothing is merged and neither item is changed. It cannot be undone here; withdrawing the drawn item takes it with it.`,
  sameButton: "Yes, they are the same",
  differentButton: "Yes, keep them apart",
  keptSame: (drawn: string, loaded: string): string => `Kept: ${drawn} is ${loaded}. Nothing is merged.`,
  keptApart: (drawn: string, loaded: string): string => `Kept apart: ${drawn} and ${loaded} are not the same.`,
  // A decision's marking refused (question 10 (a)): no marking named, the deployment's highest least of all (the GG4f3 Q8b ruling).
  // A drawn item's picture (slice GG4f2; the owner's standing (a) on GG4f2's draft). The size's words are the route's own (`app.py`).
  pictureAction: "Picture",
  pictureTitle: (label: string): string => `A picture of ${label}`,
  uploadTitle: "Upload a picture",
  fileLabel: "The picture's file",
  fileHint: "A PNG, JPEG, WebP or GIF.",
  uploadButton: "Upload the picture",
  chooseTitle: "Or choose one of this board's pictures",
  chooseLegend: "The board's pictures",
  chooseMarked: "It is marked at least as the picture already is.",
  chooseButton: "Use this picture",
  noImages: "No pictures on this board to choose from.",
  pictureAdded: (label: string): string => `Picture added to ${label}.`,
  needsFile: "Choose a picture to upload",
  needsImage: "Choose one of the board's pictures",
  notAPicture: "That file is not a picture: choose a PNG, JPEG, WebP or GIF.",
  notOnePicture: "That is not one of this board's pictures",
  fileTooLarge: "That file is larger than the upload limit.",
  oneFile: "Upload one picture at a time.",
  noPictureForType: (type: string): string => `A ${type} cannot have a picture of its own`,
  noStore: "Pictures cannot be stored here.",
  picturesTitle: "Pictures on this board",
  pictureAlt: (label: string): string => `Picture of ${label}`,
  picturesUnread: "The pictures could not be read just now.",
  uploadRefusedTitle: "The picture was not added",
  // Promotion (slice GG4f3; the owner's standing (a) on GG4f3's draft). The React sheet's words (`PromoteSheet.tsx`, `BoardEditor.tsx`);
  // the statuses and what went are the shared package's (`STATUS_WORDS`, `addsInWords`), never written again here.
  promoteLink: "Promote…",
  promoteTitle: (dataset: string): string => `Promote into ${dataset}`,
  theDataset: "the dataset",
  promoteInto: (dataset: string, author: boolean): string => `Into ${dataset}: ${author ? "you promote it." : "a second person reviews it first."}`,
  whatGoes: "What goes",
  kindWords: { node: "Item", link: "Link", picture: "Picture", match: "Match decision" } as Readonly<Record<string, string>>,
  cannotGo: (problems: string[]): string => `Cannot go: ${problems.join(" ")}`,
  goesWithItems: "Goes with its items",
  checksTitle: "The checks",
  passed: "Passed",
  notPassed: "Not passed",
  warning: "Warning",
  sameGoes: "A Same that goes into the dataset is read by every case that reads it.",
  nothingWaiting: "Nothing here is waiting to be promoted.",
  promoteButton: "Promote",
  reviewButton: "Send for review",
  tooManyTicked: (n: number): string => `You can promote up to 500 items at once. Untick some and promote the rest after. (${n} ticked)`,
  noneTicked: "Tick at least one item to promote",
  promotedInto: (dataset: string): string => `Promoted into ${dataset}.`,
  sentForReview: (dataset: string): string => `Sent for review into ${dataset}.`,
  whatWent: (adds: string): string => `What went: ${adds}.`,
  leftOutTitle: "Left out, and why",
  promotionsTitle: "Promotions from this board",
  promotionsColumns: ["Promotion", "Status", "Into", "Proposed"],
  noPromotions: "Nothing has been promoted from this board yet.",
  promotionsUnread: "The promotions from this board could not be read just now.",
  promotedUnread: "The promotion was sent. What went could not be read just now: see Promotions from this board.",
  deploymentHighest: "above the highest marking this deployment holds",
  writeAboveDeployment: "This would write something marked above the highest marking this deployment holds, so nothing was written.",
  decisionRefusals: {
    above_your_clearance: "These two together are marked higher than you may mark a link",
    above_the_ceiling: "These two together are marked higher than this case may hold",
    above_the_deployments_highest_marking: "These two together are marked above the highest marking this deployment holds",
  } as Readonly<Record<string, string>>,
} as const;


/** Each model the page reads: the fields it draws, the fields it only checks, and the fields it leaves out (Scenario BD names the same). */
export const CENSUS = {
  Board: { drawn: ["id", "name", "created_at", "shared", "drawn"], checked: ["case_id"], left: ["created_by", "start"] },
  BoardOpened: { drawn: ["board", "nodes", "edges", "layout", "missing", "may_draw", "may_promote"], checked: ["drawn"], left: ["items", "node_types", "link_types", "markings", "ceiling", "grading_scheme", "grading_grades"] },
  Node: { drawn: ["type", "properties", "provenance", "handling"], checked: ["id"], left: ["resolution", "audit", "datasets"] },
  Edge: { drawn: ["type", "source", "target", "provenance", "handling"], checked: ["id"], left: ["properties", "interval", "occurrences", "weight", "weight_components", "basis", "audit", "datasets"] },
  Provenance: { drawn: ["drawn"], checked: [], left: ["state", "sources", "sources_withheld", "extracted_by", "extraction_confidence", "first_seen", "last_confirmed", "confirmed_by", "gazetteer"] },
  DrawnAssertion: { drawn: ["label", "grading"], checked: ["provenance_class"], left: ["item_id", "asserted_by", "board_id", "case_id", "original_grading", "source_note", "source_document", "icon"] },
  Grading: { drawn: ["scheme", "source", "intelligence", "handling"], checked: [], left: [] },
  Handling: { drawn: ["classification"], checked: [], left: ["handling_code", "action_code", "sanitisation_code", "originator", "owning_unit", "review_date", "legal_basis"] },
  LimitExceeded: { drawn: ["cap_kind", "cap", "would_be", "options"], checked: ["error"], left: [] },
} as const;

// Each named as `Model.field`: a bare name would take in every model's field of that name (`Board.drawn` is a count, always sent, where
// `Provenance.drawn` may be absent), which BD11's count of the required fields found.
/** A field of a model that is never on the wire (`exclude=True`): the reader does not ask for it. */
export const NOT_SENT: readonly string[] = ["Edge.weight_components"];
/** A field a model leaves out of what it sends when it is unset (its `model_serializer` pops it): the reader does not require it. */
export const MAY_BE_ABSENT: readonly string[] = ["Provenance.drawn", "Provenance.gazetteer"];

type Model = keyof typeof CENSUS;

/** Every field each model always sends: the strict reader asks for each one. */
export const REQUIRED = Object.fromEntries(
  Object.entries(CENSUS).map(([model, { drawn, checked, left }]) => [
    model,
    [...drawn, ...checked, ...left].filter((field) => !NOT_SENT.includes(`${model}.${field}`) && !MAY_BE_ABSENT.includes(`${model}.${field}`)),
  ]),
) as Record<Model, string[]>;

// The values each closed field may take: the models' own (`BoardStart`, `ProvenanceState`, `LimitOption`, and the `Literal`s of
// `Edge.basis`, `LimitExceeded.cap_kind` and `DrawnAssertion.provenance_class`), which `tests/glass_trees/test_govuk_boards_scenario.py`
// holds these lists to, so a value added to a model fails that test, not a reader's page.
export const STARTS = ["blank", "view", "selection"] as const;
export const STATES: readonly string[] = ["asserted", "inferred", "unresolved"];
export const OPTIONS = ["save_as_view", "filter", "promote_to_batch"] as const;
export const BASES: readonly string[] = ["direct", "probabilistic"];
export const CAP_KINDS = ["nodes", "edges", "pairs"] as const;
export const CLASSES: readonly string[] = ["analyst_drawn"];

type Option = (typeof OPTIONS)[number];
type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isFilled = (value: unknown): value is string => isText(value) && value.length > 0;
const isTextOrNull = (value: unknown): boolean => value === null || isText(value);
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && (value as unknown[]).every(isText);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isNumberOrNull = (value: unknown): boolean => value === null || isNumber(value);
/** A moment as the Conduit writes one (ISO 8601 with a time), which `utcStampOf` can draw; a bare number or year is not one. */
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/;
const isTime = (value: unknown): value is string => isText(value) && MOMENT.test(value) && !Number.isNaN(new Date(value).getTime());
const isTimeOrNull = (value: unknown): boolean => value === null || isTime(value);
const isDateOrNull = (value: unknown): boolean => value === null || (isText(value) && /^\d{4}-\d{2}-\d{2}$/.test(value));
const isObjectOrNull = (value: unknown): boolean => value === null || isObject(value);
const isTextMap = (value: unknown): boolean => isObject(value) && Object.values(value).every(isText);
const isObjects = (value: unknown): boolean => Array.isArray(value) && (value as unknown[]).every(isObject);
const distinct = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;

// Each field is checked for its type, and `undefined` is no required field's type, so a missing field is refused by the same check as a
// wrong one (GR1a found a separate presence check could not fail on its own). `test/govuk/boards.test.ts` BD11 removes each field of
// `REQUIRED` in turn, and gives each a wrong shape.

/** The address of a case's boards, and of one board: one page with the case and the board in its query (`pages.ts`: a plain path). */
export const boardsHref = caseBoardsHref;
export const boardHref = (caseId: string, boardId: string): string => `${caseBoardsHref(caseId)}&board=${encodeURIComponent(boardId)}`;
/** The page that asks before a board is deleted: the board's address and one value more. */
export const confirmHref = (caseId: string, boardId: string): string => `${boardHref(caseId, boardId)}&delete=confirm`;

// ------------------------------------------------------------------------------------------------ the models, read strictly

interface Grade {
  scheme: string;
  source: string;
  intelligence: string;
  handling: string;
}

function gradingOf(body: unknown): Grade | undefined {
  if (!isObject(body)) return undefined;
  const { scheme, source, intelligence, handling } = body;
  if (!isFilled(scheme) || !isFilled(source) || !isFilled(intelligence) || !isFilled(handling)) return undefined;
  return { scheme, source, intelligence, handling };
}

/** What the page keeps of an assertion: its label, its grade, and who asserted it (compared, never shown: BD32). Its source is checked and
 * not kept. */
export interface Assertion {
  label: string;
  grading: Grade;
  assertedBy: string;
}

function assertionOf(body: unknown): Assertion | undefined {
  if (!isObject(body)) return undefined;
  const { provenance_class, item_id, asserted_by, board_id, case_id, label, grading, original_grading, source_note, source_document, icon } = body;
  if (!CLASSES.includes(provenance_class as string) || !isText(item_id) || !isText(asserted_by) || !isText(board_id) || !isText(case_id)) return undefined;
  const grade = gradingOf(grading);
  if (!isFilled(label) || grade === undefined || !(original_grading === null || gradingOf(original_grading) !== undefined)) return undefined;
  if (!isTextOrNull(source_note) || !isTextOrNull(source_document) || !isTextOrNull(icon)) return undefined;
  // Either may be empty, or both: the Conduit sends a drawn item without a cited document to a reader who may not read it, and an item
  // drawn with a document and no note then has neither (ADR-143 Amendment 8 item 8).
  return { label, grading: grade, assertedBy: asserted_by };
}

/** A provenance, with its assertion when it carries one; `undefined` when it is not one. */
function provenanceOf(body: unknown): { drawn: Assertion | undefined } | undefined {
  if (!isObject(body)) return undefined;
  const { state, sources, sources_withheld, extracted_by, extraction_confidence, first_seen, last_confirmed, confirmed_by } = body;
  if (!STATES.includes(state as string) || !isObjects(sources) || typeof sources_withheld !== "boolean") return undefined;
  if (!isTextOrNull(extracted_by) || !isNumberOrNull(extraction_confidence) || !isTime(first_seen) || !isTimeOrNull(last_confirmed)) return undefined;
  if (!isTextOrNull(confirmed_by)) return undefined;
  // Left out of what is sent when unset (`Provenance._leave_out_undrawn`), and read as strictly when there.
  if ("gazetteer" in body && !isTextOrNull(body["gazetteer"])) return undefined;
  if (!("drawn" in body) || body["drawn"] === null) return { drawn: undefined };
  const drawn = assertionOf(body["drawn"]);
  return drawn === undefined ? undefined : { drawn };
}

/** A handling, said by its classification (the React board's marking); `undefined` when it is not one. */
function markingOf(body: unknown): string | undefined {
  if (!isObject(body)) return undefined;
  const { classification, handling_code, action_code, sanitisation_code, originator, owning_unit, review_date, legal_basis } = body;
  if (!isFilled(classification) || !isText(handling_code) || !isTextOrNull(action_code) || !isTextOrNull(sanitisation_code)) return undefined;
  if (!isText(originator) || !isText(owning_unit) || !isDateOrNull(review_date) || !isTextOrNull(legal_basis)) return undefined;
  return classification;
}

export interface Element {
  id: string;
  type: string;
  marking: string;
  drawn: Assertion | undefined;
}

export interface NodeRead extends Element {
  properties: Json;
}

function nodeOf(body: unknown): NodeRead | undefined {
  if (!isObject(body)) return undefined;
  const { id, type, properties, provenance, handling, resolution, audit, datasets } = body;
  if (!isFilled(id) || !isFilled(type) || !isObject(properties) || !isObject(resolution) || !isObject(audit) || !isTexts(datasets)) return undefined;
  const read = provenanceOf(provenance);
  const marking = markingOf(handling);
  if (read === undefined || marking === undefined) return undefined;
  return { id, type, properties, marking, drawn: read.drawn };
}

export interface EdgeRead extends Element {
  source: string;
  target: string;
}

function edgeOf(body: unknown): EdgeRead | undefined {
  if (!isObject(body)) return undefined;
  const { id, type, source, target, properties, interval, occurrences, weight, basis, provenance, handling, audit, datasets } = body;
  if (!isFilled(id) || !isFilled(type) || !isText(source) || !isText(target) || !isObject(properties) || !isObjectOrNull(interval)) return undefined;
  if (!isCount(occurrences) || !isNumber(weight) || !(basis === null || BASES.includes(basis as string)) || !isObject(audit) || !isTexts(datasets)) return undefined;
  const read = provenanceOf(provenance);
  const marking = markingOf(handling);
  if (read === undefined || marking === undefined) return undefined;
  return { id, type, source, target, marking, drawn: read.drawn };
}

interface BoardRead {
  id: string;
  name: string;
  createdBy: string;
  created_at: string;
  shared: boolean;
  drawn: number;
}

/** The board's stored places, by node id, which the picture draws: each a pair of numbers; `undefined` when the body is not such a map. */
function storedPlacesOf(body: unknown): Record<string, Place> | undefined {
  if (!isObject(body)) return undefined;
  const places: [string, Place][] = [];
  for (const [id, value] of Object.entries(body)) {
    if (!isObject(value)) return undefined;
    const { x, y } = value;
    if (!isNumber(x) || !isNumber(y)) return undefined;
    places.push([id, { x, y }]);
  }
  return Object.fromEntries(places);
}

/** A board as listed, of the case asked for; `undefined` when it is not one. */
function boardOf(body: unknown, caseId: string): BoardRead | undefined {
  if (!isObject(body)) return undefined;
  const { id, case_id, name, created_by, created_at, shared, drawn, start } = body;
  if (!isFilled(id) || case_id !== caseId || !isFilled(name) || !isText(created_by) || !isTime(created_at)) return undefined;
  if (typeof shared !== "boolean" || !isCount(drawn) || !STARTS.some((known) => known === start)) return undefined;
  return { id, name, createdBy: created_by, created_at, shared, drawn };
}

/** Each element of a list read by `read`, in the order sent; `undefined` when the body is not such a list. */
function each<T>(body: unknown, read: (row: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: T[] = [];
  for (const row of body as unknown[]) {
    const one = read(row);
    if (one === undefined) return undefined;
    out.push(one);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ the views

const NAME_KEYS = ["name", "family_name", "value_normalised", "account_number", "title"] as const;

/** What the board calls an item: a drawn one by the analyst's own label, a loaded one by its name (the React board's rule). */
export function itemLabel(node: NodeRead): string {
  if (node.drawn) return node.drawn.label;
  for (const key of NAME_KEYS) {
    const value = node.properties[key];
    if (typeof value === "string" && value.trim()) {
      const given = node.properties["given_names"];
      if (key === "family_name" && typeof given === "string" && given.trim()) return `${given} ${value}`;
      return value;
    }
  }
  return `Unnamed ${node.type}`;
}

/** A node as the Conduit sends it (`Node`), read as strictly as a board's: the assessment page (slice AE1) reads a saved view's nodes by it. */
export const readNode = (body: unknown): NodeRead | undefined => nodeOf(body);
/** A link as the Conduit sends it (`Edge`), read as strictly as a board's: the assessment page's export (slice AE2) reads a saved view's links
 * by it. */
export const readEdge = (body: unknown): EdgeRead | undefined => edgeOf(body);

/** What the board calls a link: a drawn one by its label, a loaded one by its type in words (the React board's rule). */
function linkLabel(edge: EdgeRead): string {
  if (edge.drawn) return edge.drawn.label;
  if (edge.type === "SAME_AS") return "same as";
  if (edge.type === "NOT_SAME_AS") return "not the same as";
  return edge.type.toLowerCase().replaceAll("_", " ");
}

/** A grade as the React board writes it: source, intelligence and handling, then the scheme. */
const gradeSaid = (g: Grade): string => `${g.source}${g.intelligence}${g.handling} (${g.scheme})`;

export interface BoardRow {
  href: string;
  name: string;
  shared: string;
  drawn: string;
  made: string;
}

export type ListView = { kind: "empty"; toCase: string } | { kind: "table"; rows: BoardRow[]; toCase: string };

/** A case's boards as the page draws them, or `undefined` when the body is not the route's for this case (said as a failure). */
export function listView(caseId: string, body: unknown): ListView | undefined {
  const boards = each(body, (row) => boardOf(row, caseId));
  if (boards === undefined || !distinct(boards.map((b) => b.id))) return undefined;
  const toCase = caseHref(caseId);
  if (boards.length === 0) return { kind: "empty", toCase };
  return {
    kind: "table",
    toCase,
    rows: boards.map((b) => ({
      href: boardHref(caseId, b.id),
      name: b.name,
      shared: b.shared ? BOARDS_WORDS.shared : BOARDS_WORDS.private,
      drawn: BOARDS_WORDS.drawnCount(b.drawn),
      made: utcStampOf(b.created_at),
    })),
  };
}

/** A row of the drawn table or the links table: its row header, then its other cells in the order of the table's columns
 * (`BOARDS_WORDS.drawnColumns`, `linkColumns`). What a row holds is decided here alone; the template writes each cell it is given. */
export interface DrawnRow {
  /** The element's id, which the page never writes: the Watched column is matched on it (slice GG4f1). */
  id: string;
  label: string;
  cells: string[];
}

export interface LoadedRow {
  label: string;
  type: string;
  marking: string;
}

export interface LinkRow {
  label: string;
  cells: string[];
}

export interface BoardView {
  kind: "board";
  name: string;
  shared: string;
  made: string;
  /** The route's `missing`, in words, when it sends more than zero (to the board's creator alone); otherwise `undefined`. */
  withdrawn: string | undefined;
  empty: boolean;
  /** The board as a picture above its tables (`boardPicture.ts`); `undefined` when it has no item to draw. */
  picture: BoardPicture | undefined;
  drawn: DrawnRow[];
  loaded: LoadedRow[];
  links: LinkRow[];
  /** What the reader may do to the board, when the route says they may draw on it (`may_draw`); otherwise `undefined`, and the page
   * draws no control. `share` only while it is not shared: there is no unshare route. */
  own: { here: string; confirm: string; share: boolean } | undefined;
  /** *Promote…*'s page, when the route says the reader may promote from the board (`may_promote`, slice GG4f3). */
  promoteHref: string | undefined;
  /** What may be drawn on it, when the route says the reader may draw on it (`may_draw`); otherwise `undefined` (slice GG4d). */
  draw: DrawView | undefined;
  /** The classification of every item and link the page draws (the drawn, the loaded and the links), for the marking strip (slice SB2):
   * never the route's own `markings` list, which can name what this reader was not sent. */
  markings: string[];
  /** Each drawn item the board shows, by its id, with its label: what a suggestion's drawn end is called (slice GG4f1). */
  labels: Record<string, string>;
  /** Set when the Watched column could not be filled (slice GG4f1). */
  watchesUnread?: boolean;
  /** Each drawn item the board shows, in the order sent, with its id (slice GG4f2): which of them a picture is shown for. */
  drawnOrder: string[];
  /** The board module's data (slice GG4e2), only when the reader may draw on it and it is drawn as a picture: each item's id and centre
   * in the picture's order (the picture itself holds no id), the links by their ends' places in that order, the surface, and GG4d's
   * link form. It is the page's data block, never text. */
  module: BoardModuleData | undefined;
  /** Arrange's form (FE3, R94): offered with the module, on a board of two items or more; each item's name, in the picture's order. */
  arrange: { tops: string[] } | undefined;
}

export interface BoardModuleData {
  page: "board";
  case: string;
  board: string;
  surface: { width: number; height: number };
  /** Each item's id and centre; `picture` when it is one of the reader's own drawn items, which a dropped file may be the picture of (FE3),
   * and, for those alone, `withdraw`, its Withdraw page, which the Delete key opens (the owner's ruling (b) of 6 December). */
  items: { id: string; x: number; y: number; picture: boolean; withdraw: string | null }[];
  links: { from: number; to: number }[];
  linkForm: string | null;
  /** GG4d's choice of type, where a double-click on the board adds an item, the place it chose added to it (FE3, R94). */
  addForm: string;
}

/** A grade's parts, each the values the deployment's scheme allows (`grading_grades`), or `undefined` when the route sent none it can read. */
export interface GradeParts {
  scheme: string;
  source: string[];
  intelligence: string[];
  handling: string[];
}

/** One of the reader's own drawn items (BD32): offered its change and its withdrawal. Its ids go only into the two links' query. */
export interface OwnItem {
  /** The item's picture page (slice GG4f2). */
  pictureHref: string;
  itemId: string;
  elementId: string;
  label: string;
  type: string;
  marking: string;
  grading: Grade;
  changeHref: string;
  withdrawHref: string;
}

export interface Position {
  x: number;
  y: number;
}

/** What drawing on the board is drawn from (slice GG4d): the board's own lists, never one the page makes. */
export interface DrawView {
  here: string;
  addHref: string;
  /** "Draw a link", offered when the board shows two items or more. */
  linkHref: string | undefined;
  mine: OwnItem[];
  nodeTypes: string[];
  linkTypes: string[];
  markings: string[];
  grades: GradeParts | undefined;
  /** The places the board's layout holds, for the next free one. */
  taken: Position[];
  /** The items the board shows, by their names, for a link's ends; each id goes only into an option's value. */
  ends: { id: string; label: string }[];
  /** Each link the board shows, by its id, with its name: what a withdrawal's banner names. */
  linkNames: Record<string, string>;
  /** The board's own image Documents, by their names (slice GG4f2): what a picture is chosen from, as the React editor chooses one. */
  images: { id: string; label: string }[];
  /** Each item the board shows, by its id, with its type: what a picture's refusal for its type says (slice GG4f2). */
  types: Record<string, string>;
}

/** The deployment's grades as the route sends them (`GradingSchemeAnswer`), or `undefined` when they are not that. */
function gradesOf(body: unknown, scheme: string): GradeParts | undefined {
  if (!isObject(body)) return undefined;
  const parts = [body["source"], body["intelligence"], body["handling"]];
  if (body["scheme"] !== scheme || !parts.every((part) => isTexts(part) && part.length > 0 && part.every(isFilled))) return undefined;
  const [source, intelligence, handling] = parts as [string[], string[], string[]];
  return { scheme, source, intelligence, handling };
}

/** The places a layout holds, read as numbers; anything else is no place. */
function placesOf(layout: Json): Position[] {
  return Object.values(layout).flatMap((at) => (isObject(at) && isNumber(at["x"]) && isNumber(at["y"]) ? [{ x: at["x"], y: at["y"] }] : []));
}

const round = (n: number): number => Math.round(n * 1000) / 1000;

/** The first free place of a plain grid (BD35): seven across from 0.15 by 0.12 and five down from 0.15 by 0.18, then the same grid set half a
 * step in; a place is free when no place the layout holds is within a step of it. Every grid full: the middle. */
export function nextPlace(taken: readonly Position[]): Position {
  const free = (x: number, y: number): boolean => taken.every((at) => Math.abs(at.x - x) >= 0.06 || Math.abs(at.y - y) >= 0.09);
  for (const offset of [0, 0.06]) {
    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 7; col += 1) {
        const x = round(0.15 + 0.12 * col + offset);
        const y = round(0.15 + 0.18 * row + offset * 1.5);
        if (x <= 0.95 && y <= 0.95 && free(x, y)) return { x, y };
      }
    }
  }
  return { x: 0.5, y: 0.5 };
}

/** A place posted back by the add form, or `undefined` when it is not two numbers from 0 to 1. */
export function placeOf(x: string | undefined, y: string | undefined): Position | undefined {
  const read = (v: string | undefined): number | undefined => (v !== undefined && /^(?:0|1|0\.\d{1,6}|1\.0{1,6})$/.test(v) ? Number(v) : undefined);
  const px = read(x);
  const py = read(y);
  return px === undefined || py === undefined ? undefined : { x: px, y: py };
}

export const addHref = (caseId: string, boardId: string): string => `${boardHref(caseId, boardId)}&add=item`;
export const addTypeHref = (caseId: string, boardId: string, type: string): string => `${addHref(caseId, boardId)}&type=${encodeURIComponent(type)}`;
export const linkHref = (caseId: string, boardId: string): string => `${boardHref(caseId, boardId)}&add=link`;
export const changeHref = (caseId: string, boardId: string, itemId: string): string => `${boardHref(caseId, boardId)}&change=${encodeURIComponent(itemId)}`;
export const withdrawHref = (caseId: string, boardId: string, itemId: string): string => `${boardHref(caseId, boardId)}&withdraw=${encodeURIComponent(itemId)}`;

/** One board as the page draws it, or `undefined` when the body is not the route's for this case and board, names an element twice, its
 * `drawn` list and its elements' assertions disagree, or a link's end is not among the items sent (said as a failure, never in part). */
export function boardView(caseId: string, boardId: string, body: unknown): BoardView | undefined {
  if (!isObject(body)) return undefined;
  const { board, nodes, edges, drawn, items, layout, missing, node_types, link_types, markings, ceiling, grading_scheme, grading_grades, may_draw, may_promote } = body;
  const read = boardOf(board, caseId);
  const nodesRead = each(nodes, nodeOf);
  const edgesRead = each(edges, edgeOf);
  if (read === undefined || read.id !== boardId || nodesRead === undefined || edgesRead === undefined || !isTexts(drawn) || !isCount(missing)) return undefined;
  const places = storedPlacesOf(layout);
  if (!isTextMap(items) || places === undefined || !isTexts(node_types) || !isTexts(link_types) || !isTexts(markings)) return undefined;
  if (!isTextOrNull(ceiling) || !isText(grading_scheme) || !isObjectOrNull(grading_grades) || typeof may_draw !== "boolean" || typeof may_promote !== "boolean") return undefined;
  const elementIds = [...nodesRead, ...edgesRead].map((element) => element.id);
  if (!distinct(elementIds) || !distinct(drawn)) return undefined;
  const drawnIds = new Set(drawn);
  // The route names as drawn exactly the elements that carry an assertion: a body where the two disagree is not one it sends.
  for (const element of [...nodesRead, ...edgesRead]) if (drawnIds.has(element.id) !== (element.drawn !== undefined)) return undefined;
  for (const id of drawn) if (!elementIds.includes(id)) return undefined;
  const byId = new Map(nodesRead.map((node) => [node.id, node]));
  const itemIds = items as Record<string, string>;
  const links: LinkRow[] = [];
  for (const edge of edgesRead) {
    const from = byId.get(edge.source);
    const to = byId.get(edge.target);
    if (from === undefined || to === undefined) return undefined;
    links.push({
      label: linkLabel(edge),
      cells: [
        edge.type,
        itemLabel(from),
        itemLabel(to),
        edge.drawn ? BOARDS_WORDS.drawn : BOARDS_WORDS.loaded,
        edge.marking,
        edge.drawn ? gradeSaid(edge.drawn.grading) : BOARDS_WORDS.notGraded,
      ],
    });
  }
  const picture = boardPicture(
    nodesRead.map((node) => ({ id: node.id, label: itemLabel(node), drawn: drawnIds.has(node.id) })),
    edgesRead.map((edge) => ({ source: edge.source, target: edge.target, drawn: drawnIds.has(edge.id) })),
    places,
  );
  // GG4e2: the module's data, for the board's creator alone and only for a picture. Its places are the picture's own centres, in its
  // order; a link is drawn between two of them, as the picture draws it.
  const order = new Map(nodesRead.map((node, i) => [node.id, i]));
  // FE3 (R94): the items a dropped file may be the picture of, the reader's own by the same rule as `draw.mine` below (kept written out
  // there, where the boards scenario's check reads what drawing compares).
  const mineIds = new Set(
    may_draw ? nodesRead.flatMap((node) => (node.drawn !== undefined && drawnIds.has(node.id) && isFilled(itemIds[node.id]) && node.drawn.assertedBy === read.createdBy ? [node.id] : [])) : [],
  );
  const module: BoardModuleData | undefined =
    may_draw && picture?.kind === "picture"
      ? {
          page: "board",
          case: caseId,
          board: boardId,
          surface: { width: picture.width, height: BOARD_SURFACE_HEIGHT },
          items: nodesRead.map((node, i) => ({ id: node.id, x: picture.items[i]?.x ?? 0, y: picture.items[i]?.y ?? 0, picture: mineIds.has(node.id), withdraw: mineIds.has(node.id) ? withdrawHref(caseId, boardId, itemIds[node.id] as string) : null })),
          links: edgesRead.flatMap((edge) => (order.has(edge.source) && order.has(edge.target) ? [{ from: order.get(edge.source) as number, to: order.get(edge.target) as number }] : [])),
          linkForm: nodesRead.length > 1 ? linkHref(caseId, boardId) : null,
          addForm: addHref(caseId, boardId),
        }
      : undefined;
  return {
    kind: "board",
    name: read.name,
    shared: read.shared ? BOARDS_WORDS.shared : BOARDS_WORDS.private,
    made: utcStampOf(read.created_at),
    withdrawn: missing > 0 ? BOARDS_WORDS.withdrawn(missing) : undefined,
    empty: nodesRead.length === 0 && edgesRead.length === 0,
    picture,
    drawn: nodesRead
      .filter((node) => drawnIds.has(node.id))
      .map((node) => {
        const d = node.drawn as Assertion;
        return { id: node.id, label: d.label, cells: [node.type, node.marking, gradeSaid(d.grading)] };
      }),
    loaded: nodesRead.filter((node) => !drawnIds.has(node.id)).map((node) => ({ label: itemLabel(node), type: node.type, marking: node.marking })),
    links,
    own: may_draw ? { here: boardHref(caseId, boardId), confirm: confirmHref(caseId, boardId), share: !read.shared } : undefined,
    promoteHref: may_promote ? `${boardHref(caseId, boardId)}&promote=1` : undefined,
    labels: Object.fromEntries(nodesRead.flatMap((node) => (node.drawn === undefined ? [] : [[node.id, node.drawn.label]]))),
    drawnOrder: nodesRead.flatMap((node) => (node.drawn === undefined ? [] : [node.id])),
    // The reader's own items by the React editor's rule (`BoardEditor.tsx`, `isMine`): drawn, named in `items`, asserted by the board's creator,
    // on a board the reader may draw on (its creator). Two ids the route sent are compared; neither is written on the page.
    draw: may_draw
      ? {
          here: boardHref(caseId, boardId),
          addHref: addHref(caseId, boardId),
          linkHref: nodesRead.length > 1 ? linkHref(caseId, boardId) : undefined,
          mine: nodesRead.flatMap((node) => {
            const itemId = itemIds[node.id];
            const d = node.drawn;
            if (d === undefined || !drawnIds.has(node.id) || !isFilled(itemId) || d.assertedBy !== read.createdBy) return [];
            return [{ pictureHref: `${boardHref(caseId, boardId)}&picture=${encodeURIComponent(itemId)}`, itemId, elementId: node.id, label: d.label, type: node.type, marking: node.marking, grading: d.grading, changeHref: changeHref(caseId, boardId, itemId), withdrawHref: withdrawHref(caseId, boardId, itemId) }];
          }),
          nodeTypes: node_types as string[],
          linkTypes: link_types as string[],
          markings: markings as string[],
          grades: gradesOf(grading_grades, grading_scheme as string),
          taken: placesOf(layout as Json),
          ends: nodesRead.map((node) => ({ id: node.id, label: itemLabel(node) })),
          linkNames: Object.fromEntries(edgesRead.map((edge) => [edge.id, linkLabel(edge)])),
          images: nodesRead.flatMap((node) => (node.type === "Document" && node.properties["media_kind"] === "image" ? [{ id: node.id, label: itemLabel(node) }] : [])),
          types: Object.fromEntries(nodesRead.map((node) => [node.id, node.type])),
        }
      : undefined,
    markings: [...nodesRead.map((node) => node.marking), ...edgesRead.map((edge) => edge.marking)],
    module,
    // FE3 (R94): Arrange, with the module and two items or more; the top item chosen by name, its value its place in the picture's order.
    arrange: module !== undefined && nodesRead.length > 1 ? { tops: nodesRead.map((node) => itemLabel(node)) } : undefined,
  };
}

// ------------------------------------------------------------------------------------------------ the writes

/** Whether the signed-in person's rights (`GET /v1/me/rights`) hold both rights a new board needs (the owner's question 2 (a)), or
 * `undefined` when the body is not the route's. The case's level is not asked here: the route asks it, and its refusal is said. */
export function mayMakeBoards(body: unknown): boolean | undefined {
  if (!isObject(body) || !isTexts(body["rights"])) return undefined;
  const rights: string[] = body["rights"];
  return rights.includes("draw_on_boards") && rights.includes("investigate");
}

/** The first right a new board needs that the person's rights (`GET /v1/me/rights`) do not hold, for the sentence that says so (REQ-044);
 * `undefined` when they hold both or the body is not the route's. */
export function missingMakeRight(body: unknown): string | undefined {
  if (!isObject(body) || !isTexts(body["rights"])) return undefined;
  const rights: string[] = body["rights"];
  return ["draw_on_boards", "investigate"].find((right) => !rights.includes(right));
}

/** The right a route's `403` says is wanting (`{"detail": {"error": "right_required", "right": <right>}}`), or `undefined` when the
 * refusal is not for a right (a level, a creator, anything else). */
export function rightRequired(body: unknown): string | undefined {
  const detail = isObject(body) ? body["detail"] : undefined;
  if (!isObject(detail) || detail["error"] !== "right_required") return undefined;
  const right = detail["right"];
  return typeof right === "string" && /^[a-z_]+$/.test(right) ? right : undefined;
}

/** A write the route refused for a right or the case's level (REQ-044): the page's title, with what is needed and whom to ask. A refusal
 * that is not for a right is the case's level (the writes' only other `403` the page says: the creator's is the missing page's). */
export function cannotView(title: string, body: unknown, toBoards: string): { kind: "cannot"; says: string; todo: string; toBoards: string } {
  const right = rightRequired(body);
  return { kind: "cannot", says: title, todo: right === undefined ? BOARDS_WORDS.needsEditor : BOARDS_WORDS.needsRight(right), toBoards };
}

/** A name the route takes (`BoardInput.name`: 1 to 200 characters, counted as the route counts them, by code point). */
export function nameFits(name: string): boolean {
  const length = [...name].length;
  return length >= 1 && length <= 200;
}

/** Whether a 422 (FastAPI's shape) is about the name, which the page says in its own words and never in the route's. */
export function refusesTheName(body: unknown): boolean {
  if (!isObject(body) || !Array.isArray(body["detail"])) return false;
  return (body["detail"] as unknown[]).some((problem) => isObject(problem) && JSON.stringify(problem["loc"]) === JSON.stringify(["body", "name"]));
}

/** A saved view a new board may start from: its id (sent back as the form's value, never shown) and its name. */
export interface StartView {
  id: string;
  name: string;
}

/** Fewer choices than this are radios; this many or more, a select (REQ-006, the kit's own count). */
const SHORT_LIST = 7;

/**
 * The case's saved views (`GET .../views`, `CaseView`), read as strictly as the case's page reads them (`savedViewOf`), each of this
 * case: the choices a new board may start from, in the order sent. `undefined` when the answer is not the route's, so the form says the
 * views could not be read rather than that there are none (rule 2).
 */
export function startViewsOf(caseId: string, body: unknown): StartView[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const views: StartView[] = [];
  for (const view of body as unknown[]) {
    if (savedViewOf(caseId, view) === undefined || !isObject(view) || view["case_id"] !== caseId) return undefined;
    views.push({ id: view["id"] as string, name: view["name"] as string });
  }
  return views;
}

type StartControl =
  | { kind: "radios"; items: { value: string; text: string; checked: boolean }[]; error: string | undefined }
  | { kind: "select"; items: { value: string; text: string; selected: boolean }[]; error: string | undefined }
  | { kind: "none"; says: string };

/** The new-board form as the template draws it (`views/boards-new.njk`). */
export interface NewBoardForm {
  action: string;
  name: { value: string; error: string | undefined };
  start: StartControl;
  errors: { href: string; text: string }[];
}

/**
 * The new-board form (REQ-071, REQ-005, REQ-008): its name and what it starts with, with what was typed and chosen kept and each problem
 * on its own field and in the summary. `views` `undefined` is a list that could not be read: the form then makes a blank board, and says
 * why. A view kept that is no longer offered is not chosen: a blank board is.
 */
export function newBoardForm(caseId: string, views: StartView[] | undefined, kept: { name: string; view: string }, problems: { name?: string; view?: string } = {}): NewBoardForm {
  const chosen = views?.some((v) => v.id === kept.view) === true ? kept.view : "";
  const choices = [{ value: "", text: BOARDS_WORDS.startBlank }, ...(views ?? []).map((v) => ({ value: v.id, text: BOARDS_WORDS.startFromView(v.name) }))];
  const start: StartControl =
    views === undefined
      ? { kind: "none", says: BOARDS_WORDS.viewsUnread }
      : views.length === 0
        ? { kind: "none", says: BOARDS_WORDS.noViews }
        : choices.length < SHORT_LIST
          ? { kind: "radios", items: choices.map((c) => ({ ...c, checked: c.value === chosen })), error: problems.view }
          : { kind: "select", items: choices.map((c) => ({ ...c, selected: c.value === chosen })), error: problems.view };
  const errors = [
    ...(problems.name !== undefined ? [{ href: "#board-name", text: problems.name }] : []),
    ...(problems.view !== undefined ? [{ href: "#board-view", text: problems.view }] : []),
  ];
  return { action: boardsHref(caseId), name: { value: kept.name, error: problems.name }, start, errors };
}

/** Whether a make's 404 is the route's refusal of the view it named (`view_not_found`), said on the form's choice. */
export const refusesTheView = (body: unknown): boolean => isObject(body) && body["error"] === "view_not_found";

/** The id of the board a `201` says was made, read as strictly as any board of this case; `undefined` when it cannot be read. */
export function madeBoardId(caseId: string, body: unknown): string | undefined {
  return boardOf(body, caseId)?.id;
}

export interface LimitView {
  kind: "too-large";
  says: string;
  options: string[];
}

/** The working-set cap's typed refusal (`LimitExceeded`, a 409) as the page says it, or `undefined` when the body is not one. */
export function limitView(body: unknown): LimitView | undefined {
  if (!isObject(body)) return undefined;
  const { error, cap_kind, cap, would_be, options } = body;
  if (error !== "limit_exceeded" || !CAP_KINDS.some((kind) => kind === cap_kind) || !isCount(cap) || !isCount(would_be)) return undefined;
  if (!Array.isArray(options) || options.length !== OPTIONS.length || !OPTIONS.every((option) => (options as unknown[]).includes(option))) return undefined;
  return {
    kind: "too-large",
    says: BOARDS_WORDS.tooLarge(would_be, BOARDS_WORDS.kinds[cap_kind as (typeof CAP_KINDS)[number]], cap),
    options: (options as Option[]).map((option) => BOARDS_WORDS.optionWords[option]),
  };
}

// ------------------------------------------------------------------------------------------------ the watches and the matches (slice GG4f1)

/** The matches' census (slice GG4f1): `MatchSuggestions`, `MatchSuggestion` and `DrawnWatch` (`packages/schemas/boards.py`) and the
 * person's own principal (`MeResponse`, `packages/schemas/rights.py`). Scenario BD's census sentences name the same, and
 * `test/govuk/boards-matches.test.ts` BD67 changes each field in turn. */
export const MATCH_CENSUS = {
  MatchSuggestions: { drawn: ["suggestions", "more"], checked: [], left: [] },
  MatchSuggestion: { drawn: ["drawn", "loaded", "score", "why"], checked: ["state"], left: [] },
  DrawnWatch: { drawn: ["element_id", "owner"], checked: ["kind"], left: ["id", "item_id", "case_id", "dataset_id", "created_at", "ended_at"] },
  MeResponse: { drawn: ["id"], checked: [], left: ["clearance", "org_unit", "roles", "receivable_handling_codes", "welcome_seen"] },
} as const;

/** One suggestion as the page says it, with its decisions' addresses when the reader may draw on the board. */
export interface SuggestionView {
  says: string;
  drawnLabel: string;
  loadedLabel: string;
  same: string | undefined;
  different: string | undefined;
  sameWords: string;
  differentWords: string;
  drawnId: string;
  loadedId: string;
}

export interface MatchesView {
  suggestions: SuggestionView[];
  more: boolean;
}

export const decideHref = (caseId: string, boardId: string, same: boolean, drawn: string, loaded: string): string =>
  `${boardHref(caseId, boardId)}&decide=${same ? "same" : "different"}&drawn=${encodeURIComponent(drawn)}&loaded=${encodeURIComponent(loaded)}`;

/** The route's `MatchSuggestions` as the page says them, or `undefined` when the body is not that answer, a suggestion's `state` is not
 * `inferred`, or its drawn item is not one the board shows (said as the part's could-not-be-read sentence, never as an empty list). */
export function matchesView(caseId: string, boardId: string, body: unknown, board: BoardView): MatchesView | undefined {
  if (!isObject(body) || !Array.isArray(body["suggestions"]) || typeof body["more"] !== "boolean") return undefined;
  const out: SuggestionView[] = [];
  for (const row of body["suggestions"] as unknown[]) {
    if (!isObject(row)) return undefined;
    const { drawn, loaded, score, why, state } = row;
    if (!isFilled(drawn) || !isNumber(score) || score < 0 || score > 1 || !isFilled(why) || state !== "inferred") return undefined;
    const node = nodeOf(loaded);
    const drawnLabel = board.labels[drawn];
    if (node === undefined || node.drawn !== undefined || drawnLabel === undefined) return undefined;
    const loadedLabel = itemLabel(node);
    const mayDecide = board.draw !== undefined;
    out.push({
      says: BOARDS_WORDS.looksLike(drawnLabel, loadedLabel, why, score),
      drawnLabel,
      loadedLabel,
      same: mayDecide ? decideHref(caseId, boardId, true, drawn, node.id) : undefined,
      different: mayDecide ? decideHref(caseId, boardId, false, drawn, node.id) : undefined,
      sameWords: BOARDS_WORDS.sameLink(drawnLabel, loadedLabel),
      differentWords: BOARDS_WORDS.differentLink(drawnLabel, loadedLabel),
      drawnId: drawn,
      loadedId: node.id,
    });
  }
  return { suggestions: out, more: body["more"] };
}

/** The case's live drawn watches (`DrawnWatch`), by element id, with each one's owner; `undefined` when the body is not that answer. */
export function watchesOf(body: unknown): Map<string, string> | undefined {
  if (!Array.isArray(body)) return undefined;
  const out = new Map<string, string>();
  for (const row of body as unknown[]) {
    if (!isObject(row)) return undefined;
    const { id, item_id, element_id, case_id, dataset_id, owner, created_at, ended_at, kind } = row;
    if (!isText(id) || !isText(item_id) || !isFilled(element_id) || !isText(case_id) || !isTextOrNull(dataset_id) || !isFilled(owner)) return undefined;
    if (!isTime(created_at) || !isTimeOrNull(ended_at) || kind !== "drawn_watch") return undefined;
    out.set(element_id, owner);
  }
  return out;
}

/** The person's own id from `GET /v1/me` (`MeResponse`), or `undefined` when the body is not that answer. */
export function meIdOf(body: unknown): string | undefined {
  if (!isObject(body)) return undefined;
  const { id, clearance, org_unit, roles, receivable_handling_codes } = body;
  if (!isFilled(id) || !isText(clearance) || !isText(org_unit) || !isTexts(roles) || !isTexts(receivable_handling_codes)) return undefined;
  return id;
}

/** The drawn items table's Watched cell for each drawn row (question 7 (a)): "Yes: you are alerted…" for the watch's own owner, "Yes" for
 * anyone else, nothing for an item with none; the whole column empty when the watches or the person's id could not be read. */
export function withWatches(view: BoardView, watches: Map<string, string> | undefined, me: string | undefined): BoardView {
  const known = watches !== undefined && me !== undefined;
  const cell = (id: string): string => {
    if (!known) return "";
    const owner = watches.get(id);
    return owner === undefined ? "" : owner === me ? BOARDS_WORDS.watchedYours : BOARDS_WORDS.watchedYes;
  };
  return { ...view, watchesUnread: !known, drawn: view.drawn.map((row) => ({ ...row, cells: [...row.cells, cell(row.id)] })) };
}

// ------------------------------------------------------------------------------------------------ the pictures (slice GG4f2)

/** One picture as the board shows it: the picture route of its own node, through the page service's `/v1` forwarder, and its words. */
export interface PictureView {
  src: string;
  alt: string;
}

/** The node's own picture route, as the browser asks it through the forwarder: the ids in the path alone (GG4a's rule). */
export const pictureSrc = (caseId: string, boardId: string, nodeId: string): string =>
  `/v1/investigations/${encodeURIComponent(caseId)}/boards/${encodeURIComponent(boardId)}/nodes/${encodeURIComponent(nodeId)}/picture`;

/** The route's `BoardPictures` (node id to Document id) as the board shows them, in the order of the board's drawn items, or `undefined`
 * when the body is not that answer or names a node the board does not show (said as could not be read, never drawn in part). The
 * Document's id is read only as being text: the image's address is its node's, never the Document's. */
export function picturesView(caseId: string, boardId: string, body: unknown, board: BoardView): PictureView[] | undefined {
  if (!isObject(body) || !isTextMap(body["pictures"])) return undefined;
  const pictures = body["pictures"] as Record<string, string>;
  if (!Object.keys(pictures).every((node) => board.labels[node] !== undefined)) return undefined;
  return board.drawnOrder.flatMap((node) => (pictures[node] === undefined ? [] : [{ src: pictureSrc(caseId, boardId, node), alt: BOARDS_WORDS.pictureAlt(board.labels[node] as string) }]));
}

// ------------------------------------------------------------------------------------------------ promotion (slice GG4f3)

/** The promotions' census (slice GG4f3): `PromotionSheet`, `SheetItem`, `PromotionCheck`, `Promotion` and `LeftOut`
 * (`packages/schemas/promotions.py`). Scenario BD's census sentences name the same; `boards-promote.test.ts` BD98 changes each in turn. */
export const PROMOTION_CENSUS = {
  PromotionSheet: { drawn: ["dataset_name", "policy", "items", "checks", "warnings", "recorded_as", "refused"], checked: ["board_id"], left: ["dataset_id", "highest_marking"] },
  SheetItem: { drawn: ["item_id", "kind", "type", "label", "marking", "follows", "problems"], checked: [], left: ["element_id", "source", "target"] },
  PromotionCheck: { drawn: ["passed", "words"], checked: [], left: ["name"] },
  Promotion: { drawn: ["dataset_name", "proposed_at", "status", "nodes", "links"], checked: ["board_id"], left: ["id", "load_id", "trigger", "dataset_id", "case_id", "case_name", "proposed_by", "proposed_by_name", "reviewed_by", "reviewed_by_name", "reviewed_at", "reason", "left_out", "revert_command", "may_review", "why_not"] },
  LeftOut: { drawn: ["label", "why"], checked: [], left: ["item_id"] },
} as const;

const KINDS = ["node", "link", "picture", "match"] as const;
const POLICIES = ["author_promotes", "second_person_reviews"] as const;
const PROMOTION_STATUSES = ["awaiting_review", "committed", "rejected", "reverted"] as const;
const TRIGGERS: readonly string[] = ["analyst_promotion", "layer_merge", "drawn_merge"];

/** The route's words, with the deployment's highest marking never named (the owner's ruling of 27 November 2026 on GG4f3's question 8b):
 * "above this deployment's highest marking, X" and "above this deployment's highest, X" become "above the highest marking this deployment
 * holds". The route's words are otherwise said as sent: they are written for the person. */
export function unnamed(words: string): string {
  return words.replace(/above this deployment's highest(?: marking)?, [^,.;:]+/g, BOARDS_WORDS.deploymentHighest);
}

interface SheetItemRead {
  item_id: string;
  kind: (typeof KINDS)[number];
  type: string;
  label: string;
  marking: string;
  follows: boolean;
  problems: string[];
}

function sheetItemOf(body: unknown): SheetItemRead | undefined {
  if (!isObject(body)) return undefined;
  const { item_id, element_id, kind, type, label, marking, follows, source, target, problems } = body;
  if (!isFilled(item_id) || !isText(element_id) || !KINDS.some((k) => k === kind) || !isText(type) || !isText(label) || !isText(marking)) return undefined;
  if (typeof follows !== "boolean" || !isTextOrNull(source) || !isTextOrNull(target) || !isTexts(problems)) return undefined;
  return { item_id, kind: kind as SheetItemRead["kind"], type, label, marking, follows, problems };
}

export interface SheetView {
  kind: "promote-sheet";
  title: string;
  refused: string | undefined;
  into: string;
  boxes: { id: string; value: string; label: string; ticked: boolean; disabled: boolean; why: string | undefined }[];
  goesWith: string[];
  checks: { passed: string; words: string }[];
  warnings: string[];
  sameGoes: boolean;
  recordedAs: string;
  button: string;
  here: string;
  errors: { href: string; text: string }[];
}

/** The route's `PromotionSheet` as the page draws it, or `undefined` when the body is not that answer for this board. The ticks are the
 * shared `startingTicks` (every item with no problem), unless the page is drawn again with the person's own ticks kept. */
export function sheetView(caseId: string, boardId: string, body: unknown, ticks: ReadonlySet<string> | undefined, errors: string[]): SheetView | undefined {
  if (!isObject(body)) return undefined;
  const { board_id, dataset_id, dataset_name, highest_marking, policy, items, checks, warnings, recorded_as, refused } = body;
  if (board_id !== boardId || !isTextOrNull(dataset_id) || !isTextOrNull(dataset_name) || !isText(highest_marking) || !POLICIES.some((p) => p === policy)) return undefined;
  if (!isTexts(warnings) || !isText(recorded_as) || !isTextOrNull(refused)) return undefined;
  const read = each(items, sheetItemOf);
  const said = each(checks, (c) => (isObject(c) && isText(c["name"]) && typeof c["passed"] === "boolean" && isText(c["words"]) ? { passed: c["passed"], words: c["words"] } : undefined));
  if (read === undefined || said === undefined) return undefined;
  // The shared ticks (every item with no problem), from the items as read: the fields it does not need are given as empty.
  const starting = startingTicks(read.map((i) => ({ ...i, element_id: "", source: null, target: null })));
  const ticked = ticks ?? starting;
  const kindSaid = (i: SheetItemRead): string => `${BOARDS_WORDS.kindWords[i.kind]}: ${i.label} (${i.type}, ${i.marking})`;
  const name = typeof dataset_name === "string" ? dataset_name : BOARDS_WORDS.theDataset;
  return {
    kind: "promote-sheet",
    title: BOARDS_WORDS.promoteTitle(name),
    refused: typeof refused === "string" ? unnamed(refused) : undefined,
    into: BOARDS_WORDS.promoteInto(name, policy === "author_promotes"),
    boxes: read.flatMap((i) => (i.follows ? [] : [{ id: `promote-${i.item_id}`, value: i.item_id, label: kindSaid(i), ticked: i.problems.length === 0 && ticked.has(i.item_id), disabled: i.problems.length > 0, why: i.problems.length > 0 ? BOARDS_WORDS.cannotGo(i.problems.map(unnamed)) : undefined }])),
    goesWith: read.flatMap((i) => (i.follows ? [kindSaid(i)] : [])),
    checks: said.map((c) => ({ passed: c.passed ? BOARDS_WORDS.passed : BOARDS_WORDS.notPassed, words: unnamed(c.words) })),
    warnings: warnings.map(unnamed),
    sameGoes: read.some((i) => i.kind === "match" && i.problems.length === 0),
    recordedAs: unnamed(recorded_as),
    button: policy === "author_promotes" ? BOARDS_WORDS.promoteButton : BOARDS_WORDS.reviewButton,
    here: boardHref(caseId, boardId),
    errors: errors.map((text) => ({ href: "#promote-items", text: unnamed(text) })),
  };
}

interface PromotionRead {
  dataset_name: string;
  proposed_at: string;
  status: (typeof PROMOTION_STATUSES)[number];
  nodes: number;
  links: number;
  left_out: { label: string; why: string }[];
}

function leftOutOf(body: unknown): { label: string; why: string } | undefined {
  if (!isObject(body) || !isText(body["item_id"]) || !isText(body["label"]) || !isText(body["why"])) return undefined;
  return { label: body["label"], why: body["why"] };
}

/** A `Promotion` read strictly, of this board; `undefined` when it is not one. */
export function promotionRead(body: unknown, boardId: string): PromotionRead | undefined {
  if (!isObject(body)) return undefined;
  const b = body;
  const texts = ["id", "load_id", "dataset_id", "dataset_name", "case_id", "case_name", "proposed_by", "proposed_by_name"].every((k) => isText(b[k]));
  const maybe = ["reviewed_by", "reviewed_by_name", "reason", "revert_command", "why_not"].every((k) => isTextOrNull(b[k]));
  if (!texts || !maybe || !TRIGGERS.includes(b["trigger"] as string) || b["board_id"] !== boardId || !isTime(b["proposed_at"]) || !isTimeOrNull(b["reviewed_at"])) return undefined;
  if (!PROMOTION_STATUSES.some((s) => s === b["status"]) || !isCount(b["nodes"]) || !isCount(b["links"]) || typeof b["may_review"] !== "boolean") return undefined;
  const left = each(b["left_out"], leftOutOf);
  if (left === undefined) return undefined;
  return { dataset_name: b["dataset_name"] as string, proposed_at: b["proposed_at"] as string, status: b["status"] as PromotionRead["status"], nodes: b["nodes"] as number, links: b["links"] as number, left_out: left };
}

/** *Promotions from this board* as the page draws it: what each added, its status, the dataset and when, in the route's order; `undefined`
 * when the body is not that answer. Who proposed or reviewed, the reason, the command and every id are left out. */
export function promotionsView(body: unknown, boardId: string): { label: string; cells: string[] }[] | undefined {
  if (!isObject(body)) return undefined;
  const read = each(body["promotions"], (p) => promotionRead(p, boardId));
  if (read === undefined) return undefined;
  return read.map((p) => ({ label: addsInWords(p), cells: [STATUS_WORDS[p.status], p.dataset_name, utcStampOf(p.proposed_at)] }));
}

/** What the board's next view says after a promotion, from the post's own answer: the dataset by the answer's `status` (never the sheet's
 * policy), what went, and every item left out with its reason (rule 2). `undefined` when the answer cannot be read. */
export function promotedSaid(body: unknown, boardId: string): { words: string; more: string[]; list: { label: string; why: string }[] } | undefined {
  const p = promotionRead(body, boardId);
  if (p === undefined) return undefined;
  return {
    words: p.status === "committed" ? BOARDS_WORDS.promotedInto(p.dataset_name) : BOARDS_WORDS.sentForReview(p.dataset_name),
    more: [BOARDS_WORDS.whatWent(addsInWords(p))],
    list: p.left_out.map((l) => ({ label: l.label, why: unnamed(l.why) })),
  };
}
