// The link types a node can have contacts by (ADR-100 Amendment 7 decision 4), moved from the workspace's `SharedContacts.tsx`
// (slice GG3d1; I11) so the GOV.UK inspector offers the same asks: the types whose start is the node's own type, that end somewhere,
// and are not a system type.

/** The part of the ontology's `EdgeTypeDef` this needs. */
export interface ContactTypeLike {
  name: string;
  label?: string | null;
  from: readonly string[];
  to: readonly string[];
  system?: boolean;
}

export function contactTypes<T extends ContactTypeLike>(nodeType: string, edgeTypes: readonly T[]): T[] {
  return edgeTypes.filter((e) => !e.system && e.from.includes(nodeType) && e.to.length > 0);
}
