"""GG2g3's planted faults, one at a time at the real call site (rule 15)."""
import subprocess, sys, pathlib
CORE = pathlib.Path('/home/ospreyflow_build/away-spine2/OspreyFlow_Core')
P = 'apps/pages/modules/graph/live-graph.page.ts'
SPEC = 'test/govuk/live-graph-groups.spec.ts'
KB = 'test/govuk/keyboard/live-graph.spec.ts'
PLANTS = [
  ("GW82 Louvain run on the main thread", P, '''    const found = await answers?.ask(g.nodes(), g.mapEdges((_e, _a, source, target) => [source, target] as [string, string]));''', '''    const found = findCommunities(g.nodes(), g.mapEdges((_e, _a, source, target) => [source, target] as [string, string]));''', SPEC, "GW82", ('''import { collapseView, groupLabel } from "@ospreyflow/glass-shared";''', '''import { collapseView, findCommunities, groupLabel } from "@ospreyflow/glass-shared";''')),
  ("GW83 another group folded", P, '''        const own = communities.find((c) => c.members.includes(at));''', '''        const own = communities.find((c) => !c.members.includes(at));''', SPEC, "GW83", None),
  ("GW84 Collapse all folding only the first", P, '''    folded = new Set((communities ?? []).map((c) => c.id));''', '''    folded = new Set((communities ?? []).slice(0, 1).map((c) => c.id));''', SPEC, "GW84", None),
  ("GW85 the worker built as a blob: URL", P, '''      worker = new Worker(workerUrl, { type: "module" });''', '''      worker = new Worker(URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL(workerUrl, location.href).href)};`], { type: "text/javascript" })), { type: "module" });''', SPEC, "GW85", None),
  ("GW86 the worker fed more than this reader's graph", P, '''    const found = await answers?.ask(g.nodes(), g.mapEdges((_e, _a, source, target) => [source, target] as [string, string]));''', '''    const found = await answers?.ask([...g.nodes(), "a", "b", "c"], [...g.mapEdges((_e, _a, source, target) => [source, target] as [string, string]), ["a", "b"], ["b", "c"], ["c", "a"]]);''', SPEC, "GW86", None),
  ("GW87 bubbles by community ignored", P, '''      const nameOfBubble = bubbleOf((bubblesBy?.value ?? "type") as BubblesBy,''', '''      const nameOfBubble = bubbleOf("type" as BubblesBy,''', SPEC, "GW87", None),
  ("GW89 LG3's proof removed", 'apps/pages/' + KB, '''    registerCovered("CANVAS_ACTIONS", "box-fold-button-by-keyboard");\n''', '', KB, "", None),
]
only = sys.argv[1:]
out = []
for label, path, old, new, spec, grep, extra in PLANTS:
    if only and not any(label.startswith(o) for o in only):
        continue
    f = CORE / path
    text = f.read_text()
    assert text.count(old) == 1, (label, old)
    planted = text.replace(old, new, 1)
    if extra:
        assert planted.count(extra[0]) == 1
        planted = planted.replace(extra[0], extra[1], 1)
    f.write_text(planted)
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
pathlib.Path('/tmp/gg2g3/plants.out').write_text('\n'.join(out) + '\n')
