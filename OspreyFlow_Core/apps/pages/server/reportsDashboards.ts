/**
 * The dashboards a person may open, a page of the GOV.UK tree (0.7.5 batch 4, the owner's ruling of 1 December 2026: built; FUNCTIONS row
 * `reports-dashboards`; ADR-111 Amendments 3 and 4; `spec/02_GLASS_FRONTEND.md`, "Superset dashboards inside the Glass"):
 *
 *   GET /reports/dashboards[?case={case id}]                       the dashboards this person may open, each a link
 *   GET /reports/dashboards[?case={case id}]&dashboard={slug}      one of them, drawn by the page's script in a frame
 *
 * It reads as the person, through the same door a script's call takes (`conduit.ts`), and adds no access rule (rule 3): the list is
 * `GET /v1/reports/dashboards`, which offers only the dashboards whose every figure the person could count themselves, and asks the right
 * to read reports before anything else (`require_right` is the route's dependency; neither route takes a case). A dashboard named in the
 * address that is not in that list is the unknown path's page, as one that does not exist (the route's own 404 says the same).
 *
 * A chosen dashboard is drawn by `modules/reports-dashboards.ts`, which asks `POST /v1/reports/dashboards/{slug}/guest-token` itself
 * through the `/v1` forwarder and mounts the dashboard. That frame comes from another address, which this page's security policy
 * (`frame-src 'none'`, `headers.ts`) refuses; so this handler asks the same route once, as the person, for the one address the frame
 * comes from (`superset_origin`), drops the pass it was given unread, and sets this response's `frame-src` to that address alone
 * (`policyFramingOnly`). Nothing else in the policy changes, no other page's changes, and the pass is never in the page.
 *
 * The case, when the page is reached from one, is only for the Reports places' navigation and the link to the figures: the routes take
 * none. A refusal for want of the right is said in words (REQ-044); a 401 is the sign-in's words; anything else the Conduit refuses is
 * the unknown path's page; a failure, or an answer the strict reader cannot read, is "could not be read" (502).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { DASHBOARDS_WORDS, dashboardsHref, figuresLink, frameOrigin, policyFramingOnly, readDashboards } from "./views/reportsDashboardsWords.js";
import type { DashboardLink } from "./views/reportsDashboardsWords.js";
import { placesFor, rightsOf } from "./views/reportsNav.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** The FUNCTIONS row and the place's id in `REPORTS_PLACES`. */
export const DASHBOARDS_ID = "reports-dashboards";
export const DASHBOARDS_PATH = "/reports/dashboards";
/** Where a person refused for want of the right is sent on: the page that says what each right lets a person do. */
const RIGHTS_HELP = { text: "See what each right lets you do", href: "/help" } as const;

function draw(res: Response, status: number, view: Record<string, unknown>, extra: Record<string, unknown> = {}): void {
  const title = view["kind"] === "chosen" ? `${(view["chosen"] as DashboardLink).title}: ${DASHBOARDS_WORDS.title}` : DASHBOARDS_WORDS.title;
  res.status(status).render("reports-dashboards", { title, page: DASHBOARDS_ID, words: DASHBOARDS_WORDS, rightWords: RIGHT_NEEDED_WORDS, view, ...extra });
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const unreadable = (res: Response, status = 502): void => draw(res, status, { kind: "unreadable" });

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const servedPaths = (req: Request): ReadonlySet<string> => (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set();

/** One query value, given once, when it was given at all: `null` when it was given and is not a plain name. */
function optional(value: unknown): string | undefined | null {
  if (value === undefined) return undefined;
  return identifier(value) ?? null;
}

async function dashboardsGet(req: Request, res: Response): Promise<void> {
  const caseId = optional(req.query["case"]);
  const slug = optional(req.query["dashboard"]);
  if (caseId === null || slug === null) return notFound(res);
  const settings = req.app.locals["studio"] as Settings | undefined;
  const auth = req.session.auth;
  if (!auth || !settings?.forward) return unreadable(res, 503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: dashboards: the person's access could not be prepared (502)");
    return unreadable(res);
  }

  const listed = await ask(conduit, { path: v1("reports", "dashboards") });
  if (listed === undefined || listed.status >= 500) return unreadable(res);
  if (listed.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, listed.json, "") });
  const right = rightRequired(listed.status, listed.json);
  if (right !== undefined) return draw(res, 403, { kind: "right", problem: rightNeeded(right, DASHBOARDS_WORDS.doing, RIGHTS_HELP) });
  if (listed.status >= 400) return notFound(res);
  const dashboards = listed.status === 200 ? readDashboards(listed.json) : undefined;
  if (dashboards === undefined) {
    settings.log("pages: dashboards: the Conduit's answer was not the list of dashboards (502)");
    return unreadable(res);
  }

  const chosen = slug === undefined ? undefined : dashboards.find((d) => d.slug === slug);
  // Not offered to this person is the same as not there (the route's own 404 says the same): nothing more is asked.
  if (slug !== undefined && chosen === undefined) return notFound(res);
  const places = caseId === undefined ? null : placesFor(servedPaths(req), await rightsFor(conduit), caseId, "dashboards");
  const links = dashboards.map((d) => ({ title: d.title, href: dashboardsHref(caseId, d.slug), current: d.slug === slug }));
  if (chosen === undefined) {
    return draw(res, 200, { kind: "list", places, links, next: figuresLink(caseId, "none") });
  }

  // The frame's one address, from the route the script will ask: the pass it comes with is dropped here, unread and unkept.
  const pass = await ask(conduit, { method: "POST", path: v1("reports", "dashboards", chosen.slug, "guest-token") });
  if (pass?.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, pass.json, "") });
  const passRight = pass === undefined ? undefined : rightRequired(pass.status, pass.json);
  if (passRight !== undefined) return draw(res, 403, { kind: "right", problem: rightNeeded(passRight, DASHBOARDS_WORDS.doing, RIGHTS_HELP) });
  if (pass !== undefined && pass.status >= 400 && pass.status < 500) return notFound(res);
  const origin = pass?.status === 200 ? frameOriginOf(pass.json) : undefined;
  const view = { kind: "chosen", chosen, places, links, figures: figuresLink(caseId, "script"), all: dashboardsHref(caseId) };
  if (origin === undefined) {
    if (pass?.status === 200) settings.log("pages: dashboards: the Conduit's answer named no address a dashboard can be framed from (502)");
    return draw(res, 502, { ...view, failed: true });
  }
  const policy = res.getHeader("Content-Security-Policy");
  if (typeof policy === "string") res.setHeader("Content-Security-Policy", policyFramingOnly(policy, origin));
  const pageData = JSON.stringify({ page: DASHBOARDS_ID, dashboard: chosen.slug, title: chosen.title, origin }).replace(/</g, "\\u003c");
  draw(res, 200, view, { pageData });
}

/** The address of a pass's answer (`{token, uuid, superset_origin}`), only when the whole answer is that shape. */
function frameOriginOf(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const { token, uuid, superset_origin: origin } = body as Record<string, unknown>;
  return typeof token === "string" && token !== "" && typeof uuid === "string" && uuid !== "" ? frameOrigin(origin) : undefined;
}

async function rightsFor(conduit: Conduit): Promise<ReadonlySet<string> | undefined> {
  const reply = await ask(conduit, { path: v1("me", "rights") });
  return reply?.status === 200 ? rightsOf(reply.json) : undefined;
}

export const reportsDashboardsPage: PageModule = {
  id: DASHBOARDS_ID,
  path: DASHBOARDS_PATH,
  methods: ["GET"],
  trees: ["govuk"],
  handler: dashboardsGet,
};
