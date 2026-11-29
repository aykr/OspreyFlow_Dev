// *Change this link* on the GOV.UK live graph's inspector, the module's alone (slice GG3d2; scenario IN22 to IN29; GG3d2 questions 2,
// 4 and 5 (a)): a change needs what only the store holds (the link's type, its two ends' types, its marking, whether it was drawn on a
// board or is a same-as link), and the working set has no HTTP read, so the page's server half cannot draw it.
//
// The form opens at the type, whose choices are the case's link types between the two ends (`typesFor`, `GET …/link-types`); under it,
// the chosen type's properties, the records behind it, the validity period, what stands behind the link where there is a choice, the
// marking, and a reason, which is required. A new type redraws the fields (the two steps of question 5 (a)). The request is the shared
// `toChangeInput`'s: the reason and **only what the person changed**. A lower marking is offered to the case's Author alone, and asks a
// confirmation with its own button first (question 4 (a)); the route decides all the same. It is sent once through the page service's
// `/v1` forwarder with `X-CSRF-Token`; on success the new link is selected once its replace delta is in the store, and the panel says
// so. Never a same-as link, never one drawn on a board (both refused by the route too). Escape closes the form and changes nothing;
// Ctrl+Enter saves.
import {
  CHANGE_WORDS,
  basisChoicesFor,
  changeRefusalWords,
  initialDraft,
  linkChangeRefusalOf,
  linkTypeName,
  lowerParts,
  propertyLabel,
  retypeDraft,
  toChangeInput,
  typesFor,
} from "@ospreyflow/glass-shared";
import type { HandlingScheme, LinkDraft } from "@ospreyflow/glass-shared";

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
type EdgeLike = Parameters<typeof initialDraft>[0];
type EdgeTypeLike = Parameters<typeof typesFor>[0][number];

/** Whether a link may be offered the form: not drawn on a board, never a same-as link. */
export function changeable(edge: { type: string; provenance?: { drawn?: unknown } | null }): boolean {
  return !edge.provenance?.drawn && edge.type !== "SAME_AS" && edge.type !== "NOT_SAME_AS";
}

/** The markings the form offers: from the link's own up, and the lower markings to the case's Author alone. */
export function markingChoices(scheme: HandlingScheme, current: string, author: boolean): string[] {
  const at = scheme.classification.indexOf(current);
  return scheme.classification.filter((_, i) => author || at < 0 || i >= at);
}

export interface ChangeContext {
  caseId: string;
  csrf: string;
  slot: HTMLElement;
  edge: EdgeLike & { id: string };
  sourceType: string;
  targetType: string;
  author: boolean;
  /** Where focus goes back when the form closes. */
  opener: () => HTMLElement | null;
  /** The change is done: the new link's id. */
  done: (newId: string) => void;
  fetcher?: Fetcher;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text !== undefined) made.textContent = text;
  return made;
};

let typesRead: Promise<EdgeTypeLike[]> | null = null;
let schemeRead: Promise<HandlingScheme | null> | null = null;

async function readJson(url: string, fetcher: Fetcher): Promise<unknown> {
  try {
    const answer = await fetcher(url, { credentials: "same-origin", headers: { Accept: "application/json" } });
    return answer.ok ? await answer.json() : undefined;
  } catch {
    return undefined;
  }
}

