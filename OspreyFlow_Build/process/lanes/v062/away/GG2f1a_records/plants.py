"""Plants one fault at a time at the real call site, runs the case that should catch it, and puts the file back (rule 15)."""
import subprocess, sys, json, pathlib
CORE = pathlib.Path('/home/ospreyflow_build/away-spine2/OspreyFlow_Core')
UI = 'apps/pages/modules/graph/liveExpandUi.ts'
EX = 'apps/pages/modules/graph/liveExpand.ts'
SH = 'packages/glass-shared/src/canvas/capSentence.ts'
GATE = 'packages/glass-shared/src/canvas/expansionGate.ts'
FX = 'apps/pages/test/govuk/expandConduit.ts'
KB = 'apps/pages/test/govuk/keyboard/live-graph.spec.ts'
SPEC = 'test/govuk/live-graph-expand.spec.ts'
PLANTS = [
  ("GW27 the expansion sent without its preview", UI, "    const preview = await calls.preview(nodeId, type, g.order);", "    const preview = { wouldAdd: 0 as PreviewCount, linkCount: 0 as PreviewCount, wouldBreach: null };", SPEC, "GW27"),
  ("GW28 the gate's threshold read as 5,000 (copied, not imported)", UI, "if (gateExpansion(preview.wouldAdd).kind === \"ask\")", "if (preview.wouldAdd === \"unavailable\" || preview.wouldAdd > 5000)", SPEC, "GW28"),
  ("GW29 an unreadable count treated as 0", EX, "const unread: Preview = { wouldAdd: \"unavailable\",", "const unread: Preview = { wouldAdd: 0,", SPEC, "GW29"),
  ("GW30 the expansion sent anyway past would_breach", UI, "    if (preview.wouldBreach) return refusal(nodeId, type, preview.wouldBreach);\n", "", SPEC, "GW30"),
  ("GW31 the cap's refusal read as a failure", EX, "      return refused ? { kind: \"cap\", refused } : { kind: \"failed\", status: 409 };", "      return { kind: \"failed\", status: 409 };", SPEC, "GW31"),
  ("GW32 one relationship instead offered for an expansion by one type", UI, "const options = nodeId !== null && type === null ? narrowingOptions", "const options = nodeId !== null ? narrowingOptions", SPEC, "GW32"),
  ("GW33 the field's value printed", SH, "const what = refused.cap_kind === \"nodes\" ? \"nodes\" : \"links\";", "const what = refused.cap_kind ?? \"links\";", SPEC, "GW33"),
  ("GW34 a 409 not the cap's read as the cap's", EX, "      return refused ? { kind: \"cap\", refused } : { kind: \"failed\", status: 409 };", "      return { kind: \"cap\", refused: refused ?? { error: \"limit_exceeded\", cap_kind: \"nodes\", cap: 0, would_be: 0, options: [\"save_as_view\", \"filter\", \"promote_to_batch\"] } };", SPEC, "GW34"),
  ("GW35 the links-among refusal read as no links", UI, "    if (written.kind === \"cap\") return void refusal(nodeId, type, written.refused);", "    if (written.kind === \"cap\") return void (nodeId === null ? (back(), say(linksAmongNotice(0))) : refusal(nodeId, type, written.refused));", SPEC, "GW35"),
  ("GW36 the actions offered without the level", EX, "export const canChange = (level: Level | undefined): boolean => level === \"editor\" || level === \"author\";", "export const canChange = (_level: Level | undefined): boolean => true;", SPEC, "GW36: a Viewer"),
  ("GW37 the refusal left over an item that is gone", UI, "      if (typeof openOver === \"string\" && !ctx.graph()?.hasNode(openOver)) back();", "", SPEC, "GW37"),
  ("GW38 the item's id in the prompt's text", UI, "EXPAND_WORDS.refused(ctx.nameOf(nodeId))", "EXPAND_WORDS.refused(nodeId)", SPEC, "GW38"),
  ("GW40 every empty type listed, not folded", EX, "shown: types.filter((t) => counts[t.name] !== 0).map(entry), folded: types.filter((t) => counts[t.name] === 0).map(entry)", "shown: types.map(entry), folded: []", SPEC, "GW40"),
  ("GW41 a fixture that accepts a Viewer's expand", FX, "      const needed: Level = route === \"expand/preview\" ? \"viewer\" : \"editor\";", "      const needed: Level = \"viewer\";", SPEC, "GW36: a Viewer"),
  ("GW39 an id offered with no case (LX6's proof removed)", KB, "    registerCovered(\"CANVAS_ACTIONS\", \"expand-with-nothing-new-says-so\");\n", "", "test/govuk/keyboard/live-graph.spec.ts", ""),
  ("LX8 the expansion moving the settled items", 'apps/pages/modules/graph/index.ts', "    graph.addNode(node.id, { x: at.x, y: at.y,", "    graph.forEachNode((id) => graph.setNodeAttribute(id, \"x\", Number(graph.getNodeAttribute(id, \"x\")) + 1));\n    graph.addNode(node.id, { x: at.x, y: at.y,", "test/govuk/keyboard/live-graph.spec.ts", "LX8"),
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
        lines = [l for l in r.stdout.splitlines() if ('passed' in l or 'failed' in l) and ('✘' not in l and '✓' not in l)]
        verdict = 'RED' if r.returncode != 0 else 'GREEN (plant not caught)'
        out.append(f"{verdict}: {label}: {' / '.join(l.strip() for l in lines)}")
        print(out[-1], flush=True)
    finally:
        f.write_text(text)
pathlib.Path(sys.argv[0]).with_suffix('.out').write_text('\n'.join(out) + '\n')
