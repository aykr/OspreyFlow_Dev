// The Dashboards page's drawing, with no DOM of its own (0.7.5 batch 4; ADR-111 Amendments 3 and 4): the page's entry
// (`modules/reports-dashboards.ts`) gives it the SDK's `embedDashboard`, `fetch` and the page's elements; a test gives it fakes.
//
// A pass is asked of `POST /v1/reports/dashboards/{slug}/guest-token` through the page service's `/v1` forwarder: same origin, the
// page's anti-forgery token, no credential (the forwarder adds the person's bearer on the server). The Conduit decides; this adds no
// access rule. The first pass gives the dashboard's id and the address it is served from; the SDK mounts the dashboard in a frame
// from that address (only the one the page's own policy allows, which the server wrote from the same route's answer) and asks for a
// new pass before each lapses, each through the same route. A refusal is said in words, and a dashboard the route stops giving passes
// for is taken off the page. The pass is never written anywhere but into the SDK's message to the frame.
import type { EmbedDashboardParams, ThemeMode } from "@superset-ui/embedded-sdk";

import { DASHBOARDS_WORDS, frameOrigin } from "../../server/views/reportsDashboardsWords.js";
import { RIGHT_NEEDED_WORDS, rightRequired } from "../../server/views/rightNeededWords.js";
import { identifier } from "../../server/plainName.js";

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
export type EmbedParams = EmbedDashboardParams;
/** The SDK's `embedDashboard`, as far as this page uses what it gives back. */
export type Embed = (params: EmbedParams) => Promise<{ unmount: () => void; setThemeMode?: (mode: ThemeMode) => void }>;

export type Pass =
  | { kind: "pass"; token: string; uuid: string; origin: string }
  | { kind: "ended" }
  | { kind: "right"; right: string }
  | { kind: "gone" }
  | { kind: "failed" };

/** The one route a pass is asked of, the dashboard's name as one segment. */
export function passUrl(slug: string): string {
  return `/v1/reports/dashboards/${encodeURIComponent(slug)}/guest-token`;
}

/** One pass, as the person. A 401 is the session; a 403 naming a right is that right; any other refusal is a dashboard that cannot be
 * opened (rule 3: the route answers one not offered as one not there); a failure, no answer, or an answer that is not a pass, failed. */
export async function askPass(slug: string, csrf: string, fetcher: Fetcher): Promise<Pass> {
  let answer: Response;
  try {
    answer = await fetcher(passUrl(slug), { method: "POST", credentials: "same-origin", headers: { Accept: "application/json", "X-CSRF-Token": csrf } });
  } catch {
    return { kind: "failed" };
  }
  const body: unknown = await answer.json().catch(() => undefined);
  if (answer.status === 200) {
    const { token, uuid, superset_origin: origin } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
    const allowed = frameOrigin(origin);
    return typeof token === "string" && token !== "" && typeof uuid === "string" && uuid !== "" && allowed !== undefined
      ? { kind: "pass", token, uuid, origin: allowed }
      : { kind: "failed" };
  }
  if (answer.status === 401) return { kind: "ended" };
  const right = rightRequired(answer.status, body);
  if (right !== undefined) return { kind: "right", right };
  if (answer.status >= 400 && answer.status < 500) return { kind: "gone" };
  return { kind: "failed" };
}

/** A refusal's words. */
export function refusalSaid(pass: Exclude<Pass, { kind: "pass" }>): string {
  switch (pass.kind) {
    case "ended":
      return DASHBOARDS_WORDS.ended;
    case "right":
      return `${RIGHT_NEEDED_WORDS.happened(pass.right, DASHBOARDS_WORDS.doing)} ${RIGHT_NEEDED_WORDS.todo}`;
    case "gone":
      return DASHBOARDS_WORDS.gone;
    default:
      return DASHBOARDS_WORDS.failed;
  }
}

export interface DrawOptions {
  slug: string;
  title: string;
  /** The one address the page's policy lets a frame come from (the server wrote it from the same route's answer). */
  origin: string;
  csrf: string;
  mount: HTMLElement;
  mode: ThemeMode;
  /** Puts words in the page's status region. */
  say: (words: string) => void;
  embed: Embed;
  fetcher: Fetcher;
}

/** Draws the chosen dashboard: `"drawn"`, or `"refused"` with the reason said. */
export async function drawDashboard(o: DrawOptions): Promise<"drawn" | "refused"> {
  o.say(DASHBOARDS_WORDS.drawing);
  const first = await askPass(o.slug, o.csrf, o.fetcher);
  if (first.kind !== "pass") {
    o.say(refusalSaid(first));
    return "refused";
  }
  // Another address would be refused by the page's own policy: say so, rather than leave an empty frame.
  if (first.origin !== o.origin) {
    o.say(DASHBOARDS_WORDS.failed);
    return "refused";
  }
  let board: Awaited<ReturnType<Embed>> | undefined;
  let withdrawn: Exclude<Pass, { kind: "pass" }> | undefined;
  let firstGiven = false;
  const fetchGuestToken = async (): Promise<string> => {
    if (!firstGiven) {
      firstGiven = true;
      return first.token;
    }
    const again = await askPass(o.slug, o.csrf, o.fetcher);
    if (again.kind === "pass") return again.token;
    // A failure is the SDK's to retry; a refusal is final: the dashboard is taken off the page and the reason said.
    if (again.kind !== "failed") {
      withdrawn = again;
      board?.unmount();
      o.say(refusalSaid(again));
    }
    throw new Error("no pass");
  };
  try {
    board = await o.embed({
      id: first.uuid,
      supersetDomain: first.origin,
      mountPoint: o.mount,
      fetchGuestToken,
      iframeTitle: DASHBOARDS_WORDS.frameTitle(o.title),
      // The page's own policy (`Referrer-Policy: same-origin`) would send the frame's address no referrer, and the dashboards' service
      // checks the framing page's origin against the one it allows: the origin alone is sent, never this page's path or query.
      referrerPolicy: "strict-origin",
      dashboardUiConfig: { hideTitle: true, hideChartControls: true, filters: { expanded: false }, urlParams: { themeMode: o.mode } },
    });
  } catch {
    if (withdrawn === undefined) o.say(DASHBOARDS_WORDS.failed);
    return "refused";
  }
  if (withdrawn !== undefined) return "refused";
  // Superset 6.1's embedded page ignores the address's mode and answers this, once mounted (ADR-111 Amendment 4, point 8).
  board.setThemeMode?.(o.mode);
  o.say(DASHBOARDS_WORDS.drawn);
  return "drawn";
}

export interface PageData {
  dashboard: string;
  title: string;
  origin: string;
}

/** The page's data block, read strictly: this page's, a plain name, a title, one origin. */
export function readPageData(text: string | null | undefined): PageData | undefined {
  try {
    const data = JSON.parse(text ?? "") as Record<string, unknown>;
    const dashboard = identifier(data["dashboard"]);
    const origin = frameOrigin(data["origin"]);
    const title = data["title"];
    if (data["page"] !== "reports-dashboards" || dashboard === undefined || origin === undefined || origin !== data["origin"]) return undefined;
    return typeof title === "string" && title !== "" ? { dashboard, title, origin } : undefined;
  } catch {
    return undefined;
  }
}

/** The SDK's name for the page's mode: the GOV.UK tree is light, Superset's `default`; a page marked dark is `dark`. */
export function themeModeOf(theme: string | null | undefined): ThemeMode {
  return theme === "dark" ? "dark" : "default";
}
