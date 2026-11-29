"""GG2g1's planted faults, one at a time at the real call site (rule 15)."""
import subprocess, sys, pathlib
CORE = pathlib.Path('/home/ospreyflow_build/away-spine2/OspreyFlow_Core')
P = 'apps/pages/modules/graph/live-graph.page.ts'
U = 'apps/pages/modules/graph/liveExpandUi.ts'
S = 'apps/pages/modules/graph/liveSelection.ts'
SPEC = 'test/govuk/live-graph-select.spec.ts'
KB = 'test/govuk/keyboard/live-graph.spec.ts'
PLANTS = [
  ("GW63 Space replacing the selection", P, "        ring = ring.includes(at) ? ring.filter((id) => id !== at) : [...ring, at];", "        ring = ring.includes(at) ? [] : [at];", SPEC, "GW63"),
  ("GW64 Ctrl and an arrow cycling over every item", P, "          focused = cycle(ring, focused, back);", "          focused = cycle(g.nodes(), focused, back);", SPEC, "GW64"),
  ("GW65 Shift+F10 not wired", U, ' || (event.key === "F10" && event.shiftKey)', '', SPEC, "GW65"),
  ("GW66 a word of the menu's own", U, "    const actions = ctx.selectionActions().map((a) => menuItem(a.says, () => {", "    const actions = ctx.selectionActions().map((a) => menuItem(a.says === \"Clear\" ? \"Clear the selection\" : a.says, () => {", SPEC, "GW66"),
  ("GW67 every empty type listed", U, "    if (folded.length > 0 && !many) {", "    if (!many) menuList.append(...folded.map(entry));\n    if (false) {", SPEC, "GW67"),
  ("GW68 a DELETE sent for a link", P, "        hiddenLinks.add(link);", "        void fetch(`/v1/investigations/${encodeURIComponent(data.case)}/nodes`, { method: \"DELETE\", headers: { \"X-CSRF-Token\": csrf, \"Content-Type\": \"application/json\" }, body: JSON.stringify({ node_ids: [link] }) });\n        hiddenLinks.add(link);", SPEC, "GW68"),
  ("GW69 the ids of every item in view sent", P, "    saving = [...ring];", "    saving = graph()?.nodes() ?? [];", SPEC, "GW69: the menu"),
  ("GW70 the first 10,000 sent", S, "  if (ids.length > MAX_VIEW_NODES) return { refused: SELECT_WORDS.tooMany(ids.length) };", "  ids = ids.slice(0, MAX_VIEW_NODES);", SPEC, "GW70"),
  ("GW71 an item's id in the bar", P, "    barCount.textContent = ring.length === 0 ? \"\" : SELECT_WORDS.selected(ring.length);", "    barCount.textContent = ring.length === 0 ? \"\" : `${SELECT_WORDS.selected(ring.length)} ${ring.join(\", \")}`;", SPEC, "GW71"),
  ("GW72 Show links offered without the level", S, "    ...(canChange && count > 1 ? ([\"linksAmong\"] as const) : []),", "    ...(count > 1 ? ([\"linksAmong\"] as const) : []),", SPEC, "GW72"),
  ("GW73 LS7's proof removed", 'apps/pages/' + KB, '    registerCovered("CANVAS_ACTIONS", "save-selected-as-a-view-from-the-selection-bar");\n', '', KB, ""),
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
pathlib.Path('/tmp/gg2g1/plants.out').write_text('\n'.join(out) + '\n')
