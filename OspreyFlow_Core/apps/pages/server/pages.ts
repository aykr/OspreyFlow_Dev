/**
 * The route-module convention (ADR-152 decision 6): a page is a module exporting `{ id, path, methods, handler }`.
 *
 * - `id` is the page's row in `FUNCTIONS.yaml`: the function it gives the GOV.UK tree parity with, so a page that names no
 *   row is a page nobody planned;
 * - `path` is a plain path (no pattern), not one the server owns, and claimed by no other page;
 * - `methods` are the methods the page answers, and no others (a method not listed is a page that is not there);
 * - `handler` builds the page's view model and renders its template;
 * - `trees` names the tree or trees that serve the page (ADR-152 decision 7; slice GR2a). Every tree's pages are in the one list
 *   (`pageList.ts`), and the service registers the ones that name the tree it was started with (`OSPREY_PAGES_TREE`). Since 0.7.5
 *   (slice D4) the GOV.UK tree is the only one, and a page that names none is its page; the Default tree and its pages are gone.
 * - `place` says which Studio place (or Admin section) the page is, when it is one (slice F1). The Studio frame draws its tabs
 *   from the places of the pages its tree serves (`placesOf`), so turning a place into a page edits only the page's own module
 *   and the union-merged page list, never a shared list of places; a place no page of the tree names still opens the
 *   workspace. Within a tree a place belongs to one page.
 *
 * The server registers every page through `registerPages`, which checks the list when the app is made, so a mistake is a
 * refusal to start, in words, and never a route that quietly does the wrong thing. Every page route sits behind the
 * session (an unsigned request is sent to sign-in, as the home page sends it) and, being registered after the anti-forgery
 * check, behind that for every method but GET: nothing a page's author writes can leave either out.
 */
import { gatherEntries } from "./gathered.js";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { RequestHandler, Router } from "express";

import { PAGES_TREES } from "./config.js";
import type { PagesTree } from "./config.js";
import { PLACES } from "./views/studioWords.js";
import type { StudioPlace } from "./views/studioWords.js";

export type PageMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** A Studio place (one of `PLACES`' five) or an Admin section (its id, as AD3c's index will draw it). */
export type PagePlace = { area: "studio"; id: StudioPlace } | { area: "admin"; id: string };
export type PlaceArea = PagePlace["area"];

export interface PageModule {
  id: string;
  path: string;
  methods: readonly PageMethod[];
  handler: RequestHandler;
  /** The tree or trees that serve the page: the GOV.UK tree, the only one since slice D4, when left out. */
  trees?: readonly PagesTree[];
  /**
   * The page takes a browser's file upload as a `multipart/form-data` POST (slice IS5a). Its handler must read the body
   * with `readUploadForm` (`upload.ts`), which checks the anti-forgery token as the form's first part before any file is
   * read: the check in `csrf.ts` leaves a multipart body of exactly these paths to it. Needs POST among `methods`.
   */
  upload?: boolean;
  /** The Studio place or Admin section the page is, when it is one (slice F1): the frame's tabs follow it in this page's trees. */
  place?: PagePlace;
  /**
   * The most bytes a url-encoded form POSTed to this page may hold, when the page needs more than every other page's 16 kB
   * (slice IS4d: a pipeline's definition and its working copy are sent as form fields). At most `MAX_FORM_BYTES`; needs POST.
   */
  formBytes?: number;
  /**
   * The most fields such a form may hold, when the page needs more than the parser's usual 1,000 (FC11: Review submitted data posts
   * two a chosen item, up to the route's 500). At most `MAX_FORM_FIELDS`; needs `formBytes`.
   */
  formFields?: number;
  /** The page's own words for a form past its limits (a 413), said in place of the bare "not understood": what it can take. */
  formTooLarge?: { title: string; message: string };
}

/** The most fields a page may ask for its forms (`formFields`). */
export const MAX_FORM_FIELDS = 5000;

/** The most a page may ask for its forms (`formBytes`): a pipeline's definition, twice, url-encoded, fits well inside it. */
export const MAX_FORM_BYTES = 1024 * 1024;

/** A page list that cannot be served: the message says which page and what is wrong, in words. */
export class PageRegistrationError extends Error {
  override name = "PageRegistrationError";
}

/**
 * A plain path is lower case with no trailing slash. Express matches a route ignoring case and an optional trailing slash, so
 * `/studio`, `/Studio` and `/studio/` are one route: allowing them would let two pages claim one route under two spellings (the
 * later never reached), and a page take `/Healthz`, which the health route answers first. Refusing the spellings, rather than
 * comparing paths after folding them, leaves one spelling for a path everywhere it is written (a link, a test, a log line).
 */
const PLAIN_PATH = /^\/(?:[a-z0-9._~-]+(?:\/[a-z0-9._~-]+)*)?$/;
const METHODS: readonly string[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];
/** Paths the server answers itself: a page may not take one, or sit under one (`/` is the home page). */
const OWNED = ["/session", "/healthz", "/assets/pages", "/assets/govuk", "/v1"];
/** `FUNCTIONS.yaml` beside the package (`dist/FUNCTIONS.yaml` in the build, which copies it). */
const FUNCTIONS_FILE = fileURLToPath(new URL("../FUNCTIONS.yaml", import.meta.url));

