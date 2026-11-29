/**
 * The words of the statements page (slice GF1, question 3 (a)): copied from the React workspace's two static files,
 * `apps/workspace/public/accessibility-statement.html` and `cookies.html`, which stay as they are for the workspace and leave
 * with it (invariant I22). `test/govuk/frame.test.ts` (FR9) holds each heading and paragraph here to the file it came from.
 * A deployment's own statements are a later part's (AD4e, the wider list), not this one's.
 */
export const STATEMENTS_WORDS = {
  accessibility: { heading: "Accessibility statement", body: ["TODO: statement"] },
  cookies: { heading: "Cookies", body: ["TODO: cookies"] },
} as const;
