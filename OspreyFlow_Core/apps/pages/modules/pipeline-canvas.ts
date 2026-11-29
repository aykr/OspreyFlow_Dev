// Editing on the pipeline canvas, part 1 (slice IS4g2a; ADR-140 Amendment 23 points 1 and 9; spec/09 §1.5, items 1 and 2; Scenario
// PC, rows PC14 to PC24). Loaded in the editor alone (`&view=edit`, drawn only where the Conduit would let the person save). Plain
// TypeScript, no framework, no inline code.
//
//   the palette            drawn beside the canvas from the editor's own Add form, its groups and items in its order
//   an item dragged        onto a box: added reading that box; onto empty canvas: reading the chosen box, or nothing
//   an item pressed        (Enter, by keyboard): added reading the chosen box, said before it is pressed
//   the arrow keys         move the choice between the drawing's boxes, in the order of the editor's list
//   Enter on a box         opens its drawer, by the list's own button
//   Delete on a box        removes it, by the editor's own Remove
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
  named: Record<string, string>;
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
        removeBox(b);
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
    const inDrawer = Array.from(document.querySelectorAll<HTMLButtonElement>("aside.pipeline-drawer button[name='action']")).find((b) => b.value === value);
    if (inDrawer?.form) return void inDrawer.form.requestSubmit(inDrawer);
    const listButton = listed.find((b) => b.value === box.getAttribute("data-open"));
    const form = listButton?.form;
    if (!form) return;
    const remove = document.createElement("button");
    remove.type = "submit";
    remove.name = "action";
    remove.value = value;
    remove.hidden = true;
    form.appendChild(remove);
    form.requestSubmit(remove);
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
  let n = 0;
  for (const group of Array.from(what.querySelectorAll("optgroup"))) {
    const holder = document.createElement("div");
    holder.className = "pipeline-palette__group";
    const title = document.createElement("h3");
    title.className = "govuk-body govuk-!-font-weight-bold govuk-!-margin-bottom-1";
    title.textContent = group.label;
    const list = document.createElement("ul");
    list.className = "govuk-list pipeline-palette__items";
    for (const option of Array.from(group.querySelectorAll("option"))) {
      n += 1;
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "govuk-button govuk-button--secondary pipeline-palette__item";
      button.setAttribute("draggable", "true");
      button.setAttribute("data-add", option.value);
      button.textContent = option.textContent?.trim() ?? option.value;
      const said = document.createElement("span");
      said.className = "govuk-visually-hidden";
      said.id = `pipeline-palette-says-${n}`;
      button.setAttribute("aria-describedby", said.id);
      li.append(button, said);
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
      const said = document.getElementById(item.getAttribute("aria-describedby") ?? "");
      if (said === null) continue;
      said.textContent = !readsABox(value) ? fill(words.addsAlone, { what: named }) : box === null ? fill(words.addsNothing, { what: named }) : fill(words.addsReading, { what: named, box: nameOf(box) });
    }
  }

  /** The Add form filled and sent as its own button sends it: what to add, the box it reads, and a second box for a drop. */
  function add(value: string, onto: SVGElement | null, second: SVGElement | null): void {
    what.value = value;
    const first = readsABox(value) && offers(reads as HTMLSelectElement, idOf(onto)) ? idOf(onto) : "";
    const other = readsABox(value) && first !== "" && second !== null && second !== onto && offers(reads2 as HTMLSelectElement, idOf(second)) ? idOf(second) : "";
    (reads as HTMLSelectElement).value = first;
    (reads2 as HTMLSelectElement).value = other;
    for (const name of ["link_from", "link_to"]) {
      const select = addForm.querySelector<HTMLSelectElement>(`select[name='${name}']`);
      if (select !== null) select.value = "";
    }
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

  choose(chosen);
  if (focusKey !== null && chosen !== null) chosen.focus();
}
