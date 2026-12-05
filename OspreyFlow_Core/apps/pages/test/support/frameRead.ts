/**
 * The GOV.UK frame's own Conduit reads: every page of the GOV.UK tree that renders below 400 with its own view asks, as the person,
 * inside its render and so after the page's own reads, `GET /v1/me/rights` once for the places in its header (slice HM2; FR25 to
 * FR34) and then `GET /v1/handling-scheme` once for the marking strip's order (slice SB2; scenario SB). A page test that pins the
 * calls one render makes appends these, in the shape it pins them in, and changes nothing else; the 404 page and every refusal make
 * neither read (FR27, SB4).
 */
export const FRAME_READ = "GET /v1/me/rights" as const;
export const SCHEME_READ = "GET /v1/handling-scheme" as const;
export const FRAME_READS = [FRAME_READ, SCHEME_READ] as const;
/**
 * On a case's page whose own reads in that render did not include the person's own case list (`GET /v1/investigations`, no query), the
 * frame reads it once, after the rights and before the scheme, to name the case in "Where you are" (0.7.5 group 4, the owner's answer
 * S2 (ii); `server/requestReads.ts`). A page that read the list itself is not read again: its tests keep `FRAME_READS`.
 */
export const CASE_LIST_READ = "GET /v1/investigations" as const;
export const CASE_FRAME_READS = [FRAME_READ, CASE_LIST_READ, SCHEME_READ] as const;
export const CASE_FRAME_PATHS = ["/v1/me/rights", "/v1/investigations", "/v1/handling-scheme"] as const;
export const FRAME_READ_PATH = "/v1/me/rights" as const;
/** The same two reads as paths alone, for a test that pins the calls by path or address. */
export const FRAME_PATHS = ["/v1/me/rights", "/v1/handling-scheme"] as const;

/** The calls as `METHOD path`, from any fixture's record that has `method` and `path` (or `url`). */
export function asLines(calls: readonly { method: string; path?: string; url?: string }[]): string[] {
  return calls.map((call) => `${call.method} ${(call.path ?? call.url ?? "").split("?")[0]}`);
}

/** The places a page test's reader is offered when their rights open the Glass alone (its page, `/cases`): by address, and as a stop. */
export const GLASS_PLACE_HREFS = ["/cases"] as const;
export const GLASS_PLACE_STOPS = ["a: Analyse networks"] as const;
