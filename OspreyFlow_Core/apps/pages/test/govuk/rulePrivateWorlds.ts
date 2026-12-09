/**
 * The rule editor's worlds for a private rule (FE13, after S1 and R208 (2)), over the recorded Conduit (`test/recorded/rule-editor.json`,
 * synthetic), shared by `rule-editor.test.ts` and the walks (`ruleEditorWalk.ts`). Its owner, `sub-writer`, wrote its draft. A rule is
 * private as the store says (`typology_rules.kept_just_for_its_owner`): its just_me column, or a sentence scoped just_me. The store lets
 * its owner make it live alone while the draft keeps it private, and refuses at save, or at Make live, a draft that would share it (409
 * `private_rule_cannot_be_shared`, in the handler's own words: `services/api/app.py`'s `_private_rule_not_shared_handler`).
 */
import { recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";

const CASE = "case-b4";
const R = `/v1/investigations/${CASE}/rules`;
const BASE = recording("rule-editor");

type Fields = Record<string, unknown>;
const bodyOf = (request: string): unknown => BASE.answers.find((a) => a.request === request)?.body;
const LISTED = bodyOf(`GET ${R}`) as Fields[];
const ROW = LISTED.find((r) => r["id"] === "rule-ed-1") as Fields;
const DRAFT = bodyOf(`GET ${R}/rule-ed-1/draft`) as Fields;
const scoped = (params: unknown, scope: string): Fields => {
  const p = params as Fields;
  return { ...p, sentence: { ...(p["sentence"] as Fields), scope } };
};

/** The 409 the store's refusal is answered with, word for word. */
export const NOT_SHARED_BODY = { error: "private_rule_cannot_be_shared", message: "A private rule can't be shared. Make a new rule for the case." };

/** A world of the recording with these answers in place of its own for the same requests. */
export function swapped(answers: { request: string; status: number; body: unknown }[], rec: Recording = BASE): Recording {
  const asked = new Set(answers.map((a) => a.request));
  return { answers: [...answers, ...rec.answers.filter((a) => !asked.has(a.request))] };
}
const ok = (request: string, body: unknown): { request: string; status: number; body: unknown } => ({ request, status: 200, body });

/**
 * The rule private in `shape` (its sentence scoped just_me, or its just_me column with the case's sentence, a rule live before S1), its
 * draft scoped `draftScope`, tested or not; the reader its owner, who wrote the draft, holding Deploy alert rules.
 */
export function privateRule(shape: "sentence" | "column", options: { draftScope?: string; tested?: boolean } = {}): Recording {
  const ruleScope = shape === "sentence" ? "just_me" : "this_case";
  const row = { ...ROW, just_me: shape === "column", params: scoped(ROW["params"], ruleScope) };
  const draft = {
    ...DRAFT,
    params: scoped(DRAFT["params"], options.draftScope ?? ruleScope),
    ...(options.tested === true ? { tested_at: "2026-12-06T10:00:00Z", tested_by: "sub-writer", tested_days: 30 } : {}),
  };
  return swapped([ok(`GET ${R}`, LISTED.map((r) => (r["id"] === "rule-ed-1" ? row : r))), ok(`GET ${R}/rule-ed-1/draft`, draft)]);
}

/** `rec` with the draft's save, and its Make live, refused as sharing the private rule. */
export const refusingToShare = (rec: Recording): Recording =>
  swapped([
    { request: `PUT ${R}/rule-ed-1/draft`, status: 409, body: NOT_SHARED_BODY },
    { request: `POST ${R}/rule-ed-1/make-live`, status: 409, body: NOT_SHARED_BODY },
  ], rec);