/** Opens the form in the slot. Returns a close function. */
export async function openChange(ctx: ChangeContext): Promise<() => void> {
  const fetcher = ctx.fetcher ?? ((u, i) => fetch(u, i));
  typesRead ??= readJson(`/v1/investigations/${encodeURIComponent(ctx.caseId)}/link-types`, fetcher).then((body) => {
    const types = (body as { types?: { definition?: unknown }[] } | undefined)?.types;
    return Array.isArray(types) ? (types.map((t) => t.definition).filter((d) => typeof d === "object" && d !== null) as EdgeTypeLike[]) : [];
  });
  schemeRead ??= readJson("/v1/handling-scheme", fetcher).then((body) => (body && Array.isArray((body as HandlingScheme).classification) ? (body as HandlingScheme) : null));
  const [types, scheme] = await Promise.all([typesRead, schemeRead]);
  const { edge } = ctx;
  let draft: LinkDraft = initialDraft(edge);
  let confirming = false;
  const box = el("div", "inspector__change");
  box.id = "inspector-change";
  box.setAttribute("role", "group");
  box.setAttribute("aria-labelledby", "inspector-change-title");
  const title = el("h3", "govuk-heading-s", CHANGE_WORDS.title);
  title.id = "inspector-change-title";
  const fields = el("div");
  const error = el("p", "govuk-error-message");
  error.setAttribute("role", "alert");
  error.hidden = true;
  const buttons = el("p");
  const save = el("button", "govuk-button", CHANGE_WORDS.save);
  save.type = "button";
  const cancel = el("button", "govuk-button govuk-button--secondary", CHANGE_WORDS.cancel);
  cancel.type = "button";
  buttons.append(save, document.createTextNode(" "), cancel);
  box.append(title, error, fields, buttons);

  const offered = typesFor(types, ctx.sourceType, ctx.targetType);
  const choices = offered.some((t) => t.name === edge.type) ? offered : [...types.filter((t) => t.name === edge.type), ...offered];
  const labelled = (label: string, id: string, input: HTMLElement): HTMLElement => {
    const group = el("div", "govuk-form-group");
    const l = el("label", "govuk-label", label);
    l.htmlFor = id;
    input.id = id;
    group.append(l, input);
    return group;
  };
  const text = (id: string, value: string, label: string, onInput: (value: string) => void): HTMLElement => {
    const input = el("input", "govuk-input");
    input.type = "text";
    input.value = value;
    input.addEventListener("input", () => onInput(input.value));
    return labelled(label, id, input);
  };
  const say = (words: string): void => {
    error.textContent = words;
    error.hidden = words === "";
  };
  const drawFields = (): void => {
    const def = types.find((t) => t.name === draft.type);
    const type = el("select", "govuk-select");
    for (const t of choices) {
      const option = el("option", undefined, linkTypeName(t.name, types));
      option.value = t.name;
      type.append(option);
    }
    type.value = draft.type;
    type.addEventListener("change", () => {
      draft = retypeDraft(draft, type.value, types);
      drawFields();
      document.getElementById("inspector-change-type")?.focus();
    });
    const parts: HTMLElement[] = [labelled(CHANGE_WORDS.type, "inspector-change-type", type)];
    for (const p of def?.properties ?? []) parts.push(text(`inspector-change-property-${p.name}`, draft.properties[p.name] ?? "", propertyLabel(p.name), (v) => void (draft = { ...draft, properties: { ...draft.properties, [p.name]: v } })));
    parts.push(text("inspector-change-records", draft.occurrences, CHANGE_WORDS.records, (v) => void (draft = { ...draft, occurrences: v })));
    parts.push(text("inspector-change-from", draft.validFrom, CHANGE_WORDS.validFrom, (v) => void (draft = { ...draft, validFrom: v })));
    parts.push(text("inspector-change-to", draft.validTo, CHANGE_WORDS.validTo, (v) => void (draft = { ...draft, validTo: v })));
    const bases = basisChoicesFor(edge, def);
    if (bases.length > 1) {
      const set = el("fieldset", "govuk-fieldset");
      set.append(el("legend", "govuk-fieldset__legend", CHANGE_WORDS.basis));
      for (const basis of bases) {
        const item = el("div", "govuk-radios__item");
        const radio = el("input", "govuk-radios__input");
        radio.type = "radio";
        radio.name = "inspector-change-basis";
        radio.value = basis;
        radio.id = `inspector-change-basis-${basis}`;
        radio.checked = draft.basis === basis;
        radio.addEventListener("change", () => void (draft = { ...draft, basis }));
        const l = el("label", "govuk-label govuk-radios__label", basis === "direct" ? CHANGE_WORDS.direct : CHANGE_WORDS.probabilistic);
        l.htmlFor = radio.id;
        item.append(radio, l);
        set.append(item);
      }
      parts.push(set);
    }
    if (scheme) {
      const marking = el("select", "govuk-select");
      for (const c of markingChoices(scheme, edge.handling.classification, ctx.author)) {
        const option = el("option", undefined, c);
        option.value = c;
        marking.append(option);
      }
      marking.value = draft.handling.classification;
      marking.addEventListener("change", () => void (draft = { ...draft, handling: { ...draft.handling, classification: marking.value }, confirmLower: false }));
      parts.push(labelled(CHANGE_WORDS.marking, "inspector-change-marking", marking));
    }
    const reason = el("textarea", "govuk-textarea");
    reason.rows = 3;
    reason.value = draft.reason;
    reason.addEventListener("input", () => void (draft = { ...draft, reason: reason.value }));
    parts.push(labelled(CHANGE_WORDS.reason, "inspector-change-reason", reason));
    fields.replaceChildren(...parts);
  };

  const confirmBox = el("div", "inspector__confirm");
  const close = (): void => {
    box.remove();
    ctx.opener()?.focus();
  };
  const send = async (): Promise<void> => {
    say("");
    // A lower marking asks a confirmation first, with its own button (question 4 (a)).
    if (scheme && !draft.confirmLower && lowerParts(edge.handling, draft.handling, scheme).length > 0) {
      confirming = true;
      const yes = el("button", "govuk-button govuk-button--warning", CHANGE_WORDS.lowerYes);
      yes.type = "button";
      yes.addEventListener("click", () => {
        draft = { ...draft, confirmLower: true };
        confirming = false;
        confirmBox.remove();
        void send();
      });
      confirmBox.replaceChildren(el("p", "govuk-body", CHANGE_WORDS.lowerSays(edge.handling.classification, draft.handling.classification)), yes);
      buttons.before(confirmBox);
      yes.focus();
      return;
    }
    const outcome = toChangeInput(edge, draft, types, scheme ?? undefined);
    if (outcome.kind === "nothing") return say(CHANGE_WORDS.nothing);
    if (outcome.kind === "problem") {
      say(outcome.message);
      if (draft.reason.trim() === "" && outcome.message === "Say why the link is being changed.") document.getElementById("inspector-change-reason")?.focus();
      return;
    }
    save.disabled = true;
    try {
      const answer = await fetcher(`/v1/investigations/${encodeURIComponent(ctx.caseId)}/links/${encodeURIComponent(edge.id)}/change`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": ctx.csrf },
        body: JSON.stringify(outcome.input),
      });
      const json = await answer.json().catch(() => undefined);
      const made = (json as { edge?: { id?: unknown } } | undefined)?.edge?.id;
      if (answer.ok && typeof made === "string" && made !== "") {
        box.remove();
        ctx.done(made);
        return;
      }
      say(changeRefusalWords(linkChangeRefusalOf(answer.status, json)));
    } catch {
      say(CHANGE_WORDS.failed);
    } finally {
      save.disabled = false;
    }
  };
  save.addEventListener("click", () => void send());
  cancel.addEventListener("click", close);
  box.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !confirming) {
      event.preventDefault();
      void send();
    }
    // Captured, so a native select's own handling of Enter never keeps the save from it.
  }, true);
  drawFields();
  ctx.slot.replaceChildren(box);
  document.getElementById("inspector-change-type")?.focus();
  return close;
}
