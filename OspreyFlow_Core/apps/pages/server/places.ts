/**
 * The places in the GOV.UK header, and the context banner under it (slice HM2; ADR-145 decisions 1 to 3: "A switcher in the top bar
 * lists the places the person's roles open", and "Under the GOV.UK brand (N3), the switcher is part of the GOV.UK header and the
 * banner is a GOV.UK notification banner").
 *
 * - **The places** are the shared table's (`packages/glass-shared/src/shell/places.ts`, the React switcher's): `placesFor` over the
 *   person's rights, read once per render from `GET /v1/me/rights` as the person. A place is linked only when the tree serves its
 *   page (its path is in `tree-govuk/routes.yaml`): a link to a path nothing serves would be a dead link. **Hiding is never the
 *   control**: each page's own read decides, and the Conduit refuses whatever a place's routes need.
 * - **When it is read: after the page module has decided** (the brief's question 1 (a)). The read is made inside `res.render`, and
 *   only for a page answering below 400 with its own view: the 404 page, every refusal and every error page are rendered with no
 *   read and no places, so a refused read is the 404 page byte for byte for every reader, whatever their rights (AP5's rule).
 * - **A read that fails** (the Conduit unreachable, an answer that is not the route's, a 401, the session not renewable) draws no
 *   places and no banner and says nothing: the page is what it was before this part, and a 401 is the page's own to answer.
 * - **Where you are** (0.7.5 group 4: FRAME_SKETCH_v3's context bar, which replaced the notification banner) is the page's place,
 *   linked to its first page, then the case's name where the page is a case's (a page at or under `/cases` whose query names `case`,
 *   or one of the pages outside it that `caseBar.ts`'s `carriesTheCase` lists with a case chosen, `chosenCaseOf`: the page's own
 *   `frameCase` first, an alert's, else the address's `case`; R223 P2): from the page's own view
 *   (`view.name` on About this case and the graph, the case it already read), else the name the page's render hands over (`caseName`)
 *   from a read it made of its own, the case or the case list; else the frame reads the person's own case list once (`GET
 *   /v1/investigations`, no filter), or reuses the page's own read of it in the same request (`requestReads.ts`), and takes the name from it (the owner's answer of 5 December 2026, 12:21, S2 (ii), which replaces
 *   HM2's question 2 (a) for this crumb). The list holds only the cases the person holds a level on, so a case they cannot open is never
 *   named (rule 3); a list refused or unreadable names nothing and leaves the frame as it is. No count is drawn beside a place
 *   (question 3 (a)). `views/context-bar.njk` draws it as a breadcrumb line.
 *
 * Nothing is drawn under the Default tree, and nothing is read for it.
 */
import { gatherEntries } from "./gathered.js";
import { caseListRead } from "./requestReads.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { RequestHandler } from "express";

import { PLACE_NAME, placesFor } from "@ospreyflow/glass-shared";
import type { PlaceId } from "@ospreyflow/glass-shared";

import { conduitFor, v1 } from "./conduit.js";
import { sectionsFor, treeFor } from "./navSections.js";
import { carriesTheCase } from "./caseBar.js";
import { caseTabsForRights } from "./caseTabs.js";
import type { CaseTabs } from "./caseTabs.js";
import type { ForwardSettings } from "./config.js";
import { CASE_BAR_WORDS } from "./views/caseBarWords.js";

/** Each place's GOV.UK page, in the order a place's own page is chosen when it has more than one (Admin's `/admin` once it exists). */
export const PLACE_PAGES: Readonly<Record<PlaceId, readonly string[]>> = {
  glass: ["/cases"],
  ingest: ["/studio"],
  rules: ["/alert-queue"],
  admin: ["/admin", "/admin/people"],
};

/** Which place a path is in: its own page and everything under it. Rules and alerts is its tree's pages (`views/rulesAndAlertsNav.ts`):
 * the queue, an alert (`/alerts`), Alert rules (`/rules`), Hotlists (`/watches`), and Reports (`/reports`) (0.7.5 group 4, the
 * frame review's M1: the service navigation marks the place current and "Where you are" names it on each). Help and the statements page
 * are in no place. */
const PLACE_OF_PATH: readonly [string, PlaceId][] = [
  ["/cases", "glass"],
  ["/studio", "ingest"],
  ["/alert-queue", "rules"],
  ["/alerts", "rules"],
  ["/rules", "rules"],
  ["/watches", "rules"],
  // Reports belongs to a case, under Analyse networks (owner, 5 December 2026, 14:55).
  ["/reports", "glass"],
  // Connection strength is a case's tool, under Analyse networks like Reports (R223 P2; it named the page, not the case, before).
  ["/connection-strength", "glass"],
  ["/admin", "admin"],
];

