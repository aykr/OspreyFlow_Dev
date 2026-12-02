/**
 * The test kit's accessibility check (0.7.5 foundation, slice K1): axe-core run over a served page in jsdom, with no
 * browser, no store and no container.
 *
 * Left out, because jsdom lays nothing out and computes no styles, so axe cannot judge them: colour contrast. Contrast
 * belongs to the design-system pack, which takes its colours from GOV.UK Frontend as published.
 */
import { createRequire } from "node:module";

import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const AXE_SOURCE: string = (require("axe-core") as { source: string }).source;

export interface Problem {
  rule: string;
  impact: string | null;
  help: string;
  targets: string[];
}

interface AxeResult {
  violations: { id: string; impact: string | null; help: string; nodes: { target: string[] }[] }[];
}

/** Every accessibility problem axe finds in `html`, one entry per rule broken. */
export async function accessibilityProblems(html: string): Promise<Problem[]> {
  const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true });
  try {
    dom.window.eval(AXE_SOURCE);
    const axe = (dom.window as unknown as { axe: { run(context: unknown, options: unknown): Promise<AxeResult> } }).axe;
    const result = await axe.run(dom.window.document, {
      rules: { "color-contrast": { enabled: false } },
      resultTypes: ["violations"],
    });
    return result.violations.map((v) => ({
      rule: v.id,
      impact: v.impact,
      help: v.help,
      targets: v.nodes.map((n) => n.target.join(" ")),
    }));
  } finally {
    dom.window.close();
  }
}

/** Throws, listing each rule broken and where, when `html` has any accessibility problem. */
export async function expectAccessible(html: string): Promise<void> {
  const problems = await accessibilityProblems(html);
  if (problems.length === 0) return;
  const lines = problems.map((p) => `${p.rule} (${p.impact ?? "no impact given"}): ${p.help} at ${p.targets.join(", ")}`);
  throw new Error(`the page has ${problems.length} accessibility problem(s):\n${lines.join("\n")}`);
}
