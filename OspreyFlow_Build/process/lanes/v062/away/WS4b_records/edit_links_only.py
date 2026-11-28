"""WS4b: canvas-look.spec.ts measured a link alone by hiding Sigma 3's nodes and labels canvases with CSS; Sigma 4 draws
them all on one stage. The canvas handle gets `linksOnly(on)` (nodes drawn transparent and unlabelled, through the same
reducer), and the spec uses it, checking that it took (the nodes' own pixels gone), as WS4a checked the layers existed."""
W = "/home/ospreyflow_build/away-ws4b/OspreyFlow_Core/apps/workspace/"


def edit(path, pairs):
    s = open(W + path).read()
    for a, b in pairs:
        assert s.count(a) == 1, (path, a[:70], s.count(a))
        s = s.replace(a, b)
    open(W + path, "w").write(s)


edit("src/canvas/GlassCanvas.tsx", [
    ("  rendererSettings: () => Record<string, unknown> | null;\n",
     """  rendererSettings: () => Record<string, unknown> | null;
  /** For a browser test that measures a link alone: draws every node transparent and unlabelled (`true`), or as usual.
   * Sigma 3 drew nodes and labels on canvases of their own, which a test could hide; Sigma 4 draws them on the one
   * stage as the links (WS4b), so the canvas is asked. */
  linksOnly: (on: boolean) => void;
"""),
    ("    const hiddenEdgesRef = useRef<ReadonlySet<string>>(new Set());\n",
     "    const hiddenEdgesRef = useRef<ReadonlySet<string>>(new Set());\n"
     "    /** `linksOnly`: nodes drawn transparent and unlabelled, for a browser test of a link alone (WS4b). */\n"
     "    const linksOnlyRef = useRef(false);\n"),
    ("""        nodeReducer: (nodeId, data, attrs) => {
          const ratio = currentSigma?.getCamera().ratio ?? 1;""",
     """        nodeReducer: (nodeId, data, attrs) => {
          if (linksOnlyRef.current) {\n            return { ...data, opacity: 0, labelVisibility: "hidden" as const, backdropVisibility: "hidden" as const };\n          }
          const ratio = currentSigma?.getCamera().ratio ?? 1;"""),
    ("""        rendererSettings: () => {""",
     """        linksOnly: (on: boolean) => {
          linksOnlyRef.current = on;
          sigmaRef.current?.refresh();
        },
        rendererSettings: () => {"""),
])

edit("keyboard/harness.tsx", [
    ("""      rendererSettings: () => Record<string, unknown> | null;
""", """      rendererSettings: () => Record<string, unknown> | null;
      linksOnly: (on: boolean) => void;
"""),
    ("""  rendererSettings: () => canvasHandle.current?.rendererSettings() ?? null,
""", """  rendererSettings: () => canvasHandle.current?.rendererSettings() ?? null,
  linksOnly: (on) => canvasHandle.current?.linksOnly(on),
"""),
])

s = open(W + "keyboard/canvas-look.spec.ts").read()
a = s.index("  // The link alone: nodes, their labels and hover layers hidden too")
b = s.index("  const pixels = readPng(await page.screenshot());", a)
old = s[a:b]
new = """  // The link alone: nodes and their labels drawn transparent, since zoomed out they sit within a few pixels of the
  // midpoint and would be read as the link. Sigma 3 drew them on canvases of their own, which this spec hid; Sigma 4
  // draws them on the one stage as the links (WS4b), so the canvas is asked (`linksOnly`), and it must have taken: the
  // pixel at a node's own centre is bare canvas, or the nodes would be read as the link.
  await page.evaluate(() => window.__CANVAS__!.linksOnly(true));
  await page.addStyleTag({
    content:
      "button, select, label, .canvas-toolbar, .canvas-legend, .canvas-zoom { visibility: hidden !important; } .network-canvas { background-image: none !important; }",
  });
  await page.waitForTimeout(300);
  {
    const shot = readPng(await page.screenshot());
    const s = shot.width / page.viewportSize()!.width;
    const bare = shot.at(Math.round((box.x + 4) * s), Math.round((box.y + 40) * s));
    const atNode = shot.at(Math.round((box.x + ends[0].x) * s), Math.round((box.y + ends[0].y) * s));
    const difference = Math.abs(atNode[0]! - bare[0]!) + Math.abs(atNode[1]! - bare[1]!) + Math.abs(atNode[2]! - bare[2]!);
    expect(difference, "a node is still drawn: the link could not be measured alone").toBeLessThan(PLAINLY_DRAWN / 4);
  }
"""
s = s[:a] + new + s[b:]
open(W + "keyboard/canvas-look.spec.ts", "w").write(s)
print("ok")
