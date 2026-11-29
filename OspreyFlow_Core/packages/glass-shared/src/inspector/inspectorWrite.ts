// The inspector's writes, as words (slice GG3d2; scenario IN, rows IN17 to IN33): a link's notes added, changed and removed, and a
// link changed with a reason. One place for every sentence the GOV.UK page's server half, its template and its module say of a
// write, and for how a refusal reads. A note's refusal is the route's own sentence where it sends one meant for a person
// (`invalid_note`); the page's own words for the rest (GG3d2 question 6 (a)). It reads and writes nothing itself.
import type { LinkChangeError } from "./linkChangeApi";

export const NOTE_WORDS = {
  addTitle: "Add a note",
  label: "Your note",
  hint: "Anyone who can see this link can read this note. Do not write anything marked higher than the link.",
  add: "Add the note",
  changeTitle: "Change your note",
  save: "Save the note",
  change: "Change",
  remove: "Remove",
  /** A link's full name, naming which note: its first words. */
  changeName: (body: string): string => `Change your note: ${firstWords(body)}`,
  removeName: (body: string): string => `Remove your note: ${firstWords(body)}`,
  removeTitle: "Remove this note",
  removeSays: "Remove this note? It cannot be put back.",
  removeYes: "Remove the note",
  cancel: "Cancel",
  added: "The note was added.",
  changed: "The note was changed.",
  removed: "The note was removed.",
  errorTitle: "There is a problem",
  notYours: "Only the person who wrote a note can change or remove it.",
  failed: "The note could not be saved just now. Nothing was saved. Try again in a few minutes.",
} as const;

function firstWords(body: string): string {
  const words = body.trim().split(/\s+/);
  return words.length > 6 ? `${words.slice(0, 6).join(" ")}…` : words.join(" ");
}

/** How a note's write was refused, as the page says it. */
export type NoteRefusal =
  | { kind: "invalid"; says: string }
  | { kind: "not-yours"; says: string }
  /** A link or a note not there: the 404 page, as for a path nothing serves. */
  | { kind: "not-found" }
  /** A 403 for the level or the right: the 404 page too (the reader was never offered the form). */
  | { kind: "refused" }
  | { kind: "failed" };

export function noteRefusalOf(status: number, json: unknown): NoteRefusal {
  const body = (typeof json === "object" && json !== null ? json : {}) as { error?: unknown; detail?: unknown };
  if (status === 422 && body.error === "invalid_note" && typeof body.detail === "string") return { kind: "invalid", says: body.detail };
  if (status === 403 && body.error === "note_not_yours") return { kind: "not-yours", says: NOTE_WORDS.notYours };
  if (status === 404) return { kind: "not-found" };
  if (status === 403) return { kind: "refused" };
  return { kind: "failed" };
}

export const CHANGE_WORDS = {
  open: "Change this link",
  title: "Change this link",
  type: "Type",
  records: "Records behind it",
  validFrom: "Valid from, as YYYY-MM-DD",
  validTo: "Valid to, as YYYY-MM-DD (leave empty while it still runs)",
  basis: "What stands behind the link",
  direct: "Direct",
  probabilistic: "Probabilistic",
  marking: "Marking",
  reason: "Why you are changing it",
  save: "Save the change",
  cancel: "Cancel",
  saving: "Saving…",
  changed: "The link was changed. Its notes moved with it.",
  nothing: "Nothing would change, so nothing was saved.",
  lowerSays: (from: string, to: string): string => `This lowers the link's marking from ${from} to ${to}. Readers cleared only for the lower marking will see it.`,
  lowerYes: "Lower the marking and save",
  drawn: "This link was drawn on a board: change it there, on its board. Nothing was saved.",
  composite: "This case reads a combined dataset, which cannot be changed yet. Nothing was saved.",
  needsAuthor: "Only the case's Author can lower a link's marking. Nothing was saved.",
  notInGraph: "This link is no longer in the case's graph, so it was not changed.",
  forbidden: "You can read this case but not change it. Nothing was saved.",
  failed: "The link could not be changed. Nothing was saved.",
} as const;

/** A change's refusal in words: the route's own sentence where it sends one meant for a person, the page's for the rest. */
export function changeRefusalWords(error: LinkChangeError): string {
  switch (error.kind) {
    case "invalid":
    case "nothing_changed":
    case "resolution_link":
    case "confirm_lower":
      return error.message;
    case "drawn_on_its_board":
      return CHANGE_WORDS.drawn;
    case "composite_read_only":
      return CHANGE_WORDS.composite;
    case "lowering_needs_author":
      return CHANGE_WORDS.needsAuthor;
    case "link_not_found":
      return CHANGE_WORDS.notInGraph;
    case "forbidden":
      return CHANGE_WORDS.forbidden;
    default:
      return CHANGE_WORDS.failed;
  }
}
