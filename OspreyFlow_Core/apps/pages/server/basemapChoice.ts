/**
 * The map a person chose under their cases' places (0.7.5 group 4, lane B2, task FE8; the final prototype's `mapx`, Choose a map: "Your
 * choice is remembered for you, in every case").
 *
 * The Conduit keeps no per-person setting for it, and this task is the page service's alone, so the choice is a cookie: the choice's
 * name and a digest of the signed-in person's subject, `<choice>.<digest>`. It is read back only for the same person, so someone else
 * signing in on the same browser starts from Streets, not from the last person's choice. The cookie names nothing of the person (a
 * one-way digest, cut short) and nothing of a case. It is not a security decision: a forged cookie can only change the forger's own
 * map, to one of the four this service holds. It does not follow the person to another device; that would need a setting in the
 * Conduit (`~/v075-reports/2026-12-05_2005_b2-FE8-plan.md`, point 3).
 */
import { createHash } from "node:crypto";

import type { Request, Response } from "express";

import { DEFAULT_BASEMAP, isBasemap } from "./views/mapsAndSitesWords.js";
import type { Basemap } from "./views/mapsAndSitesWords.js";

export const BASEMAP_COOKIE = "ofx-map";
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

const digestOf = (subject: string): string => createHash("sha256").update(`ofx-map:${subject}`).digest("hex").slice(0, 16);

const subjectOf = (req: Request): string | undefined => {
  const subject = (req.session as { auth?: { subject?: unknown } } | undefined)?.auth?.subject;
  return typeof subject === "string" && subject !== "" ? subject : undefined;
};

/** The cookie's value from the request's own header, without a parser (the service mounts none). */
function cookieOf(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === BASEMAP_COOKIE) return part.slice(at + 1).trim();
  }
  return undefined;
}

/** The person's chosen map, or Streets when they have chosen none, the cookie is another person's, or it says anything else. */
export function basemapFor(req: Request): Basemap {
  const subject = subjectOf(req);
  const value = cookieOf(req);
  if (subject === undefined || value === undefined) return DEFAULT_BASEMAP;
  const [choice, digest, ...rest] = value.split(".");
  return rest.length === 0 && isBasemap(choice) && digest === digestOf(subject) ? choice : DEFAULT_BASEMAP;
}

/** Remembers the choice for the signed-in person; false (nothing set) when no one is signed in. */
export function rememberBasemap(req: Request, res: Response, choice: Basemap): boolean {
  const subject = subjectOf(req);
  if (subject === undefined) return false;
  res.cookie(BASEMAP_COOKIE, `${choice}.${digestOf(subject)}`, { httpOnly: true, secure: true, sameSite: "lax", path: "/cases", maxAge: YEAR_MS });
  return true;
}