export function placeOfPath(path: string): PlaceId | null {
  const found = PLACE_OF_PATH.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  return found ? found[1] : null;
}

export interface PlaceLink {
  name: string;
  href: string;
  current: boolean;
}

/** Where the page is, for the context bar's breadcrumb: its place (named and linked), then the case's name on a case's page. */
export interface WhereView {
  place: { name: string; href: string | null } | null;
  /** Whether the page is a case's (its query names `case`): the place is then a parent crumb, a link. */
  inCase: boolean;
  caseName: string | null;
  /** The page's own leaf in its place's side tree (Rules and alerts' current leaf), the last crumb after the place: the final prototype's
   * "Where you are: Rules and alerts › Open alerts" (hold review S2). `undefined` on a page that is no leaf. */
  here?: string;
}

export interface PlacesView {
  links: PlaceLink[];
  where: WhereView;
  /** Whether the person's rights open Load data (`places.json`'s ingest place): a link into dataset work (Load data) is drawn on an
   * analyst's screens only where this holds (the owner's R109: "All dataset level features are for the data engineers"). Presentation
   * only: Load data's own routes refuse whoever they refuse. */
  loadData: boolean;
}

/**
 * The places whose first page opens on the chosen case (the owner's R109; ADR-146 Amendment 8): Rules and alerts, whose every page is a
 * case's. Analyse networks' first page is the case list, where a case is chosen; Load data is dataset work and Admin the deployment's, so
 * neither carries a case.
 */
const CARRIES_THE_CASE: ReadonlySet<PlaceId> = new Set<PlaceId>(["rules"]);

/** The links for these rights (`null`: unread): each section the person can open a page of, linked to the first such page the tree serves
 * (the owner's answer of 5 December 2026, 12:21, point 3; `navSections.ts`), in the menu's order (`order`), and, with a case chosen
 * (`chosenCase`), Rules and alerts on it (R109). The case is the reader's own address's, so carrying it tells them nothing; the page it
 * opens asks the Conduit as them. */
export function placeLinks(
  rights: ReadonlySet<string> | null,
  served: ReadonlySet<string>,
  current: PlaceId | null,
  chosenCase: string | null = null,
  order: readonly PlaceId[] = [],
): PlaceLink[] {
  if (rights === null) return [];
  // B2 FC13 (R101): in the menu's order, as Admin › Menu keeps it and the rights answer gives it; a place it does not name keeps its own.
  const rank = (place: PlaceId): number => (order.includes(place) ? order.indexOf(place) : order.length);
  const sections = [...sectionsFor(rights, served)].sort((a, b) => rank(a.place) - rank(b.place));
  return sections.map(({ place, href }) => ({
    name: PLACE_NAME[place],
    href: chosenCase !== null && CARRIES_THE_CASE.has(place) ? `${href}?case=${encodeURIComponent(chosenCase)}` : href,
    current: place === current,
  }));
}

const plainCase = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");

/**
 * The case chosen on this request (R109): the one the page's render says it is in (`res.locals.frameCase`: an alert's page, whose address
 * names the alert, and whose case is the alert's own, read as the person), else the one its address names (a plain value, the pages' own
 * check of a case id). The page's own wins (the P2 review): an alert of case A opened with `&case=B` is A's, so B is never named on it.
 * `null` for none.
 */
export function chosenCaseOf(query: Record<string, unknown>, locals: Record<string, unknown>): string | null {
  if (plainCase(locals["frameCase"])) return locals["frameCase"];
  return plainCase(query["case"]) ? query["case"] : null;
}

/** Where the page is: its place, linked to the place's first page here, and the case's name when the page is a case's (`inCase`) and its
 * own view names it (`view.name`, the case the page already read). */
export function whereFor(
  current: PlaceId | null,
  served: ReadonlySet<string>,
  view: unknown,
  inCase: boolean,
  caseNameTold: string | null = null,
  datasetNameTold: string | null = null,
): WhereView {
  if (current === null) return { place: null, inCase, caseName: null };
  // Load data (FE9; the prototype's `loaddata`): "Load data › {dataset}", the place a parent crumb (a link) and the dataset open the
  // last, from the page's own frame (which read the unit's datasets as the person). The case's crumb carries it: the bar draws one.
  if (current === "ingest" && datasetNameTold !== null && datasetNameTold !== "") {
    return { place: { name: PLACE_NAME[current], href: PLACE_PAGES[current].find((path) => served.has(path)) ?? null }, inCase: true, caseName: datasetNameTold };
  }
  // Only a view that is the case itself names it: About this case (`kind: "case"`) and the live graph (`kind: "live"`). Another page's
  // `view.name` is its own thing's (the map's is the saved view's: "Quay sketch"), so it is never taken for the case's.
  const v = view as { kind?: unknown; name?: unknown } | null | undefined;
  const isCase = v?.kind === "case" || v?.kind === "live";
  const fromView = isCase && typeof v?.name === "string" && v.name !== "" ? v.name : null;
  // Else the name the page's render hands over (`caseName`), from a read the page made of its own (the case, or the case list).
  const caseName = (current === "glass" || current === "rules") && inCase ? (fromView ?? (caseNameTold !== null && caseNameTold !== "" ? caseNameTold : null)) : null;
  return { place: { name: PLACE_NAME[current], href: PLACE_PAGES[current].find((path) => served.has(path)) ?? null }, inCase, caseName };
}

