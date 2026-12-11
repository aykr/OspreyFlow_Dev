/**
 * The service's settings, from its environment. The Valkey settings use the Conduit's own names
 * (`VALKEY_HOST` and the rest, `services/api/config.py`), so the renderer sets them once; the database
 * number is the service's own (ADR-152 decision 4: "under its own database number and key prefix").
 */

import { inspect } from "node:util";

const REDACTED = "[redacted]";

/**
 * A value that must never be printed or sent. Its printed form (`String`, a template literal, `util.inspect`,
 * `console.log`) and its JSON form are "[redacted]"; the value is held in a private field, so it is not an
 * own property to enumerate or copy with a spread. Using it is a deliberate call to `reveal()`.
 */
export class Secret {
  readonly #value: string;

  constructor(value: string) {
    this.#value = value;
  }

  reveal(): string {
    return this.#value;
  }

  toString(): string {
    return REDACTED;
  }

  toJSON(): string {
    return REDACTED;
  }

  [inspect.custom](): string {
    return REDACTED;
  }
}

export interface ValkeySettings {
  host: string;
  port: number;
  /** The service's own database number, never the Conduit's. */
  db: number;
  password: string | undefined;
  tls: boolean;
}

/** The live-updates proxy's settings (ADR-152 decision 5). Present only when the Conduit's address is set. */
export interface StreamSettings {
  /** The Conduit's address as `OSPREY_PAGES_CONDUIT_URL` gives it: scheme, host and port, no path. */
  conduitUrl: string;
  /** The deployment's own origin: scheme, host and port, no trailing slash. The only `Origin` an upgrade may carry. */
  publicOrigin: string;
  /** Seconds with no frame in either direction before a socket is closed. */
  idleSeconds: number;
}

/**
 * The `/v1` forwarder's settings (ADR-152 decision 5; slice PL10). Present exactly when `OSPREY_PAGES_CONDUIT_URL` is
 * set. The forwarder does not use the deployment's public origin itself: that is the stream's alone (an upgrade's
 * `Origin` check; HTTP has none, anti-forgery is its guard). `loadConfig` still refuses to start with the address set and
 * no origin, because CO3's start refusal (`streamSettings`) ties the two: the owner's ruling of 20 November 2026 keeps it
 * for now, and decoupling them is a small slice after PL10 merges (a backlog row). Do not read this as "HTTP needs no origin".
 */
export interface ForwardSettings {
  /** The Conduit's address as `OSPREY_PAGES_CONDUIT_URL` gives it: scheme, host and port, no path. */
  conduitUrl: string;
  /** The most a JSON or other small body may be: it is read whole, so it is capped. */
  bodyMaxBytes: number;
  /** The most a raw upload may be: it streams, so only this counts. The Conduit's own default is the same. */
  uploadMaxBytes: number;
  /** Seconds of silence from the Conduit (no byte either way on the connection) before the call is given up: 504. */
  upstreamTimeoutSeconds: number;
}

/** How the service signs people in (ADR-152 decisions 4 and 5, slice PL9a). Present only when sign-in is set up. */
export interface OidcSettings {
  /** The realm's address as `OSPREY_PAGES_OIDC_ISSUER` gives it: `https`, or `http` for a loopback test address. */
  issuer: string;
  /** This service's own client in the realm. */
  clientId: string;
  /** The confidential client's secret, sent at the token address. Redacted wherever it is printed. */
  clientSecret: Secret;
  /** The deployment's own origin; the redirect address is this and `/session/callback`, matched exactly by the provider. */
  publicOrigin: string;
}

/**
 * The trees the service can serve (ADR-152 decisions 6 and 7). Since 0.7.5 (slice D4; the owner's ruling F3 of 1 December
 * 2026, one design system) there is one, the GOV.UK tree: the Default tree and its look are deleted.
 */
export const PAGES_TREES = ["govuk"] as const;
export type PagesTree = (typeof PAGES_TREES)[number];

