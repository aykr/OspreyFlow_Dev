// Admin › People's words about a person's account, kept once for both front ends (ADR-152 decision 6; slice AD3e2 moved them, byte for
// byte but for the person's type, out of the React `admin/sections/People.tsx`, which imports them back): what removing a person does,
// said before it is done, and whether a clearance clears an item's marking, for *Transfer to…*.

/** ADR-112 Amendment 3: what removing a person does, said before it is done. */
export function removalWords(person: { name?: string | null; username: string }): string {
  const who = person.name && person.name !== person.username ? `${person.name} (${person.username})` : person.username;
  return (
    `Remove ${who}? Their account is deleted: they can no longer sign in, and their sign-in name and email address ` +
    "become free to use again. Cases, alerts and pipelines they made stay as they are and show their id in place of " +
    "their name. This cannot be undone. To keep the account but stop them signing in, disable it instead."
  );
}

/** Whether a clearance clears a marking, by the scheme's order; an unknown one clears nothing. */
export function clearsMarking(levels: string[], clearance: string | null | undefined, marking: string): boolean {
  const held = clearance ? levels.indexOf(clearance) : -1;
  const needed = levels.indexOf(marking);
  return held >= 0 && needed >= 0 && held >= needed;
}
