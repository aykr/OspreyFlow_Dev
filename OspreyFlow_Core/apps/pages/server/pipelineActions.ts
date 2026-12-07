/**
 * Test, Load now and Deploy from the GOV.UK editor (slice IS4e; ADR-140 Amendment 22 item 7 and Amendment 23 point 4; ADR-152
 * X10, the owner's O3 (a); `spec/09_INGEST_STUDIO.md` §1.5, item 13; Scenario PE, rows PE57 to PE67).
 *
 * The editor offers three actions on the stored pipeline, each a POST form of the pipeline page: **Test** (`verify_pipelines`),
 * **Deploy as v{n}** (`publish_pipelines`) and **Deploy and run now** (both, and `run_pipelines`), which the scenario calls Load
 * now ("Load now is Deploy and run now. There is no load of an undeployed pipeline."). Each calls the Test and Deploy pages' own
 * action (`verify.ts`'s `testPipeline`, `publish.ts`'s `deployPipeline`), so no action is written twice and the same press sends
 * the same calls from either place. The right decides only what is offered; a forged post is sent and its refusal said.
 *
 * They are not offered while the editor holds unsaved changes (Test and Deploy use what is saved, and nothing is saved for the
 * person), nor while the pipeline writes nothing (the finish rule's warning stands in their place; the Conduit refuses such a
 * pipeline at Test and Deploy too, row X10).
 */
import type { Conduit } from "./conduit.js";
import { deployPipeline } from "./publish.js";
import { testPipeline } from "./verify.js";
import type { Report } from "./views/verifyWords.js";

export const ACTION_WORDS = {
  heading: "Test and deploy",
  lede: "Test runs a dry run over the sample and writes nothing. Deploy commits this version and neither runs nor schedules it; Deploy and run now deploys it, then runs it once.",
  test: "Test",
  deploy: (version: number) => `Deploy as v${version}`,
  deployRun: "Deploy and run now",
  saveFirst: "Save the pipeline first: Test and Deploy use what is saved.",
  notYours: "This pipeline is not one you may deploy, so nothing was deployed.",
  testNeeds: "Test needs the right to test pipelines, which you do not hold.",
  deployNeeds: "Deploy needs the right to deploy pipelines, which you do not hold.",
  runNeeds: "Deploy and run now needs the rights to deploy and to run pipelines, which you do not hold.",
  outcome: "What happened",
  tested: "Test's report",
} as const;

export const ACTIONS = ["test", "deploy", "deploy-run"] as const;
export type Action = (typeof ACTIONS)[number];
export const isAction = (value: unknown): value is Action => typeof value === "string" && (ACTIONS as readonly string[]).includes(value);

export interface ActionsView {
  /** The actions offered, each a form's button. */
  offered: { action: Action; label: string }[];
  /** Why an action is not offered: a right not held. */
  words: string[];
  /** Why none is: unsaved changes, or a pipeline that writes nothing. */
  blocked: string | null;
}

/** What the editor offers, by the person's rights, the changes the copy holds and whether the pipeline writes anything. */
export function actionsView(rights: readonly string[], version: number, held: { changes: number; writesNothing: string | null }): ActionsView {
  if (held.changes > 0) return { offered: [], words: [], blocked: ACTION_WORDS.saveFirst };
  if (held.writesNothing !== null) return { offered: [], words: [], blocked: held.writesNothing };
  const has = (r: string): boolean => rights.includes(r);
  const offered: ActionsView["offered"] = [];
  const words: string[] = [];
  if (has("verify_pipelines")) offered.push({ action: "test", label: ACTION_WORDS.test });
  else words.push(ACTION_WORDS.testNeeds);
  if (has("publish_pipelines")) offered.push({ action: "deploy", label: ACTION_WORDS.deploy(version) });
  else words.push(ACTION_WORDS.deployNeeds);
  if (has("publish_pipelines") && has("run_pipelines")) offered.push({ action: "deploy-run", label: ACTION_WORDS.deployRun });
  else words.push(ACTION_WORDS.runNeeds);
  return { offered, words, blocked: null };
}

export type ActionOutcome = { kind: "report"; report: Report } | { kind: "lines"; lines: string[]; problem: string | null; status: number };

/** The action, as the Test or Deploy page does it, and what it came to, in their words. */
export async function runAction(conduit: Conduit, datasetId: string, pipelineId: string, action: Action): Promise<ActionOutcome> {
  if (action === "test") {
    const tested = await testPipeline(conduit, datasetId, pipelineId);
    return tested.kind === "report" ? { kind: "report", report: tested.report } : { kind: "lines", lines: [], problem: tested.words, status: tested.status };
  }
  const outcome = await deployPipeline(conduit, datasetId, pipelineId, action === "deploy-run");
  if (outcome.kind === "done") return { kind: "lines", lines: outcome.lines, problem: null, status: 200 };
  // A read refused (a pipeline not the person's, another dataset's, none) is a refusal, said as one; only a failing read says to try
  // again (slice DM2 found the first said as the second).
  if (outcome.kind === "unread" && (outcome.read?.status === 403 || outcome.read?.status === 404)) return { kind: "lines", lines: [], problem: ACTION_WORDS.notYours, status: outcome.read.status };
  if (outcome.kind === "unread") return { kind: "lines", lines: [], problem: "This pipeline could not be read just now, so nothing was deployed. Try again in a few minutes.", status: 502 };
  return { kind: "lines", lines: outcome.kind === "refused" ? (outcome.banner ?? []) : [], problem: outcome.words, status: outcome.status };
}
