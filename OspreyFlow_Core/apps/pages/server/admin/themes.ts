/**
 * Admin › Themes, a section of the Admin page (slice AD4b; ADR-152 Amendment 6, the owner's answers of 29 November 2026; ADR-152
 * decisions 5 and 12; FUNCTIONS row `admin`; scenario TH's GOV.UK rows):
 *
 *   GET   /admin?section=themes                       the two facts, the names and wording, the logo
 *   POST  /admin?section=themes  action=save           PUT /v1/appearance with exactly the four Themes keys, then a 303 and a banner
 *   POST  /admin?section=themes  (multipart) logo      PUT /v1/appearance/logo, the file's bytes with its own type
 *   GET   /admin?section=themes&action=remove-logo     the question first
 *   POST  /admin?section=themes  action=remove-logo    with confirm=yes: DELETE /v1/appearance/logo
 *
 * **Who sees it.** `GET /v1/appearance` refuses nobody (it is public, Amendment 6 point 7),
 * so the section's own read cannot be its refusal. The section asks the person's rights first (`GET /v1/me/rights`) and is drawn only for a holder of `administer_system`;
 * for anyone else it is the page of a path nothing serves, with nothing more asked. **This is an offer, not the control**: what the
 * page draws is public already, and every write is refused by the Conduit's own `administer_system` check (AD4a1's TH1, AD4a2's
 * TH13). The Conduit decides: a write it refuses with 403 or 404 is the page of a path nothing serves, whatever the rights read said.
 *
 * **The brand and the GOV.UK identity** are facts in words, never controls (point 4): they change only when the deployment is set up
 * again. The save sends exactly the four Themes keys, built here from the form (an empty field as none); nothing else the form
 * carries is ever sent, `brand`, `govuk_identity` and `_csrf` included. A refusal is the Conduit's own words on its field, the
 * entry kept.
 *
 * **The logo** is its own form (`multipart/form-data`, the anti-forgery token its first part, read by `readUploadForm`), so a file is
 * never re-sent with a wording fix. The rights are asked before a byte of the file is read, and a person without the right is
 * refused with their file unread. The kind is the file's name's (`.png`, `.svg`); any other is refused in the Conduit's own words
 * with nothing sent; every other judgement is the Conduit's (`appearance_logo.py`), whose words are drawn after "The logo was not
 * changed:". The page sends the bytes once as `PUT /v1/appearance/logo` and holds them nowhere after the call: not in the session,
 * a log line or a later call. The logo is drawn only as an `<img>` of its own address. This module logs nothing.
 */
import type { Request } from "express";

import type { AppearanceSource } from "../appearance.js";
import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { UploadRefusal, drainBody, readUploadForm } from "../upload.js";
import { ADMIN_THEMES_WORDS, PHASES, logoIsSet, logoRefusalOf, themesRefusalOf, themesView } from "../views/adminThemesWords.js";
import type { ThemesValues, ThemesView } from "../views/adminThemesWords.js";
import { refusalWords } from "../views/studioWords.js";
import { formKind } from "../csrf.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** What a Themes write did: said once, by the section's next view (slice AD4b). Fixed words only: never a file's byte. */
    themesSaid?: string;
  }
}

const SECTION_HREF = "/admin?section=themes";
const REMOVE_HREF = SECTION_HREF + "&action=remove-logo";
const RIGHT = "administer_system";
/** The Conduit's own limit (`appearance_logo.MAX_LOGO_BYTES`) and one byte: the Conduit judges a file of 256 KB and one byte itself. */
const MAX_LOGO_BYTES = 256 * 1024 + 1;
const KIND_BY_NAME: Record<string, "image/png" | "image/svg+xml"> = { png: "image/png", svg: "image/svg+xml" };
/** Thrown by the upload's hook for a person the rights do not offer the section: the page of a path nothing serves. */
const NOT_OFFERED = "not offered";
const CHECK_REFUSED = "This request could not be checked, so it was not carried out. Go back, reload the page and try again.";

interface Extra {
  values?: ThemesValues;
  error?: { field: string | null; words: string };
  logoError?: string;
}

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  const context = { title: ADMIN_THEMES_WORDS.title, page: "admin-themes", words: ADMIN_THEMES_WORDS, phases: PHASES, view, sectionHref: SECTION_HREF, removeHref: REMOVE_HREF, ...extra };
  return { kind: "page", status, template: "admin/themes", context, frame };
}
const unreadable = (status = 502): SectionOutcome => page(status, { kind: "unreadable" }, false);
const ended = (): SectionOutcome => page(401, { kind: "ended" }, false, { ended: refusalWords(401, undefined, "") });
const message = (status: number, words: string): SectionOutcome => page(status, { kind: "message", words }, false);
const stops = (r: SectionOutcome | Reply): r is SectionOutcome => "kind" in r;

