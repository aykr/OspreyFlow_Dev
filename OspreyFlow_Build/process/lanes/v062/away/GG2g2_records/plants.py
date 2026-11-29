"""GG2g2's planted faults, one at a time at the real call site (rule 15)."""
import subprocess, sys, pathlib
CORE = pathlib.Path('/home/ospreyflow_build/away-spine2/OspreyFlow_Core')
P = 'apps/pages/modules/graph/live-graph.page.ts'
A = 'apps/pages/modules/graph/liveArrange.ts'
S = 'apps/pages/modules/graph/liveSelection.ts'
SPEC = 'test/govuk/live-graph-arrange.spec.ts'
KB = 'test/govuk/keyboard/live-graph.spec.ts'
PLANTS = [
  ("GW74 a write per drag", P, '''      dragging = null;
      h.renderer.setSetting("enableCameraPanning", true);''', '''      dragging = null;
      void fetch(`/v1/investigations/${encodeURIComponent(data.case)}/expand`, { method: "POST", headers: { "X-CSRF-Token": csrf, "Content-Type": "application/json" }, body: JSON.stringify({ request: { node_ids: ["a"] } }) });
      h.renderer.setSetting("enableCameraPanning", true);''', SPEC, "GW74"),
  ("GW75 the grid with no keyboard route (its state not said)", P, '''    gridButton.setAttribute("aria-pressed", String(on));''', '', SPEC, "GW75"),
  ("GW76 the layout rerun on every delta", P, '''    // The selection and the bar follow the store (an item taken out leaves the selection: GG2g2).''', '''    if (layoutSelect && layoutSelect.value !== "organic") layoutSelect.dispatchEvent(new Event("change"));
    // The selection and the bar follow the store (an item taken out leaves the selection: GG2g2).''', SPEC, "GW76"),
  ("GW77 every item removed, not the selection", P, '''    const ids = removable();
    if (ids.length === 0 || !expansion.canChange()) return;''', '''    const ids = graph()?.nodes() ?? [];
    if (ids.length === 0 || !expansion.canChange()) return;''', SPEC, "GW77"),
  ("GW78 sent on the first Enter", P, '''    clearAll.textContent = ARRANGE_WORDS.clearAll(clearables().length);''', '''    clearAll.textContent = ARRANGE_WORDS.clearAll(clearables().length);
    clearAll.click();''', SPEC, "GW78"),
  ("GW79 offered without the level", P, '''    if (clearButton) clearButton.hidden = !expansion.canChange();''', '''    if (clearButton) clearButton.hidden = false;''', SPEC, "GW79"),
  ("GW80 a drawn item removed with the rest", A, '''  return provenance?.drawn !== undefined && provenance.drawn !== null;''', '''  return provenance?.drawn === "never";''', SPEC, "GW80"),
  ("GW81 LA6's proof removed", 'apps/pages/' + KB, '''    registerCovered("CANVAS_ACTIONS", "delete-removes-selected-nodes");\n''', '', KB, ""),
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
pathlib.Path('/tmp/gg2g2/plants.out').write_text('\n'.join(out) + '\n')
