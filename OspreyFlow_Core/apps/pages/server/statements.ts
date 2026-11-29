/**
 * The accessibility and cookies statements, the GOV.UK frame's page (slice GF1; FUNCTIONS row `govuk-frame`; scenario FR):
 *
 *   GET  /accessibility-statement   the accessibility statement, then the cookies statement at `#cookies`
 *
 * The footer's two links open it (`frame.ts`). One page with two sections, as a tree holds one page per row (question 2 (a)).
 * It sits behind the session as every page does (the owner's O-F1 (a), 28 November 2026: behind sign-in for 0.7.0), names no
 * right and asks the Conduit nothing. GET is the only method it answers. The GOV.UK tree's alone: no Default twin for 0.7.0.
 */
import type { Request, Response } from "express";

import type { PageModule } from "./pages.js";
import { COOKIES_ANCHOR, STATEMENTS_PATH } from "./frame.js";
import { STATEMENTS_WORDS } from "./views/statementsWords.js";

function statementsGet(_req: Request, res: Response): void {
  res.render("statements", { title: STATEMENTS_WORDS.accessibility.heading, page: "statements", words: STATEMENTS_WORDS, cookiesId: COOKIES_ANCHOR });
}

export const statementsPage: PageModule = {
  id: "govuk-frame",
  path: STATEMENTS_PATH,
  methods: ["GET"],
  trees: ["govuk"],
  handler: statementsGet,
};
