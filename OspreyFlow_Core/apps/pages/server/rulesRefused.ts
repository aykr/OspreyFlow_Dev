/**
 * Rules and alerts' answer to a Conduit refusal (0.7.5 batch 4, REQ-044): a refusal about the person names what is missing (the
 * `rules-refused` page, 403); any other refusal is the page of a path nothing serves (404), as before (rule 3). Shared by the alert
 * queue, an alert, the rules, the rule editor, the held rows and the watches. Presentation only: the Conduit decided.
 */
import type { Response } from "express";

import { NOT_FOUND } from "./views/notFoundWords.js";
import { RULES_REFUSED_WORDS, personRefusal, refusalSaid } from "./views/rulesRefusedWords.js";

/** Where the person goes on from the refusal. */
export interface Onward {
  text: string;
  href: string;
}

/** Answers a refusal `reply` (status and body as the Conduit sent them): named when it is about the person, else not found. */
export function answerRefusal(res: Response, status: number, body: unknown, onward: Onward): void {
  const refusal = personRefusal(status, body);
  if (refusal === undefined) {
    res.status(404).render("error", { ...NOT_FOUND });
    return;
  }
  res.status(403).render("rules-refused", { title: RULES_REFUSED_WORDS.title, page: "rules", said: { ...refusalSaid(refusal), next: onward } });
}
