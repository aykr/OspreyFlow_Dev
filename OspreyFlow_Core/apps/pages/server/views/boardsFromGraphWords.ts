/**
 * The words of *Add to the board* and *Attach evidence*, from the graph or the map (FC9; the owner's R94 (2); the conductor's C-0525, as
 * revised; spec 02 §2.0b, "From the graph or the map"). British English, the pack's sentence case. The evidence is called Evidence on
 * the page; what the Conduit writes is a `MENTIONED_IN` link, a word the page never shows.
 */
import { BOARDS_WORDS } from "./boardsWords.js";

/** FC9's chooser for an item, a link, or an item's evidence, on the case's boards page (`boardsFromGraph.ts`). */
export const placeHref = (caseId: string, node: string): string => `/cases/boards?case=${encodeURIComponent(caseId)}&place=${encodeURIComponent(node)}`;
export const placeLinkHref = (caseId: string, edge: string): string => `/cases/boards?case=${encodeURIComponent(caseId)}&place-link=${encodeURIComponent(edge)}`;
export const evidenceChooseHref = (caseId: string, node: string): string => `/cases/boards?case=${encodeURIComponent(caseId)}&evidence=${encodeURIComponent(node)}`;

export const FROM_GRAPH_WORDS = {
  // The ways in, from the graph's inspector and the map (FC9).
  addToBoard: "Add to a board",
  attachEvidence: "Attach evidence…",
  placeTitle: (label: string): string => `Add ${label} to a board`,
  placeLinkTitle: "Add this link to a board",
  placeLinkHint: "Both of its items are placed on the board.",
  placeHint: "It is placed on the board as it is in the data: nothing about it changes.",
  evidenceTitle: (label: string): string => `Attach evidence to ${label}`,
  evidenceChooseHint: "The file is added on one of your boards, beside the item. Choose which.",
  boardLegend: "Which board",
  newBoard: "A new board",
  newBoardName: "Name of the new board",
  noBoards: (label: string): string => `You have no board in this case yet. Name one, and ${label} is placed on it.`,
  noBoardsLink: "You have no board in this case yet. Name one, and both of the link's items are placed on it.",
  noBoardsEvidence: (label: string): string => `You have no board in this case yet. Name one, and the evidence for ${label} is added on it.`,
  placeButton: "Add to the board",
  continueButton: "Continue",
  needsBoard: "Choose a board, or a new one",
  needsName: "Name the new board",
  nameTooLong: BOARDS_WORDS.nameError,
  needsRight: (right: string): string => `To add to a board, you need the right to ${right === "submit_data" ? "submit data" : right === "investigate" ? "investigate" : right}. Ask an administrator to give it to you.`,
  cannotTitle: "You cannot add to a board here",
  placed: (label: string): string => `${label} added to the board.`,
  alreadyPlaced: (label: string): string => `${label} is already on the board.`,
  placedLink: "The link's items added to the board.",
  alreadyPlacedLink: "The link's items are already on the board.",
  // The evidence form (on the chosen board).
  evidenceHint: "The file and what it shows are added to this case as Added, with your name. Another analyst verifies them before a data engineer can merge them.",
  fileLabel: "File",
  fileHint: "A picture, a video or a text file.",
  showsLabel: "What it shows",
  showsHint: "Kept with the file, for whoever checks it.",
  attachButton: "Attach",
  needsFile: "Choose a file",
  needsShows: "Say what the file shows",
  showsTooLong: "Say what the file shows in 2,000 characters or fewer",
  notAFile: "That file cannot be attached: choose a picture, a video or a text file.",
  attached: (label: string): string => `Evidence attached to ${label}. It's in Submitted data as Added.`,
  theItem: "The item",
} as const;