/** The service's phase (ADR-132 decision 8): the banner shows at `alpha` or `beta`, as `deployment.py`'s `phase` says. */
export const PHASES = ["alpha", "beta", "live", "none"] as const;
export type Phase = (typeof PHASES)[number];

/**
 * The frame's settings (slice GF1; ADR-152 decision 14: "The harness renders them … into `pages`' environment"): the
 * deployment's `appearance` section as the harness passes it, each left out when `osprey.yaml` sets none. They are the same
 * for every reader and every request, so the frame they draw reads nothing.
 */
export interface FrameSettings {
  /** `appearance.service_name`: the service's name, in the header and the page title. */
  serviceName?: string;
  /** `appearance.organisation`: the organisation's name, in the header's logo place and the footer's "Run by". */
  organisation?: string;
  /** `appearance.phase`; `none` when not set. */
  phase: Phase;
  /** `appearance.banner_text`: the banner's own words, in place of "This is a new service.". */
  bannerText?: string;
  /**
   * Present only with the GOV.UK identity switched on for this deployment (`OSPREY_PAGES_GOVUK_IDENTITY`, which the harness sets only
   * when `appearance.govuk_identity` is on under the GOV.UK brand: slice GF2, ADR-152 decision 14). `publicHost` is the host of the
   * service's own public origin (`OSPREY_PAGES_PUBLIC_ORIGIN`), the one thing the crown is decided by (ADR-132 Amendment 7: on a gov.uk
   * address alone); empty when the deployment sets none, which is off gov.uk. Never a request's `Host` header.
   */
  govukIdentity?: { publicHost: string };
  /** WP-DEMO item 4 (R183 item 3): the demo walkthrough's panel, on a demo install only (`OSPREY_PAGES_DEMO_WALKTHROUGH=1`); never on a
   * client install, where it is left out (off). */
  demoWalkthrough?: boolean;
  /** `welcome.about` (0.7.5, slice H4): the Welcome's About section; on unless `OSPREY_PAGES_WELCOME_ABOUT` is 0. */
  welcomeAbout?: boolean;
  /** `welcome.account_help`: an http(s) address where people get help with their account (`OSPREY_PAGES_ACCOUNT_HELP`). */
  accountHelp?: string;
  /** `welcome.service_status`: an http(s) address saying whether the service is up (`OSPREY_PAGES_SERVICE_STATUS`). */
  serviceStatus?: string;
  /**
   * `OSPREY_PAGES_MARKING`: the deployment's protective marking (`harness/site.py`'s `marking_floor`: `governance.marking`, or the
   * handling scheme's lowest; slice SB2, ADR-115 decision 2). The strip shows it on a page with no case data, and never anything below
   * it. The harness always sets it with the page service on; left out here (a test, a developer's start) the strip shows the scheme's
   * lowest, read with the scheme.
   */
  marking?: string;
}

export interface Config {
  port: number;
  /** Which tree's templates and pages the service serves, from `OSPREY_PAGES_TREE`: the one place it is read. */
  tree: PagesTree;
  /** Signs the session cookie. Never logged, and never in an error message; printed or turned into JSON it is "[redacted]". */
  sessionSecret: Secret;
  valkey: ValkeySettings;
  /** Absent when `OSPREY_PAGES_CONDUIT_URL` is unset: there is then no proxy, and the stream path answers 404. */
  stream?: StreamSettings;
  /** Absent when `OSPREY_PAGES_CONDUIT_URL` is unset: there is then no forwarder, and every `/v1` path answers 404. */
  forward?: ForwardSettings;
  /** Absent when none of the three sign-in settings is set: sign-in then answers 503, as it did before it was built. */
  oidc?: OidcSettings;
  /**
   * The folder the map's label glyphs are read from (`OSPREY_PAGES_GLYPHS_DIR`; slice GG5b1): the tiles folder's `fonts/`, mounted
   * read-only by the renderer. Absent: no glyph is served, and every glyph path is the asset route's 404.
   */
  glyphsDir?: string;
  /** The frame's names, phase and banner words (slice GF1). */
  frame: FrameSettings;
  /** The deployment's session length in hours (`OSPREY_PAGES_SESSION_HOURS`, 8 to 12); absent: the built-in policy. */
  sessionHours?: number;
}

