"""IS5g2's planted faults at the real call sites (rule 15): each changes one thing in the real page, words, template, module, build or row,
runs the case that should go red, and restores the file from git. Run from the worktree's OspreyFlow_Core inside the test namespace."""
import subprocess

VITEST = ["npm", "exec", "--workspace", "apps/pages", "--", "vitest", "run"]
GRAPH_TEST = "test/govuk/studio-verify-graph.test.ts"
TABLES_TEST = "test/govuk/studio-verify.test.ts"
PW = ["sh", "-c", "cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts {spec} -g '{grep}' --reporter=line"]

W = "apps/pages/server/views/verifyWords.ts"
V = "apps/pages/server/verify.ts"
T = "apps/pages/tree-govuk/studio/verify.njk"
M = "apps/pages/modules/graph/studio-verify.page.ts"

PLANTS = [
    ("VF12", W, '    if (!entityTypes.has(node["type"]) || local.has(node["id"])) continue;', '    if (local.has(node["id"])) continue;', "a node the tables do not count put in the block", [*VITEST, GRAPH_TEST, "-t", "VF12"]),
    ("VF12", W, '    const id = "n" + String(nodes.length + 1);', '    const id = node["id"];', "the node's own id kept in the block", [*VITEST, GRAPH_TEST, "-t", "VF12"]),
    ("VF12", W, '    if (!edgeTypes.has(edge["type"]) || source === undefined || target === undefined) continue;\n    edges.push({ id: "e" + String(edges.length + 1), source, target });',
     '    if (!edgeTypes.has(edge["type"])) continue;\n    edges.push({ id: "e" + String(edges.length + 1), source: source ?? edge["source"], target: target ?? edge["target"] });', "a link to a node not drawn kept", [*VITEST, GRAPH_TEST, "-t", "VF12"]),
    ("VF8", T, '{% if vv.graph == "too-large" %}', '{% if vv.graph.nodes %}<p>{{ vv.graph.nodes[0].label }}</p>{% endif %}{% if vv.graph == "too-large" %}', "a node's label said in the page's words", [*VITEST, TABLES_TEST, "-t", "VF8"]),
    ("VF15", M, "function start(): void {", 'void fetch("/v1/investigations/x/expand", { method: "POST" });\nfunction start(): void {', "the module asking the Conduit (an expansion)", [*VITEST, GRAPH_TEST, "-t", "VF15"]),
    ("VF16", V, '  const draws = view.report !== null && view.graph !== null && view.graph !== "too-large";', "  const draws = true;", "a data block drawn whatever the Test answered", [*VITEST, GRAPH_TEST, "-t", "VF16"]),
    ("VF17", "apps/pages/scripts/assets.mjs", "export const ALLOWED_DRAWING = [];", 'export const ALLOWED_DRAWING = ["sigma"];', "Sigma allowed in every page bundle", [*VITEST, GRAPH_TEST, "-t", "VF17"]),
    ("VF18", W, "  if (nodes.length > GRAPH_LIMIT.nodes || edges.length > GRAPH_LIMIT.edges) return { tooLarge: true };\n", "", "a graph past the gate drawn", [*VITEST, GRAPH_TEST, "-t", "VF18"]),
    ("VF19", "apps/pages/FUNCTIONS.yaml", '    route: "/studio/verify"\n', '    route: ""\n', "the row without its route", [*VITEST, GRAPH_TEST, "-t", "VF19"]),
    ("VF13", M, '    } else if (event.key.startsWith("Arrow") && !ctrl && !event.shiftKey && focused !== null) {', '    } else if (event.key === "ArrowUp" && !ctrl && !event.shiftKey && focused !== null) {', "a node out of the arrow walk's reach",
     [PW[0], PW[1], PW[2].format(spec="keyboard/studio-verify.spec.ts", grep="arrow key walks")]),
    ("VF14", T, '<div class="studio-verify-graph__drawn" id="verify-graph-drawn" hidden>', '<div class="studio-verify-graph__drawn" id="verify-graph-drawn">', "an empty canvas shown with scripts off",
     [PW[0], PW[1], PW[2].format(spec="scripts-off/studio-verify.spec.ts", grep="VF14")]),
]

CONTROL = ("VF12", W, "  return nodes.length === 0 ? undefined : { nodes, edges };", "  return nodes.length === 0 ? undefined : { nodes: [...nodes], edges };", "(control: a no-op change, expected to stay green)", [*VITEST, GRAPH_TEST, "-t", "VF12"])

for case, path, old, new, label, command in [*PLANTS, CONTROL]:
    text = open(path).read()
    assert text.count(old) == 1, (label, path)
    open(path, "w").write(text.replace(old, new))
    try:
        run = subprocess.run(command, capture_output=True, text=True)
    finally:
        subprocess.run(["git", "checkout", "--", path], check=True)
    print(f"{'RED  ' if run.returncode != 0 else 'GREEN'} {case} {label}", flush=True)
