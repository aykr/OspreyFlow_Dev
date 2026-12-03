/**
 * The Dashboards page's words and its strict readers (0.7.5 batch 4; FUNCTIONS row `reports-dashboards`; ADR-111 Amendments 3 and 4;
 * `spec/02_GLASS_FRONTEND.md`, "Superset dashboards inside the Glass"). No tool's name is said (REQ-058): a dashboard is a dashboard,
 * never the product that draws it, and its short-lived pass is never named either.
 */
import { identifier } from "../plainName.js";

export const DASHBOARDS_WORDS = {
  title: "Dashboards",
  places: "Reports places",
  lede: "Dashboards you may open. Each shows figures counted across the cases it was given, so it is offered only if you could see every figure in it.",
  listHeading: "Choose a dashboard",
  /** REQ-040: what is empty, and what to do next. */
  empty: "There is no dashboard you may open yet. A dashboard appears here once an administrator adds it and gives it the cases it counts, and only if you can see every one of those cases.",
  noneNextCase: "See this case's figures instead",
  noneNextNoCase: "Choose a case to see its figures",
  /** The chosen dashboard, with scripts off (or before the page's script has started). */
  needsScript: "This dashboard is drawn by a script, and your browser is not running scripts on this page.",
  figuresCase: "See this case's figures, drawn without a script",
  figuresNoCase: "Choose a case to see its figures, drawn without a script",
  all: "See all your dashboards",
  /** The page's script, as it draws. */
  drawing: "Drawing the dashboard…",
  drawn: "The dashboard is drawn below.",
  gone: "This dashboard cannot be opened. It may have been removed, or you may no longer be able to open it.",
  failed: "The dashboard could not be drawn just now. Try again in a few minutes, or see the figures instead.",
  ended: "Your session has ended. Sign in again to see the dashboard.",
  frameTitle: (title: string): string => `Dashboard: ${title}`,
  unreadable: "The dashboards could not be read just now. Nothing is shown. Try again in a few minutes.",
  /** REQ-044: what the person was doing, for the refusal's sentence. */
  doing: "open dashboards",
  back: "Back to Home",
} as const;

export interface DashboardLink {
  slug: string;
  title: string;
}

/** The Conduit's `[{slug, title}]`, or `undefined` when it is not that: every slug a plain name, every title words, no slug twice. */
export function readDashboards(body: unknown): DashboardLink[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const seen = new Set<string>();
  const read: DashboardLink[] = [];
  for (const item of body) {
    if (typeof item !== "object" || item === null) return undefined;
    const { slug, title } = item as Record<string, unknown>;
    const plain = identifier(slug);
    if (plain === undefined || seen.has(plain) || typeof title !== "string" || title.trim() === "") return undefined;
    seen.add(plain);
    read.push({ slug: plain, title: title.trim() });
  }
  return read;
}

/** The page's address for `caseId` (when reached from a case) and a chosen dashboard. */
export function dashboardsHref(caseId: string | undefined, slug?: string): string {
  const query = new URLSearchParams();
  if (caseId !== undefined) query.set("case", caseId);
  if (slug !== undefined) query.set("dashboard", slug);
  const text = query.toString();
  return text === "" ? "/reports/dashboards" : `/reports/dashboards?${text}`;
}

/** Where the figures are: the case's, when there is one; otherwise the cases, to choose one (Figures needs a case). */
export function figuresLink(caseId: string | undefined, kind: "none" | "script"): { text: string; href: string } {
  if (caseId !== undefined) {
    return { text: kind === "none" ? DASHBOARDS_WORDS.noneNextCase : DASHBOARDS_WORDS.figuresCase, href: `/reports?case=${encodeURIComponent(caseId)}` };
  }
  return { text: kind === "none" ? DASHBOARDS_WORDS.noneNextNoCase : DASHBOARDS_WORDS.figuresNoCase, href: "/cases" };
}

/**
 * The one address a dashboard's frame may come from, as the Conduit named it (`superset_origin`): an `http` or `https` origin and
 * nothing more (no path, query, fragment, user or password), in its own serialised form. Anything else is `undefined`, and nothing is
 * framed: this value is written into the page's security policy, so it is never taken on trust.
 */
export function frameOrigin(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 300 || /[\s;,'"*]/.test(value)) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "" || url.pathname !== "/") return undefined;
  const origin = url.origin;
  return value === origin || value === `${origin}/` ? origin : undefined;
}

/**
 * The page's security policy with its `frame-src` set to `origin` alone (`server/headers.ts` sends `frame-src 'none'` for every page).
 * Only that directive changes; a policy with no `frame-src` is left as it is (the frame is then refused by `default-src 'self'`, which
 * fails closed).
 */
export function policyFramingOnly(policy: string, origin: string): string {
  return policy
    .split(";")
    .map((directive) => (/^\s*frame-src(\s|$)/i.test(directive) ? `${directive.match(/^\s*/)?.[0] ?? ""}frame-src ${origin}` : directive))
    .join(";");
}
