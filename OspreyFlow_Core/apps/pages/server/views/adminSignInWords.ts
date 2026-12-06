/**
 * Admin › People's sign-in actions, their words and strict readers (slice AD3e3; ADR-112 Amendment 3 (b), ADR-114 Amendment 33,
 * ADR-148 Amendments 8 and 17; scenario AP, rows AP51 to AP64): resetting a person's sign-in (Keycloak), joining a refused
 * organisation arrival to an account, admitting guest accounts and adding a person by Entra object id (Entra ID). The words are the
 * React People screen's (`apps/workspace/src/admin/sections/People.tsx`) where it has them. An arrival's `subject` (the organisation's
 * own id for the person) is read and never drawn: it goes back only as a hidden field of the join's own forms (rule 7).
 */

import { SERVICE } from "../serviceName.js";

export const ADMIN_SIGN_IN_WORDS = {
  resetLink: "Reset sign-in…",
  resetTitle: (name: string): string => `Reset ${name}'s sign-in?`,
  resetSays: "Their sessions end now, and they choose a new password at their next sign-in: through an emailed link, or a one-time code shown to you once.",
  reset: "Reset sign-in",
  keep: "Keep it as it is",
  resetEmailed: (who: string): string => `${who} is sent an email to choose a new password.`,
  codeTitle: "Give them this one-time code",
  giveCode: (who: string): string =>
    `Give ${who} this one-time code, by a way you trust. It is shown once, here: it is not kept by ${SERVICE}, and they change it at their first sign-in.`,
  arrivals: "Refused organisation sign-ins",
  arrivalsSays:
    `These people signed in through the organisation and were refused, because an ${SERVICE} account already holds their email address. Join one to the account that is theirs, or remove that account so they arrive afresh. The identity provider keeps this list for seven days.`,
  arrivalColumns: ["Organisation account", "Last refused", "Times refused", "Join to"],
  noName: "No name given",
  joinTo: "Join to",
  choose: "Choose an account",
  join: "Join",
  joinTitle: "Join the accounts?",
  joinAccounts: "Join the accounts",
  cancel: "Cancel",
  joinChoose: "Choose the account to join them to.",
  joined: (them: string, who: string): string => `${them} is joined to ${who}.`,
  guests: "Guest accounts",
  admitGuests: "Admit guest accounts",
  guestsSays: "Guests are people from other organisations' Entra ID. Admitted, they may sign in here once they hold a role.",
  save: "Save",
  saved: "Saved.",
  addByObjectId: "Add a person by their Entra object id",
  objectId: "Entra object id",
  objectIdHint: "The person's object id from Entra ID, in lower case: 8, 4, 4, 4 and 12 characters, a to f and 0 to 9, joined by hyphens.",
  objectIdWrong: "Enter the Entra object id in lower case, as 8, 4, 4, 4 and 12 characters of a to f and 0 to 9, joined by hyphens.",
  add: "Add",
  added: (who: string): string => `${who} is added. Give them roles before they first sign in.`,
  arrivalsUnread: "Refused organisation sign-ins could not be read just now. Try again in a few minutes.",
  guestsUnread: "Whether guest accounts are admitted could not be read just now. Try again in a few minutes.",
  notDone: "That could not be done just now. Nothing was changed. Try again in a few minutes.",
  errorTitle: "There is a problem",
} as const;

/** `AddPersonInput.object_id`'s own pattern (`packages/schemas/admin.py`): a lower-case UUID. */
export const OBJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface Arrival {
  subject: string;
  name: string;
  lastRefused: string;
  attempts: number;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `GET /v1/admin/organisation-arrivals`'s list, read strictly, or `undefined`. */
export function arrivalsOf(body: unknown): Arrival[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: Arrival[] = [];
  for (const a of body) {
    if (!isObject(a)) return undefined;
    const { subject, provider_username, last_refused, attempts } = a;
    if (typeof subject !== "string" || subject === "" || typeof provider_username !== "string" || typeof last_refused !== "string" || !Number.isInteger(attempts)) return undefined;
    out.push({ subject, name: provider_username, lastRefused: last_refused, attempts: attempts as number });
  }
  return out;
}

/** React's `joinWords`, said before the join is made. */
export function joinWords(arrivalName: string, person: { name: string; username: string }): string {
  const them = arrivalName || "this organisation account";
  const who = person.name && person.name !== person.username ? `${person.name} (${person.username})` : person.username;
  return (
    `Join ${them} to ${who}? From their next sign-in through the organisation they land in ${person.username}'s ` +
    "account, with its roles, clearance and cases. Do this only if you are sure they are the same person: the " +
    "organisation said only that its account carries the same email address."
  );
}

/** `GET /v1/admin/sign-in/guests`'s `GuestSignIn`, or `undefined`. Who changed it is not drawn: it is Audit's (convention 3). */
export function guestsOf(body: unknown): { admitted: boolean } | undefined {
  return isObject(body) && typeof body["admitted"] === "boolean" ? { admitted: body["admitted"] } : undefined;
}

/** A refusal the Conduit says in words for an administrator (`PersonActionRefused`: 409 `{error, detail}`; the guests' 409 under
 * `detail`), or `undefined` for any other answer. Only the words are drawn, never the code. */
export function refusalWords409(status: number, body: unknown): string | undefined {
  if (status !== 409 || !isObject(body)) return undefined;
  const words = (b: unknown): string | undefined => (isObject(b) && typeof b["detail"] === "string" && b["detail"].trim() !== "" ? b["detail"] : isObject(b) && typeof b["message"] === "string" ? b["message"] : undefined);
  return words(body) ?? (isObject(body["detail"]) ? words(body["detail"]) : undefined);
}
