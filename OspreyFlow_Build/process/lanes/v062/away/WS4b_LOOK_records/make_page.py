#!/usr/bin/env python3
"""WS4b-look: writes three_scenes.html, the owner's side-by-side page of the three scenes D281 ruled on (export, hover,
selected-link): WS4a's Sigma 3 reference beside this branch's picture, every picture inlined (base64), so the one file
stands alone. Enlargements of the link labels are made with WS4b's crop tool (reference above, this branch in the
middle, differing pixels below: red over 16, grey at all). Nothing here is read by any gate.

usage: make_page.py <shots label> <labels label>     e.g. make_page.py all2 final
"""
import base64
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path("/home/ospreyflow_build/away-ws4b-look")
REC = ROOT / "OspreyFlow_Build/process/lanes/v062/away/WS4b_LOOK_records"
REFS = ROOT / "OspreyFlow_Core/apps/workspace/keyboard/canvas-compare"
CROP = ROOT / "OspreyFlow_Build/process/lanes/v062/away/WS4b_records/crop_compare.mjs"

shots, labels = sys.argv[1], sys.argv[2]
SHOTS = REC / f"shots-{shots}"
LABELS = REC / f"labels-{labels}"
CROPS = REC / "page-crops"
CROPS.mkdir(exist_ok=True)

log = (SHOTS / "log.txt").read_text()
head = log.splitlines()[0]
figures = {m[0]: (int(m[1]), float(m[2]), int(m[3])) for m in re.findall(r"canvas-compare (\S+): (\d+) of \d+ pixels differ by more than 16 \(share ([0-9.]+)\); (\d+) differ at all", log)}
WS4B = {"export": 2463, "hover": 3088, "selected-link": 2354}  # WS4b_records/compare-final.log, as WS4b-perf's at its fix


def img(path: pathlib.Path, alt: str, white: bool = False) -> str:
    data = base64.b64encode(path.read_bytes()).decode()
    style = ' style="background:#fff"' if white else ""
    return f'<img alt="{alt}" src="data:image/png;base64,{data}"{style}>'


def crop(scene: str, box: tuple[int, int, int, int], scale: int) -> pathlib.Path:
    out = CROPS / f"{scene}-labels-{shots}.png"
    x, y, w, h = box
    subprocess.run(["nice", "-n", "19", "node", str(CROP), str(REFS / f"{scene}.png"), str(SHOTS / f"{scene}-actual.png"),
                    str(x), str(y), str(w), str(h), str(scale), str(out)], check=True, capture_output=True)
    return out


SCENES = [
    ("export", "Export (item 1: the link lines were missing)", None,
     "The canvas's exported PNG, drawn on a transparent ground (shown here on white). Sigma 4 now draws every link in "
     "it, and its nodes as the canvas draws them (they were Sigma's default discs, unlabelled). The nodes, lines and node "
     "labels are Sigma 4's own drawing, as in the scenes the owner accepted."),
    ("hover", "Hover (item 2: a link's label beside its line)", (160, 240, 360, 110),
     "The pointer on c1: its two links labelled. The labels are written by the canvas's own layer, ported from Sigma "
     "3's edge-label renderer; everything else is Sigma 4's own drawing (accepted)."),
    ("selected-link", "Selected link (item 2)", (330, 250, 240, 100),
     "The link from c1 to c2 selected: brass, thicker, and labelled. Its label is the canvas's layer's; the rest is Sigma "
     "4's own drawing (accepted)."),
]

parts = []
for scene, title, box, words in SCENES:
    n, share, at_all = figures[scene]
    row = [f"<section><h2>{title}</h2><p>{words}</p>",
           '<div class="pair"><figure>' + img(REFS / f"{scene}.png", f"{scene}: Sigma 3 reference", scene == "export")
           + "<figcaption>Sigma 3.0.3: WS4a's reference (unchanged)</figcaption></figure><figure>"
           + img(SHOTS / f"{scene}-actual.png", f"{scene}: this branch", scene == "export")
           + "<figcaption>Sigma 4.0.6: this branch (WS4b-look)</figcaption></figure></div>",
           f'<p class="fig">Whole scene against the reference: {n:,} of 540,000 pixels differ by more than 16 (share '
           f"{share:.6f}); WS4b's figure was {WS4B[scene]:,}. The tolerance (54 pixels) is unchanged; the rest of the "
           "difference is Sigma 4's lines, nodes and node labels, accepted by the owner for the other scenes.</p>"]
    if box:
        result = json.loads((LABELS / f"{scene}-labels.json").read_text())
        row.append(f'<p class="fig"><b>The link labels alone</b> (WS4b-look\'s measurement, '
                   f"<code>ws4blook-labels.spec.ts</code>): of the {result['area_pixels']:,} pixels where a label is "
                   f"(this branch's or Sigma 3's), {result['differing_by_more_than_16']} differ from the reference by more "
                   f"than 16 (share of the scene {result['share_of_scene']:.6f}, tolerance 0.0001): "
                   f"<b>{'within' if result['within'] else 'NOT within'}</b>.</p>")
        row.append("<figure class=\"crop\">" + img(crop(scene, box, 3), f"{scene}: the labels enlarged")
                   + "<figcaption>Enlarged three times: Sigma 3 reference (top), this branch (middle), pixels differing "
                   "(bottom: red more than 16, grey at all)</figcaption></figure>")
    row.append("</section>")
    parts.append("\n".join(row))

html = f"""<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><title>WS4b-look: the three scenes, Sigma 3 reference and this branch</title>
<style>
body {{ font: 15px/1.45 system-ui, sans-serif; margin: 24px; color: #1b1b1b; background: #f4f4f2; }}
h1 {{ font-size: 22px; }} h2 {{ font-size: 18px; margin-top: 32px; }}
.pair {{ display: flex; gap: 16px; flex-wrap: wrap; }}
figure {{ margin: 0; }} figure img {{ display: block; border: 1px solid #999; max-width: 100%; }}
figcaption {{ font-size: 13px; color: #444; margin-top: 4px; }}
.fig {{ font-size: 14px; }} .crop img {{ border: 1px solid #999; }}
</style></head><body>
<h1>WS4b-look: the three scenes of D281, Sigma 3 reference beside this branch</h1>
<p>The owner's ruling of 27 November (D281): the export holds every link the canvas draws (item 1); a link's label is
written beside its line as Sigma 3 wrote it (item 2). No reference has been remade: each picture on the left is WS4a's,
unchanged (<code>apps/workspace/keyboard/canvas-compare/</code>, Sigma 3.0.3). Pictures on the right: the canvas-look
comparison's own drawing of each scene on this branch, on the server's build account (SwiftShader), run
<code>{head.strip("= ")}</code>. Synthetic data only.</p>
{chr(10).join(parts)}
</body></html>
"""
out = REC / "three_scenes.html"
out.write_text(html)
print(f"wrote {out} ({out.stat().st_size:,} bytes)")