/** The ids of `FUNCTIONS.yaml`'s rows: each `  - id: <slug>` line of its `functions:` list. */
export function functionIdsFromFile(file: string = FUNCTIONS_FILE): ReadonlySet<string> {
  if (!existsSync(file)) throw new PageRegistrationError(`FUNCTIONS.yaml could not be read at ${file}, so no page's id can be checked`);
  // 0.7.5 (slice L2): the base file, then each batch's own file in `functions.d/` beside it; an id given twice is refused.
  const ids = new Set(gatherEntries(file, join(dirname(file), "functions.d"), /^ {2}- id: (\S+)\s*$/m));
  if (ids.size === 0) throw new PageRegistrationError(`FUNCTIONS.yaml at ${file} has no rows, so no page's id can be checked`);
  return ids;
}

/** The trees a page is served by: the GOV.UK tree, the only one (slice D4), when it names none. */
export function treesOf(page: PageModule): readonly PagesTree[] {
  return page.trees ?? ["govuk"];
}

/** Whether `tree` serves `page`. */
export function servedBy(page: PageModule, tree: PagesTree): boolean {
  return treesOf(page).includes(tree);
}

function owned(path: string): boolean {
  return path === "/" || OWNED.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/** Throws, in words, for the first fault in the list: each tree's pages are checked as a list of their own. */
function check(pages: readonly PageModule[], known: ReadonlySet<string>): void {
  for (const page of pages) {
    const where = `the page ${JSON.stringify(page.id)} at ${JSON.stringify(page.path)}`;
    const trees: readonly unknown[] = treesOf(page);
    if (trees.length === 0) {
      throw new PageRegistrationError(`${where} names no tree: name ${PAGES_TREES.join(" or ")}, or leave \`trees\` out for the GOV.UK tree.`);
    }
    for (const tree of trees) {
      if (!PAGES_TREES.some((name) => name === tree)) {
        throw new PageRegistrationError(`${where} names the tree ${JSON.stringify(tree)}, which the service does not have: use ${PAGES_TREES.join(" or ")}.`);
      }
    }
  }
  for (const tree of PAGES_TREES) checkTree(pages.filter((page) => servedBy(page, tree)), known);
}

const AREA_NAMES: Record<PlaceArea, string> = { studio: "Studio place", admin: "Admin section" };
const STUDIO_IDS: readonly string[] = PLACES.map((place) => place.id);

/** A place a page names must be one the frame can draw: a known area, and in the Studio one of its five places. */
function checkPlace(page: PageModule, where: string): void {
  const place: unknown = page.place;
  if (place === undefined) return;
  const area = (place as { area?: unknown } | null)?.area;
  const id = (place as { id?: unknown } | null)?.id;
  if (area !== "studio" && area !== "admin") {
    throw new PageRegistrationError(`${where} names the area ${JSON.stringify(area)} for its place, which is not one: use studio or admin.`);
  }
  if (typeof id !== "string" || id === "") throw new PageRegistrationError(`${where} names a place with no id.`);
  if (area === "studio" && !STUDIO_IDS.includes(id)) {
    const five = `${STUDIO_IDS.slice(0, -1).join(", ")} or ${STUDIO_IDS[STUDIO_IDS.length - 1] ?? ""}`;
    throw new PageRegistrationError(`${where} names the Studio place ${JSON.stringify(id)}, which is not one of the Studio's places: ${five}.`);
  }
}

function checkTree(pages: readonly PageModule[], known: ReadonlySet<string>): void {
  const byPath = new Map<string, PageModule>();
  const byId = new Map<string, PageModule>();
  const byPlace = new Map<string, PageModule>();
  for (const page of pages) {
    const where = `the page ${JSON.stringify(page.id)} at ${JSON.stringify(page.path)}`;
    if (typeof page.id !== "string" || !known.has(page.id)) {
      throw new PageRegistrationError(
        `${where} names an id that is not a row of FUNCTIONS.yaml. A page's id is its FUNCTIONS.yaml row; add the row first.`,
      );
    }
    if (typeof page.path !== "string" || !PLAIN_PATH.test(page.path) || page.path.includes("//") || page.path.split("/").includes("..")) {
      throw new PageRegistrationError(
        `${where} has a path that is not a plain path: write it with lower-case letters, digits and hyphens, starting with a slash and ending with none.`,
      );
    }
    if (owned(page.path)) {
      throw new PageRegistrationError(`${where} takes a path the server answers itself (the home page, /session, /healthz, /assets/pages and /v1).`);
    }
    if (page.upload === true && !page.methods.includes("POST")) {
      throw new PageRegistrationError(`${where} takes an upload but does not answer POST: a file is sent by a POST.`);
    }
    if (page.methods.length === 0) throw new PageRegistrationError(`${where} lists no method: say which of GET, POST, PUT, PATCH and DELETE it answers.`);
    for (const method of page.methods) {
      if (!METHODS.includes(method)) {
        throw new PageRegistrationError(`${where} lists the method ${String(method)}, which a page cannot answer: use GET, POST, PUT, PATCH or DELETE.`);
      }
    }
    const sameId = byId.get(page.id);
    if (sameId) {
      throw new PageRegistrationError(`the id ${page.id} is used by more than one page (${sameId.path} and ${page.path}): a page is one row of FUNCTIONS.yaml.`);
    }
    const samePath = byPath.get(page.path);
    if (samePath) {
      throw new PageRegistrationError(
        `two pages claim the path ${page.path}: ${samePath.id} and ${page.id}. A path belongs to one page, whatever methods each lists.`,
      );
    }
    checkPlace(page, where);
    if (page.place) {
      const key = `${page.place.area}:${page.place.id}`;
      const samePlace = byPlace.get(key);
      if (samePlace) {
        throw new PageRegistrationError(
          `two pages claim the ${AREA_NAMES[page.place.area]} ${JSON.stringify(page.place.id)}: ${samePlace.id} at ${samePlace.path} and ${page.id} at ${page.path}. A place is one page in a tree.`,
        );
      }
      byPlace.set(key, page);
    }
    byId.set(page.id, page);
    byPath.set(page.path, page);
  }
}

/** What `createApp` keeps as `app.locals["places"]`: each area's places in the tree it serves, by id, with the page's path. */
export type Places = Readonly<Record<PlaceArea, ReadonlyMap<string, string>>>;

/**
 * Each place of `area` that a page `tree` serves names, and that page's path (slice F1). A place no page of the tree names is
 * not in the map: the frame then sends its tab to the workspace. Read from the page list alone, never from a request or the
 * Conduit, so it is the same for every person and asks nothing of anyone.
 */
export function placesOf(pages: readonly PageModule[], tree: PagesTree, area: PlaceArea): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  for (const page of pages) {
    if (page.place?.area === area && servedBy(page, tree)) found.set(page.place.id, page.path);
  }
  return found;
}

