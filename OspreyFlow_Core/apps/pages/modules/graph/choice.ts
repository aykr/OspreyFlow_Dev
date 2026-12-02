/**
 * A list of choices the live graph's module fills (batch 2, 0.7.5; REQ-006: a short list of choices is radios, not a dropdown): drawn
 * as GOV.UK radios when it holds fewer than seven, else as a select, decided each time it is filled. The page serves only its box, inside
 * a fieldset whose legend names it, so no select of a length nobody knows yet is ever served. `value` and `onChange` read the same
 * whichever is drawn, so a caller need not know which. Plain DOM, no framework.
 */

export interface ChoiceItem {
  value: string;
  text: string;
}

export interface ChoiceControl {
  /** The chosen value; `""` when nothing is drawn. */
  readonly value: string;
  /** Draws `items`, `chosen` (else the first) chosen. */
  set(items: readonly ChoiceItem[], chosen?: string): void;
  /** Called after the person changes the choice. */
  onChange(fn: () => void): void;
  /** Gives the focus to the chosen choice. */
  focus(): void;
}

/** Fewer than this many choices are radios (REQ-006, "fewer than about seven"; the kit's page check, `test/kit/pageRules.ts`). */
export const RADIOS_BELOW = 7;

export function choiceControl(box: HTMLElement, name: string, label: string): ChoiceControl {
  const listeners: (() => void)[] = [];
  const fire = (): void => listeners.forEach((fn) => fn());
  let select: HTMLSelectElement | null = null;
  let radios: HTMLInputElement[] = [];
  return {
    get value(): string {
      if (select) return select.value;
      return radios.find((r) => r.checked)?.value ?? "";
    },
    set(items, chosen): void {
      const pick = chosen !== undefined && items.some((i) => i.value === chosen) ? chosen : items[0]?.value;
      select = null;
      radios = [];
      if (items.length >= RADIOS_BELOW) {
        const s = document.createElement("select");
        s.className = "govuk-select";
        s.id = `${box.id}-select`;
        s.name = name;
        s.setAttribute("aria-label", label);
        for (const item of items) {
          const option = document.createElement("option");
          option.value = item.value;
          option.textContent = item.text;
          s.append(option);
        }
        if (pick !== undefined) s.value = pick;
        s.addEventListener("change", fire);
        select = s;
        box.replaceChildren(s);
        return;
      }
      const group = document.createElement("div");
      group.className = "govuk-radios govuk-radios--small";
      items.forEach((item, i) => {
        const row = document.createElement("div");
        row.className = "govuk-radios__item";
        const input = document.createElement("input");
        input.className = "govuk-radios__input";
        input.type = "radio";
        input.id = `${box.id}-${i}`;
        input.name = name;
        input.value = item.value;
        input.checked = item.value === pick;
        input.addEventListener("change", fire);
        const words = document.createElement("label");
        words.className = "govuk-label govuk-radios__label";
        words.htmlFor = input.id;
        words.textContent = item.text;
        row.append(input, words);
        group.append(row);
        radios.push(input);
      });
      box.replaceChildren(group);
    },
    onChange(fn): void {
      listeners.push(fn);
    },
    focus(): void {
      (select ?? radios.find((r) => r.checked) ?? radios[0])?.focus();
    },
  };
}

/** The value of the checked radio named `name` inside `root` (a fixed group the page serves); `fallback` when none is checked. */
export function checkedIn(root: ParentNode, name: string, fallback: string): string {
  return root.querySelector<HTMLInputElement>(`input[type="radio"][name="${name}"]:checked`)?.value ?? fallback;
}
