/**
 * The account page, a page of the GOV.UK tree (slice SI1; FUNCTIONS row `sign-in-session`; scenario SG): the React account menu's
 * facts (`apps/workspace/src/auth/AccountMenu.tsx`) as a page of its own, linked from the header beside the sign-out.
 *
 *   GET  /account   the person's name, clearance, unit, the handling codes they may receive and their roles; the sign-out is the
 *                   layout's
 *
 * One call to the Conduit, `GET /v1/me`, as the person (`conduit.ts`: their bearer, nothing of the browser's), and nothing else
 * (question 2 (a)). The name is the session's display name, as Home shows it. It adds no access rule of its own: `/v1/me` is the
 * person's own principal, any signed-in person's. A 401 is the session's words; any other answer, or a body that is not
 * `MeResponse`, is a page of words with 502, never part of the list (rule 2). GET is the only method it answers.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { ACCOUNT_PATH, ACCOUNT_WORDS, accountView, readMe } from "./views/accountWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

function words(res: Response, status: number, said: { title: string; message: string }): void {
  res.status(status).render("error", { title: said.title, message: said.message });
}

async function accountGet(req: Request, res: Response): Promise<void> {
  const settings = req.app.locals["studio"] as Settings | undefined;
  const auth = req.session.auth;
  if (!auth || !settings?.forward) {
    words(res, 502, ACCOUNT_WORDS.unreadable);
    return;
  }
  let reply: Reply;
  try {
    const conduit = await conduitFor(settings.forward, auth, settings.log);
    reply = await conduit({ path: v1("me") });
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    if (!(error instanceof ConduitUnreachable)) settings.log("pages: account: the person's access could not be prepared (502)");
    words(res, 502, ACCOUNT_WORDS.unreadable);
    return;
  }
  if (reply.status === 401) {
    // The shared answer for a page's Conduit 401 (slice SI2): the disabled and the actionable refusals in their own words.
    words(res, 401, { title: ACCOUNT_WORDS.title, message: refusalWords(401, reply.json, "") });
    return;
  }
  const me = reply.status === 200 ? readMe(reply.json) : undefined;
  if (me === undefined) {
    if (reply.status === 200) settings.log("pages: account: the Conduit's answer was not the person's principal (502)");
    words(res, 502, ACCOUNT_WORDS.unreadable);
    return;
  }
  res.render("account", { title: ACCOUNT_WORDS.title, page: "account", words: ACCOUNT_WORDS, view: accountView(auth.displayName, me) });
}

export const accountPage: PageModule = {
  id: "sign-in-session",
  path: ACCOUNT_PATH,
  methods: ["GET"],
  trees: ["govuk"],
  handler: accountGet,
};
