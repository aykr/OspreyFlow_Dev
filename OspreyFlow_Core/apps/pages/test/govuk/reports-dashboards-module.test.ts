/**
 * The Dashboards page's script (0.7.5 batch 4; ADR-111 Amendments 3 and 4): it asks the guest-token route for a pass through the page
 * service's `/v1` forwarder, as the person, and mounts the dashboard with the embedded SDK, which asks again before each pass lapses.
 * Its logic (`modules/dashboards/embed.ts`) is run here with no browser: the SDK is a fake that records what it was asked to mount and
 * hands back its pass function, and the routes are a fake that refuses what the real ones refuse (rule 15): a person without
 * `read_reports` (403 `right_required`, `require_right`), a dashboard this person may not open (404, the same as none), the dashboards'
 * service refusing the Conduit (502 `superset_refused`), a session ended (401), and the forwarder's own refusal of a write without the
 * page's anti-forgery token.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the pass asked other than by POST to the one route, with the page's token, as the person                -> RM1
 *  - a refusal of the route said as anything but its own words, or a dashboard mounted after one             -> RM2
 *  - the dashboard mounted with its title or chart menus shown, in another mode, or from another address      -> RM3, RM4
 *  - the first pass asked twice, or a later pass not asked again                                              -> RM5
 *  - a dashboard left on screen after the route stops giving passes for it                                    -> RM6
 *  - a pass the SDK cannot read left as "Drawing…" for ever, or said as drawn                                -> RM8
 *  - the mode not sent once mounted (Superset 6.1 ignores the address's `themeMode`: ADR-111 Amendment 4, 8)  -> RM3
 */
import { describe, expect, it } from "vitest";

import { askPass, drawDashboard, passUrl, readPageData, themeModeOf } from "../../modules/dashboards/embed.js";
import type { DrawOptions, Embed, EmbedParams } from "../../modules/dashboards/embed.js";

const ORIGIN = "https://dashboards.example.test";
const CSRF = "page-anti-forgery-token";

