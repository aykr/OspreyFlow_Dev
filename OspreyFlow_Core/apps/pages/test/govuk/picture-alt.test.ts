/**
 * The owner's condition for 0.7.5 (10 December 2026, R228): every picture's alt text says what the picture is. With the file store hung a
 * picture is a broken image and its alt is all a person gets, so it is never empty, never a file name, a reference or an id.
 *
 * The kinds the pages draw from the media routes, and where each is proved:
 *  - a document's picture (`document.njk`) ........... `document.test.ts` DR5, DR19 (its negative plants: today's nameless words, empty, a file name)
 *  - a board's pictures (`boards/board.njk`) .......... `boards-pictures.test.ts` ("Picture of <the item>"); here, an item with no name
 *  - a site plan's image (`site-plans.njk`) ........... `site-plans.test.ts`; here, a site with no name
 *  - a node's picture in the live graph's Picture part  `live-pictures.spec.ts` "R228 A: the Picture part's thumbnail" (a browser: it is drawn by the page's script)
 * Treated as decorative, and so with an empty alt (GOV.UK's guidance for an image beside the words that already name what it shows):
 *  - the service's logo in the header and on the appearance page (`<img alt="">` beside the service's name),
 *  - the live graph legend's type icons (`<img alt="">` beside the type's name, in the same list item).
 * Neither comes from a media route.
 */
import { describe, expect, it } from "vitest";

import { BOARDS_WORDS } from "../../server/views/boardsWords.js";
import { SITE_WORDS } from "../../server/views/sitePlansWords.js";
import { PICTURE_WORDS } from "../../modules/graph/livePictures.js";

const nameless = (alt: string): boolean => alt.trim() === "" || /^Picture of\s*$/.test(alt) || /^The site plan\s*,/.test(alt);

describe("a picture's alt names what it is, even when the item it belongs to has no name", () => {
  it("a board's picture of an item with no name is not 'Picture of ' with nothing after it", () => {
    expect(nameless(BOARDS_WORDS.pictureAlt(""))).toBe(false);
    expect(BOARDS_WORDS.pictureAlt("OKAFOR, Callum")).toBe("Picture of OKAFOR, Callum");
  });

  it("a site plan with no name is not 'The site plan , as uploaded'", () => {
    expect(nameless(SITE_WORDS.pictureAlt(""))).toBe(false);
    expect(SITE_WORDS.pictureAlt("Pier office")).toBe("The site plan Pier office, as uploaded");
  });

  it("the live graph's thumbnail of an item with no name says so", () => {
    expect(nameless(PICTURE_WORDS.alt(""))).toBe(false);
    expect(PICTURE_WORDS.alt("OKAFOR, Callum")).toBe("Picture of OKAFOR, Callum");
  });

  it("the checker itself is red for the shapes it exists to refuse (rule 15)", () => {
    for (const bad of ["", "   ", "Picture of ", "Picture of   ", "The site plan , as uploaded"]) expect(nameless(bad), bad).toBe(true);
    for (const good of ["Picture of OKAFOR, Callum", "The site plan Pier office, as uploaded"]) expect(nameless(good), good).toBe(false);
  });
});
