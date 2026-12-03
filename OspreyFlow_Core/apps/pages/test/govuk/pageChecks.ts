/**
 * Reading a rendered GOV.UK page in a test, and the checks every read-only page of the graph's extras makes of it (slice GG4g: the
 * Explore and Find connections pages; scenario EX). Each check returns its faults in words, so the same function reads the real page
 * and each planted one (rule 15). The forms of the timeline's test (`timeline.test.ts`), written once here for the two pages' tests.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { onTestFinished } from "vitest";
import { withoutCaseBar } from "../support/caseBar.js";

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): a page's own checks are of its own content.
export const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
export const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
export const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
export const unescape = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
export const textOf = (html: string): string => unescape(html.replace(/<script\b[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());

export function mainOf(html: string): string {
  const found = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
export const mainText = (html: string): string => textOf(mainOf(html));

/** The text of the section headed by the `h2` with this id, to the next `h2`. */
export function sectionOf(html: string, id: string): string {
  const main = mainOf(html);
  const at = main.indexOf(`<h2 id="${id}"`);
  if (at === -1) return "";
  const next = main.indexOf("<h2 ", at + 1);
  return main.slice(at, next === -1 ? main.length : next);
}

/** Each list item's words, in order, of the lists in some markup. */
export const itemsOf = (html: string): string[] => [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1] as string));
/** Each paragraph's words. */
export const paragraphsOf = (html: string): string[] => [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => textOf(m[1] as string));

export interface Stop {
  tag: string;
  href: string | undefined;
  text: string;
}
export function focusable(html: string): Stop[] {
  const stops: Stop[] = [];
  for (const m of strip(html).matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>|<(input|select|textarea)\b([^>]*)>/g)) {
    const tag = (m[1] ?? m[4]) as string;
    const attrs = (m[2] ?? m[5]) as string;
    if (tag === "input" && /\stype="hidden"/.test(attrs)) continue;
    if (tag === "a" && attr(attrs, "href") === undefined) continue;
    const href = attr(attrs, "href");
    stops.push({ tag, href: href === undefined ? undefined : unescape(href), text: textOf(m[3] ?? "") });
  }
  return stops;
}
/** The links of the main landmark, by their words and address. */
export const linksOf = (html: string): { text: string; href: string }[] =>
  [...mainOf(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({ text: textOf(m[2] as string), href: unescape(attr(m[1] as string, "href") ?? "") }));

export const headings = (html: string): { level: number; text: string }[] =>
  [...strip(html).matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: textOf(m[3] as string) }));

export interface Table {
  caption: string;
  columns: string[];
  rows: { head: string; cells: string[] }[];
}
export function tablesOf(html: string): Table[] {
  return [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)].map((t) => {
    const inner = t[1] as string;
    const caption = textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner)?.[1] ?? "");
    const head = /<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "";
    const columns = [...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1] as string));
    const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "";
    const rows = [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((row) => {
      const cells = [...(row[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string));
      return { head: cells[0] ?? "", cells: cells.slice(1) };
    });
    return { caption, columns, rows };
  });
}

/** Every fault in a page's structure: one `h1` and none skipped, the skip link first to the one main landmark, each table captioned
 * with header cells, every radio group a fieldset with a legend, and no form but the sign-out and those `forms` names
 * (`"get /cases/connections"`). */