function judged(reply: Reply | undefined): SectionOutcome | Reply {
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  if (reply.status !== 200) return unreadable();
  return reply;
}

/** The person's rights, as the person: an outcome that stops the page, or true when they hold `administer_system`. */
async function offered(conduit: Conduit): Promise<SectionOutcome | true> {
  const reply = judged(await ask(conduit, v1("me", "rights")));
  if (stops(reply)) return reply;
  const rights = (reply.json as { rights?: unknown } | null | undefined)?.rights;
  if (!Array.isArray(rights) || !rights.every((r): r is string => typeof r === "string")) return unreadable();
  return rights.includes(RIGHT) ? true : { kind: "not-found" };
}

/** What is in force, as the public read tells it, and the logo's kind from the logo's own answer when one is set. */
async function readThemes(conduit: Conduit): Promise<SectionOutcome | ThemesView> {
  const told = judged(await ask(conduit, v1("appearance")));
  if (stops(told)) return told;
  const set = logoIsSet(told.json);
  if (set === undefined) return unreadable();
  let kind: "png" | "svg" | null = null;
  if (set) {
    const logo = judged(await ask(conduit, v1("appearance", "logo")));
    if (stops(logo)) return logo;
    kind = logo.type === "image/png" ? "png" : logo.type === "image/svg+xml" ? "svg" : null;
    if (kind === null) return unreadable();
  }
  return themesView(told.json, kind) ?? unreadable();
}
const isView = (r: SectionOutcome | ThemesView): r is ThemesView => !("kind" in r);

async function themesPage(conduit: Conduit, status: number, extra: Extra & { said?: string } = {}): Promise<SectionOutcome> {
  const view = await readThemes(conduit);
  if (!isView(view)) return view;
  return page(status, { kind: "themes", ...view, values: extra.values ?? view.values, said: extra.said, error: extra.error, logoError: extra.logoError }, true, extra.error || extra.logoError ? { errorTitle: true } : {});
}

