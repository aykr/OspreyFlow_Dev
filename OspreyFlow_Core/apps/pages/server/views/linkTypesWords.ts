/**
 * Defining a new link type (batch 2, 0.7.5; `server/linkTypes.ts`): the page's words, its strict readers, the stored name made from the
 * words a person types, and the route's refusals said in the page's words. Plain words, British English.
 *
 * **No stored name on the screen (REQ-058).** A type is shown by its label, else its name in sentence case (`linkTypeName`, ADR-091). A
 * person types the name in plain words ("Known to"); the page makes the stored name the route requires from it (`KNOWN_TO`:
 * capital letters, digits and single underscores, three to 48 characters, `services/api/link_types.py`'s `_NAME`) and sends both, the
 * words as the type's `label`. The route's refusals name the stored name ("KNOWN_TO is already offered…"): each is said here in words
 * that do not.
 *
 * **The read of one link's ends** (`GET /v1/investigations/{case}/links/{link}/ends`) does not exist in the Conduit (backlog B11). Its
 * answer's shape is written here first, and the page is built to it against a recorded answer; the route is listed for the security
 * batch, with its access-control test, and needs ADR-152 decision 11's amendment (a row X11). `LinkEnds`:
 *   { "link_id": "<the link's id, as asked>", "from_type": "<its source's entity type>", "to_type": "<its target's entity type>" }
 * Nothing else: not the link's own type, its ends' ids, names or markings. As every read of the case's graph, the Conduit answers it
 * as the person, the link and both its ends filtered in the adapter (rule 3): a link the reader may not see, or one with an end they may
 * not see, is the same 404 as a link that does not exist, so the page says the same words for each.
 */
import { linkTypeName } from "@ospreyflow/glass-shared";

export const LINK_TYPES_WORDS = {
  title: (caseName: string): string => `Link types in ${caseName}`,
  lede: "The kinds of link this case can hold. A link type proposed in this case can be used here at once, while a data engineer of the case's dataset decides whether it joins the model.",
  caption: "Link types in this case",
  columns: ["Link type", "From", "To", "Status"],
  inModel: "In the model",
  proposed: "Proposed in this case",
  noTypes: "This case offers no link types yet.",
  define: "Define a new link type",
  newTitle: "Define a new link type",
  newLede: "Use this when no link type fits a link you need. The new type can be used in this case at once.",
  forLink: (from: string, to: string): string => `For the link you chose, from ${article(from)} ${from} to ${article(to)} ${to}.`,
  linkUnread: "The link's ends could not be filled in: choose them below.",
  label: "Name of the link type",
  labelHint: "In plain words, as people will read it on a link, for example 'Known to' or 'Rents from'.",
  from: "What can the link start from?",
  to: "What can the link go to?",
  endsHint: "Choose one or more types of item.",
  reason: "Why does no link type fit?",
  reasonHint: "A data engineer of the case's dataset reads this when they decide whether the type joins the model.",
  propose: "Propose the link type",
  proposedSaid: (label: string): string => `${label} is proposed. You can use it in this case now. A data engineer of the case's dataset decides whether it joins the model.`,
  needsRight: "You need the right to propose link types to define a new link type.",
  needsRightTodo: "Ask an administrator for the right to propose link types. You can still use the link types this case already has.",
  needsEditor: "You need to be an Editor of this case to define a new link type.",
  needsEditorTodo: "Ask the case's Author to make you an Editor. You can still use the link types this case already has.",
  enterLabel: "Enter the name of the link type",
  labelShort: "Use at least three letters or digits in the name of the link type",
  labelLong: "The name of the link type must be 48 characters or fewer",
  chooseFrom: "Choose one or more types of item for the start of the link",
  chooseTo: "Choose what the link can go to",
  enterReason: "Say why no link type fits",
  reasonLong: "Say why no link type fits in 2,000 characters or fewer",
  refusedTaken: "A link type of this name is already offered in this case: use it instead.",
  refusedOntology: "A link type of this name already exists: use it instead.",
  refusedModel: "A link type of this name is already in the case's dataset's model: use it instead.",
  refusedName: "Use letters and digits in the name of the link type.",
  refusedEnds: "Choose types of item that this case's model knows.",
  notProposed: "The link type was not proposed.",
  unreadable: "The case's link types could not be read just now. Try again in a few minutes.",
  failed: "The link type could not be proposed just now. Nothing was changed. Try again in a few minutes.",
  toList: "Back to the case's link types",
  // The case's list of link types needs the right to investigate (its route's gate; the sweep, B8S1).
  listTitle: "The case's link types",
  listNeedsRight: "The case's link types need the right to investigate, which your account does not hold. Ask an administrator to give it to you.",
  toGraph: "Back to the case's live graph",
  errorPrefix: "Error:",
} as const;

