"""WS4b cases 10 and 11 and question 7: I20 (`scripts/same_drawing_versions_check.mjs`) run on throwaway roots made from
this branch's own lockfile, front-end manifests and window file, each with one plant. Nothing in the tree is changed."""
import json
import pathlib
import shutil
import subprocess
import tempfile

CORE = pathlib.Path("/home/ospreyflow_build/away-ws4b/OspreyFlow_Core")
SCRIPT = CORE / "scripts/same_drawing_versions_check.mjs"
LOG = pathlib.Path("/home/ospreyflow_build/ws4b-tools/plant_i20.log")
GG2A_ENTRY = """windows:
  - package: sigma
    apps/workspace: 3.0.3
    apps/pages: 4.0.6
    opened: 2026-11-26
"""


def root_with(lock_edit=None, window=None):
    d = pathlib.Path(tempfile.mkdtemp(prefix="ws4b-i20-"))
    for rel in ["package.json", "package-lock.json", "apps/workspace/package.json", "apps/pages/package.json",
                "apps/pages/VERSION_WINDOW.yaml"]:
        (d / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(CORE / rel, d / rel)
    if lock_edit:
        lock = json.loads((d / "package-lock.json").read_text())
        lock_edit(lock["packages"])
        (d / "package-lock.json").write_text(json.dumps(lock, indent=2))
    if window is not None:
        (d / "apps/pages/VERSION_WINDOW.yaml").write_text(window)
    return d


def nested_sigma3(packages):
    packages["apps/workspace/node_modules/sigma"] = {"version": "3.0.3", "license": "MIT"}


def pages_on_sigma4(packages):
    packages["apps/pages/node_modules/sigma"] = dict(packages["node_modules/sigma"])
    pages = packages.get("apps/pages", {})
    pages.setdefault("dependencies", {})["sigma"] = "^4.0.6"


def check(root, *flags):
    p = subprocess.run(["node", str(SCRIPT), str(root), *flags], capture_output=True, text=True)
    return p.returncode, (p.stdout + p.stderr).strip().replace("\n", " | ")[:400]


CASES = [
    ("the tree as it is (window empty)", root_with(), []),
    ("the tree as it is, --release", root_with(), ["--release"]),
    ("case 10: a nested Sigma 3 left under apps/workspace", root_with(nested_sigma3), []),
    ("GG2a's pages on Sigma 4.0.6 beside the ported workspace, window empty", root_with(pages_on_sigma4), []),
    ("question 7: GG2a's window entry left in after the port", root_with(pages_on_sigma4, GG2A_ENTRY), []),
]
with LOG.open("w") as out:
    for name, root, flags in CASES:
        code, said = check(root, *flags)
        line = f"{name}: exit {code}: {said}"
        print(line)
        out.write(line + "\n")
        shutil.rmtree(root)
