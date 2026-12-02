/**
 * About this service (0.7.5 foundation, REQ-062): the page that names the product. The frame's footer links to it on every page;
 * the header and the page title carry the service's name alone. A core route of the GOV.UK tree (`app.ts`), not a FUNCTIONS row:
 * it has no React twin.
 */
import type { Request, Response } from "express";

import type { FrameView } from "./frame.js";
import { ABOUT_WORDS } from "./views/aboutWords.js";

/** About, for a signed-in person; a request with no session goes to sign-in, as every page's does. */
export function aboutHandler(req: Request, res: Response): void {
  if (!req.session?.auth) {
    res.redirect(302, "/session/sign-in");
    return;
  }
  const frame = res.locals["frame"] as FrameView | undefined;
  res.render("about", { title: ABOUT_WORDS.heading, page: "about", words: ABOUT_WORDS, serviceName: frame?.headerName ?? null });
}
