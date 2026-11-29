"""GG2g4's planted faults, one at a time at the real call site (rule 15)."""
import subprocess, sys, pathlib
CORE = pathlib.Path('/home/ospreyflow_build/away-spine2/OspreyFlow_Core')
P = 'apps/pages/modules/graph/live-graph.page.ts'
M = 'apps/pages/modules/graph/liveMarks.ts'
SPEC = 'test/govuk/live-graph-suppression.spec.ts'
KB = 'test/govuk/keyboard/live-graph.spec.ts'
PLANTS = [
  ("GW90 the button on with an empty reason", P, '''    if (reasonSend) reasonSend.disabled = reasonOf(reasonText.value) === null;''', '''    if (reasonSend) reasonSend.disabled = false;''', SPEC, "GW90"),
  ("GW90 the reason sent untrimmed", M, '''  const trimmed = typed.trim();''', '''  const trimmed = typed;''', SPEC, "GW90"),
  ("GW90 the trimmed check kept, the untrimmed text sent", M, '''  return trimmed === "" || trimmed.length > MAX_REASON ? null : trimmed;''', '''  return trimmed === "" || trimmed.length > MAX_REASON ? null : typed;''', SPEC, "GW90"),
  ("GW91 the mark sent on Escape", P, '''    if (event.key !== "Escape") return;
    event.preventDefault();
    closeReason();''', '''    if (event.key !== "Escape") return;
    event.preventDefault();
    if (reasonFor !== null) void marking.mark(reasonFor, "no reason");
    closeReason();''', SPEC, "GW91"),
  ("GW92 the mark offered again over its reason", P, '''    if (marked.has(id)) {''', '''    if (false) {''', SPEC, "GW92"),
  ("GW93 offered by level alone", P, '''    if (!mayMark || !expansion.canChange() || isDrawn(dataOf(id) as never)) return [];''', '''    if (!expansion.canChange() || isDrawn(dataOf(id) as never)) return [];''', SPEC, "GW93"),
  ("GW94 hidden said", M, '''  const said = (status: number): string => (status === 404 ? MARK_WORDS.gone :''', '''  const said = (status: number): string => (status === 404 ? "That item is hidden from you." :''', SPEC, "GW94"),
  ("GW95 a drawn item offered the mark", P, '''    if (!mayMark || !expansion.canChange() || isDrawn(dataOf(id) as never)) return [];''', '''    if (!mayMark || !expansion.canChange()) return [];''', SPEC, "GW95"),
  ("GW96 the link offered from an empty board_id", M, '''  return typeof drawn.board_id === "string" ? drawn.board_id : "";''', '''  return typeof drawn.board_id === "string" && drawn.board_id !== "" ? drawn.board_id : "b-quay-sketch";''', SPEC, "GW97"),
  ("GW98 LM5's proof removed", 'apps/pages/' + KB, '''      registerCovered("CANVAS_ACTIONS", "menu-item-mark-for-suppression");\n''', '', KB, ""),
]
only = sys.argv[1:]
out = []
for label, path, old, new, spec, grep in PLANTS:
    if only and not any(label.startswith(o) for o in only):
        continue
    f = CORE / path
    text = f.read_text()
    assert text.count(old) == 1, (label, old)
    f.write_text(text.replace(old, new, 1))
    try:
        cmd = ['bash', '/home/ospreyflow_build/osprey-d246/d246_ns.sh', 'npm', 'exec', '--workspace', 'apps/pages', '--', 'playwright', 'test', '--config', 'test/govuk/playwright.config.ts', spec]
        if grep:
            cmd += ['--grep', grep]
        r = subprocess.run(cmd, cwd=CORE, env={'REPO': '/home/ospreyflow_build/away-spine2', 'PATH': '/usr/bin:/bin', 'HOME': '/home/ospreyflow_build'}, capture_output=True, text=True)
        lines = [l.strip() for l in r.stdout.splitlines() if (' passed' in l or ' failed' in l) and '✘' not in l and '✓' not in l]
        out.append(f"{'RED' if r.returncode != 0 else 'GREEN (plant not caught)'}: {label}: {' / '.join(lines)[:160]}")
        print(out[-1], flush=True)
    finally:
        f.write_text(text)
pathlib.Path('/tmp/gg2g4/plants.out').write_text('\n'.join(out) + '\n')