// Held here, not imported from `sessionPolicy.ts`: this module imports nothing of the service's own (the renderers' tests start it
// directly under Node). `sessionPolicy.ts`'s `configureSessionHours` refuses the same range, and `sessionHours.test.ts` holds the two together.
const DEFAULT_SESSION_HOURS = 8;
const MAX_SESSION_HOURS = 12;

function sessionHoursSetting(env: NodeJS.ProcessEnv): number | undefined {
  const raw = env["OSPREY_PAGES_SESSION_HOURS"];
  if (raw === undefined) return undefined;
  const hours = wholeNumber("OSPREY_PAGES_SESSION_HOURS", raw, MAX_SESSION_HOURS);
  if (hours < DEFAULT_SESSION_HOURS) {
    throw new Error(`OSPREY_PAGES_SESSION_HOURS must be from ${DEFAULT_SESSION_HOURS} to ${MAX_SESSION_HOURS}, not ${hours}`);
  }
  return hours;
}

/** Valkey's default is 16 databases, numbered 0 to 15. */
const MAX_DB = 15;
const DEFAULT_PAGES_DB = 1;

function wholeNumber(name: string, raw: string, max: number): number {
  if (!/^\d+$/.test(raw)) throw new Error(`${name} must be a whole number, not ${JSON.stringify(raw)}`);
  const value = Number(raw);
  if (value > max) throw new Error(`${name} must be at most ${max}, not ${value}`);
  return value;
}

const MIN_SECRET_LENGTH = 32;

function sessionSecret(env: NodeJS.ProcessEnv): Secret {
  const secret = env["OSPREY_PAGES_SESSION_SECRET"];
  if (secret === undefined || secret === "") {
    throw new Error("OSPREY_PAGES_SESSION_SECRET is required: it signs the session cookie");
  }
  // The message names the setting and the rule, never the value (not even a short one's, nor its length).
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`OSPREY_PAGES_SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  }
  return new Secret(secret);
}

const DEFAULT_STREAM_IDLE_SECONDS = 3600;
const MAX_STREAM_IDLE_SECONDS = 24 * 60 * 60;

/** Parses an address setting into `URL`, naming the setting in the words and never the value (it may carry a credential). */
function addressSetting(name: string, raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name} must be an address such as https://host:port`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`${name} must begin with http:// or https://`);
  if (url.username !== "" || url.password !== "") throw new Error(`${name} must not carry a user name or password`);
  if (url.search !== "" || url.hash !== "" || raw.includes("?") || raw.includes("#")) {
    throw new Error(`${name} must not carry a query or a fragment`);
  }
  return url;
}

/** The Conduit's address, or undefined when it is not set. The one place it is read, for the stream and the forwarder both. */
function conduitAddress(env: NodeJS.ProcessEnv): URL | undefined {
  const rawConduit = env["OSPREY_PAGES_CONDUIT_URL"];
  if (rawConduit === undefined || rawConduit === "") return undefined;
  const conduit = addressSetting("OSPREY_PAGES_CONDUIT_URL", rawConduit);
  if (conduit.pathname !== "/" || rawConduit.endsWith("//")) {
    throw new Error("OSPREY_PAGES_CONDUIT_URL must be the Conduit's address alone (scheme, host and port), with no path");
  }
  return conduit;
}

