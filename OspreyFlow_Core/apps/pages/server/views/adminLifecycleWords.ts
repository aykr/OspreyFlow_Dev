/**
 * Disabling a person with *Transfer to…*, enabling, removing, and naming an Author: the words and the views (slice AD3e2; ADR-145 decision
 * 6 and Amendments 5 and 9; ADR-112 Amendment 3; scenario AP, rows AP38 to AP50). Nothing here is a call or a right. What removing does,
 * and whether a clearance clears an item's marking, are the shared package's (`packages/glass-shared/src/admin/personWords.ts`), the
 * React screen's. *Transfer to…* offers only enabled people, never a service account or the person themselves, who clear the item's
 * marking: an offer, since the Conduit refuses a recipient who cannot take an item. A refusal is said in words, never a code or a
 * right's identifier; an identity provider's own failure text is never shown. Plain words, British English.
 */
import { clearsMarking, removalWords } from "@ospreyflow/glass-shared";

import type { Person } from "./adminPersonWords.js";

export const ADMIN_LIFECYCLE_WORDS = {
  disableLink: "Disable…",
  enable: "Enable",
  removeLink: "Remove…",
  disableTitle: (name: string): string => `Admin: Disable ${name}`,
  answersFor: (who: string, n: number): string =>
    `${who} answers for ${n} ${n === 1 ? "thing" : "things"}. Choose who takes each one: nothing is deleted, and every transfer is audited.`,
  answersForNothing: (who: string): string => `${who} answers for nothing listed here.`,
  transferTo: (label: string): string => `Transfer to, for ${label}`,
  transferChoice: "Transfer to…",
  notYetListed: (kinds: readonly string[]): string => `Not listed here yet: ${kinds.join(", ")}.`,
  transferAndDisable: "Transfer and disable",
  confirmDisabling: "Confirm disabling",
  cancel: "Cancel",
  chooseFor: (label: string): string => `Choose who takes ${label}.`,
  notInPlan: "What they answer for has changed since this page was drawn: choose again for each item.",
  disabled: (name: string): string => `${name} is disabled.`,
  enabled: (name: string): string => `${name} is enabled.`,
  removeTitle: (name: string): string => `Admin: Remove ${name}`,
  removeAccount: "Remove the account",
  keepIt: "Keep it",
  removed: (name: string): string => `${name}'s account is removed.`,
  cannotDisableYourself: "You cannot disable your own account.",
  cannotRemoveYourself: "You cannot remove your own account.",
  locksOut: "This would leave nobody able to manage people: keep Manage people with at least one enabled person who has signed in.",
  leadLeavesTeam: "They lead or cover a team: hand the lead over, or end the cover, first.",
  incomplete: "Every item chosen was transferred, and those stand, but the account was not disabled. Disable them again: there is nothing left of those to transfer.",
  noAuthor: (n: number): string =>
    `${n === 1 ? "A case" : `${n} cases`} of your unit ${n === 1 ? "has" : "have"} no Author: nobody can share ${n === 1 ? "it" : "them"}, or answer for ${n === 1 ? "it" : "them"}.`,
  authorFor: (caseName: string): string => `Author for ${caseName}`,
  nameAnAuthor: (caseName: string): string => `Name an Author of ${caseName}`,
  // R90: an Author is named in Admin › Cases (Change Author, behind Administer system), no longer from People.
  nameInCases: "Name an Author in Admin › Cases",
  authorChoice: "Choose someone",
  authorNamed: (name: string, caseName: string): string => `${name} is now an Author of ${caseName}.`,
  hasAnAuthor: (caseName: string): string => `${caseName} has an Author already: its Authors name another.`,
  chooseAuthor: (caseName: string): string => `Choose who is to be an Author of ${caseName}.`,
  errorTitle: "There is a problem",
  backToPeople: "Back to People and roles",
  notDone: "That could not be done just now. Nothing has changed. Try again in a few minutes.",
} as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";

export interface Candidate {
  id: string;
  name: string;
  username: string;
  clearance: string | null;
}

/** Who may be offered anything here: the enabled people of the list who are not service accounts. */
export function candidatesOf(list: unknown): Candidate[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const found: Candidate[] = [];
  for (const p of list as unknown[]) {
    if (!isObject(p) || !isText(p["id"]) || !isText(p["username"]) || !isText(p["name"])) return undefined;
    if (p["enabled"] === true && p["system_account"] !== true) {
      found.push({ id: p["id"], name: p["name"].trim() === "" ? p["username"] : p["name"], username: p["username"], clearance: isText(p["clearance"]) ? p["clearance"] : null });
    }
  }
  return found;
}

export interface PlanItem {
  kind: string;
  id: string;
  label: string;
  needs: string | null;
}

/** `DisablePlan`, read strictly. */
export function planOf(body: unknown): { items: PlanItem[]; notYetListed: string[] } | undefined {
  if (!isObject(body) || !Array.isArray(body["items"])) return undefined;
  const items: PlanItem[] = [];
  for (const i of body["items"] as unknown[]) {
    if (!isObject(i) || !isText(i["kind"]) || !isText(i["id"]) || !isText(i["label"])) return undefined;
    items.push({ kind: i["kind"], id: i["id"], label: i["label"], needs: isText(i["needs_clearance"]) ? i["needs_clearance"] : null });
  }
  const later = body["not_yet_listed"] ?? [];
  if (!Array.isArray(later) || !later.every(isText)) return undefined;
  return { items, notYetListed: later };
}

