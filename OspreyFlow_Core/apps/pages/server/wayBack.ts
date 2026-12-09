/**
 * The way back from a case's page, for a reader without the right to investigate (the owner's R151 and R153; the conductor's R155 and
 * R162). The live graph (`/cases/graph?case=<id>`) answers such a reader the 404 page, so a page that offers it, as "Back to the case"
 * and its likes, offers a dead end. The pages build that link in their own ways (a words file's `toCase`, a refusal's `next`), so this
 * wrapper is the one place that decides, as `caseBar.ts` and `places.ts` are for the frame: a page's own render of a case page, whose
 * drawn html holds a link to exactly the case's live graph, is read for the person's rights (the frame's own read where it made one in
 * this request, else one `GET /v1/me/rights` here), and where the rights are read and lack `investigate` the link is replaced:
 *
 *  - a holder of `read_reports`: "Back to the case's published reports", to `/reports/published?case=<id>`;
 *  - any other reader: "Home", to `/`.
 *
 * A reader who holds `investigate`, or whose rights could not be read, gets the page as the page drew it (presentation, not access: the
 * graph decides). The rights are true of the person whatever the case, so a read on a refusal says nothing of any case (rule 3). The
 * 404 page and a page with no such link are not read for at all.
 */
import type { RequestHandler } from "express";

import { conduitFor, v1 } from "./conduit.js";
import { rightsReadAlready } from "./requestReads.js";
import type { ForwardSettings } from "./config.js";
import { WAY_BACK_WORDS } from "./views/wayBackWords.js";

/** Where the frame leaves the rights it read in this request (`res.locals`): a set, or null when it could not read them. */
export const RIGHTS_READ = "rightsRead";

/** The case's live graph's address, exactly, as the pages draw it. */
const graphHref = (caseId: string): string => `/cases/graph?case=${encodeURIComponent(caseId)}`;

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `html` with each link to exactly the case's live graph replaced by the way back this reader is given; its attributes are kept. */
export function replaceGraphLink(html: string, caseId: string, rights: ReadonlySet<string>): string {
  const reports = rights.has("read_reports");
  const href = reports ? `/reports/published?case=${encodeURIComponent(caseId)}` : "/";
  const text = reports ? WAY_BACK_WORDS.toPublished : WAY_BACK_WORDS.home;
  const link = new RegExp(`(<a\\b[^>]*?\\bhref=")${escaped(graphHref(caseId))}("[^>]*>)[\\s\\S]*?(</a>)`, "g");
  return html.replace(link, `$1${href}$2${text}$3`);
}

const rightsIn = (body: unknown): Set<string> | null => {
  const rights = (body as { rights?: unknown } | null)?.rights;
  return Array.isArray(rights) && rights.every((r) => typeof r === "string") ? new Set(rights as string[]) : null;
};

export function wayBackInFrame(settings: { forward: ForwardSettings | undefined; log: (message: string) => void }): RequestHandler {
  return (req, res, next) => {
    const render = res.render.bind(res);
    res.render = ((view: string, options?: object | ((err: Error, html: string) => void), callback?: (err: Error, html: string) => void) => {
      const opts = typeof options === "function" ? {} : (options ?? {});
      const cb = (typeof options === "function" ? options : callback) as ((err: Error, html: string) => void) | undefined;
      const caseId = req.query["case"];
      const auth = req.session?.auth;
      const ofACase = req.path === "/cases" || req.path.startsWith("/cases/") || req.path === "/connection-strength";
      if (view === "error" || !auth || !settings.forward || !ofACase || typeof caseId !== "string" || caseId === "") {
        render(view, opts as object, cb);
        return;
      }
      const forward = settings.forward;
      render(view, opts as object, (err, html) => {
        void (async () => {
          let out = html;
          if (!err && html.includes(`href="${graphHref(caseId)}"`)) {
            let rights = res.locals[RIGHTS_READ] as Set<string> | null | undefined;
            // Only a refusal for want of a right, or a page that asks it by `wayBackReads` (the case settings' unreadable page: its reads are refused a reader without `investigate`), reads them here
            // (rule 3: what a person holds is true whatever the case); every other
            // page that has not read them, a form's error or a limit, asks nothing more than it did (AP5's rule).
            const earlier = rightsReadAlready();
            if (rights === undefined && earlier !== undefined) rights = rightsIn(earlier.json);
            if (rights === undefined && (res.statusCode === 403 || (opts as { wayBackReads?: unknown }).wayBackReads === true)) {
              try {
                const reply = await (await conduitFor(forward, auth, settings.log))({ path: v1("me", "rights") });
                rights = reply.status === 200 ? rightsIn(reply.json) : null;
              } catch {
                rights = null;
              }
            }
            if (rights && !rights.has("investigate")) out = replaceGraphLink(html, caseId, rights);
          }
          if (cb) cb(err, out);
          else if (err) next(err);
          else res.send(out);
        })().catch(next);
      });
    }) as typeof res.render;
    next();
  };
}