/** A pass shaped as the route's are: a JWT (the SDK reads its `exp` for when to ask again), signed by nothing. Synthetic. */
function passNumbered(n: number): string {
  const part = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "none", typ: "JWT" })}.${part({ type: "guest", exp: 1795000000, n })}.synthetic`;
}

/** What the real SDK does with each pass before it sends one on (`getGuestTokenRefreshTiming`, `jwt-decode`): a pass that is not a
 * JWT with a JSON body is refused, and the embedding fails. */
function readAsTheSdkDoes(pass: string): void {
  const parts = pass.split(".");
  if (parts.length !== 3) throw new Error("Invalid token specified: must be a string with three parts");
  JSON.parse(Buffer.from(parts[1] ?? "", "base64url").toString("utf8"));
}

interface RoutesOptions {
  rights?: string[];
  openable?: string[];
  service?: "up" | "refusing";
  session?: "live" | "ended";
  /** A pass number past which the route stops giving one (the dashboard was withdrawn from this person). */
  withdrawnAfter?: number;
  withdrawnAs?: "gone" | "right";
  /** A pass that is not a JWT: the route never gives one, and the SDK refuses it. */
  opaque?: boolean;
}

/** The two routes as the Conduit answers them through the forwarder, refusing what each refuses. Records every call. */
function routes(options: RoutesOptions = {}) {
  const calls: { url: string; method: string; csrf: string | null; credentials: string | undefined; body: unknown }[] = [];
  let given = 0;
  const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fetcher = async (url: string, init: RequestInit): Promise<Response> => {
    const headers = new Headers(init.headers);
    calls.push({ url, method: init.method ?? "GET", csrf: headers.get("X-CSRF-Token"), credentials: init.credentials, body: init.body });
    // The forwarder: a write without the page's token is refused before the Conduit is asked (`csrf.ts`).
    if ((init.method ?? "GET") !== "GET" && headers.get("X-CSRF-Token") !== CSRF) return json(403, { detail: "The form has expired. Reload the page and try again." });
    if (options.session === "ended") return json(401, { detail: "Not authenticated" });
    const match = /^\/v1\/reports\/dashboards\/([^/]+)\/guest-token$/.exec(url);
    if (!match || init.method !== "POST") return json(404, { detail: "Not Found" });
    // `require_right(read_reports)` is the route's dependency: it is refused before any dashboard is looked at.
    if (!(options.rights ?? ["read_reports"]).includes("read_reports")) return json(403, { detail: { error: "right_required", right: "read_reports" } });
    const slug = decodeURIComponent(match[1] ?? "");
    if (options.withdrawnAfter !== undefined && given >= options.withdrawnAfter) {
      return options.withdrawnAs === "right" ? json(403, { detail: { error: "right_required", right: "read_reports" } }) : json(404, { detail: "no such dashboard" });
    }
    if (!(options.openable ?? ["harbour-weekly"]).includes(slug)) return json(404, { detail: "no such dashboard" });
    if (options.service === "refusing") return json(502, { error: "superset_refused", detail: "Superset refused the service user" });
    given += 1;
    return json(200, { token: options.opaque === true ? `opaque-${given}` : passNumbered(given), uuid: "0b6c1f2e-5d3a-4c8e-9f10-2a3b4c5d6e7f", superset_origin: ORIGIN });
  };
  return { fetcher, calls };
}

/** The SDK, faked: it records what it was asked, asks for the first pass as the real one does, and can be unmounted. */
function fakeSdk() {
  const asked: EmbedParams[] = [];
  const modes: string[] = [];
  let unmounted = 0;
  const embed: Embed = async (params) => {
    asked.push(params);
    readAsTheSdkDoes(await params.fetchGuestToken());
    return { unmount: () => void (unmounted += 1), setThemeMode: (mode) => void modes.push(mode) };
  };
  return { embed, asked, modes, unmounts: () => unmounted };
}

function options(over: Partial<DrawOptions> & Pick<DrawOptions, "embed" | "fetcher">): DrawOptions & { said: string[] } {
  const said: string[] = [];
  return { slug: "harbour-weekly", title: "Harbour weekly figures", origin: ORIGIN, csrf: CSRF, mount: {} as HTMLElement, mode: "default", say: (words) => void said.push(words), said, ...over };
}

describe("the Dashboards page's script", () => {
  it("RM1: asks for a pass by POST to the one route, with the page's anti-forgery token, as the person on the page's own origin", async () => {
    const { fetcher, calls } = routes();
    const pass = await askPass("harbour-weekly", CSRF, fetcher);
    expect(pass).toEqual({ kind: "pass", token: passNumbered(1), uuid: "0b6c1f2e-5d3a-4c8e-9f10-2a3b4c5d6e7f", origin: ORIGIN });
    expect(calls).toEqual([{ url: "/v1/reports/dashboards/harbour-weekly/guest-token", method: "POST", csrf: CSRF, credentials: "same-origin", body: undefined }]);
    expect(passUrl("a.b_c-d")).toBe("/v1/reports/dashboards/a.b_c-d/guest-token");
    // Without the page's token the forwarder refuses it; it is never said as a right.
    expect(await askPass("harbour-weekly", "", fetcher)).toEqual({ kind: "gone" });
  });

  it("RM2: each refusal of the route is said in its own words, and nothing is mounted", async () => {
    const cases: [RoutesOptions, string][] = [
      [{ rights: ["investigate"] }, "You need the right “Read reports” to open dashboards. Ask an administrator to give you the right, then try again."],
      [{ openable: ["compliance-board"] }, "This dashboard cannot be opened. It may have been removed, or you may no longer be able to open it."],
      [{ service: "refusing" }, "The dashboard could not be drawn just now. Try again in a few minutes, or see the figures instead."],
      [{ session: "ended" }, "Your session has ended. Sign in again to see the dashboard."],
    ];
    for (const [route, words] of cases) {
      const sdk = fakeSdk();
      const o = options({ embed: sdk.embed, fetcher: routes(route).fetcher });
      expect(await drawDashboard(o)).toBe("refused");
      expect(o.said.at(-1), JSON.stringify(route)).toBe(words);
      expect(sdk.asked).toEqual([]);
    }
    const unreachable = options({ embed: fakeSdk().embed, fetcher: async () => Promise.reject(new TypeError("Failed to fetch")) });
    expect(await drawDashboard(unreachable)).toBe("refused");
    expect(unreachable.said.at(-1)).toMatch(/could not be drawn just now/);
  });

  it("RM3: mounts the dashboard the route named, from its address, with Superset's title and chart menus hidden, in the page's mode, and sends the mode once mounted", async () => {
    const sdk = fakeSdk();
    const mount = { id: "dashboard-mount" } as unknown as HTMLElement;
    const o = options({ embed: sdk.embed, fetcher: routes().fetcher, mount });
    expect(await drawDashboard(o)).toBe("drawn");
    expect(sdk.asked).toHaveLength(1);
    const [params] = sdk.asked;
    expect(params).toMatchObject({
      id: "0b6c1f2e-5d3a-4c8e-9f10-2a3b4c5d6e7f",
      supersetDomain: ORIGIN,
      mountPoint: mount,
      iframeTitle: "Dashboard: Harbour weekly figures",
      // The page's own policy sends no referrer to another origin; the dashboards' service checks the framing page's origin, and only
      // the origin is sent (never the page's path or query).
      referrerPolicy: "strict-origin",
      dashboardUiConfig: { hideTitle: true, hideChartControls: true, filters: { expanded: false }, urlParams: { themeMode: "default" } },
    });
    expect(sdk.modes).toEqual(["default"]);
    expect(o.said).toEqual(["Drawing the dashboard…", "The dashboard is drawn below."]);
  });

  it("RM4: an address the route names that is not the one the page's policy allows is never framed", async () => {
    const sdk = fakeSdk();
    const o = options({ embed: sdk.embed, fetcher: routes().fetcher, origin: "https://elsewhere.example.test" });
    expect(await drawDashboard(o)).toBe("refused");
    expect(sdk.asked).toEqual([]);
    expect(o.said.at(-1)).toMatch(/could not be drawn just now/);
  });

  it("RM5: the first pass is used once, not asked twice; each later one is asked again through the route", async () => {
    const { fetcher, calls } = routes();
    const sdk = fakeSdk();
    await drawDashboard(options({ embed: sdk.embed, fetcher }));
    expect(calls).toHaveLength(1);
    const again = sdk.asked[0]?.fetchGuestToken;
    expect(await again?.()).toBe(passNumbered(2));
    expect(await again?.()).toBe(passNumbered(3));
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(Array(3).fill("POST /v1/reports/dashboards/harbour-weekly/guest-token"));
  });

  it("RM6: when the route stops giving passes for it, the dashboard is taken off the page and the refusal said; a passing failure is retried", async () => {
    for (const [as, words] of [["gone", /cannot be opened/], ["right", /You need the right “Read reports”/]] as const) {
      const sdk = fakeSdk();
      const o = options({ embed: sdk.embed, fetcher: routes({ withdrawnAfter: 1, withdrawnAs: as }).fetcher });
      await drawDashboard(o);
      await expect(sdk.asked[0]?.fetchGuestToken()).rejects.toThrow();
      expect(sdk.unmounts(), as).toBe(1);
      expect(o.said.at(-1)).toMatch(words);
    }
    // A 502 now and then is the SDK's to retry: the dashboard stays.
    let refuse = false;
    const flaky = routes();
    const sdk = fakeSdk();
    const o = options({ embed: sdk.embed, fetcher: async (u, i) => (refuse ? new Response("{}", { status: 502 }) : flaky.fetcher(u, i)) });
    await drawDashboard(o);
    refuse = true;
    await expect(sdk.asked[0]?.fetchGuestToken()).rejects.toThrow();
    expect(sdk.unmounts()).toBe(0);
  });

  it("RM7: the page's data is read strictly, and the mode follows the page", () => {
    const good = JSON.stringify({ page: "reports-dashboards", dashboard: "harbour-weekly", title: "Harbour weekly figures", origin: ORIGIN });
    expect(readPageData(good)).toEqual({ dashboard: "harbour-weekly", title: "Harbour weekly figures", origin: ORIGIN });
    for (const bad of ["", "{", JSON.stringify({ page: "other", dashboard: "a", title: "t", origin: ORIGIN }), JSON.stringify({ page: "reports-dashboards", dashboard: "a/b", title: "t", origin: ORIGIN }),
      JSON.stringify({ page: "reports-dashboards", dashboard: "a", title: "t", origin: `${ORIGIN}/x` })]) {
      expect(readPageData(bad), bad).toBeUndefined();
    }
    expect(themeModeOf(undefined)).toBe("default");
    expect(themeModeOf("light")).toBe("default");
    expect(themeModeOf("dark")).toBe("dark");
  });

  it("RM8: a pass the SDK cannot read is said as a failure, never as drawn (found in the browser: the SDK reads each pass as a JWT)", async () => {
    const sdk = fakeSdk();
    const o = options({ embed: sdk.embed, fetcher: routes({ opaque: true }).fetcher });
    expect(await drawDashboard(o)).toBe("refused");
    expect(o.said.at(-1)).toMatch(/could not be drawn just now/);
    expect(sdk.modes).toEqual([]);
  });
});
