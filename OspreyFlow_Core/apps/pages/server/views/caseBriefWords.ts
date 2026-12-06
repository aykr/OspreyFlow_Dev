/**
 * A case's brief page's words, and the functions from what a form posted to the call the route is sent (slice GR1g1; scenario CS's rows
 * CS86 to CS100). Nothing here is a call or a right. The brief itself is read by the case page's own strict reader (`casesWords.ts`,
 * `briefOf`), so the two pages read one brief alike. The limits and the refusals' sentences are the route's (`services/api/case_brief.py`:
 * `MAX_REQUIREMENTS`, `MAX_TEXT_CHARS`, `_clean`'s sentences), said before anything is sent; anything the route refuses is said in its own
 * sentence, as the route asks ("The sentence is shown as given"). Plain words, British English.
 */
export const MAX_REQUIREMENTS = 20;
export const MAX_TEXT_CHARS = 2000;
/** `MAX_ATTACHMENTS`: what one requirement may have attached, counting only what the reader may read (slice GR1g2). */
export const MAX_ATTACHMENTS = 10;
/** The route's four kinds (`AttachmentKind`), in the page's order. A `view` is a case the reader may open (`case_brief_resolvers.py`). */
export const ATTACH_KINDS = ["trend", "pattern", "assessment", "view"] as const;
export type AttachKind = (typeof ATTACH_KINDS)[number];

export const BRIEF_WORDS = {
  title: "Change the brief",
  lede: "Change this case's priority information requirement and its information requirements. Each change is recorded in the case's history.",
  priorityHeading: "Priority information requirement",
  priorityLabel: "Priority information requirement",
  priorityHint: "At most 2,000 characters. Leave it empty to clear it.",
  savePriority: "Save the priority",
  requirementsHeading: "Information requirements",
  noRequirements: "No information requirements yet.",
  rule5: "A requirement is marked answered only by a person, never by a model.",
  change: "Change",
  remove: "Remove",
  markAnswered: "Mark as answered",
  markOpen: "Mark as open",
  addHeading: "Add a requirement",
  requirementLabel: "Requirement",
  requirementHint: "At most 2,000 characters.",
  addButton: "Add the requirement",
  full: `A brief can hold at most ${MAX_REQUIREMENTS} requirements.`,
  changeTitle: "Change a requirement",
  changeButton: "Save the change",
  removeTitle: "Remove this requirement?",
  removeLede: "This removes the requirement from the brief. The change is recorded in the case's history.",
  removeButton: "Remove the requirement",
  cancel: "Cancel",
  done: {
    priority: "The priority information requirement is saved.",
    added: "The requirement is added.",
    changed: "The requirement is changed.",
    removed: "The requirement is removed.",
    answered: "The requirement is marked as answered.",
    opened: "The requirement is marked as open.",
    attached: "The attachment is added.",
    detached: "The attachment is taken off.",
  },
  bannerTitle: "Success",
  errorTitle: "There is a problem",
  errorPrefix: "Error:",
  // The route's own sentences (`_clean`, `TooManyRequirementsError`, `RequirementNotFoundError`), said before sending where the page can.
  tooLong: `A brief's text can be at most ${MAX_TEXT_CHARS} characters.`,
  empty: "A requirement cannot be empty.",
  notInBrief: "That requirement is not in this brief.",
  notAuthor: "Only the case's Authors can change its brief.",
  refused: "The change was not accepted. Nothing has changed.",
  rightsUnread: "Your rights could not be read just now, so no form is offered.",
  writeFailedTitle: "The brief has not changed",
  writeFailed: "The brief could not be changed just now. Nothing has changed. Try again in a few minutes.",
  unreadable: "This case's brief could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  // The attachments (slice GR1g2). A `view` is said as a case, as the route's resolver reads it (the draft's question 1 (a)).
  kindWords: { trend: "A saved trend", pattern: "A saved pattern", assessment: "An assessment", view: "A case" },
  kindPlural: { trend: "saved trends", pattern: "saved patterns", assessment: "assessments", view: "cases" },
  attached: "Attached",
  attachedItem: (kind: string, title: string): string => `${kind}: ${title}`,
  takeOff: "Take off",
  attach: "Attach",
  attachTitle: "Attach to a requirement",
  attachLede: "Attach what answers this requirement. Everyone who can read the brief sees it, if they may read it too.",
  chooseKind: "What to attach",
  continue: "Continue",
  chooseThing: (plural: string): string => `Which of your ${plural}`,
  attachButton: "Attach it",
  otherKind: "Choose another kind",
  noThings: (plural: string): string => `There are no ${plural} you may attach.`,
  listUnread: (plural: string): string => `Your ${plural} could not be read just now, so none is offered. Nothing has changed.`,
  chooseOne: "Choose one to attach.",
  fullAttachments: `A requirement can have at most ${MAX_ATTACHMENTS} attachments.`,
  toBrief: "Back to the brief",
  toCase: "Back to the case",
  back: "Back to Home",
} as const;

