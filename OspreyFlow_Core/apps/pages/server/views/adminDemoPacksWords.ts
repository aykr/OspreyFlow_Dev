/**
 * Admin › Demo packs' words and the view it is drawn from, read-only (slice AD3w; ADR-114 Amendment 5, "Show and explain"; scenario DP).
 * Nothing here is a call or a right. Each pack is drawn from its named fields in React's words (`DemoPacks.tsx`); its command is the
 * Conduit's own, drawn as sent and never rebuilt; a case is named only where the Conduit says the reader can open it, and its id is never
 * shown. A body that is not a list of packs is not a view (rule 2).
 */

import { SERVICE } from "../serviceName.js";
export const ADMIN_DEMO_PACKS_WORDS = {
  title: "Admin: Demo packs",
  lede: `A demo pack is added on the machine ${SERVICE} runs on, with the command shown — this page never runs it. Each loads into a case of its own, with whoever adds it as its Author.`,
  realData: "Real personal data. Real people's email, not made up. The command shows what it is and asks you to accept it before anything is loaded.",
  licence: (licence: string, credit: string | null): string => `Licence: ${licence}${credit ? ` · Credit: ${credit}` : ""}`,
  loaded: (caseName: string): string => `Loaded, in “${caseName}”.`,
  notLoaded: "Not in any case you can open.",
  /** React's link words, with GOV.UK's "(opens in a new tab)" since the link keeps React's new tab. */
  download: (first: string, megabytes: number | null, newTab: boolean): string =>
    `Download ${first}'s file${newTab ? " (opens in a new tab)" : ""}${megabytes ? `, ${megabytes} MB, then give its path in the command` : ""}`,
  commandLabel: "The command that adds it",
  selectNote: "Select the command and copy it.",
  unreadable: "The demo packs could not be read just now. Nothing is shown. Try again in a few minutes.",
} as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === "string";
const optionalString = (v: unknown): boolean => v === undefined || v === null || isString(v);

export interface PackView {
  title: string;
  shows: string;
  realData: boolean;
  licence: string;
  loaded: { words: string; href: string } | null;
  download: { href: string; words: string } | null;
  command: string;
}

/** The packs as the page draws them, or `undefined` for a body that is not a list of packs. */
export function packsView(body: unknown): PackView[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const packs: PackView[] = [];
  for (const p of body) {
    if (!isObject(p) || !isString(p["id"]) || !isString(p["title"]) || !isString(p["shows"]) || !isString(p["licence"]) || !isString(p["case_name"]) || !isString(p["command"])) return undefined;
    if (!optionalString(p["attribution"]) || !optionalString(p["loaded_case_id"]) || !optionalString(p["source_page"])) return undefined;
    const source = isString(p["source_page"]) && p["source_page"].startsWith("https://") ? p["source_page"] : null;
    const size = typeof p["size_bytes"] === "number" && p["size_bytes"] > 0 ? Math.round(p["size_bytes"] / 1e6) : null;
    packs.push({
      title: p["title"],
      shows: p["shows"],
      realData: p["real_data"] === true,
      licence: ADMIN_DEMO_PACKS_WORDS.licence(p["licence"], isString(p["attribution"]) ? p["attribution"] : null),
      // Named only where the Conduit says the reader can open the case: naming another would disclose that it exists.
      loaded: isString(p["loaded_case_id"]) ? { words: ADMIN_DEMO_PACKS_WORDS.loaded(p["case_name"]), href: `/cases/graph?case=${encodeURIComponent(p["loaded_case_id"])}` } : null, // Opening a case opens its graph (R54).
      download: source === null ? null : { href: source, words: ADMIN_DEMO_PACKS_WORDS.download(p["title"].split(" ")[0] ?? p["title"], size, true) },
      command: p["command"],
    });
  }
  return packs;
}
