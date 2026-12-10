/**
 * The reference code on the "Problem with the service" page (N9, the owner's rulings R242 and R246, "as recommended"): what a person
 * reads to an administrator, and what the administrator searches the log for, so the page can say nothing of the cause (rule 3: nothing
 * of the service's insides reaches a page).
 *
 * Eight characters in two groups of four ("7Q3K-9WDH"), random, from an alphabet without the look-alikes (no 0, O, 1 or I): 32 to the power of
 * eight, about 10^12, so two errors in one log never share one by chance. It carries no product name, and it is derived from nothing: not
 * the session, the person, the time, the request or the error. A reference that came from any of those would be a secret's cousin.
 */
import { randomInt } from "node:crypto";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function group(): string {
  let characters = "";
  for (let i = 0; i < 4; i++) characters += ALPHABET.charAt(randomInt(ALPHABET.length));
  return characters;
}

export function newReference(): string {
  return `${group()}-${group()}`;
}
