/**
 * The appearance in force, read from the Conduit (slice AD4c; `06_DECISIONS.md` ADR-152 Amendment 6 point 7, the owner's answer 6 of
 * 29 November 2026): what the GOV.UK tree's frame draws, so that a change made in *Admin › Themes* reaches every page without a restart.
 *
 * - **Asked as nobody.** `GET /v1/appearance` answers everyone, before sign-in as well as after, and the same bytes to all (the Conduit's
 *   own access-control case, TH3). So it is asked on the server with no `Authorization` header: the person's bearer is never sent to a
 *   route that needs none, and the answer cannot depend on who is reading (TH41, TH42).
 * - **Kept for at most 30 seconds, one entry.** A page render asks this module, never the Conduit; the Conduit is asked again once the
 *   entry is older than 30 seconds by the app's own clock. `forget()` drops the entry at once: *Admin › Themes* calls it after a save,
 *   so the saver's next page is drawn from the Conduit (another replica waits out its 30 seconds; question 3 (a) of the brief).
 * - **Read strictly.** A body that is not exactly the public read's fixed list (`packages/schemas/appearance.py`, `AppearanceTold`), or
 *   a value outside its limits (a phase outside the four, a banner that is not one line of at most 200 characters, an empty name, a
 *   logo that is not the fixed address and a SHA-256 digest), is not drawn. The Conduit refuses such a file itself (TH11); a page draws
 *   only what passed (question 4 (a)).
 * - **When the Conduit cannot answer** (unreachable, slow past its bound, a 404 or 5xx, or a body read as not valid), the last good answer
 *   is drawn if there is one, else nothing of the Conduit's: the frame is then GF1's, from the page service's own environment
 *   (`OSPREY_PAGES_SERVICE_NAME` and its kin, which the harness renders from `osprey.yaml`). One log line says so, in a fixed phrase, each
 *   time the Conduit is asked and does not answer well. A page never loses its frame and never draws a value nobody set.
 *
 * The answer replaces the environment's Themes keys whole (Amendment 6 point 3: no key-by-key overlay). `brand` and `govuk_identity`
 * are read and checked but never drawn from here: the GOV.UK identity stays the build's and the environment's (slice GF2). The page
 * service still reads nothing from the Conduit's volume (ADR-152 decision 5: the Conduit is the only way in).
 *
 * Nothing secret is written down: the log says a fixed phrase and, at most, a status. Never the body, the address or an error's message.
 */
import type { FrameSettings, Phase } from "./config.js";

/** How long an answer is kept, in milliseconds (Amendment 6 point 7: "cached for at most 30 seconds"). */
export const APPEARANCE_KEPT_MS = 30_000;
/** How long the Conduit is given to answer: a page render must not wait long for its frame. */
export const APPEARANCE_ASK_MS = 2_000;
/** The public read's path, and the logo's (`services/api/app.py`). */
export const APPEARANCE_PATH = "/v1/appearance";
export const LOGO_PATH = "/v1/appearance/logo";

/** The fixed phrases of the log, one per way of not answering well. */
export const APPEARANCE_LOG = {
  unreachable: "pages: appearance: the Conduit could not be reached; the frame is drawn from the last good answer, else the deployment's settings",
  status: (status: number): string =>
    `pages: appearance: the Conduit answered ${status}; the frame is drawn from the last good answer, else the deployment's settings`,
  invalid: "pages: appearance: the Conduit's answer is not the appearance's fixed list; the frame is drawn from the last good answer, else the deployment's settings",
} as const;

const PHASES: readonly Phase[] = ["alpha", "beta", "live", "none"];
const BRANDS = ["ospreyflow", "govuk"] as const;
const MAX_BANNER = 200;
const REQUIRED = ["brand", "govuk_identity", "service_name", "organisation", "phase"] as const;
const OPTIONAL = ["banner_text", "logo"] as const;
const SHA256 = /^[0-9a-f]{64}$/;

/** What the Conduit said, once it has passed: the Themes keys as the frame takes them, and the logo's digest when one is set. */
export interface AppearanceAnswer {
  themes: Pick<FrameSettings, "serviceName" | "organisation" | "phase" | "bannerText">;
  logo: { sha256: string } | null;
}

