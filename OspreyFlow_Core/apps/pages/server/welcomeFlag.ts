/**
 * Where the Welcome page is, and whether a person is to be sent to it (0.7.5 group 4, task FC16; R100), apart from the page and its
 * words (`welcome.ts`), so home can ask it without bringing them in.
 */

/** `/welcome` is the signed-out front door's (ADR-115 decision 8, `frontDoor.ts`); the Welcome page after a first sign-in is at `/start`. */
export const WELCOME_PATH = "/start";

/** True only when the person's own `GET /v1/me` says, in so many words, that they have not seen the Welcome page. */
export function firstTimeOf(me: unknown): boolean {
  return typeof me === "object" && me !== null && (me as { welcome_seen?: unknown }).welcome_seen === false;
}
