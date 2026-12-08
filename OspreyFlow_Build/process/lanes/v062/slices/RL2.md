# Slice RL2 · RL2 · Release 0.7.0 (DONE: released 2 December 2026, 10:58 UTC, by the owner)

## Released (2 December 2026)

- **v0.7.0 is released**: https://github.com/aykr/OspreyFlow/releases/tag/v0.7.0, product repository `84f2364`, from
  main's `16f8c632334c11a0e728ce02708e748b5cc8226d`; release workflow #25 (run 46864644835) green in every job, 10:47 to
  10:59. The report, item by item, is `release070/REPORT_v0.7.0.md`; the maintainer's manifest of the released commit
  is beside it.
- **The first tag (05:10, release #24 on `0ef442b1`) released nothing**: its litellm image scan refused CVE-2026-114612,
  new in Trivy's database overnight. Three commits followed, each a diff in the owner's hand: `CVE_LITELLM_V070`
  (LiteLLM 1.101.3, and the licence register as the owner ruled), `LINT_STAND_IN` (a ruff line-length error that diff
  wrote) and `WS_8230` (`ws` 8.23.0 for CVE-2026-140009, also new that morning). The owner deleted the tag and tagged
  `84f2364`.
- **The lesson for the next release** (backlog rows 93 to 98): the release's scan runs at tag time against that day's
  database, so a commit green in CI the night before can fail it. Scan the release commit's images with the release's
  own Trivy and the day's database immediately before tagging, and run CI's own lint command, not a sample of files,
  on every diff handed to the owner.
- **After the release:** main moves to `v0.7.1-dev` by `NEXT_DEV_V071.diff` (with DL22's test fix); the line stops.

- **Written by the conductor on 24 November 2026 from the owner's ruling D227 (in chat): "one release at the end of this plan, numbered 0.7.0. No interim release."** RL2 is the release, in the plan after the last builds. **It prepares the release and stops: the owner publishes.** Every text from now says 0.7.0; records already written that say v0.6.2 stay as they are and the lane folders (`v062`) are not renamed (RL1b does the rename of the version and the live texts).
- **Needs:** every build in the plan whose slices are to ship merged (the owner names the last one), RL1b merged.
- **Every finding that names a key, a credential, a certificate or a security rule is the owner's.**

## 0.7.0's scope is frozen (the owner, 1 December 2026, about 09:30 UTC; `RULINGS.md` has it in full)

No unit is cut for 0.7.0 after SEED1 and GRAPH3. After SEED1 lands, one more exit-tests run with scope all: green files count; a red
file is read once (its cause in one line), goes on the owner's released list with its reason, into the release notes if it bears
on installing, restoring or seeding, and into the backlog: no fix, no diff, no rerun. The live run of groups A and B is read the
same way, each red ruled by the owner. Only a fault that stops 0.7.0 installing or starting reopens the scope (the owner is told
first); a new critical CVE refused by the merge gate goes in as a diff for the owner's hand. The work left: SEED1's proof, GRAPH3's
proof, the live run, CI on the final commit, then the release steps below.

**Evidence, 1 December 2026 (the owner):** a fresh local-lite install from main `28a98f3b` under the GOV.UK theme on the owner's
laptop installed, started, and `ospreyflow demo add fixture-corp` loaded the sample data into a case. The seed that fails
(BACKLOG row 91) is `harness.apply --seed`, the exit tests' path, not the demo packs'.

## How 0.7.0 closes (the owner's ruling, 30 November 2026, about 18:30 UTC, corrected about 19:00)

**Two checks gate the release, both on the server, on main's tip after GRAPH3:** (a) the owed live-test run of groups A and B
(item 2b), and (b) **a fresh install of 0.7.0 that starts and answers** (item 1b), which includes group C's 15 whole-stack files,
run by hand one at a time. A red in either holds the release only if it stops 0.7.0 installing, starting or a part doing its job;
anything else is a 0.7.1 backlog row and a line in the notes. Group C's green files, and those the server cannot run, go on the
owner's released list (`live_released.tsv`, ADR-142 Amendment 10): reported as released, never as paid.

**GitHub stays a gate (item 3, ADR-142 Amendment 9 unchanged),** made green by three test-only diffs the owner approves: the
software-render first-frame budget at 45 s, community-links' polls after the zoom at 60 s, and site-wizard's case set aside on CI
only (backlog rows 85 and 86 for the real fixes).

**These run alongside and are reported in the one-page report (item 9), but do not hold the release:** the repeated full run
inside `make ci-release` (item 3b; skipped if only records commits follow GRAPH3's proof), the line's own tests
(`slice-line-check`, `lanes-check`), the three timed budget tests on a quiet Mac (item 3c), and the GPU extraction measurement (on
the owner's word and key).

**Order after GRAPH3 lands.** Server: the live run (started at once by the conductor), then the fresh install with group C. Mac,
at the same time: the timed budgets first, while the Mac is quiet, then the line's tests, then the version file, notes, changelog,
guides and manifest. **Nothing is tagged, signed or published without the owner's word.**

1b. **A fresh install of 0.7.0 starts and answers** (the owner, 30 November 2026): on the server, on main's tip after GRAPH3,
a fresh `ospreyflow install` of the GOV.UK deployment and the default one, each started, the demo opened and signed in, and
`ospreyflow check` green. A red holds the release only if 0.7.0 does not install, start, or a part does not do its job.

## What it must show before the owner is asked to publish (each item has a test or a recorded run, not a sentence)

1. **Every release blocker in `BACKLOG.md` cleared** ("RELEASE BLOCKERS", read the section on the day): BLOCKER 1 (PL7f merged; `pages.enabled` still off for the demo and every deployment of the owner's unless he has said otherwise; no guide or release note describes the setting as available), BLOCKER 2 (AD1c landed: the fourth route closed and the already-orphaned engine tokens shown none left), and **every blocker added after this draft** (the section is the list; the part reads it, never a copy).
2. **The owed live tests run: `owed.py check` exits 0.** (325 distinct files were owed on 24 November 2026. They are paid by the merge script's live step when it is on, which writes `live-paid.json`; the line-fix session is building it. Until then the count falls only by that step. The count is reported every morning and must reach zero before this part starts.)
2b. **Every owed live test paid, on main's tip after the last merge** (the conductor's, from 29 November 2026, when the line-fix and demo-server sessions retired). Each merge marks all of them owed again (`owed.py:259-261`), so the pay run is on the release commit's main. On 29 November: 328 owed, 0 counting as paid, 32 files never paid. What stands between today and all paid:
   - **Group C, 15 files:** the runner never sends them ("until the owner decides", `build_server/runner.py:903-910`), and the line has no route for a one-file trial of `tests/harness/test_harness_image.py`. The owner decides.
   - **G19, `test_phone_extraction_load`:** needs ffmpeg on the build account.
   - **6 files** need lease-only variables the runner does not set (`PLAN_LIVE_PAY.md:85`): deployment_ceiling_staged_live, phase7_exit_live, grading_change_live, schedule_notices_needs_you, subscribed_lookup_live, worker_isolation_live.
   - **5 files** need Laurium's environment, the gateway's variables, or `OSPREY_GOLDEN_ASK_MODEL`: laurium_findings_pending, laurium_service, laurium_key_live, laurium_reads_a_real_model_live, golden_ask_to_search.
   - **5 failed on 28 November:** test_pid_r5_cost (an event-loop stall under load), test_pid_seed_live (CO3l), resolve/test_trigger (CO3h), test_alert_address_live (the timing quantum, security: the owner's if red again), and test_phase6_extraction_and_resolution (a fixed 6379; an unmarked test reached a store).
   - **Group B's model downloads** worked on 28 November (run ab01b9ce). A fresh cache is still a risk.
   - **The server runs gate-03's runner (`81d38625`), not main's.** It is never reinstalled from main. The runner takes one job at a time, so a pay run is scheduled where it delays no proof.
3. **GitHub green on the release commit,** by name: the run on the exact commit, every job, with no failure waved through as "known"; the keyboard flake, rows 22 and 23 and any other excepted failure are each **either fixed or listed to the owner by run id**; the owner decides whether a listed one blocks.
3b. **`make ci-release` green on the release commit, on the Mac** (`OspreyFlow_Build/Makefile`; the owner's ruling of 29 November 2026): `ci`, then the build line's own tests, `slice-line-check` and `lanes-check`, which left the per-merge proof that day and run once here. Give the log and its exit code. A red in either is fixed or ruled on by the owner before he is asked to publish; it is not waved through as "the line is frozen".
3c. **The workspace's timed budget tests pass on a quiet machine on the release commit** (the owner, 29 November 2026; CO3n): `npm run test:budget --workspace apps/workspace` (`MatrixView.budget.test.tsx`, 2,500 ms first frame; `communityLinks.budget.test.ts`; `settledAnchor.budget.test.ts`), with the Mac's load under 4 and no other test running. Give the figures and the load. They left the per-merge proof on the owner's word, because a red on a loaded Mac is not a failure of the part being merged; `ci-release` runs them (the owner's hook diff).
4. ~~An upgrade test from 0.6.1~~ **Dropped (the owner, 30 November 2026, about 14:00):** 0.7.0 is the baseline and a fresh install; nothing is installed at a client, so nothing upgrades from 0.6.x, and the test is not run. Later releases upgrade from 0.7.0.
4b. **The cut sets `OspreyFlow_Core/VERSION` to the bare tag `v0.7.0` in the candidate commit and main moves to `v0.7.1-dev` (or the next planned `-dev`) afterwards** (ADR-114 Amendment 47, decision 4); until then `VERSION` is `v0.7.0-dev` (RL1b, round 2: the conductor's first brief wrongly said `v0.7.0`).
5. **Release notes** in the owner's wording rules (the rules he gave for the notes: read `RULINGS.md` and `BACKLOG.md` for every rule he stated about words, including "the release note's three cases are four", the plain statement of what the page service setting is and is not, and the rule that nothing says "coming" for what is built); **the CHANGELOG's *Unreleased* heading becomes `## v0.7.0 — <date>`** with those notes; a test that the section exists for `VERSION` and that `ospreyflow update --check` shows it.
   - **Known items for the next release** (the owner, 29 November 2026, BACKLOG row 61): PL7e (sign-in for the pages on the cloud-platform shape), AD1e (no database password sent in plain text) and row 55 (map keys kept as model keys are), each named without naming the client.
5a. **Wording of every fix promised in the notes** (the owner, 1 December 2026): the line stops after 0.7.0 and no 0.7.1 unit is cut here; future builds move to a framework-based build, which takes the backlog. So the notes say a fix is "in the next release" and promise no date; every known issue and gap below stays named exactly as ruled.

5b. **The release notes name one known security issue, in plain words** (the owner, 29 November 2026): a reader could see the id of a node they may not see, with a count, on the workspace map's hotspot histogram, and through the analytics routes `histogram`, `cross-filter` and `first-seen`, where a link they may see joins it. No deployment holds real data. It is fixed in the next release (SE9m, in the backlog); the notes promise no date (the owner, 1 December 2026). The notes say what was visible, on which view and routes, and that the fix is in the next release.

5c. **The release notes name one known gap** (the owner, 30 November 2026, 05:10 UTC): with scripts off, a link type cannot be proposed from a GOV.UK page. IS2b1 moves to the next release; 0.7.0 adds no new Conduit read of a link by id.

5d. **A second known security issue, beside 5b** (the owner, 30 November 2026, 05:25 UTC): the dossier's document route sends a document's full text to anyone in the unit with `investigate`, whatever the case or their clearance. GG3j found it on main. The fix ships in the next release with GG3j. The notes say what was visible, by which route, and that the fix is in the next release.

5e. **A second known gap, beside 5c** (the owner, 30 November 2026, 05:25 UTC): the case map's sites list says "not available". GG5e1's sites route moves to the next release: as written, it would list the label of a site marked above the reader's clearance.

5h. **A known issue: the graph is slow without a graphics processor** (the owner, 30 November 2026): since the move to Sigma 4, in a browser with no graphics processor the graph's first frame takes about twice as long, and links are slow to appear after a zoom; fixed in the next release (BACKLOG rows 85 and 89). The analysts' laptops have graphics hardware, so it is not their case; the notes say so in plain words.
   **The figures, in plain words** (the owner, 1 December 2026; measured on the owner's Mac with software rendering only, 1 December 01:20 UTC, main `09a6c132`): on a machine with no graphics processor the graph's first frame takes about 11 s, a link appears about 18 s after a zoom, and panning runs at about 1.3 s a frame. Laptops with graphics hardware are not affected. **No hold** (the owner): a known issue for 0.7.0, fixed in the next release (BACKLOG row 85).

5g. **0.7.0 is a fresh install** (the owner, 30 November 2026): the notes say plainly that 0.7.0 is a fresh install, that upgrading from 0.6.x is not supported, and that later releases will upgrade from 0.7.0.

5f. **A known access gap in a test, not the product** (MAP1's light seat, 30 November 2026): the site plans' test fixture does not refuse a site marked above the reader's clearance, so no test proves the page hides one. The real Conduit refuses it (ADR-010 Amendment 2). The notes say the refusal is the Conduit's, and that its page test is in the next release (backlog row 82).
   - **Further known issues, each fixed in the next release** (the owner's rule of 29 November 19:20: access and security findings go to the 0.7.1 backlog and are named here): BACKLOG rows 65 (a source registered with a marking nobody judged), 66 (React's governance save erases the per-row marking columns), 67 (the upload's token renewal before the anti-forgery check), and every later row marked "a known issue for 0.7.0's release notes". Read BACKLOG.md for them on the day.
6. **Images built, scanned, signed and listed** as the release path already does (`OspreyFlow_Build/tools/release_local.py`; the release list is a protected file: any change is a diff for the owner); **the signing key is the owner's** (the part never reads, prints or holds it).
7. **The maintainer's manifest generated for the release** (RL1's generator) and attached.
8. **The guides** (user, administration, architecture, developer) say 0.7.0 where they name the version, their PDFs and manifest regenerated, the guides' tests green.
9. **A one-page report to the owner:** each item above with its evidence (a path, a run id, a log); **nothing is published, tagged or pushed to a registry by this part**.

## Release evidence: the golden set on the deployment model, on the server's GPU (CO3g; the owner, 27 November 2026)

CI's `conformance-model` job runs a small model of its own to check the pipeline, and under its setting the golden set's recall test is skipped. **The deployment model's recall is measured here instead, once for each release.** The server is the owner's: the command is run on his word, and no run of it had been made when CO3g wrote it.

**What it needs on the server:** a checkout of the release commit, nothing uncommitted; an Ollama that has the model pulled, with a GPU; and a model gateway that routes the model's name to that Ollama (a deployment's own gateway and Ollama do both). How their addresses are reached from where the command runs is the server's own matter: CO3g publishes no port and changes no deployment. The gateway's key is given in the environment only, never in a file, a log or the record.

**The command**, from `OspreyFlow_Core`:

    LITELLM_HOST=<gateway host> LITELLM_PORT=<gateway port> LITELLM_API_KEY=<gateway key> \
    PYTHONPATH=.:packages:../OspreyFlow_Build \
    uv run --frozen python -m tests.golden.release_evidence \
      --model <the model the deployment extracts with> \
      --ollama-url http://<that Ollama's host>:11434 \
      --out ~/ospreyflow-release-evidence/golden-<model, ":" as "-">.json

**The record is written outside the checkout.** A record inside it would be an uncommitted file to the next run, whose own record would then say `tree_clean` false, so the command refuses an `--out` inside the checkout it measures. **Measure every deployment model first; then** copy the records into `OspreyFlow_Build/process/lanes/v062/release_evidence/` and commit them. Each record's `commit` is the release commit it measured, not the later one that adds it.

`--model` has no default, because "the deployment model" is not one name: the product ships `qwen2.5:7b-instruct`, and a deployment with `resources.gpu: nvidia` that names none extracts with `qwen2.5:14b-instruct` (ADR-135 Amendment 1). It takes only a model a deployment may choose. It asks the golden set's cases 48 times each, as the golden set does; each call is held to `OSPREY_MODEL_TIMEOUT_SECONDS` (900 by default).

**It writes a record only when the record can say what was measured**, and otherwise prints why and writes nothing (exit 1): the Ollama named must serve the model's pinned manifest before the first call; after the last it must hold that model loaded, the same manifest, **wholly on the GPU**; and the file must not be there already, nor inside the checkout. A record is never written over: to measure a model again, move the earlier record aside or name another file. A run whose model does not answer in time, or does not answer to the schema, stops with that error and writes nothing.

**The record's shape** (`schema` 1; the values here are placeholders, not a measurement):

    {
      "record": "golden-set-deployment-model",
      "schema": 1,
      "measured_at": "<UTC, ISO 8601>",
      "commit": "<the 40-character commit measured>",
      "tree_clean": true,
      "model": "<--model>",
      "manifest": "<its pinned 12-character Ollama manifest id>",
      "engine": {"ollama_version": "<version>", "size_bytes": 0, "size_vram_bytes": 0},
      "runs_per_case": 48,
      "seconds": 0.0,
      "cases": {"witness-statement-1": {"persons_mentioned": {"recall": 0.0, "precision": 0.0}}}
    }

**It judges nothing.** `tests/golden/baseline.json` was measured on ADR-020's 0.5B pin, so it is no floor for a deployment's model, and the command compares with nothing. The figure goes to the owner in item 9's report, with the record's path; a record whose `tree_clean` is false does not count. **No floor for the deployment model is set:** whether to set one, from the first figure, is the owner's. The golden set today is one synthetic witness statement naming three people, so the figure is a narrow one and is reported as such. Ask to search has its own measured run (`tests/golden/test_golden_ask_to_search.py`, `OSPREY_GOLDEN_ASK_MODEL`) and is not part of this record.

### The model port on the conformance model (the owner's R172, 8 December 2026)

CI's `conformance-model` job checks the pipeline on its own small model, so **no CI job asks the catalogue's conformance model, `granite4:1b`, anything. It is proven here, before each release, as a second record.** The record goes to the owner with the golden set's, before the release; one whose `outcome` is `failed`, or whose `tree_clean` is false, does not count. No code holds a release to it (`tools/release_local.py` does not read the records): the owner does. It is never part of `make ci`.

**What it needs on the models runner:** a checkout of the release commit, nothing uncommitted; an Ollama with `granite4:1b` pulled at its pin; and a gateway that routes `granite4:1b`, the embed model and the transcription model to the runner's engines (`deploy/compose/litellm_config.yaml` routes all three). The key is given in the environment only.

**The command**, from `OspreyFlow_Core`:

    LITELLM_HOST=<gateway host> LITELLM_PORT=<gateway port> LITELLM_API_KEY=<gateway key> \
    PYTHONPATH=.:packages:../OspreyFlow_Build \
    uv run --frozen python -m tests.conformance.model_port.port_release_evidence \
      --ollama-url http://<that Ollama's host>:11434 \
      --out ~/ospreyflow-release-evidence/model-port-granite4-1b.json

It runs `tests/conformance/model_port/test_suite.py` as pytest runs it, with CO3g's setting taken out, so every extraction asks `granite4:1b`. The same checks as the golden set's record apply: the Ollama named must serve the pin before the run and hold it loaded after; the file must be new and outside the checkout. A run whose suite fails **is** recorded, with `outcome` `failed` and each case's outcome, and the command exits 1. The record (`model-port-conformance-model`, `schema` 1) holds `measured_at`, `commit`, `tree_clean`, `model`, `manifest`, `engine` (as the golden set's), `suite`, `outcome` and `cases`. It is copied into `OspreyFlow_Build/process/lanes/v062/release_evidence/` with the golden set's records.

## Never merge another part's unmerged tip (the owner, 23 November 2026)

**Never merge another part's unmerged tip, or any branch but main, into your branch.** Take main in when the line tells you to, and nothing else.

## Out of scope

Publishing, tagging, pushing images, signing with the owner's key, and any change to the protected files (diffs for the owner). **A finding that names a key, a credential or a security rule is stopped and reported, never accepted narrower.**