export function structureProblems(html: string, forms: readonly string[] = []): string[] {
  const page = strip(html);
  const found: string[] = [];
  if (!/<html\b[^>]*\slang="en-GB"/.test(page)) found.push('the page is not lang="en-GB"');
  if (!/<title>[^<]+<\/title>/.test(page)) found.push("the page has no title");
  const mains = [...page.matchAll(/<main\b([^>]*)>/g)];
  if (mains.length !== 1) found.push(`the page has ${mains.length} main landmarks, not one`);
  const mainId = attr((mains[0]?.[1] as string | undefined) ?? "", "id");
  const first = focusable(page)[0];
  if (!first || first.href !== `#${mainId}` || !/skip to main content/i.test(first.text)) found.push("the first stop is not the skip link");
  const h = headings(mainOf(page));
  if (h.filter((x) => x.level === 1).length !== 1) found.push("the main landmark has not one heading of the first level");
  h.forEach((x, i) => {
    const before = h[i - 1]?.level ?? 0;
    if (x.level > before + 1) found.push(`the heading ${JSON.stringify(x.text)} skips from level ${before} to ${x.level}`);
  });
  for (const t of mainOf(page).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)) {
    const inner = t[1] as string;
    const caption = /<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner);
    if (!caption || textOf(caption[1] as string) === "") found.push("a table has no caption");
    const head = /<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner);
    const heads = head ? [...(head[1] as string).matchAll(/<th\b([^>]*)>/g)] : [];
    if (heads.length === 0 || heads.some((c) => attr(c[1] as string, "scope") !== "col")) found.push('a table has a column header that is not a th scope="col"');
    for (const row of (/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
      const firstCell = /<(th|td)\b([^>]*)>/.exec(row[1] as string);
      if (!firstCell || firstCell[1] !== "th" || attr(firstCell[2] as string, "scope") !== "row") found.push('a table row does not start with a th scope="row"');
    }
  }
  const main = mainOf(page);
  const radios = [...main.matchAll(/<input\b[^>]*type="radio"[^>]*>/g)].length;
  const inFieldsets = [...main.matchAll(/<fieldset\b[^>]*>([\s\S]*?)<\/fieldset>/g)].reduce((n, f) => {
    if (!/<legend\b[^>]*>[\s\S]*?\S[\s\S]*?<\/legend>/.test(f[1] as string)) found.push("a fieldset has no legend");
    return n + [...(f[1] as string).matchAll(/<input\b[^>]*type="radio"[^>]*>/g)].length;
  }, 0);
  if (radios !== inFieldsets) found.push("a radio is outside a fieldset");
  for (const input of main.matchAll(/<input\b([^>]*)>/g)) {
    const a = input[1] as string;
    if (attr(a, "type") === "hidden") continue;
    const id = attr(a, "id");
    if (!id || !new RegExp(`<label\\b[^>]*for="${id}"`).test(main)) found.push(`an input (${attr(a, "name") ?? "?"}) has no label of its own`);
  }
  const allowed = new Set(["post /session/sign-out", ...forms]);
  const seen = [...page.matchAll(/<form\b([^>]*)>/g)].map((f) => `${attr(f[1] as string, "method") ?? ""} ${attr(f[1] as string, "action") ?? ""}`);
  for (const f of seen) if (!allowed.has(f)) found.push(`a form that is not the sign-out or the page's own: ${f}`);
  return found;
}

/** Every thing in a page that needs a script, an inline rule or a tab stop out of order. */
export function scriptsOffProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  for (const s of page.matchAll(/<script\b([^>]*)>/g)) if (attr(s[1] as string, "type") !== "application/json") found.push("a script element that is not a data block");
  if (/<[^>]*\son[a-z]+\s*=/i.test(page)) found.push("an event-handler attribute");
  if (/<[^>]*\sstyle\s*=/i.test(page)) found.push("an inline style attribute");
  if (/<style\b/i.test(page)) found.push("a style element");
  if (/<[^>]*javascript:/i.test(page)) found.push("a javascript: address");
  if (/innerHTML/.test(page)) found.push("innerHTML");
  for (const t of page.matchAll(/\stabindex="(-?\d+)"/g)) if (Number(t[1]) > 0) found.push(`a tab stop of ${t[1] as string}`);
  return found;
}

/** The refusal must be the unknown path's page, byte for byte but for the script nonce. */
export const refusalProblems = (refused: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  refused.status === unknown.status && withoutNonce(refused.text) === withoutNonce(unknown.text) ? [] : ["the refusal is not the page of a path nothing serves"];

/** An address where no Conduit answers, with a count of the connections it refused. */
export interface HeldClosedAddress {
  url: string;
  dropped: () => number;
}

/**
 * An address where no Conduit answers, for a case's "the Conduit cannot be reached" world. It keeps its port until the case ends and
 * drops each connection before a byte is read or written, so the page's read fails at the network, and no other test's server can
 * take the port and answer in its place. (It used to free a port and hand it back: in a parallel run another test's server could take
 * that port first, and DR11 once got that server's 401 instead of its 502.) It closes itself when the case ends, so it must be made
 * inside a case. `dropped` lets a case show the page really tried it.
 */
export async function heldClosedAddress(): Promise<HeldClosedAddress> {
  let dropped = 0;
  const server = createServer();
  server.on("connection", (socket) => {
    dropped += 1;
    socket.destroy();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}`, dropped: () => dropped };
}

/** `heldClosedAddress`'s address alone. */
export async function closedAddress(): Promise<string> {
  return (await heldClosedAddress()).url;
}

export const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
