/**
 * The Welcome page (0.7.5 group 4, task FC16; the owner's ruling R100: "a Welcome page for a first sign-in, by role, reopened from
 * Help"; the final prototype's `welcome`):
 *
 *   GET  /start   the person welcomed by name, role, unit and clearance, with their role's three starting points
 *
 * **A first sign-in lands here.** Home (`/`, `home.ts`), where a sign-in lands, already reads the person's own `GET /v1/me`; when
 * its `welcome_seen` is `false`, home sends them here (`welcomeFlag.ts`). Any other answer, a missing flag or a failing read included,
 * shows home as before: nothing is added to the sign-in, and nothing is read twice. A sign-in bound for an address of its own goes
 * there.
 *
 * **Shown once, then from Help.** Drawing the page marks it seen (`POST /v1/me/welcome/seen`, the person's own flag); Help links to
 * it. A mark that fails is not said: the page shows once more at the next sign-in.
 *
 * **By role.** Each built-in role it welcomes has the prototype's three starting points (`views/welcomeWords.ts`); a person holding
 * several is shown each, under its own heading; one holding none of them is told where to begin. It is drawn on the server and
 * complete with scripts off. Who the person is comes from `GET /v1/me` (the Conduit's resolution, never the token's claims); their
 * name from the sign-in.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { conduitFor, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { WELCOME_ORDER, WELCOME_ROLES, WELCOME_WORDS } from "./views/welcomeWords.js";
import { WELCOME_PATH } from "./welcomeFlag.js";


// ------------------------------------------------------------------------------------------------ the page

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

interface Me {
  clearance: string;
  org_unit: string;
  roles: string[];
}

function meOf(body: unknown): Me | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const b = body as Record<string, unknown>;
  const roles = b["roles"];
  if (typeof b["clearance"] !== "string" || typeof b["org_unit"] !== "string" || !Array.isArray(roles)) return undefined;
  if (!roles.every((r) => typeof r === "string")) return undefined;
  return { clearance: b["clearance"], org_unit: b["org_unit"], roles: roles as string[] };
}

const article = (name: string): string => (/^[AEIOU]/.test(name) ? "an" : "a");

async function conduitOf(req: Request): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return undefined;
  return conduitFor(settings.forward, auth, settings.log);
}

function draw(res: Response, status: number, view: Record<string, unknown>): void {
  res.status(status).render("welcome-start", { title: WELCOME_WORDS.pageTitle, page: "welcome-start", words: WELCOME_WORDS, view });
}

async function welcomeGet(req: Request, res: Response): Promise<void> {
  let conduit: Conduit | undefined;
  try {
    conduit = await conduitOf(req);
  } catch (error) {
    if (error instanceof SessionEnded) return void res.redirect(303, "/session/sign-in");
    throw error;
  }
  const failed = (): void => draw(res, 503, { failed: true });
  if (conduit === undefined) return failed();
  let me: Me | undefined;
  try {
    const reply = await conduit({ path: v1("me") });
    if (reply.status === 401) return void res.redirect(303, "/session/sign-in");
    me = reply.status === 200 ? meOf(reply.json) : undefined;
  } catch {
    me = undefined;
  }
  if (me === undefined) return failed();
  const held = WELCOME_ORDER.filter((id) => me.roles.includes(id)).map((id) => WELCOME_ROLES[id]!);
  // Marked as it is drawn; a mark that fails only shows the page once more at the next sign-in.
  try {
    await conduit({ method: "POST", path: v1("me", "welcome", "seen") });
  } catch {
    // not said: see above
  }
  draw(res, 200, {
    name: req.session.auth?.displayName ?? "",
    who: held.map((r) => ({ article: article(r.name), name: r.name })),
    unit: me.org_unit,
    clearance: me.clearance,
    roles: held.map((r) => ({ heading: WELCOME_WORDS.asRole(r.name), steps: r.steps })),
    several: held.length > 1,
  });
}

export const welcomePage: PageModule = {
  id: "welcome-by-role",
  path: WELCOME_PATH,
  methods: ["GET"],
  trees: ["govuk"],
  handler: welcomeGet,
};
