// CO3f: a later read that no longer offers what an administrator chose, or no longer lists what they are changing,
// swaps nothing and hides nothing (`lateReadWithdrawn.test.tsx`). The choice or the form stays on the screen, the page
// says what happened in words, and what is sent is what is on the screen: the Conduit is the one that refuses.
import { useRef, type ReactNode } from "react";

export interface Offer {
  value: string;
  label: string;
}

/** The name of anything offered since the screen was drawn, so a choice a later read drops keeps its name. A value
 * never offered is its own name. */
export function useSeenNames(offers: readonly Offer[]): (value: string) => string {
  const seen = useRef(new Map<string, string>());
  for (const offer of offers) seen.current.set(offer.value, offer.label);
  return (value) => seen.current.get(value) ?? value;
}

/** How a kept choice reads in its list. */
export const noLongerOffered = (name: string) => `${name} (no longer offered)`;

/** What to do about a kept choice: only the administrator changes it. */
export const KEPT_WORDS = "It is left chosen: choose again, or it is sent as shown.";

/** The words beside a kept choice or form, announced as they appear. */
export function WithdrawnWords({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="label" style={{ margin: 0 }}>
      {children}
    </p>
  );
}

/** A form opened on one item of a list that a read repeats. While the item is listed the form is given it as read; once
 * a later read no longer lists it, the form stays on the item as last read, with what was typed, and the page says so.
 * Give it a `key` of what it is open on. */
export function KeptOpen<T>({
  found,
  name,
  children,
}: {
  found: T | undefined;
  name: (item: T) => string;
  children: (item: T) => ReactNode;
}) {
  const last = useRef(found);
  if (found !== undefined) last.current = found;
  const item = last.current;
  if (item === undefined) return null;
  return (
    <>
      {found === undefined && (
        <WithdrawnWords>
          {`${name(item)} is no longer listed. The form and what you typed are left as they are; the server decides what happens if you send it.`}
        </WithdrawnWords>
      )}
      {children(item)}
    </>
  );
}
