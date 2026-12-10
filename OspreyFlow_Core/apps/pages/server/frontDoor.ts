/**
 * The front door as pages (0.7.5 foundation, slices H3, H4 and H5): the Welcome before sign-in, "Needs you" on a page of its own,
 * and the launcher (a page of the places). Core routes of the service (`app.ts`), not FUNCTIONS rows: they have no React twin.
 *
 *  - `/welcome` is the Welcome (ADR-115 decision 8, as React's sign-in screen drew it), open without a session: the service's name, the deployment's
 *    About section when it is on (`welcome.about`), a link to sign in, and the deployment's own help and status links. Its handler
 *    reads no session data. Signed out, it calls the Conduit for nothing and shows nothing of anyone (rule 3); a signed-in visitor's
 *    frame reads their own places and marking (`places.ts`, `markingStrip.ts`), as on every page.
 *  - `/needs-you` lists what waits for the person: one `GET /v1/me/needs-you`, as Home's section reads it (`home.ts`).
 *  - `/places` offers each place the person's rights open, by its task name (the glossary), with what it is for.
 */
import type { Request, Response } from "express";

import { placesFor } from "@ospreyflow/glass-shared";

import type { Conduit } from "./conduit.js";
import { conduitFor, v1 } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { cardsFor, needsYouView } from "./home.js";
import { SessionEnded } from "./accessToken.js";
import { refusalWords } from "./views/studioWords.js";

export interface WelcomeSettings {
  /** `welcome.about`: the About section, on unless the deployment turns it off. */
  about: boolean;
  /** `welcome.account_help`: where people get help with their account. */
  accountHelp?: string;
  /** `welcome.service_status`: a page saying whether the service is up. */
  serviceStatus?: string;
}

export const FRONT_DOOR_WORDS = {
  welcomeTitle: "Welcome",
  welcomeLead: "Sign in to use this service.",
  signIn: "Sign in",
  aboutHeading: "About this service",
  about: "This service helps analysts load data, find and read the networks in it, and work the alerts that rules raise.",
  accountHelp: "Help with your account",
  serviceStatus: "Service status",
  needsYouTitle: "Needs you",
  needsYouLead: "These are waiting for you to decide or act on.",
  nothing: "Nothing needs you just now.",
  needsYouUnread: "What needs you could not be read just now. Try again shortly.",
  placesTitle: "Places",
  placesLead: "Choose what you want to do.",
  noPlace: "Your account opens no place yet. Ask an administrator to give you a role.",
  rightsUnread: "What your account may open could not be read just now. Try again shortly.",
} as const;

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/**
 * N9 (R242 and R246, decision 2): where "I can't sign in" on the identity provider's page leads when the deployment names no help page and
 * has no mail. Open without a session, reads nothing and calls no Conduit: the same words for everyone.
 */
export const SIGN_IN_HELP_PATH = "/sign-in-help";
export const SIGN_IN_HELP_WORDS = {
  title: "Help with signing in",
  ask: "Ask your administrator to help you sign in.",
  what: "They can tell you your sign-in name, reset your password, or check that your account is switched on.",
  orHelp: "You can also",
  helpLink: "get help with your account",
  back: "Back to sign in",
} as const;

export function signInHelpGet(req: Request, res: Response): void {
  const welcome = (req.app.locals["welcome"] as WelcomeSettings | undefined) ?? { about: true };
  // A person with no session sees the signed-out frame (the service's name, no places and no account links); a signed-in one, the whole.
  res.render("sign-in-help", { title: SIGN_IN_HELP_WORDS.title, page: "sign-in-help", words: SIGN_IN_HELP_WORDS, welcome, frameSignedOut: req.session?.auth === undefined });
}

/** The Welcome, for a person with no session. */
export function welcomeGet(req: Request, res: Response): void {
  const welcome = (req.app.locals["welcome"] as WelcomeSettings | undefined) ?? { about: true };
  res.render("welcome", { title: FRONT_DOOR_WORDS.welcomeTitle, page: "welcome", words: FRONT_DOOR_WORDS, welcome });
}

/** The person's Conduit, or `undefined` (the page then says its read could not be made). A session the provider ended is thrown. */
async function conduitOf(req: Request): Promise<Conduit | undefined> {
  const auth = req.session.auth;
  const settings = req.app.locals["studio"] as Settings | undefined;
  if (!auth || !settings?.forward) return undefined;
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    return undefined;
  }
}

/** One read as the person: the body when it is a 200; `"ended"` on a 401; `undefined` otherwise. */
async function read(conduit: Conduit | undefined, path: string): Promise<unknown> {
  if (conduit === undefined) return undefined;
  try {
    const reply = await conduit({ path });
    if (reply.status === 401) return "ended";
    return reply.status === 200 ? reply.json : undefined;
  } catch {
    return undefined;
  }
}

function signedIn(req: Request, res: Response): boolean {
  if (req.session?.auth) return true;
  res.redirect(302, "/session/sign-in");
  return false;
}

/** `/needs-you`: what waits for the person. */
export async function needsYouGet(req: Request, res: Response): Promise<void> {
  if (!signedIn(req, res)) return;
  const body = await read(await conduitOf(req), v1("me", "needs-you"));
  if (body === "ended") {
    res.status(401).render("error", { title: FRONT_DOOR_WORDS.needsYouTitle, message: refusalWords(401, {}, "") });
    return;
  }
  const served = (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set<string>();
  const view = needsYouView(body, served);
  res.render("needs-you", { title: FRONT_DOOR_WORDS.needsYouTitle, page: "needs-you", words: FRONT_DOOR_WORDS, view });
}

/** `/places`: the launcher, each place the person's rights open. */
export async function placesGet(req: Request, res: Response): Promise<void> {
  if (!signedIn(req, res)) return;
  const body = await read(await conduitOf(req), v1("me", "rights"));
  if (body === "ended") {
    res.status(401).render("error", { title: FRONT_DOOR_WORDS.placesTitle, message: refusalWords(401, {}, "") });
    return;
  }
  const raw = (body as { rights?: unknown } | undefined)?.rights;
  const rights = Array.isArray(raw) && raw.every((r) => typeof r === "string") ? new Set(raw as string[]) : null;
  const served = (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set<string>();
  const launcherTiles =
    rights === null
      ? null
      : cardsFor(placesFor(rights), null, served).map((card) => ({ title: card.name, href: card.href, lead: card.who, text: card.what }));
  res.render("places", { title: FRONT_DOOR_WORDS.placesTitle, page: "places", words: FRONT_DOOR_WORDS, launcherTiles });
}