const DEFAULT_BODY_MAX_BYTES = 32 * 1024 * 1024;
const DEFAULT_UPLOAD_MAX_BYTES = 512 * 1024 * 1024;
/**
 * How long a Conduit may be silent before the forwarder ends the call with the worded 504 (`OSPREY_PAGES_UPSTREAM_TIMEOUT_SECONDS`): 90 seconds
 * (the owner's ruling R228, 10 December 2026; it was 3,600). It is an idle limit, not a limit on the whole call (`forward.ts` arms it as a socket
 * timeout, so each piece of an upload or of a reply starts it again), so a slow upload or a long read that keeps moving is never cut. No route
 * the forwarder serves is reasoned to need more than 90 s of silence: the long calls (an upload's tail, a model's answer) either stay quiet for
 * less, or return 202 and are read again. **This is door A only** (`forward.ts`, the browser's own `/v1` calls). The pages' server-rendered
 * calls to the Conduit (`conduit.ts`, door B) have their own clocks and are 0.7.6's.
 */
const DEFAULT_UPSTREAM_TIMEOUT_SECONDS = 90;
/** A timer's longest delay is 2^31 - 1 milliseconds; a day is well inside it. */
const MAX_UPSTREAM_TIMEOUT_SECONDS = 24 * 60 * 60;

/** A whole number of at least 1, or the default when the setting is not set. Says which setting, never more. */
function positiveSetting(env: NodeJS.ProcessEnv, name: string, fallback: number, max: number): number {
  const raw = env[name];
  if (raw === undefined) return fallback;
  const value = wholeNumber(name, raw, max);
  if (value < 1) throw new Error(`${name} must be at least 1`);
  return value;
}

function forwardSettings(env: NodeJS.ProcessEnv, conduit: URL | undefined): ForwardSettings | undefined {
  // Checked whether or not the address is set: a setting that is wrong is wrong before it is used.
  const bodyMaxBytes = positiveSetting(env, "OSPREY_PAGES_BODY_MAX_BYTES", DEFAULT_BODY_MAX_BYTES, Number.MAX_SAFE_INTEGER);
  const uploadMaxBytes = positiveSetting(env, "OSPREY_PAGES_UPLOAD_MAX_BYTES", DEFAULT_UPLOAD_MAX_BYTES, Number.MAX_SAFE_INTEGER);
  const upstreamTimeoutSeconds = positiveSetting(
    env,
    "OSPREY_PAGES_UPSTREAM_TIMEOUT_SECONDS",
    DEFAULT_UPSTREAM_TIMEOUT_SECONDS,
    MAX_UPSTREAM_TIMEOUT_SECONDS,
  );
  if (conduit === undefined) return undefined;
  return { conduitUrl: conduit.origin, bodyMaxBytes, uploadMaxBytes, upstreamTimeoutSeconds };
}

/** The deployment's own origin, which the stream's `Origin` check and the sign-in's redirect address are both built from. */
function publicOrigin(env: NodeJS.ProcessEnv, missing: string): URL {
  const raw = env["OSPREY_PAGES_PUBLIC_ORIGIN"];
  if (raw === undefined || raw === "") throw new Error(missing);
  const origin = addressSetting("OSPREY_PAGES_PUBLIC_ORIGIN", raw);
  // `URL.origin` is the scheme, host and port alone; anything else in the setting (a path, a trailing slash) would never equal a browser's `Origin`.
  if (raw !== origin.origin) {
    throw new Error(
      "OSPREY_PAGES_PUBLIC_ORIGIN must be the origin alone: scheme, host and port, lower case, with no path and no trailing slash",
    );
  }
  return origin;
}

function streamSettings(env: NodeJS.ProcessEnv, conduit: URL | undefined): StreamSettings | undefined {
  if (conduit === undefined) return undefined;
  const origin = publicOrigin(
    env,
    "OSPREY_PAGES_PUBLIC_ORIGIN is required when OSPREY_PAGES_CONDUIT_URL is set: the live-updates proxy " +
      "refuses an upgrade from any origin but the deployment's own, and has none to compare with",
  );
  const rawIdle = env["OSPREY_PAGES_STREAM_IDLE_SECONDS"];
  const idleSeconds =
    rawIdle === undefined
      ? DEFAULT_STREAM_IDLE_SECONDS
      : wholeNumber("OSPREY_PAGES_STREAM_IDLE_SECONDS", rawIdle, MAX_STREAM_IDLE_SECONDS);
  if (idleSeconds < 1) throw new Error("OSPREY_PAGES_STREAM_IDLE_SECONDS must be at least 1");
  return { conduitUrl: conduit.origin, publicOrigin: origin.origin, idleSeconds };
}

