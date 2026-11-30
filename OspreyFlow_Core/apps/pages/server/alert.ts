/**
 * An alert's own page, read-only, on the GOV.UK tree (slice RM1c; ADR-146 decision 6; ADR-152 decisions 1, 5, 6 and 12; FUNCTIONS row
 * `alert-detail`; scenario AL of `spec/08_ACCEPTANCE_SCENARIOS.md`):
 *
 *   GET /alerts?alert=<id>   the alert, as the person may read it
 *   GET /alerts/<id>         its address (Home, a board, an email, the queue): a 303 to the page (`app.ts`, `alertAddress` below)
 *
 * **Two reads, both as the person, as React makes them** (`apps/workspace/src/alerts/address.ts`, then `explainAlert`): the alert's address,
 * `GET /v1/alerts/{id}`, which says which case it is worked in and refuses a missing alert and one the reader may not see in one way (404
 * `alert_not_found`), then its explanation in that case, `GET /v1/investigations/{case}/alert-queue/{id}`, for what the address's own
 * explanation does not carry (the suppressed mark, the lead's tools, *what fired it*, the hotlist's entry to its owner alone).
 *
 * **Access control is the Conduit's, and this page adds none and takes none away** (rules 3, 4 and 7). Every refusal, whatever its reason
 * (the right, the place, the case, the alert, its evidence, a token not known), is one page: 404, "There is no alert at this address that you
 * can see.", with the way back to the queue. A read that fails is said in words (502), never drawn as an empty alert. The alert's id is
 * checked as a plain name before anything is asked (`plainName.ts`), and so is the case the address names. It writes nothing and takes GET
 * alone; working the alert is RM1d1 onward.
 */
import type { NextFunction, Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { ALERT_PATH, ALERT_WORDS, alertView, caseOfAddress } from "./views/alertWords.js";
import type { AlertView } from "./views/alertWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** The status of a read, and its body when it was 200: 0 for a Conduit that could not be reached. */
async function readAs(conduit: Conduit, path: string): Promise<{ status: number; json: unknown }> {
  try {
    const reply = await conduit({ path });
    return { status: reply.status, json: reply.status === 200 ? reply.json : undefined };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return { status: 0, json: undefined };
    throw error;
  }
}

function noAlert(res: Response): void {
  res.status(404).render("alert", { title: ALERT_WORDS.noAlert.title, page: "alert", words: ALERT_WORDS, refused: true });
}

function unreadable(res: Response, settings: Settings): void {
  settings.log("pages: alert: the alert could not be read (502)");
  res.status(502).render("error", ALERT_WORDS.unreadable);
}

function draw(res: Response, view: AlertView): void {
  res.status(200).render("alert", { title: view.heading, page: "alert", words: ALERT_WORDS, a: view });
}

async function alertGet(req: Request, res: Response): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    res.status(503).render("error", ALERT_WORDS.unavailable);
    return;
  }
  const alertId = identifier(req.query["alert"]);
  if (alertId === undefined) {
    noAlert(res);
    return;
  }
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: alert: the person's access could not be prepared (502)");
    res.status(502).render("error", ALERT_WORDS.unavailable);
    return;
  }
  const address = await readAs(conduit, v1("alerts", alertId));
  if (address.status >= 400 && address.status < 500) {
    noAlert(res);
    return;
  }
  const caseId = address.status === 200 ? caseOfAddress(address.json, identifier) : undefined;
  if (caseId === undefined) {
    unreadable(res, settings);
    return;
  }
  const explained = await readAs(conduit, v1("investigations", caseId, "alert-queue", alertId));
  if (explained.status >= 400 && explained.status < 500) {
    noAlert(res);
    return;
  }
  const view = explained.status === 200 ? alertView(explained.json, caseId, alertId) : undefined;
  if (view === undefined) {
    unreadable(res, settings);
    return;
  }
  draw(res, view);
}

/**
 * The address `/alerts/<id>` (ADR-146 decision 6), which the front proxy sends here once `/alerts` is the page service's: a 303 to the page,
 * the id checked as a plain name first. Anything else under `/alerts/` falls through to the service's own 404, and nothing is asked.
 */
export function alertAddress(req: Request, res: Response, next: NextFunction): void {
  const raw = req.params["id"];
  const id = identifier(raw);
  if (id === undefined) {
    next();
    return;
  }
  res.redirect(303, `${ALERT_PATH}?alert=${encodeURIComponent(id)}`);
}

export const alertPage: PageModule = {
  id: "alert-detail",
  path: ALERT_PATH,
  methods: ["GET"],
  trees: ["govuk"],
  handler: alertGet,
};
