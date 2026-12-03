// Editing on the pipeline canvas (slices IS4g2a, IS4g2b and IS4g2c; ADR-140 Amendment 23 points 1, 2, 5 and 9; spec/09 §1.5, items
// 1 to 3, 6 and 7; Scenario PC, rows PC14 to PC44). Loaded in the editor alone (`&view=edit`, drawn only where the Conduit would let the person save). Plain
// TypeScript, no framework, no inline code.
//
//   the palette            drawn beside the canvas from the editor's own Add form, its groups and items in its order
//   an item dragged        onto a box: added reading that box; onto empty canvas: reading the chosen box, or nothing
//   an item pressed        (Enter, by keyboard): added reading the chosen box, said before it is pressed
//   the arrow keys         move the choice between the drawing's boxes, in the order of the editor's list
//   Enter on a box         opens its drawer, by the list's own button
//   Delete on a box        removes it, by the editor's own Remove
//   a box's dots           an output and an input (a Join's two, left and right): press one, then the other, by pointer (drag
//                          from one to the other, or press each) or by keyboard (Enter on each; Escape lets go), and the line form
//                          joins them (IS4g2b)
//   L on a box             says each line into it in turn; Delete then removes the line said, by its drawer's Remove this line
//   an item's link dot     pressed, then another item's: with one link type the domain model allows from the first to the second,
//                          the link form is sent with it; with several, the link form opens for the person to choose; with none,
//                          React's sentence is said and nothing is sent (IS4g2c). An item dropped from the palette is IS4g2a's add.
//
// **It sends no request of its own.** Each gesture fills the editor's own form and submits it as a person pressing that form's
// button would (`requestSubmit` with the button as the submitter), so the anti-forgery field, the working copy, the gate, the rights
// and the refusals are the forms' (IS4c's): the page is drawn again by the server, which says the outcome and names the box to
// focus (`data-focus`). Every word is the server's, read from the figure's `data-words`. Without this script the page is IS4c's.

export {};

interface Words {
  palette: string;
  paletteHint: string;
  addsReading: string;
  addsNothing: string;
  addsAlone: string;
  cannotRemove: string;
  canvasHint: string;
  dotOut: string;
  dotIn: string;
  dotLeft: string;
  dotRight: string;
  heldOut: string;
  heldIn: string;
  letGo: string;
  lineOf: string;
  noLines: string;
  dotLink: string;
  heldLink: string;
  noLinkType: string;
  groupSources?: string;
  groupSteps?: string;
  groupItems?: string;
  groupLinks?: string;
  groupCount?: string;
  tips?: Record<string, string>;
  named: Record<string, string>;
  linkTypes?: Record<string, string[]>;
}

const figure = document.querySelector<HTMLElement>("figure.pipeline-canvas[data-editing]");
const what = document.getElementById("add-what") as HTMLSelectElement | null;
const addForm = what?.form ?? null;

function wordsOf(holder: HTMLElement): Words | null {
  try {
    const read = JSON.parse(holder.getAttribute("data-words") ?? "") as Partial<Words>;
    return typeof read.addsReading === "string" && typeof read.named === "object" && read.named !== null ? (read as Words) : null;
  } catch {
    return null;
  }
}

const fill = (template: string, values: Record<string, string>): string => template.replace(/\{(\w+)\}/g, (all, name: string) => values[name] ?? all);

if (figure !== null && what !== null && addForm !== null) {
  const words = wordsOf(figure);
  if (words !== null) enhance(figure, what, addForm, words);
}

