// A person's own same-as decisions on the live graph, wired to the DOM (slice GG2h3; scenario GW160 to GW152): the reason box both ways
// in share, and the same-as link's menu (the backslash, the ContextMenu key or Shift+F10 on a link reached by L). The calls and the words
// are `liveResolution.ts`'s. No markup is written as a string: text by `textContent`, elements by `createElement`.
import { RESOLVE_WORDS, isSameAs, reasonProblem, resolutionCalls } from "./liveResolution.js";
import type { ResolveKind } from "./liveResolution.js";

export interface ResolutionContext {
  caseId: string;
  csrf: string;
  canvas: HTMLElement;
  /** What an item is called on this page, never its id. */
  nameOf(id: string): string;
  /** A link on the canvas: its type and its two ends; `undefined` when it is gone. */
  linkOf(id: string): { type: string; source: string; target: string } | undefined;
  /** Whether the reader may resolve here: `resolve_entities`, at the Editor level or above. */
  may(): boolean;
  /** Says a sentence in the page's notice region. */
  say(words: string): void;
}

export interface Resolution {
  /** Asks why, then sends a link or a split of the two items. */
  open(kind: ResolveKind, nodeA: string, nodeB: string): void;
  /** Opens the link's menu when the link is a same-as link and the reader may resolve; whether it did. */
  openLinkMenu(linkId: string): boolean;
  /** The store changed: a box or a menu over an item or a link that is gone is put away. */
  changed(isThere: (nodeIds: string[], linkId: string | null) => boolean): void;
}

const byId = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  if (text !== undefined) made.textContent = text;
  return made;
};

/** The keys that open a selected link's menu: the backslash, the ContextMenu key and Shift+F10 (ADR-078 Amendment 1). */
export const opensLinkMenu = (event: KeyboardEvent): boolean =>
  !event.ctrlKey && !event.metaKey && !event.altKey && ((event.key === "\\" && !event.shiftKey) || event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey));

export function attachResolution(ctx: ResolutionContext): Resolution {
  const calls = resolutionCalls(ctx.caseId, ctx.csrf);
  const box = byId("live-graph-resolve");
  const heading = byId("live-graph-resolve-heading");
  const pair = byId("live-graph-resolve-pair");
  const reason = byId<HTMLInputElement>("live-graph-resolve-reason");
  const problem = byId("live-graph-resolve-problem");
  const send = box?.querySelector<HTMLButtonElement>('button[data-action="resolve-send"]') ?? null;
  const menu = byId("live-graph-link-menu");
  const menuHeading = byId("live-graph-link-menu-heading");
  const menuList = byId("live-graph-link-menu-items");
  let asked: { kind: ResolveKind; a: string; b: string; link: string | null } | null = null;
  let menuOver: string | null = null;

  const closeBox = (): void => {
    if (box) box.hidden = true;
    asked = null;
    ctx.canvas.focus();
  };
  const closeMenu = (): void => {
    if (menu) menu.hidden = true;
    menuOver = null;
  };
  const openBox = (kind: ResolveKind, a: string, b: string, link: string | null): void => {
    if (!box || !reason || !send) return;
    asked = { kind, a, b, link };
    if (heading) heading.textContent = kind === "link" ? RESOLVE_WORDS.linkTitle : RESOLVE_WORDS.splitTitle;
    if (pair) pair.textContent = RESOLVE_WORDS.pair(ctx.nameOf(a), ctx.nameOf(b));
    // A link is *Confirm as the same* alone since C-2309: the selection's *Link as the same* went to the board.
    send.textContent = kind === "link" ? RESOLVE_WORDS.confirm : RESOLVE_WORDS.split;
    reason.value = "";
    if (problem) problem.textContent = "";
    box.hidden = false;
    reason.focus();
  };
  const sendNow = (): void => {
    const now = asked;
    if (now === null || !reason) return;
    const wrong = reasonProblem(now.kind, reason.value);
    if (wrong !== null) {
      if (problem) problem.textContent = wrong;
      reason.focus();
      return;
    }
    const names = [ctx.nameOf(now.a), ctx.nameOf(now.b)] as const;
    closeBox();
    void calls.send(now.kind, now.a, now.b, reason.value).then((refused) => ctx.say(refused ?? RESOLVE_WORDS.done[now.kind](...names)));
  };
  send?.addEventListener("click", sendNow);
  reason?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    sendNow();
  });
  box?.querySelector('button[data-action="resolve-cancel"]')?.addEventListener("click", closeBox);
  box?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    closeBox();
  });

  const items = (): HTMLElement[] => Array.from(menuList?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? []);
  menuList?.addEventListener("keydown", (event) => {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (event.key === "ArrowDown") next = (at + 1) % all.length;
    else if (event.key === "ArrowUp") next = (at - 1 + all.length) % all.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = all.length - 1;
    else if (event.key === "Escape") {
      closeMenu();
      ctx.canvas.focus();
    } else if (event.key === "Enter" || event.key === " ") (document.activeElement as HTMLElement | null)?.click();
    else return;
    event.preventDefault();
    if (next !== null) all[next]?.focus();
  });
  const entry = (says: string, act: () => void): HTMLLIElement => {
    const item = el("li", says);
    item.setAttribute("role", "menuitem");
    item.tabIndex = -1;
    item.addEventListener("click", () => {
      closeMenu();
      act();
    });
    return item;
  };

  return {
    open(kind, nodeA, nodeB) {
      if (!ctx.may()) return;
      openBox(kind, nodeA, nodeB, null);
    },
    openLinkMenu(linkId) {
      const link = ctx.linkOf(linkId);
      if (!link || !isSameAs(link.type) || !ctx.may() || !menu || !menuList) return false;
      if (menuHeading) menuHeading.textContent = RESOLVE_WORDS.linkMenu(ctx.nameOf(link.source), ctx.nameOf(link.target));
      menuList.replaceChildren(
        entry(RESOLVE_WORDS.confirm, () => openBox("link", link.source, link.target, linkId)),
        entry(RESOLVE_WORDS.split, () => openBox("split", link.source, link.target, linkId)),
      );
      menuOver = linkId;
      menu.hidden = false;
      items()[0]?.focus();
      return true;
    },
    changed(isThere) {
      if (asked !== null && !isThere([asked.a, asked.b], asked.link)) closeBox();
      if (menuOver !== null && !isThere([], menuOver)) closeMenu();
    },
  };
}