/** The tree's route list (`routes.yaml`'s `routes:` lines): the paths whose pages the tree serves. */
export function servedRoutes(treeDir: string): Set<string> {
  // 0.7.5 (slice L2): the base list, then each batch's own file in `routes.d/`; a route given twice is refused.
  return new Set(gatherEntries(join(treeDir, "routes.yaml"), join(treeDir, "routes.d"), /^ {2}- (\/[^\s#]*)\s*$/m));
}

/** The name of the case `caseId` in the person's own case list (`GET /v1/investigations`'s answer), or null when it is not there. */
export function caseNameIn(body: unknown, caseId: string): string | null {
  if (!Array.isArray(body)) return null;
  const found = (body as unknown[]).find((row) => (row as { id?: unknown } | null)?.id === caseId) as { name?: unknown } | undefined;
  return typeof found?.name === "string" && found.name !== "" ? found.name : null;
}

/** The menu's order the rights answer gives (B2 FC13; `place_order`), the places it names alone; none for an answer without it. */
function orderOf(body: unknown): PlaceId[] {
  const said = (body as { place_order?: unknown } | null)?.place_order;
  const known: readonly string[] = ["glass", "ingest", "rules", "admin"];
  return Array.isArray(said) ? (said.filter((p) => typeof p === "string" && known.includes(p)) as PlaceId[]) : [];
}

function rightsOf(body: unknown): Set<string> | null {
  const rights = (body as { rights?: unknown } | null)?.rights;

  return Array.isArray(rights) && rights.every((r) => typeof r === "string") ? new Set(rights as string[]) : null;
}

export interface PlacesSettings {
  forward: ForwardSettings | undefined;
  served: ReadonlySet<string>;
  log: (message: string) => void;
}

/**
 * Wraps `res.render` for the GOV.UK tree: a page's own render, below 400 and not the error view, first reads the person's rights and
 * hands the template `places`. Every other render is the page's own, unchanged.
 */
export function placesInFrame(settings: PlacesSettings): RequestHandler {
  return (req, res, next) => {
    const render = res.render.bind(res);
    res.render = ((view: string, options?: object | ((err: Error, html: string) => void), callback?: (err: Error, html: string) => void) => {
      const opts = typeof options === "function" ? {} : (options ?? {});
      const cb = (typeof options === "function" ? options : callback) as ((err: Error, html: string) => void) | undefined;
      const auth = req.session?.auth;
      if (view === "error" || res.statusCode >= 400 || !auth || !settings.forward) {
        render(view, opts as object, cb);
        return;
      }
      const forward = settings.forward;
      const current = placeOfPath(req.path);
      // The case the crumb names: the page's own (`frameCase`) where it set one, else the address's (as `chosenCaseOf`).
      const caseQuery = plainCase(res.locals["frameCase"]) ? res.locals["frameCase"] : req.query["case"];
      const chosen = chosenCaseOf(req.query as Record<string, unknown>, res.locals);
      // A case's page is one the case bar is drawn on (`caseBar.ts`): a path at or under /cases with a case named.
      // R223 P2: so are Reports, Connection strength and Rules and alerts' pages when a case is chosen (`caseBar.ts`'s `carriesTheCase`).
      const casePath = req.path === "/cases" || req.path.startsWith("/cases/");
      const carried = carriesTheCase(req.path) && chosen !== null;
      const told = opts as { view?: unknown; caseName?: unknown; datasetName?: unknown; whereHere?: unknown };
      const where = whereFor(
        current,
        settings.served,
        told.view,
        (casePath && typeof caseQuery === "string" && caseQuery !== "") || carried,
        typeof told.caseName === "string" ? told.caseName : null,
        typeof told.datasetName === "string" ? told.datasetName : null,
      );
      void (async () => {
        let rights: Set<string> | null = null;
        let order: PlaceId[] = [];
        let named = where;
        try {
          const conduit = await conduitFor(forward, auth);
          const reply = await conduit({ path: v1("me", "rights") });
          if (reply.status === 200) {
            rights = rightsOf(reply.json);
            order = orderOf(reply.json);
          }
          // The case's name, the last crumb on every case's page (S2 (ii)), where neither the page's view nor its render named it: from
          // the person's own case list, read only once the rights are (the crumb is drawn only then). Its own failure names nothing.
          const caseAsked = typeof caseQuery === "string" ? caseQuery : carried ? chosen : null;
          if (rights !== null && where.inCase && where.caseName === null && where.place !== null && caseAsked !== null) {
            try {
              // The page's own read of the list where it made one in this request (`requestReads.ts`), else one read here.
              const list = caseListRead() ?? (await conduit({ path: v1("investigations") }));
              const name = list.status === 200 ? caseNameIn(list.json, caseAsked) : null;
              if (name !== null) named = { ...where, caseName: name };
            } catch {
              named = where;
            }
          }
        } catch {
          // Unreachable, or the session could not be renewed: no places, and nothing said. The page answers for itself.
          rights = null;
        }
        // Left for the way back (`wayBack.ts`), which must not read them a second time.
        res.locals["rightsRead"] = rights;
        // With the rights unread the frame is as it was before this part: no places, and the context bar says the page's title alone.
        const places: PlacesView | undefined =
          rights === null ? undefined : { links: placeLinks(rights, settings.served, current, chosen, order), where: named, loadData: placesFor(rights).includes("ingest") };
        // A section's side tree (Rules and alerts'), its leaves drawn only where the reader can open the page (review should-fix 2).
        const tree = res.locals["placeTree"] as (Parameters<typeof treeFor>[0] & { groups: { items: { text?: string; current: boolean }[] }[] }) | undefined;
        if (rights !== null && tree !== undefined) res.locals["placeTree"] = treeFor(tree, rights);
        // The page's own leaf, the crumb after the place (S2): the tree's current item, where the page is one.
        // A page with no side tree may name its own (`whereHere`): an Admin section, "Admin › People" (the 6 December prototype), or
        // "Analyse networks › ‹case› › Dossiers" (the FS2 review, S5).
        const leaf =
          (tree?.groups.flatMap((g) => g.items).find((i) => i.current) as { text?: string } | undefined)?.text ??
          (typeof told.whereHere === "string" && told.whereHere !== "" ? told.whereHere : undefined);
        if (places !== undefined && leaf !== undefined && places.where.place !== null) places.where = { ...places.where, here: leaf };
        // A page of a side tree is drawn the window's width, the tree at its edge (the final prototype's Rules and alerts). Only here, on
        // a page's own render below 400, so a refusal stays the unknown path's page byte for byte.
        const width = tree !== undefined && (tree as { layout?: string }).layout === undefined ? { frameWidth: "full" } : {};
        // FE2: the case's own navigation offers only the pages the reader's rights open (R54), the rights read here.
        const bar = (opts as { caseBar?: { tabs?: CaseTabs } }).caseBar;
        // R121: Ask and the case's search ask investigate; a reader known not to hold it is offered neither (the navigation then searches
        // their cases). Rights unread: both stay, and each page says.
        const lacksInvestigate = rights !== null && !rights.has("investigate");
        if (bar !== undefined) (opts as { caseBar: object }).caseBar = { ...bar, ...(bar.tabs === undefined ? {} : { tabs: caseTabsForRights(bar.tabs, rights) }), ...(lacksInvestigate ? { askOffered: false, searchOffered: false } : {}) };
        // R109: on a Rules and alerts page with a case chosen, the navigation's search is the case's own (`views/nav-search.njk`), as on the
        // case's own pages, where the case bar holds it. It reads nothing: the case is the page's. By R121's same check, a reader whose
        // rights are known to lack investigate (a Reports viewer) keeps "Search your cases" (CFU10); with the rights unread it is the
        // case's own, as before, and the route answers for itself.
        const search = chosen !== null && current === "rules" && !lacksInvestigate ? { frameCaseSearch: { caseId: chosen, words: CASE_BAR_WORDS, q: "", searchHere: false } } : {};
        // R223 P2: on the cases' list the frame's search box is the page's own, shown at every width (`views/nav-search.njk`).
        const here = req.path === "/cases" && chosen === null ? { frameSearchHere: true } : {};
        render(view, places === undefined ? { ...(opts as object), ...width, ...search, ...here } : { ...(opts as object), ...width, ...search, ...here, framePlaces: places }, cb);
      })().catch(next);
    }) as typeof res.render;
    next();
  };
}
