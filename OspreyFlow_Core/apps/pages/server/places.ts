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
 * - **The banner** says "You are in {place}" for the page's place, with the case's name where the page is a case's, taken from the
 *   page's own view (the case it already read): no other read is made for it (question 2 (a)). Neither the datasets line nor the
 *   cross-link is drawn (recorded for the 0.7.5 twin), and no count is drawn beside a place (question 3 (a)).
 *
 * Nothing is drawn under the Default tree, and nothing is read for it.
 */
import { gatherEntries } from "./gathered.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { RequestHandler } from "express";

import { PLACE_NAME, YOU_ARE_IN, placesFor } from "@ospreyflow/glass-shared";
import type { PlaceId } from "@ospreyflow/glass-shared";

import { conduitFor, v1 } from "./conduit.js";
import type { ForwardSettings } from "./config.js";

/** Each place's GOV.UK page, in the order a place's own page is chosen when it has more than one (Admin's `/admin` once it exists). */
export const PLACE_PAGES: Readonly<Record<PlaceId, readonly string[]>> = {
  glass: ["/cases"],
  ingest: ["/studio"],
  rules: ["/alert-queue"],
  admin: ["/admin", "/admin/people"],
};

/** Which place a path is in: its own page and everything under it. `/reports` (the alert monitoring figures) is Rules and Monitoring's,
 * `/packs` (trends shown together, from a case) the Glass's. Help and the statements page are in no place. */
const PLACE_OF_PATH: readonly [string, PlaceId][] = [
  ["/cases", "glass"],
  ["/packs", "glass"],
  ["/studio", "ingest"],
  ["/alert-queue", "rules"],
  ["/reports", "rules"],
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

export interface PlacesView {
  links: PlaceLink[];
  /** "You are in the Glass", with " · {case}" on a case's page; null on a page in no place. */
  banner: string | null;
}

/** The links for these rights (`null`: unread), each place linked to the first of its pages the tree serves. */
export function placeLinks(rights: ReadonlySet<string> | null, served: ReadonlySet<string>, current: PlaceId | null): PlaceLink[] {
  return placesFor(rights).flatMap((id) => {
    const href = PLACE_PAGES[id].find((path) => served.has(path));
    return href === undefined ? [] : [{ name: PLACE_NAME[id], href, current: id === current }];
  });
}

/** The banner's words: the place's, and the case's name when the page's own view is a case (`{ kind: "case", name }`). */
export function bannerFor(current: PlaceId | null, view: unknown): string | null {
  if (current === null) return null;
  const v = view as { kind?: unknown; name?: unknown } | null | undefined;
  const caseName = current === "glass" && v?.kind === "case" && typeof v.name === "string" && v.name !== "" ? v.name : null;
  return caseName === null ? YOU_ARE_IN[current] : `${YOU_ARE_IN[current]} · ${caseName}`;
}

/** The tree's route list (`routes.yaml`'s `routes:` lines): the paths whose pages the tree serves. */
export function servedRoutes(treeDir: string): Set<string> {
  // 0.7.5 (slice L2): the base list, then each batch's own file in `routes.d/`; a route given twice is refused.
  return new Set(gatherEntries(join(treeDir, "routes.yaml"), join(treeDir, "routes.d"), /^ {2}- (\/[^\s#]*)\s*$/m));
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
      const banner = bannerFor(current, (opts as { view?: unknown }).view);
      void (async () => {
        let rights: Set<string> | null = null;
        try {
          const conduit = await conduitFor(forward, auth);
          const reply = await conduit({ path: v1("me", "rights") });
          if (reply.status === 200) rights = rightsOf(reply.json);
        } catch {
          // Unreachable, or the session could not be renewed: no places, and nothing said. The page answers for itself.
          rights = null;
        }
        // With the rights unread the frame is as it was before this part: no places and no banner.
        const places: PlacesView | undefined = rights === null ? undefined : { links: placeLinks(rights, settings.served, current), banner };
        render(view, places === undefined ? (opts as object) : { ...(opts as object), framePlaces: places }, cb);
      })().catch(next);
    }) as typeof res.render;
    next();
  };
}
