/**
 * The GOV.UK frame's footer stops (slice GF1; scenario FR12): every GOV.UK page's tab order ends with these three links, after the
 * page's own stops: the two statements' links, then About this service (0.7.5, S3; REQ-062), the page that names the product. A
 * page test that pins its stops appends these, in the shape it pins them in, and changes nothing else.
 */
export const FOOTER_TEXTS = ["Accessibility statement", "Cookies", "About this service"] as const;
export const FOOTER_HREFS = ["/accessibility-statement", "/accessibility-statement#cookies", "/about"] as const;
/** As `tag: text`, the shape the keyboard specs and most page tests pin. */
export const FOOTER_TAB_STOPS = ["a: Accessibility statement", "a: Cookies", "a: About this service"] as const;
/** The heading of the frame's "Where you are" banner (HM2), which also names its region: the banner's text starts with it. */
export const WHERE_YOU_ARE_HEADING = "Where you are" as const;