export type Done = keyof typeof BRIEF_WORDS.done;

export const BRIEF_ACTIONS = ["brief-priority", "brief-add", "brief-change", "brief-remove", "brief-status", "brief-attach", "brief-detach"] as const;
export type BriefAction = (typeof BRIEF_ACTIONS)[number];

/** Each form's fields beside `_csrf`, `action` and `case`: a field of another form, or one sent twice, is none of the page's forms. */
const FIELDS: Record<BriefAction, readonly string[]> = {
  "brief-priority": ["text"],
  "brief-add": ["text"],
  "brief-change": ["requirement", "text"],
  "brief-remove": ["requirement"],
  "brief-status": ["requirement", "status"],
  "brief-attach": ["requirement", "kind", "attachment"],
  "brief-detach": ["requirement", "kind", "attachment"],
};

export interface BriefPost {
  action: BriefAction;
  caseId: string;
  requirement: string | undefined;
  text: string;
  status: "open" | "answered" | undefined;
  kind: AttachKind | undefined;
  /** The thing to attach or take off, by the id its list or the brief sent; `undefined` when none was chosen. */
  attachment: string | undefined;
}

const plainValue = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");

/** A brief form's post, read field by field; `undefined` when it is none of the page's forms (said as the 404 page, nothing asked). */
export function briefPostOf(body: unknown): BriefPost | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const fields = body as Record<string, unknown>;
  const action = fields["action"];
  if (!BRIEF_ACTIONS.some((known) => known === action)) return undefined;
  const which = action as BriefAction;
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value !== "string") return undefined;
    if (!["_csrf", "action", "case", ...FIELDS[which]].includes(key)) return undefined;
  }
  const caseId = fields["case"];
  if (!plainValue(caseId)) return undefined;
  const requirement = fields["requirement"];
  if (FIELDS[which].includes("requirement") && !plainValue(requirement)) return undefined;
  const status = fields["status"];
  if (which === "brief-status" && status !== "open" && status !== "answered") return undefined;
  if (FIELDS[which].includes("text") && typeof fields["text"] !== "string") return undefined;
  const kind = fields["kind"];
  if (FIELDS[which].includes("kind") && !ATTACH_KINDS.some((k) => k === kind)) return undefined;
  const attachment = fields["attachment"];
  // An attach with nothing chosen is said on its page; a take-off always names what it takes off.
  if (which === "brief-detach" && !plainValue(attachment)) return undefined;
  if (attachment !== undefined && !plainValue(attachment)) return undefined;
  return {
    action: which,
    caseId,
    requirement: requirement as string | undefined,
    text: (fields["text"] as string | undefined) ?? "",
    status: status as "open" | "answered" | undefined,
    kind: kind as AttachKind | undefined,
    attachment: attachment as string | undefined,
  };
}

/** What is wrong with a text before it is sent, in the route's own sentence; `undefined` when it may be sent. */
export function textProblem(post: BriefPost): string | undefined {
  if (post.action !== "brief-priority" && post.action !== "brief-add" && post.action !== "brief-change") return undefined;
  const trimmed = post.text.trim();
  if (trimmed === "" && post.action !== "brief-priority") return BRIEF_WORDS.empty;
  if (trimmed.length > MAX_TEXT_CHARS) return BRIEF_WORDS.tooLong;
  return undefined;
}

/** The route's call for a post, built field by field: only `text`, or only `status`, or nothing; never the anti-forgery token. */
export function briefCallOf(post: BriefPost): { method: "PUT" | "POST" | "DELETE"; segments: string[]; json?: Record<string, unknown>; done: Done } {
  const r = post.requirement as string;
  switch (post.action) {
    case "brief-priority":
      return { method: "PUT", segments: ["brief", "priority"], json: { text: post.text }, done: "priority" };
    case "brief-add":
      return { method: "POST", segments: ["brief", "requirements"], json: { text: post.text }, done: "added" };
    case "brief-change":
      return { method: "PUT", segments: ["brief", "requirements", r], json: { text: post.text }, done: "changed" };
    case "brief-remove":
      return { method: "DELETE", segments: ["brief", "requirements", r], done: "removed" };
    case "brief-attach":
      return { method: "POST", segments: ["brief", "requirements", r, "attachments"], json: { kind: post.kind, id: post.attachment }, done: "attached" };
    case "brief-detach":
      return { method: "DELETE", segments: ["brief", "requirements", r, "attachments", post.kind as string, post.attachment as string], done: "detached" };
    default:
      return { method: "PUT", segments: ["brief", "requirements", r, "status"], json: { status: post.status }, done: post.status === "answered" ? "answered" : "opened" };
  }
}

