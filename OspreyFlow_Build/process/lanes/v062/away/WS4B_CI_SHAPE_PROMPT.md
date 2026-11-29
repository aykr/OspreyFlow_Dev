# WS4b's perf suite under GitHub's runner shape: the prompt for a build-account session (the owner's 27 November ruling (d); written 29 November 2026)

Start a session on the server's build account, as `away/WS4b-perf` was started, with this as its whole prompt.

---

You are a measuring session on the build account. You change no product code and push nothing but your own branch.

**Goal.** Three runs of WS4b's perf suite at commit `aa02a46e58` (`lane/slice-WS4b`'s verified tip; fetch it from the backup repository as `away/WS4b` or the Mac's bundle), under GitHub's runner shape. Report the budget's figures for each run. The owner's ruling of 27 November 2026, (d): "its perf suite is measured on the server under GitHub's runner shape (4 CPUs, the same commands, software rendering), three runs."

**Set-up.**
1. A fresh worktree at `aa02a46e58`, in `~/away-ws4b-ci-shape`, on a new branch `away/WS4b-ci-shape`.
2. `cd OspreyFlow_Core && npm ci && npx playwright install --with-deps chromium`, as ci.yml's `glass-perf` job does (lines about 1303 to 1311).

**Each run, exactly CI's command, on four CPUs:**
```sh
cd ~/away-ws4b-ci-shape/OspreyFlow_Core
taskset -c 0-3 ~/osprey-d246/d246_ns.sh env CI=true npm run test:perf --workspace apps/workspace 2>&1 | tee ../ws4b-ci-shape-run-<N>.log
```
- `taskset -c 0-3` gives the run four CPUs, as GitHub's runner has. With `CI=true` and four CPUs, Playwright picks two workers, as on GitHub. Do not pass `--workers`.
- WebGL is SwiftShader (headless Chromium), as on GitHub. Record it from each run's log.
- `d246_ns.sh` keeps the run in its own network namespace. Do not add `nice 19`: GitHub's runner does not lower its priority. The quiet rule below is what protects the measurement.

**The quiet rule: before each run, wait until the machine is quiet, and record it at the head of the log.**
- **Wait for:** no Playwright, Vite or Chrome process outside your own; no pytest or `make` process from a merge proof (`gate-02`, `slice-train-*`, `slice-*-merge-*`); and the 1-minute load average under 2.
- **Allowed at the same time:** idle Claude sessions, the backup timer, and other accounts' idle containers under 1% each.
- **Not allowed:** a merge proof, an early-warning stack, or a review session while it runs tests. If one starts during a run, mark that run spoiled, and run it again when quiet.

**Three runs, one after another, never two at once.** For each, record:
- the budget's figures: first frame, the frame times, and each gate's pass or fail, as the suite prints them;
- the start and end times;
- the load at start;
- the process counts.

**Where results land:** on `away/WS4b-ci-shape`, at `OspreyFlow_Build/process/lanes/v062/away/WS4B_CI_SHAPE_REPORT.md`, with the three logs beside it under `away/WS4B_CI_SHAPE_records/`.
- The report gives a table (run, first frame, slowest frame, each gate, quiet), then the machine (CPU model, the four CPUs used, RAM, Chromium and SwiftShader versions), then anything that differed from GitHub's runner.
- Commit and push the branch to the backup repository. Change nothing else, and touch no other branch.

**Stop and say so** if `aa02a46e58` cannot be fetched, if the suite does not run as CI runs it, or if three quiet runs are not possible within four hours.
