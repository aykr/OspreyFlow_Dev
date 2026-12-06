// Add many from a list (ADR-128 decision 1, B2): the Glass's side of `POST
// /v1/investigations/{id}/working-set/add-by-identifiers`. It sends the typed strings and receives
// four counts and, once the analyst confirms, the delta to draw. It is never given an identifier
// back, a source-system identifier least of all (rule 7), and what it says of a refusal carries the
// figure and says nothing was added (rule 2).
import type { WorkingSetDelta } from "../workingset/models";

/** The most identifiers one request reads; the Conduit refuses more by name. */
export const MAX_IDENTIFIERS = 5000;

export interface IdentifierCounts {
  read: number;
  found: number;
  matched_nothing: number;
  repeated: number;
  /** Found, but more records than the lookup reads share the value, so which one is meant could
   * not be decided; said, never left out (rule 2). Absent from an older Conduit. */
  undecided?: number;
  /** How many different records were found: a repeat, or a second identifier of one record, is
   * found again but added once (build order step 18c, D7). Absent from an older Conduit. */
  records?: number;
  /** Of `matched_nothing`, those that are none of the four kinds read (a name, a record id), so
   * never looked up; decided by the text alone (ADR-128 Amendment 7). Absent from an older Conduit. */
  unread?: number;
}

export interface AddedFromList {
  counts: IdentifierCounts;
  delta: WorkingSetDelta;
}

/** A refusal or failure, already in words for the analyst. */
export class AddFromListError extends Error {}

const NUMBER = new Intl.NumberFormat("en-GB");

function noun(count: number, one: string, many: string): string {
  return `${NUMBER.format(count)} ${count === 1 ? one : many}`;
}

/** "40 identifiers read. 38 found. 2 matched nothing you can see. 1 repeated." */
export function countSentence(counts: IdentifierCounts): string {
  return (
    `${noun(counts.read, "identifier", "identifiers")} read. ` +
    `${NUMBER.format(counts.found)} found` +
    (counts.records !== undefined && counts.records < counts.found
      ? `, naming ${noun(counts.records, "different record", "different records")}. `
      : ". ") +
    `${NUMBER.format(counts.matched_nothing)} matched nothing you can see. ` +
    (counts.unread
      ? `${NUMBER.format(counts.unread)} of those ${counts.unread === 1 ? "is not" : "are not"} a prison number, National Insurance number, phone number or account reference, so ${counts.unread === 1 ? "it was" : "they were"} not looked up. `
      : "") +
    (counts.undecided
      ? `${NUMBER.format(counts.undecided)} could not be told apart: too many records share it. `
      : "") +
    `${NUMBER.format(counts.repeated)} repeated.`
  );
}

function firstCell(line: string): string {
  if (line.startsWith('"')) {
    let out = "";
    for (let i = 1; i < line.length; i += 1) {
      if (line[i] === '"') {
        if (line[i + 1] === '"') {
          out += '"';
          i += 1;
        } else {
          return out;
        }
      } else {
        out += line[i];
      }
    }
    return out;
  }
  const comma = line.indexOf(",");
  return comma === -1 ? line : line.slice(0, comma);
}

/** The names a header row's first cell takes, lower-cased. A first row of a `.csv` whose first cell
 * is one of these is a header, not an identifier, and is dropped; anything else is kept, since an
 * identifier can look like nothing in particular. */
const HEADER_NAMES: ReadonlySet<string> = new Set([
  "id",
  "identifier",
  "identifiers",
  "value",
  "values",
  "reference",
  "number",
  "prison number",
  "prison_number",
  "prisonnumber",
]);

/** The list a chosen file holds: a `.csv`'s first column without its header row (the first
 * non-blank row, when its first cell is a known column name, `HEADER_NAMES`), a `.txt` as it is
 * (its lines are the list, and may be separated by commas or spaces too). A leading byte-order mark
 * is dropped. */
export function listFromFile(name: string, text: string): string {
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = body.split(/\r?\n/);
  const isCsv = name.toLowerCase().endsWith(".csv");
  const cells = (isCsv ? lines.map(firstCell) : lines).map((cell) => cell.trim()).filter((cell) => cell !== "");
  if (isCsv && cells.length > 0 && HEADER_NAMES.has(cells[0]!.toLowerCase())) cells.shift();
  return cells.join("\n");
}

function refusal(status: number, body: Record<string, unknown>, what: string): AddFromListError {
  if (body.error === "too_many_identifiers") {
    return new AddFromListError(
      `${NUMBER.format(Number(body.received ?? 0))} identifiers is more than one request reads, which is ` +
        `${NUMBER.format(Number(body.cap ?? MAX_IDENTIFIERS))}. Nothing was added. Split the list and add it in parts.`,
    );
  }
  if (body.error === "limit_exceeded") {
    return new AddFromListError(
      `Too many for the canvas: ${NUMBER.format(Number(body.would_be ?? 0))} ${String(body.cap_kind ?? "nodes")} ` +
        `against a limit of ${NUMBER.format(Number(body.cap ?? 0))}. Nothing was added. ` +
        "You can save a smaller view of the case, filter it to part, or promote the list to a batch.",
    );
  }
  if (status === 403) return new AddFromListError("Adding to this case needs Editor access.");
  return new AddFromListError(`${what} (${status}).`);
}

async function post(
  apiBaseUrl: string,
  bearerToken: string,
  investigationId: string,
  text: string,
  confirm: boolean,
  withLinks: boolean,
): Promise<{ counts: IdentifierCounts; added: { delta: WorkingSetDelta } | null }> {
  let response: Response;
  try {
    response = await fetch(
      `${apiBaseUrl}/v1/investigations/${encodeURIComponent(investigationId)}/working-set/add-by-identifiers`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${bearerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ identifiers: [text], confirm, with_links: withLinks }),
      },
    );
  } catch {
    throw new AddFromListError("The server could not be reached.");
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    throw refusal(response.status, body, confirm ? "The list could not be added" : "The list could not be read");
  }
  return (await response.json()) as { counts: IdentifierCounts; added: { delta: WorkingSetDelta } | null };
}

/** Counts a list and adds nothing. */
export async function countIdentifiers(
  apiBaseUrl: string,
  bearerToken: string,
  investigationId: string,
  text: string,
): Promise<IdentifierCounts> {
  return (await post(apiBaseUrl, bearerToken, investigationId, text, false, false)).counts;
}

/** Adds a list the analyst has seen counted: by default the nodes alone, with `withLinks` the links
 * among them and what is already drawn too. */
export async function addIdentifiers(
  apiBaseUrl: string,
  bearerToken: string,
  investigationId: string,
  text: string,
  withLinks: boolean,
): Promise<AddedFromList> {
  const answer = await post(apiBaseUrl, bearerToken, investigationId, text, true, withLinks);
  if (!answer.added) throw new AddFromListError("The list could not be added (nothing came back).");
  return { counts: answer.counts, delta: answer.added.delta };
}