const DEFAULT_CLIENT_ID = "osprey-pages";
const OIDC_NAMES = ["OSPREY_PAGES_OIDC_ISSUER", "OSPREY_PAGES_CLIENT_ID", "OSPREY_PAGES_CLIENT_SECRET"] as const;

/** Names loopback as a test address may be reached over `http`: the host of the fake provider, never a deployment's. */
function isLoopback(hostname: string): boolean {
  return hostname === "localhost" || hostname === "[::1]" || /^127(\.\d{1,3}){3}$/.test(hostname);
}

/**
 * Sign-in's settings. None of the three set: sign-in is not set up, and answers 503 as before. Any set: the issuer
 * and the secret are both needed (the client id has its default), and so is the origin that names the callback.
 * Each message names the setting and the rule and never a value (an issuer may carry a credential).
 */
function oidcSettings(env: NodeJS.ProcessEnv): OidcSettings | undefined {
  const given = (name: string): string | undefined => {
    const value = env[name];
    return value === undefined || value === "" ? undefined : value;
  };
  if (OIDC_NAMES.every((name) => given(name) === undefined)) return undefined;

  const rawIssuer = given("OSPREY_PAGES_OIDC_ISSUER");
  const rawSecret = given("OSPREY_PAGES_CLIENT_SECRET");
  const missing = [
    ...(rawIssuer === undefined ? ["OSPREY_PAGES_OIDC_ISSUER"] : []),
    ...(rawSecret === undefined ? ["OSPREY_PAGES_CLIENT_SECRET"] : []),
  ];
  if (missing.length > 0) {
    throw new Error(
      `${missing.join(" and ")} ${missing.length === 1 ? "is" : "are"} required: once any of ${OIDC_NAMES.join(", ")} is set, ` +
        "sign-in needs the realm's address and the client's secret",
    );
  }
  if ((rawSecret as string).length < MIN_SECRET_LENGTH) {
    throw new Error(`OSPREY_PAGES_CLIENT_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  }
  let issuer: URL;
  try {
    issuer = new URL(rawIssuer as string);
  } catch {
    throw new Error("OSPREY_PAGES_OIDC_ISSUER must be an address such as https://host/realms/name");
  }
  if (issuer.protocol !== "https:" && !(issuer.protocol === "http:" && isLoopback(issuer.hostname))) {
    throw new Error("OSPREY_PAGES_OIDC_ISSUER must be an https address (http only for localhost or another loopback address)");
  }
  if (issuer.username !== "" || issuer.password !== "") throw new Error("OSPREY_PAGES_OIDC_ISSUER must not carry a user name or password");
  if (issuer.search !== "" || issuer.hash !== "" || (rawIssuer as string).includes("?") || (rawIssuer as string).includes("#")) {
    throw new Error("OSPREY_PAGES_OIDC_ISSUER must not carry a query or a fragment");
  }
  const clientId = given("OSPREY_PAGES_CLIENT_ID") ?? DEFAULT_CLIENT_ID;
  if (/\s/.test(clientId)) throw new Error("OSPREY_PAGES_CLIENT_ID must not hold a space");
  const origin = publicOrigin(
    env,
    "OSPREY_PAGES_PUBLIC_ORIGIN is required when sign-in is set up: the provider sends the person back to " +
      "the deployment's own address, and the redirect address is built from it",
  );
  return { issuer: rawIssuer as string, clientId, clientSecret: new Secret(rawSecret as string), publicOrigin: origin.origin };
}

/**
 * The tree, from `OSPREY_PAGES_TREE`: `govuk`, the only tree (slice D4), also when the setting is not there. Any other value is
 * refused in words, `default` and empty included (the Default tree is gone; a setting that is there and says nothing is a
 * renderer's mistake), so that a deployment still asking for the old look is told so at start rather than given another.
 * The one place the setting is read: everything else is handed `config.tree`.
 */
function treeSetting(env: NodeJS.ProcessEnv): PagesTree {
  const raw = env["OSPREY_PAGES_TREE"];
  if (raw === undefined) return "govuk";
  const found = PAGES_TREES.find((tree) => tree === raw);
  if (found !== undefined) return found;
  const said = raw === "" ? "empty" : JSON.stringify(raw.length > 40 ? `${raw.slice(0, 40)}…` : raw);
  const gone = raw === "default" ? " (the Default tree was removed in 0.7.5: GOV.UK is the one design system)" : "";
  throw new Error(`OSPREY_PAGES_TREE must be govuk (or left out, which means govuk), not ${said}${gone}`);
}

/**
 * The glyph folder, from `OSPREY_PAGES_GLYPHS_DIR`: an absolute path, or not set. Anything else is refused in words, empty included
 * (a setting that is there and says nothing is a renderer's mistake). The message names the setting and the rule, not the value.
 */
function glyphsSetting(env: NodeJS.ProcessEnv): string | undefined {
  const raw = env["OSPREY_PAGES_GLYPHS_DIR"];
  if (raw === undefined) return undefined;
  if (!raw.startsWith("/") || raw.includes("\0") || raw.split("/").some((segment) => segment === "..")) {
    throw new Error("OSPREY_PAGES_GLYPHS_DIR must be an absolute path to the folder that holds the map's label glyphs, with no .. in it");
  }
  return raw;
}

/** The most a banner may hold, as `deployment.py`'s `banner_text` rule says (ADR-132 Amendment 7). */
const MAX_BANNER = 200;

/**
 * The frame's settings, refused in words as `packages/schemas/deployment.py`'s `AppearanceConfig` refuses them: a phase outside
 * the four, a banner that is not one line of at most 200 characters. A name set to nothing is refused too (`min_length=1` there):
 * a setting that is there and says nothing is a renderer's mistake. Each message names the setting and the rule, never the value.
 */
function frameSettings(env: NodeJS.ProcessEnv): FrameSettings {
  const name = (setting: string): string | undefined => {
    const raw = env[setting];
    if (raw === undefined) return undefined;
    if (raw.trim() === "") throw new Error(`${setting} must not be empty: leave it out when the deployment sets none`);
    return raw;
  };
  const rawPhase = env["OSPREY_PAGES_PHASE"];
  const phase = rawPhase === undefined ? "none" : PHASES.find((one) => one === rawPhase);
  if (phase === undefined) throw new Error("OSPREY_PAGES_PHASE must be alpha, beta, live or none (or left out, which means none)");
  const banner = env["OSPREY_PAGES_BANNER_TEXT"];
  if (banner !== undefined && (banner.trim() === "" || banner.length > MAX_BANNER || /[\r\n]/.test(banner))) {
    throw new Error(`OSPREY_PAGES_BANNER_TEXT must be one line of at most ${MAX_BANNER} characters`);
  }
  const serviceName = name("OSPREY_PAGES_SERVICE_NAME");
  const organisation = name("OSPREY_PAGES_ORGANISATION");
  const marking = env["OSPREY_PAGES_MARKING"];
  if (marking !== undefined && (marking.trim() === "" || marking.length > 64 || /[\r\n]/.test(marking))) {
    throw new Error("OSPREY_PAGES_MARKING must be one line of at most 64 characters, a classification of the handling scheme");
  }
  const identity = env["OSPREY_PAGES_GOVUK_IDENTITY"];
  if (identity !== undefined && !["", "1", "true", "0", "false"].includes(identity.trim().toLowerCase())) {
    throw new Error("OSPREY_PAGES_GOVUK_IDENTITY must be 1 or true for on, or 0, false or left out for off");
  }
  const on = identity !== undefined && ["1", "true"].includes(identity.trim().toLowerCase());
  // The Welcome's settings (0.7.5, slice H4): the About section's switch, and two http(s) addresses of the organisation's own.
  const about = env["OSPREY_PAGES_WELCOME_ABOUT"];
  if (about !== undefined && !["0", "1"].includes(about)) throw new Error("OSPREY_PAGES_WELCOME_ABOUT must be 1 or 0 (or left out, which means 1)");
  const walkthrough = env["OSPREY_PAGES_DEMO_WALKTHROUGH"];
  if (walkthrough !== undefined && !["0", "1"].includes(walkthrough)) {
    throw new Error("OSPREY_PAGES_DEMO_WALKTHROUGH must be 1 (a demo install) or 0 (or left out, which means off)");
  }
  const address = (setting: string): string | undefined => {
    const raw = env[setting];
    if (raw === undefined) return undefined;
    let ok = false;
    try {
      ok = ["https:", "http:"].includes(new URL(raw).protocol);
    } catch {
      ok = false;
    }
    if (!ok) throw new Error(`${setting} must be an http(s) address`);
    return raw;
  };
  const accountHelp = address("OSPREY_PAGES_ACCOUNT_HELP");
  const serviceStatus = address("OSPREY_PAGES_SERVICE_STATUS");
  return {
    ...(about === "0" ? { welcomeAbout: false } : {}),
    ...(walkthrough === "1" ? { demoWalkthrough: true } : {}),
    ...(accountHelp === undefined ? {} : { accountHelp }),
    ...(serviceStatus === undefined ? {} : { serviceStatus }),
    ...(organisation === undefined ? {} : { organisation }),
    ...(serviceName === undefined ? {} : { serviceName }),
    phase,
    ...(banner === undefined ? {} : { bannerText: banner }),
    ...(marking === undefined ? {} : { marking }),
    ...(on ? { govukIdentity: { publicHost: hostOf(env["OSPREY_PAGES_PUBLIC_ORIGIN"]) } } : {}),
  };
}

/** The host of the service's own public origin, or empty when it is not set or not an address (off gov.uk: no crown). */
function hostOf(raw: string | undefined): string {
  if (raw === undefined) return "";
  try {
    return new URL(raw).hostname;
  } catch {
    return "";
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const secret = sessionSecret(env);
  const tree = treeSetting(env);
  const rawDb = env["OSPREY_PAGES_VALKEY_DB"];
  const db = rawDb === undefined ? DEFAULT_PAGES_DB : wholeNumber("OSPREY_PAGES_VALKEY_DB", rawDb, MAX_DB);
  const conduitDb = Number(env["VALKEY_DB"] ?? "0") || 0;
  if (db === conduitDb) {
    throw new Error(
      `OSPREY_PAGES_VALKEY_DB is ${db}, the Conduit's own database: the pages service keeps its sessions ` +
        "in a database of its own, so that nothing of either can be read or flushed as the other's",
    );
  }
  const conduit = conduitAddress(env);
  const stream = streamSettings(env, conduit);
  const forward = forwardSettings(env, conduit);
  const oidc = oidcSettings(env);
  const glyphsDir = glyphsSetting(env);
  const frame = frameSettings(env);
  const sessionHours = sessionHoursSetting(env);
  return {
    frame,
    ...(sessionHours === undefined ? {} : { sessionHours }),
    sessionSecret: secret,
    tree,
    port: wholeNumber("OSPREY_PAGES_PORT", env["OSPREY_PAGES_PORT"] ?? "8090", 65535),
    valkey: {
      host: env["VALKEY_HOST"] ?? "localhost",
      port: wholeNumber("VALKEY_PORT", env["VALKEY_PORT"] ?? "6379", 65535),
      db,
      password: env["VALKEY_PASSWORD"] || undefined,
      tls: ["1", "true", "yes"].includes((env["VALKEY_TLS"] ?? "").toLowerCase()),
    },
    ...(stream ? { stream } : {}),
    ...(oidc ? { oidc } : {}),
    ...(forward ? { forward } : {}),
    ...(glyphsDir !== undefined ? { glyphsDir } : {}),
  };
}