/** A refusal of the route's (`CaseBriefError`: `{"error", "detail"}`) as its own sentence; `undefined` when the body is not one. */
export function routeSentence(body: unknown): { error: string; detail: string } | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const { error, detail } = body as Record<string, unknown>;
  return typeof error === "string" && typeof detail === "string" && detail !== "" ? { error, detail } : undefined;
}

/** The case's name for the page's caption, from `GET /v1/investigations/{id}`; `undefined` when the body is not one. */
export function caseNameOf(body: unknown): { name: string; created_at: string } | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const { name, created_at } = body as Record<string, unknown>;
  return typeof name === "string" && typeof created_at === "string" && !Number.isNaN(new Date(created_at).getTime()) ? { name, created_at } : undefined;
}

/** The reader's level on the case, from `GET /v1/investigations`; `undefined` when the list does not hold it or is not the route's. */
export function levelOf(caseId: string, body: unknown): string | undefined {
  if (!Array.isArray(body)) return undefined;
  const row = (body as unknown[]).find((r) => typeof r === "object" && r !== null && (r as Record<string, unknown>)["id"] === caseId) as Record<string, unknown> | undefined;
  return typeof row?.["level"] === "string" ? (row["level"] as string) : undefined;
}

/** Whether `GET /v1/me/rights` holds the right to work cases (R90), which every write of the brief asks for; `undefined` when unread. */
export function mayShare(body: unknown): boolean | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const rights = (body as Record<string, unknown>)["rights"];
  return Array.isArray(rights) && rights.every((r) => typeof r === "string") ? (rights as string[]).includes("work_cases") : undefined;
}

// ---------------------------------------------------------------------------------------------------- the attachments (slice GR1g2)

export interface Attached {
  kind: AttachKind;
  id: string;
  title: string;
}

/** Each requirement's attachments as the brief's read sent them, by the requirement's id: what this reader may read, by its title. The
 * body has already been read strictly by `briefOf`; a shape that is not the route's gives no entry. */
export function attachedOf(body: unknown): Map<string, Attached[]> {
  const out = new Map<string, Attached[]>();
  const requirements = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["requirements"] : undefined;
  if (!Array.isArray(requirements)) return out;
  for (const r of requirements as Record<string, unknown>[]) {
    const list = Array.isArray(r["attachments"]) ? (r["attachments"] as Record<string, unknown>[]) : [];
    out.set(String(r["id"]), list.map((a) => ({ kind: a["kind"] as AttachKind, id: String(a["id"]), title: String(a["title"]) })));
  }
  return out;
}

/** Where each kind's own list is read, as the person (a case's own lists, and the reader's cases for a `view`). */
export const listPath = (kind: AttachKind, caseId: string): string[] =>
  kind === "trend" ? ["investigations", caseId, "trends"] : kind === "pattern" ? ["investigations", caseId, "patterns"] : kind === "assessment" ? ["investigations", caseId, "judgements"] : ["investigations"];

export interface Choice {
  value: string;
  label: string;
}

const text = (value: unknown): value is string => typeof value === "string";
const rows = (body: unknown, key?: string): Record<string, unknown>[] | undefined => {
  const list = key === undefined ? body : typeof body === "object" && body !== null ? (body as Record<string, unknown>)[key] : undefined;
  return Array.isArray(list) && list.every((row) => typeof row === "object" && row !== null) ? (list as Record<string, unknown>[]) : undefined;
};

/** A kind's list as the choices it offers, in the order sent: a trend by its title, a pattern by its name (its `pattern_id`, which the
 * route resolves), a judgement by its statement, a case by its name; `undefined` when the body is not the route's. */
export function choicesOf(kind: AttachKind, body: unknown): Choice[] | undefined {
  const [list, id, label] =
    kind === "trend" ? [rows(body), "id", "title"] : kind === "pattern" ? [rows(body, "patterns"), "pattern_id", "name"] : kind === "assessment" ? [rows(body, "judgements"), "id", "statement"] : [rows(body), "id", "name"];
  if (list === undefined) return undefined;
  const out: Choice[] = [];
  for (const row of list) {
    const value = row[id];
    const said = row[label];
    if (!plainValue(value) || !text(said)) return undefined;
    out.push({ value, label: said.trim() === "" ? "Untitled" : said });
  }
  return out;
}
