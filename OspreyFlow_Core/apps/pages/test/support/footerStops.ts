/**
 * The GOV.UK frame's footer stops (slice GF1; scenario FR12): every GOV.UK page's tab order ends with these two links, after the
 * page's own stops. A page test that pins its stops appends these, in the shape it pins them in, and changes nothing else.
 */
export const FOOTER_TEXTS = ["Accessibility statement", "Cookies"] as const;
export const FOOTER_HREFS = ["/accessibility-statement", "/accessibility-statement#cookies"] as const;
/** As `tag: text`, the shape the keyboard specs and most page tests pin. */
export const FOOTER_TAB_STOPS = ["a: Accessibility statement", "a: Cookies"] as const;
