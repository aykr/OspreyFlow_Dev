"""AE3's planted faults (rule 15), each at the real call site: the file changed by one thing, the acceptance test run, the file put back.
Run from the worktree's OspreyFlow_Core: python3 ~/.cache/ae3-red/plants.py"""
import subprocess, sys, pathlib

REPO = "/home/ospreyflow_build/away-misc"
P = "apps/pages/"
VITEST = "npm exec --workspace apps/pages -- vitest run test/govuk/chart-export.test.ts"
KEYS = "cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts keyboard/live-graph.spec.ts -g AS41 --reporter=line"
SPEC = "cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts chart-export.spec.ts --reporter=line"

PLANTS = [
    ("AS33 the items built once for the case and reused", P + "modules/graph/liveChart.ts",
     "  const items = deps.items();\n",
     "  const items = (cachedItems ??= deps.items());\n", VITEST, "AS33",
     ("export { CHART_WORDS };\n", "export { CHART_WORDS };\nlet cachedItems: ExportItem[] | undefined;\n")),
    ("AS34 a link's handling defaulted", P + "modules/graph/liveChart.ts",
     'items.push({ id, kind: "edge", handling: (data as unknown as Record<string, unknown>)["handling"], label: `${data.type} edge` });',
     'items.push({ id, kind: "edge", handling: { classification: "OFFICIAL", handling_code: "P" }, label: `${data.type} edge` });', VITEST, "AS34", None),
    ("AS35/AS36 the picture captured before the gate's answer, and discarded", P + "modules/graph/liveChart.ts",
     "  const threshold = await deps.calls.threshold();\n",
     "  const early = await deps.capture({ osprey_mark: \"OspreyFlow\", investigation_id: \"\", exported_at: \"\", resolution_threshold: 0, handling_level: \"\" }).catch(() => undefined);\n  void early;\n  const threshold = await deps.calls.threshold();\n", VITEST, "AS36", None),
    ("AS38 the mark embedded from the page's own fields, not the route's", P + "modules/graph/liveChart.ts",
     "    const mark = result.mark as unknown as ExportMark;\n",
     "    const mark = { ...(result.mark as unknown as ExportMark), exported_at: new Date().toISOString() };\n", VITEST, "AS38", None),
    ("AS39 a fake toBlob in the browser spec", P + "test/govuk/chart-export.spec.ts",
     "test.beforeEach(async ({ context }) => {\n  await viaProxy(context);\n",
     "test.beforeEach(async ({ context }) => {\n  await viaProxy(context);\n  await context.addInitScript(() => undefined);\n", VITEST, "AS39", None),
    ("AS40 the pages pinning another version with nothing in the window", P + "VERSION_WINDOW.yaml",
     '  - package: "@sigma/export-image"\n    apps/workspace: 3.0.0\n    apps/pages: 4.0.0\n    opened: 2026-11-29\n', "", VITEST, "AS40", None),
    ("AS41 the button outside the tab order (the page test)", P + "tree-govuk/live-graph.njk",
     'data-action="export-chart" hidden>', 'data-action="export-chart" tabindex="-1" hidden>', VITEST, "AS41", None),
    ("AS41 the button outside the tab order (the keyboard walk)", P + "tree-govuk/live-graph.njk",
     'data-action="export-chart" hidden>', 'data-action="export-chart" tabindex="-1" hidden>', KEYS, "AS41", None),
    ("AS42 the row's route left empty", P + "FUNCTIONS.yaml",
     '    route: "/cases/assessment"\n', '    route: ""\n', VITEST, "AS42", None),
    ("AS39 (browser) the capture made with no mark embedded", P + "modules/graph/liveChartCapture.ts",
     "  const marked = embedChartMark(new Uint8Array(await watermarked.arrayBuffer()), mark);\n",
     "  const marked = new Uint8Array(await watermarked.arrayBuffer());\n  void embedChartMark;\n", SPEC, "AS39", None),
]

failures = 0
for label, rel, old, new, cmd, expect, extra in PLANTS:
    path = pathlib.Path(rel)
    original = path.read_text()
    assert original.count(old) == 1, (label, "anchor")
    planted = original.replace(old, new, 1)
    if extra:
        assert planted.count(extra[0]) == 1, (label, "extra anchor")
        planted = planted.replace(extra[0], extra[1], 1)
    path.write_text(planted)
    try:
        run = subprocess.run(["nice", "-n", "19", "bash", f"{pathlib.Path.home()}/osprey-d246/d246_ns.sh", "sh", "-c", cmd],
                             env={**__import__("os").environ, "REPO": REPO}, capture_output=True, text=True, timeout=600)
        out = run.stdout + run.stderr
        failed = [l for l in out.splitlines() if (" × " in l or "✘" in l or "×" in l or ") test/" in l) and expect in l]
        red = run.returncode != 0 and bool(failed)
        print(f"{'RED ' if red else 'NOT RED'} | {label} | exit {run.returncode} | {failed[0].strip()[:160] if failed else '-'}")
        if not red:
            failures += 1
            print(out[-3000:])
    finally:
        path.write_text(original)
print("== all plants red" if failures == 0 else f"== {failures} plant(s) not red")
sys.exit(1 if failures else 0)