function enhance(canvas: HTMLElement, what: HTMLSelectElement, addForm: HTMLFormElement, words: Words): void {
  const reads = addForm.querySelector<HTMLSelectElement>("select[name='reads']");
  const reads2 = addForm.querySelector<HTMLSelectElement>("select[name='reads2']");
  const addButton = addForm.querySelector<HTMLButtonElement>("button[name='action'][value='add']");
  if (reads === null || reads2 === null || addButton === null) return;

  // The boxes in the order of the editor's list (its steps, then its items and links): the arrow keys' order.
  const listed = Array.from(document.querySelectorAll<HTMLButtonElement>(".pipeline-editor__steps button[name='action'], .pipeline-editor__targets button[name='action']"));
  const drawn = Array.from(canvas.querySelectorAll<SVGElement>("[data-key][data-open]"));
  const boxes = listed.map((b) => drawn.find((d) => d.getAttribute("data-open") === b.value)).filter((d): d is SVGElement => d !== undefined);
  for (const d of drawn) if (!boxes.includes(d)) boxes.push(d);
  const nameOf = (box: SVGElement): string => {
    const title = box.querySelector("title")?.textContent ?? "";
    return title.slice(title.indexOf(": ") + 2);
  };
  const idOf = (box: SVGElement | null): string => {
    const key = box?.getAttribute("data-key") ?? "";
    return key.startsWith("step:") ? key.slice(5) : "";
  };
  const offers = (select: HTMLSelectElement, value: string): boolean => value !== "" && Array.from(select.options).some((o) => o.value === value);
  // An item's own name (its ref), from the list's button that opens it (`open:item:<ref>`).
  const refOf = (box: SVGElement | null): string => {
    const open = box?.getAttribute("data-open") ?? "";
    return open.startsWith("open:item:") ? open.slice(10) : "";
  };

  // The live region the module's own words are said in (a box that cannot be removed here); the page's outcomes are the server's.
  const says = document.createElement("p");
  says.className = "govuk-visually-hidden";
  says.setAttribute("role", "status");
  says.id = "pipeline-canvas-says";
  canvas.appendChild(says);

  // ----- the choice: one box of the drawing is a tab stop, moved by the arrow keys
  const focusKey = canvas.getAttribute("data-focus");
  let chosen: SVGElement | null = boxes.find((b) => b.getAttribute("data-key") === focusKey) ?? boxes.find((b) => b.classList.contains("pipeline-canvas__box--chosen")) ?? null;
  const hint = document.createElement("p");
  hint.className = "govuk-hint";
  hint.id = "pipeline-canvas-hint";
  hint.textContent = words.canvasHint;
  canvas.insertBefore(hint, canvas.querySelector(".pipeline-canvas__scroll"));

  function choose(box: SVGElement | null): void {
    if (box !== chosen) listing = null;
    chosen = box;
    for (const b of boxes) {
      b.setAttribute("tabindex", b === (box ?? boxes[0]) ? "0" : "-1");
      b.classList.toggle("pipeline-canvas__box--chosen", b === box);
    }
    describeItems();
  }
  for (const b of boxes) {
    b.setAttribute("aria-describedby", hint.id);
    b.addEventListener("focus", () => choose(b));
    b.addEventListener("click", (event) => {
      event.preventDefault();
      openBox(b);
    });
    b.addEventListener("keydown", (event) => {
      const at = boxes.indexOf(b);
      const move = (to: number): void => {
        const next = boxes[Math.max(0, Math.min(boxes.length - 1, to))];
        if (next === undefined) return;
        event.preventDefault();
        choose(next);
        next.focus();
      };
      if (event.key === "ArrowRight" || event.key === "ArrowDown") move(at + 1);
      else if (event.key === "ArrowLeft" || event.key === "ArrowUp") move(at - 1);
      else if (event.key === "Home") move(0);
      else if (event.key === "End") move(boxes.length - 1);
      else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openBox(b);
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        if (listing !== null && listing.box === b) removeLine(listing.line);
        else removeBox(b);
      } else if (event.key === "l" || event.key === "L") {
        event.preventDefault();
        sayLine(b);
      } else if (event.key === "Escape" && listing !== null) {
        listing = null;
      }
    });
  }

  /** Enter: the list's own button for the box, pressed. */
  function openBox(box: SVGElement): void {
    const value = box.getAttribute("data-open");
    const button = listed.find((b) => b.value === value);
    if (button?.form) button.form.requestSubmit(button);
  }

  /** Delete: the drawer's own Remove when it is open; else the list's form for the box, sent with Remove's name and value. */
  function removeBox(box: SVGElement): void {
    const value = box.getAttribute("data-remove");
    if (value === null) {
      says.textContent = fill(words.cannotRemove, { box: nameOf(box) });
      return;
    }
    pressFor(box, value);
  }

  /**
   * The drawer's own button with `value` when the drawer is open; else the box's form in the editor's list (which carries the
   * working copy and nothing else), sent with that button's name and value, as the drawer's button would send them.
   */
  function pressFor(box: SVGElement, value: string): void {
    const inDrawer = Array.from(document.querySelectorAll<HTMLButtonElement>("aside.pipeline-drawer button[name='action']")).find((b) => b.value === value);
    if (inDrawer?.form) return void inDrawer.form.requestSubmit(inDrawer);
    const listButton = listed.find((b) => b.value === box.getAttribute("data-open"));
    const form = listButton?.form;
    if (!form) return;
    const button = document.createElement("button");
    button.type = "submit";
    button.name = "action";
    button.value = value;
    button.hidden = true;
    form.appendChild(button);
    form.requestSubmit(button);
  }

  // ----- the palette: the Add form's groups and items, each a button that may be dragged
  const items: HTMLButtonElement[] = [];
  const palette = document.createElement("div");
  palette.className = "pipeline-palette";
  const heading = document.createElement("h3");
  heading.className = "govuk-heading-s";
  heading.textContent = words.palette;
  const paletteHint = document.createElement("p");
  paletteHint.className = "govuk-hint";
  paletteHint.textContent = words.paletteHint;
  palette.append(heading, paletteHint);
  // Four groups (batch 1, slice 9; the design's §5.4): the Add form's items by kind, in its order, each group folding by its own
  // summary, which counts it; a group stays as the person left it for the rest of the session. Each item has a tooltip saying what
  // it is, shown on focus and pointing (the stylesheet), read through the item's description, and put away by Escape.
  const kinds: { label: string; holds: (value: string) => boolean }[] = [
    { label: words.groupSources ?? "Sources", holds: (v) => v.startsWith("source:") },
    { label: words.groupSteps ?? "Transformations", holds: (v) => v.startsWith("step:") },
    { label: words.groupItems ?? "Domain model: items", holds: (v) => v.startsWith("item:") },
    { label: words.groupLinks ?? "Domain model: links", holds: (v) => v === "link" },
  ];
  const options = Array.from(what.querySelectorAll("option"));
  const remembered = (label: string): string | null => {
    try {
      return window.sessionStorage.getItem(`pipeline-palette:${label}`);
    } catch {
      return null;
    }
  };
  let n = 0;
  for (const kind of kinds) {
    const held = options.filter((o) => kind.holds(o.value));
    if (held.length === 0) continue;
    const holder = document.createElement("details");
    holder.className = "pipeline-palette__group";
    holder.open = remembered(kind.label) !== "closed";
    const title = document.createElement("summary");
    title.textContent = fill(words.groupCount ?? "{group} ({n})", { group: kind.label, n: String(held.length) });
    holder.addEventListener("toggle", () => {
      try {
        window.sessionStorage.setItem(`pipeline-palette:${kind.label}`, holder.open ? "open" : "closed");
      } catch {
        // A browser that keeps nothing for the session: the group opens again next time, and nothing else changes.
      }
    });
    const list = document.createElement("ul");
    list.className = "govuk-list pipeline-palette__items";
    for (const option of held) {
      n += 1;
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "govuk-button govuk-button--secondary pipeline-palette__item";
      button.setAttribute("draggable", "true");
      button.setAttribute("data-add", option.value);
      button.textContent = option.textContent?.trim() ?? option.value;
      const tip = document.createElement("span");
      tip.className = "pipeline-palette__tip";
      tip.setAttribute("role", "tooltip");
      tip.id = `pipeline-palette-tip-${n}`;
      tip.textContent = words.tips?.[option.value] ?? button.textContent;
      const said = document.createElement("span");
      said.className = "govuk-visually-hidden";
      said.id = `pipeline-palette-says-${n}`;
      button.setAttribute("aria-describedby", `${tip.id} ${said.id}`);
      button.addEventListener("keydown", (event) => {
        if (event.key === "Escape") button.setAttribute("data-tip-away", "");
      });
      button.addEventListener("blur", () => button.removeAttribute("data-tip-away"));
      li.append(button, tip, said);
      list.appendChild(li);
      items.push(button);
    }
    holder.append(title, list);
    palette.appendChild(holder);
  }
  canvas.parentElement?.insertBefore(palette, canvas);

  const readsABox = (value: string): boolean => value.startsWith("step:");
  function describeItems(): void {
    const box = chosen !== null && offers(reads as HTMLSelectElement, idOf(chosen)) ? chosen : null;
    for (const item of items) {
      const value = item.getAttribute("data-add") ?? "";
      const named = words.named[value] ?? item.textContent ?? value;
      // The item's description is its tooltip, then what pressing it would add (slice 9): the second is the one said here.
      const said = document.getElementById((item.getAttribute("aria-describedby") ?? "").split(" ").pop() ?? "");
      if (said === null) continue;
      said.textContent = !readsABox(value) ? fill(words.addsAlone, { what: named }) : box === null ? fill(words.addsNothing, { what: named }) : fill(words.addsReading, { what: named, box: nameOf(box) });
    }
  }

  /**
   * A field of a form set to `value`, whether the page drew it as a select or, for a choice among few, as radios (REQ-006; batch 1,
   * slice 17): true when the value is now the one chosen. A value the field does not offer is not chosen, as a person could not.
   */
  function setChoice(form: HTMLFormElement, name: string, value: string): boolean {
    const select = form.querySelector<HTMLSelectElement>(`select[name='${name}']`);
    if (select !== null) {
      select.value = value;
      return select.value === value;
    }
    const radios = Array.from(form.querySelectorAll<HTMLInputElement>(`input[type='radio'][name='${name}']`));
    for (const radio of radios) radio.checked = radio.value === value;
    return radios.some((radio) => radio.checked && radio.value === value);
  }
  const hasField = (form: HTMLFormElement, name: string): boolean => form.querySelector(`select[name='${name}'], input[type='radio'][name='${name}']`) !== null;

  /** The Add form filled and sent as its own button sends it: what to add, the box it reads, and a second box for a drop. */
  function add(value: string, onto: SVGElement | null, second: SVGElement | null): void {
    what.value = value;
    const first = readsABox(value) && offers(reads as HTMLSelectElement, idOf(onto)) ? idOf(onto) : "";
    const other = readsABox(value) && first !== "" && second !== null && second !== onto && offers(reads2 as HTMLSelectElement, idOf(second)) ? idOf(second) : "";
    (reads as HTMLSelectElement).value = first;
    (reads2 as HTMLSelectElement).value = other;
    for (const name of ["link_from", "link_to"]) setChoice(addForm, name, "");
    // A value the form does not offer is not sent as another: the select keeps it out, as a person could not choose it.
    if (what.value !== value) return;
    addForm.requestSubmit(addButton);
  }

  let dragging: string | null = null;
  for (const item of items) {
    item.addEventListener("click", () => add(item.getAttribute("data-add") ?? "", chosen, null));
    item.addEventListener("dragstart", (event) => {
      dragging = item.getAttribute("data-add");
      const transfer = (event as DragEvent).dataTransfer;
      if (transfer) {
        transfer.setData("text/plain", dragging ?? "");
        transfer.effectAllowed = "copy";
      }
    });
    item.addEventListener("dragend", () => {
      dragging = null;
    });
  }
  canvas.addEventListener("dragover", (event) => {
    if (dragging !== null) event.preventDefault();
  });
  canvas.addEventListener("drop", (event) => {
    if (dragging === null) return;
    event.preventDefault();
    const target = event.target instanceof Element ? event.target.closest<SVGElement>("[data-key]") : null;
    const value = dragging;
    dragging = null;
    // On a box: it reads that box (and a Join or a Union the chosen box too). On empty canvas: the chosen box, or nothing.
    if (target !== null && boxes.includes(target)) add(value, target, chosen);
    else add(value, chosen, null);
  });

  // ----- the lines into a box: L says each in turn, Delete removes the one said (IS4g2b)
  let listing: { box: SVGElement; line: SVGElement } | null = null;
  const boxByKey = (key: string | null): SVGElement | undefined => drawn.find((d) => d.getAttribute("data-key") === key);
  function sayLine(box: SVGElement): void {
    const lines = Array.from(canvas.querySelectorAll<SVGElement>("path[data-unline]")).filter((l) => l.getAttribute("data-to") === box.getAttribute("data-key"));
    if (lines.length === 0) {
      listing = null;
      says.textContent = fill(words.noLines, { box: nameOf(box) });
      return;
    }
    const at = listing !== null && listing.box === box ? (lines.indexOf(listing.line) + 1) % lines.length : 0;
    const line = lines[at] as SVGElement;
    listing = { box, line };
    const from = boxByKey(line.getAttribute("data-from"));
    says.textContent = fill(words.lineOf, { n: String(at + 1), count: String(lines.length), box: nameOf(box), from: from === undefined ? "" : nameOf(from) });
  }
  function removeLine(line: SVGElement): void {
    const into = boxByKey(line.getAttribute("data-to"));
    const value = line.getAttribute("data-unline");
    listing = null;
    if (into !== undefined && value !== null) pressFor(into, value);
  }

  // ----- the dots (IS4g2b): each a labelled button drawn on its box, joined by the editor's line form
  const lineFrom = document.getElementById("line-from") as HTMLSelectElement | null;
  const lineForm = lineFrom?.form ?? null;
  const lineTo = lineForm?.querySelector<HTMLSelectElement>("select[name='to']") ?? null;
  const lineSide = lineForm !== null && hasField(lineForm, "side");
  const lineButton = lineForm?.querySelector<HTMLButtonElement>("button[name='action'][value='line']") ?? null;
  if (lineFrom !== null && lineForm !== null && lineTo !== null && lineSide && lineButton !== null) {
    const SVG = "http://www.w3.org/2000/svg";
    const number = (el: Element | null, name: string): number => Number(el?.getAttribute(name) ?? "0");
    const dots: SVGElement[] = [];
    function makeDot(box: SVGElement, kind: "out" | "in" | "link", label: string, y: number, side?: string): void {
      const rect = box.querySelector("rect");
      const g = document.createElementNS(SVG, "g") as SVGElement;
      g.setAttribute("class", `pipeline-canvas__dot pipeline-canvas__dot--${kind}`);
      g.setAttribute("role", "button");
      g.setAttribute("tabindex", "0");
      g.setAttribute("aria-label", label);
      g.setAttribute("aria-pressed", "false");
      g.setAttribute("data-dot", kind);
      g.setAttribute("data-box", box.getAttribute("data-key") ?? "");
      if (side !== undefined) g.setAttribute("data-side", side);
      const circle = document.createElementNS(SVG, "circle");
      circle.setAttribute("cx", String(number(rect, "x") + (kind === "in" ? 0 : number(rect, "width"))));
      circle.setAttribute("cy", String(number(rect, "y") + number(rect, "height") * y));
      circle.setAttribute("r", "7");
      g.appendChild(circle);
      dots.push(g);
    }
    for (const box of drawn) {
      const key = box.getAttribute("data-key") ?? "";
      const id = idOf(box);
      const name = nameOf(box);
      const made = dots.length;
      if (key.startsWith("step:")) {
        if (box.hasAttribute("data-sides") && offers(lineTo, id)) {
          makeDot(box, "in", fill(words.dotLeft, { box: name }), 1 / 3, "left");
          makeDot(box, "in", fill(words.dotRight, { box: name }), 2 / 3, "right");
        } else if (offers(lineTo, id)) makeDot(box, "in", fill(words.dotIn, { box: name }), 1 / 2);
        if (offers(lineFrom, id)) makeDot(box, "out", fill(words.dotOut, { box: name }), 1 / 2);
      } else if (key.startsWith("item:")) {
        if (offers(lineTo, "targets")) makeDot(box, "in", fill(words.dotIn, { box: name }), 1 / 2);
        // Its link dot (IS4g2c), named by the item's own name, as the link form names it.
        if (words.linkTypes !== undefined) makeDot(box, "link", fill(words.dotLink, { box: refOf(box) }), 1 / 2);
      }
      box.after(...dots.slice(made));
    }

    let held: SVGElement | null = null;
    const hold = (dot: SVGElement | null): void => {
      if (held !== null) held.setAttribute("aria-pressed", "false");
      held = dot;
      if (dot !== null) dot.setAttribute("aria-pressed", "true");
    };
    const label = (dot: SVGElement): string => dot.getAttribute("aria-label") ?? "";
    function letGo(): void {
      if (held === null) return;
      says.textContent = fill(words.letGo, { dot: label(held) });
      hold(null);
    }
    /**
     * Press a dot: hold it; or, with one of the other kind held, join the two (a box's output and input), or, with another item's
     * link dot held, link the two items; the held dot pressed again lets it go.
     */
    function pressDot(dot: SVGElement): void {
      if (held === dot) return letGo();
      const kind = dot.getAttribute("data-dot");
      const heldKind = held?.getAttribute("data-dot");
      if (held !== null && kind === "link" && heldKind === "link") return linkItems(held, dot);
      if (held === null || heldKind === kind || kind === "link" || heldKind === "link") {
        hold(dot);
        says.textContent = fill(kind === "link" ? words.heldLink : kind === "out" ? words.heldOut : words.heldIn, { dot: label(dot) });
        return;
      }
      join(held, dot);
    }

    /**
     * Two items linked (IS4g2c): with one link type the domain model allows from the first to the second, the link form is sent
     * with it, as its own Add the link would send it; with several, the Add form is sent with the two items, and the page opens the
     * link form for the person to choose the type; with none, React's sentence is said and nothing is sent.
     */
    function linkItems(a: SVGElement, b: SVGElement): void {
      hold(null);
      const from = refOf(boxByKey(a.getAttribute("data-box")) ?? null);
      const to = refOf(boxByKey(b.getAttribute("data-box")) ?? null);
      const types = words.linkTypes?.[`${from}|${to}`] ?? [];
      if (types.length === 0) {
        says.textContent = words.noLinkType;
        return;
      }
      if (!hasField(addForm, "link_from") || !hasField(addForm, "link_to")) return;
      what.value = "link";
      (reads as HTMLSelectElement).value = "";
      (reads2 as HTMLSelectElement).value = "";
      const fromChosen = setChoice(addForm, "link_from", from);
      const toChosen = setChoice(addForm, "link_to", to);
      if (what.value !== "link" || !fromChosen || !toChosen) return;
      if (types.length > 1) return void addForm.requestSubmit(addButton);
      const type = document.createElement("input");
      type.type = "hidden";
      type.name = "link_type";
      type.value = types[0] as string;
      const add = document.createElement("button");
      add.type = "submit";
      add.name = "action";
      add.value = "addlink";
      add.hidden = true;
      addForm.append(type, add);
      addForm.requestSubmit(add);
    }
    /** The line form filled and sent as its own button sends it: From the output's box, To the input's, and the input's side. */
    function join(a: SVGElement, b: SVGElement): void {
      const out = a.getAttribute("data-dot") === "out" ? a : b;
      const input = out === a ? b : a;
      hold(null);
      const fromBox = boxByKey(out.getAttribute("data-box"));
      const toBox = boxByKey(input.getAttribute("data-box"));
      const from = idOf(fromBox ?? null);
      const to = (input.getAttribute("data-box") ?? "").startsWith("item:") ? "targets" : idOf(toBox ?? null);
      (lineFrom as HTMLSelectElement).value = from;
      (lineTo as HTMLSelectElement).value = to;
      setChoice(lineForm as HTMLFormElement, "side", input.getAttribute("data-side") ?? "");
      // A value the form does not offer is not sent as another.
      if ((lineFrom as HTMLSelectElement).value !== from || (lineTo as HTMLSelectElement).value !== to) return;
      (lineForm as HTMLFormElement).requestSubmit(lineButton);
    }

    let dragged: SVGElement | null = null;
    let pending: SVGElement | null = null;
    const drawing = canvas.querySelector("svg");
    for (const dot of dots) {
      dot.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          pressDot(dot);
        } else if (event.key === "Escape") {
          event.preventDefault();
          letGo();
        }
      });
      dot.addEventListener("click", () => pressDot(dot));
      dot.addEventListener("pointerdown", (event) => {
        if ((event as MouseEvent).button !== 0) return;
        dragged = dot;
        const circle = dot.querySelector("circle");
        if (drawing !== null && circle !== null) {
          pending = document.createElementNS(SVG, "path") as SVGElement;
          pending.setAttribute("class", "pipeline-canvas__pending");
          pending.setAttribute("data-x", circle.getAttribute("cx") ?? "0");
          pending.setAttribute("data-y", circle.getAttribute("cy") ?? "0");
          drawing.appendChild(pending);
        }
      });
    }
    document.addEventListener("pointermove", (event) => {
      if (dragged === null || pending === null || drawing === null) return;
      const matrix = (drawing as SVGGraphicsElement).getScreenCTM?.();
      if (!matrix) return;
      const at = new DOMPoint((event as MouseEvent).clientX, (event as MouseEvent).clientY).matrixTransform(matrix.inverse());
      pending.setAttribute("d", `M ${pending.getAttribute("data-x")} ${pending.getAttribute("data-y")} L ${at.x} ${at.y}`);
    });
    document.addEventListener("pointerup", (event) => {
      const from = dragged;
      dragged = null;
      pending?.remove();
      pending = null;
      if (from === null) return;
      const target = event.target instanceof Element ? event.target.closest<SVGElement>("[data-dot]") : null;
      // Released on a dot of the other kind, the two are joined; released anywhere else, nothing happens.
      if (target === null || target === from || !dots.includes(target)) return;
      const [k1, k2] = [from.getAttribute("data-dot"), target.getAttribute("data-dot")];
      if (k1 === "link" && k2 === "link") linkItems(from, target);
      else if (k1 !== "link" && k2 !== "link" && k1 !== k2) join(from, target);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") letGo();
    });
  }

  choose(chosen);
  if (focusKey !== null && chosen !== null) chosen.focus();
}