/** What a render draws: the Conduit's answer, or `null` when there has never been a good one (GF1's environment then). */
export interface AppearanceSource {
  current(): Promise<AppearanceAnswer | null>;
  /** Drops the kept answer (not the last good one), so the next render asks the Conduit. */
  forget(): void;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;

const aName = (value: unknown): value is string | null => value === null || (typeof value === "string" && value.trim() !== "");

/** The answer read strictly: `undefined` when anything of it is not the fixed list's shape or is outside its limits. */
export function readAppearance(body: unknown): AppearanceAnswer | undefined {
  if (!isPlainObject(body)) return undefined;
  const keys = Object.keys(body);
  if (keys.some((key) => !(REQUIRED as readonly string[]).includes(key) && !(OPTIONAL as readonly string[]).includes(key))) return undefined;
  if (REQUIRED.some((key) => !(key in body))) return undefined;
  const { brand, govuk_identity: identity, service_name: service, organisation, phase, banner_text: banner, logo } = body;
  if (!BRANDS.some((one) => one === brand) || typeof identity !== "boolean") return undefined;
  if (!aName(service) || !aName(organisation)) return undefined;
  const known = PHASES.find((one) => one === phase);
  if (known === undefined) return undefined;
  // `banner_text` is left out when unset (`AppearanceTold`); a `null` is read the same way.
  if (banner !== undefined && banner !== null) {
    if (typeof banner !== "string" || banner.trim() === "" || banner.length > MAX_BANNER || /[\r\n]/.test(banner)) return undefined;
  }
  let told: AppearanceAnswer["logo"] = null;
  if (logo !== undefined && logo !== null) {
    if (!isPlainObject(logo) || Object.keys(logo).sort().join(",") !== "address,sha256") return undefined;
    if (logo["address"] !== LOGO_PATH || typeof logo["sha256"] !== "string" || !SHA256.test(logo["sha256"])) return undefined;
    told = { sha256: logo["sha256"] };
  }
  return {
    themes: {
      ...(service === null ? {} : { serviceName: service }),
      ...(organisation === null ? {} : { organisation }),
      phase: known,
      ...(typeof banner === "string" ? { bannerText: banner } : {}),
    },
    logo: told,
  };
}

export interface AppearanceSourceOptions {
  /** The Conduit's address, as the forwarder's setting gives it (`OSPREY_PAGES_CONDUIT_URL`). */
  conduitUrl: string;
  /** Milliseconds since the epoch (the app's own clock; a test moves it by hand). */
  clock?: () => number;
  log?: (message: string) => void;
  /** How long the Conduit is given; `APPEARANCE_ASK_MS` when left out. */
  askMs?: number;
}

/** The one source of the appearance for this process: one entry, kept for at most 30 seconds, and the last good answer beside it. */
export function appearanceSource(options: AppearanceSourceOptions): AppearanceSource {
  const clock = options.clock ?? Date.now;
  const log = options.log ?? ((): void => undefined);
  const url = new URL(APPEARANCE_PATH, options.conduitUrl);
  const askMs = options.askMs ?? APPEARANCE_ASK_MS;
  /** The entry: what is drawn until `until`. */
  let kept: { answer: AppearanceAnswer | null; until: number } | undefined;
  let lastGood: AppearanceAnswer | null = null;
  /** One question at a time: renders that arrive while the Conduit is being asked wait for the same answer. */
  let asking: Promise<AppearanceAnswer | null> | undefined;
  /** Moved on by `forget()`: a question asked before a save does not become the kept answer after it. */
  let generation = 0;

  async function ask(): Promise<AppearanceAnswer | null> {
    let response: Response;
    try {
      // No `Authorization`, no cookie, nothing of a request: the route needs no principal, and the answer is everyone's.
      response = await fetch(url, { headers: { Accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(askMs) });
    } catch {
      log(APPEARANCE_LOG.unreachable);
      return lastGood;
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => undefined);
      log(APPEARANCE_LOG.status(response.status));
      return lastGood;
    }
    let body: unknown;
    try {
      body = JSON.parse(await response.text());
    } catch {
      log(APPEARANCE_LOG.invalid);
      return lastGood;
    }
    const answer = readAppearance(body);
    if (answer === undefined) {
      log(APPEARANCE_LOG.invalid);
      return lastGood;
    }
    lastGood = answer;
    return answer;
  }

  return {
    async current() {
      const now = clock();
      if (kept !== undefined && now < kept.until) return kept.answer;
      if (asking === undefined) {
        const started = now;
        const mine = generation;
        const question: Promise<AppearanceAnswer | null> = ask().then((answer) => {
          if (mine === generation) kept = { answer, until: started + APPEARANCE_KEPT_MS };
          if (asking === question) asking = undefined;
          return answer;
        });
        asking = question;
      }
      return asking;
    },
    forget() {
      kept = undefined;
      asking = undefined;
      generation += 1;
    },
  };
}

/** The frame's settings for a render: the environment's (GF1), with the Conduit's Themes keys in place of its own, whole. */
export function settingsInForce(environment: FrameSettings, answer: AppearanceAnswer | null): FrameSettings {
  if (answer === null) return environment;
  const { serviceName: _s, organisation: _o, phase: _p, bannerText: _b, ...deployment } = environment;
  return { ...deployment, ...answer.themes };
}
