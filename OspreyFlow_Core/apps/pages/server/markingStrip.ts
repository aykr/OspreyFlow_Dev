/**
 * The protective marking strip on every GOV.UK page (slice SB2; ADR-115 decision 2: "A surface with no case data … shows the
 * deployment's configured marking; inside a case the strip shows the higher of that and the highest marking on screen … The strip is
 * always shown: no 'none'"). The React strip is `apps/workspace/src/shell/ClassificationStrip.tsx`; the markup is F2's `markingStrip`
 * macro (`tree-govuk/macros/marking.njk`), and the rule is F2's moved `screenMarking` (`packages/glass-shared`).
 *
 * - **The floor** is the deployment's marking (`OSPREY_PAGES_MARKING`, which the harness sets from `marking_floor`), the frame's
 *   `markingFloor`. The layout draws it whenever nothing else is handed to it: the 404 page, every refusal and error, and any page
 *   rendered without a read.
 * - **Above the floor**: the classifications of the items the page itself draws, which the page module puts in its own view as
 *   `view.markings` (question 3 (a)): never of items it withheld or was not sent, so the strip tells nothing of what is not shown. A page
 *   with no case data puts none, and shows the floor.
 * - **The order** is `GET /v1/handling-scheme`'s `classification`, lowest first, read once per render as the person, after the page has
 *   decided and inside its render, as the places' rights are read (HM2): never for the 404 page or a refusal (question 1 (a)), so the
 *   404 page is the same for every reader. A read that fails leaves the floor alone, said nowhere (question 2 (a)). A marking the
 *   scheme does not know is shown as itself, ranked above all, so nothing is hidden.
 *
 * Nothing is read under the Default tree.
 */
import type { RequestHandler } from "express";

import { screenMarking } from "@ospreyflow/glass-shared";

import { conduitFor, v1 } from "./conduit.js";
import type { ForwardSettings } from "./config.js";

/** The marking the strip says for a page drawing `markings`, under this scheme order and floor; the floor alone with no order. */
export function stripMarking(markings: readonly string[], order: readonly string[] | null, floor: string | null): string {
  if (order === null) return floor ?? "";
  return screenMarking(markings, order, floor);
}

function orderOf(body: unknown): string[] | null {
  const order = (body as { classification?: unknown } | null)?.classification;
  return Array.isArray(order) && order.length > 0 && order.every((m) => typeof m === "string" && m !== "") ? (order as string[]) : null;
}

/** The classifications a page's own view says it draws (`view.markings`), or none. */
export function viewMarkings(view: unknown): string[] {
  const markings = (view as { markings?: unknown } | null)?.markings;
  return Array.isArray(markings) ? markings.filter((m): m is string => typeof m === "string" && m !== "") : [];
}

/** The classifications of the nodes and links in a `Subgraph`-shaped answer (the working set's members, a saved view): what a graph
 * or a map draws of it, for its own `view.markings` (0.7.5 group 4, point f). */
export function markingsDrawn(body: unknown): string[] {
  const items = (key: string): unknown[] => {
    const list = (body as Record<string, unknown> | null)?.[key];
    return Array.isArray(list) ? list : [];
  };
  return [...items("nodes"), ...items("edges")]
    .map((item) => (item as { handling?: { classification?: unknown } } | null)?.handling?.classification)
    .filter((c): c is string => typeof c === "string" && c !== "");
}

/** Whether a page's own view says it could not read what it draws (`view.markingsUnread`). */
export function markingsUnread(view: unknown): boolean {
  return (view as { markingsUnread?: unknown } | null)?.markingsUnread === true;
}

/**
 * The strip of a page whose items could not be read (the owner, 5 December 2026: never the floor): the person's clearance, never below
 * the floor; a clearance the scheme does not know is shown as itself (SB6). With no clearance read, the scheme's highest; with neither the
 * person nor the scheme read, the clearance alone is unknowable, and the floor is all that is left.
 */
export function unreadMarking(clearance: string | null, order: readonly string[] | null, floor: string | null): string {
  if (clearance !== null) return order === null ? clearance : screenMarking([clearance], order, floor);
  if (order !== null) return order[order.length - 1] as string;
  return floor ?? "";
}

export interface MarkingSettings {
  forward: ForwardSettings | undefined;
  floor: string | null;
}

/** Wraps `res.render` for the GOV.UK tree, as `places.ts` does: a page's own render below 400 reads the scheme and hands the layout
 * `frameMarking`. Every other render draws the floor (`frame.markingFloor`). */
export function markingInFrame(settings: MarkingSettings): RequestHandler {
  return (req, res, next) => {
    const render = res.render.bind(res);
    res.render = ((view: string, options?: object | ((err: Error, html: string) => void), callback?: (err: Error, html: string) => void) => {
      const opts = typeof options === "function" ? {} : (options ?? {});
      const cb = (typeof options === "function" ? options : callback) as ((err: Error, html: string) => void) | undefined;
      const auth = req.session?.auth;
      // The owner, 5 December 2026: a page that could not read what it draws (past the cap, or a read that failed) says so as
      // `view.markingsUnread`, and its strip is never the floor. Such a page is handled at 409 and 502 too; 401, 403 and 404 never are,
      // so the 404 page stays the floor alone, the same for every reader, with no read.
      const unread = markingsUnread((opts as { view?: unknown }).view) && (res.statusCode < 400 || res.statusCode === 409 || res.statusCode >= 500);
      if (view === "error" || (res.statusCode >= 400 && !unread) || !auth || !settings.forward) {
        render(view, opts as object, cb);
        return;
      }
      const forward = settings.forward;
      const markings = viewMarkings((opts as { view?: unknown }).view);
      void (async () => {
        let order: string[] | null = null;
        let clearance: string | null = null;
        try {
          const conduit = await conduitFor(forward, auth);
          const reply = await conduit({ path: v1("handling-scheme") });
          if (reply.status === 200) order = orderOf(reply.json);
          if (unread) {
            // The person's own record, read only on this path: their clearance stands in for what could not be read.
            const me = await conduit({ path: v1("me") });
            const said = me.status === 200 ? (me.json as { clearance?: unknown } | null)?.clearance : undefined;
            clearance = typeof said === "string" && said !== "" ? said : null;
          }
        } catch {
          // Unreachable, or the session could not be renewed: what was read so far. The page answers for itself.
        }
        const frameMarking = unread ? unreadMarking(clearance, order, settings.floor) : stripMarking(markings, order, settings.floor);
        // The scheme's order goes on the strip as data (`macros/marking.njk`), so a module drawing items after load raises it by the same rule.
        render(view, { ...(opts as object), frameMarking, frameMarkingOrder: order ?? [] }, cb);
      })().catch(next);
    }) as typeof res.render;
    next();
  };
}
