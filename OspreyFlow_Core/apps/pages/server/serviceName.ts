/**
 * The service's name in the pages' words (0.7.5 lane B2, FC17; the owner's ruling R102: "Service name: one setting, Admin > Themes >
 * Service name, used for every name a person sees"). A words module says the service with `SERVICE`, a marker no data holds (two
 * invisible separators around a word); as each page is sent, `serviceNameInPages` puts the setting in force in its place, escaped for
 * the HTML it lands in: the frame's `service` (the deployment's service name, else the product's own). So words stay constants, and a
 * change made in Admin › Themes is said on the next page without restarting anything. `test/b2/service-name.test.ts` refuses a product
 * name hard-coded in words (SN1) and proves the marker is never left on a page (SN3).
 */
import type { RequestHandler } from "express";

import type { FrameView } from "./frame.js";

/** The marker a words module writes where the service is named. */
export const SERVICE = "⁣service⁣";

const escapeHtml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** The words with the service's name in each marker's place. */
export function withService(text: string, name: string): string {
  return text.split(SERVICE).join(name);
}

/** Puts the service's name in each marker's place in every HTML page sent, from the frame the page was drawn with. */
export function serviceNameInPages(): RequestHandler {
  return (_req, res, next) => {
    const send = res.send.bind(res);
    res.send = ((body?: unknown) => {
      if (typeof body === "string" && body.includes(SERVICE)) {
        const frame = res.locals["frame"] as FrameView | undefined;
        return send(withService(body, escapeHtml(frame?.service ?? "OspreyFlow")));
      }
      return send(body);
    }) as typeof res.send;
    next();
  };
}
