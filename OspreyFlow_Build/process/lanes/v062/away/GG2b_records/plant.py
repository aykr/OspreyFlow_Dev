"""Runs each planted fault of a plants file: plants it in the worktree, runs its command through d246_ns.sh, records the outcome, restores
the file from git. usage: python3 plant.py <plants.json> [label-substring]"""
import json, os, subprocess, sys
repo = os.path.expanduser("~/away-spine")
plants = json.load(open(sys.argv[1], encoding="utf-8"))
only = sys.argv[2] if len(sys.argv) > 2 else ""
for p in plants:
    if only not in p["label"]:
        continue
    full = os.path.join(repo, p["file"])
    text = open(full, encoding="utf-8").read()
    if text.count(p["old"]) != 1:
        print(f"PLANT {p['label']}: anchor found {text.count(p['old'])} times; nothing run", flush=True)
        continue
    open(full, "w", encoding="utf-8").write(text.replace(p["old"], p["new"], 1))
    try:
        run = subprocess.run(["bash", os.path.expanduser("~/osprey-d246/d246_ns.sh"), *p["cmd"]], env={**os.environ, "REPO": repo}, capture_output=True, text=True, cwd=os.path.expanduser("~"))
        out = run.stdout + run.stderr
        tail = [l for l in out.splitlines() if any(k in l for k in ("Tests ", " passed", " failed", "×", "✘"))][-4:]
        print(f"PLANT {p['label']}: exit {run.returncode} -> {'RED' if run.returncode != 0 else 'GREEN: NOT CAUGHT'}", flush=True)
        for l in tail:
            print("    " + l.strip()[:200], flush=True)
    finally:
        subprocess.run(["git", "-C", repo, "checkout", "--", p["file"]], check=True)
