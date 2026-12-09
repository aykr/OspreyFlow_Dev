/**
 * How this works (FE7; ruling R91): the three explainers, one page, `/how-this-works`, with a section for each role
 * (`#access`, `#data`, `#analyst`), linked from that role's Home card and from the administrator's Welcome step. Each is the first
 * chapter of its role's guide; the guides themselves are mirrored later (FE13). Words alone (`views/explainerWords.ts`): the page reads
 * nothing from the Conduit and says the same to every signed-in person. A core route of the GOV.UK tree (`app.ts`), as About is, not
 * a FUNCTIONS row: it has no React twin.
 */
import type { Request, Response } from "express";

import { EXPLAINER_WORDS } from "./views/explainerWords.js";

export const EXPLAINERS_PATH = "/how-this-works";

/** The page, for a signed-in person; a request with no session goes to sign-in, as every page's does. */
export function explainersHandler(req: Request, res: Response): void {
  if (!req.session?.auth) {
    res.redirect(302, "/session/sign-in");
    return;
  }
  res.render("how-this-works", { title: EXPLAINER_WORDS.title, page: "how-this-works", words: EXPLAINER_WORDS });
}