const article = (word: string): string => (/^[AEIOU]/i.test(word) ? "an" : "a");

export const MAX_NAME_CHARS = 48;
export const MAX_REASON_CHARS = 2000;
const NAME = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;

/** The stored name the route requires, made from the words typed: accents dropped, every run of anything but a letter or digit one
 * underscore, in capitals ("Known to" is `KNOWN_TO`). `undefined` when no valid name can be made (fewer than three letters or digits,
 * or a first character that is not a letter). */
export function storedNameOf(label: string): string | undefined {
  const name = label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return name.length >= 3 && name.length <= MAX_NAME_CHARS && NAME.test(name) ? name : undefined;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v !== "";
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every(isText);

export interface TypeRow {
  name: string;
  from: string;
  to: string;
  status: string;
}

/** `CaseLinkTypesResponse` (`services/api/link_types.py`): each type in plain words; `undefined` when the body is not one. */
export function caseTypesOf(body: unknown): TypeRow[] | undefined {
  if (!isObject(body) || !Array.isArray(body["types"])) return undefined;
  const rows: TypeRow[] = [];
  for (const option of body["types"] as unknown[]) {
    if (!isObject(option) || !isObject(option["definition"])) return undefined;
    const d = option["definition"];
    if (!isText(d["name"]) || !isTexts(d["from"]) || !isTexts(d["to"])) return undefined;
    const proposal = option["proposal_id"];
    if (!(proposal === null || proposal === undefined || isText(proposal))) return undefined;
    if (d["hidden"] === true) continue;
    const label = typeof d["label"] === "string" ? d["label"] : undefined;
    rows.push({
      name: linkTypeName(d["name"], [{ name: d["name"], ...(label ? { label } : {}) }]),
      from: d["from"].join(" or "),
      to: d["to"].join(" or "),
      status: isText(proposal) ? LINK_TYPES_WORDS.proposed : LINK_TYPES_WORDS.inModel,
    });
  }
  return rows;
}

/** The ontology's entity types' names, in its order (`GET /v1/ontology`); `undefined` when the body has none to read. */
export function entityTypeNamesOf(body: unknown): string[] | undefined {
  if (!isObject(body) || !Array.isArray(body["entity_types"])) return undefined;
  const names = (body["entity_types"] as unknown[]).map((t) => (isObject(t) && isText(t["name"]) ? t["name"] : undefined));
  return names.every((n): n is string => n !== undefined) && names.length > 0 ? names : undefined;
}

/** `LinkEnds`, as written above, for the link asked: exactly its three fields. */
export function linkEndsOf(linkId: string, body: unknown): { from: string; to: string } | undefined {
  if (!isObject(body) || Object.keys(body).length !== 3 || body["link_id"] !== linkId || !isText(body["from_type"]) || !isText(body["to_type"])) return undefined;
  return { from: body["from_type"], to: body["to_type"] };
}

/** The route's 422 `proposal_refused`, said in the page's words, at the field it is about (`page` when it is about no one field). */
export function refusalOf(detail: string): { field: "label" | "reason" | "from" | "page"; says: string } {
  if (/already offered in this case/.test(detail)) return { field: "label", says: LINK_TYPES_WORDS.refusedTaken };
  if (/already a type in the ontology/.test(detail)) return { field: "label", says: LINK_TYPES_WORDS.refusedOntology };
  if (/already in this dataset's domain model/.test(detail)) return { field: "label", says: LINK_TYPES_WORDS.refusedModel };
  if (/type name is/.test(detail)) return { field: "label", says: LINK_TYPES_WORDS.refusedName };
  if (/Say why no type fits/.test(detail)) return { field: "reason", says: LINK_TYPES_WORDS.enterReason };
  if (/Each end/.test(detail)) return { field: "from", says: LINK_TYPES_WORDS.refusedEnds };
  // The case reads no dataset, or is a composite case: the route's own sentence, which names nothing stored.
  return { field: "page", says: detail };
}
