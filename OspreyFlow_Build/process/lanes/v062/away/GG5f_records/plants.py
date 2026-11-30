"""GG5f's planted faults (rule 15): each planted at its real call site, its case run, the file restored. Prints one line a plant."""
import subprocess
import sys

CORE = "/home/ospreyflow_build/away-extras2/OspreyFlow_Core"
PAGES = CORE + "/apps/pages"
MOD = PAGES + "/modules/map/case-map.page.ts"
WORDS = PAGES + "/server/views/caseMapWords.ts"
ROUTE = PAGES + "/server/caseMap.ts"
NJK = PAGES + "/tree-govuk/case-map.njk"
ASSETS = PAGES + "/scripts/assets.mjs"
PKG = PAGES + "/package.json"
WRAP = ["nice", "-n", "19", "bash", "/home/ospreyflow_build/osprey-d246/d246_ns.sh", "sh", "-c"]
ENV = {"REPO": "/home/ospreyflow_build/away-extras2", "PATH": "/home/ospreyflow_build/.local/node/bin:/home/ospreyflow_build/.local/bin:/usr/local/bin:/usr/bin:/bin", "HOME": "/home/ospreyflow_build"}


def browser(grep):
    return f"cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts case-map-graph.spec.ts -g '{grep}'"


def unit(grep):
    return f"cd apps/pages && npx vitest run test/govuk/case-map-graph.test.ts -t '{grep}'"


WAIT = """    renderer.once("afterRender", () => {
      map.once("idle", idle);
      map.triggerRepaint();
    });
"""