export interface PlanView {
  sentence: string;
  later: string | null;
  items: { n: number; name: string; label: string; choices: { value: string; label: string; selected: boolean }[]; error: string | null }[];
  button: string;
}

/** The plan's page: one *Transfer to…* per item, offering only those who may take it; `chosen` keeps a refused post's answers. */
/**
 * A select's name: the item it is for, by kind and id, never its place in the list (catch-up, 29 November 2026). The plan is read again
 * when the form is posted, and a plan that changed in between must not give a choice to another item.
 */
export const transferField = (item: PlanItem): string => `to:${item.kind}:${item.id}`;

export function planView(person: Person, plan: { items: PlanItem[]; notYetListed: string[] }, candidates: Candidate[], levels: string[], chosen: Record<string, string>, errors: Record<string, string>): PlanView {
  const others = candidates.filter((c) => c.id !== person.id);
  return {
    sentence: plan.items.length ? ADMIN_LIFECYCLE_WORDS.answersFor(person.name, plan.items.length) : ADMIN_LIFECYCLE_WORDS.answersForNothing(person.name),
    later: plan.notYetListed.length ? ADMIN_LIFECYCLE_WORDS.notYetListed(plan.notYetListed) : null,
    items: plan.items.map((item, i) => ({
      n: i + 1,
      name: transferField(item),
      label: ADMIN_LIFECYCLE_WORDS.transferTo(item.label),
      choices: others
        .filter((c) => item.needs === null || clearsMarking(levels, c.clearance, item.needs))
        .map((c) => ({ value: c.id, label: `${c.name} (${c.username})`, selected: chosen[transferField(item)] === c.id })),
      error: errors[transferField(item)] ?? null,
    })),
    button: plan.items.length ? ADMIN_LIFECYCLE_WORDS.transferAndDisable : ADMIN_LIFECYCLE_WORDS.confirmDisabling,
  };
}

/** The transfers a post names, item by item (each select named by its item, `transferField`), or the items left without a recipient. */
export function transfersOf(body: Record<string, unknown>, items: PlanItem[]): { transfers: { kind: string; id: string; to: string }[]; missing: Record<string, string>; chosen: Record<string, string> } {
  const transfers: { kind: string; id: string; to: string }[] = [];
  const missing: Record<string, string> = {};
  const chosen: Record<string, string> = {};
  for (const item of items) {
    const key = transferField(item);
    const to = body[key];
    if (typeof to === "string" && to.trim() !== "") {
      chosen[key] = to.trim();
      transfers.push({ kind: item.kind, id: item.id, to: to.trim() });
    } else {
      missing[key] = ADMIN_LIFECYCLE_WORDS.chooseFor(item.label);
    }
  }
  return { transfers, missing, chosen };
}

/** The removal's words: the shared package's. */
export const removalSentence = (person: Person): string => removalWords({ name: person.name, username: person.username });

/** `AdminPeopleRows`' cases with no Author, read strictly; an empty list when the rows say none. */
export function withoutAuthorOf(body: unknown): { id: string; name: string }[] | undefined {
  if (!isObject(body) || !Array.isArray(body["without_author"])) return undefined;
  const found: { id: string; name: string }[] = [];
  for (const c of body["without_author"] as unknown[]) {
    if (!isObject(c) || !isText(c["investigation_id"]) || !isText(c["name"])) return undefined;
    found.push({ id: c["investigation_id"], name: c["name"] });
  }
  return found;
}

/** A disable's or a removal's refusal, in words: the Conduit's own sentence where React shows it, the page's where it would name a code. */
export function lifecycleRefusalOf(status: number, body: unknown, people: readonly { id: string; name: string }[] = []): string | undefined {
  const detail = isObject(body) ? body["detail"] : undefined;
  if (!isObject(detail)) return undefined;
  const error = detail["error"];
  if (error === "cannot_disable_yourself") return ADMIN_LIFECYCLE_WORDS.cannotDisableYourself;
  if (error === "cannot_remove_yourself") return ADMIN_LIFECYCLE_WORDS.cannotRemoveYourself;
  if (error === "locks_out_administrators") return ADMIN_LIFECYCLE_WORDS.locksOut;
  if (error === "lead_leaves_team") return ADMIN_LIFECYCLE_WORDS.leadLeavesTeam;
  if (status === 502 && error === "disable_incomplete") return ADMIN_LIFECYCLE_WORDS.incomplete;
  // A plan that changed since the page was drawn: the Conduit's sentence names items by kind and id, so the page says it in its own words.
  if (status === 409 && error === "not_in_plan") return ADMIN_LIFECYCLE_WORDS.notInPlan;
  // The transfer's own refusals (`untransferred`, `recipient_refused`, `other_unit`, the withheld refusal): their sentence, as React, with
  // each account id the page knows put as the person's name (catch-up, 29 November 2026: `recipient_refused` begins with the recipient's
  // account id). The longest id first, so that no id is cut by a shorter one inside it.
  if (status === 409 && isText(detail["message"])) {
    let words = detail["message"];
    for (const p of [...people].sort((a, b) => b.id.length - a.id.length)) words = words.split(p.id).join(p.name);
    return words.endsWith(".") ? words : `${words}.`;
  }
  return undefined;
}
