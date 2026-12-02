/**
 * An entity's type in words (0.7.5 batch 3, REQ-058: internal and tool names are kept off the screen, for example `msisdn`). The Conduit
 * sends a type as its model's name ("Person", "Endpoint", "PhoneNumber", "msisdn"); a page says it as a person would. The types an
 * analyst meets most are named here; any other is said from its own name, its words split and only the first capitalised
 * ("BankAccount" and "bank_account" are both "Bank account"), never as the code.
 */
const NAMED: Readonly<Record<string, string>> = {
  Person: "Person",
  Organisation: "Organisation",
  Location: "Location",
  // `DESIGNATABLE_TYPES`' fourth: a number, an address or a handle a person is reached at.
  Endpoint: "Phone number or address",
  Event: "Event",
  Thing: "Thing",
  Account: "Account",
  msisdn: "Phone number",
  imei: "Handset identifier",
  imsi: "SIM card identifier",
};

/** A type as the page says it. */
export function typeWords(type: string): string {
  const named = NAMED[type];
  if (named !== undefined) return named;
  const words = type
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words === "" ? "Item" : words.charAt(0).toUpperCase() + words.slice(1);
}