PLANTS = [
    ("MP77", "the camera placed before the map's load, and no Sigma frame after it (WS4b's defect, replanted)", MOD,
     [("    placeCamera(drawn, data, archive);\n", ""),
      ("    // WS4b's fix: the layer follows Sigma's camera only after the map's `load`, so Sigma draws once more now.\n    renderer.scheduleRender();\n", ""),
      ("  watchReady(container, map);\n", "  watchReady(container, map);\n  placeCamera({ renderer, graph, map }, data, archive);\n")], browser("MP77")),
    ("MP77b", "the map's box not positioned (the layer's map fills the window)", MOD,
     [('  element.style.position = "relative";\n', "")], browser("MP77")),
    ("MP77c", "the offset read at the map's idle alone, before Sigma's post-load frame", MOD,
     [(WAIT, '    map.once("idle", idle);\n')], browser("MP77")),
    ("MP78", "zoomToSizeRatioFunction left to Sigma's default", MOD,
     [("{ settings: { ...MAP_SIGMA_SETTINGS } }", "{ settings: { labelRenderedSizeThreshold: MAP_SIGMA_SETTINGS.labelRenderedSizeThreshold, itemSizesReference: MAP_SIGMA_SETTINGS.itemSizesReference } }")], browser("MP78")),
    ("MP79", "the settings given at the top level of the constructor's options (WS4b's case 4 plant)", MOD,
     [("{ settings: { ...MAP_SIGMA_SETTINGS } }", "{ ...MAP_SIGMA_SETTINGS } as never")], browser("MP79")),
    ("MP80", "the link with an unlocated end dropped from both", WORDS,
     [("    rows.push({ from: row.from, to: row.to, link: row.type, onMap: onMap ? CASE_MAP_WORDS.drawnOnMap : CASE_MAP_WORDS.unlocatedEnd });",
       "    if (onMap) rows.push({ from: row.from, to: row.to, link: row.type, onMap: CASE_MAP_WORDS.drawnOnMap });")], unit("MP80")),
    ("MP81", "readiness on the map's idle alone", MOD,
     [("if (mapIdle && sigmaDrawn)", "if (mapIdle)"), ("    container.setAttribute(\"data-map-idle\", \"true\");\n", "    container.setAttribute(\"data-map-idle\", \"true\");\n    settle();\n")], browser("MP81")),
    ("MP82", "no WebGL 2 check: a blank map", MOD,
     [("  if (!webgl2Available()) {", "  if (!webgl2Available() && false) {")], browser("MP82")),
    ("MP83", "today's first-segment rule", ASSETS,
     [("  return allowed.includes(packageOf(path));", "  return allowed.includes(path.split(\"/\")[0]);")], unit("MP83")),
    ("MP84", "@sigma/layer-maplibre 4.0.0 pinned in apps/pages", PKG,
     [('"@sigma/layer-maplibre": "4.0.1"', '"@sigma/layer-maplibre": "4.0.0"')], unit("MP84")),
    ("MP85", "the map made without the page's style, so the package's default address is asked", MOD,
     [("{ mapOptions: { style, attributionControl: false } }", "{ mapOptions: { attributionControl: false } }")], browser("MP85")),
    ("MP86", "a link colour from another token", MOD,
     [('const line = tokenValue("border-strong");', 'const line = tokenValue("border");')], browser("MP86")),
    ("MP87", "GG5e2's turn control shown with the layer bound", NJK,
     [('<button type="button" class="btn" data-action="zoom-out">{{ words.zoomOut }}</button>',
       '<button type="button" class="btn" data-action="zoom-out">{{ words.zoomOut }}</button>\n<button type="button" class="btn" data-action="turn-left">Turn left</button>')], unit("MP87")),
    ("MP87b", "Shift and an arrow turning the map", MOD,
     [("      // No turning and no tilting: the map stays north up and flat.\n", "      map.setBearing(map.getBearing() + 15);\n")], browser("MP87")),
    ("MP88", "the links table drawn only by the module", NJK,
     [('{% if view.links.length %}<table class="table govuk-table" id="case-map-links">', '{% if false %}<table class="table govuk-table" id="case-map-links">')], unit("MP88")),
    ("MP89", "the render keyed by the case and view, not the session (the second reader served the first's links)", ROUTE,
     [("    const links = linksOf(opened.nodes, opened.edges, indexOf);",
       "    const key = `${caseId}/${viewId}`;\n    const links = RENDERED.get(key) ?? linksOf(opened.nodes, opened.edges, indexOf);\n    RENDERED.set(key, links);"),
      ("class Ended extends Error {}", "const RENDERED = new Map<string, ReturnType<typeof linksOf>>();\nclass Ended extends Error {}")], unit("MP89")),
    ("MP90", "a view past the cap given the links and the map", ROUTE,
     [("      res.status(409).render(\"case-map\", context(SAVED_VIEW_WORDS.tooLargeTitle, { ...limit, toCase }));",
       "      res.status(409).render(\"case-map\", context(SAVED_VIEW_WORDS.tooLargeTitle, { ...limit, toCase }, { draws: true, pageData: pageData([], [], null, \"\", null) }));")], unit("MP90")),
    ("MP91c", "] says the name but does not centre the map", MOD,
     [('      void camera.animate({ x: node["x"] as number, y: node["y"] as number }, { duration: 200 });\n', "")], browser("MP91: on the focused")),
    ("MP91r", "the step's case not registering its proof", PAGES + "/test/govuk/case-map-graph.spec.ts",
     [('    registerCovered("CASE_MAP_GRAPH_ACTIONS", "step-between-places-by-keyboard");\n', "")], "cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts case-map-graph.spec.ts -g 'MP91'"),
    ("MP91", "a node reachable only by pointer: no ] key", MOD,
     [('    if ((event.key === "]" || event.key === "[") && data.places.length > 0) {', '    if (false) {')], browser("MP91")),
]


def run(only):
    for ident, what, path, pairs, command in PLANTS:
        if only and ident not in only:
            continue
        original = open(path).read()
        planted = original
        for a, b in pairs:
            assert planted.count(a) == 1, (ident, a[:60])
            planted = planted.replace(a, b)
        open(path, "w").write(planted)
        try:
            done = subprocess.run(WRAP + [command], cwd=CORE, env=ENV, capture_output=True, text=True, timeout=600)
        finally:
            open(path, "w").write(original)
        out = done.stdout + done.stderr
        verdict = "RED" if done.returncode != 0 else "GREEN (the plant was not caught)"
        print(f"{ident}: {verdict} -- {what}", flush=True)
        lines = out.splitlines()
        for i, l in enumerate(lines):
            if "Error" in l and ("expect" in l or "Assertion" in l or "Timeout" in l or "Error:" in l):
                print("   why: " + " | ".join(x.strip() for x in lines[i:i + 4] if x.strip())[:300], flush=True)
                break
        if done.returncode == 0:
            print("   " + "\n   ".join(l for l in out.splitlines() if "passed" in l or "skipped" in l), flush=True)


run(set(sys.argv[1:]))
