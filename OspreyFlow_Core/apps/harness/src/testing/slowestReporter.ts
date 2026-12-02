// Moved here from the React workspace (`src/testing/slowestReporter.ts`), 0.7.5 slice D3.
// A vitest reporter that ends each run with its slowest tests (admin's T1 part 1), as pytest's --durations=30
// does for the Python suites, so every log names where its time went. It prints only; it never changes a result.
// Used by apps/workspace's vitest.config.ts and vitest.integration.config.ts, and apps/harness's, beside the default
// reporter.
import type { Reporter, TestModule } from "vitest/node";

interface CaseLike {
  readonly fullName: string;
  diagnostic(): { readonly duration: number } | undefined;
}
interface ModuleLike {
  readonly relativeModuleId: string;
  readonly children: { allTests(): Iterable<CaseLike> };
}

// vitest's own TestModule must have the shape slowestLines reads, so a change to vitest's reporter API fails
// typecheck here rather than leaving the reporter to print nothing (the lane-reviewer's finding 5).
const vitestModulesFit: (m: TestModule) => ModuleLike = (m) => m;
void vitestModulesFit;

export const SLOWEST = 30;

/** The run's `n` slowest tests, slowest first, by file and full name; tests not run are left out. */
export function slowestLines(modules: readonly ModuleLike[], n: number): string[] {
  const all: [number, string][] = [];
  for (const m of modules)
    for (const t of m.children.allTests()) {
      const d = t.diagnostic();
      if (d !== undefined) all.push([d.duration, `${m.relativeModuleId} > ${t.fullName}`]);
    }
  if (all.length === 0) return [];
  all.sort((a, b) => b[0] - a[0]);
  const kept = all.slice(0, n);
  const head = kept.length < all.length ? `Slowest ${kept.length} of ${all.length} tests:` : `Slowest ${all.length} tests:`;
  return [head, ...kept.map(([ms, name]) => `${String(Math.round(ms)).padStart(6)} ms  ${name}`)];
}

export default class SlowestReporter implements Reporter {
  onTestRunEnd(modules: ReadonlyArray<TestModule>): void {
    const lines = slowestLines(modules, SLOWEST);
    if (lines.length > 0) process.stdout.write(`\n${lines.join("\n")}\n`);
  }
}
