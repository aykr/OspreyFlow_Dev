// The live page's expansion, wired to the DOM (slice GG2f1a; scenario GW27 to GW41): Enter on the focused item, the item's menu by `\`
// (each link type with its figure, the types with none folded into one line), *Show links among the view*, the large expansion's prompt
// and the cap's refusal (an `alertdialog`, the focus moved into it, Escape giving it back to the canvas), and an action's error. The calls
// and the words are `liveExpand.ts`'s. Elements are made with `createElement` and text set with `textContent` (decision 3); nothing is
// drawn from an answer's delta (the stream draws it).
import { EXPANSION_CONFIRM_ABOVE, describeEmptyExpansion, expansionLinksNotice, gateExpansion, linksAmongNotice, narrowingOptions } from "@ospreyflow/glass-shared";
import type { LimitExceeded, PreviewCount, WorkingSetGraph } from "@ospreyflow/glass-shared";

import { EXPAND_WORDS, canChange, capSaid, expansionCalls, labelOf, menuOf, offeredOn } from "./liveExpand.js";
import type { Level, LinkType, Written } from "./liveExpand.js";
import { SELECT_WORDS } from "./liveSelection.js";

export interface ExpansionContext {
  caseId: string;
  csrf: string;
  /** Whether the reader holds the right to investigate, which the expansion's routes need, as the page read it: `null` when the page could
   * not read it (the routes then answer for themselves). The R54 fixes' review, N2. */
  investigates: boolean | null;
  canvas: HTMLElement;
  region: HTMLElement;
  graph(): WorkingSetGraph | undefined;
  focused(): string | null;
  /** What an item is called on the page (its label, never its id). */
  nameOf(id: string): string;
  /** The selection (GG2g1), and its actions in the bar's words and order, each with what it does. */
  selected(): string[];
  selectionActions(): { says: string; act: () => void }[];
  /** GG2g4: whether an item was drawn on a board (offered no editing action), and the item's own entries (the suppression mark). */
  isDrawn(id: string): boolean;
  nodeItems(id: string): { says: string; act: () => void }[];
  /** A menu opened on an item not in the selection selects it first (§3.1d). */
  selectFirst(id: string): void;
}

export interface ExpansionHandle {
  /** The canvas's key, when it is one of the expansion's (Enter, `\`); `true` when it was. */
  key(event: KeyboardEvent): boolean;
  /** The store changed: a refusal or a menu over an item that is gone is put away. */
  changed(): void;
  /** Expands one item by every type, previewed and gated (the selection bar's Expand, GG2g1). */
  expand(nodeId: string): void;
  /** The links among these items (the selection bar's Show links, GG2g1). */
  linksAmong(nodeIds: string[]): void;
  /** Whether the reader may change the case's graph (Editor and above). */
  canChange(): boolean;
  /** Called once the level is read. */
  onLevel(then: () => void): void;
}

const byId = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  if (text !== undefined) made.textContent = text;
  return made;
};
const button = (text: string, act: () => void): HTMLButtonElement => {
  const b = el("button", text);
  b.type = "button";
  b.className = "govuk-button govuk-button--secondary";
  b.addEventListener("click", act);
  return b;
};

