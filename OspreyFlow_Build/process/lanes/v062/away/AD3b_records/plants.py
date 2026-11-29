"""AD3b's planted faults on the page side (rule 15): each file changed by one thing at its real call site, the page test run, the file put
back. Run from the worktree's OspreyFlow_Core: python3 ad3b_plants.py"""
import os
import pathlib
import shutil
import subprocess
import sys

REPO = "/home/ospreyflow_build/away-misc"
P = "apps/pages/"
VITEST = "npm exec --workspace apps/pages -- vitest run test/govuk/admin-people.test.ts"
PY = ("ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD3b uv run --frozen "
      "pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py")
GOLDEN = P + "test/goldens/admin-people/main.administrator.json"

PLANTS = [
    ("a golden edited by hand (a name): the moved page cases", GOLDEN, '"name": "Alex Example"', '"name": "Alex Altered"', VITEST, ["AP1", "AP8"]),
    ("a golden edited by hand (a name): the drift check", GOLDEN, '"name": "Alex Example"', '"name": "Alex Altered"', PY, ["test_each_admin_golden_is_what_its_route_answers_now"]),
    ("a case left on the hand fixture with no reason given", P + "test/govuk/admin-people.test.ts",
     'const goldenServes = (options: WorldOptions): boolean => Object.keys(options).every((key) => key === "rights" || key === "tree");',
     "const goldenServes = (options: WorldOptions): boolean => Object.keys(options).length < 0;", VITEST, ["AP1"]),
    ("a label copied into the fixture that is not the route's", P + "test/govuk/adminPeopleConduit.ts",
     '{ id: "osprey-admin", label: "Admin" }', '{ id: "osprey-admin", label: "Administrator" }', VITEST, ["AP2"]),
    ("a refusal golden hand-written as the Conduit's 404", P + "test/goldens/admin-roles/main.no-right.json",
     '"status": 403', '"status": 404', PY, ["test_each_admin_golden_is_what_its_route_answers_now", "test_the_admin_refusals"]),
    ("the right asked after the store (the stand-in asked first)", "../OspreyFlow_Build/tests/glass_trees/page_goldens/admin_world.py",
     "        answers = []\n", "        if golden.reader == \"no-right\":\n            asked.append(\"asked before the right\")\n        answers = []\n", PY, ["test_the_admin_refusals"]),
]

failures = 0
for label, rel, old, new, cmd, expect in PLANTS:
    path = pathlib.Path(rel)
    original = path.read_text()
    assert original.count(old) >= 1, (label, "anchor")
    path.write_text(original.replace(old, new, 1))
    try:
        run = subprocess.run(["nice", "-n", "19", "bash", f"{pathlib.Path.home()}/osprey-d246/d246_ns.sh", "sh", "-c", cmd],
                             env={**os.environ, "REPO": REPO}, capture_output=True, text=True, timeout=600)
        out = run.stdout + run.stderr
        failed = [line for line in out.splitlines() if ("×" in line or "FAILED" in line) and any(e in line for e in expect)]
        red = run.returncode != 0 and bool(failed)
        print(f"{'RED ' if red else 'NOT RED'} | {label} | exit {run.returncode} | {failed[0].strip()[:170] if failed else '-'}")
        if not red:
            failures += 1
            print(out[-2500:])
    finally:
        path.write_text(original)

# Red before the goldens exist: the page test with the three routes' folders taken away.
moved = []
for route in ("admin-people", "admin-roles", "admin-sign-in"):
    src = pathlib.Path(P + "test/goldens/" + route)
    dst = pathlib.Path.home() / ".cache" / "ae3-red" / ("away-" + route)
    shutil.rmtree(dst, ignore_errors=True)
    shutil.move(str(src), str(dst))
    moved.append((src, dst))
try:
    run = subprocess.run(["nice", "-n", "19", "bash", f"{pathlib.Path.home()}/osprey-d246/d246_ns.sh", "sh", "-c", VITEST],
                         env={**os.environ, "REPO": REPO}, capture_output=True, text=True, timeout=600)
    out = run.stdout + run.stderr
    said = [line for line in out.splitlines() if "ENOENT" in line or "no golden" in line or "Error" in line][:2]
    print(f"{'RED ' if run.returncode != 0 else 'NOT RED'} | the page test with no goldens written | exit {run.returncode} | {said[0].strip()[:170] if said else '-'}")
    failures += 0 if run.returncode != 0 else 1
finally:
    for src, dst in moved:
        shutil.move(str(dst), str(src))
print("== all plants red" if failures == 0 else f"== {failures} plant(s) not red")
sys.exit(1 if failures else 0)
