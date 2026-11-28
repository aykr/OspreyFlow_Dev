"""WS4a: the suite, plant and comparison logs copied into the report's records folder (rootlesskit lines left out)."""
import pathlib
import re
import shutil

T = pathlib.Path.home() / "ws4a-tools"
R = pathlib.Path.home() / "away-ws4a/OspreyFlow_Build/process/lanes/v062/away/WS4a_records"
for side in ("base", "branch"):
    out = R / f"suite-{side}"
    out.mkdir(parents=True, exist_ok=True)
    src = T / f"suite-{side}"
    shutil.copyfile(src / "summary.log", out / "summary.log")
    for name in ("test", "test:perf"):
        lines = [l for l in (src / f"{name}.log").read_text(errors="replace").splitlines() if "rootlesskit" not in l]
        (out / f"{name.replace(':', '_')}.tail.log").write_text("\n".join(lines[-60:]) + "\n")
    lines = (src / "test:keyboard.log").read_text(errors="replace").splitlines()
    keep = [l[:220] for l in lines if "rootlesskit" not in l and re.search(r"✘|^  \d+\) |passed|failed|skipped", l)]
    (out / "test_keyboard.summary.log").write_text("\n".join(keep) + "\n")
for name in ("plant3-rerun.log", "compare-after-bubble-wait.log", "suite_run.sh", "copy_records.py"):
    if (T / name).exists():
        shutil.copyfile(T / name, R / name)
print(sorted(p.name for p in R.iterdir()))
