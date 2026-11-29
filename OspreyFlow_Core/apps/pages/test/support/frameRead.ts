/**
 * The GOV.UK frame's one Conduit read (slice HM2; scenario FR, FR25 to FR34): every page of the GOV.UK tree that renders below 400
 * with its own view asks `GET /v1/me/rights` once, as the person, inside its render and so after the page's own reads, for the places
 * in its header. A page test that pins the calls one render makes appends this, in the shape it pins them in, and changes nothing
 * else; the 404 page and every refusal make no such read (FR27).
 */
export const FRAME_READ = "GET /v1/me/rights" as const;
export const FRAME_READ_PATH = "/v1/me/rights" as const;

/** The calls as `METHOD path`, from any fixture's record that has `method` and `path` (or `url`). */
export function asLines(calls: readonly { method: string; path?: string; url?: string }[]): string[] {
  return calls.map((call) => `${call.method} ${(call.path ?? call.url ?? "").split("?")[0]}`);
}

/** The places a page test's reader is offered when their rights open the Glass alone (its page, `/cases`): by address, and as a stop. */
export const GLASS_PLACE_HREFS = ["/cases"] as const;
export const GLASS_PLACE_STOPS = ["a: The Glass"] as const;
