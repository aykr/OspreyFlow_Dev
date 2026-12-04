/**
 * What an Admin section is to the one Admin page (slice AD3c; scenario AX): its place in the side navigation and its handlers. A section
 * is a module of its own in this folder, listed one to a line in `sections.ts`. Its handler decides from its own Conduit reads, as the
 * person (rules 3 and 4; ADR-152 decision 5): the side navigation is an offer, never the control (ADR-145, "hiding is never the
 * control"), so the page never checks a right itself before a section has asked.
 *
 * Also here: the two small helpers every section reads with, so that each answers the Conduit's refusals the same way.
 */
import type { Request } from "express";

import { ConduitUnreachable } from "../conduit.js";
import type { Conduit, Reply } from "../conduit.js";
import type { AdminGroup } from "../views/adminWords.js";

/** The person's door to the Conduit, made once by the page; a failure is the page's 503 (no setting) or 502 (no token). */
export type Access = { conduit: Conduit } | { failed: 502 | 503 };

/** What a section's handler answers; the page draws it. */
export type SectionOutcome =
  /** The page of a path nothing serves: a refusal, or something the section does not serve. */
  | { kind: "not-found" }
  /**
   * A page: the template under `tree-govuk/`, its context, its status. `frame` asks the page to read the side navigation after the
   * section has decided: true for a page the person may read, false for one that says only that the session ended or a read failed.
   */
  | {
      kind: "page";
      status: number;
      template: string;
      context: Record<string, unknown>;
      frame: boolean;
      /** The person's rights, when the section has just read them itself (`GET /v1/me/rights`): the frame then reads them no second time. */
      rights?: readonly string[];
    }
  /** A `303` after a write (a later section's): never carrying a secret or a one-time answer (the drafts' convention 4). */
  | { kind: "see-other"; location: string };

export interface AdminSection {
  /** The query's `section`: lower-case words joined by `-`. */
  id: string;
  /** The side navigation's words for it: `sections.json`'s label. */
  label: string;
  group: AdminGroup;
  /** Its place in its group, as `sections.json` orders it (the file's line order is never read). */
  order: number;
  /** The right the side navigation offers it to (an offer: the section's own reads decide). */
  right: string;
  /**
   * `false`: served at its address but not offered in the side navigation (0.7.5 batch 5, slice A13): a section built before its Conduit
   * route exists, whose entry in `coming.ts` says so until the route lands.
   */
  offered?: false;
  get(req: Request, access: Access): Promise<SectionOutcome>;
  /** A section with no write leaves this out, and a POST to it is the page of a path nothing serves. */
  post?(req: Request, access: Access): Promise<SectionOutcome>;
  /**
   * The section reads a file upload itself (`multipart/form-data`, with `readUploadForm`, which checks the anti-forgery token as the
   * form's first part): Admin › Themes' logo (slice AD4b). The anti-forgery check leaves a multipart body of `/admin` to the section,
   * so the page refuses a multipart POST to any section that does not say this, before its handler, as an unchecked form.
   */
  upload?: true;
}

/** A section still coming: words with no link, offered to a holder of its right, as the React place shows it. */
export interface ComingSection {
  id: string;
  label: string;
  group: AdminGroup;
  order: number;
  right: string;
  coming: string;
}

/** One read, as the person: the reply, or `undefined` when the Conduit could not be reached. */
export async function ask(conduit: Conduit, path: string, query?: Record<string, string | number>): Promise<Reply | undefined> {
  try {
    return await conduit(query === undefined ? { path } : { path, query });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** A refusal the Conduit made: a 4xx, whatever its words. A 401 is the session's, said apart. */
export const refused = (reply: Reply): boolean => reply.status >= 400 && reply.status < 500 && reply.status !== 401;