/** The paths of the pages that take a file upload: the anti-forgery check leaves a multipart body there to the page's own reader. */
export function uploadPathsOf(pages: readonly PageModule[]): ReadonlySet<string> {
  return new Set(pages.filter((page) => page.upload === true).map((page) => page.path));
}

/** The paths whose pages ask for a larger form (`formBytes`), each with its limit; a value past `MAX_FORM_BYTES` is refused at start. */
export function formLimitsOf(pages: readonly PageModule[]): ReadonlyMap<string, number> {
  const limits = new Map<string, number>();
  for (const page of pages) {
    if (page.formBytes === undefined) continue;
    if (!Number.isInteger(page.formBytes) || page.formBytes <= 0 || page.formBytes > MAX_FORM_BYTES || !page.methods.includes("POST")) {
      throw new PageRegistrationError(`${page.id} at ${page.path} asks for forms of ${String(page.formBytes)} bytes: at most ${MAX_FORM_BYTES}, and only with POST.`);
    }
    limits.set(page.path, page.formBytes);
  }
  for (const page of pages) {
    if (page.formFields === undefined) continue;
    if (!Number.isInteger(page.formFields) || page.formFields <= 0 || page.formFields > MAX_FORM_FIELDS || page.formBytes === undefined) {
      throw new PageRegistrationError(`${page.id} at ${page.path} asks for forms of ${String(page.formFields)} fields: at most ${MAX_FORM_FIELDS}, and only with formBytes.`);
    }
  }
  return limits;
}

/** The pages' own field limits (`formFields`), by path. */
export function formFieldsOf(pages: readonly PageModule[]): ReadonlyMap<string, number> {
  return new Map(pages.flatMap((page) => (page.formFields === undefined ? [] : [[page.path, page.formFields] as const])));
}

/** The pages' own words for a form past their limits (`formTooLarge`), by path. */
export function formTooLargeOf(pages: readonly PageModule[]): ReadonlyMap<string, { title: string; message: string }> {
  return new Map(pages.flatMap((page) => (page.formTooLarge === undefined ? [] : [[page.path, page.formTooLarge] as const])));
}

/** Sends a request with no session to sign-in, as the home page does, before the page's handler is reached. */
const signedIn: RequestHandler = (req, res, next) => {
  if (!req.session?.auth) {
    res.redirect(302, "/session/sign-in");
    return;
  }
  next();
};

/**
 * Checks the whole list now (every tree's pages, each tree's as a list of its own) and returns the function that mounts the
 * pages `tree` serves, and no others: a route a tree has no page for is not registered, so it answers as a path nothing serves,
 * as it did before there was a second tree. The router it is given is the one behind the headers, the session and the
 * anti-forgery check.
 */
export function registerPages(pages: readonly PageModule[], known?: ReadonlySet<string>, tree: PagesTree = "govuk"): (router: Router) => void {
  check(pages, known ?? (pages.length > 0 ? functionIdsFromFile() : new Set()));
  return (router) => {
    for (const page of pages.filter((candidate) => servedBy(candidate, tree))) {
      for (const method of page.methods) {
        router[method.toLowerCase() as "get" | "post" | "put" | "patch" | "delete"](page.path, signedIn, page.handler);
      }
    }
  };
}