async function write(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** A write's answer the section does not draw itself: the session's end, the Conduit's refusal (the Conduit decides), a failure. */
function settled(reply: Reply | undefined): SectionOutcome | undefined {
  if (reply === undefined) return message(502, ADMIN_THEMES_WORDS.notDone);
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  return undefined;
}

async function themesGet(req: Request, access: Access): Promise<SectionOutcome> {
  const keys = Object.keys(req.query);
  const asking = keys.includes("action");
  if (!keys.every((k) => k === "section" || k === "action") || (asking && req.query["action"] !== "remove-logo")) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  const may = await offered(access.conduit);
  if (may !== true) return may;
  if (asking) {
    const view = await readThemes(access.conduit);
    if (!isView(view)) return view;
    if (view.logo === null) return { kind: "see-other", location: SECTION_HREF };
    return page(200, { kind: "remove-logo" }, true);
  }
  const said = req.session.themesSaid;
  if (said !== undefined) delete req.session.themesSaid;
  return themesPage(access.conduit, 200, said === undefined ? {} : { said });
}

/** The form's string fields; anything else it carries is never read. */
function fieldsOf(req: Request): Record<string, string> {
  const fields: Record<string, string> = {};
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null) {
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

const orNone = (value: string | undefined): string | null => (value === undefined || value === "" ? null : value);

/**
 * A change the Conduit took: this process's kept appearance is dropped, so the saver's next page (after the 303) is drawn from the
 * Conduit's new answer (slice AD4c, `server/appearance.ts`; question 3 (a) of its brief). Another replica waits out its 30 seconds.
 */
function forgetAppearance(req: Request): void {
  (req.app.locals["appearance"] as AppearanceSource | undefined)?.forget();
}

async function save(req: Request, conduit: Conduit, fields: Record<string, string>): Promise<SectionOutcome> {
  const values: ThemesValues = {
    organisation: fields["organisation"] ?? "",
    service_name: fields["service_name"] ?? "",
    phase: fields["phase"] ?? "none",
    banner_text: fields["banner_text"] ?? "",
  };
  // Exactly the four Themes keys, built here: nothing else the form carries is sent.
  const json = { service_name: orNone(values.service_name), organisation: orNone(values.organisation), phase: values.phase, banner_text: orNone(values.banner_text) };
  const reply = await write(conduit, { method: "PUT", path: v1("appearance"), json });
  const stop = settled(reply);
  if (stop) return stop;
  if (reply?.status === 422) {
    const why = themesRefusalOf(reply.json);
    if (why === undefined) return message(502, ADMIN_THEMES_WORDS.notDone);
    return themesPage(conduit, 422, { values, error: why });
  }
  if (reply?.status !== 200) return message(502, ADMIN_THEMES_WORDS.notDone);
  forgetAppearance(req);
  req.session.themesSaid = ADMIN_THEMES_WORDS.saved;
  return { kind: "see-other", location: SECTION_HREF };
}

async function removeLogo(req: Request, conduit: Conduit, fields: Record<string, string>): Promise<SectionOutcome> {
  if (fields["confirm"] !== "yes") return { kind: "not-found" };
  const reply = await write(conduit, { method: "DELETE", path: v1("appearance", "logo") });
  const stop = settled(reply);
  if (stop) return stop;
  if (reply?.status !== 200) return message(502, ADMIN_THEMES_WORDS.notDone);
  forgetAppearance(req);
  req.session.themesSaid = ADMIN_THEMES_WORDS.logoRemoved;
  return { kind: "see-other", location: SECTION_HREF };
}

async function uploadLogo(req: Request, conduit: Conduit): Promise<SectionOutcome> {
  const auth = req.session.auth;
  if (!auth) return { kind: "not-found" };
  const stallMs = (req.app.locals["studio"] as { bodyStallMs: number }).bodyStallMs;
  let form;
  try {
    form = await readUploadForm(req, {
      auth,
      maxBytes: MAX_LOGO_BYTES,
      maxFiles: 1,
      stallMs,
      tooLarge: "The logo is larger than 256 KB.",
      tooMany: ADMIN_THEMES_WORDS.chooseFile,
      // Before a byte of the file is read: a person the rights do not offer the section is refused, the file unread.
      beforeFiles: async () => {
        const may = await offered(conduit);
        if (may !== true) throw new UploadRefusal(403, NOT_OFFERED);
      },
    });
  } catch (error) {
    if (!(error instanceof UploadRefusal)) throw error;
    drainBody(req);
    // The anti-forgery check: words of its own, nothing of the form, nothing asked.
    if (error.token) return message(403, CHECK_REFUSED);
    if (error.words === NOT_OFFERED) return { kind: "not-found" };
    // A refusal that came before the hook (a length past the cap, a form that could not be read): the rights are asked now, so a
    // person the section is not offered to is shown nothing of it.
    const may = await offered(conduit);
    if (may !== true) return may;
    return themesPage(conduit, error.status, { logoError: error.words });
  }
  if (form.fields["action"] !== "logo") return { kind: "not-found" };
  const file = form.files[0];
  if (file === undefined || file.data.length === 0) {
    // No file chosen: nothing was read past the fields, so the rights are asked here as before any write.
    const may = await offered(conduit);
    if (may !== true) return may;
    return themesPage(conduit, 422, { logoError: ADMIN_THEMES_WORDS.chooseFile });
  }
  const type = KIND_BY_NAME[file.filename.split(".").pop()?.toLowerCase() ?? ""];
  if (type === undefined) return themesPage(conduit, 422, { logoError: ADMIN_THEMES_WORDS.notAKind });
  const reply = await write(conduit, { method: "PUT", path: v1("appearance", "logo"), bytes: { data: file.data, type } });
  // The bytes are dropped here: nothing after the call holds them.
  form.files.length = 0;
  const stop = settled(reply);
  if (stop) return stop;
  if (reply?.status === 413 || reply?.status === 422) {
    const words = logoRefusalOf(reply.json);
    if (words === undefined) return message(502, ADMIN_THEMES_WORDS.notDone);
    return themesPage(conduit, reply.status, { logoError: words });
  }
  if (reply?.status !== 200) return message(502, ADMIN_THEMES_WORDS.notDone);
  forgetAppearance(req);
  req.session.themesSaid = ADMIN_THEMES_WORDS.logoSet;
  return { kind: "see-other", location: SECTION_HREF };
}

async function themesPost(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  if ("failed" in access) return message(access.failed, ADMIN_THEMES_WORDS.notDone);
  if (formKind(req.headers["content-type"]) === "multipart") return uploadLogo(req, access.conduit);
  const may = await offered(access.conduit);
  if (may !== true) return may;
  const fields = fieldsOf(req);
  if (fields["action"] === "save") return save(req, access.conduit, fields);
  if (fields["action"] === "remove-logo") return removeLogo(req, access.conduit, fields);
  return { kind: "not-found" };
}

export const themes: AdminSection = {
  id: "themes",
  label: "Themes",
  group: "Running",
  order: 5,
  right: "administer_system",
  get: themesGet,
  post: themesPost,
  upload: true,
};
