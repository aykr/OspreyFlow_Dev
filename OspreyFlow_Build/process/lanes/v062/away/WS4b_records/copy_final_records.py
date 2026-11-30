"""WS4b: the final suite's summary and excerpts, and the perf experiments' lines, into the records beside the report."""
import pathlib
import re

T = pathlib.Path("/home/ospreyflow_build/ws4b-tools")
R = pathlib.Path("/home/ospreyflow_build/away-ws4b/OspreyFlow_Build/process/lanes/v062/away/WS4b_records")
ANSI = re.compile(r"\x1b\[[0-9;]*m")
KEEP = re.compile(r"passed|failed|skipped|perf |✘|^\s+[0-9]+\) |Error:|Test Files|FAIL")
(R / "suite-final").mkdir(parents=True, exist_ok=True)
(R / "perf-experiments").mkdir(parents=True, exist_ok=True)
(R / "suite-final/summary.log").write_text((T / "suite-final/summary.log").read_text())
for step in ["test", "test:keyboard", "test:a11y", "test:perf"]:
    lines = [ANSI.sub("", l)[:250] for l in (T / f"suite-final/{step}.log").read_text(errors="replace").splitlines()]
    kept = [l for l in lines if KEEP.search(l) and "rootlesskit" not in l]
    (R / f"suite-final/{step.replace(':', '-')}.excerpt.log").write_text("\n".join(kept) + "\n")
for v in ["nolabelside", "noreducers", "plainlayers", "conststyles"]:
    lines = (T / f"spec-perf-{v}.log").read_text(errors="replace").splitlines()
    kept = [l for l in lines if re.search(r"^==|perf first frame|perf sweep|passed|failed|exit", l) and "176 |" not in l]
    (R / f"perf-experiments/{v}.log").write_text("\n".join(kept) + "\n")
print(sorted(p.name for p in (R / "suite-final").iterdir()), sorted(p.name for p in (R / "perf-experiments").iterdir()))