export function attachExpansion(ctx: ExpansionContext): ExpansionHandle {
  const calls = expansionCalls(ctx.caseId, ctx.csrf);
  const promptBox = byId("live-graph-prompt");
  const promptHeading = byId("live-graph-prompt-heading");
  const promptBody = byId("live-graph-prompt-body");
  const menuBox = byId("live-graph-menu");
  const menuHeading = byId("live-graph-menu-heading");
  const menuList = byId("live-graph-menu-items");
  const notice = byId("live-graph-notice");
  const linksButton = document.querySelector<HTMLButtonElement>('button[data-action="links-among"]');
  let level: Level | undefined;
  let types: LinkType[] | undefined;
  /** The item a prompt or the menu is open over, or `null` for the links among the view. */
  let openOver: string | null | undefined;

  const say = (words: string): void => {
    if (notice) notice.textContent = words;
  };
  const back = (): void => {
    openOver = undefined;
    if (promptBox) promptBox.hidden = true;
    if (menuBox) menuBox.hidden = true;
    ctx.canvas.focus();
  };
  const focusables = (box: HTMLElement): HTMLElement[] => Array.from(box.querySelectorAll<HTMLElement>("button, a[href], input:not([type='hidden']), [role='menuitem']")).filter((e) => !e.closest("[hidden]"));

  // ------------------------------------------------------------------------------------------ the prompts
  const prompt = (over: string | null, title: string, build: (body: HTMLElement) => void): void => {
    if (!promptBox || !promptHeading || !promptBody) return;
    if (menuBox) menuBox.hidden = true;
    promptHeading.textContent = title;
    promptBody.replaceChildren();
    build(promptBody);
    openOver = over;
    promptBox.hidden = false;
    focusables(promptBox)[0]?.focus();
  };
  promptBox?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      back();
    } else if (event.key === "Tab") {
      // The focus is held inside the dialog while it is open.
      const all = focusables(promptBox);
      const at = all.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey ? (at <= 0 ? all.length - 1 : at - 1) : at === all.length - 1 ? 0 : at + 1;
      all[next]?.focus();
      event.preventDefault();
    }
  });
  const error = (words: string): void => prompt(openOver ?? null, EXPAND_WORDS.errorTitle, (body) => body.append(el("p", words), button(EXPAND_WORDS.close, back)));

  const counted = async (nodeId: string): Promise<Record<string, PreviewCount>> => {
    const g = ctx.graph();
    const node = g?.hasNode(nodeId) ? g.getNodeAttribute(nodeId, "data") : undefined;
    if (!node || !types) return {};
    const order = g?.order ?? 0;
    const offered = offeredOn(types, node.type);
    const previews = await Promise.all(offered.map((t) => calls.preview(nodeId, t.name, order)));
    return Object.fromEntries(offered.map((t, i) => [t.name, previews[i]?.wouldAdd ?? "unavailable"]));
  };
  const choices = (body: HTMLElement, nodeId: string, options: { edgeType: string; wouldAdd: PreviewCount }[]): void => {
    if (options.length === 0) return;
    const group = el("div");
    group.setAttribute("role", "group");
    const named = el("p", EXPAND_WORDS.oneInstead);
    named.id = "live-graph-prompt-one-instead";
    group.setAttribute("aria-labelledby", named.id);
    group.append(named);
    for (const option of options) group.append(button(EXPAND_WORDS.expandBy(labelOf(option.edgeType, types ?? []), option.wouldAdd), () => void expandFrom(nodeId, option.edgeType)));
    body.append(group);
  };

  const large = async (nodeId: string, type: string | null, wouldAdd: PreviewCount): Promise<void> => {
    const options = type === null ? narrowingOptions(await counted(nodeId)) : [];
    if (!ctx.graph()?.hasNode(nodeId)) return;
    prompt(nodeId, EXPAND_WORDS.largeTitle, (body) => {
      body.append(el("p", EXPAND_WORDS.expanding(ctx.nameOf(nodeId), type === null ? null : labelOf(type, types ?? []))));
      body.append(el("p", EXPAND_WORDS.wouldAdd(wouldAdd)));
      if (wouldAdd === "unavailable") body.append(el("p", EXPAND_WORDS.nothingAdded));
      for (const option of options) body.append(button(EXPAND_WORDS.expandBy(labelOf(option.edgeType, types ?? []), option.wouldAdd), () => void expandFrom(nodeId, option.edgeType)));
      body.append(button(EXPAND_WORDS.addAll(wouldAdd), () => void send(nodeId, type)), button(EXPAND_WORDS.cancel, back));
    });
  };

  /** The cap's refusal (`spec/02` §3.1), word for word: nothing drawn, nothing cut. */
  const refusal = async (nodeId: string | null, type: string | null, refused: LimitExceeded): Promise<void> => {
    const options = nodeId !== null && type === null ? narrowingOptions(await counted(nodeId)) : [];
    if (nodeId !== null && !ctx.graph()?.hasNode(nodeId)) return;
    prompt(nodeId, nodeId === null ? EXPAND_WORDS.linksTitle : EXPAND_WORDS.capTitle, (body) => {
      body.append(el("p", nodeId === null ? EXPAND_WORDS.linksRefused : EXPAND_WORDS.refused(ctx.nameOf(nodeId))), el("p", capSaid(refused)), el("p", EXPAND_WORDS.nothingAdded));
      if (nodeId !== null) choices(body, nodeId, options);
      // Save a smaller view…: the case page's save form (GR1d), which saves a filtered view.
      const save = el("a", EXPAND_WORDS.saveSmaller);
      save.href = `/cases?case=${encodeURIComponent(ctx.caseId)}#saved-views`;
      body.append(el("p"));
      body.lastElementChild?.append(save);
      if (nodeId !== null) {
        // Run as a batch job (ADR-151): GG2f2's form, the refused request in its fields.
        const form = el("form");
        form.method = "post";
        form.action = `/cases/graph/batch?case=${encodeURIComponent(ctx.caseId)}`;
        const field = (name: string, value: string): void => {
          const input = el("input");
          input.type = "hidden";
          input.name = name;
          input.value = value;
          form.append(input);
        };
        field("_csrf", ctx.csrf);
        field("node", nodeId);
        field("depth", "1");
        if (type !== null) field("type", type);
        // An optional name for the view it saves (GG2f2): at most 200 characters, which the page's server half checks before it sends.
        const label = el("label", EXPAND_WORDS.batchName);
        label.className = "govuk-label";
        label.htmlFor = "live-graph-batch-name";
        const name = el("input");
        name.className = "govuk-input";
        name.id = "live-graph-batch-name";
        name.name = "name";
        name.type = "text";
        const run = el("button", EXPAND_WORDS.batch);
        run.type = "submit";
        run.className = "govuk-button govuk-button--secondary";
        form.append(el("p", EXPAND_WORDS.batchSays), label, name, run);
        body.append(form);
      }
      body.append(button(EXPAND_WORDS.cancel, back));
    });
  };

  const answered = (nodeId: string | null, type: string | null, written: Written, before: { nodes: Set<string>; edges: Set<string> }): void => {
    if (written.kind === "cap") return void refusal(nodeId, type, written.refused);
    if (written.kind === "right") return error(EXPAND_WORDS.rightNeeded);
    if (written.kind === "editor") return error(EXPAND_WORDS.editorNeeded);
    if (written.kind === "gone") return error(EXPAND_WORDS.gone);
    if (written.kind === "failed") return error(nodeId === null ? EXPAND_WORDS.linksFailed(written.status) : EXPAND_WORDS.failed(written.status));
    back();
    if (nodeId === null) return say(linksAmongNotice(written.added));
    const empty = describeEmptyExpansion({ rootId: nodeId, nodeIds: written.nodeIds, edgeIds: written.edgeIds, hasNode: (id) => before.nodes.has(id), hasEdge: (id) => before.edges.has(id), edgeType: type, edgeTypes: types ?? [] });
    say(empty ?? expansionLinksNotice(written.linksAmong) ?? "");
  };

  /** The expansion itself, once asked for or acknowledged: nothing applied from the answer. */
  const send = async (nodeId: string, type: string | null): Promise<void> => {
    const g = ctx.graph();
    const before = { nodes: new Set(g?.nodes() ?? []), edges: new Set(g?.edges() ?? []) };
    answered(nodeId, type, await calls.expand(nodeId, type), before);
  };

  /** Every expansion previews first (`spec/02` §3.1): past the cap the refusal, above 500 or uncounted the question, else sent. */
  const expandFrom = async (nodeId: string, type: string | null): Promise<void> => {
    // A reader the page knows lacks the right is told so, and nothing is sent (N2).
    if (ctx.investigates === false) return error(EXPAND_WORDS.rightNeeded);
    if (!canChange(level)) return say(EXPAND_WORDS.editorNeeded);
    const g = ctx.graph();
    if (!g?.hasNode(nodeId)) return;
    const preview = await calls.preview(nodeId, type, g.order);
    if (!ctx.graph()?.hasNode(nodeId)) return;
    if (preview.refusedRight) return error(EXPAND_WORDS.rightNeeded);
    if (preview.wouldBreach) return refusal(nodeId, type, preview.wouldBreach);
    if (gateExpansion(preview.wouldAdd).kind === "ask") return large(nodeId, type, preview.wouldAdd);
    return send(nodeId, type);
  };

  // ------------------------------------------------------------------------------------------ the menu
  const menuKeys = (event: KeyboardEvent): void => {
    if (!menuBox || !menuList) return;
    const items = Array.from(menuList.querySelectorAll<HTMLElement>("[role='menuitem']"));
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number): void => items[(i + items.length) % items.length]?.focus();
    if (event.key === "ArrowDown") go(at + 1);
    else if (event.key === "ArrowUp") go(at - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(items.length - 1);
    else if (event.key === "Enter" || event.key === " ") (document.activeElement as HTMLElement | null)?.click();
    else if (event.key === "Escape" || event.key === "Tab") back();
    else return;
    event.preventDefault();
  };
  menuList?.addEventListener("keydown", menuKeys);
  const menuItem = (says: string, act: () => void, enabled: boolean): HTMLLIElement => {
    const item = el("li", says);
    item.setAttribute("role", "menuitem");
    item.tabIndex = -1;
    if (!enabled) item.setAttribute("aria-disabled", "true");
    item.addEventListener("click", () => {
      if (item.getAttribute("aria-disabled") !== "true") act();
    });
    return item;
  };
  const openMenu = async (nodeId: string): Promise<void> => {
    const g = ctx.graph();
    const node = g?.hasNode(nodeId) ? g.getNodeAttribute(nodeId, "data") : undefined;
    if (!node || !menuBox || !menuHeading || !menuList) return;
    ctx.selectFirst(nodeId);
    // A drawn item is offered no expansion (ADR-143 C15, GG2g4): its types are not listed.
    // A reader the page knows lacks the right to investigate is offered no expansion and sent no preview: the menu says which right
    // instead (the N1 to N3 review's F3; REQ-044).
    const noRight = ctx.investigates === false && !ctx.isDrawn(nodeId);
    const offered = types && !ctx.isDrawn(nodeId) && !noRight ? offeredOn(types, node.type) : [];
    const previews = await Promise.all(offered.map((t) => calls.preview(nodeId, t.name, g?.order ?? 0)));
    if (!ctx.graph()?.hasNode(nodeId)) return;
    const { shown, folded } = menuOf(offered, Object.fromEntries(offered.map((t, i) => [t.name, previews[i]?.linkCount ?? "unavailable"])));
    // The menu is the selection's (§3.1d): with two or more selected, its actions alone, headed with how many; with one, its actions first.
    const many = ctx.selected().length > 1;
    const actions = ctx.selectionActions().map((a) => menuItem(a.says, () => {
      back();
      a.act();
    }, true));
    const editor = canChange(level);
    const entry = (e: { type: string; says: string }): HTMLLIElement => menuItem(e.says, () => {
      back();
      void expandFrom(nodeId, e.type);
    }, editor);
    if (promptBox) promptBox.hidden = true;
    menuHeading.textContent = many ? SELECT_WORDS.selected(ctx.selected().length) : EXPAND_WORDS.menuHeading(node.type, ctx.nameOf(nodeId));
    menuList.replaceChildren(...actions, ...(many ? [] : shown.map(entry)));
    if (noRight && !many) menuList.append(menuItem(EXPAND_WORDS.rightNeeded, () => undefined, false));
    else if (types === undefined && !many && !ctx.isDrawn(nodeId)) menuList.append(menuItem(EXPAND_WORDS.noTypes, () => undefined, false));
    if (folded.length > 0 && !many) {
      // Folded into one line that opens in place (§3.1d), the focus on the first type it held.
      const line = menuItem(EXPAND_WORDS.folded(folded.length), () => {
        const opened = folded.map(entry);
        line.replaceWith(...opened);
        opened[0]?.focus();
      }, true);
      menuList.append(line);
    }
    // The item's own entries, last (§3.1d's Actions): the suppression mark (GG2g4).
    if (!many) for (const item of ctx.nodeItems(nodeId)) menuList.append(menuItem(item.says, () => {
      back();
      item.act();
    }, true));
    openOver = nodeId;
    menuBox.hidden = false;
    menuList.querySelector<HTMLElement>("[role='menuitem']")?.focus();
  };

  // ------------------------------------------------------------------------------------------ the links among the view
  const linksAmongOf = (nodeIds: string[] | null): void => {
    if (ctx.investigates === false) return error(EXPAND_WORDS.rightNeeded);
    const g = ctx.graph();
    const before = { nodes: new Set(g?.nodes() ?? []), edges: new Set(g?.edges() ?? []) };
    void calls.linksAmong(nodeIds).then((written) => answered(null, null, written, before));
  };
  linksButton?.addEventListener("click", () => linksAmongOf(null));
  const levelRead: (() => void)[] = [];

  // The reader's level (from the case list) and the link types, read once; the writes are offered to an Editor and above alone.
  void Promise.all([calls.level(), calls.linkTypes()]).then(([read, linkTypes]) => {
    level = read;
    types = linkTypes;
    if (linksButton) linksButton.hidden = !canChange(level);
    ctx.canvas.setAttribute("data-level", level ?? "unknown");
    for (const then of levelRead) then();
  });

  return {
    key(event) {
      const nodeId = ctx.focused();
      if (nodeId === null || event.ctrlKey || event.metaKey || event.altKey) return false;
      if (event.key === "Enter" && !event.shiftKey) void expandFrom(nodeId, null);
      // The menu: the backslash (GG2f1a), the ContextMenu key and Shift+F10 (GG2g1), alike.
      else if ((event.key === "\\" && !event.shiftKey) || event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) void openMenu(nodeId);
      else return false;
      return true;
    },
    expand: (nodeId) => void expandFrom(nodeId, null),
    linksAmong: (nodeIds) => linksAmongOf(nodeIds),
    canChange: () => canChange(level),
    onLevel: (then) => void levelRead.push(then),
    changed() {
      if (typeof openOver === "string" && !ctx.graph()?.hasNode(openOver)) back();
    },
  };
}

export { EXPANSION_CONFIRM_ABOVE };
